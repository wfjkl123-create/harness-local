import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
import { assertLockedAssetInputs } from '../../src/services/asset-service.js';
import { compileSeedancePackage, declaredResponsibilities } from '../../src/services/seedance-package-service.js';
import { pairedFirstFrameManifestItems, pairedFirstFramePayloadSha } from '../../src/services/paired-first-frame-input-contract-service.js';

const digest = value => createHash('sha256').update(value).digest('hex');
const binding = (id, char = 'a') => ({ id, revision: 1, sha256: char.repeat(64), lockedByReviewId: `review-${id}` });
function manifestFixture() {
  const story = binding('story'), segmentation = binding('segmentation', 'b');
  const inputs = [
    { ...binding('cast', 'c'), role: 'cast', path: 'assets/cast.png', assetType: 'cast_overview', pixelAudit: binding('audit-cast') },
    { ...binding('product', 'd'), role: 'product', path: 'assets/product.png', assetType: 'product_reference', pixelAudit: binding('audit-product') },
    { ...binding('opening', 'e'), role: 'firstFrame', path: 'assets/opening.png', assetType: 'initial_blocking', pixelAudit: binding('audit-opening') }
  ];
  const document = { id: 'paired-contract', kind: 'paired_first_frame_input_contract', version: 1,
    projectId: 'isolated-paired-test', segmentId: 'segment-001', characterIds: ['mother', 'daughter'],
    inputStrategy: 'singleImage2video', runtimeAssetId: 'opening', inputs,
    storyPlanBinding: story, segmentationBinding: segmentation };
  const contract = { contractBinding: binding('paired-contract', 'f'), document,
    payloadSha256: pairedFirstFramePayloadSha(document) };
  return { id: 'segment-001-assets', segmentId: 'segment-001', status: 'locked', lockedByReviewId: 'review-manifest',
    inputMode: 'singleImage2video', storyPlanBinding: story,
    sourceArtifactIds: { script: story.id, shotlist: story.id, segmentation: segmentation.id },
    pairedFirstFrameInputContract: contract,
    firstFrameState: { kind: 'paired_first_frame_input', version: 1, assetId: 'opening', assetRevision: 1,
      assetSha256: inputs[2].sha256, profileId: 'paired_opening_frame_v1', contractId: contract.contractBinding.id,
      contractSha256: contract.contractBinding.sha256, storyPlanId: story.id, storyPlanSha256: story.sha256,
      segmentationId: segmentation.id, segmentationSha256: segmentation.sha256 },
    items: pairedFirstFrameManifestItems(contract) };
}

test('paired input structure retains exactly three honest roles and one runtime opening', () => {
  const manifest = manifestFixture();
  assert.equal(assertLockedAssetInputs(manifest), true);
  assert.deepEqual(manifest.items.filter(i => i.excludeFromGeneration !== true).map(i => [i.id, i.type]),
    [['opening', 'paired_opening_frame']]);
  assert.equal(manifest.items.find(i => i.id === 'cast').type, 'cast_overview');
  assert.ok(manifest.items.filter(i => i.id !== 'opening').every(i => i.required === false && i.requiredEvidence === true));
});

test('paired frame or paired state marker cannot masquerade without its contract', () => {
  for (const keepFrame of [true, false]) {
    const manifest = manifestFixture();
    delete manifest.pairedFirstFrameInputContract;
    if (!keepFrame) manifest.items = manifest.items.filter(i => i.type !== 'paired_opening_frame');
    assert.throws(() => assertLockedAssetInputs(manifest), /paired opening frames require/);
  }
});

test('paired contract cannot upload cast/product or smuggle an extra runtime image', () => {
  for (const mutate of [
    m => { m.items[0].excludeFromGeneration = false; m.items[0].required = true; },
    m => { m.items[1].excludeFromGeneration = false; },
    m => { m.items.push({ ...m.items[2], id: 'extra-frame' }); }
  ]) {
    const manifest = manifestFixture(); mutate(manifest);
    assert.throws(() => assertLockedAssetInputs(manifest), /paired first-frame/);
  }
});

test('paired opening-state metadata cannot diverge from its exact contract', () => {
  for (const field of ['assetSha256', 'assetRevision', 'contractId', 'contractSha256', 'storyPlanId',
    'storyPlanSha256', 'segmentationId', 'segmentationSha256', 'profileId', 'version']) {
    const manifest = manifestFixture();
    manifest.firstFrameState[field] = typeof manifest.firstFrameState[field] === 'number' ? 99 : 'changed';
    assert.throws(() => assertLockedAssetInputs(manifest), /paired first-frame/, field);
  }
});

test('rehashed malformed role counts or identity sets do not satisfy paired structure', () => {
  for (const mutate of [
    d => { d.inputs[0].role = 'firstFrame'; },
    d => { d.inputs[0].id = d.inputs[1].id; },
    d => { d.characterIds = ['mother', 'mother']; }
  ]) {
    const manifest = manifestFixture(); const contract = manifest.pairedFirstFrameInputContract;
    mutate(contract.document); contract.payloadSha256 = pairedFirstFramePayloadSha(contract.document);
    manifest.items = pairedFirstFrameManifestItems(contract);
    assert.throws(() => assertLockedAssetInputs(manifest), /exact three roles and two character identities/);
  }
});

test('paired runtime cannot coexist with another frame or character authority contract', () => {
  for (const key of ['twoAgeInputContract', 'multiStateInputContract', 'identityAgeCoverage', 'frameControlContract']) {
    const manifest = manifestFixture(); manifest[key] = {};
    assert.throws(() => assertLockedAssetInputs(manifest), /cannot coexist/);
  }
});

test('paired responsibilities require full structure and never grant unseen body/product geometry or future motion', () => {
  const manifest = manifestFixture(); const opening = manifest.items[2];
  assert.throws(() => declaredResponsibilities([opening], manifest.firstFrameState), /complete paired/);
  const controls = declaredResponsibilities([opening], manifest.firstFrameState, null, manifest).opening.controls;
  assert.deepEqual(controls, ['first_frame_state', 'visible_identity', 'visible_wardrobe', 'visible_scene',
    'lighting', 'camera_framing', 'initial_pose', 'visible_product_appearance']);
  for (const forbidden of ['identity', 'body_shape', 'body_proportion', 'product_structure', 'camera_path', 'action_timing']) {
    assert.equal(controls.includes(forbidden), false);
  }
});

test('paired responsibility declarations cannot substitute another image behind an intact manifest', () => {
  const manifest = manifestFixture();
  const substituted = { ...manifest.items[2], id: 'substitute', sha256: '9'.repeat(64) };
  assert.throws(() => declaredResponsibilities([substituted], manifest.firstFrameState, null, manifest), /exact sole runtime image/);
});

async function packageFixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'paired-package-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, 'prompts'));
  const narration = JSON.stringify({ id: 'narration', shots: [] });
  await writeFile(join(root, 'prompts/narration.json'), narration);
  await writeFile(join(root, 'project-state.json'), JSON.stringify({ projectId: 'isolated-paired-test', artifacts: [] }));
  return { root, projectId: 'isolated-paired-test',
    segments: [{ id: 'segment-001', duration: 14, status: 'locked', lockedByReviewId: 'review-segment',
      projectAssetIds: [], segmentAssetRequirements: [] }],
    artifacts: [{ ...binding('narration'), type: 'shot_narration', segmentId: 'segment-001', status: 'locked', path: 'prompts/narration.json' }],
    prompt: { ...binding('prompt'), type: 'seedance_prompt', segmentId: 'segment-001', status: 'locked',
      path: 'prompts/video.txt', narrationSourceId: 'narration', narrationSha256: digest(narration) },
    assetManifest: manifestFixture() };
}

test('a structurally forged paired contract cannot compile without real persisted story and source approvals', async t => {
  const project = await packageFixture(t);
  await assert.rejects(compileSeedancePackage(project, 'segment-001'), /paired first-frame manifest current story missing/);
});

test('paired compilation rejects a reference-video request before any fallback source can be attached', async t => {
  const project = await packageFixture(t);
  await assert.rejects(compileSeedancePackage(project, 'segment-001', { includeReferenceVideo: true }), /sole approved opening image/);
});

test('legacy single-host identity validation remains strict', () => {
  const manifest = manifestFixture();
  delete manifest.pairedFirstFrameInputContract; delete manifest.firstFrameState;
  manifest.items = [{ ...manifest.items[2], type: 'first_frame_state' }];
  assert.throws(() => assertLockedAssetInputs(manifest), /requires exactly one characterId/);
});
