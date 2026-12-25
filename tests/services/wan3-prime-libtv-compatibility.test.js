import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { VIDEO_DEFAULT_MODEL, VIDEO_DEFAULT_MODEL_KEY } from '../../src/config/defaults.js';
import {
  createVideoResolutionContract, isWanLibTvModel, normalizeLibTvVideoModel, resolveVideoModelProfile, WAN_LIBTV_REFERENCE_LIMITS
} from '../../src/domain/video-model-profile.js';
import { compileSeedancePackage } from '../../src/services/seedance-package-service.js';
import { inspectVideoPackage } from '../../src/services/video-generation-service.js';
import { assertLibTvUploadMediaContract, buildLibTvVideoPlan, verifyPreparedLibTvNode } from '../../src/services/libtv-video-generation-service.js';
import { defaultLibTvVideoModel } from '../../src/commands/generate-libtv-video.js';

const projectUuid = 'a'.repeat(32), nodeName = 'prime-unit';
const PRIME = 'Wan 3.0 Prime';

function planFixture() {
  const request = { duration: 30, ratio: '9:16', resolution: '480P', enableSound: true, count: 1, extendPrompt: 0 };
  const fingerprint = { generationContract: { provider: 'libtv', transport: 'official_cli', projectUuid, nodeName, model: PRIME, modeType: 'mixed2video', request } };
  const input = { prompt: '@图1 提供人物身份，固定近景口播。', duration: 30, ratio: '9:16', resolution: '480p', imageInputs: ['/fixture/identity.png'], videoInputs: [], audioInputs: [] };
  return { fingerprint, input };
}

test('the generic default model is the single configured default and resolves to the Prime profile', () => {
  assert.equal(VIDEO_DEFAULT_MODEL, PRIME);
  for (const model of [undefined, PRIME, VIDEO_DEFAULT_MODEL_KEY, 'Wan3.0 Prime']) {
    const p = resolveVideoModelProfile({ executor: 'libtv', model });
    assert.equal(p.id, 'wan-3-prime-libtv-v1');
    assert.equal(p.model, PRIME);
    assert.deepEqual(p.supportedResolutions, ['480p', '720p', '1080p']);
    // Platform default is 720P; the project default must still be 480p.
    assert.equal(createVideoResolutionContract({ profileId: p.id, sourceBaseline: { width: 720, height: 1280 } }).resolution, '480p');
  }
  assert.throws(() => createVideoResolutionContract({ profileId: 'wan-3-prime-libtv-v1', requestedResolution: '4k' }), /does not support 4k/);
  // Prime and plain Wan 3.0 stay distinct profiles; aliases never cross over.
  assert.equal(resolveVideoModelProfile({ model: 'wanx3.0' }).id, 'wan-3-libtv-v1');
  assert.equal(normalizeLibTvVideoModel('wanx3.0-prime'), PRIME);
  assert.equal(normalizeLibTvVideoModel('Seedance 2.0 VIP'), 'Seedance 2.0 VIP');
  assert.ok(isWanLibTvModel('wanx3.0-prime') && isWanLibTvModel('Wan 3.0') && !isWanLibTvModel('Seedance 2.0 VIP'));
  assert.deepEqual(WAN_LIBTV_REFERENCE_LIMITS[PRIME], { image: 10, video: 5, audio: 5, total: 20 });
  // Seedance stays selectable, but only when named explicitly.
  assert.equal(resolveVideoModelProfile({ executor: 'libtv', model: 'Seedance 2.0 VIP' }).id, 'seedance-2-vip-libtv-v1');
});

test('generate-libtv-video defaults to the configured model except Seedance-only standard15 units', () => {
  assert.equal(defaultLibTvVideoModel('segment-001'), VIDEO_DEFAULT_MODEL);
  assert.equal(defaultLibTvVideoModel('seedance20-standard15-030-045-v8'), 'Seedance 2.0 VIP');
});

test('Prime package duration follows the verified 2-30 integer range', async () => {
  const p = { segments: [{ id: 'unit', status: 'locked', lockedByReviewId: 'test', duration: 30 }] };
  const resolutionContract = createVideoResolutionContract({ profileId: 'wan-3-prime-libtv-v1' });
  await assert.rejects(compileSeedancePackage(p, 'unit', { resolutionContract }), /prompt/);
  for (const duration of [1, 2.5, 31]) {
    p.segments[0].duration = duration;
    await assert.rejects(compileSeedancePackage(p, 'unit', { resolutionContract }), /integer from 2 to 30/);
  }
});

test('Prime plan sends explicit 480P and expansion-off, no Seedance settings, and never runs', async () => {
  const f = planFixture();
  for (const model of [PRIME, 'wanx3.0-prime']) {
    const plan = await buildLibTvVideoPlan('/fixture', 'unit', { projectUuid, nodeName, model, inspect: async () => f });
    assert.equal(plan.model, PRIME);
    assert.ok(plan.createCommand.includes(`model=${PRIME}`));
    assert.ok(plan.createCommand.includes('resolution=480P'));
    assert.ok(plan.createCommand.includes('extendPrompt=0'));
    assert.ok(plan.createCommand.includes('duration=30'));
    assert.ok(plan.createCommand.includes('enableSound=on'));
    assert.ok(!plan.createCommand.some(x => /search_enabled|autoCompliance|multi_shots/.test(x)));
    assert.ok(!plan.createCommand.includes('--run'));
  }
  for (const bad of [{ extendPrompt: 1 }, { multi_shots: true }, { searchEnabled: 0 }, { autoCompliance: true }, { resolution: '720P' }]) {
    const original = { ...f.fingerprint.generationContract.request };
    Object.assign(f.fingerprint.generationContract.request, bad);
    await assert.rejects(buildLibTvVideoPlan('/fixture', 'unit', { projectUuid, nodeName, model: PRIME, inspect: async () => f }), bad.resolution ? /requires 480p/ : /unsupported or unbound/);
    f.fingerprint.generationContract.request = original;
  }
  // A plain Wan 3.0 fingerprint cannot be relabelled as Prime.
  f.fingerprint.generationContract.model = 'Wan 3.0';
  await assert.rejects(buildLibTvVideoPlan('/fixture', 'unit', { projectUuid, nodeName, model: PRIME, inspect: async () => f }), /does not match/);
});

test('Prime readback matches the real canvas shape and rejects 720P, expansion on, or a model swap', async () => {
  const f = planFixture();
  const plan = await buildLibTvVideoPlan('/fixture', 'unit', { projectUuid, nodeName, model: PRIME, inspect: async () => f });
  const upload = plan.mediaUploads[0];
  // Shape copied from a real 2026-11 Prime node readback: settings + advancedSettings.extendPrompt.
  const params = { model: PRIME, modeType: 'mixed2video', count: 1, settings: { ratio: '9:16', duration: 30, resolution: '480P', enableSound: 'on' }, advancedSettings: { extendPrompt: 0 }, prompt: plan.canvasPrompt, mixedList: [{ label: upload.name, mediaType: 'image', nodeId: 'image-id' }] };
  const verify = () => verifyPreparedLibTvNode({ root: '/fixture', commands: [], nodeKey: 'node-id', plan, runner: async () => ({ code: 0, stdout: JSON.stringify({ nodeKey: 'node-id', data: { params } }) }) });
  assert.deepEqual((await verify()).diffs, []);
  params.settings.resolution = '720P';
  assert.ok((await verify()).diffs.some(d => d.includes('resolution')));
  params.settings.resolution = '480P'; params.advancedSettings.extendPrompt = 1;
  assert.ok((await verify()).diffs.some(d => d.includes('extendPrompt')));
  delete params.advancedSettings.extendPrompt;
  assert.ok((await verify()).diffs.some(d => d.includes('extendPrompt')));
  params.advancedSettings.extendPrompt = 0; params.model = 'Wan 3.0';
  assert.ok((await verify()).diffs.some(d => d.includes('model')));
});

test('Prime references allow 20 total slots without the Seedance 15sec limit, and still fail closed', async () => {
  const root = await mkdtemp(join(tmpdir(), 'prime-reference-contract-'));
  const v = join(root, 'video.mp4'), a = join(root, 'audio.wav');
  await writeFile(v, 'isolated fixture'); await writeFile(a, 'isolated fixture');
  const video = { type: 'video', name: 'v', path: v }, audio = { type: 'audio', name: 'a', path: a };
  const probeRunner = async () => ({ code: 0, stdout: JSON.stringify({ format: { duration: 14.3 } }) });
  await assert.doesNotReject(assertLibTvUploadMediaContract([video, audio], { root, model: PRIME, probeRunner }));
  const full = [...Array.from({ length: 10 }, () => ({ type: 'image' })), ...Array.from({ length: 5 }, () => video), ...Array.from({ length: 5 }, () => audio)];
  await assert.doesNotReject(assertLibTvUploadMediaContract(full, { root, model: PRIME, probeRunner }));
  await assert.rejects(assertLibTvUploadMediaContract(full, { root, model: 'Wan 3.0', probeRunner }), /verified slots/);
  await assert.rejects(assertLibTvUploadMediaContract([...full, { type: 'image' }], { root, model: PRIME, probeRunner }), /verified slots/);
  await assert.rejects(assertLibTvUploadMediaContract(Array.from({ length: 6 }, () => video), { root, model: PRIME, probeRunner }), /verified slots/);
});

test('Prime inspector enforces duration and its own exact compiled profile', async () => {
  const root = await mkdtemp(join(tmpdir(), 'prime-package-contract-')); await mkdir(join(root, 'prompts/unit'), { recursive: true });
  const path = join(root, 'prompts/unit/seedance-package.json');
  const p = { duration: 30.5, ratio: '9:16', resolution: '480p', videoModelProfileId: 'wan-3-prime-libtv-v1', promptPath: 'prompts/unit/prompt.txt', imageInputs: [], videoInputs: [], audioInputs: [] };
  await writeFile(path, JSON.stringify(p));
  const options = { executor: 'libtv', model: 'wanx3.0-prime', libtvProjectUuid: projectUuid, nodeName };
  await assert.rejects(inspectVideoPackage(root, 'unit', options), /integer from 2 to 30/);
  p.duration = 30; p.videoModelProfileId = 'wan-3-libtv-v1'; await writeFile(path, JSON.stringify(p));
  await assert.rejects(inspectVideoPackage(root, 'unit', options), /exact verified compiled profile/);
  delete p.videoModelProfileId; await writeFile(path, JSON.stringify(p));
  await assert.rejects(inspectVideoPackage(root, 'unit', options), /exact verified compiled profile/);
});
