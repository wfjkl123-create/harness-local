import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { initializeProject } from '../../src/services/project-service.js';
import { createCreativeBrief } from '../../src/services/creative-brief-service.js';
import { createStoryPlan } from '../../src/services/story-plan-service.js';
import { approveArtifact, submitForReview, autoLockArtifact, decideArtifactWithEvidence, rejectArtifact, batchApproveByTypes } from '../../src/services/review-service.js';
import { runCheckpointApprove } from '../../src/commands/checkpoint-approve.js';
import { runAssetVisualAudit } from '../../src/commands/asset-visual-audit.js';
import { runReviewPolicy } from '../../src/commands/review-policy.js';
import { registerArtifact } from '../../src/services/intake-service.js';
import { readJson, writeJsonAtomic } from '../../src/storage/json-store.js';
import { verifyLockedArtifact } from '../../src/services/artifact-file-service.js';
import { mergedReviewNextAction } from '../../src/services/merged-review-next-action.js';
import { persistSegmentation } from '../../src/services/segmentation-workflow-service.js';
import { visibleStepsForProject } from '../../src/domain/workflow-profile.js';
import { machineApproveDelegatedStoryPlan } from '../../src/services/workflow-profile-service.js';
import { creativeBrief } from '../helpers/creative-brief-fixture.js';
import { validPlan } from '../helpers/story-plan-fixture.js';
import { registerSpatialControlModel } from '../../src/services/spatial-control-model-service.js';
import { sha256File } from '../../src/storage/checksum.js';
import { REQUIRED_VISUAL_CHECKS } from '../../src/domain/asset-visual-audit.js';

async function planning() {
  const root = await mkdtemp(join(tmpdir(), 'merged-review-'));
  await initializeProject(root, { projectId: 'STORY-1', workflowVersion: 2, reviewPolicyVersion: 3 });
  const brief = await createCreativeBrief(root, creativeBrief({ projectId: 'STORY-1' }));
  const story = await createStoryPlan(root, validPlan());
  return { root, brief, story };
}

async function approvePlanning(root, story) {
  await submitForReview(root, story.id);
  return runCheckpointApprove(['--project', root, '--checkpoint', 'checkpoint_planning', '--note', 'reviewed both exact plans']);
}

test('new default projects expose three human steps, legacy remains readable and upgrades without changing approvals', async () => {
  const root = await mkdtemp(join(tmpdir(), 'merged-default-'));
  const state = await initializeProject(root, { projectId: 'NEW-1' });
  assert.equal(state.reviewPolicyVersion, 3);
  assert.deepEqual(visibleStepsForProject(state).map(step => step.gate), [1, 4, 5]);
  const legacy = await mkdtemp(join(tmpdir(), 'merged-legacy-'));
  await initializeProject(legacy, { projectId: 'OLD-1', workflowVersion: 2 });
  const paidPath = join(legacy, 'reviews', 'existing-paid-approval.json');
  const paidEvidence = '{"kind":"paid-generation-approval","fingerprint":"unchanged","consumed":false}\n';
  await writeFile(paidPath, paidEvidence);
  const result = await runReviewPolicy(['--project', legacy]);
  assert.equal(result.changedArtifacts, 0);
  assert.equal(result.paidAuthorizationsChanged, false);
  assert.equal(await readFile(paidPath, 'utf8'), paidEvidence);
  assert.equal((await runReviewPolicy(['--project', legacy])).reused, true);
});

test('one merged submission and decision locks both exact planning artifacts atomically', async () => {
  const { root, brief, story } = await planning();
  let state = await readJson(join(root, 'project-state.json'));
  const next = await mergedReviewNextAction(root, state, state.artifacts);
  assert.equal(next.actions[0].id, 'submit_planning_review');
  assert.equal(state.artifacts.find(item => item.id === brief.id).status, 'draft');
  const result = await approvePlanning(root, story);
  assert.equal(result.approvedCount, 2);
  state = await readJson(join(root, 'project-state.json'));
  const reviews = [];
  for (const id of [brief.id, story.id]) {
    const artifact = state.artifacts.find(item => item.id === id);
    await verifyLockedArtifact(root, artifact);
    reviews.push(await readJson(join(root, 'reviews', `${artifact.lockedByReviewId}.json`)));
  }
  assert.equal(reviews[0].planningBundleId, reviews[1].planningBundleId);
  assert.ok(reviews.every(review => review.actor === 'human' && review.planningBindings.length === 2));
  assert.ok(result.capabilityManifestId);
  await assert.rejects(runCheckpointApprove(['--project', root, '--checkpoint', 'checkpoint_preflight', '--note', 'planning is not paid permission']), /no batch-approve/);
  const runs = await readdir(join(root, 'runs'));
  for (const file of runs.filter(name => name.endsWith('.json') && !name.startsWith('._'))) {
    const run = await readJson(join(root, 'runs', file));
    assert.ok(!['runninghub_video', 'libtv_video'].includes(run.kind));
  }
});

test('planning cannot be individually submitted before the story exists or auto-approved', async () => {
  const { root, brief, story } = await planning();
  await assert.rejects(autoLockArtifact(root, story.id, 'shortcut'), /combined human/);
  await assert.rejects(machineApproveDelegatedStoryPlan(root), /combined human/);
  await assert.rejects(approveArtifact(root, brief.id, 'shortcut'), /submit the current merged/);
  await assert.rejects(decideArtifactWithEvidence(root, { artifactId: brief.id, decision: 'approved', note: 'shortcut', evidenceFactory: async () => ({ actor: 'human' }) }), /not awaiting review|merged planning/);
  const rootWithoutStory = await mkdtemp(join(tmpdir(), 'merged-no-story-'));
  await initializeProject(rootWithoutStory, { projectId: 'STORY-1', workflowVersion: 2, reviewPolicyVersion: 3 });
  const draft = await createCreativeBrief(rootWithoutStory, creativeBrief({ projectId: 'STORY-1' }));
  await assert.rejects(submitForReview(rootWithoutStory, draft.id), /requires both/);
});

test('changed story bytes prevent both locks; rejection applies to both pending versions', async () => {
  const { root, brief, story } = await planning();
  await submitForReview(root, story.id);
  const path = join(root, story.path);
  const original = await readFile(path, 'utf8');
  await writeFile(path, original + '\n');
  await assert.rejects(approveArtifact(root, brief.id, 'stale'), /checksum changed/);
  assert.ok((await readJson(join(root, 'project-state.json'))).artifacts.filter(item => [brief.id, story.id].includes(item.id)).every(item => item.status === 'awaiting_review'));
  await writeFile(path, original);
  await rejectArtifact(root, story.id, 'revise both', 'fix direction and shots');
  assert.ok((await readJson(join(root, 'project-state.json'))).artifacts.filter(item => [brief.id, story.id].includes(item.id)).every(item => item.status === 'rejected'));
});

async function assetFixture(mediaKind = 'image') {
  const { root, story } = await planning();
  await approvePlanning(root, story);
  const path = `assets/project/product.${mediaKind === 'audio' ? 'wav' : 'png'}`;
  await writeFile(join(root, path), 'isolated test media');
  const asset = await registerArtifact(root, { id: 'product-1', type: 'project_asset', revision: 1, status: 'draft', path,
    assetType: mediaKind === 'audio' ? 'timing_audio_reference' : 'product_reference', mediaKind });
  const audit = { id: 'audit-1', kind: 'asset_visual_audit', assetId: asset.id, assetType: asset.assetType,
    assetRevision: asset.revision, assetSha256: asset.sha256, decision: 'PASS', mediaKind,
    inspectionMode: mediaKind === 'audio' ? 'multimodal_audio' : 'multimodal_pixels',
    inspectorContextMode: 'clean_zero_context', inspectorTaskId: 'isolated-reviewer-1', observedIdentityCount: 0,
    checks: [{ id: 'asset_role_fidelity', result: 'PASS', evidence: 'fixture only, not real visual acceptance' }],
    blockerCount: 0, reviewedAt: new Date().toISOString() };
  await writeJsonAtomic(join(root, 'assets', 'audit.json'), audit);
  return { root, asset, audit };
}

for (const mediaKind of ['image', 'audio']) {
  test(`${mediaKind} asset automatically locks only after a current independent PASS`, async () => {
    const { root, asset } = await assetFixture(mediaKind);
    await assert.rejects(autoLockArtifact(root, asset.id, 'no evidence'), /asset_visual_audit/);
    const result = await runAssetVisualAudit(['--project', root, '--input', join(root, 'assets', 'audit.json')]);
    assert.ok(result.review);
    const state = await readJson(join(root, 'project-state.json'));
    const locked = state.artifacts.find(item => item.id === asset.id);
    assert.equal(locked.status, 'locked');
    await verifyLockedArtifact(root, locked);
    const review = await readJson(join(root, 'reviews', `${locked.lockedByReviewId}.json`));
    assert.equal(review.actor, 'system');
    assert.equal(review.reviewPolicyVersion, 3);
    assert.equal(review.machineEvidence.visualAuditId, 'audit-1');
    await writeFile(join(root, 'assets', 'audit.json'), 'changed audit evidence');
    await assert.rejects(verifyLockedArtifact(root, locked), /checksum changed/);
  });
}

test('asset FAIL, altered bytes and all human approval shortcuts stay blocked', async () => {
  const { root, asset, audit } = await assetFixture();
  audit.decision = 'FAIL'; audit.blockerCount = 1; audit.checks[0].result = 'FAIL';
  await writeJsonAtomic(join(root, 'assets', 'audit.json'), audit);
  await runAssetVisualAudit(['--project', root, '--input', join(root, 'assets', 'audit.json')]);
  await assert.rejects(autoLockArtifact(root, asset.id, 'failed audit'), /locked asset_visual_audit PASS/);
  await assert.rejects(submitForReview(root, asset.id), /automatic audit/);
  const path = join(root, 'project-state.json');
  const state = await readJson(path);
  state.artifacts.find(item => item.id === asset.id).status = 'awaiting_review';
  await writeJsonAtomic(path, state);
  await assert.rejects(approveArtifact(root, asset.id, 'bypass'), /automatic audit/);
  await assert.rejects(batchApproveByTypes(root, ['project_asset'], 'bypass'), /automatic audit/);
  await assert.rejects(decideArtifactWithEvidence(root, { artifactId: asset.id, decision: 'approved', note: 'bypass', evidenceFactory: async () => ({ actor: 'human' }) }), /automatic audit/);
  await writeFile(join(root, asset.path), 'mutated media');
  await assert.rejects(autoLockArtifact(root, asset.id, 'changed asset'), /checksum changed/);
});

test('a failed asset outside the locked segmentation is retained evidence, not a production blocker', async () => {
  const { root, asset, audit } = await assetFixture();
  audit.decision = 'FAIL'; audit.blockerCount = 1; audit.checks[0].result = 'FAIL';
  await writeJsonAtomic(join(root, 'assets', 'audit.json'), audit);
  await runAssetVisualAudit(['--project', root, '--input', join(root, 'assets', 'audit.json')]);
  const nextFor = async () => {
    const state = await readJson(join(root, 'project-state.json'));
    return mergedReviewNextAction(root, state, state.artifacts);
  };
  assert.equal((await nextFor()).actions[0].id, 'rework_asset');

  const bindsAsset = await persistSegmentation(root, { id: 'segmentation-v1', path: 'segments/segmentation-v1.json',
    segments: [{ id: 'segment-001', duration: 10, status: 'awaiting_review', projectAssetIds: [asset.id] }] });
  await submitForReview(root, bindsAsset.id);
  await autoLockArtifact(root, bindsAsset.id, 'segmentation binds the failed asset');
  assert.equal((await nextFor()).actions[0].id, 'rework_asset');

  const dropsAsset = await persistSegmentation(root, { id: 'segmentation-v2', path: 'segments/segmentation-v2.json', revision: 2,
    segments: [{ id: 'segment-001', duration: 10, status: 'awaiting_review', projectAssetIds: [] }] });
  await submitForReview(root, dropsAsset.id);
  await autoLockArtifact(root, dropsAsset.id, 'segmentation no longer binds the failed asset');
  assert.notEqual((await nextFor())?.actions[0].id, 'rework_asset');
  const state = await readJson(join(root, 'project-state.json'));
  assert.equal(state.artifacts.find(item => item.id === asset.id).status, 'draft');
  await assert.rejects(autoLockArtifact(root, asset.id, 'still no PASS'), /locked asset_visual_audit PASS/);
});

test('spatial model requires independent checks and unchanged linked files before automatic lock', async () => {
  const { root, story } = await planning();
  await approvePlanning(root, story);
  const paths = ['control.blend', 'animatic.mp4', 'start.png', 'end.png'];
  for (const name of paths) await writeFile(join(root, 'assets', name), name);
  const file = async name => ({ path: `assets/${name}`, sha256: await sha256File(join(root, 'assets', name)) });
  const model = {
    schemaVersion: 1, id: 'model-1', projectId: 'STORY-1', segmentId: 'segment-001', revision: 1,
    fidelityTarget: 'faithful', modelingInputMode: 'keyframes_only', blenderProject: await file('control.blend'),
    animatic: { ...await file('animatic.mp4'), durationSec: 15, fps: 24, width: 480, height: 854 },
    cameraMatch: { aspectRatio: '9:16', cutTimesSec: [], validationTimesSec: [0, 15] },
    subjects: [{ subjectId: 'proxy-1', role: 'character', proxyColor: 'gray' }],
    authority: { controls: ['position'], mustNotControl: ['identity'] },
    derivedAssets: [{ id: 'start-1', type: 'director_view_proxy', ...await file('start.png') },
      { id: 'end-1', type: 'director_view_proxy', ...await file('end.png') }],
    validation: { status: 'PASS', comparisonId: 'comparison-1', checks: ['camera', 'blocking', 'contact', 'timing', 'endpoint'] }
  };
  await writeJsonAtomic(join(root, 'assets', 'model.json'), model);
  const artifact = await registerSpatialControlModel(root, join(root, 'assets', 'model.json'));
  const audit = { id: 'model-audit-1', kind: 'asset_visual_audit', assetId: artifact.id, assetType: 'spatial_control_model',
    assetRevision: 1, assetSha256: artifact.sha256, decision: 'PASS', inspectionMode: 'multimodal_pixels',
    inspectorContextMode: 'clean_zero_context', inspectorTaskId: 'model-reviewer-1', observedIdentityCount: 0,
    checks: REQUIRED_VISUAL_CHECKS.spatial_control_model.map(id => ({ id, result: 'PASS', evidence: 'isolated fixture proof' })),
    blockerCount: 0, reviewedAt: new Date().toISOString() };
  await writeJsonAtomic(join(root, 'assets', 'model-audit.json'), audit);
  await writeFile(join(root, 'assets', 'control.blend'), 'changed');
  await assert.rejects(runAssetVisualAudit(['--project', root, '--input', join(root, 'assets', 'model-audit.json')]), /blenderProject.sha256/);
  const state = await readJson(join(root, 'project-state.json'));
  assert.equal(state.artifacts.find(item => item.id === artifact.id).status, 'draft');
  await writeFile(join(root, 'assets', 'control.blend'), 'control.blend');
  const review = await autoLockArtifact(root, artifact.id, 'all model inputs match again');
  assert.equal(review.actor, 'system');
});

for (const decision of ['PASS', 'FAIL']) test(`identity-material profile policy3 requires exact independent ${decision} evidence`, async () => {
  const { root, story } = await planning();
  await approvePlanning(root, story);
  const profile = 'character_identity_material_board_v1';
  const path = 'assets/project/material-board.png';
  await writeFile(join(root, path), 'isolated eight-region board fixture; not real visual acceptance');
  const asset = await registerArtifact(root, { id: 'material-board', type: 'project_asset', revision: 1, status: 'draft', path,
    assetType: profile, mediaKind: 'image', characterId: 'character-a', visualContractVersion: 1 });
  await assert.rejects(autoLockArtifact(root, asset.id, 'without independent audit'), /asset_visual_audit/);
  await assert.rejects(submitForReview(root, asset.id), /automatic audit/);
  const audit = { id: `material-audit-${decision}`, kind: 'asset_visual_audit', assetId: asset.id, assetType: profile,
    assetRevision: 1, assetSha256: asset.sha256, decision, mediaKind: 'image', inspectionMode: 'multimodal_pixels',
    inspectorContextMode: 'clean_zero_context', inspectorTaskId: 'isolated-clean-material-reviewer', observedIdentityCount: 1,
    checks: REQUIRED_VISUAL_CHECKS[profile].map((id, i) => ({ id, result: decision === 'FAIL' && i === 1 ? 'FAIL' : 'PASS', evidence: `isolated fixture evidence for ${id}` })),
    blockerCount: decision === 'FAIL' ? 1 : 0, reviewedAt: new Date().toISOString() };
  const input = join(root, 'assets', 'material-audit.json');
  await writeJsonAtomic(input, audit);
  await runAssetVisualAudit(['--project', root, '--input', input]);
  const state = await readJson(join(root, 'project-state.json'));
  const current = state.artifacts.find(a => a.id === asset.id);
  assert.equal(current.status, decision === 'PASS' ? 'locked' : 'draft');
  if (decision === 'PASS') await verifyLockedArtifact(root, current);
  else await assert.rejects(autoLockArtifact(root, asset.id, 'FAIL cannot become locked'), /asset_visual_audit|stale/);
});
