import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { compileSeedance25VideoEditExecution, inspectSeedance25VideoEditExecutionPackage } from '../../src/services/seedance25-video-edit-execution-service.js';

const hash = text => createHash('sha256').update(text).digest('hex');
const json = value => JSON.stringify(value, null, 2) + '\n';
async function fixture(t, resolution = '480p') {
  const root = await mkdtemp(join(tmpdir(), 'seedance25-edit-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  for (const dir of ['assets', 'reviews', 'prompts/segment-001']) await mkdir(join(root, dir), { recursive: true });
  const items = [
    { id: 'failed-video', path: 'assets/source.mp4', type: 'project_asset' },
    { id: 'character', path: 'assets/character.png', type: 'project_asset' },
    { id: 'timing', path: 'assets/timing.wav', type: 'segment_asset' },
    { id: 'narration', path: 'assets/narration.json', type: 'shot_narration' }
  ];
  const artifacts = [];
  for (const item of items) {
    const bytes = 'isolated-fixture-' + item.id;
    await writeFile(join(root, item.path), bytes);
    item.sha256 = hash(bytes);
    const lockedByReviewId = 'review-' + item.id;
    await writeFile(join(root, 'reviews', lockedByReviewId + '.json'), json({ id: lockedByReviewId, actor: 'human', decision: 'approved', artifactId: item.id, artifactSha256: item.sha256 }));
    artifacts.push({ ...item, segmentId: 'segment-001', revision: 1, status: 'locked', lockedByReviewId });
  }
  const source = items[0], image = items[1], timing = items[2], narration = items[3];
  const derived = { id: 'silent-source', path: 'assets/silent.mp4', sha256: hash('silent-bytes'), derivedFromArtifactId: source.id };
  await writeFile(join(root, derived.path), 'silent-bytes');
  const prompt = '@素材[character]只控制人物身份和衣着。@素材[silent-source]只控制固定机位、空间和动作时序，不控制身份。固定中景，人物看向柜台，整理米色衣料，结束双手停在台面。无对白，只有布料触碰声。';
  const promptPath = 'prompts/segment-001/source.txt';
  await writeFile(join(root, promptPath), prompt);
  const state = { projectId: 'repair-project', activeSegmentId: 'segment-001', artifacts };
  await writeFile(join(root, 'project-state.json'), json(state));
  const unit = {
    schemaVersion: 1, id: 'segment-001', projectId: state.projectId, segmentId: 'segment-001', model: 'Seedance 2.5', operation: 'video_edit', duration: 8, editorialDuration: 8,
    sourceAuthority: source, sourceVideo: derived, images: [image], timingAudioEvidence: { ...timing, runtimeUpload: false },
    prompt: { path: promptPath, sha256: hash(prompt), narrationSourceId: narration.id, narrationSha256: narration.sha256 },
    generationContract: { modeType: 'videoEdit2video', ratio_auto: 'adaptive', duration_auto: 0, resolution, enableSound: true, paidGenerationSubmitted: false },
    mediaResponsibilities: { character: { controls: ['identity'], mustNotControl: ['motion'] }, 'silent-source': { controls: ['motion_space'], mustNotControl: ['identity_product'] } },
    executionControlContract: { version: 1, plannedShotCount: 1, generatedUnitShotCount: 1, executionUnitStrategy: 'single_take', requiresIndependentShotControl: false, platformCapability: { surface: 'videoEdit2video', profileId: 'seedance25-edit', parameter: 'single_take', exposed: false, enabled: false, evidence: 'isolated local fixture' } }
  };
  return { root, unit, state };
}
async function register(root, state, value) {
  const path = 'prompts/segment-001/seedance25-video-edit-package.json';
  value.executionPromptPath = 'prompts/segment-001/execution.txt';
  await writeFile(join(root, value.executionPromptPath), value.executionPrompt);
  const bytes = json(value);
  await writeFile(join(root, path), bytes);
  const id = 'edit-package', lockedByReviewId = 'review-edit-package';
  state.artifacts.push({ id, type: 'execution_package', path, sha256: hash(bytes), status: 'locked', lockedByReviewId });
  await writeFile(join(root, 'reviews', lockedByReviewId + '.json'), json({ id: lockedByReviewId, actor: 'human', decision: 'approved', artifactId: id, artifactSha256: hash(bytes) }));
  await writeFile(join(root, 'project-state.json'), json(state));
}

test('dynamic project source and all supported resolutions round-trip without upgrade', async t => {
  for (const resolution of ['480p', '720p', '1080p']) {
    const { root, unit, state } = await fixture(t, resolution);
    const value = await compileSeedance25VideoEditExecution(root, unit);
    assert.equal(value.projectId, 'repair-project');
    assert.equal(value.resolution, resolution);
    assert.deepEqual(value.compiledFrom.sourceAuthority, { id: unit.sourceAuthority.id, path: unit.sourceAuthority.path, sha256: unit.sourceAuthority.sha256 });
    assert.equal(value.videoInputs.length, 1);
    assert.deepEqual(value.audioInputs, []);
    await register(root, state, value);
    const result = await inspectSeedance25VideoEditExecutionPackage(root, unit.id, { libtvProjectUuid: 'fixture', nodeName: 'SH01' });
    assert.equal(result.fingerprint.segmentId, unit.segmentId);
    assert.equal(result.fingerprint.generationContract.request.resolution, resolution);
    assert.equal(result.fingerprint.generationContract.request.ratio_auto, 'adaptive');
    assert.equal(result.fingerprint.generationContract.request.duration_auto, 0);
    assert.equal(result.input.resolution, resolution);
    assert.equal(result.plan.resolution, resolution);
  }
});

test('rejects wrong current project, missing new authority and unsupported resolution', async t => {
  const { root, unit } = await fixture(t);
  await assert.rejects(() => compileSeedance25VideoEditExecution(root, { ...unit, projectId: 'wrong-project' }), /current project state/);
  await assert.rejects(() => compileSeedance25VideoEditExecution(root, { ...unit, sourceAuthority: undefined }), /sourceAuthority must be an object/);
  await assert.rejects(() => compileSeedance25VideoEditExecution(root, { ...unit, generationContract: { ...unit.generationContract, resolution: '4k' } }), /resolution=480p/);
});

test('fails closed on authority binding, derived provenance, narration, prompt and timing checksums', async t => {
  const { root, unit } = await fixture(t);
  await assert.rejects(() => compileSeedance25VideoEditExecution(root, { ...unit, sourceAuthority: { ...unit.sourceAuthority, sha256: '0'.repeat(64) } }), /registry binding changed/);
  await assert.rejects(() => compileSeedance25VideoEditExecution(root, { ...unit, sourceVideo: { ...unit.sourceVideo, derivedFromArtifactId: 'other' } }), /exact source authority provenance/);
  await assert.rejects(() => compileSeedance25VideoEditExecution(root, { ...unit, prompt: { ...unit.prompt, narrationSha256: '0'.repeat(64) } }), /registry binding changed/);
  await writeFile(join(root, unit.prompt.path), 'changed');
  await assert.rejects(() => compileSeedance25VideoEditExecution(root, unit), /source prompt checksum changed/);
});

test('rejects runtime audio and stale media review rather than relaxing schema', async t => {
  const { root, unit } = await fixture(t);
  await assert.rejects(() => compileSeedance25VideoEditExecution(root, { ...unit, timingAudioEvidence: { ...unit.timingAudioEvidence, runtimeUpload: true } }), /runtimeUpload=false/);
  await writeFile(join(root, 'reviews/review-character.json'), json({ actor: 'human', decision: 'approved', artifactId: 'character', artifactSha256: '0'.repeat(64) }));
  await assert.rejects(() => compileSeedance25VideoEditExecution(root, unit), /review checksum binding/);
});

test('inspection rechecks authority, current project, timing evidence and exact locked package', async t => {
  const { root, unit, state } = await fixture(t);
  const value = await compileSeedance25VideoEditExecution(root, unit);
  await register(root, state, value);
  await writeFile(join(root, unit.sourceAuthority.path), 'changed-source');
  await assert.rejects(() => inspectSeedance25VideoEditExecutionPackage(root, unit.id), /artifact checksum changed/);
  await writeFile(join(root, unit.sourceAuthority.path), 'isolated-fixture-failed-video');
  state.projectId = 'different';
  await writeFile(join(root, 'project-state.json'), json(state));
  await assert.rejects(() => inspectSeedance25VideoEditExecutionPackage(root, unit.id), /current project state/);
  state.projectId = unit.projectId;
  await writeFile(join(root, 'project-state.json'), json(state));
  await writeFile(join(root, unit.timingAudioEvidence.path), 'changed-timing');
  await assert.rejects(() => inspectSeedance25VideoEditExecutionPackage(root, unit.id), /artifact checksum changed/);
  await writeFile(join(root, 'prompts/segment-001/seedance25-video-edit-package.json'), json({ ...value, resolution: '1080p' }));
  await assert.rejects(() => inspectSeedance25VideoEditExecutionPackage(root, unit.id), /exactly one registered locked artifact/);
});

test('legacy source default is restricted to the original project and segment', async t => {
  const { root, unit } = await fixture(t, '1080p');
  const legacy = { ...unit, projectId: 'runwei-6air-invisible-depth-remake-001', sourceAuthority: undefined };
  await assert.rejects(() => compileSeedance25VideoEditExecution(root, legacy), /current project state/);
  await assert.rejects(() => compileSeedance25VideoEditExecution(root, { ...legacy, segmentId: 'segment-002' }), /sourceAuthority must be an object/);
});

test('native edit inspection proves local audio isolation to the operation guard', async t => {
  const { assertLibTvOperationSpec } = await import('../../src/services/operation-spec-service.js');
  const { buildLibTvVideoPlan } = await import('../../src/services/libtv-video-generation-service.js');
  const { root, unit, state } = await fixture(t);
  await register(root, state, await compileSeedance25VideoEditExecution(root, unit));
  await mkdir(join(root, 'brief'), { recursive: true });
  await writeFile(join(root, 'brief/operation-spec.json'), json({
    schemaVersion: 1, projectId: unit.projectId, revision: 1, mode: 'production', purpose: 'edit existing video',
    source: { path: unit.prompt.path, reason: 'isolated native-edit fixture' },
    allowedChanges: ['identity'], invariants: ['motion', 'source audio'],
    parameters: { resolution: '480p', ratio: 'adaptive', enableSound: true },
    references: [{ id: unit.timingAudioEvidence.id, path: unit.timingAudioEvidence.path,
      sha256: unit.timingAudioEvidence.sha256, mediaKind: 'audio', purpose: 'local timing only',
      forbiddenTransfer: ['runtime audio upload'], bindingStatus: 'recorded',
      executionRole: 'analysis_only_evidence', generationInputAllowed: false }]
  }));
  const inspected = await inspectSeedance25VideoEditExecutionPackage(root, unit.id);
  assert.equal((await assertLibTvOperationSpec(root, inspected, unit.model)).status, 'consistent');
  const plan = await buildLibTvVideoPlan(root, unit.id, {
    projectUuid: 'a'.repeat(32), nodeName: 'native-edit-audio-isolation', model: unit.model,
    inspect: inspectSeedance25VideoEditExecutionPackage
  });
  assert.deepEqual(plan.mediaUploads.map(({ sourceMediaId, sourceMediaSha256 }) => ({ sourceMediaId, sourceMediaSha256 })), [
    { sourceMediaId: unit.images[0].id, sourceMediaSha256: unit.images[0].sha256 },
    { sourceMediaId: unit.sourceVideo.id, sourceMediaSha256: unit.sourceVideo.sha256 }
  ]);
  assert.equal(plan.mediaUploads.some(upload => upload.type === 'audio'), false);
  for (const bucket of ['images', 'videos', 'audio']) {
    const aliased = structuredClone(inspected);
    aliased.fingerprint.inputMedia[bucket].push({ id: 'aliased-local-audio', sha256: unit.timingAudioEvidence.sha256 });
    await assert.rejects(assertLibTvOperationSpec(root, aliased, unit.model), /forbidden_input_asset_authority/);
  }
  const incomplete = structuredClone(inspected);
  delete incomplete.fingerprint.inputMedia.audio;
  await assert.rejects(assertLibTvOperationSpec(root, incomplete, unit.model), /reference_binding_not_recorded/);
});


test('video edit authorized audio-off survives compilation, locking and exact inspection', async t => {
 const { root, unit, state } = await fixture(t);
 unit.generationContract.enableSound = false;
 await assert.rejects(compileSeedance25VideoEditExecution(root, unit), /generated audio/);
 unit.executionRequirementOverrides = { generatedAudio: { requirement: 'generatedAudio', value: false,
 projectId: unit.projectId, scopeId: unit.segmentId, sourceReference: 'conversation:explicit-user-request', requestText: '此段关闭生成声音' }};
 const value = await compileSeedance25VideoEditExecution(root, unit);
 await register(root, state, value);
 const result = await inspectSeedance25VideoEditExecutionPackage(root, unit.id, {libtvProjectUuid: 'fixture', nodeName: 'SH01'});
 assert.equal(result.input.generateAudio, false);
 assert.equal(result.fingerprint.generationContract.request.enableSound, false);
 assert.deepEqual(result.fingerprint.generationContract.executionRequirements.executionRequirementOverrides, unit.executionRequirementOverrides);
});
