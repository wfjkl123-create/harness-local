import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyShot, buildShotMap, parseWindows, windowFacts, shotPromptFindings, performanceFindings, judgeKeyframes, compareBackgroundMotion } from '../../src/domain/film-shots.js';

const still = (t, shotStart = 0, extra = {}) => ({ t, shotStart, scale: 1, dx: 0, dy: 0, inliers: 300, ...extra });

// 1128-2 tripod source as measured on 2026-11-29: every cut is a jump cut on one camera.
const tripod = {
  start: 0, end: 22.93,
  samples: [still(0.05), still(1.05), still(1.43, 1.38), still(4.4, 1.38), still(7.3, 6.72), still(10.2, 6.72, { scale: 0.996 }), still(11.6, 11.05), still(16, 11.05), still(17.4, 17.37), still(21.9, 17.37, { scale: 1.002 })],
  cutPairs: [{ t: 1.383, scale: 1, dx: 0, dy: 0, inliers: 312 }, { t: 6.717, scale: 1.0052, dx: 0.23, dy: 0.04, inliers: 367 }, { t: 11.05, scale: 1.001, dx: 0.02, dy: 0.03, inliers: 465 }, { t: 17.367, scale: 1, dx: 0, dy: 0, inliers: 15 }]
};

test('a tripod source is one camera setup with fixed shots and jump cuts', () => {
  const map = buildShotMap({ cuts: [1.383, 6.717, 11.05, 17.367], track: tripod });
  assert.equal(map.setups, 1);
  assert.deepEqual(map.shots.map(s => s.camera), ['fixed', 'fixed', 'fixed', 'fixed', 'fixed']);
  assert.ok(map.shots.slice(1).every(s => s.cutFromPrevious.sameSetup));
});

test('camera motion is told apart: push-in, pan, handheld, unknown', () => {
  assert.equal(classifyShot([still(0), still(1, 0, { scale: 0.97 }), still(2, 0, { scale: 0.94 })]).camera, 'push_in');
  assert.equal(classifyShot([still(0), still(1, 0, { dx: 3 }), still(2, 0, { dx: 6 })]).camera, 'pan');
  assert.equal(classifyShot([still(0), still(1, 0, { scale: 1.04, dx: 5 }), still(2, 0, { scale: 0.99, dx: -1 })]).camera, 'handheld');
  assert.equal(classifyShot([{ t: 0, scale: null }, { t: 1, scale: null }]).camera, 'unknown');
});

test('a cut whose background does not match opens a new setup', () => {
  const map = buildShotMap({ cuts: [3], track: { start: 0, end: 6, samples: [still(0.05), still(3.1, 3)], cutPairs: [{ t: 3, scale: null }] } });
  assert.equal(map.setups, 2);
  assert.equal(map.shots[1].cutFromPrevious.sameSetup, false);
});

test('segment windows parse and report cuts relative to the window', () => {
  const windows = parseWindows('S1:0-12.93,S2:12.2-22.2');
  assert.deepEqual(windows.S2, { start: 12.2, end: 22.2 });
  assert.throws(() => parseWindows('S1:5-2'), /end after/);
  const map = buildShotMap({ cuts: [1.383, 6.717, 11.05, 17.367], track: tripod });
  const facts = windowFacts(map, windows.S2, { segments: [{ start: 13, end: 15, text: 'a' }, { start: 16, end: 20, text: 'b' }, { start: 23, end: 24, text: 'c' }] });
  assert.deepEqual(facts.cuts, [5.17]);
  assert.equal(facts.allFixed, true);
  assert.equal(facts.lineCount, 2);
});

test('a fixed continuous source blocks added cuts and camera moves', () => {
  const facts = { cuts: [], shots: [{ camera: 'fixed', setup: 1 }], allFixed: true, moving: [], setups: [1], lineCount: 0 };
  const codes = shotPromptFindings('镜头缓慢推近她的脸。3 秒硬切到侧面。', facts).map(f => f.code);
  assert.ok(codes.includes('shot_extra_cut'));
  assert.ok(codes.includes('camera_extra_move'));
  assert.ok(codes.includes('camera_fixed_unwritten'));
  assert.deepEqual(shotPromptFindings('固定机位，镜头全程不动，不推拉、不摇移，不加切镜，全程一个镜头。', facts), []);
});

test('cuts must be the source cuts, at the source times', () => {
  const facts = { cuts: [3.3, 4.37], shots: [{ camera: 'fixed', setup: 1 }, { camera: 'fixed', setup: 1 }, { camera: 'fixed', setup: 1 }], allFixed: true, moving: [], setups: [1], lineCount: 0 };
  const ok = '固定机位，同一机位跳剪。0–3.30 秒正面。3.30 秒硬切 – 4.37 秒背面。4.37 秒硬切回正面。';
  assert.deepEqual(shotPromptFindings(ok, facts), []);
  const codes = shotPromptFindings('固定机位，同一机位跳剪。3.30 秒硬切。8.10 秒硬切。', facts).map(f => f.code);
  assert.deepEqual(codes.sort(), ['shot_cut_unwritten', 'shot_extra_cut']);
});

test('the 2026-11-27 Christmas prompt fails the performance check; a full breakdown passes', () => {
  const facts = { lineCount: 2 };
  const thin = '画面与光影统一……动作自然大方、像日常真实测评，表情认真专注地讲解产品。';
  assert.equal(performanceFindings(thin, facts)[0].code, 'performance_missing');
  const half = '逐句表演\n- 0–3.3 秒：她看着镜头抱怨。\n- 3.3–8 秒：她笑。';
  assert.ok(performanceFindings(half, facts).some(f => /缺/.test(f.message)));
  const full = [
    '逐句表演',
    '- 0–3.3 秒「My melons are wide and saggy」：因为想先让同样大胸的观众觉得被说中，她眼睛直视镜头、眉头微皱、嘴角往下撇，语气拖长带点自嘲，说到 saggy 时双手摊开。',
    '- 4.4–8.1 秒「I also cried…」：想起试衣间的委屈，她视线先垂下再抬回镜头，表情委屈地抿嘴，语速放慢、声音轻，手指捏着肩带。'
  ].join('\n');
  assert.deepEqual(performanceFindings(full, facts), []);
  assert.deepEqual(performanceFindings(thin, { lineCount: 0 }), []);
});

test('keyframes whose room was regenerated wider fail; same plate passes', () => {
  const judged = judgeKeyframes([
    { name: 'kf2', scale: 1.004, dx: 0.3, dy: 0.1, inliers: 400 },
    { name: 'kf3', scale: 1.18, dx: 2.4, dy: 0.5, inliers: 90 },
    { name: 'kf4', scale: null }
  ]);
  assert.equal(judged.decision, 'fail');
  assert.deepEqual(judged.rows.map(r => r.ok), [true, false, false]);
  assert.match(judged.rows[1].problem, /缩小 18%|放大|偏移/);
  assert.deepEqual(judged.rows.map(r => Boolean(r.unmeasured)), [false, false, true], 'only a row with no measurement is marked unmeasured');
});

test('output background must move the way the source does', () => {
  const src = { samples: [still(10), still(10.5, 10, { scale: 1.03, dx: 2 }), still(11, 10, { scale: 0.98 })] };
  const follows = { samples: [still(0), still(0.5, 0, { scale: 1.025, dx: 1.6 }), still(1, 0, { scale: 0.985 })] };
  assert.equal(compareBackgroundMotion(src, follows, { offset: 10 }).decision, 'pass');
  const blip = { samples: [still(0), still(0.5, 0, { scale: 1.12, dx: -4 }), still(1, 0, { scale: 0.985 })] };
  assert.equal(compareBackgroundMotion(src, blip, { offset: 10 }).decision, 'pass', 'one off sample is measurement noise');
  const jumps = { samples: [still(0), still(0.5, 0, { scale: 1.12, dx: -4 }), still(1, 0, { scale: 1.1 })] };
  const res = compareBackgroundMotion(src, jumps, { offset: 10 });
  assert.equal(res.decision, 'fail');
  assert.equal(res.flagged[0].t, 0.5);
  const moving = [{ start: 10, end: 12, camera: 'handheld' }];
  const loose = { samples: [still(0), still(0.5, 0, { scale: 1.065, dx: 2 }), still(1, 0, { scale: 1.02 })] };
  assert.equal(compareBackgroundMotion(src, loose, { offset: 10, shots: moving }).decision, 'pass', 'a moving source allows a looser follow');
  assert.equal(compareBackgroundMotion(src, loose, { offset: 10 }).decision, 'fail', 'a fixed source does not');
});

test('逐句表演 is found by its heading line, not by the words in running text (1126 批)', () => {
  const facts = { lineCount: 1 };
  const entry = '- 0–3 秒「Hi」：因为想先打招呼，她眼睛看镜头、嘴角上扬，语气轻快。';
  const misled = ['动作按下面逐句表演依次衔接。', '', '镜头：同一个机位。', '', '逐句表演（秒数相对本段）', entry].join('\n');
  assert.deepEqual(performanceFindings(misled, facts), []);
  assert.deepEqual(performanceFindings(`## 逐句表演\n${entry}`, facts), []);
  assert.equal(performanceFindings('动作按逐句表演衔接，表情自然。', facts)[0].code, 'performance_missing');
});
