# ChatGPT Image 2 Asset Adapter Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make Codex-mediated ChatGPT Image 2 the default asset-image execution path, retain LibTV as an explicitly selected fallback, and preserve immutable inputs, human review, recovery, and evidence across both engines.

**Architecture:** Add a reviewed project-asset manifest so project assets can be generated before segment manifests exist. An image-request domain compiles immutable prompt/reference fingerprints, while a local claim/result/reconciliation service surrounds the non-CLI Codex image tool with restartable evidence. Existing LibTV code remains isolated and is reachable only through explicit engine selection.

**Tech Stack:** Node.js 22+ ESM, built-in `node:test`, built-in `node:crypto`, built-in filesystem APIs, existing atomic JSON transactions and project lock, Codex built-in `image_gen`, optional LibTV CLI 1.1.1 fallback.

## Global Constraints

- [KNOWN] The default requested engine is exactly `chatgpt-image2` and the execution surface is exactly `codex-built-in-image_gen`.
- [KNOWN] LibTV remains available only after explicit human selection; there is no automatic fallback.
- [FRAME] The local Node CLI never claims it directly invoked or authenticated the Codex built-in image tool.
- [FRAME] No `OPENAI_API_KEY` is added or required by the default path.
- [FRAME] `reportedModel` is `null` unless the execution tool returns a verifiable model identifier.
- [FRAME] Every generated image is copied into the project before registration and bound to prompt, reference, request, and output SHA-256 evidence.
- [FRAME] One image has one core responsibility; `mustNotControl` is always non-empty.
- [FRAME] A request uses one engine. Engine changes require a new request revision and preserve all prior evidence.
- [FRAME] `CLAIMED` and `UNCERTAIN` attempts block repeated generation until human reconciliation.
- [FRAME] Image outputs remain `draft` until explicit human approval; failed and rejected outputs are never deleted.
- [FRAME] Segment N+1 assets still require a locked observed handoff from the approved real video for segment N.
- [FRAME] Existing RunningHub video generation and paid-approval behavior are unchanged.

---

## File Structure

```text
schemas/project-asset-manifest.schema.json       Reviewed plan for project-level generated assets
schemas/image-generation-request.schema.json    Immutable Image 2/LibTV request contract
schemas/image-generation-run.schema.json        Attempt, result, and reconciliation contract
src/domain/image-generation.js                  Statuses, validation, canonical fingerprinting
src/services/project-asset-manifest-service.js  Compile and validate project asset plans
src/services/image-request-service.js           Prepare and atomically claim requests
src/services/image-result-service.js            Record outputs and reconcile uncertain attempts
src/commands/project-assets.js                   Persist a project asset manifest proposal
src/commands/prepare-image-request.js            Prepare or claim one request
src/commands/record-image-result.js              Bind one local image result
src/commands/reconcile-image-attempt.js          Human resolution of uncertain attempts
src/commands/generate-assets.js                  Explicit LibTV fallback routing
src/services/doctor-service.js                   Conditional engine checks and uncertain-attempt audit
src/services/next-action-service.js              Codex execution and reconciliation actions
src/cli.js                                       New command routing
tests/domain/image-generation.test.js            Contract and fingerprint tests
tests/services/project-asset-manifest.test.js    Project manifest gates
tests/services/image-request-service.test.js     Prepare/claim/concurrency tests
tests/services/image-result-service.test.js      Result/reconciliation/adversarial tests
tests/services/asset-generation.test.js          Default and explicit LibTV routing tests
tests/services/doctor-service.test.js            Conditional health behavior
tests/services/next-action-service.test.js       Image request next-action precedence
tests/e2e/image2-asset-flow.test.js               Full simulated Codex image flow
docs/operator-runbook.md                         Exact Image 2 and fallback operator sequences
AGENTS.md                                         Updated tool boundary and routing invariants
```

### Task 1: Add a reviewed project-level asset manifest

**Files:**
- Create: `schemas/project-asset-manifest.schema.json`
- Create: `src/services/project-asset-manifest-service.js`
- Create: `src/commands/project-assets.js`
- Modify: `src/commands/review-asset-manifest.js`
- Modify: `src/cli.js`
- Test: `tests/services/project-asset-manifest.test.js`

**Interfaces:**
- Consumes: `readJson(path)`, `writeJsonAtomic(path, value)`, `verifyLockedArtifact(root, artifact)`, `withProjectLock(root, operation)`, and `commitJsonTransaction(root, id, writes)`.
- Produces: `compileProjectAssetManifest(root, input) -> Promise<ProjectAssetManifest>`, `approveProjectAssetManifest(root, note) -> Promise<Review>`, CLI `project-assets --project ROOT --input PROJECT_RELATIVE_JSON`, and backward-compatible `approve-asset-manifest --scope project`.

- [ ] **Step 1: Write failing tests for the project asset manifest gate**

```js
test('project asset manifest requires locked script and shotlist and preserves one responsibility per item', async () => {
  const root = await lockedIntakeProject();
  const manifest = await compileProjectAssetManifest(root, {
    id: 'project-assets-v1', revision: 1,
    items: [{
      id: 'scene-overhead-v1', assetType: 'scene_overhead',
      responsibility: 'complete spatial layout only',
      mustNotControl: ['identity', 'wardrobe', 'camera path', 'final texture'],
      promptPath: 'prompts/scene-overhead-v1.txt', references: []
    }]
  });
  assert.equal(manifest.status, 'awaiting_review');
  assert.equal(manifest.items[0].scope, 'project');
  assert.deepEqual(manifest.sourceArtifactIds, { script: 'script-v1', shotlist: 'shotlist-v1' });
});

test('project asset manifest rejects duplicate ids, unsupported types, and empty exclusions', async () => {
  const root = await lockedIntakeProject();
  await assert.rejects(compileProjectAssetManifest(root, {
    id: 'bad', revision: 1,
    items: [{ id: 'x', assetType: 'scene_overhead', responsibility: 'space', mustNotControl: [], promptPath: 'prompts/x.txt', references: [] }]
  }), /mustNotControl/);
});
```

- [ ] **Step 2: Run the focused test and verify the missing-module failure**

Run: `node --test tests/services/project-asset-manifest.test.js`  
Expected: FAIL with `ERR_MODULE_NOT_FOUND` for `src/services/project-asset-manifest-service.js`.

- [ ] **Step 3: Implement the minimal project manifest compiler**

```js
export async function compileProjectAssetManifest(root, input) {
  const state = assertProjectState(await readJson(join(root, 'project-state.json')));
  const script = await uniqueLocked(state, root, 'script');
  const shotlist = await uniqueLocked(state, root, 'shotlist');
  const seen = new Set();
  const items = [];
  for (const item of input.items ?? []) {
    if (seen.has(item.id)) throw new Error(`duplicate project asset id: ${item.id}`);
    seen.add(item.id);
    if (!PROJECT_ASSET_TYPES.includes(item.assetType)) throw new Error(`unsupported project asset type: ${item.assetType}`);
    if (typeof item.responsibility !== 'string' || item.responsibility.trim() === '') throw new Error('responsibility is required');
    if (!Array.isArray(item.mustNotControl) || item.mustNotControl.length === 0) throw new Error('mustNotControl must be non-empty');
    const prompt = await inspectArtifactFile(root, item.promptPath);
    items.push({ ...item, type: item.assetType, scope: 'project', status: 'awaiting_review', promptSha256: prompt.sha256 });
  }
  if (items.length === 0) throw new Error('at least one project asset item is required');
  return {
    id: input.id, revision: input.revision, kind: 'project_asset_manifest', status: 'awaiting_review',
    sourceArtifactIds: { script: script.id, shotlist: shotlist.id }, items
  };
}
```

The service must verify both locked source files with `verifyLockedArtifact`, require project-relative prompt paths, resolve reference artifact IDs only from locked project state, and persist the proposal at `assets/project-asset-manifest.json`.

- [ ] **Step 4: Extend manifest approval without weakening segment-manifest evidence**

For `--scope project`, read `assets/project-asset-manifest.json`, recompute every prompt and reference SHA, then atomically write the locked manifest plus a human review containing `artifactKind: "project_asset_manifest"` and `manifestSha256`. Keep the existing segment branch unchanged when `--scope` is absent.

```js
const scope = option(args, 'scope', { required: false }) ?? 'segment';
if (scope === 'project') return approveProjectAssetManifest(root, option(args, 'note'));
if (scope !== 'segment') throw new Error('--scope must be project or segment');
```

- [ ] **Step 5: Route the command and verify approval binding**

```js
import { runProjectAssets } from './commands/project-assets.js';
// commands map
['project-assets', runProjectAssets]
```

Run: `node --test tests/services/project-asset-manifest.test.js`  
Expected: PASS, including rejection after prompt or reference mutation.

- [ ] **Step 6: Commit the independently reviewable manifest capability**

```bash
git add schemas/project-asset-manifest.schema.json src/services/project-asset-manifest-service.js src/commands/project-assets.js src/commands/review-asset-manifest.js src/cli.js tests/services/project-asset-manifest.test.js
git commit -m "feat: add reviewed project asset manifests"
```

### Task 2: Define image request, attempt, and fingerprint contracts

**Files:**
- Create: `schemas/image-generation-request.schema.json`
- Create: `schemas/image-generation-run.schema.json`
- Create: `src/domain/image-generation.js`
- Test: `tests/domain/image-generation.test.js`

**Interfaces:**
- Consumes: Node `createHash` only.
- Produces: `IMAGE_ENGINES`, `IMAGE_REQUEST_STATUSES`, `IMAGE_ATTEMPT_STATUSES`, `assertImageRequest(value)`, `assertImageAttempt(value)`, and `imageRequestFingerprint(value)`.

- [ ] **Step 1: Write failing domain tests**

```js
test('fingerprint includes prompt, references, responsibility, output spec, and engine but excludes mutable status', () => {
  const prepared = validRequest();
  assert.equal(imageRequestFingerprint(prepared), imageRequestFingerprint({ ...prepared, status: 'CLAIMED' }));
  assert.notEqual(imageRequestFingerprint(prepared), imageRequestFingerprint({ ...prepared, requestedEngine: 'libtv' }));
  assert.notEqual(imageRequestFingerprint(prepared), imageRequestFingerprint({
    ...prepared, references: [{ ...prepared.references[0], sha256: 'b'.repeat(64) }]
  }));
});

test('chatgpt requests require the Codex execution surface and never require a reported model', () => {
  assert.doesNotThrow(() => assertImageRequest(validRequest()));
  assert.throws(() => assertImageRequest({ ...validRequest(), executionSurface: 'openai-api' }), /executionSurface/);
});
```

- [ ] **Step 2: Run the tests and verify failure**

Run: `node --test tests/domain/image-generation.test.js`  
Expected: FAIL with missing `src/domain/image-generation.js`.

- [ ] **Step 3: Implement exact enums and canonical fingerprint projection**

```js
export const IMAGE_ENGINES = Object.freeze(['chatgpt-image2', 'libtv']);
export const IMAGE_REQUEST_STATUSES = Object.freeze(['PREPARED', 'CLAIMED', 'RECORDED', 'FAILED', 'UNCERTAIN', 'CONFIRMED_NO_OUTPUT']);
export const IMAGE_ATTEMPT_STATUSES = Object.freeze(['CLAIMED', 'SUCCESS', 'FAILED', 'UNCERTAIN', 'CONFIRMED_NO_OUTPUT']);

export function imageRequestFingerprint(value) {
  const immutable = {
    id: value.id, assetId: value.assetId, revision: value.revision, scope: value.scope,
    segmentId: value.segmentId ?? null, requestedEngine: value.requestedEngine,
    executionSurface: value.executionSurface, responsibility: value.responsibility,
    mustNotControl: [...value.mustNotControl], promptPath: value.promptPath,
    promptSha256: value.promptSha256,
    references: value.references.map(({ artifactId, role, path, sha256 }) => ({ artifactId, role, path, sha256 })),
    outputSpec: value.outputSpec
  };
  return createHash('sha256').update(JSON.stringify(immutable)).digest('hex');
}
```

Validation must require safe IDs, positive integer revisions, project-relative paths, exact 64-character SHA values, a non-empty responsibility, a non-empty unique `mustNotControl`, explicit reference roles, and `reportedModel === null || non-empty string` on results.

- [ ] **Step 4: Add strict JSON schemas and run tests**

Run: `node --test tests/domain/image-generation.test.js`  
Expected: PASS for valid contracts and FAIL for missing roles, empty exclusions, unknown engines, absolute paths, invalid transitions, and fabricated empty model names.

- [ ] **Step 5: Commit the contracts**

```bash
git add schemas/image-generation-request.schema.json schemas/image-generation-run.schema.json src/domain/image-generation.js tests/domain/image-generation.test.js
git commit -m "feat: define image generation evidence contracts"
```

### Task 3: Prepare and atomically claim Codex image requests

**Files:**
- Create: `src/services/image-request-service.js`
- Create: `src/commands/prepare-image-request.js`
- Modify: `src/cli.js`
- Test: `tests/services/image-request-service.test.js`

**Interfaces:**
- Consumes: locked project or segment asset manifests, `inspectArtifactFile`, `verifyLockedArtifact`, `imageRequestFingerprint`, project lock, and JSON transactions.
- Produces: `prepareImageRequest(root, input) -> Promise<ImageRequest>`, `claimImageRequest(root, requestId, options) -> Promise<{request, attempt}>`, and CLI `prepare-image-request --project ROOT --input PROJECT_RELATIVE_JSON [--claim]`.

- [ ] **Step 1: Write failing preparation and claim tests**

```js
test('prepares a default ChatGPT Image 2 request from a locked project manifest', async () => {
  const root = await reviewedProjectManifest();
  const request = await prepareImageRequest(root, {
    id: 'request-scene-v1', assetId: 'scene-overhead-v1', revision: 1,
    outputSpec: { aspectRatio: '1:1', quality: 'high', background: 'clean overhead diagram' }
  });
  assert.equal(request.requestedEngine, 'chatgpt-image2');
  assert.equal(request.executionSurface, 'codex-built-in-image_gen');
  assert.equal(request.status, 'PREPARED');
  assert.match(request.fingerprint, /^[a-f0-9]{64}$/);
});

test('only one active attempt can claim a request', async () => {
  const root = await preparedRequestProject();
  await claimImageRequest(root, 'request-scene-v1', { attemptId: 'attempt-1' });
  await assert.rejects(claimImageRequest(root, 'request-scene-v1', { attemptId: 'attempt-2' }), /active attempt/);
});
```

- [ ] **Step 2: Verify the tests fail before implementation**

Run: `node --test tests/services/image-request-service.test.js`  
Expected: FAIL with missing service module.

- [ ] **Step 3: Implement manifest-to-request compilation**

The input JSON supplies only `id`, `assetId`, `revision`, optional `requestedEngine`, and `outputSpec`. Responsibility, exclusions, prompt path, reference roles, paths, and SHA values come from the locked manifest and project state; callers cannot override them.

```js
const requestedEngine = input.requestedEngine ?? 'chatgpt-image2';
const executionSurface = requestedEngine === 'chatgpt-image2' ? 'codex-built-in-image_gen' : 'libtv-cli';
const request = {
  id: input.id, assetId: target.id, revision: input.revision, scope: target.scope,
  segmentId: target.segmentId ?? null, status: 'PREPARED', requestedEngine, executionSurface,
  responsibility: target.responsibility, mustNotControl: [...target.mustNotControl],
  promptPath: target.promptPath, promptSha256: verifiedPrompt.sha256,
  references: verifiedReferences, outputSpec: structuredClone(input.outputSpec), createdAt: new Date().toISOString()
};
request.fingerprint = imageRequestFingerprint(request);
```

Persist each request at `join(root, 'runs', 'image-requests', `${request.id}.json`)` with `(assetId, revision)` uniqueness checks. Repeating preparation with the same ID and exact fingerprint is idempotent and returns the existing `PREPARED` request; a changed fingerprint or a new engine at the same revision is rejected.

- [ ] **Step 4: Implement atomic claim ownership**

Inside `withProjectLock`, recover transactions, re-read and re-fingerprint the request, verify every prompt/reference SHA, reject existing active or successful attempts, then atomically write:

```js
const attempt = {
  id: attemptId, kind: 'image_generation', requestId: request.id,
  requestFingerprint: request.fingerprint, requestedEngine: request.requestedEngine,
  executionSurface: request.executionSurface, reportedModel: null,
  status: 'CLAIMED', claimedAt: new Date().toISOString()
};
```

Write each attempt at `join(root, 'runs', 'image-attempts', `${attempt.id}.json`)` and change only the request status to `CLAIMED`; the fingerprint projection must remain unchanged. If a prior attempt ended `FAILED` or `CONFIRMED_NO_OUTPUT`, another claim requires a non-empty `humanRetryNote` and stores it in the new attempt. No code path supplies this note automatically.

- [ ] **Step 5: Route the CLI and verify no external tool is invoked**

```js
const claim = args.includes('--claim');
const request = await prepareImageRequest(root, await readJson(resolveProjectInput(root, option(args, 'input'))));
return claim ? claimImageRequest(root, request.id) : request;
```

Run: `node --test tests/services/image-request-service.test.js`  
Expected: PASS and the injected process runner call count remains zero.

- [ ] **Step 6: Commit request preparation and ownership**

```bash
git add src/services/image-request-service.js src/commands/prepare-image-request.js src/cli.js tests/services/image-request-service.test.js
git commit -m "feat: prepare and claim Codex image requests"
```

### Task 4: Record local results and reconcile interrupted attempts

**Files:**
- Create: `src/services/image-result-service.js`
- Create: `src/commands/record-image-result.js`
- Create: `src/commands/reconcile-image-attempt.js`
- Modify: `src/cli.js`
- Test: `tests/services/image-result-service.test.js`

**Interfaces:**
- Consumes: claimed requests and attempts from Task 3, `inspectArtifactFile`, `sha256File`, project state, project lock, and JSON transactions.
- Produces: `recordImageResult(root, input) -> Promise<{artifact, attempt}>`, `recordImageFailure(root, input) -> Promise<ImageAttempt>`, `markImageAttemptUncertain(root, attemptId, note)`, `reconcileImageAttempt(root, input)`, CLI `record-image-result`, and CLI `reconcile-image-attempt`.

- [ ] **Step 1: Write failing success and adversarial tests**

```js
test('records a project-local candidate with null reportedModel and a draft artifact', async () => {
  const root = await claimedRequestProject();
  await writeFile(join(root, 'outputs/.image-attempts/attempt-1/candidate.png'), Buffer.from('image-bytes'));
  const result = await recordImageResult(root, {
    requestId: 'request-scene-v1', attemptId: 'attempt-1',
    outputPath: 'outputs/.image-attempts/attempt-1/candidate.png', reportedModel: null
  });
  assert.equal(result.attempt.status, 'SUCCESS');
  assert.equal(result.attempt.reportedModel, null);
  assert.equal(result.artifact.status, 'draft');
  assert.match(result.artifact.sha256, /^[a-f0-9]{64}$/);
});

test('rejects path escape, changed prompt, changed reference, duplicate success, and symlink output', async () => {
  const root = await claimedRequestProject();
  await assert.rejects(recordImageResult(root, {
    requestId: 'request-scene-v1', attemptId: 'attempt-1', outputPath: '../../outside.png', reportedModel: null
  }), /project-relative|inside project/);
});
```

- [ ] **Step 2: Run the focused tests and verify failure**

Run: `node --test tests/services/image-result-service.test.js`  
Expected: FAIL with missing result service.

- [ ] **Step 3: Implement safe publication and atomic evidence**

Recompute the request fingerprint and all bound SHA values. Inspect the staging file with `realpath` and `stat`, copy it with `COPYFILE_EXCL` to `join(root, 'outputs', `${request.assetId}-v${request.revision}.png`)`, then compute the final SHA. Under the project lock, atomically write the successful attempt, request status, and draft artifact into project state.

```js
const artifact = {
  id: request.assetId, type: request.scope === 'project' ? 'project_asset' : 'segment_asset',
  assetType: target.type, ...(request.segmentId ? { segmentId: request.segmentId } : {}),
  revision: request.revision, status: 'draft', path: finalRelativePath, sha256: outputSha256,
  imageRequestId: request.id, imageAttemptId: attempt.id
};
```

Do not call `registerArtifact` after separately writing run evidence; use one JSON transaction for request, attempt, and project state so recovery cannot leave a successful run without its draft artifact.

For the initial Codex built-in path, `record-image-result` always writes `reportedModel: null` and exposes no free-form `--reported-model` option. A future verifiable model-evidence field requires a separate reviewed design; this prevents an unverifiable string from being treated as proof.

- [ ] **Step 4: Implement uncertain-state reconciliation**

`reconcileImageAttempt` accepts exactly one of:

```text
--output "outputs/.image-attempts/$ATTEMPT_ID/candidate.png"
--confirmed-no-output
```

Both branches require a non-empty human note. The output branch leaves the original attempt identity intact and passes the verified file to `recordImageResult`. The no-output branch writes `CONFIRMED_NO_OUTPUT`, `actor: "human"`, decision, note, and timestamp; only then may a new attempt claim the request.

`record-image-result --failed --error-code IMAGE_TOOL_FAILED` records a controlled terminal failure without raw tool output. A later claim is accepted only with `--human-retry-note`; an empty or missing note is rejected.

- [ ] **Step 5: Verify concurrency and recovery cases**

Run: `node --test tests/services/image-result-service.test.js`  
Expected: PASS for success, transaction recovery, uncertain attachment, confirmed no output, and rejection of tampering, overwrite, duplicate registration, symlink escape, empty notes, and automatic retry.

- [ ] **Step 6: Route commands and commit**

```bash
git add src/services/image-result-service.js src/commands/record-image-result.js src/commands/reconcile-image-attempt.js src/cli.js tests/services/image-result-service.test.js
git commit -m "feat: record and reconcile Codex image outputs"
```

### Task 5: Make Image 2 the default and LibTV an explicit fallback

**Files:**
- Modify: `src/commands/generate-assets.js`
- Modify: `src/services/doctor-service.js`
- Modify: `src/services/next-action-service.js`
- Test: `tests/services/asset-generation.test.js`
- Test: `tests/services/doctor-service.test.js`
- Test: `tests/services/next-action-service.test.js`

**Interfaces:**
- Consumes: persisted image requests and attempts from Tasks 3-4.
- Produces: explicit engine routing, conditional doctor checks, `execute_image_request`, and `reconcile_image_attempt` next actions.

- [ ] **Step 1: Write failing default-routing tests**

```js
test('generate-assets never invokes LibTV without explicit engine selection', async () => {
  const calls = [];
  await assert.rejects(runGenerateAssets([
    '--project', root, '--segment', 'segment-001', '--live'
  ], { runner: async (...args) => { calls.push(args); } }), /prepare-image-request/);
  assert.equal(calls.length, 0);
});

test('explicit libtv keeps the existing fallback plan', async () => {
  const plan = await runGenerateAssets([
    '--project', root, '--segment', 'segment-001', '--dry-run', '--engine', 'libtv'
  ]);
  assert.equal(plan.engine, 'libtv');
  assert.ok(plan.assets.every(asset => asset.commands.length > 0));
});
```

- [ ] **Step 2: Require explicit LibTV selection**

```js
const engine = option(args, 'engine', { required: false }) ?? 'chatgpt-image2';
if (engine === 'chatgpt-image2') {
  throw new Error('ChatGPT Image 2 is Codex-mediated; use prepare-image-request');
}
if (engine !== 'libtv') throw new Error('--engine must be chatgpt-image2 or libtv');
```

Add `engine: "libtv"` to dry-run and live results without changing existing command arrays, ownership, or reconciliation behavior.

- [ ] **Step 3: Add conditional doctor checks**

When no PREPARED/CLAIMED LibTV request exists, return:

```js
check('image2_execution', 'PASS', 'ChatGPT Image 2 requests are executed through the Codex conversation')
check('libtv_account', 'SKIP', 'LibTV is an inactive fallback')
```

Only invoke `libtv --version` and `libtv account` when a current request selects `libtv`. Add an `image_attempts` FAIL check for any `CLAIMED` or `UNCERTAIN` attempt that needs reconciliation. Never expose tool stdout or stderr.

- [ ] **Step 4: Add image actions before normal workflow suggestions**

```js
const unresolvedImages = await imageAttempts(root, ['CLAIMED', 'UNCERTAIN']);
if (unresolvedImages.length > 0) return {
  blocked: true,
  actions: [{ id: 'reconcile_image_attempt', attemptIds: unresolvedImages, reason: 'image generation outcome is unresolved' }]
};
const preparedImages = await imageRequests(root, ['PREPARED']);
if (preparedImages.length > 0) return {
  blocked: false,
  actions: [{ id: 'execute_image_request', requestIds: preparedImages, executionSurface: 'codex-built-in-image_gen' }]
};
```

Keep RunningHub uncertainty, pending transactions, and project lock at higher safety precedence than prepared requests. Image uncertainty joins the blocking group before any generation suggestion.

- [ ] **Step 5: Run all routing and health tests**

Run: `node --test tests/services/asset-generation.test.js tests/services/doctor-service.test.js tests/services/next-action-service.test.js`  
Expected: PASS; default paths make zero LibTV calls, inactive LibTV is `SKIP`, explicit fallback is unchanged, and unresolved image attempts block repetition.

- [ ] **Step 6: Commit the default-engine migration**

```bash
git add src/commands/generate-assets.js src/services/doctor-service.js src/services/next-action-service.js tests/services/asset-generation.test.js tests/services/doctor-service.test.js tests/services/next-action-service.test.js
git commit -m "feat: default asset generation to ChatGPT Image 2"
```

### Task 6: Add end-to-end evidence, migration documentation, and adversarial verification

**Files:**
- Create: `tests/e2e/image2-asset-flow.test.js`
- Modify: `docs/superpowers/specs/2026-07-12-ai-video-production-harness-design.md`
- Modify: `docs/superpowers/plans/2026-07-12-ai-video-production-harness-implementation.md`
- Modify: `docs/operator-runbook.md`
- Modify: `AGENTS.md`
- Modify: `package.json`

**Interfaces:**
- Consumes: all prior tasks.
- Produces: one simulated end-to-end Image 2 asset lifecycle, exact operator commands, and synchronized authority documents.

- [ ] **Step 1: Write the failing end-to-end test**

The test must initialize a project, lock script and shotlist, approve a project asset manifest, prepare and claim one Image 2 request, simulate Codex by writing a local PNG fixture, record the result, submit and approve the draft asset, and verify a later segment manifest can consume it.

```js
assert.equal(request.requestedEngine, 'chatgpt-image2');
assert.equal(attempt.status, 'CLAIMED');
assert.equal(result.artifact.status, 'draft');
assert.equal(approved.status, 'locked');
assert.equal(compiled.items[0].id, approved.id);
assert.equal(processCalls.length, 0);
```

- [ ] **Step 2: Add adversarial branches to the same test file**

Use separate tests for changed prompt after claim, changed reference after claim, forged request fingerprint, output overwrite, duplicate claim, direct draft-to-downstream use, non-null unverifiable `reportedModel`, failed retry without a human note, automatic LibTV fallback, and segment-002 request without observed handoff. Each test must assert the exact rejecting error category.

- [ ] **Step 3: Synchronize the authoritative documents**

Update the original design and implementation plan with a dated migration note pointing to `docs/superpowers/specs/2026-07-14-chatgpt-image2-asset-adapter-design.md`. Replace the global “all image operations must use LibTV” invariant with:

```text
Default asset images are generated by Codex through the built-in ChatGPT Image 2 tool.
LibTV is an explicit fallback and, when selected, must still use only the official libtv CLI.
```

Update `AGENTS.md` with the same precedence and require reading the new spec after the original design. Do not remove the prohibition against LibTV HTTP or browser automation.

- [ ] **Step 4: Add exact runbook commands**

Document:

```bash
node src/cli.js project-assets --project "$PROJECT" --input assets/project-asset-manifest-input.json
node src/cli.js approve-asset-manifest --project "$PROJECT" --scope project --note "批准项目资产职责、参考图和提示词"
node src/cli.js prepare-image-request --project "$PROJECT" --input runs/scene-overhead-request-input.json
node src/cli.js prepare-image-request --project "$PROJECT" --input runs/scene-overhead-request-input.json --claim
# Codex reads the claimed request, invokes built-in image generation, and copies the result into "outputs/.image-attempts/$ATTEMPT_ID/candidate.png"
node src/cli.js record-image-result --project "$PROJECT" --request request-scene-overhead-v1 --attempt "$ATTEMPT_ID" --output "outputs/.image-attempts/$ATTEMPT_ID/candidate.png"
node src/cli.js submit-review --project "$PROJECT" --artifact scene-overhead-v1
node src/cli.js approve --project "$PROJECT" --artifact scene-overhead-v1 --note "完整空间布局与剧本一致"
```

Also document `reconcile-image-attempt`, explicit `generate-assets --engine libtv`, the lack of `OPENAI_API_KEY`, and `reportedModel: null` semantics.

- [ ] **Step 5: Run complete verification and the adversarial review**

Run: `npm run verify`  
Expected: syntax check succeeds and every unit/E2E test passes with zero failures.

Then inspect these attack cases manually against the implementation: concurrent claims, project path escape, symlink swap between validation and copy, SHA mutation after approval, stale manifest review, attempt replay, engine revision reuse, and missing observed handoff. Add a regression test for every attack that is not already proven.

- [ ] **Step 6: Commit the verified migration**

```bash
git add AGENTS.md package.json docs/superpowers/specs/2026-07-12-ai-video-production-harness-design.md docs/superpowers/plans/2026-07-12-ai-video-production-harness-implementation.md docs/operator-runbook.md tests/e2e/image2-asset-flow.test.js
git commit -m "test: verify ChatGPT Image 2 asset workflow"
```

### Task 7: Register the pilot input and run one real asset smoke test

**Files:**
- Create: `projects/pilot-001/brief/late-reunion-source-v1.md`
- Create: `projects/pilot-001/brief/late-reunion-script-v1.md`
- Create: `projects/pilot-001/brief/late-reunion-shotlist-v1.md`
- Create: `projects/pilot-001/prompts/scene-overhead-v1.txt`
- Create: `projects/pilot-001/assets/project-asset-manifest-input.json`
- Create: `projects/pilot-001/runs/scene-overhead-request-input.json`
- Create: runtime request, attempt, output, and review evidence only through normal CLI commands.

**Interfaces:**
- Consumes: `/Users/wangfan/.codex/attachments/9711d1b0-7ca4-4d0a-98a7-1c7b2f017c8e/pasted-text.txt`, the implemented CLI, and Codex built-in Image 2.
- Produces: one project-local scene-overhead candidate image and an explicit human review decision.

- [ ] **Step 1: Preserve the source and create reviewable derived inputs**

Copy the supplied file byte-for-byte to `brief/late-reunion-source-v1.md`. Create the script derivative from sections 1, 3, 4, 7, 8, and 9; create the shotlist derivative from sections 2, 5, and 6. Add a source header to each derivative naming `late-reunion-source-v1.md` and stating that no source text was rewritten.

Verify preservation:

```bash
cmp '/Users/wangfan/.codex/attachments/9711d1b0-7ca4-4d0a-98a7-1c7b2f017c8e/pasted-text.txt' "$PROJECT/brief/late-reunion-source-v1.md"
```

Expected: exit 0 with no output.

- [ ] **Step 2: Register script and shotlist, then stop at the human gate**

Register `script-late-reunion-v1` and `shotlist-late-reunion-v1` as draft artifacts with their project-relative paths. Submit both for review. Do not approve them on the user's behalf.

Run: `node src/cli.js next --project "$PROJECT"`  
Expected: `human_review` listing both artifact IDs.

- [ ] **Step 3: After explicit human approval, persist and approve the six-segment canonical proposal**

Use total duration 45 and beats `0,7,14,20,29,38,45`:

```bash
node src/cli.js segments --project "$PROJECT" --artifact segmentation-late-reunion-v1 --output segments/segmentation-late-reunion-v1.json --duration 45 --beats 0,7,14,20,29,38,45
node src/cli.js submit-review --project "$PROJECT" --artifact segmentation-late-reunion-v1
```

Stop for human review; do not approve the segmentation automatically.

- [ ] **Step 4: After segmentation approval, prepare the first project asset request**

Use the scene-overhead asset as the smoke test because its inputs are fully specified by the locked script and spatial map and do not require an unprovided face reference. Its prompt must express only the complete package layout: entrance on the left, round table and circular landscape wall in depth, reserved chair, sister seat, wet reflective spot, photo area, outside lounge, side table, and the entrance-to-table axis. It must explicitly exclude identity, wardrobe, product appearance, camera path, color grade, and final texture.

The output specification is `1:1`, `high`, clean top-down architectural reference, no text, no watermark, no storyboard panels.

- [ ] **Step 5: Claim, generate through Codex, and record the real output**

Run the prepare command with `--claim`, read the resulting claimed request, use the built-in image tool once, copy the selected output to the attempt staging path, then call `record-image-result`. Do not use LibTV and do not invent `reportedModel`; record `null` unless the tool returns a model identifier.

- [ ] **Step 6: Stop for human asset review**

Submit `scene-overhead-v1` for review and show the actual project-local image to the user. Record only the user's explicit approve or reject decision. On rejection, preserve the image and correction as evidence and create revision 2; do not regenerate automatically.

- [ ] **Step 7: Verify repository and project state**

Run:

```bash
node src/cli.js doctor --project "$PROJECT"
node src/cli.js next --project "$PROJECT"
npm run verify
git status --short
```

Expected: all source tests pass; no unresolved image attempt exists; `projects/` remains runtime data outside source commits; only reusable source or runbook corrections may be committed.
