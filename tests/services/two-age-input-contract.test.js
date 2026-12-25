import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sha256Text } from '../../src/storage/checksum.js';
import { assertLockedAssetInputs } from '../../src/services/asset-service.js';
import { declaredResponsibilities } from '../../src/services/seedance-package-service.js';
import { twoAgePayloadSha, bindTwoAgeInputContract, loadTwoAgeInputContract } from '../../src/services/two-age-input-contract-service.js';
const bind = a => ({ id: a.id, revision: a.revision, sha256: a.sha256, lockedByReviewId: a.lockedByReviewId });
function fixture() {
  const story = { id: 'story', revision: 1, sha256: 'c'.repeat(64), lockedByReviewId: 'review-story', status: 'locked', type: 'story_plan' };
  const items = ['young', 'aged'].map((id, i) => ({ id, revision: 1, sha256: (i ? 'b' : 'a').repeat(64), lockedByReviewId: `review-${id}`, status: 'locked', type: 'character_identity_single_view', assetType: 'character_front_face_closeup_v1', mediaKind: 'image', characterId: 'woman-a', visualContractVersion: 1, visualAuditId: `audit-${id}` }));
  const d = { id: 'two-age', kind: 'two_age_identity_input_contract', version: 1, segmentId: 'segment-001', storyPlanBinding: bind(story), characterId: 'woman-a', identityOwnerId: 'young', ageStateOnlyId: 'aged', inputStrategy: 'mixed2video', pair: items.map(bind) };
  const c = { document: d, payloadSha256: twoAgePayloadSha(d), contractBinding: { id: d.id, revision: 1, sha256: 'd'.repeat(64), lockedByReviewId: 'system-review' } };
  const manifest = bindTwoAgeInputContract({ verifiedTwoAgeInputContract: c }, story, { segmentId: d.segmentId, sourceArtifactIds: { script: story.id, shotlist: story.id }, items });
  return { story, c, manifest };
}
test('pure reviewed two-age contract gives one identity owner and age-only terminal state', () => {
  const { manifest } = fixture();
  assert.equal(assertLockedAssetInputs(manifest), true);
  const roles = declaredResponsibilities(manifest.items, null, null, manifest);
  assert.ok(roles.young.controls.includes('identity'));
  assert.deepEqual(roles.aged.controls, ['age_state']);
});
test('missing contract, changed bytes/review/story, extra identity and tampered contract fail closed', () => {
  for (const change of ['missing', 'sha', 'review', 'third', 'story', 'payload', 'identity-authority']) {
    const { manifest: m } = fixture();
    if (change === 'missing') delete m.twoAgeInputContract;
    if (change === 'sha') m.items[1].sha256 = 'e'.repeat(64);
    if (change === 'review') delete m.items[1].lockedByReviewId;
    if (change === 'third') m.items.push({ ...m.items[0], id: 'third' });
    if (change === 'story') m.storyPlanBinding.sha256 = 'e'.repeat(64);
    if (change === 'payload') m.twoAgeInputContract.document.identityOwnerId = 'aged';
    if (change === 'identity-authority') m.items[1].mustNotControl = ['camera'];
    assert.throws(() => assertLockedAssetInputs(m), undefined, change);
  }
});
test('contract source loads only actual locked bytes and exact human approvals', async () => {
  const root = await mkdtemp(join(tmpdir(), 'two-age-'));
  try {
    await mkdir(join(root, 'reviews'));
    const { story, c, manifest } = fixture();
    const artifacts = [story, ...manifest.items.map(i => ({ ...i, type: 'project_asset' }))];
    for (const a of artifacts) {
      a.path = `${a.id}.json`;
      const text = JSON.stringify({ id: a.id });
      await writeFile(join(root, a.path), text);
      a.sha256 = sha256Text(text);
      await writeFile(join(root, 'reviews', `${a.lockedByReviewId}.json`), JSON.stringify({ actor: 'human', decision: 'approved', artifactId: a.id, artifactSha256: a.sha256 }));
    }
    c.document.storyPlanBinding = bind(story);
    c.document.pair = artifacts.slice(1).map(bind);
    const contract = { id: c.document.id, revision: 1, type: 'asset_input_contract', segmentId: manifest.segmentId, status: 'locked', lockedByReviewId: 'system-review', path: 'contract.json' };
    const raw = JSON.stringify(c.document);
    contract.sha256 = sha256Text(raw);
    await writeFile(join(root, contract.path), raw);
    await writeFile(join(root, 'reviews/system-review.json'), JSON.stringify({ actor: 'system', autoLocked: true, decision: 'approved', artifactId: contract.id, artifactSha256: contract.sha256 }));
    const executionContract = { ...contract, id: 'full-execution', type: 'segment_contract', revision: 2, path: 'execution.json', lockedByReviewId: 'execution-review' };
    const executionRaw = JSON.stringify({ id: executionContract.id, audioExecutionPlan: { strategy: 'independent_generation' }, executionControlContract: { mode: 'single_shot' } });
    executionContract.sha256 = sha256Text(executionRaw);
    await writeFile(join(root, executionContract.path), executionRaw);
    await writeFile(join(root, 'reviews/execution-review.json'), JSON.stringify({ actor: 'system', autoLocked: true, decision: 'approved', artifactId: executionContract.id, artifactSha256: executionContract.sha256 }));
    contract.revision = 99;
    const project = { artifacts: [...artifacts, contract, executionContract] };
    const selectedExecution = project.artifacts.filter(a => a.type === 'segment_contract' && a.segmentId === manifest.segmentId && a.status === 'locked').sort((a, b) => b.revision - a.revision)[0];
    assert.equal(selectedExecution.id, executionContract.id);
    assert.deepEqual(JSON.parse(await (await import('node:fs/promises')).readFile(join(root, selectedExecution.path), 'utf8')).audioExecutionPlan, { strategy: 'independent_generation' });
    assert.equal((await loadTwoAgeInputContract(root, project, story, manifest.segmentId)).document.identityOwnerId, 'young');
    const { verifyAssetManifestEvidence } = await import('../../src/services/asset-manifest-evidence-service.js');
    const loaded = await loadTwoAgeInputContract(root, project, story, manifest.segmentId);
    const exactManifest = bindTwoAgeInputContract({ verifiedTwoAgeInputContract: loaded }, story, {
      id: 'segment-001-asset-manifest', segmentId: manifest.segmentId, sourceArtifactIds: { script: story.id, shotlist: story.id },
      lockedByReviewId: 'manifest-review', items: artifacts.slice(1).map(a => ({ ...a, type: 'character_identity_single_view', scope: 'project' }))
    });
    const manifestRaw = JSON.stringify(exactManifest);
    await writeFile(join(root, 'manifest.json'), manifestRaw);
    await writeFile(join(root, 'reviews/manifest-review.json'), JSON.stringify({ id: 'manifest-review', actor: 'human', artifactKind: 'asset_manifest', artifactId: exactManifest.id, segmentId: exactManifest.segmentId, decision: 'approved', manifestSha256: sha256Text(manifestRaw) }));
    await verifyAssetManifestEvidence(root, project, exactManifest, 'manifest.json');
    const altered = structuredClone(exactManifest);
    altered.twoAgeInputContract.contractBinding.sha256 = 'e'.repeat(64);
    await assert.rejects(verifyAssetManifestEvidence(root, project, altered, 'manifest.json'), /contract evidence changed/);

    await writeFile(join(root, 'reviews/review-aged.json'), JSON.stringify({ actor: 'system', machineReviewed: true, decision: 'approved', artifactId: 'aged', artifactSha256: artifacts[2].sha256 }));
    await assert.rejects(loadTwoAgeInputContract(root, project, story, manifest.segmentId), /human approvals/);
    await writeFile(join(root, contract.path), `${raw} `);
    await assert.rejects(loadTwoAgeInputContract(root, project, story, manifest.segmentId), /checksum changed/);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('Shotlist compilation permits the exact two ages and still rejects absent contract and a third current identity', async () => {
  const { compileAssetManifest } = await import('../../src/services/asset-service.js');
  const { story, c, manifest } = fixture();
  story.path = 'story.json';
  const assets = manifest.items.map(i => ({ ...i, path: `${i.id}.png`, type: 'project_asset' }));
  const audits = assets.map(a => ({ id: a.visualAuditId, type: 'asset_visual_audit', revision: 1, path: `${a.visualAuditId}.json`, status: 'locked', lockedByReviewId: `review-${a.visualAuditId}`, assetId: a.id, assetType: a.assetType, assetRevision: a.revision, assetSha256: a.sha256, decision: 'PASS', inspectionMode: 'multimodal_pixels', inspectorContextMode: 'clean_zero_context', inspectorTaskId: 'independent-agent', observedIdentityCount: 1, blockerCount: 0 }));
  const segment = { id: 'segment-001', status: 'locked', lockedByReviewId: 'segment-review', previousSegmentId: null, nextSegmentId: null, projectAssetIds: ['young', 'aged'], segmentAssetRequirements: ['character_identity_single_view'] };
  const project = { workflowVersion: 2, artifacts: [story, ...assets, ...audits], segments: [segment], verifiedStoryPlanId: story.id, verifiedStoryPlanPayloadSha256: story.sha256, verifiedStoryPlanPayload: { id: story.id, characters: [{ characterId: 'woman-a' }], shotPlanning: { mode: 'shotlist', shots: [{ segmentId: segment.id, characterIds: ['woman-a'] }] } }, verifiedTwoAgeInputContract: c };
  const result = compileAssetManifest(project, segment);
  assert.equal(assertLockedAssetInputs(result), true);
  assert.equal(result.items.length, 2);
  delete project.verifiedTwoAgeInputContract;
  assert.throws(() => compileAssetManifest(project, segment), /exactly one current/);
  project.verifiedTwoAgeInputContract = c;
  project.artifacts.push({ ...assets[0], id: 'third' });
  assert.throws(() => compileAssetManifest(project, segment), /two-age/);
});

test('asset input contract registers as draft and auto-locks directly without submit-review', async () => {
  const { initializeProject } = await import('../../src/services/project-service.js');
  const { runRegisterArtifact } = await import('../../src/commands/register-artifact.js');
  const { runAutoLockArtifact } = await import('../../src/commands/auto-lock-artifact.js');
  const { verifyLockedArtifact } = await import('../../src/services/artifact-file-service.js');
  const { readJson } = await import('../../src/storage/json-store.js');
  const root = await mkdtemp(join(tmpdir(), 'two-age-registration-'));
  try {
    await initializeProject(root, { projectId: 'two-age-test' });
    const { c } = fixture();
    await writeFile(join(root, 'brief/age-inputs.json'), JSON.stringify(c.document));
    const descriptorPath = join(root, 'brief/age-descriptor.json');
    const descriptor = { id: c.document.id, type: 'asset_input_contract', revision: 99, status: 'draft', segmentId: c.document.segmentId, path: 'brief/age-inputs.json' };
    await writeFile(descriptorPath, JSON.stringify(descriptor));
    await runRegisterArtifact(['--project', root, '--input', descriptorPath]);
    const review = await runAutoLockArtifact(['--project', root, '--artifact', descriptor.id, '--note', 'Existing exact human approvals; no scope change']);
    assert.equal(review.actor, 'system');
    assert.equal(review.autoLocked, true);
    const state = await readJson(join(root, 'project-state.json'));
    const artifact = state.artifacts.find(a => a.id === descriptor.id);
    assert.equal(artifact.status, 'locked');
    await verifyLockedArtifact(root, artifact);
    assert.equal(state.artifacts.filter(a => a.type === 'segment_contract').length, 0);
  } finally { await rm(root, { recursive: true, force: true }); }
});
