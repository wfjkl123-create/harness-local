import test from 'node:test';
import assert from 'node:assert/strict';
import { preflightLibTvNode, evaluateUpscaleGate } from '../../src/domain/libtv-node-preflight.js';

function node(params = {}) {
  return {
    nodeKey: 'v-test',
    data: {
      type: 'video',
      params: {
        prompt: '真实手机拍摄。画面里不出现里面的黑色文胸。',
        model: 'Seedance 2.5 Flash', modeType: 'mixed2video',
        imageList: [{ nodeId: 'i-1', label: '人物4-头部', width: 658, height: 602 }],
        videoList: [], audioList: [],
        settings: { ratio: '9:16', resolution: '480p', duration: 11, enableSound: 'on' },
        ...params
      }
    }
  };
}
const codes = report => report.findings.map(({ code }) => code);

test('a clean node passes and never claims to authorize', () => {
  const report = preflightLibTvNode(node());
  assert.equal(report.pass, true);
  assert.deepEqual(report.findings, []);
  assert.match(report.note, /does not authorize/);
});

test('replay src09 v2: m4a original audio is blocked before submit', () => {
  const report = preflightLibTvNode(node({ audioList: [{ nodeId: 'a-1', label: '原声-src09', url: 'https://x/y/abc.m4a', durationSec: 11.1 }] }));
  assert.equal(report.pass, false);
  assert.ok(codes(report).includes('audio_format'));
  assert.equal(preflightLibTvNode(node({ audioList: [{ url: 'https://x/abc.mp3', durationSec: 11.1 }] })).pass, true);
});

test('audio shorter than 1.7s is blocked (src11 segment 1a)', () => {
  assert.ok(codes(preflightLibTvNode(node({ audioList: [{ url: 'https://x/a.wav', durationSec: 1.13 }] }))).includes('audio_duration'));
});

test('replay red-lips v4 and UGC v2: too-flat or tiny reference images are blocked', () => {
  const flat = preflightLibTvNode(node({ imageList: [{ nodeId: 'i-2', width: 384, height: 110 }] }));
  assert.ok(codes(flat).includes('image_aspect'));
  assert.ok(codes(flat).includes('image_too_small'));
  const tall = preflightLibTvNode(node({ imageList: [{ nodeId: 'i-3', width: 280, height: 1000 }] }));
  assert.ok(codes(tall).includes('image_aspect'));
});

test('raw real-person source footage is flagged, derived depth/keyframe inputs are not', () => {
  const raw = preflightLibTvNode(node({ videoList: [{ nodeId: 'v-1', label: '原片-src10-第1段', durationSec: 10.45 }] }));
  assert.equal(raw.pass, true);
  assert.ok(codes(raw).includes('real_person_source'));
  const depth = preflightLibTvNode(node({ videoList: [{ nodeId: 'v-2', label: '深度-第1段-0至10.45', durationSec: 10.45 }] }));
  assert.ok(!codes(depth).includes('real_person_source'));
});

test('inner-layer wording is flagged only when not negated', () => {
  assert.ok(!codes(preflightLibTvNode(node())).includes('inner_layer_exposure'));
  assert.ok(!codes(preflightLibTvNode(node({ prompt: '不出现文胸被往下翻开或罩杯整个露出里层。' }))).includes('inner_layer_exposure'));
  const exposed = preflightLibTvNode(node({ prompt: '她把外层拉到胸下，露出里层钢圈。' }));
  assert.ok(codes(exposed).includes('inner_layer_exposure'));
});

test('"todo" is blocked (platform intercepts it as TODO)', () => {
  assert.ok(codes(preflightLibTvNode(node({ prompt: 'Lo llevo todo el día.' }))).includes('todo_token'));
});

test('output duration follows the model ceiling (user 2026-11-17: 更新规则按模型上限)', () => {
  const at = (model, duration) => preflightLibTvNode(node({ model, settings: { duration, resolution: '480p', enableSound: 'on' } }));
  assert.ok(codes(at('Seedance 2.0 VIP', 16)).includes('duration'), 'Seedance 2.0 stays at 15 s');
  assert.equal(at('Seedance 2.0 VIP', 15).pass, true);
  assert.equal(at('Seedance 2.5', 20).pass, true, 'Seedance 2.5 allows long segments up to the user cap');
  assert.ok(codes(at('Seedance 2.5', 21)).includes('duration'), 'user cap 20 s: “30秒如果错了，亏损太大”');
  assert.ok(codes(at('Seedance 2.5 Flash', 30)).includes('duration'));
  assert.equal(at('Wan 3.0 Prime', 20).pass, true);
  assert.ok(codes(at('Wan 3.0 Prime', 22)).includes('duration'));
  assert.ok(!codes(at('MAGI-2', 20)).includes('duration'), 'MAGI-2 schema allows 4–30 s; user cap 20 s (2026-11-24)');
  assert.ok(!codes(at('magi-2', 16)).includes('duration'), 'the canvas flips the model name case');
  assert.ok(codes(at('MAGI-2', 21)).includes('duration'));
  assert.ok(codes(at('Some New Model', 16)).includes('duration'), 'unknown models keep the conservative 15 s');
  assert.ok(codes(at(undefined, 16)).includes('duration'));
});

test('reference videos in mixed mode stay capped at 15 s regardless of output length', () => {
  const report = preflightLibTvNode(node({ model: 'Seedance 2.5', settings: { duration: 20, resolution: '480p', enableSound: 'on' }, videoList: [{ nodeId: 'v-9', label: '深度-长', durationSec: 18 }] }));
  assert.ok(codes(report).includes('video_duration'));
});

test('duration and reference-count limits', () => {
  assert.ok(codes(preflightLibTvNode(node({ model: 'Seedance 2.0 VIP', settings: { duration: 16, resolution: '480p', enableSound: 'on' } }))).includes('duration'));
  const many = Array.from({ length: 10 }, (_, i) => ({ nodeId: `i-${i}`, width: 900, height: 1600 }));
  const manyReport = preflightLibTvNode(node({ imageList: many }));
  assert.ok(codes(manyReport).includes('too_many_images'));
  assert.equal(manyReport.pass, true, '12 images was accepted at submit once; only a warning');
  const edit = preflightLibTvNode(node({ modeType: 'videoEdit2video', settings: { duration: 0 }, videoList: [{ label: '深度', durationSec: 25.6 }] }));
  assert.ok(!codes(edit).includes('video_duration'));
});

test('references and outputs under 4 seconds are flagged (src08 segment 2a/2b)', () => {
  const short = preflightLibTvNode(node({ videoList: [{ nodeId: 'v-3', label: '深度-2a', durationSec: 3.2 }] }));
  assert.ok(codes(short).includes('reference_short'));
  assert.equal(preflightLibTvNode(node({ settings: { duration: 3, resolution: '480p', enableSound: 'on' } })).pass, false);
});

test('upscale gate requires every item ticked plus frame check and listening', () => {
  const good = '# 验收卡\n- [x] 从门洞正中走进，不和镜子重叠\n- [x] 逐帧检查（10 帧/秒）\n- [x] 声音已听一遍\n';
  assert.equal(evaluateUpscaleGate(good).pass, true);
  const unticked = evaluateUpscaleGate(good.replace('- [x] 从门', '- [ ] 从门'));
  assert.equal(unticked.pass, false);
  assert.ok(unticked.findings.some(({ code }) => code === 'unchecked'));
  const noAudio = evaluateUpscaleGate('- [x] 驼背和体态图一样\n- [x] 逐帧检查\n');
  assert.ok(noAudio.findings.some(({ code }) => code === 'audio_listened'));
  assert.equal(evaluateUpscaleGate('').pass, false);
});
