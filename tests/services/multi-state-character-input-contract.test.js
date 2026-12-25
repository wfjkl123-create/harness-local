import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readJson, writeJsonAtomic } from '../../src/storage/json-store.js';
import { sha256File } from '../../src/storage/checksum.js';
import { verifyLockedArtifact } from '../../src/services/artifact-file-service.js';
import { CANONICAL_TARGET_PROJECT, CANONICAL_SOURCE_PROJECT, importReviewedCanonical, verifyImportedCanonical } from '../../src/services/reviewed-canonical-import-service.js';
import { MULTI_STATE_ROLES, createMultiStateInputContract, loadMultiStateInputContract, verifyMultiStateManifest } from '../../src/services/multi-state-character-input-contract-service.js';
import { compileAssetManifest, assertLockedAssetInputs } from '../../src/services/asset-service.js';
import { compileSeedancePackage } from '../../src/services/seedance-package-service.js';
import { compileProjectAssetManifest } from '../../src/commands/assets.js';
import { verifyAssetManifestEvidence } from '../../src/services/asset-manifest-evidence-service.js';
import { determineNextActions } from '../../src/services/next-action-service.js';
import { auditProjectReadiness, reconcileProjectPhase } from '../../src/services/project-readiness-audit-service.js';

const IDS = Object.keys(MULTI_STATE_ROLES);
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jp1sAAAAASUVORK5CYII=', 'base64');
async function register(root, state, a, payload, actor = 'human') {
  await mkdir(join(root, 'reviews'), { recursive: true });
  if (Buffer.isBuffer(payload)) { await mkdir(join(root, a.path, '..'), { recursive: true }); await writeFile(join(root, a.path), payload); }
  else await writeJsonAtomic(join(root, a.path), payload);
  a = { revision: 1, status: 'locked', ...a, sha256: await sha256File(join(root, a.path)), lockedByReviewId: `review-${a.id}` };
  await writeJsonAtomic(join(root, `reviews/${a.lockedByReviewId}.json`), { id: a.lockedByReviewId, actor, decision: 'approved',
    artifactId: a.id, artifactRevision: a.revision, artifactSha256: a.sha256, ...(actor === 'system' ? { autoLocked: true } : {}) });
  state.artifacts.push(a); return a;
}
async function fixture(t, { importAsset = true, contract = true } = {}) {
  const base = await mkdtemp(join(tmpdir(), 'multi-state-'));
  t.after(() => rm(base, { recursive: true, force: true }));
  const root = join(base, 'target'); const source = join(base, 'source');
  await mkdir(root); await mkdir(source);
  const state = { projectId: CANONICAL_TARGET_PROJECT, workflowVersion: 2, phase: 'assets', activeSegmentId: null, blockedReason: null,
    updatedAt: '2026-10-20T00:00:00Z', artifacts: [] };
  const origin = { ...state, projectId: CANONICAL_SOURCE_PROJECT, artifacts: [] };
  const canonical = await register(source, origin, { id: IDS[0], type: 'project_asset', path: 'young.png',
    assetType: 'character_front_face_closeup_v1', characterId: 'woman-a', mediaKind: 'image' }, png);
  const auditData = { id: 'source-pixel-audit', type: 'asset_visual_audit', path: 'audit.json',
    assetId: canonical.id, assetRevision: canonical.revision, assetSha256: canonical.sha256, assetType: canonical.assetType,
    decision: 'PASS', inspectionMode: 'multimodal_pixels', inspectorContextMode: 'clean_zero_context', inspectorTaskId: 'independent-pixels',
    observedIdentityCount: 1, blockerCount: 0 };
  const audit = await register(source, origin, auditData, auditData, 'system');
  await writeJsonAtomic(join(source, 'project-state.json'), origin);
  const story = { id: 'story-plan-v1', characters: [{ characterId: 'woman-a' }], videoSegments: [{ segmentId: 'segment-001' }],
    shotPlanning: { mode: 'shotlist', shots: [{ shotId: 'shot-001', segmentId: 'segment-001', visibleCharacterIds: ['woman-a'] }] },
    assetPlan: [{ assetType: 'character_identity_single_view', decision: 'required' }],
    assetScope: { identityAuthority: `${CANONICAL_SOURCE_PROJECT}/${IDS[0]}`, requiredBeforeGate3: IDS.slice(1).map(id => `${id}：state`) } };
  const storyArtifact = await register(root, state, { id: story.id, type: 'story_plan', path: 'story.json' }, story);
  for (const id of IDS.slice(1)) await register(root, state, { id, type: 'character_story_state', scopeKey: id, characterId: 'woman-a',
    mediaKind: 'image', path: `assets/images/${id}-v2.png` }, Buffer.concat([png, Buffer.from(id)]));
  const segment = { id: 'segment-001', duration: 5, status: 'locked', lockedByReviewId: 'segment-review', previousSegmentId: null, nextSegmentId: null,
    projectAssetIds: IDS, segmentAssetRequirements: [] };
  await register(root, state, { id: 'segmentation-v1', type: 'segmentation', path: 'segments/canonical.json' }, { segments: [segment] }, 'system');
  const narration = await register(root, state, { id: 'narration', type: 'shot_narration', segmentId: segment.id, path: 'narration.json' }, { text: 'move and age' }, 'system');
  const prompt = { id: 'prompt', type: 'seedance_prompt', status: 'locked', revision: 1, path: 'prompt.txt', lockedByReviewId: 'prompt-review',
    segmentId: segment.id, narrationSourceId: narration.id, narrationSha256: narration.sha256 };
  await writeFile(join(root, prompt.path), 'one continuous shot');
  await writeJsonAtomic(join(root, 'project-state.json'), state);
  if (importAsset) await importReviewedCanonical(root, { sourceProject: source, sha256: canonical.sha256, apply: true });
  if (contract) await createMultiStateInputContract(root, { id: 'multi-state-v1', segmentId: segment.id, apply: true });
  return { root, source, story, storyArtifact, canonical, audit, segment, prompt };
}
async function compiled(f) {
  const state = await readJson(join(f.root, 'project-state.json'));
  const contract = await loadMultiStateInputContract(f.root, state, f.storyArtifact, f.segment.id);
  const project = { ...state, root: f.root, segments: [f.segment], verifiedStoryPlanId: f.storyArtifact.id, verifiedStoryPlanPayload: f.story,
    verifiedStoryPlanPayloadSha256: f.storyArtifact.sha256, verifiedMultiStateInputContract: contract, prompt: f.prompt };
  const manifest = compileAssetManifest(project, f.segment);
  return { project, manifest };
}

test('official import uses system source reuse receipt; contract/manifest/package preserve one identity and three state-only inputs', async t => {
  const f = await fixture(t, { importAsset: false, contract: false });
  const before = await readFile(join(f.root, 'project-state.json'), 'utf8');
  const preview = await importReviewedCanonical(f.root, { sourceProject: f.source, sha256: f.canonical.sha256 });
  assert.equal(preview.status, 'DRY_RUN');
  assert.equal(await readFile(join(f.root, 'project-state.json'), 'utf8'), before);
  await importReviewedCanonical(f.root, { sourceProject: f.source, sha256: f.canonical.sha256, apply: true });
  assert.equal((await importReviewedCanonical(f.root, { sourceProject: f.source, sha256: f.canonical.sha256, apply: true })).status, 'ALREADY_IMPORTED');
  const local = (await readJson(join(f.root, 'project-state.json'))).artifacts.find(a => a.id === IDS[0]);
  const reuseReview = await readJson(join(f.root, `reviews/${local.lockedByReviewId}.json`));
  assert.equal(reuseReview.actor, 'system'); assert.equal(reuseReview.kind, 'reviewed_canonical_reuse');
  assert.equal(reuseReview.autoLocked, undefined);
  await verifyLockedArtifact(f.root, local);
  const dry = await createMultiStateInputContract(f.root, { id: 'multi-state-v1', segmentId: f.segment.id });
  assert.equal(dry.status, 'DRY_RUN');
  await createMultiStateInputContract(f.root, { id: 'multi-state-v1', segmentId: f.segment.id, apply: true });
  assert.equal((await createMultiStateInputContract(f.root, { id: 'multi-state-v1', segmentId: f.segment.id, apply: true })).status, 'ALREADY_CREATED');
  const { project, manifest } = await compiled(f);
  assert.equal(assertLockedAssetInputs(manifest), true);
  // Exercise the actual compile-assets orchestration, not just its pure helper.
  const cliManifest = await compileProjectAssetManifest(f.root, f.segment.id);
  assert.deepEqual(cliManifest.items, manifest.items);
  manifest.status = 'locked'; manifest.lockedByReviewId = 'manifest-human';
  await writeJsonAtomic(join(f.root, 'manifest.json'), manifest);
  await writeJsonAtomic(join(f.root, 'reviews/manifest-human.json'), { id: 'manifest-human', actor: 'human', decision: 'approved', artifactKind: 'asset_manifest',
    artifactId: manifest.id, segmentId: manifest.segmentId, manifestSha256: await sha256File(join(f.root, 'manifest.json')) });
  await verifyAssetManifestEvidence(f.root, project, manifest, 'manifest.json');
  const pkg = await compileSeedancePackage({ ...project, assetManifest: manifest }, f.segment.id);
  assert.equal(pkg.inputMode, 'mixed2video'); assert.equal(pkg.imageInputs.length, 4);
  assert.deepEqual(pkg.imageInputs.map(i => i.id), IDS);
  assert.deepEqual(pkg.responsibilityMap[IDS[0]].controls, ['identity']);
  for (const id of IDS.slice(1)) assert.ok(!pkg.responsibilityMap[id].controls.includes('identity'));
  assert.equal(Object.values(pkg.responsibilityMap).filter(r => r.controls.includes('identity')).length, 1);
});

test('extra images, role/authority changes, changed hashes, missing contract and forged runtime proofs fail closed', async t => {
  const f = await fixture(t);
  const { project, manifest } = await compiled(f);
  for (const attack of [
    m => m.items.push({ ...m.items[0], id: 'extra' }), m => m.items[1].sha256 = 'f'.repeat(64),
    m => m.items[1].mustNotControl = ['camera'], m => m.items[1].responsibilityRole = 'sole_identity',
    m => m.items[1].status = 'draft', m => m.inputMode = 'frames2video', m => delete m.multiStateInputContract
  ]) { const m = structuredClone(manifest); attack(m); assert.throws(() => assertLockedAssetInputs(m)); }
  assert.throws(() => compileAssetManifest({ ...project, verifiedMultiStateInputContract: structuredClone(project.verifiedMultiStateInputContract) }, f.segment), /freshly verified/);
  assert.throws(() => compileAssetManifest({ ...project, verifiedMultiStateInputContract: null }, f.segment), /requires.*multi-state/);
  assert.throws(() => compileAssetManifest({ ...project, artifacts: [...project.artifacts, { ...project.artifacts[0], id: 'extra' }] }, f.segment), /freshly verified/);
  const stripped = structuredClone(manifest); delete stripped.multiStateInputContract;
  for (const item of stripped.items.slice(1)) item.type = 'expression_board';
  stripped.status = 'locked'; stripped.lockedByReviewId = 'manifest-human';
  await assert.rejects(compileSeedancePackage({ ...project, assetManifest: stripped }, f.segment.id), /requires.*multi-state/);
  await assert.rejects(verifyAssetManifestEvidence(f.root, project, stripped, 'absent.json'), /requires.*multi-state/);
});

test('every runtime compilation revalidates source currentness, source audit bytes, provenance and current human reviews', async t => {
  for (const attack of ['source-current', 'audit-bytes', 'human-review', 'state-bytes', 'provenance', 'local-unlocked', 'duplicate-contract']) {
    await t.test(attack, async t => {
      const f = await fixture(t);
      const { project, manifest } = await compiled(f);
      if (attack === 'source-current') { const s = await readJson(join(f.source, 'project-state.json')); s.artifacts[0].status = 'rejected'; await writeJsonAtomic(join(f.source, 'project-state.json'), s); }
      if (attack === 'audit-bytes') await writeFile(join(f.source, f.audit.path), '{}');
      if (attack === 'human-review') { const a = project.artifacts.find(a => a.id === IDS[1]); const path = join(f.root, `reviews/${a.lockedByReviewId}.json`); const r = await readJson(path); r.actor = 'system'; r.autoLocked = true; await writeJsonAtomic(path, r); }
      if (attack === 'state-bytes') await writeFile(join(f.root, `assets/images/${IDS[2]}-v2.png`), 'changed');
      if (attack === 'provenance') { const path = join(f.root, 'references/identity-young-front.provenance.json'); const p = await readJson(path); p.sourceRoot = f.root; await writeJsonAtomic(path, p); }
      if (attack === 'local-unlocked' || attack === 'duplicate-contract') {
        const s = await readJson(join(f.root, 'project-state.json'));
        if (attack === 'local-unlocked') s.artifacts.find(a => a.id === IDS[3]).status = 'awaiting_review';
        else { const a = s.artifacts.find(a => a.type === 'asset_input_contract'); s.artifacts.push({ ...a, id: 'second-contract' }); }
        await writeJsonAtomic(join(f.root, 'project-state.json'), s);
      }
      await assert.rejects(verifyMultiStateManifest(f.root, await readJson(join(f.root, 'project-state.json')), manifest));
      manifest.status = 'locked'; manifest.lockedByReviewId = 'manifest-human';
      await assert.rejects(compileSeedancePackage({ ...project, assetManifest: manifest }, f.segment.id));
    });
  }
});

test('source importer refuses changed SHA and non-human source approval', async t => {
  const f = await fixture(t, { importAsset: false, contract: false });
  await assert.rejects(importReviewedCanonical(f.root, { sourceProject: f.source, sha256: 'a'.repeat(64), apply: true }), /SHA mismatch/);
  const p = join(f.source, `reviews/${f.canonical.lockedByReviewId}.json`);
  const r = await readJson(p); r.actor = 'system'; r.machineReviewed = true; await writeJsonAtomic(p, r);
  await assert.rejects(importReviewedCanonical(f.root, { sourceProject: f.source, sha256: f.canonical.sha256, apply: true }), /human review/);
});

async function readinessFixture(t) {
  const f = await fixture(t);
  const { manifest } = await compiled(f);
  const state = await readJson(join(f.root, 'project-state.json'));
  // Use legacy upstream gates to isolate next-action's actual asset prerequisites.
  state.workflowVersion = 1;
  await register(f.root, state, { id: 'rubric', type: 'quality_rubric', path: 'rubric.json' }, { id: 'rubric' }, 'system');
  const segmentation = state.artifacts.find(a => a.type === 'segmentation');
  await register(f.root, state, { id: 'segment-contract', type: 'segment_contract', path: 'contract.json', segmentId: f.segment.id }, {
    segmentation: { id: segmentation.id, revision: segmentation.revision, sha256: segmentation.sha256 }
  }, 'system');
  await register(f.root, state, f.prompt, Buffer.from('continuous shot'), 'system');
  await writeJsonAtomic(join(f.root, 'project-state.json'), state);
  manifest.status = 'locked'; manifest.lockedByReviewId = 'manifest-human';
  const path = `assets/${f.segment.id}-asset-manifest.json`;
  await writeJsonAtomic(join(f.root, path), manifest);
  await writeJsonAtomic(join(f.root, 'reviews/manifest-human.json'), { id: 'manifest-human', actor: 'human', decision: 'approved', artifactKind: 'asset_manifest',
    artifactId: manifest.id, segmentId: manifest.segmentId, manifestSha256: await sha256File(join(f.root, path)) });
  return { ...f, manifestPath: path };
}

test('next/readiness/reconcile recognize only fresh verified four-image semantics without retyping story states', async t => {
  const f = await readinessFixture(t);
  const before = await readFile(join(f.root, 'project-state.json'), 'utf8');
  const next = await determineNextActions(f.root);
  assert.equal(next.blocked, false);
  assert.deepEqual(next.actions.map(a => a.id), ['prepare_generation_package']);
  const audit = await auditProjectReadiness(f.root);
  assert.equal(audit.derivedPhase, 'generation_preflight');
  assert.deepEqual(audit.multiStateAssetReadiness.readyArtifactIds, IDS);
  assert.equal(await readFile(join(f.root, 'project-state.json'), 'utf8'), before);
  const reconciled = await reconcileProjectPhase(f.root);
  assert.equal(reconciled.phase, 'generation_preflight');
  assert.deepEqual((await readJson(join(f.root, reconciled.recordPath))).multiStateAssetReadiness.readyArtifactIds, IDS);
  const after = await readJson(join(f.root, 'project-state.json'));
  assert.ok(after.artifacts.filter(a => IDS.slice(1).includes(a.id)).every(a => a.type === 'character_story_state'));
});

test('readiness never grants arbitrary story states and fails closed for missing or mutated contract inputs', async t => {
  for (const attack of ['missing-state', 'state-bytes', 'review', 'source-current', 'manifest', 'missing-contract']) {
    await t.test(attack, async t => {
      const f = await readinessFixture(t);
      const state = await readJson(join(f.root, 'project-state.json'));
      if (attack === 'missing-state') { state.artifacts = state.artifacts.filter(a => a.id !== IDS[2]); await writeJsonAtomic(join(f.root, 'project-state.json'), state); }
      if (attack === 'state-bytes') await writeFile(join(f.root, `assets/images/${IDS[1]}-v2.png`), 'mutated');
      if (attack === 'review') { const path = join(f.root, `reviews/${state.artifacts.find(a => a.id === IDS[1]).lockedByReviewId}.json`); const review = await readJson(path); review.actor = 'system'; review.autoLocked = true; await writeJsonAtomic(path, review); }
      if (attack === 'source-current') { const source = await readJson(join(f.source, 'project-state.json')); source.artifacts[0].status = 'rejected'; await writeJsonAtomic(join(f.source, 'project-state.json'), source); }
      if (attack === 'manifest') { const m = await readJson(join(f.root, f.manifestPath)); m.items[1].sha256 = 'e'.repeat(64); await writeJsonAtomic(join(f.root, f.manifestPath), m); }
      if (attack === 'missing-contract') { state.artifacts = state.artifacts.filter(a => a.type !== 'asset_input_contract'); await writeJsonAtomic(join(f.root, 'project-state.json'), state); }
      const before = await readFile(join(f.root, 'project-state.json'), 'utf8');
      const next = await determineNextActions(f.root);
      assert.equal(next.blocked, true);
      assert.equal(next.actions[0].id, 'repair_project_evidence');
      const audit = await auditProjectReadiness(f.root);
      assert.equal(audit.derivedPhase, null);
      assert.ok(audit.findings.some(f => f.id === 'MULTI_STATE_INPUT_EVIDENCE_INVALID'));
      await assert.rejects(reconcileProjectPhase(f.root), /multi-state evidence is invalid/);
      assert.equal(await readFile(join(f.root, 'project-state.json'), 'utf8'), before);
    });
  }
});

test('an unrelated project cannot promote these same story-state registrations to project assets', async t => {
  const f = await readinessFixture(t);
  const state = await readJson(join(f.root, 'project-state.json'));
  state.projectId = 'unrelated-project';
  state.artifacts = state.artifacts.filter(a => a.type !== 'asset_input_contract');
  await writeJsonAtomic(join(f.root, 'project-state.json'), state);
  const next = await determineNextActions(f.root);
  assert.ok(next.actions.some(a => a.id === 'prepare_project_assets' && IDS.slice(1).every(id => a.missingAssetIds.includes(id))));
});
