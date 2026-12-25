import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, readFile, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { compileSeedance25StandardExecution, inspectSeedance25StandardExecutionPackage } from '../../src/services/seedance25-standard-execution-service.js';
import { runCompileSeedance25Standard } from '../../src/commands/compile-seedance25-standard.js';

import { NO_SYMLINK } from '../helpers/platform.js';
const hash = value => createHash('sha256').update(value).digest('hex');
const jsonText = value => `${JSON.stringify(value, null, 2)}\n`;

async function fixture() {
  const root = await mkdtemp(join(tmpdir(), 'seedance25-standard-'));
  for (const directory of ['assets', 'outputs', 'prompts/unit-20', 'reviews']) await mkdir(join(root, directory), { recursive: true });
  const media = [
    { id: 'character-v1', type: 'project_asset', path: 'assets/character.png', bytes: 'character-bytes' },
    { id: 'depth-v1', type: 'segment_asset', path: 'outputs/depth.mp4', bytes: 'depth-bytes' },
    { id: 'audio-v1', type: 'segment_asset', path: 'assets/audio.wav', bytes: 'audio-bytes' }
  ];
  const artifacts = [];
  for (const item of media) {
    const sha256 = hash(item.bytes);
    const reviewId = `review-${item.id}`;
    await writeFile(join(root, item.path), item.bytes);
    await writeFile(join(root, 'reviews', `${reviewId}.json`), jsonText({
      id: reviewId, artifactId: item.id, decision: 'approved', actor: 'human', artifactSha256: sha256
    }));
    artifacts.push({
      id: item.id, type: item.type, segmentId: item.type === 'segment_asset' ? 'segment-001' : undefined,
      revision: 1, status: 'locked', path: item.path, sha256, lockedByReviewId: reviewId
    });
    item.sha256 = sha256;
  }
  const promptPath = 'prompts/unit-20/source-prompt.txt';
  const prompt = '@素材[character-v1]只控制人物身份。@素材[depth-v1]只控制固定机位与动作时序。@素材[audio-v1]只控制对白时钟。0-5秒：人物看到产品，视线移向手指，身体略微靠近。5-15秒：她说到舒服后才靠近镜头，开口说：“真的很舒服。”听者从镜头看见她的呼吸变化，肩膀放松，没有立刻移开视线。15-20秒：她选择继续看向镜头，手指松开布料，最后保持原位，留下呼吸余波。\n';
  await writeFile(join(root, promptPath), prompt);
  const promptSha256 = hash(prompt);
  const reportPath = 'prompts/unit-20/performance-report.json';
  await writeFile(join(root, reportPath), jsonText({
    status: 'PASS', profile: 'dialogue', duration: 20,
    promptPath: join(root, promptPath), promptSha256, findings: []
  }));
  const binding = {
    images: [{ assetId: media[0].id, path: media[0].path, sha256: media[0].sha256, status: 'locked' }],
    videos: [{ assetId: media[1].id, path: media[1].path, sha256: media[1].sha256, status: 'locked', durationSec: 20 }],
    audios: [{ assetId: media[2].id, path: media[2].path, sha256: media[2].sha256, status: 'locked', durationSec: 20 }]
  };
  const bindingPath = 'prompts/unit-20/media-binding.json';
  const bindingText = jsonText(binding);
  await writeFile(join(root, bindingPath), bindingText);
  await writeFile(join(root, 'project-state.json'), jsonText({
    projectId: 'fixture-project', phase: 'gate3_locked', activeSegmentId: 'segment-001', blockedReason: null,
    artifacts, updatedAt: '2026-08-27T00:00:00.000Z'
  }));
  const unit = {
    schemaVersion: 1, id: 'unit-20', projectId: 'fixture-project', segmentId: 'segment-001', status: 'draft',
    model: 'Seedance 2.5', operation: 'standard',
    generationContract: {
      durationSec: 20, aspectRatio: '9:16', resolution: '720p', generateAudio: true,
      enableSound: true, paidGenerationSubmitted: false
    },
    prompt: { path: promptPath, sha256: promptSha256, narrativePerformanceReport: reportPath },
    mediaBinding: { path: bindingPath, sha256: hash(bindingText) },
    mediaResponsibilities: {
      'character-v1': { controls: ['identity'], mustNotControl: ['scene'] },
      'depth-v1': { controls: ['motion_timing'], mustNotControl: ['identity'] },
      'audio-v1': { controls: ['dialogue_timing'], mustNotControl: ['visual_identity'] }
    },
    executionControlContract: {
      version: 1, plannedShotCount: 1, generatedUnitShotCount: 1,
      executionUnitStrategy: 'single_take', requiresIndependentShotControl: false,
      platformCapability: {
        surface: 'Doubao Seedance 2.5 standard', profileId: 'seedance-2.5-standard',
        parameter: 'single_continuous_take', exposed: false, enabled: false,
        evidence: 'planning-only; live readback intentionally pending'
      }
    }
  };
  return { root, unit };
}

test('compiles a dynamic 20-second 9:16 720p standard package with exact locked inputs', async () => {
  const { root, unit } = await fixture();
  const result = await compileSeedance25StandardExecution(root, unit);
  assert.equal(result.kind, 'seedance25_standard_execution_package');
  assert.equal(result.duration, 20);
  assert.equal(result.ratio, '9:16');
  assert.equal(result.resolution, '720p');
  assert.equal(result.generateAudio, true);
  assert.equal(result.enableSound, true);
  assert.equal(result.imageInputs.length, 1);
  assert.equal(result.videoInputs.length, 1);
  assert.equal(result.audioInputs.length, 1);
  assert.equal(result.mediaBindings.length, 3);
  assert.equal(result.status, 'draft_pending_dual_source_verification');
  assert.equal(result.canvasPreparationAllowed, false);
  assert.match(result.executionPrompt, /@图1/u);
  assert.match(result.executionPrompt, /@视频1/u);
  assert.match(result.executionPrompt, /@音频1/u);
});

test('rejects a locked final-remux-only audio as model generation input', async () => {
  const { root, unit } = await fixture();
  const state = JSON.parse(await readFile(join(root, 'project-state.json'), 'utf8'));
  state.artifacts.find(a => a.id === 'audio-v1').generationInputAllowed = false;
  await writeFile(join(root, 'project-state.json'), jsonText(state));
  await assert.rejects(compileSeedance25StandardExecution(root, unit), /forbidden as a generation input/);
});

test('rejects unsupported duration and stale performance-report duration', async () => {
  const { root, unit } = await fixture();
  await assert.rejects(
    () => compileSeedance25StandardExecution(root, {
      ...unit, generationContract: { ...unit.generationContract, durationSec: 31 }
    }),
    /between 4 and 30/
  );
  const reportPath = join(root, unit.prompt.narrativePerformanceReport);
  const stale = { status: 'PASS', duration: 15, promptPath: join(root, unit.prompt.path), promptSha256: unit.prompt.sha256 };
  await writeFile(reportPath, jsonText(stale));
  await assert.rejects(() => compileSeedance25StandardExecution(root, unit), /duration must match/);
});

test('rejects unsafe unit ids before deriving any output path', async () => {
  const { root, unit } = await fixture();
  await assert.rejects(
    () => compileSeedance25StandardExecution(root, { ...unit, id: '../../outside' }),
    /safe characters/
  );
});

test('CLI rejects an execution-unit symlink that escapes the project', { skip: NO_SYMLINK }, async () => {
  const { root, unit } = await fixture();
  const outside = await mkdtemp(join(tmpdir(), 'seedance25-outside-'));
  const outsideInput = join(outside, 'unit.json');
  await writeFile(outsideInput, jsonText(unit));
  const linkedInput = join(root, 'unit-link.json');
  await symlink(outsideInput, linkedInput);
  await assert.rejects(
    () => runCompileSeedance25Standard(['--project', root, '--input', linkedInput]),
    /must stay inside the project root/
  );
});

test('accepts the documented 4 and 30 second boundaries and rejects 3 seconds', async () => {
  for (const durationSec of [4, 30]) {
    const { root, unit } = await fixture();
    const reportPath = join(root, unit.prompt.narrativePerformanceReport);
    await writeFile(reportPath, jsonText({
      status: 'PASS', profile: 'dialogue', duration: durationSec,
      promptPath: join(root, unit.prompt.path), promptSha256: unit.prompt.sha256, findings: []
    }));
    const result = await compileSeedance25StandardExecution(root, {
      ...unit, generationContract: { ...unit.generationContract, durationSec }
    });
    assert.equal(result.duration, durationSec);
  }
  const { root, unit } = await fixture();
  await assert.rejects(
    () => compileSeedance25StandardExecution(root, {
      ...unit, generationContract: { ...unit.generationContract, durationSec: 3 }
    }),
    /between 4 and 30/
  );
});

test('fails closed on a stale locked-media review or a non-passing dual-source report', async () => {
  const stale = await fixture();
  await writeFile(join(stale.root, 'reviews', 'review-character-v1.json'), jsonText({
    id: 'review-character-v1', artifactId: 'character-v1', decision: 'approved', actor: 'human', artifactSha256: '0'.repeat(64)
  }));
  await assert.rejects(
    () => compileSeedance25StandardExecution(stale.root, stale.unit),
    /review checksum binding does not match/
  );

  const dual = await fixture();
  const dualPath = 'prompts/unit-20/dual-source.json';
  await writeFile(join(dual.root, dualPath), jsonText({
    finalStatus: 'VERIFIED_FAIL', prompt: { path: dual.unit.prompt.path, sha256: dual.unit.prompt.sha256 }
  }));
  await assert.rejects(
    () => compileSeedance25StandardExecution(dual.root, {
      ...dual.unit, prompt: { ...dual.unit.prompt, dualSourceVerification: dualPath }
    }),
    /must verify and bind the exact current prompt SHA/
  );
});

test('CLI rejects an existing output-directory symlink that escapes the project', { skip: NO_SYMLINK }, async () => {
  const { root, unit } = await fixture();
  const outside = await mkdtemp(join(tmpdir(), 'seedance25-output-'));
  const escapedOutput = join(outside, 'output-unit');
  await mkdir(escapedOutput);
  await symlink(escapedOutput, join(root, 'prompts', 'output-unit'));
  const safeUnit = { ...unit, id: 'output-unit' };
  const inputPath = join(root, 'output-unit.json');
  await writeFile(inputPath, jsonText(safeUnit));
  await assert.rejects(
    () => runCompileSeedance25Standard(['--project', root, '--input', inputPath]),
    /output directory must be a real project directory/
  );
});

test('draft standard compilation preserves exact model key and verified 480p surface', async () => {
  const { root, unit } = await fixture();
  unit.model = 'star-video2.5-draft';
  unit.generationContract.resolution = '480p';
  const result = await compileSeedance25StandardExecution(root, unit);
  assert.equal(result.model, 'star-video2.5-draft');
  assert.equal(result.resolution, '480p');
  assert.equal(result.enableSound, true);
  assert.equal(result.canvasPreparationAllowed, false);
  await assert.rejects(compileSeedance25StandardExecution(root, {
    ...unit, generationContract: { ...unit.generationContract, resolution: '720p' }
  }), /draft requires the verified 480p/);
  await assert.rejects(compileSeedance25StandardExecution(root, {
    ...unit, model: 'star-video2.5'
  }), /only Seedance 2.5 standard-generation/);
});

test('standard and draft compile one 20-second multi-shot unit without a dedicated switch or exception file', async () => {
  for (const model of ['Seedance 2.5', 'star-video2.5-draft']) {
    const { root, unit } = await fixture();
    unit.model = model;
    unit.generationContract.resolution = '480p';
    unit.executionControlContract = {
      ...unit.executionControlContract, plannedShotCount: 3, generatedUnitShotCount: 3,
      executionUnitStrategy: 'prompt_multi_shot'
    };
    const result = await compileSeedance25StandardExecution(root, unit);
    assert.equal(result.duration, 20);
    assert.equal(result.executionControlContract.generatedUnitShotCount, 3);
    assert.equal(result.executionControlContract.platformCapability.enabled, false);
    assert.equal(result.canvasPreparationAllowed, false);
  }
});

test('locked draft package inspection preserves exact model and rejects regular-model substitution', async () => {
  const { root, unit } = await fixture();
  unit.model = 'star-video2.5-draft'; unit.generationContract.resolution = '480p';
  unit.prompt.dualSourceVerification = 'prompts/unit-20/dual-source.json';
  await writeFile(join(root, unit.prompt.dualSourceVerification), jsonText({
    finalStatus: 'VERIFIED_PASS', prompt: { path: unit.prompt.path, sha256: unit.prompt.sha256 }
  }));
  const value = await compileSeedance25StandardExecution(root, unit);
  value.executionPromptPath = 'prompts/unit-20/execution-prompt.txt';
  await writeFile(join(root, value.executionPromptPath), value.executionPrompt);
  const path = 'prompts/unit-20/seedance25-standard-package.json';
  const bytes = jsonText(value); await writeFile(join(root, path), bytes);
  const state = JSON.parse(await readFile(join(root, 'project-state.json'), 'utf8'));
  state.artifacts.push({ id: 'standard-package', type: 'prompt_package', status: 'locked', path,
    sha256: hash(bytes), lockedByReviewId: 'review-standard-package' });
  await writeFile(join(root, 'project-state.json'), jsonText(state));
  await writeFile(join(root, 'reviews/review-standard-package.json'), jsonText({
    id: 'review-standard-package', artifactId: 'standard-package', actor: 'human', decision: 'approved', artifactSha256: hash(bytes)
  }));
  const options = { model: 'star-video2.5-draft', libtvProjectUuid: 'a'.repeat(32), nodeName: 'unit-20-draft' };
  const result = await inspectSeedance25StandardExecutionPackage(root, unit.id, options);
  assert.equal(result.fingerprint.segmentId, unit.id);
  assert.equal(result.fingerprint.executionUnitId, unit.id);
  assert.equal(result.fingerprint.generationContract.model, 'star-video2.5-draft');
  assert.equal(result.fingerprint.generationContract.request.resolution, '480p');
  assert.equal(result.fingerprint.generationContract.request.enableSound, true);
  await assert.rejects(inspectSeedance25StandardExecutionPackage(root, unit.id, { ...options, model: 'Seedance 2.5' }), /exact locked standard package model/);
});

async function firstFrameFixture() {
  const f = await fixture();
  const { root, unit } = f;
  unit.modeType = 'singleImage2video';
  const binding = JSON.parse(await readFile(join(root, unit.mediaBinding.path), 'utf8'));
  binding.videos = []; binding.audios = [];
  const bindingBytes = jsonText(binding); await writeFile(join(root, unit.mediaBinding.path), bindingBytes);
  unit.mediaBinding.sha256 = hash(bindingBytes);
  delete unit.mediaResponsibilities['depth-v1']; delete unit.mediaResponsibilities['audio-v1'];
  const prompt = (await readFile(join(root, unit.prompt.path), 'utf8'))
    .replace('@素材[depth-v1]只控制固定机位与动作时序。', '')
    .replace('@素材[audio-v1]只控制对白时钟。', '');
  await writeFile(join(root, unit.prompt.path), prompt); unit.prompt.sha256 = hash(prompt);
  await writeFile(join(root, unit.prompt.narrativePerformanceReport), jsonText({ status: 'PASS', duration: 20,
    promptPath: join(root, unit.prompt.path), promptSha256: unit.prompt.sha256 }));
  unit.prompt.dualSourceVerification = 'prompts/unit-20/dual-source.json';
  await writeFile(join(root, unit.prompt.dualSourceVerification), jsonText({ finalStatus: 'VERIFIED_PASS', prompt: { path: unit.prompt.path, sha256: unit.prompt.sha256 } }));
  return f;
}

test('explicit single first-frame mode survives compile and locked inspector; wrong mode/media rejected', async () => {
  const { root, unit } = await firstFrameFixture();
  const value = await compileSeedance25StandardExecution(root, unit);
  assert.equal(value.modeType, 'singleImage2video');
  assert.equal(value.imageInputs.length, 1); assert.equal(value.videoInputs.length, 0); assert.equal(value.audioInputs.length, 0);
  value.executionPromptPath = 'prompts/unit-20/execution-prompt.txt';
  await writeFile(join(root, value.executionPromptPath), value.executionPrompt);
  const path = 'prompts/unit-20/seedance25-standard-package.json'; const bytes = jsonText(value);
  await writeFile(join(root, path), bytes);
  const state = JSON.parse(await readFile(join(root, 'project-state.json'), 'utf8'));
  state.artifacts.push({ id: 'first-frame-package', type: 'prompt_package', status: 'locked', path, sha256: hash(bytes), lockedByReviewId: 'review-first-frame' });
  await writeFile(join(root, 'project-state.json'), jsonText(state));
  await writeFile(join(root, 'reviews/review-first-frame.json'), jsonText({ id: 'review-first-frame', artifactId: 'first-frame-package', actor: 'human', decision: 'approved', artifactSha256: hash(bytes) }));
  const inspected = await inspectSeedance25StandardExecutionPackage(root, unit.id, { model: unit.model });
  assert.equal(inspected.fingerprint.generationContract.modeType, 'singleImage2video');
  await assert.rejects(compileSeedance25StandardExecution(root, { ...unit, modeType: 'pretend-first-frame' }), /modeType must/);
  const bad = await fixture(); bad.unit.modeType = 'singleImage2video';
  await assert.rejects(compileSeedance25StandardExecution(bad.root, bad.unit), /exactly one image and no video or audio/);
});

async function selectedStandardFixture() {
  const f = await firstFrameFixture(); const { root, unit } = f;
  unit.segmentId = unit.id;
  const value = await compileSeedance25StandardExecution(root, unit);
  value.executionPromptPath = 'prompts/unit-20/selected-prompt.txt';
  await writeFile(join(root, value.executionPromptPath), value.executionPrompt);
  const path = 'prompts/unit-20/selected-package-v2.json'; const bytes = jsonText(value);
  await writeFile(join(root, path), bytes);
  // Invalid historical fixed file makes precedence regression observable.
  await writeFile(join(root, 'prompts/unit-20/seedance25-standard-package.json'), '{}');
  const state = JSON.parse(await readFile(join(root, 'project-state.json'), 'utf8'));
  const artifact = { id: 'selected-v2', type: 'execution_package', segmentId: unit.id, status: 'locked', path,
    sha256: hash(bytes), lockedByReviewId: 'selected-review' };
  state.artifacts.push(artifact);
  await writeFile(join(root, 'project-state.json'), jsonText(state));
  await writeFile(join(root, 'reviews/selected-review.json'), jsonText({ artifactId: artifact.id, actor: 'human', decision: 'approved', artifactSha256: artifact.sha256 }));
  await mkdir(join(root, 'brief'));
  await writeFile(join(root, 'brief/operation-spec.json'), jsonText({ projectId: state.projectId,
    executionScope: { executionPackageArtifactIdsBySegment: { [unit.id]: artifact.id } } }));
  return { ...f, artifact, value };
}

test('standard inspector honors exact segment map while retaining historical fixed file', async () => {
  const f = await selectedStandardFixture();
  const result = await inspectSeedance25StandardExecutionPackage(f.root, f.unit.id);
  assert.equal(result.fingerprint.executionUnitId, f.unit.id);
  assert.equal(await readFile(join(f.root, 'prompts/unit-20/seedance25-standard-package.json'), 'utf8'), '{}');
  await assert.rejects(inspectSeedance25StandardExecutionPackage(f.root, 'not-selected'), /no explicit package/);
});

for (const [name, mutate, error] of [
  ['permission revoked after compilation', a => a.generationInputAllowed = false, /forbidden as a generation input/],
  ['scope invalidated after compilation', a => a.invalidatedByScopeRevisionId = 'new-direction', /no longer current/],
  ['review binding changed after compilation', a => a.lockedByReviewId = 'missing-review', /ENOENT/]
]) test(`standard inspector rechecks current input: ${name}`, async () => {
  const f = await selectedStandardFixture();
  const state = JSON.parse(await readFile(join(f.root, 'project-state.json'), 'utf8'));
  mutate(state.artifacts.find(a => a.id === 'character-v1'));
  await writeFile(join(f.root, 'project-state.json'), jsonText(state));
  await assert.rejects(inspectSeedance25StandardExecutionPackage(f.root, f.unit.id), error);
});

test('legacy locked standard packages retain approval fingerprints while explicit overrides stay bound', async () => {
  const f = await selectedStandardFixture();
  const modern = await inspectSeedance25StandardExecutionPackage(f.root, f.unit.id);
  assert.deepEqual(modern.fingerprint.generationContract.executionRequirements.executionRequirementOverrides, {});
  const legacyValue = { ...f.value };
  delete legacyValue.executionRequirementOverrides;
  async function lockValue(value) {
    const bytes = jsonText(value);
    await writeFile(join(f.root, f.artifact.path), bytes);
    const state = JSON.parse(await readFile(join(f.root, 'project-state.json'), 'utf8'));
    state.artifacts.find(a => a.id === f.artifact.id).sha256 = hash(bytes);
    await writeFile(join(f.root, 'project-state.json'), jsonText(state));
    await writeFile(join(f.root, 'reviews/selected-review.json'), jsonText({ artifactId: f.artifact.id,
      actor: 'human', decision: 'approved', artifactSha256: hash(bytes) }));
  }
  await lockValue(legacyValue);
  const legacy = await inspectSeedance25StandardExecutionPackage(f.root, f.unit.id);
  assert.equal(Object.hasOwn(legacy.fingerprint.generationContract, 'executionRequirements'), false);
  assert.equal(legacy.fingerprint.generationContract.request.enableSound, true);
  assert.notEqual(legacy.fingerprint.sha256, modern.fingerprint.sha256);
  assert.deepEqual((await inspectSeedance25StandardExecutionPackage(f.root, f.unit.id)).fingerprint, legacy.fingerprint);
  await lockValue({ ...legacyValue, generateAudio: false, enableSound: false });
  await assert.rejects(inspectSeedance25StandardExecutionPackage(f.root, f.unit.id), /generated audio/);
});

for (const [label, mutate, error] of [
  ['wrong segment', a => { a.segmentId = 'wrong'; }, /one current locked package/],
  ['wrong type', a => { a.type = 'project_asset'; }, /one current locked package/],
  ['draft', a => { a.status = 'draft'; }, /one current locked package/],
  ['superseded', a => { a.supersededByArtifactId = 'newer'; }, /one current locked package/],
  ['wrong checksum', a => { a.sha256 = '0'.repeat(64); }, /artifact checksum changed/]
]) test(`standard explicit segment package fails closed on ${label}`, async () => {
  const f = await selectedStandardFixture();
  const state = JSON.parse(await readFile(join(f.root, 'project-state.json'), 'utf8'));
  mutate(state.artifacts.find(a => a.id === f.artifact.id));
  await writeFile(join(f.root, 'project-state.json'), jsonText(state));
  await assert.rejects(inspectSeedance25StandardExecutionPackage(f.root, f.unit.id), error);
});


test('standard compilation and locked inspection preserve an explicit audio-off request', async () => {
 const { root, unit } = await fixture();
 unit.prompt.dualSourceVerification = 'prompts/unit-20/dual-source.json';
 await writeFile(join(root, unit.prompt.dualSourceVerification), jsonText({ finalStatus: 'VERIFIED_PASS', prompt: { path: unit.prompt.path, sha256: unit.prompt.sha256 } }));
 unit.generationContract.generateAudio = false;
 unit.generationContract.enableSound = false;
 await assert.rejects(compileSeedance25StandardExecution(root, unit), /generated audio/);
 unit.executionRequirementOverrides = { generatedAudio: { requirement: 'generatedAudio', value: false,
 projectId: unit.projectId, scopeId: unit.id, sourceReference: 'conversation:explicit-user-request', requestText: '此节点关闭生成声音' }};
 const value = await compileSeedance25StandardExecution(root, unit);
 assert.equal(value.generateAudio, false);
 assert.equal(value.enableSound, false);
 assert.deepEqual(value.executionRequirementOverrides, unit.executionRequirementOverrides);
 value.executionPromptPath = 'prompts/unit-20/execution-prompt.txt';
 await writeFile(join(root, value.executionPromptPath), value.executionPrompt);
 const path = 'prompts/unit-20/seedance25-standard-package.json'; const bytes = jsonText(value);
 await writeFile(join(root, path), bytes);
 const state = JSON.parse(await readFile(join(root, 'project-state.json'), 'utf8'));
 state.artifacts.push({ id: 'silent-package', type: 'prompt_package', status: 'locked', path, sha256: hash(bytes), lockedByReviewId: 'review-silent' });
 await writeFile(join(root, 'project-state.json'), jsonText(state));
 await writeFile(join(root, 'reviews/review-silent.json'), jsonText({ id: 'review-silent', artifactId: 'silent-package', actor: 'human', decision: 'approved', artifactSha256: hash(bytes) }));
 const inspected = await inspectSeedance25StandardExecutionPackage(root, unit.id, { model: unit.model });
 assert.equal(inspected.input.generateAudio, false);
 assert.equal(inspected.fingerprint.generationContract.request.enableSound, false);
 assert.deepEqual(inspected.fingerprint.generationContract.executionRequirements.executionRequirementOverrides, unit.executionRequirementOverrides);
 unit.executionRequirementOverrides.generatedAudio.projectId = 'other';
 await assert.rejects(compileSeedance25StandardExecution(root, unit), /matching current/);
});
