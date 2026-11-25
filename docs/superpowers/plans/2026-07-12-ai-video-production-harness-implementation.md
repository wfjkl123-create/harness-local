# AI Video Production Harness Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a local, restartable, human-gated harness that uses the official LibTV CLI for image assets and default Seedance segment generation, with RunningHub available only as an explicit user-selected fallback, ending with all approved video segments and reusable verified rules.

**Architecture:** A dependency-light Node.js CLI owns the local project state and enforces transitions. Tool adapters isolate LibTV and RunningHub; orchestration services never bypass locked artifacts or human review gates. JSON files are the system of record, while generated media remain ordinary local files referenced by relative path and SHA-256.

**Tech Stack:** Node.js 22+ ESM, built-in `node:test`, built-in `fetch`, built-in `child_process`, LibTV CLI 1.1.1, RunningHub OpenAPI v2, optional `ffmpeg` for handoff-frame extraction.

## Global Constraints

- [KNOWN] Default video ratio is exactly `9:16`.
- [KNOWN] Default RunningHub parameters are `duration=15`, `resolution=720p`, `ratio=9:16`, `realPersonMode=true`, and `generateAudio=true`.
- [KNOWN] RunningHub video generation uses the standard model endpoint `/openapi/v2/bytedance/seedance-2.0-global/multimodal-video`; live submission requires a read-only `SHARED` API-key entitlement check before paid approval consumption.
- [FRAME] No downstream step may consume an artifact unless its state is `locked`.
- [FRAME] Human approval is required for scripts, segmentation, project assets, segment assets, and every video segment.
- [FRAME] Every segment requires a fresh zero-context independent creative audit after prompt/assets are complete. The latest audit must be locked PASS evidence bound to prompt, package, media, and report checksums before video preflight.
- [FRAME] Project assets are created once and versioned; segment assets are created just in time.
- [FRAME] LibTV operations must use the official `libtv` CLI, never invented HTTP requests.
- [FRAME] Default video execution is `LibTV CLI + Seedance 2.0 VIP`; RunningHub is selected only by an explicit per-generation user instruction.
- [FRAME] RunningHub secrets must come from `.env.local` or the process environment and must never appear in logs or committed files.
- [FRAME] Outputs from temporary URLs must be downloaded immediately.
- [FRAME] External non-GPT audit approvals use one explicit accounting unit. USD requires actual billed USD evidence; Token Plan Credits require actual consumed Credits evidence plus verified worst-case conversion. Token counts or estimates never satisfy either receipt gate.
- [FRAME] The delivery boundary ends at approved video segments; editing, subtitles, voiceover, music, sound effects, and final export are out of scope.

---

## File Structure

```text
AGENTS.md                              Root routing, invariants, verification commands
package.json                           ESM scripts and Node version floor
src/cli.js                             CLI entrypoint and command routing
src/domain/artifact.js                 Artifact types, statuses, validation
src/domain/project-state.js            Project state schema and transition rules
src/domain/rules.js                    Candidate/hard rule lifecycle
src/storage/json-store.js              Atomic JSON reads/writes and version snapshots
src/storage/checksum.js                SHA-256 evidence for local files
src/services/project-service.js        Project initialization and status queries
src/services/review-service.js         Human approve/reject/rework operations
src/services/asset-service.js          Asset manifests, trigger selection, lock checks
src/services/segment-service.js        Segmentation and per-segment workflow
src/services/handoff-service.js        Candidate-frame extraction and observed handoff records
src/adapters/process-runner.js          Safe child-process wrapper
src/adapters/libtv-adapter.js           Official CLI invocation and dry-run command plans
src/adapters/runninghub-adapter.js      Upload, submit, poll, download
src/config/env.js                       Secret loading and redaction
src/config/defaults.js                  App ID and video defaults
src/commands/*.js                       One focused module per CLI command
schemas/*.schema.json                   Human-readable JSON contracts
templates/project/*                     Initial project state and review templates
tests/domain/*.test.js                  State, artifact, and rule tests
tests/storage/*.test.js                 Atomic persistence tests
tests/services/*.test.js                Gate and orchestration tests
tests/adapters/*.test.js                Tool adapter tests with fakes
tests/fixtures/*                         Deterministic fake project and media fixtures
docs/operator-runbook.md                Exact operator workflow
.env.example                            Secret variable names only
```

### Task 1: Bootstrap the executable repository and atomic JSON store

**Files:**
- Create: `AGENTS.md`
- Create: `package.json`
- Create: `.env.example`
- Create: `src/storage/json-store.js`
- Create: `src/storage/checksum.js`
- Test: `tests/storage/json-store.test.js`

**Interfaces:**
- Produces: `readJson(path)`, `writeJsonAtomic(path, value)`, `snapshotJson(path, versionDir)`, and `sha256File(path)`.
- Consumes: Node.js built-ins only.

- [ ] **Step 1: Write failing atomic-store tests**

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readJson, writeJsonAtomic } from '../../src/storage/json-store.js';

test('writeJsonAtomic persists parseable JSON and readJson restores it', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'harness-store-'));
  const file = join(dir, 'state.json');
  await writeJsonAtomic(file, { status: 'draft', revision: 1 });
  assert.deepEqual(await readJson(file), { status: 'draft', revision: 1 });
  assert.match(await readFile(file, 'utf8'), /"revision": 1/);
});
```

- [ ] **Step 2: Run the test and verify the missing-module failure**

Run: `node --test tests/storage/json-store.test.js`

Expected: FAIL with `ERR_MODULE_NOT_FOUND` for `src/storage/json-store.js`.

- [ ] **Step 3: Add repository scripts and the minimal atomic store**

```json
{
  "name": "ai-video-production-harness",
  "private": true,
  "type": "module",
  "bin": { "harness": "src/cli.js" },
  "engines": { "node": ">=22" },
  "scripts": {
    "test": "node --test",
    "check": "node --check src/cli.js && node --test"
  }
}
```

```js
// src/storage/json-store.js
import { mkdir, readFile, rename, writeFile, copyFile } from 'node:fs/promises';
import { dirname, join, basename } from 'node:path';

export async function readJson(path) {
  return JSON.parse(await readFile(path, 'utf8'));
}

export async function writeJsonAtomic(path, value) {
  await mkdir(dirname(path), { recursive: true });
  const temporary = `${path}.${process.pid}.tmp`;
  await writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 });
  await rename(temporary, path);
}

export async function snapshotJson(path, versionDir) {
  await mkdir(versionDir, { recursive: true });
  const destination = join(versionDir, basename(path));
  await copyFile(path, destination);
  return destination;
}
```

- [ ] **Step 4: Add SHA-256 evidence and tests**

```js
// src/storage/checksum.js
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';

export function sha256File(path) {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256');
    createReadStream(path).on('data', chunk => hash.update(chunk)).on('error', reject).on('end', () => resolve(hash.digest('hex')));
  });
}
```

Run: `npm test`

Expected: PASS with zero failed tests.

- [ ] **Step 5: Add root operating rules and commit**

`AGENTS.md` must route agents to the approved design, this plan, `docs/operator-runbook.md`, and the active project's `project-state.json`. It must forbid secret logging, unlocked downstream inputs, deleting failed outputs, and non-CLI LibTV access.

```bash
git add AGENTS.md package.json .env.example src/storage tests/storage
git commit -m "chore: bootstrap harness storage"
```

### Task 2: Define artifacts, states, and human-gated transitions

**Files:**
- Create: `src/domain/artifact.js`
- Create: `src/domain/project-state.js`
- Create: `schemas/artifact.schema.json`
- Create: `schemas/project-state.schema.json`
- Test: `tests/domain/project-state.test.js`

**Interfaces:**
- Produces: `ARTIFACT_STATUSES`, `ARTIFACT_TYPES`, `assertArtifact(value)`, `canTransition(from, to)`, and `transitionArtifact(artifact, to, reviewId)`.
- Consumes: atomic store from Task 1 only at service level, not inside domain modules.

- [ ] **Step 1: Write failing transition tests**

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { transitionArtifact } from '../../src/domain/artifact.js';

const draft = { id: 'script-v1', type: 'script', revision: 1, status: 'draft', path: 'brief/script-v1.md' };

test('cannot lock an artifact without a human review id', () => {
  assert.throws(() => transitionArtifact(draft, 'locked'), /reviewId/);
});

test('locks an awaiting_review artifact with human evidence', () => {
  const review = { ...draft, status: 'awaiting_review' };
  const locked = transitionArtifact(review, 'locked', 'review-001');
  assert.equal(locked.status, 'locked');
  assert.equal(locked.lockedByReviewId, 'review-001');
});
```

- [ ] **Step 2: Verify tests fail**

Run: `node --test tests/domain/project-state.test.js`

Expected: FAIL with missing `src/domain/artifact.js`.

- [ ] **Step 3: Implement exact states and transition graph**

```js
export const ARTIFACT_STATUSES = Object.freeze(['draft', 'awaiting_review', 'locked', 'rejected', 'rework', 'blocked']);
export const ARTIFACT_TYPES = Object.freeze(['brief', 'script', 'shotlist', 'segmentation', 'project_asset', 'segment_asset', 'seedance_prompt', 'video_segment', 'handoff', 'rule']);

const transitions = new Map([
  ['draft', new Set(['awaiting_review', 'blocked'])],
  ['awaiting_review', new Set(['locked', 'rejected', 'blocked'])],
  ['rejected', new Set(['rework'])],
  ['rework', new Set(['awaiting_review', 'blocked'])],
  ['blocked', new Set(['draft', 'rework'])],
  ['locked', new Set()]
]);

export function transitionArtifact(artifact, to, reviewId) {
  if (!transitions.get(artifact.status)?.has(to)) throw new Error(`invalid transition ${artifact.status} -> ${to}`);
  if (to === 'locked' && !reviewId) throw new Error('reviewId is required to lock an artifact');
  return { ...artifact, status: to, ...(to === 'locked' ? { lockedByReviewId: reviewId } : {}) };
}
```

- [ ] **Step 4: Add contract JSON and validation tests**

Schemas must require `id`, `type`, `revision`, `status`, `path`, and `sha256` for media-bearing locked artifacts. Project state must require `projectId`, `phase`, `activeSegmentId`, `blockedReason`, `artifacts`, and `updatedAt`.

Run: `npm test`

Expected: PASS; invalid transitions and missing review evidence are rejected.

- [ ] **Step 5: Commit the state model**

```bash
git add src/domain schemas tests/domain
git commit -m "feat: add human-gated artifact states"
```

### Task 3: Create project initialization, versioning, and review commands

**Files:**
- Create: `src/services/project-service.js`
- Create: `src/services/review-service.js`
- Create: `src/commands/init.js`
- Create: `src/commands/status.js`
- Create: `src/commands/review.js`
- Create: `src/cli.js`
- Create: `templates/project/project-state.json`
- Test: `tests/services/project-service.test.js`
- Test: `tests/services/review-service.test.js`

**Interfaces:**
- Produces: `initializeProject(root, input)`, `getProjectStatus(root)`, `submitForReview(root, artifactId)`, `approveArtifact(root, artifactId, note)`, and `rejectArtifact(root, artifactId, note, correction)`.
- CLI produces: `harness init`, `harness status`, `harness submit-review`, `harness approve`, and `harness reject`.

- [ ] **Step 1: Write failing project-layout and review tests**

The test initializes `QC-001`, asserts creation of every directory from the design, submits `script-v1`, approves it with a review note, and verifies the locked artifact references the review ID while the original file remains unchanged.

Run: `node --test tests/services/project-service.test.js tests/services/review-service.test.js`

Expected: FAIL because services do not exist.

- [ ] **Step 2: Implement initialization with exact directory names**

```js
const directories = [
  'brief', 'segments', 'assets/project', 'prompts', 'outputs', 'reviews', 'runs', 'versions'
];
```

`initializeProject` must reject a non-empty target unless it already contains a valid state for the same `projectId`. It writes the initial state atomically and never writes secrets.

- [ ] **Step 3: Implement review persistence**

Review files use `join(root, 'reviews', reviewId + '.json')` and contain `artifactId`, `decision`, `note`, `correction`, `createdAt`, and `actor: "human"`. Approval snapshots the previous state before locking.

- [ ] **Step 4: Wire CLI parsing without external libraries**

```js
const [command, ...args] = process.argv.slice(2);
const commands = new Map([
  ['init', runInit],
  ['status', runStatus],
  ['submit-review', runSubmitReview],
  ['approve', runApprove],
  ['reject', runReject]
]);
```

Run: `node src/cli.js status --project tests/fixtures/project-ready`

Expected: exit 0 and JSON containing the current phase and pending human gate.

- [ ] **Step 5: Run tests and commit**

```bash
npm test
git add src/services src/commands src/cli.js templates tests/services
git commit -m "feat: add project and review workflow"
```

### Task 4: Implement segmentation and asset requirement compilation

**Files:**
- Create: `src/services/segment-service.js`
- Create: `src/services/asset-service.js`
- Create: `schemas/segment.schema.json`
- Create: `schemas/asset-manifest.schema.json`
- Create: `src/commands/segments.js`
- Create: `src/commands/assets.js`
- Test: `tests/services/segment-service.test.js`
- Test: `tests/services/asset-service.test.js`

**Interfaces:**
- Produces: `proposeSegments({ totalDuration, beats })`, `storyboardGridFor(segment)`, `compileAssetManifest(project, segment)`, and `assertLockedAssetInputs(manifest)`.
- Consumes: locked script and shotlist artifact IDs from Task 3.

- [ ] **Step 1: Write failing duration and storyboard-grid tests**

```js
test('no proposed segment exceeds 15 seconds', () => {
  const result = proposeSegments({ totalDuration: 32, beats: [0, 8, 15, 24, 32] });
  assert.ok(result.every(segment => segment.duration <= 15));
});

test('chooses storyboard grids from actual complexity', () => {
  assert.equal(storyboardGridFor({ shots: 2, people: 1, largeMotion: false, complexBlocking: false }), 6);
  assert.equal(storyboardGridFor({ shots: 3, people: 2, largeMotion: true, complexBlocking: false }), 9);
  assert.equal(storyboardGridFor({ shots: 4, people: 4, largeMotion: true, complexBlocking: true }), 12);
});
```

- [ ] **Step 2: Implement segment invariants**

Each segment requires `id`, `duration`, `narrativeTask`, `startState`, `actionNodes`, `endState`, `projectAssetIds`, `segmentAssetRequirements`, `previousSegmentId`, and `nextSegmentId`. Proposals always enter `awaiting_review`; they never auto-lock.

- [ ] **Step 3: Implement the asset responsibility matrix**

The manifest recognizes project-level types `character_board`, `product_reference`, `scene_multiview`, `scene_overhead`, and `story_prop`; and conditional segment types `initial_blocking`, `handoff_blocking`, `camera_blocking`, `storyboard`, `character_product_state`, `expression_board`, `wardrobe_board`, and `color_board`.

Every manifest item requires exactly one `responsibility` string and a non-empty `mustNotControl` array. For example, `camera_blocking` must not control identity, wardrobe, product appearance, color grade, or final texture.

- [ ] **Step 4: Enforce just-in-time segment assets**

`compileAssetManifest` must reject creation of a segment-specific asset when an earlier segment is not locked as approved, except for the first segment. It must require a locked observed handoff for segment N+1.

- [ ] **Step 5: Run tests and commit**

```bash
npm test
git add src/services src/commands schemas tests/services
git commit -m "feat: compile segments and asset manifests"
```

### Task 5: Add the LibTV CLI adapter and asset-generation command plans

**Files:**
- Create: `src/adapters/process-runner.js`
- Create: `src/adapters/libtv-adapter.js`
- Create: `src/commands/generate-assets.js`
- Test: `tests/adapters/libtv-adapter.test.js`
- Test: `tests/services/asset-generation.test.js`

**Interfaces:**
- Produces: `runProcess(executable, args, options)`, `LibTvAdapter.check()`, `LibTvAdapter.ensureWorkspace()`, `LibTvAdapter.ensureProject()`, `LibTvAdapter.upload()`, `LibTvAdapter.createImageNode()`, `LibTvAdapter.runNode()`, and `LibTvAdapter.download()`.
- Consumes: locked asset manifest from Task 4.

- [ ] **Step 1: Write failing adapter tests using an injected fake runner**

The fake runner records executable and argument arrays. Tests assert every invocation uses executable `libtv`, never a shell string, and never contains `curl`, an HTTP URL, or secret values.

- [ ] **Step 2: Implement the safe process runner**

```js
import { spawn } from 'node:child_process';

export function runProcess(executable, args, { cwd, env, stdin } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(executable, args, { cwd, env: { ...process.env, ...env }, stdio: ['pipe', 'pipe', 'pipe'], shell: false });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', chunk => { stdout += chunk; });
    child.stderr.on('data', chunk => { stderr += chunk; });
    child.on('error', reject);
    child.on('close', code => resolve({ code, stdout, stderr }));
    if (stdin) child.stdin.end(stdin); else child.stdin.end();
  });
}
```

- [ ] **Step 3: Implement LibTV methods from CLI help, not guessed flags**

Use these exact argument builders and parse stdout JSON only after exit code 0:

```js
export class LibTvAdapter {
  constructor({ runner = runProcess, cwd }) { this.runner = runner; this.cwd = cwd; }
  invoke(args) { return this.runner('libtv', args, { cwd: this.cwd }); }
  check() { return this.invoke(['--version']); }
  useWorkspace(workspaceId) { return this.invoke(['workspace', 'use', String(workspaceId)]); }
  useProject(projectUuid) { return this.invoke(['project', 'use', projectUuid]); }
  upload({ name, file, type = 'image' }) { return this.invoke(['upload', name, '-t', type, '--resource', file]); }
  createImageNode({ name, model, prompt, left = [], run = true }) {
    const args = ['node', 'create', name, '-t', 'image', '-s', `model=${model}`, '--prompt', prompt];
    for (const upstream of left) args.push('--left', upstream);
    if (run) args.push('--run');
    return this.invoke(args);
  }
  runNode(name) { return this.invoke(['node', name, '--run']); }
  download({ node, out }) { return this.invoke(['download', '--node', node, '--out', out]); }
}
```

At execution time, verify these builders against installed CLI 1.1.1 with `libtv upload --help`, `libtv node create --help`, and `libtv download --help`. Store only normalized command evidence at `join(root, 'runs', 'libtv-' + runId + '.json')`.

- [ ] **Step 4: Add `--dry-run` command-plan output**

Run: `node src/cli.js generate-assets --project tests/fixtures/project-ready --segment segment-001 --dry-run`

Expected: exit 0, no LibTV mutation, and JSON listing asset IDs, node responsibilities, input paths, prompt paths, expected outputs, and exact CLI argument arrays.

- [ ] **Step 5: Test and commit**

```bash
npm test
git add src/adapters src/commands tests/adapters tests/services
git commit -m "feat: add LibTV asset adapter"
```

### Task 6: Add secure RunningHub upload, submit, poll, and download

**Files:**
- Create: `src/config/env.js`
- Create: `src/config/defaults.js`
- Create: `src/adapters/runninghub-adapter.js`
- Create: `src/commands/generate-video.js`
- Test: `tests/adapters/runninghub-adapter.test.js`

**Interfaces:**
- Produces: `loadSecrets(root)`, `redact(value)`, `RunningHubAdapter.upload(path)`, `submitVideo(input)`, `query(taskId)`, `waitForCompletion(taskId, options)`, and `downloadResults(result, destination)`.
- Consumes: locked assets, locked Seedance prompt, and defaults from the approved design.

- [ ] **Step 1: Write failing HTTP-contract tests with a fake fetch**

Tests assert bearer authentication is sent but never returned in run evidence; uploads target `/openapi/v2/media/upload/binary`; submissions target `/openapi/v2/bytedance/seedance-2.0-global/multimodal-video`; queries target `/openapi/v2/query`; a `SHARED` entitlement check runs before paid approval consumption; the default ratio is `9:16`; and SUCCESS results download before the command exits.

- [ ] **Step 2: Implement secret loading with no secret output**

`loadSecrets` reads `process.env.RUNNINGHUB_API_KEY` first, then parses `.env.local` without printing its contents. Missing keys throw `RUNNINGHUB_API_KEY is not configured`.

- [ ] **Step 3: Implement node mapping as explicit data**

Define image node IDs in order: `2, 9, 10, 13, 12, 14, 16, 15, 17`; video node IDs: `3, 18, 19`; audio node IDs: `11, 20, 21`; and prompt/settings on node `1`. Reject more inputs than available slots.

- [ ] **Step 4: Implement bounded polling and technical failure classification**

`waitForCompletion` accepts `pollIntervalMs` and `maxWaitMs`. The first version uses 5 seconds and 30 minutes. It classifies HTTP/authentication/network/FAILED responses separately and writes sanitized run evidence.

- [ ] **Step 5: Verify with fake responses and commit**

```bash
node --test tests/adapters/runninghub-adapter.test.js
npm test
git add src/config src/adapters src/commands tests/adapters .env.example
git commit -m "feat: add RunningHub video adapter"
```

### Task 7: Compile Seedance input packages and enforce current-segment gates

**Files:**
- Create: `src/services/seedance-package-service.js`
- Create: `schemas/seedance-package.schema.json`
- Create: `src/commands/compile-seedance.js`
- Test: `tests/services/seedance-package-service.test.js`

**Interfaces:**
- Produces: `compileSeedancePackage(project, segmentId)` returning `{ promptPath, duration, ratio, resolution, imageInputs, videoInputs, audioInputs, responsibilityMap }`.
- Consumes: only locked project assets, locked current-segment assets, the locked segment definition, and applicable hard rules.

- [ ] **Step 1: Write failing locked-input and responsibility tests**

Tests reject an unlocked character board, a missing current-segment camera-blocking asset, duplicate responsibilities that conflict, a storyboard that controls identity, and a segment longer than 15 seconds.

- [ ] **Step 2: Implement reference responsibility declarations**

The compiler emits one declaration per reference: identity board controls identity only; scene assets control space and light direction; product assets control product structure; storyboard/keyframes control framing and action nodes; text controls time, causality, camera, physics, sound, end state, and negative constraints.

- [ ] **Step 3: Implement slot selection**

Select inputs by relevance to the current segment and Shot instead of upload order. Always emit a reason for inclusion and exclusion. Fail rather than silently dropping a required asset when slots are exhausted.

- [ ] **Step 4: Add dry-run package inspection**

Run: `node src/cli.js compile-seedance --project tests/fixtures/project-ready --segment segment-001`

Expected: a local package manifest with `ratio: "9:16"`, no network calls, and no unlocked inputs.

- [ ] **Step 5: Test and commit**

```bash
npm test
git add src/services src/commands schemas tests/services
git commit -m "feat: compile gated Seedance packages"
```

### Task 8: Add observed handoff extraction and next-segment blocking

**Files:**
- Create: `src/services/handoff-service.js`
- Create: `src/commands/prepare-handoff.js`
- Create: `src/commands/record-handoff.js`
- Create: `schemas/handoff.schema.json`
- Test: `tests/services/handoff-service.test.js`

**Interfaces:**
- Produces: `extractCandidateFrames(videoPath, outputDir, options)`, `createHandoffReview(segment, candidates)`, and `recordObservedHandoff(reviewInput)`.
- Consumes: an approved local video segment and optional `ffmpeg` executable.

- [ ] **Step 1: Write failing candidate-frame tests with a fake process runner**

Tests assert frame extraction samples the last 3 seconds rather than only the final frame, preserves timestamps, and refuses to run against an unapproved video.

- [ ] **Step 2: Implement deterministic frame extraction**

Invoke `ffmpeg` with `shell: false` to extract six evenly distributed JPEG frames from the last three seconds. If `ffmpeg` is unavailable, set the handoff task to `blocked` with an exact installation reason; do not pretend analysis occurred.

- [ ] **Step 3: Implement the observed-handoff contract**

Require evidence timestamps, person left/right/depth positions, body direction, face direction, gaze, distances, product state, prop state, camera position, camera direction, open motion, and `unknowns`. Every inferred field requires `basis: "multi_frame_inference"`; directly visible fields use `basis: "observed"`.

- [ ] **Step 4: Enforce the next-segment gate**

Segment N+1 asset generation requires a locked `handoff` artifact for segment N. If human accepts a usable deviation, the observed handoff becomes the new source; if rejected, segment N returns to rework.

- [ ] **Step 5: Test and commit**

```bash
npm test
git add src/services src/commands schemas tests/services
git commit -m "feat: add observed segment handoffs"
```

### Task 9: Implement candidate-to-hard rule learning

**Files:**
- Create: `src/domain/rules.js`
- Create: `src/services/rule-service.js`
- Create: `src/commands/rules.js`
- Create: `schemas/rule.schema.json`
- Test: `tests/domain/rules.test.js`
- Test: `tests/services/rule-service.test.js`

**Interfaces:**
- Produces: `createCandidateRule(feedback)`, `recordRuleApplication(ruleId, runId)`, `verifyRule(ruleId, reviewId)`, `reviseRule(ruleId, revision)`, and `applicableRules(context)`.
- Consumes: human rejection feedback and later human approval evidence.

- [ ] **Step 1: Write failing promotion tests**

Tests prove a candidate cannot become hard without a later approved review tied to an application run; failed fixes return the rule to candidate with a higher revision; and context filtering excludes unrelated rules.

- [ ] **Step 2: Implement exact rule fields**

Require `id`, `status`, `trigger`, `symptom`, `evidence`, `reason`, `correction`, `forbidden`, `sourceProject`, `sourceSegment`, `applications`, `verificationReviewId`, `revision`, and timestamps.

- [ ] **Step 3: Implement context matching**

Match on explicit tags for product, asset type, shot type, motion type, people count range, and space complexity. Return only hard rules plus candidate rules explicitly linked to the current rework.

- [ ] **Step 4: Add CLI commands and verification output**

Run: `node src/cli.js rules list --status hard --context tests/fixtures/context-segment-001.json`

Expected: only applicable hard rules, each with source and verification evidence.

- [ ] **Step 5: Test and commit**

```bash
npm test
git add src/domain src/services src/commands schemas tests
git commit -m "feat: add verified production rules"
```

### Task 10: Build end-to-end dry-run, failure replay, and operator documentation

**Files:**
- Create: `tests/e2e/harness-dry-run.test.js`
- Create: `tests/e2e/failure-replay.test.js`
- Create: `tests/fixtures/pilot-project/*`
- Create: `docs/operator-runbook.md`
- Modify: `AGENTS.md`
- Modify: `package.json`

**Interfaces:**
- Produces: `npm run test:e2e`, `npm run verify`, and a complete operator sequence from input registration to approved-segment delivery.
- Consumes: all earlier tasks.

- [ ] **Step 1: Write the failing end-to-end dry-run**

The test initializes a pilot project, imports script and shotlist fixtures, submits and approves segmentation, compiles assets, simulates LibTV results, approves them, compiles a Seedance package, simulates RunningHub SUCCESS, records video approval, extracts fake handoff evidence, and confirms segment 002 becomes eligible.

- [ ] **Step 2: Add failure replay cases**

Cover: missing project asset, rejected segment asset, RunningHub authentication failure, exhausted bounded retries, interrupted run followed by status recovery, unapproved video handoff attempt, and candidate rule promotion without verification.

- [ ] **Step 3: Add exact verification scripts**

```json
{
  "scripts": {
    "test": "node --test",
    "test:e2e": "node --test tests/e2e/*.test.js",
    "verify": "node --check src/cli.js && node --test"
  }
}
```

- [ ] **Step 4: Write the operator runbook**

The runbook must show exact commands for: project initialization, input registration, submission for review, approval/rejection, segmentation approval, LibTV dry-run and live generation, asset locking, Seedance package compilation, RunningHub dry-run and live generation, video approval, handoff preparation, observed handoff recording, rule inspection, resume after interruption, and final delivery listing.

- [ ] **Step 5: Run full verification**

Run: `npm run verify`

Expected: syntax check exits 0 and all unit plus end-to-end tests pass with zero failures.

- [ ] **Step 6: Confirm clean state and commit**

```bash
git status --short
git add AGENTS.md package.json docs tests
git commit -m "test: verify full harness dry run"
git status --short
```

Expected: the final status output is empty.

### Task 11: Execute the first live 15-second segment smoke test

**Files:**
- Create: `projects/pilot-001/` through `harness init`
- Create: project artifacts through normal CLI commands only
- Modify: `docs/operator-runbook.md` only if the live run reveals a reproducible operational correction

**Interfaces:**
- Produces: one locally downloaded 9:16, 720p Seedance segment; complete LibTV and RunningHub run evidence; human review; and, if rejected, a candidate rule linked to the failure.
- Consumes: user-approved script, shotlist, product reference, main characters, reference video, style, prohibited content, final-effect description, and paid-generation approval.

- [ ] **Step 1: Verify prerequisites without spending**

Run: `libtv --version`, `libtv account`, `node src/cli.js status --project projects/pilot-001`, and `node src/cli.js generate-video --project projects/pilot-001 --segment segment-001 --dry-run`.

Expected: LibTV reports version 1.1.1, an account is active, no locked input is missing, ratio is 9:16, duration is at most 15, and no secret appears in output.

- [ ] **Step 2: Generate and review required project assets through LibTV**

Use only the manifests compiled for the approved script. Submit every candidate asset for human review and lock only explicit approvals.

- [ ] **Step 3: Generate and review segment-001 just-in-time assets**

Create the initial blocking image, camera-blocking image, and any triggered storyboard or character-product state image. Stop if any item is rejected.

- [ ] **Step 4: Compile and inspect the final Seedance package**

Run: `node src/cli.js compile-seedance --project projects/pilot-001 --segment segment-001`.

Expected: all included assets are locked, every reference has one responsibility, input slots are within limits, and the prompt uses the local Seedance skill rules.

- [ ] **Step 5: Obtain explicit human approval for the paid call, then run it**

Run: `node src/cli.js generate-video --project projects/pilot-001 --segment segment-001 --live`.

Expected: a task ID is recorded, SUCCESS output is downloaded locally, SHA-256 is stored, and the temporary URL is not treated as the deliverable.

- [ ] **Step 6: Record human review and branch correctly**

If approved, lock the video and prepare observed handoff evidence. If rejected, record the error location and correction as a candidate rule, then rework only the failed layer.

- [ ] **Step 7: Commit only reusable harness corrections**

Project media and secrets remain outside source commits. Commit source or runbook changes only when the live run proves a reusable correction.

```bash
npm run verify
git status --short
```

Expected: verification passes; only intentional reusable changes are staged for a follow-up commit.
