import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
import { writeJsonAtomic } from '../../src/storage/json-store.js';
import { buildSeedanceMediaBindings } from '../../src/services/seedance-media-binding-service.js';
import { inspectVideoPackage } from '../../src/services/video-generation-service.js';
import { fullWindowTimeMapping } from '../../src/domain/generation-window-trim.js';

async function writePackage({ promptBody, mediaBindings = [] }) {
  const root = await mkdtemp(join(tmpdir(), 'video-prompt-integrity-'));
  await mkdir(join(root, 'prompts/segment-001'), { recursive: true });
  const prompt = `${promptBody}\n`;
  await writeFile(join(root, 'prompts/segment-001/execution-prompt.txt'), prompt);
  await writeJsonAtomic(join(root, 'prompts/segment-001/seedance-package.json'), {
    duration: 10,
    ratio: '9:16',
    resolution: '480p',
    videoModelProfileId: 'runninghub-seedance-v1',
    videoExecutor: 'runninghub',
    videoModel: 'RunningHub Seedance',
    promptPath: 'prompts/segment-001/execution-prompt.txt',
    imageInputs: [],
    videoInputs: [],
    audioInputs: [],
    responsibilityMap: {},
    mediaBindingContractVersion: 1,
    mediaBindings
  });
  return root;
}

test('paid preflight reruns zero-context lint against the persisted execution prompt', async () => {
  const root = await writePackage({ promptBody: '承接上一段的动作继续拍摄。' });
  await assert.rejects(
    inspectVideoPackage(root, 'segment-001'),
    /IMPLICIT_PRIOR_CONTEXT/
  );
});

test('paid preflight rejects a media binding contract that no longer matches selected inputs', async () => {
  const root = await writePackage({
    promptBody: '生成一段独立完整的真人短片。',
    mediaBindings: [{ tag: '@图1', id: 'not-selected' }]
  });
  await assert.rejects(
    inspectVideoPackage(root, 'segment-001'),
    /persisted media bindings do not match/
  );
});

test('paid preflight rejects metadata even inside well-formed optional blocks', async () => {
  for (const type of ['director-constraints-v1', 'performance-continuity-v1']) {
    const root = await writePackage({ promptBody: `人物听见回应后才起身。\n【${type}｜S01】\nGate 5 transport uses SHA-256.\n【/${type}｜S01】` });
    await assert.rejects(inspectVideoPackage(root, 'segment-001'), /WORKFLOW_GATE_IN_EXECUTION_PROMPT/);
  }
});


test('fingerprints exact first-last mode and rejects reversed checksum-bound inputs', async () => {
  const root = await mkdtemp(join(tmpdir(), 'video-frames-mode-'));
  await mkdir(join(root, 'prompts/segment-001'), { recursive: true });
  await writeFile(join(root, 'prompts/segment-001/prompt.txt'), '@图1 提供开头站立状态。@图2 提供结尾站立状态。家庭中景，保持站立姿态。');
  const images = [];
  for (const id of ['first', 'last']) {
    await writeFile(join(root, `${id}.png`), id);
    images.push({ id, path: `${id}.png`, status: 'locked', sha256: createHash('sha256').update(id).digest('hex') });
  }
  const pkg = { promptPath: 'prompts/segment-001/prompt.txt', duration: 12, ratio: '9:16', resolution: '480p',
    generateAudio: true, inputMode: 'frames2video', videoModelProfileId: 'seedance-2-libtv-v1',
    imageInputs: images, videoInputs: [], audioInputs: [], responsibilityMap: {},
    frameControlContract: { firstFrameAssetId: images[0].id, firstFrameSha256: images[0].sha256,
      lastFrameAssetId: images[1].id, lastFrameSha256: images[1].sha256 } };
  pkg.responsibilityMap = Object.fromEntries(images.map(item => [item.id, { controls: ['frame_state'], mustNotControl: ['future_motion'] }]));
  pkg.mediaBindingContractVersion = 1;
  pkg.mediaBindings = buildSeedanceMediaBindings(pkg);
  const path = join(root, 'prompts/segment-001/seedance-package.json');
  await writeJsonAtomic(path, pkg);
  await writeFile(join(root, 'report.txt'), 'isolated audit fixture');
  const sha = value => createHash('sha256').update(value).digest('hex');
  const audit = { id: 'test-audit', kind: 'independent_creative_audit', segmentId: 'segment-001', revision: 1,
    decision: 'PASS', agentContextMode: 'clean_zero_context', agentTaskId: 'test-fixture', sourceRange: '0-12',
    reportPath: 'report.txt', reportSha256: sha('isolated audit fixture'),
    promptSha256: sha(await readFile(join(root, pkg.promptPath))), packageSha256: sha(await readFile(path)),
    inputMedia: { images, videos: [], audio: [] }, blockerCount: 0, importantCount: 0, reviewedAt: new Date().toISOString() };
  // Fingerprint inputs contain only the ID/path/SHA triple, independent of package status fields.
  audit.inputMedia.images = images.map(({ id, path, sha256 }) => ({ id, path, sha256 }));
  await writeJsonAtomic(join(root, 'audit.json'), audit);
  await writeJsonAtomic(join(root, 'project-state.json'), { projectId: 'local-frames-fixture', phase: 'prompt', activeSegmentId: 'segment-001', blockedReason: null, updatedAt: new Date().toISOString(), artifacts: [{ id: audit.id, type: audit.kind,
    segmentId: audit.segmentId, revision: 1, status: 'locked', path: 'audit.json',
    lockedByReviewId: 'test-only-review', sha256: sha(await readFile(join(root, 'audit.json'))) }] });
  await mkdir(join(root, 'reviews'), { recursive: true });
  await writeJsonAtomic(join(root, 'reviews/test-only-review.json'), { actor: 'human', decision: 'approved',
    artifactId: audit.id, artifactSha256: sha(await readFile(join(root, 'audit.json'))) });
  const result = await inspectVideoPackage(root, 'segment-001', { executor: 'libtv', model: 'Seedance 2.0',
    libtvProjectUuid: 'a'.repeat(32), nodeName: 'SH01-v24-scene-12s-480p' });
  assert.equal(result.fingerprint.generationContract.modeType, 'frames2video');
  assert.deepEqual(result.fingerprint.inputMedia.images.map(item => item.id), ['first', 'last']);
  assert.equal(result.fingerprint.generationContract.request.enableSound, true);
  // Exercise the real inspection/audit/fingerprint path with an entire four
  // seconds mapped to twenty original frames; no platform call is involved.
  pkg.duration = 4;
  pkg.editorialDuration = 20 / 30;
  pkg.postprocessTimeMapping = fullWindowTimeMapping({
    duration: 20 / 30, timeRange: [0, 20 / 30],
    startState: { sourceStartSec: 0, sourceStartFrame: 0 },
    endState: { sourceEndSec: 20 / 30, sourceEndFrameExclusive: 20 },
    generationCoverage: { mappingKind: 'full_window_retime', durationSec: 4, generatedWindowSec: [0, 4],
      sourceFrameRange: [0, 20], sourceFps: 30, outputFrameCount: 20,
      samplingRule: 'durationSec*i/outputFrameCount', requiresActionCorrespondence: true }
  }, 4, 20 / 30);
  await writeJsonAtomic(path, pkg);
  audit.packageSha256 = sha(await readFile(path));
  await writeJsonAtomic(join(root, 'audit.json'), audit);
  const statePath = join(root, 'project-state.json');
  const state = JSON.parse(await readFile(statePath));
  state.artifacts[0].sha256 = sha(await readFile(join(root, 'audit.json')));
  await writeJsonAtomic(statePath, state);
  await writeJsonAtomic(join(root, 'reviews/test-only-review.json'), { actor: 'human', decision: 'approved',
    artifactId: audit.id, artifactSha256: state.artifacts[0].sha256 });
  const retimed = await inspectVideoPackage(root, 'segment-001', { executor: 'libtv', model: 'Seedance 2.0',
    libtvProjectUuid: 'a'.repeat(32), nodeName: 'SH01-v24-scene-12s-480p' });
  assert.deepEqual(retimed.fingerprint.postprocessTimeMapping, pkg.postprocessTimeMapping);
  assert.notEqual(retimed.fingerprint.sha256, result.fingerprint.sha256);
  pkg.postprocessTrim = { startSeconds: 0, endSeconds: 20 / 30 };
  await writeJsonAtomic(path, pkg);
  await assert.rejects(inspectVideoPackage(root, 'segment-001', { executor: 'libtv', model: 'Seedance 2.0',
    libtvProjectUuid: 'a'.repeat(32) }), /cannot coexist with trim/);
  delete pkg.postprocessTrim;
  pkg.imageInputs.reverse();
  pkg.mediaBindings = buildSeedanceMediaBindings(pkg);
  await writeJsonAtomic(path, pkg);
  await assert.rejects(inspectVideoPackage(root, 'segment-001', { executor: 'libtv', model: 'Seedance 2.0',
    libtvProjectUuid: 'a'.repeat(32) }), /ordered, checksum-bound/);
});


test('profile-free first-last packages cannot silently downgrade through RunningHub', async () => {
  const root = await writePackage({ promptBody: '家庭中景，两人保持自然站立。' });
  const path = join(root, 'prompts/segment-001/seedance-package.json');
  const pkg = JSON.parse(await readFile(path, 'utf8'));
  delete pkg.videoModelProfileId;
  pkg.inputMode = 'frames2video';
  await writeJsonAtomic(path, pkg);
  await assert.rejects(inspectVideoPackage(root, 'segment-001', { executor: 'runninghub' }), /frames2video requires the LibTV executor/);
});
