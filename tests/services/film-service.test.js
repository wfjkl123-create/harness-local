import '../helpers/clean-temp.js';
import { autopilotProblem } from '../../src/domain/film-ledger.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ffmpegAvailable } from '../../src/adapters/ffmpeg-media.js';
import { filmExternalSubmit, filmExternalVoid, filmDepthRoute, filmExtraSubmit, filmSwap, filmSourceRejected, filmShotSkip, filmOwnClip, filmBindCheck, filmStart, filmShow, filmAdopt, filmReview, filmBudget, filmAutopilot, filmApprove, filmSubmit, filmReconcile, filmFetch, filmSplice, filmCheck, filmCard, filmClip, filmListen, filmWords, filmShots, parseManualCuts, dropFalseCuts, mergeCuts, filmVerdict, filmStatus, filmStats, filmAsset, filmBgUserPass, keyframeGateFinding, libtvCli } from '../../src/services/film-service.js';
import { RESIDUE_ITEMS } from '../../src/domain/replication-residue.js';
import { shotCountFindings } from '../../src/domain/film-bind-gate.js';
import { nodePackage } from '../../src/domain/film-ledger.js';
import { filesMediaKey, loadPitfalls, packageMediaKey } from '../../src/services/replication-pitfall-service.js';
import { cardTemplate } from '../../src/domain/film-card.js';
import { runFilm } from '../../src/commands/film.js';

const hasFfmpeg = await ffmpegAvailable();

function readback(node, { prompt = '她推门进来。', taskInfo = null, url = [], audioUrl = 'https://x/a.mp3' } = {}) {
  return {
    nodeKey: node,
    data: {
      type: 'video', name: node, url,
      params: {
        prompt, model: 'Wan 3.0 Prime', modeType: 'mixed2video', count: 1,
        imageList: [{ nodeId: 'i-1', label: '人物板', url: 'https://x/1.png', width: 1536, height: 2048 }],
        videoList: [{ nodeId: 'v-src', label: '原片', url: 'https://x/src.mp4' }], audioList: [{ nodeId: 'a-1', label: '原声', url: audioUrl, durationSec: 8 }],
        settings: { ratio: '9:16', resolution: '480p', duration: 12, enableSound: 'on', extendPrompt: false }
      },
      ...(taskInfo ? { taskInfo } : {})
    }
  };
}

/** Fake official CLI: nodes hold readbacks; runNode records calls and returns a finished task. */
function fakeLibtv({ videoFile } = {}) {
  const nodes = new Map();
  const calls = { run: [], download: [] };
  let task = 1000;
  return {
    nodes, calls,
    readNode: async node => { if (!nodes.has(node)) throw new Error(`no node ${node}`); return structuredClone(nodes.get(node)); },
    runNode: async node => {
      calls.run.push(node);
      const taskId = String(task += 1);
      const rb = nodes.get(node);
      rb.data.taskInfo = { taskId, status: 2, progressPercent: 100 };
      rb.data.url = ['https://x/out.mp4'];
      return { nodeKey: node, taskId, status: 2, data: structuredClone(rb.data) };
    },
    download: async (node, dir) => {
      calls.download.push(node);
      if (videoFile) await copyFile(videoFile, join(dir, `${node}.mp4`));
      else await writeFile(join(dir, `${node}.mp4`), 'fake video');
      return { ok: true };
    }
  };
}

async function project() {
  const dir = await mkdtemp(join(tmpdir(), 'film-'));
  return { dir, root: join(dir, 'p') };
}

/** Stand-in for the ffmpeg compare: writes the card template and one review frame, like film check does. */
async function fakeCompare({ outDir }) {
  await mkdir(join(outDir, 'frames'), { recursive: true });
  await writeFile(join(outDir, 'frames', 't000.png'), 'png');
  await writeFile(join(outDir, 'film.mp4'), 'mp4');
  await writeFile(join(outDir, 'card.json'), JSON.stringify(cardTemplate({ check: 'x', duration: 12 })));
  await writeFile(join(outDir, 'report.json'), JSON.stringify({ film: { duration: 12 }, seams: [{ after: 1, time: 6 }] }));
  return { report: { signal: 'OK', findings: [], note: 'advisory' } };
}

/** Fill the card of the latest check: every row passed with a looked-at frame, audio passed by the user. */
async function fileCard(root, change = () => {}) {
  const { lastCheck } = await filmStatus(root);
  const path = join(root, lastCheck.dir, 'card.json');
  const card = JSON.parse(await readFile(path, 'utf8'));
  card.reviewer = '零上下文审查 agent';
  for (const row of card.rows) {
    Object.assign(row, { verdict: 'pass', evidence: [{ time: 0, image: 'frames/t000.png' }], note: '看过' });
    if (row.kind === 'audio') Object.assign(row, { by: 'user', note: '用户：声音没问题', evidence: [] });
  }
  change(card);
  await writeFile(path, JSON.stringify(card));
  return { path, result: await filmCard(root, {}) };
}

/** Record a passing adversarial review for the segment's current package. */
async function pass(root, segment, verdict = 'pass') {
  const file = join(root, '..', `review-${segment}-${Date.now()}.md`);
  await writeFile(file, '对抗式审查：台词时长够、说话对象清楚、没有点名要去掉的东西。结论：通过。');
  return filmReview(root, { segment, verdict, file, reviewer: '零上下文子代理' });
}

/** A source video placeholder for film words (the fake transcriber never reads it). */
async function sourceFile(dir) { const f = join(dir, 'src.mp4'); await writeFile(f, 'source'); return f; }

/** Fake ffmpeg + local transcriber: writes real transcripts kept in tests/fixtures/film-words. */
function fakeTranscriber(sourceFixture, outputFixture) {
  const calls = [];
  const runner = async (cmd, args) => {
    calls.push([cmd, ...args]);
    if (cmd === 'ffmpeg') { await writeFile(args.at(-1), 'wav'); return { code: 0, stdout: '', stderr: '' }; }
    const wav = args[2]; const out = args[3];
    const name = wav.endsWith('source.wav') ? sourceFixture : outputFixture;
    await copyFile(join('tests', 'fixtures', 'film-words', `${name}.json`), out);
    return { code: 0, stdout: '', stderr: '' };
  };
  return { runner, transcriber: { python: 'python3', script: 'transcribe.py' }, calls };
}

test('main path: start → show → approve → submit once → fetch → verdict, all recorded', async () => {
  const { dir, root } = await project();
  try {
    const libtv = fakeLibtv();
    libtv.nodes.set('v-1', readback('v-1'));
    await filmStart(root, { title: '测试片', kind: 'B' });
    const shown = await filmShow(root, { segment: 'S1', node: 'v-1' }, libtv);
    assert.equal(shown.preflight.pass, true);
    const pkg = await readFile(join(root, shown.package), 'utf8');
    for (const must of ['她推门进来。', 'Wan 3.0 Prime', '480p', '人物板', shown.fingerprint]) assert.ok(pkg.includes(must), must);

    await assert.rejects(filmApprove(root, { segment: 'S1', fingerprint: 'nope', statement: '可以' }), /指纹/);
    await assert.rejects(filmApprove(root, { segment: 'S1', fingerprint: shown.fingerprint, statement: '可以' }), /对抗式审查/, 'no approval before a review');
    await pass(root, 'S1', 'fail');
    await assert.rejects(filmApprove(root, { segment: 'S1', fingerprint: shown.fingerprint, statement: '可以' }), /没通过/);
    const again0 = await filmShow(root, { segment: 'S1' }, libtv);
    assert.equal(again0.reviewStillValid, true, 'showing the unchanged node keeps its review');
    libtv.nodes.get('v-1').data.params.prompt = '她推门进来，停了一下。';
    const changed = await filmShow(root, { segment: 'S1' }, libtv);
    assert.equal(changed.reviewStillValid, false, 'any prompt change voids the review');
    libtv.nodes.set('v-1', readback('v-1'));
    const shownAgain = await filmShow(root, { segment: 'S1' }, libtv);
    assert.equal(shownAgain.fingerprint, shown.fingerprint);
    await pass(root, 'S1');
    await filmApprove(root, { segment: 'S1', fingerprint: shown.fingerprint, statement: '同意提交一次' });
    const sub = await filmSubmit(root, { segment: 'S1' }, libtv);
    assert.equal(sub.submitted, true);
    assert.equal(sub.status, 'ready_to_fetch');
    assert.deepEqual(libtv.calls.run, ['v-1']);

    const again = await filmSubmit(root, { segment: 'S1' }, libtv);
    assert.equal(again.submitted, false, 'an approval allows one submit only');
    assert.deepEqual(libtv.calls.run, ['v-1']);

    const fetched = await filmFetch(root, { segment: 'S1' }, libtv);
    assert.equal(fetched.status, 'generated');
    assert.match(fetched.output, /^film\/outputs\/S1-1001\//);
    await filmFetch(root, { segment: 'S1' }, libtv);
    assert.equal(libtv.calls.download.length, 1, 'already downloaded results are not fetched twice');

    await assert.rejects(filmVerdict(root, { segment: 'S1', accepted: true, statement: '采用这版' }), /不能记采用.*film check/, 'no acceptance before a check');
    await filmCheck(root, {}, fakeCompare);
    await assert.rejects(filmVerdict(root, { segment: 'S1', accepted: true, statement: '采用这版' }), /还没有填审片卡/, 'no acceptance before the card is filed');
    const filed = await fileCard(root);
    assert.equal(filed.result.decision, 'ready');
    await assert.rejects(filmVerdict(root, { segment: 'S1', accepted: true, statement: '采用这版' }), /还没比对台词/, 'no acceptance before the words are compared');
    const words = await filmWords(root, { segment: 'S1', source: await sourceFile(dir), sourceStart: 0, sourceEnd: 12.77 }, fakeTranscriber('a-s1src', 'a-s1v2'));
    assert.equal(words.decision, 'pass');
    await filmVerdict(root, { segment: 'S1', accepted: true, statement: '采用这版' });
    const status = await filmStatus(root);
    assert.equal(status.segments[0].verdict.card.decision, 'ready');
    assert.equal(status.segments[0].status, 'accepted');
    assert.deepEqual(status.counts, { submits: 1, approvals: 1, rejected: 0, accepted: 1 });
    const card = await readFile(join(root, '项目卡.md'), 'utf8');
    assert.match(card, /段落进度（film 账本）/);
    assert.match(card, /采用：采用这版/);
    const log = (await readFile(join(root, 'film', 'log.jsonl'), 'utf8')).trim().split('\n').map(l => JSON.parse(l).event);
    assert.deepEqual(log, ['start', 'show', 'review', 'show', 'show', 'show', 'review', 'approve', 'submit_start', 'submit_end', 'fetch', 'fetch', 'check', 'card', 'words', 'verdict']);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('any change to the node after approval blocks the paid submit', async () => {
  const { dir, root } = await project();
  try {
    const libtv = fakeLibtv();
    libtv.nodes.set('v-1', readback('v-1'));
    await filmStart(root, { title: 't', kind: 'A', shotGate: false });
    const shown = await filmShow(root, { segment: 'S1', node: 'v-1' }, libtv);
    await pass(root, 'S1');
    await filmApprove(root, { segment: 'S1', fingerprint: shown.fingerprint, statement: '提交' });
    libtv.nodes.set('v-1', readback('v-1', { prompt: '她推门进来，笑了。' }));
    const sub = await filmSubmit(root, { segment: 'S1' }, libtv);
    assert.equal(sub.submitted, false);
    assert.match(sub.reason, /重新 film show/);
    assert.equal(libtv.calls.run.length, 0);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('a result the canvas never wrote back is recorded from the user download, checked against the task', async () => {
  const { dir, root } = await project();
  try {
    const libtv = fakeLibtv();
    libtv.nodes.set('v-1', readback('v-1'));
    await filmStart(root, { title: 't', kind: 'A', shotGate: false });
    const shown = await filmShow(root, { segment: 'S1', node: 'v-1' }, libtv);
    await pass(root, 'S1');
    await filmApprove(root, { segment: 'S1', fingerprint: shown.fingerprint, statement: '提交' });
    const sub = await filmSubmit(root, { segment: 'S1' }, libtv);
    // the write-back after generation failed: the node still reads as running, with no result
    const node = libtv.nodes.get('v-1');
    node.data.taskInfo = { taskId: sub.taskId, status: 1, progressPercent: 6, loading: true };
    node.data.url = [];
    assert.equal((await filmFetch(root, { segment: 'S1' }, libtv)).outcome, 'running');
    const video = join(dir, 'S3-from-canvas.mp4');
    await writeFile(video, 'canvas video');
    await assert.rejects(filmFetch(root, { segment: 'S1', file: video, statement: '' }, libtv), /--statement/);
    await assert.rejects(filmFetch(root, { segment: 'S1', file: join(dir, 'missing.mp4'), statement: '画布上有视频' }, libtv), /--file/);
    node.data.taskInfo.taskId = '9999';
    await assert.rejects(filmFetch(root, { segment: 'S1', file: video, statement: '画布上有视频' }, libtv), /不是同一个任务/);
    node.data.taskInfo.taskId = sub.taskId;
    const got = await filmFetch(root, { segment: 'S1', file: video, statement: 'v6 has a video' }, libtv);
    assert.equal(got.status, 'generated');
    assert.equal(got.manual, true);
    assert.match(got.output, new RegExp(`^film/outputs/S1-${sub.taskId}/S3-from-canvas\\.mp4$`));
    assert.equal(await readFile(join(root, got.output), 'utf8'), 'canvas video');
    const { segments } = await filmStatus(root);
    assert.equal(segments[0].status, 'generated');
    const ledger = JSON.parse(await readFile(join(root, 'film', 'ledger.json'), 'utf8'));
    assert.equal(ledger.segments.S1.manualImport.statement, 'v6 has a video');
    assert.match(ledger.segments.S1.manualImport.sha256, /^[0-9a-f]{64}$/);
    assert.equal(libtv.calls.run.length, 1, 'never resubmits');
    assert.equal(libtv.calls.download.length, 0);
    await assert.rejects(filmFetch(root, { segment: 'S1', file: video, statement: 'again' }, libtv), /only a submitted segment/);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

/** Fake media for splice logic: every file is 30 fps, 480x854, 300 frames, with sound. */
function fakeSpliceMedia() {
  const calls = [];
  return {
    calls,
    probeVideo: async () => ({ width: 480, height: 854, fps: 30, frames: 300, duration: 10, hasAudio: true }),
    spliceFrames: async args => { calls.push(args); await writeFile(args.outPath, `spliced ${args.parts.map(p => `${p.from}-${p.to}`).join(',')}`); }
  };
}

test('a patch spliced in by frames becomes the segment output; the patch leaves the whole-film check', async () => {
  const { dir, root } = await project();
  try {
    const libtv = fakeLibtv();
    libtv.nodes.set('v-1', readback('v-1')); libtv.nodes.set('v-2', readback('v-2', { prompt: '修补第二镜。' }));
    await filmStart(root, { title: 't', kind: 'A', shotGate: false });
    for (const [s, n] of [['S1', 'v-1'], ['S1fix', 'v-2']]) {
      const shown = await filmShow(root, { segment: s, node: n }, libtv);
      await pass(root, s);
      await filmApprove(root, { segment: s, fingerprint: shown.fingerprint, statement: '授权' });
      await filmSubmit(root, { segment: s }, libtv);
      await filmFetch(root, { segment: s }, libtv);
    }
    const media = fakeSpliceMedia();
    await assert.rejects(filmSplice(root, { segment: 'S1', plan: 'S1:0-63,S1fix:0-106,S1:169-300', note: '' }, media), /--note/);
    await assert.rejects(filmSplice(root, { segment: 'S1', plan: 'S1:0-63,S1:63-300', note: '修' }, media), /at least one other/);
    await assert.rejects(filmSplice(root, { segment: 'S1', plan: 'S1fix:0-106', note: '修' }, media), /itself/);
    await assert.rejects(filmSplice(root, { segment: 'S1', plan: 'S1:0-63,S1fix:0-400', note: '修' }, media), /outside its 300 frames/);
    await assert.rejects(filmSplice(root, { segment: 'S1', plan: 'S1:0-63,S1fix:abc', note: '修' }, media), /bad plan part/);
    const before = (await filmStatus(root)).segments.find(s => s.segment === 'S1').output;
    const done = await filmSplice(root, { segment: 'S1', plan: 'S1:0-63,S1fix:0-106,S1:169-300', note: '5.13 秒跳帧，换掉第二镜' }, media);
    assert.equal(done.frames, 300);
    assert.match(done.output, /^film\/outputs\/S1-splice-.+\/S1-spliced\.mp4$/);
    assert.deepEqual(media.calls[0].parts.map(p => [p.from, p.to]), [[0, 63], [0, 106], [169, 300]]);
    const ledger = JSON.parse(await readFile(join(root, 'film', 'ledger.json'), 'utf8'));
    assert.equal(ledger.segments.S1.output, done.output);
    assert.equal(ledger.segments.S1.splices[0].previousOutput, before);
    assert.equal(ledger.segments.S1.splices[0].parts.length, 3);
    assert.ok(ledger.segments.S1.splices[0].parts.every(p => /^[0-9a-f]{64}$/.test(p.sha256)));
    assert.equal(ledger.segments.S1fix.splicedInto, 'S1');
    let checked;
    await filmCheck(root, {}, async args => { checked = args.segments; return fakeCompare(args); });
    assert.equal(checked.length, 1, 'the patch is not checked as a segment of its own');
    assert.ok(checked[0].endsWith('S1-spliced.mp4'));
    await assert.rejects(filmVerdict(root, { segment: 'S1', accepted: true, statement: '收下' }), /还没有填审片卡/);
    const filed = await fileCard(root);
    assert.equal(filed.result.decision, 'ready');
    await filmVerdict(root, { segment: 'S1', accepted: true, statement: 'Keep S1', wordsHeard: true });
    await assert.rejects(filmSplice(root, { segment: 'S1', plan: 'S1:0-63,S1fix:0-106', note: '再修' }, media), /not accepted/);
    // 采用后用户又发现穿帮：先记退回，再局部修；修好回到“已下载，待审片”，要重新填卡、记采用
    await filmVerdict(root, { segment: 'S1', accepted: false, statement: '穿帮了' });
    const again = await filmSplice(root, { segment: 'S1', plan: 'S1:0-63,S1fix:0-106,S1:169-300', note: '再修穿帮' }, media);
    const reopened = JSON.parse(await readFile(join(root, 'film', 'ledger.json'), 'utf8')).segments.S1;
    assert.equal(reopened.status, 'generated');
    assert.equal(reopened.output, again.output);
    assert.equal(reopened.verdict, undefined);
    assert.equal(reopened.previousVerdicts.at(-1).statement, '穿帮了');
    await assert.rejects(filmVerdict(root, { segment: 'S1', accepted: true, statement: '收下' }), /审片卡|card/);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('splice joins parts of different frame rates at the highest rate', async () => {
  const { dir, root } = await project();
  try {
    const libtv = fakeLibtv();
    libtv.nodes.set('v-1', readback('v-1')); libtv.nodes.set('v-2', readback('v-2', { prompt: '修补后半段。' }));
    await filmStart(root, { title: 't', kind: 'A', shotGate: false });
    for (const [s, n] of [['S1', 'v-1'], ['S1x', 'v-2']]) {
      const shown = await filmShow(root, { segment: s, node: n }, libtv);
      await pass(root, s);
      await filmApprove(root, { segment: s, fingerprint: shown.fingerprint, statement: '授权' });
      await filmSubmit(root, { segment: s }, libtv);
      await filmFetch(root, { segment: s }, libtv);
    }
    const ledger = JSON.parse(await readFile(join(root, 'film', 'ledger.json'), 'utf8'));
    const s1x = ledger.segments.S1x.output;
    const calls = [];
    const isFix = path => path.split('\\').join('/').endsWith(s1x);
    const media = {
      probeVideo: async path => isFix(path) ? { width: 480, height: 854, fps: 30, frames: 210, duration: 7, hasAudio: true } : { width: 480, height: 854, fps: 24, frames: 216, duration: 9, hasAudio: true },
      spliceFrames: async args => { calls.push(args); await writeFile(args.outPath, 'spliced'); }
    };
    const done = await filmSplice(root, { segment: 'S1', plan: 'S1:0-48,S1x:0-210', note: '2–9 秒换成 Wan 修复段' }, media);
    assert.equal(calls[0].fps, 30);
    assert.deepEqual(calls[0].parts.map(p => [p.from, p.to, p.fps]), [[0, 48, 24], [0, 210, 30]]);
    assert.equal(done.duration, 9);
    assert.equal(done.frames, 270);
    const sizeMismatch = { ...media, probeVideo: async path => ({ ...(await media.probeVideo(path)), width: isFix(path) ? 720 : 480 }) };
    await assert.rejects(filmSplice(root, { segment: 'S1', plan: 'S1:0-48,S1x:0-210', note: '修' }, sizeMismatch), /not 720x854|not 480x854/);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('splice joins frame ranges with their own generated sound', { skip: !hasFfmpeg && 'ffmpeg not installed' }, async () => {
  const { spliceFrames, probeVideo } = await import('../../src/adapters/ffmpeg-media.js');
  const dir = await mkdtemp(join(tmpdir(), 'splice-'));
  try {
    const make = (name, color, freq) => spawnSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', `color=c=${color}:s=64x112:r=30:d=2`, '-f', 'lavfi', '-i', `sine=frequency=${freq}:duration=2`,
      '-shortest', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', join(dir, name)]);
    make('a.mp4', 'red', 440); make('b.mp4', 'blue', 880);
    const out = join(dir, 'out.mp4');
    await spliceFrames({ parts: [{ path: join(dir, 'a.mp4'), from: 0, to: 15 }, { path: join(dir, 'b.mp4'), from: 0, to: 30 }, { path: join(dir, 'a.mp4'), from: 45, to: 60 }], fps: 30, outPath: out });
    const info = await probeVideo(out);
    assert.equal(info.frames, 60);
    assert.equal(info.hasAudio, true);
    assert.ok(Math.abs(info.duration - 2) < 0.1, `duration ${info.duration}`);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('a platform BLOCK cannot be approved', async () => {
  const { dir, root } = await project();
  try {
    const libtv = fakeLibtv();
    libtv.nodes.set('v-1', readback('v-1', { audioUrl: 'https://x/a.m4a' }));
    await filmStart(root, { title: 't', kind: 'A', shotGate: false });
    const shown = await filmShow(root, { segment: 'S1', node: 'v-1' }, libtv);
    assert.equal(shown.preflight.pass, false);
    await assert.rejects(filmApprove(root, { segment: 'S1', fingerprint: shown.fingerprint, statement: '提交' }), /BLOCK/);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('no task id after submit: unknown state blocks new approval until reconcile; never resubmits', async () => {
  const { dir, root } = await project();
  try {
    const libtv = fakeLibtv();
    libtv.nodes.set('v-1', readback('v-1'));
    libtv.runNode = async node => { libtv.calls.run.push(node); throw new Error('ECONNRESET'); };
    await filmStart(root, { title: 't', kind: 'B' });
    const shown = await filmShow(root, { segment: 'S1', node: 'v-1' }, libtv);
    await pass(root, 'S1');
    await filmApprove(root, { segment: 'S1', fingerprint: shown.fingerprint, statement: '提交' });
    const sub = await filmSubmit(root, { segment: 'S1' }, libtv);
    assert.equal(sub.status, 'submit_unknown');
    await assert.rejects(filmApprove(root, { segment: 'S1', fingerprint: shown.fingerprint, statement: '再来' }), /reconcile/);
    await assert.rejects(filmShow(root, { segment: 'S1' }, libtv), /finish it/);
    assert.equal((await filmSubmit(root, { segment: 'S1' }, libtv)).submitted, false);
    assert.equal(libtv.calls.run.length, 1);
    await filmReconcile(root, { segment: 'S1', taskId: 'T-9' });
    assert.equal((await filmStatus(root)).segments[0].taskId, 'T-9');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

/** A LibTV-style task id: creation time in Beijing time, then a serial. */
function libtvTaskId(ms) {
  const d = new Date(ms + 8 * 3600 * 1000);
  const p = n => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}${p(d.getUTCHours())}${p(d.getUTCMinutes())}03818368731`;
}

/** Submit whose connection drops after LibTV created the task (2026-11-25 #5 S1): node gets the task, CLI throws. */
async function unknownSubmit(libtv, root, taskId) {
  libtv.nodes.set('v-1', readback('v-1'));
  libtv.runNode = async node => {
    libtv.calls.run.push(node);
    if (taskId) libtv.nodes.get(node).data.taskInfo = { taskId, status: 1, progressPercent: 30 };
    throw new Error("UND_ERR_SOCKET nodesBatch 写回失败");
  };
  await filmStart(root, { title: 't', kind: 'A', shotGate: false });
  const shown = await filmShow(root, { segment: 'S1', node: 'v-1' }, libtv);
  await pass(root, 'S1');
  await filmApprove(root, { segment: 'S1', fingerprint: shown.fingerprint, statement: '授权' });
  const sub = await filmSubmit(root, { segment: 'S1' }, libtv);
  assert.equal(sub.status, 'submit_unknown');
  assert.match(sub.note, /--from-node/);
}

test('reconcile --from-node takes the task this submit created and never resubmits', async () => {
  const { dir, root } = await project();
  try {
    const libtv = fakeLibtv();
    const taskId = libtvTaskId(Date.now());
    await unknownSubmit(libtv, root, taskId);
    const r = await filmReconcile(root, { segment: 'S1', fromNode: true }, libtv);
    assert.equal(r.reconciled, true);
    assert.equal(r.taskId, taskId);
    const st = await filmStatus(root);
    assert.equal(st.segments[0].status, 'submitted');
    assert.equal(st.segments[0].taskId, taskId);
    assert.equal(libtv.calls.run.length, 1);
    const log = await readFile(join(root, 'film', 'log.jsonl'), 'utf8');
    assert.match(log, /"fromNode"/);
    await assert.rejects(filmReconcile(root, { segment: 'S1', fromNode: true }, libtv), /not submit_unknown/);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('reconcile --from-node refuses an empty node, an old task and a changed node; the ledger stays unknown', async () => {
  for (const [name, setup, reason] of [
    ['empty node', () => null, /没有任务号/],
    ['task from an hour ago', () => libtvTaskId(Date.now() - 3600 * 1000), /不在这次提交/],
    ['node changed after submit', libtv => { const id = libtvTaskId(Date.now()); return { id, after: () => { libtv.nodes.get('v-1').data.params.prompt = '改过了'; } }; }, /节点内容和提交时不一样/]
  ]) {
    const { dir, root } = await project();
    try {
      const libtv = fakeLibtv();
      const made = setup(libtv);
      await unknownSubmit(libtv, root, typeof made === 'object' && made ? made.id : made);
      if (made?.after) made.after();
      const r = await filmReconcile(root, { segment: 'S1', fromNode: true }, libtv);
      assert.equal(r.reconciled, false, name);
      assert.match(r.reason, reason, name);
      assert.equal((await filmStatus(root)).segments[0].status, 'submit_unknown', name);
      assert.equal(libtv.calls.run.length, 1, name);
    } finally { await rm(dir, { recursive: true, force: true }); }
  }
});

test('reconcile --from-node recovers a submit whose process died in "submitting", but not a fresh one', async () => {
  for (const [ageMin, ok] of [[15, true], [2, false]]) {
    const { dir, root } = await project();
    try {
      const libtv = fakeLibtv();
      const startedAt = Date.now() - ageMin * 60 * 1000;
      const taskId = libtvTaskId(startedAt);
      await unknownSubmit(libtv, root, taskId);
      const file = join(root, 'film', 'ledger.json');
      const ledger = JSON.parse(await readFile(file, 'utf8'));
      const s = ledger.segments.S1;
      s.status = 'submitting'; s.taskId = null; s.attempt.at = new Date(startedAt).toISOString(); delete s.attempt.finishedAt;
      await writeFile(file, JSON.stringify(ledger, null, 2));
      if (ok) {
        const r = await filmReconcile(root, { segment: 'S1', fromNode: true }, libtv);
        assert.equal(r.reconciled, true);
        assert.equal(r.taskId, taskId);
        assert.equal(r.evidence.staleSubmitting, true);
        assert.equal((await filmStatus(root)).segments[0].status, 'submitted');
      } else {
        await assert.rejects(filmReconcile(root, { segment: 'S1', fromNode: true }, libtv), /under 10 minutes/);
        await assert.rejects(filmReconcile(root, { segment: 'S1', taskId }), /not submit_unknown/);
      }
      assert.equal(libtv.calls.run.length, 1);
    } finally { await rm(dir, { recursive: true, force: true }); }
  }
});

test('reconcile --from-node cannot be mixed with a typed task id', async () => {
  const { dir, root } = await project();
  try {
    const libtv = fakeLibtv();
    await unknownSubmit(libtv, root, libtvTaskId(Date.now()));
    await assert.rejects(filmReconcile(root, { segment: 'S1', fromNode: true, taskId: 'T-1' }, libtv), /cannot be combined/);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('a node that already carries an unknown task is only followed, not resubmitted', async () => {
  const { dir, root } = await project();
  try {
    const libtv = fakeLibtv();
    libtv.nodes.set('v-1', readback('v-1'));
    await filmStart(root, { title: 't', kind: 'B' });
    const shown = await filmShow(root, { segment: 'S1', node: 'v-1' }, libtv);
    await pass(root, 'S1');
    await filmApprove(root, { segment: 'S1', fingerprint: shown.fingerprint, statement: '提交' });
    libtv.nodes.get('v-1').data.taskInfo = { taskId: 'WEB-1', status: 1 }; // someone clicked generate on the canvas
    const sub = await filmSubmit(root, { segment: 'S1' }, libtv);
    assert.equal(sub.submitted, false);
    assert.match(sub.reason, /只续跑/);
    const st = await filmStatus(root);
    assert.equal(st.segments[0].status, 'submitted');
    assert.equal(st.segments[0].taskId, 'WEB-1');
    assert.equal(libtv.calls.run.length, 0);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('a replication submits its whole-film approval in parallel, without waiting for earlier segments', async () => {
  const { dir, root } = await project();
  try {
    const libtv = fakeLibtv();
    libtv.nodes.set('v-1', readback('v-1')); libtv.nodes.set('v-2', readback('v-2', { prompt: '第二段' }));
    await filmStart(root, { title: 't', kind: 'B' });
    await filmShow(root, { segment: 'S1', node: 'v-1' }, libtv);
    await filmShow(root, { segment: 'S2', node: 'v-2' }, libtv);
    await pass(root, 'S1'); await pass(root, 'S2');
    const { batch } = await filmStatus(root);
    await filmApprove(root, { segment: 'all', fingerprint: batch.fingerprint, statement: '整条都提交' });
    await filmSubmit(root, { segment: 'S2' }, libtv);
    await filmSubmit(root, { segment: 'S1' }, libtv);
    assert.deepEqual(libtv.calls.run, ['v-2', 'v-1']);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('whole-film approval binds every shown segment; a redo on the same node is allowed after rejection', async () => {
  const { dir, root } = await project();
  try {
    const libtv = fakeLibtv();
    libtv.nodes.set('v-1', readback('v-1')); libtv.nodes.set('v-2', readback('v-2', { prompt: '第二段' }));
    await filmStart(root, { title: 't', kind: 'D' });
    await filmShow(root, { segment: 'S1', node: 'v-1' }, libtv);
    await filmShow(root, { segment: 'S2', node: 'v-2' }, libtv);
    await pass(root, 'S1'); await pass(root, 'S2');
    const { batch } = await filmStatus(root);
    assert.deepEqual(batch.segments, ['S1', 'S2']);
    await assert.rejects(filmApprove(root, { segment: 'all', fingerprint: 'x', statement: '整条都提交' }), /整条授权/);
    const ok = await filmApprove(root, { segment: 'all', fingerprint: batch.fingerprint, statement: '整条都提交' });
    assert.deepEqual(ok.approved, ['S1', 'S2']);
    const early = await filmSubmit(root, { segment: 'S2' }, libtv);
    assert.equal(early.submitted, false); assert.match(early.reason, /先提交 S1/, 'whole-film approval goes in story order');
    await filmSubmit(root, { segment: 'S1' }, libtv);
    const waiting = await filmSubmit(root, { segment: 'S2' }, libtv);
    assert.match(waiting.reason, /还没出片/, 'the next segment waits for the previous result');
    await filmFetch(root, { segment: 'S1' }, libtv);
    const unchecked = await filmSubmit(root, { segment: 'S2' }, libtv);
    assert.match(unchecked.reason, /还没检查/, 'and for that result to be checked');
    await filmCheck(root, {}, fakeCompare);
    await filmSubmit(root, { segment: 'S2' }, libtv);
    assert.deepEqual(libtv.calls.run, ['v-1', 'v-2']);

    await filmVerdict(root, { segment: 'S1', accepted: false, statement: '店员表情不对' });
    libtv.nodes.get('v-1').data.params.prompt = '她推门进来，店员皱眉。';
    const redo = await filmShow(root, { segment: 'S1' }, libtv);
    assert.equal(redo.preflight.pass, true, 'previous task of this segment does not block a redo on the same node');
    const st = await filmStatus(root);
    assert.equal(st.segments[0].redoCount, 1);

    const stats = await filmStats(dir);
    assert.equal(stats.onFilmLedger, 1);
    assert.equal(stats.firstPassRate, 0, 'S1 was rejected the first time');
    assert.deepEqual(stats.byModel['Wan 3.0 Prime'], { judged: 1, accepted: 0, acceptRate: 0 });
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('simple replication on full autonomy: one hand-over, reviewed ≥10 s packages self-approved, one redo, cap stops', async () => {
  const { dir, root } = await project();
  try {
    const libtv = fakeLibtv();
    libtv.nodes.set('v-1', readback('v-1')); libtv.nodes.set('v-2', readback('v-2', { prompt: '第二段' }));
    const short = readback('v-3', { prompt: '第三段' }); short.data.params.settings.duration = 6; libtv.nodes.set('v-3', short);
    await filmStart(root, { title: 't', kind: 'C' });
    const s1 = await filmShow(root, { segment: 'S1', node: 'v-1' }, libtv);
    await pass(root, 'S1');
    await assert.rejects(filmApprove(root, { segment: 'S1', auto: true }), /film autopilot/, 'no hand-over, no self-approval');
    await assert.rejects(filmAutopilot(root, { segments: 2, statement: ' ' }), /--statement/);
    const auto = await filmAutopilot(root, { segments: 2, extra: 1, statement: '简单复刻全权交给你，路由按草案' });
    assert.equal(auto.maxSubmissions, 3);
    await assert.rejects(filmAutopilot(root, { segments: 5, statement: '再加点' }), /不能再改/);

    await assert.rejects(filmApprove(root, { segment: 'S1', auto: true, fingerprint: 'old' }), /指纹/);
    const a1 = await filmApprove(root, { segment: 'S1', auto: true, fingerprint: s1.fingerprint });
    assert.equal(a1.scope, 'autopilot');
    await filmShow(root, { segment: 'S2', node: 'v-2' }, libtv);
    await assert.rejects(filmApprove(root, { segment: 'S2', auto: true }), /对抗式审查/, 'self-approval still needs the review');
    await pass(root, 'S2');
    await filmApprove(root, { segment: 'S2', auto: true });
    await filmShow(root, { segment: 'S3', node: 'v-3' }, libtv); await pass(root, 'S3');
    await assert.rejects(filmApprove(root, { segment: 'S3', auto: true }), /不短于 10 秒/);

    await filmSubmit(root, { segment: 'S1' }, libtv); await filmSubmit(root, { segment: 'S2' }, libtv);
    await filmFetch(root, { segment: 'S1' }, libtv); await filmFetch(root, { segment: 'S2' }, libtv);
    await filmVerdict(root, { segment: 'S1', accepted: false, statement: '自查：接缝衣服左右反了', selfCheck: true });
    libtv.nodes.get('v-1').data.params.prompt = '她推门进来，新文胸在画面左边。';
    await filmShow(root, { segment: 'S1' }, libtv); await pass(root, 'S1');
    await assert.rejects(filmApprove(root, { segment: 'S1', auto: true }), /--reason/);
    const redo = await filmApprove(root, { segment: 'S1', auto: true, reason: '接缝衣服左右反了' });
    assert.equal(redo.scope, 'autopilot_rework');
    await filmSubmit(root, { segment: 'S1' }, libtv); await filmFetch(root, { segment: 'S1' }, libtv);
    await filmVerdict(root, { segment: 'S1', accepted: false, statement: '自查：还是反了', selfCheck: true });
    libtv.nodes.get('v-1').data.params.prompt = '第三版';
    await filmShow(root, { segment: 'S1' }, libtv); await pass(root, 'S1');
    await assert.rejects(filmApprove(root, { segment: 'S1', auto: true, reason: '还是反了' }), /额度用完|返修过一次/, 'second failure or cap goes back to the user');
    assert.equal((await filmStatus(root)).autopilot.used, 3);
    assert.equal(libtv.calls.run.length, 3);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('rework budget: one self-approved redo per segment, never past segments + extra', async () => {
  const { dir, root } = await project();
  try {
    const libtv = fakeLibtv();
    libtv.nodes.set('v-1', readback('v-1')); libtv.nodes.set('v-2', readback('v-2', { prompt: '第二段' }));
    await filmStart(root, { title: 't', kind: 'A', shotGate: false });
    await assert.rejects(filmBudget(root, { extra: 2, statement: '允许' }), /先 film show/);
    await filmShow(root, { segment: 'S1', node: 'v-1' }, libtv);
    await filmShow(root, { segment: 'S2', node: 'v-2' }, libtv);
    await assert.rejects(filmBudget(root, { extra: 9, statement: '允许' }), /0 to 5/);
    const budget = await filmBudget(root, { extra: 1, statement: '允许，总数上限 N+2' });
    assert.equal(budget.maxSubmissions, 3);
    await assert.rejects(filmBudget(root, { extra: 2, statement: '再加点' }), /不能再改/, 'the budget cannot be raised later');

    await pass(root, 'S1'); await pass(root, 'S2');
    const { batch } = await filmStatus(root);
    await filmApprove(root, { segment: 'all', fingerprint: batch.fingerprint, statement: '整条都提交' });
    await assert.rejects(filmApprove(root, { segment: 'S1', fingerprint: 'x', rework: true, reason: '脸不对' }), /指纹|授权/);
    await filmSubmit(root, { segment: 'S1' }, libtv); await filmFetch(root, { segment: 'S1' }, libtv);
    await filmCheck(root, {}, fakeCompare);
    await filmSubmit(root, { segment: 'S2' }, libtv); await filmFetch(root, { segment: 'S2' }, libtv);

    await assert.rejects(filmVerdict(root, { segment: 'S1', accepted: true, statement: '我觉得行', selfCheck: true }), /采用要用户说/);
    await filmVerdict(root, { segment: 'S1', accepted: false, statement: '自查：店员换了人', selfCheck: true });
    libtv.nodes.get('v-1').data.params.prompt = '她推门进来，还是同一个店员。';
    const redo = await filmShow(root, { segment: 'S1' }, libtv);
    await assert.rejects(filmApprove(root, { segment: 'S1', fingerprint: redo.fingerprint, rework: true, reason: '店员换了人' }), /对抗式审查/, 'a redo still needs its review');
    await pass(root, 'S1');
    await assert.rejects(filmApprove(root, { segment: 'S1', fingerprint: redo.fingerprint, rework: true, reason: ' ' }), /--reason/);
    await assert.rejects(filmApprove(root, { segment: 'all', fingerprint: redo.fingerprint, rework: true, reason: '店员换了人' }), /一段一段/);
    const ok = await filmApprove(root, { segment: 'S1', fingerprint: redo.fingerprint, rework: true, reason: '店员换了人' });
    assert.equal(ok.scope, 'rework');
    assert.equal(ok.used, 3);
    const ledger = JSON.parse(await readFile(join(root, 'film', 'ledger.json'), 'utf8'));
    assert.match(ledger.segments.S1.approval.statement, /允许，总数上限 N\+2.*店员换了人/);
    await filmSubmit(root, { segment: 'S1' }, libtv);
    await filmFetch(root, { segment: 'S1' }, libtv);

    await filmVerdict(root, { segment: 'S1', accepted: false, statement: '自查：还是不对', selfCheck: true });
    libtv.nodes.get('v-1').data.params.prompt = '第三版';
    const third = await filmShow(root, { segment: 'S1' }, libtv); await pass(root, 'S1');
    await assert.rejects(filmApprove(root, { segment: 'S1', fingerprint: third.fingerprint, rework: true, reason: '还是不对' }), /返修过一次/);

    await filmVerdict(root, { segment: 'S2', accepted: false, statement: '自查：产品颜色错', selfCheck: true });
    libtv.nodes.get('v-2').data.params.prompt = '第二段，肤色款';
    const s2 = await filmShow(root, { segment: 'S2' }, libtv); await pass(root, 'S2');
    await assert.rejects(filmApprove(root, { segment: 'S2', fingerprint: s2.fingerprint, rework: true, reason: '产品颜色错' }), /额度用完.*最多提交 3 次/);
    assert.deepEqual(libtv.calls.run, ['v-1', 'v-2', 'v-1']);
    assert.deepEqual((await filmStatus(root)).reworkBudget, { maxSubmissions: 3, used: 3, statement: '允许，总数上限 N+2' });
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('budget can name the planned segment count before later segments exist', async () => {
  const { dir, root } = await project();
  try {
    const libtv = fakeLibtv();
    libtv.nodes.set('v-1', readback('v-1')); libtv.nodes.set('v-2', readback('v-2', { prompt: '第二段' }));
    await filmStart(root, { title: 't', kind: 'B' });
    await assert.rejects(filmBudget(root, { extra: 2, statement: '允许' }), /--segments/);
    await filmShow(root, { segment: 'S1', node: 'v-1' }, libtv);
    await filmShow(root, { segment: 'S2', node: 'v-2' }, libtv);
    await assert.rejects(filmBudget(root, { extra: 2, segments: 1, statement: '允许' }), /不能少于/);
    await assert.rejects(filmBudget(root, { extra: 2, segments: 0, statement: '允许' }), /1 to 20/);
    const b = await filmBudget(root, { extra: 2, segments: 3, statement: '允许，总数上限 N+2' });
    assert.equal(b.maxSubmissions, 5);
    assert.equal(b.segments, 3);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('without a budget a redo needs the user', async () => {
  const { dir, root } = await project();
  try {
    const libtv = fakeLibtv();
    libtv.nodes.set('v-1', readback('v-1'));
    await filmStart(root, { title: 't', kind: 'A', shotGate: false });
    const shown = await filmShow(root, { segment: 'S1', node: 'v-1' }, libtv);
    await pass(root, 'S1');
    await assert.rejects(filmApprove(root, { segment: 'S1', fingerprint: shown.fingerprint, rework: true, reason: '脸不对' }), /没有设返修额度/);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('card block is replaced in place and the user text around it is kept', async () => {
  const { dir, root } = await project();
  try {
    const libtv = fakeLibtv();
    libtv.nodes.set('v-1', readback('v-1'));
    await filmStart(root, { title: 't', kind: 'D' });
    const cardPath = join(root, '项目卡.md');
    await writeFile(cardPath, `${await readFile(cardPath, 'utf8')}\n## 5. 我的备注\n用户说：开场要近景。\n`);
    await filmShow(root, { segment: 'S1', node: 'v-1' }, libtv);
    const card = await readFile(cardPath, 'utf8');
    assert.equal(card.match(/段落进度（film 账本）/g).length, 1);
    assert.match(card, /用户说：开场要近景。/);
    assert.match(card, /\| S1 \| v-1 \| 已展示生成包，等授权 \|/);
    await assert.rejects(filmStart(root, { title: 't', kind: 'D' }), /already exists/);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('adopt records a segment generated outside the path without inventing an approval', async () => {
  const { dir, root } = await project();
  try {
    const libtv = fakeLibtv();
    libtv.nodes.set('v-old', readback('v-old', { taskInfo: { taskId: 'T-OLD', status: 2 }, url: ['https://x/o.mp4'] }));
    libtv.nodes.set('v-new', readback('v-new'));
    await filmStart(root, { title: 't', kind: 'B' });
    await assert.rejects(filmShow(root, { segment: 'S1', node: 'v-old' }, libtv), /film adopt/);
    await assert.rejects(filmAdopt(root, { segment: 'S1', node: 'v-old', note: '' }, libtv), /--note/);
    await assert.rejects(filmAdopt(root, { segment: 'S1', node: 'v-new', note: 'x' }, libtv), /film show/);
    const adopted = await filmAdopt(root, { segment: 'S1', node: 'v-old', note: '11-17 画布上点的生成' }, libtv);
    assert.equal(adopted.status, 'ready_to_fetch');
    const fetched = await filmFetch(root, { segment: 'S1' }, libtv);
    assert.equal(fetched.status, 'generated');
    const st = await filmStatus(root);
    assert.equal(st.counts.approvals, 0);
    assert.equal(st.counts.submits, 0);
    assert.equal(libtv.calls.run.length, 0);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('libtvCli reports a node that is not on the canvas instead of a parse error', async () => {
  const cli = libtvCli({ runner: async () => ({ code: 0, stdout: '{"count":0,"matches":[]}' }) });
  await assert.rejects(cli.readNode('v-x'), /不在当前默认画布/);
});

test('libtvCli passes only official CLI arguments', async () => {
  const seen = [];
  const cli = libtvCli({ runner: async (exe, args) => { seen.push([exe, ...args]); return { code: 0, stdout: '{}' }; } });
  await cli.readNode('v-1', 'proj'); await cli.runNode('v-1'); await cli.download('v-1', 'out', { libtvProject: null, watermark: false });
  assert.deepEqual(seen, [['libtv', 'node', 'v-1', '-p', 'proj'], ['libtv', 'node', 'v-1', '--run'], ['libtv', 'download', '-n', 'v-1', '-o', 'out', '--watermark', 'false']]);
  const failing = libtvCli({ runner: async () => ({ code: 1, stdout: '', stderr: 'login expired' }) });
  await assert.rejects(failing.readNode('v-1'), /exited 1: login expired/);
});

test('film check compares the generated segments in order and records the result', { skip: !hasFfmpeg && 'ffmpeg not installed' }, async () => {
  const { dir, root } = await project();
  try {
    const clip = join(dir, 'clip.mp4');
    const r = spawnSync('ffmpeg', ['-v', 'error', '-nostdin', '-f', 'lavfi', '-i', 'color=c=red:size=320x568:rate=24:duration=2', '-f', 'lavfi', '-i', 'anoisesrc=d=2:c=brown:a=0.5',
      '-shortest', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', clip], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    const libtv = fakeLibtv({ videoFile: clip });
    libtv.nodes.set('v-1', readback('v-1')); libtv.nodes.set('v-2', readback('v-2', { prompt: '二' }));
    await filmStart(root, { title: 't', kind: 'D' });
    for (const [s, n] of [['S1', 'v-1'], ['S2', 'v-2']]) {
      const shown = await filmShow(root, { segment: s, node: n }, libtv);
      await pass(root, s);
      await filmApprove(root, { segment: s, fingerprint: shown.fingerprint, statement: '提交' });
      await filmSubmit(root, { segment: s }, libtv);
      await filmFetch(root, { segment: s }, libtv);
    }
    const check = await runFilm(['check', '--project', root]);
    assert.deepEqual(check.segments, ['S1', 'S2']);
    assert.match(check.read, /^film\/checks\/.+\/report\.md$/);
    assert.equal((await filmStatus(root)).lastCheck.segments.length, 2);
    const card = JSON.parse(await readFile(join(root, check.dir, 'card.json'), 'utf8'));
    assert.equal(card.rows.length > 20, true);
    assert.equal(existsSync(join(root, check.dir, 'frames', 't000.png')), true, 'full-size review frames are written');
    assert.equal(existsSync(join(root, check.dir, 'frames', 't003.png')), true);
    assert.equal(existsSync(join(root, check.dir, 'motion', 'open.png')), true, 'motion strips are written');
    assert.equal(existsSync(join(root, check.dir, 'motion', 'seam-1.png')), true);
    const listening = await runFilm(['clip', '--project', root, '--from', '1', '--to', '3']);
    assert.equal(existsSync(join(root, listening.file)), true, 'a listening clip is cut for the user');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('review card: problems block filing, edits after filing and a redone output block acceptance', async () => {
  const { dir, root } = await project();
  try {
    const libtv = fakeLibtv();
    libtv.nodes.set('v-1', readback('v-1'));
    await filmStart(root, { title: 't', kind: 'B' });
    const shown = await filmShow(root, { segment: 'S1', node: 'v-1' }, libtv);
    await pass(root, 'S1');
    await filmApprove(root, { segment: 'S1', fingerprint: shown.fingerprint, statement: '提交' });
    await filmSubmit(root, { segment: 'S1' }, libtv);
    await filmFetch(root, { segment: 'S1' }, libtv);
    await filmCheck(root, {}, fakeCompare);

    await assert.rejects(filmCard(root, {}), /审片卡还不能用/, 'an empty template cannot be filed');
    await assert.rejects(fileCard(root, card => { card.rows.find(r => r.id === 'lines').by = 'vision'; }), /听不到声音/);
    await assert.rejects(fileCard(root, card => { card.rows.find(r => r.id === 'product').evidence = [{ time: 1, image: '../../outside.png' }]; }), /不在本检查目录里/);
    await assert.rejects(fileCard(root, card => { Object.assign(card.rows.find(r => r.id === 'goof'), { verdict: 'fail', evidence: [] }); }), /要附出问题的时间点/);

    const failed = await fileCard(root, card => { Object.assign(card.rows.find(r => r.id === 'product'), { verdict: 'fail', note: '调节扣画成闭合滑扣', evidence: [{ time: 0, image: 'frames/t000.png' }] }); });
    assert.equal(failed.result.decision, 'rework');
    assert.deepEqual(failed.result.fails.map(r => r.id), ['product']);
    const md = await readFile(join(root, failed.result.read), 'utf8');
    assert.match(md, /不交付/);
    assert.match(md, /调节扣画成闭合滑扣/);

    const listen = await fileCard(root, card => { for (const r of card.rows.filter(x => x.kind === 'audio')) Object.assign(r, { verdict: 'unsure', by: '', note: '听不到', evidence: [{ time: 2, until: 5 }] }); });
    assert.equal(listen.result.decision, 'listen');

    const ok = await fileCard(root);
    await writeFile(ok.path, (await readFile(ok.path, 'utf8')).replace('看过', '改过'));
    await assert.rejects(filmVerdict(root, { segment: 'S1', accepted: true, statement: '采用' }), /被改过/, 'a card edited after filing does not count');
    await fileCard(root);
    await filmVerdict(root, { segment: 'S1', accepted: false, statement: '店员表情不对' });
    libtv.nodes.set('v-1', readback('v-1', { prompt: '她推门进来，笑了。' }));
    const redo = await filmShow(root, { segment: 'S1' }, libtv);
    await pass(root, 'S1');
    await filmApprove(root, { segment: 'S1', fingerprint: redo.fingerprint, statement: '重做一次' });
    await filmSubmit(root, { segment: 'S1' }, libtv);
    await filmFetch(root, { segment: 'S1' }, libtv);
    await assert.rejects(filmVerdict(root, { segment: 'S1', accepted: true, statement: '采用' }), /现在这版还没有 film check/, 'the old card does not cover the redone output');
    await filmVerdict(root, { segment: 'S1', accepted: false, statement: '还是不行' });
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('film listen runs the local tool once, names spans to hear, writes a lip strip and fills the audio hints', async () => {
  const { dir, root } = await project();
  try {
    const libtv = fakeLibtv();
    libtv.nodes.set('v-1', readback('v-1'));
    await filmStart(root, { title: 't', kind: 'B' });
    const shown = await filmShow(root, { segment: 'S1', node: 'v-1' }, libtv);
    await pass(root, 'S1');
    await filmApprove(root, { segment: 'S1', fingerprint: shown.fingerprint, statement: '提交' });
    await filmSubmit(root, { segment: 'S1' }, libtv);
    await filmFetch(root, { segment: 'S1' }, libtv);
    await filmCheck(root, {}, fakeCompare);
    const calls = [];
    const runner = async (exe, args) => {
      calls.push({ exe, args });
      const out = args[args.indexOf('--out') + 1];
      await mkdir(out, { recursive: true });
      await writeFile(join(out, 'prosody.json'), JSON.stringify({ comparison: null, lines: [
        { start: 0.5, end: 2, text: '这是收腹裤吗', chars_per_sec: 5, pitch_range_semitones: 2, gap_to_next: 1 },
        { start: 3, end: 5.9, text: '对高腰的', chars_per_sec: 5, pitch_range_semitones: 8 },
        { start: 7, end: 9, text: '我买两条', chars_per_sec: 5, pitch_range_semitones: 8 }] }));
      return { code: 0, stdout: '', stderr: '' };
    };
    const media = { probeVideo: async () => ({ width: 480, height: 854, duration: 12, fps: 24 }), decodeFrameAtTime: async (_p, _t, { width, height }) => new Uint8Array(width * height * 3), writeRgbPng: async (_rgb, _w, _h, out) => writeFile(out, 'png') };
    const listener = { python: 'python3', script: 'prosody_pull.py', backend: 'faster-whisper' };
    const r = await filmListen(root, {}, { runner, media, listener });
    assert.equal(calls.length, 1);
    assert.ok(calls[0].args.includes('--backend') && calls[0].args.includes('faster-whisper'));
    assert.equal(r.lines, 3);
    assert.ok(r.spans.some(x => /念稿/.test(x.why)), 'flat delivery is a span to hear');
    assert.ok(r.cutoffs.some(x => x.text === '对高腰的'), 'a line ending right at the seam is flagged');
    assert.equal(r.lipStrip, 'motion/lips.png');
    const { lastCheck } = await filmStatus(root);
    const card = JSON.parse(await readFile(join(root, lastCheck.dir, 'card.json'), 'utf8'));
    assert.match(card.rows.find(x => x.id === 'emotion').hint, /重点听/);
    assert.match(card.rows.find(x => x.id === 'lipsync').hint, /motion\/lips\.png/);
    await assert.rejects(filmListen(root, {}, { runner, media, listener }), /已经听写过/, 'one listen per check');
    await fileCard(root, c => Object.assign(c.rows.find(x => x.id === 'lipsync'), { by: 'vision', note: '说话时嘴在动', evidence: [{ time: 1, image: 'motion/lips.png' }] }));
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('film command prints usage and refuses unknown actions', async () => {
  assert.match((await runFilm([])).usage, /film submit/);
  await assert.rejects(runFilm(['launch', '--project', 'x']), /unknown film action/);
  await assert.rejects(runFilm(['verdict', '--project', 'x', '--segment', 'S1', '--statement', 'a']), /exactly one/);
});

test('asset gate: film show blocks character/product images that were not rebuilt', async () => {
  const { dir, root } = await project();
  try {
    const libtv = fakeLibtv();
    libtv.nodes.set('v-1', readback('v-1'));
    await filmStart(root, { title: 't', kind: 'A', assetGate: true, shotGate: false });
    const blocked = await filmShow(root, { segment: 'S1', node: 'v-1' }, libtv);
    assert.equal(blocked.preflight.pass, false);
    assert.ok(blocked.preflight.findings.some(f => f.code === 'asset_unregistered'));
    await writeFile(join(root, 'card.png'), 'x');
    await assert.rejects(filmAsset(root, { node: 'i-1', role: 'character', file: 'card.png', built: true }), /--note/);
    await filmAsset(root, { node: 'i-1', role: 'character', file: 'card.png' });
    const raw = await filmShow(root, { segment: 'S1' }, libtv);
    assert.ok(raw.preflight.findings.some(f => f.code === 'asset_not_built'));
    await filmAsset(root, { node: 'i-1', role: 'character', file: 'card.png', built: true, note: '分层真实感：塑像→模特卡身份→皮肤/发丝样片→定妆闪光' });
    const ok = await filmShow(root, { segment: 'S1' }, libtv);
    assert.equal(ok.preflight.pass, true);
    assert.equal(ok.fingerprint, blocked.fingerprint, 'the gate does not change the package fingerprint');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('台词比对门: a re-voiced take blocks acceptance until the user has listened; a new output needs a new comparison', async () => {
  const { dir, root } = await project();
  try {
    const libtv = fakeLibtv();
    libtv.nodes.set('v-1', readback('v-1')); libtv.nodes.set('v-2', readback('v-2', { prompt: '修补。' }));
    await filmStart(root, { title: 't', kind: 'A', shotGate: false });
    for (const [s, n] of [['S1', 'v-1'], ['S1fix', 'v-2']]) {
      const shown = await filmShow(root, { segment: s, node: n }, libtv);
      await pass(root, s);
      await filmApprove(root, { segment: s, fingerprint: shown.fingerprint, statement: '授权' });
      await filmSubmit(root, { segment: s }, libtv);
      await filmFetch(root, { segment: s }, libtv);
    }
    const src = await sourceFile(dir);
    await assert.rejects(filmWords(root, { segment: 'S1' }, fakeTranscriber('a', 'b')), /--source/);
    const bad = await filmWords(root, { segment: 'S1', source: src, sourceStart: 0, sourceEnd: 12.8 }, fakeTranscriber('b-s1', 'b-s1v3'));
    assert.equal(bad.decision, 'fail');
    assert.ok(bad.reasons.some(r => /开口时间差/.test(r)), 'the early start is named');
    assert.match(bad.next, /--reject --self-check/);
    await filmCheck(root, {}, fakeCompare);
    await fileCard(root);
    await assert.rejects(filmVerdict(root, { segment: 'S1', accepted: true, statement: '采用' }), /台词被改/);
    const ledger = JSON.parse(await readFile(join(root, 'film', 'ledger.json'), 'utf8'));
    assert.equal(ledger.segments.S1.words.decision, 'fail');
    assert.match(await readFile(join(root, ledger.segments.S1.words.dir, 'words.md'), 'utf8'), /台词被改/);
    // the user listened and says the words are right: accepted with --words-heard, recorded on the verdict
    await filmVerdict(root, { segment: 'S1', accepted: true, statement: '听过了，没改词', wordsHeard: true });
    assert.equal((await filmStatus(root)).segments[0].verdict.card.wordsHeard, true);
    // a spliced output is a new output: the old comparison no longer counts
    await filmVerdict(root, { segment: 'S1', accepted: false, statement: '还是要修' });
    await filmSplice(root, { segment: 'S1', plan: 'S1:0-63,S1fix:0-106,S1:169-300', note: '补 0-3.5 秒' }, fakeSpliceMedia());
    await filmCheck(root, {}, fakeCompare);
    await fileCard(root);
    await assert.rejects(filmVerdict(root, { segment: 'S1', accepted: true, statement: '采用' }), /还没比对台词/);
    const ok = await filmWords(root, { segment: 'S1', source: src, sourceEnd: 12.77 }, fakeTranscriber('a-s1src', 'a-s1v2'));
    assert.equal(ok.decision, 'pass');
    await filmVerdict(root, { segment: 'S1', accepted: true, statement: '采用' });
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('patch takes (S1fix) may be shorter than 10 s on autopilot; whole segments may not (user 2026-11-29)', async () => {
  const { dir, root } = await project();
  try {
    const libtv = fakeLibtv();
    const short = () => { const r = readback('v-9', { prompt: '补 0–3.5 秒' }); r.data.params.settings.duration = 6; return r; };
    libtv.nodes.set('v-9', short());
    await filmStart(root, { title: 't', kind: 'C' });
    await filmAutopilot(root, { segments: 2, extra: 2, statement: '全权' });
    await filmShow(root, { segment: 'S2', node: 'v-9' }, libtv); await pass(root, 'S2');
    await assert.rejects(filmApprove(root, { segment: 'S2', auto: true }), /不短于 10 秒.*S1fix/);
    await filmShow(root, { segment: 'S1fix', node: 'v-9' }, libtv); await pass(root, 'S1fix');
    const ok = await filmApprove(root, { segment: 'S1fix', auto: true });
    assert.equal(ok.scope, 'autopilot');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('镜头地图门: A-kind show blocks without a shot map, then checks cuts, fixed camera and per-line performance (user 2026-11-29)', async () => {
  const { dir, root } = await project();
  try {
    const libtv = fakeLibtv();
    libtv.nodes.set('v-1', readback('v-1', { prompt: '她站在客厅里讲解。6 秒硬切到背面。镜头缓慢推近。' }));
    libtv.nodes.get('v-1').data.params.videoList = [];
    await filmStart(root, { title: 't', kind: 'A' });
    const bare = await filmShow(root, { segment: 'S1', node: 'v-1' }, libtv);
    assert.ok(bare.preflight.findings.some(f => f.code === 'shot_map_missing'));
    // Plant a measured tripod map: one cut at 3.3 s, one setup, two lines of speech in S1.
    await mkdir(join(root, 'film', 'shots'), { recursive: true });
    await writeFile(join(root, 'film', 'shots', 'shot-map.json'), JSON.stringify({ start: 0, end: 12, cuts: [3.3], setups: 1, shots: [{ index: 1, start: 0, end: 3.3, setup: 1, camera: 'fixed' }, { index: 2, start: 3.3, end: 12, setup: 1, camera: 'fixed', cutFromPrevious: { sameSetup: true } }] }));
    await writeFile(join(root, 'film', 'shots', 'transcript.json'), JSON.stringify({ segments: [{ start: 0.5, end: 3, text: 'My melons are wide.' }, { start: 4, end: 8, text: 'Think again, sister.' }] }));
    const ledger = JSON.parse(await readFile(join(root, 'film', 'ledger.json'), 'utf8'));
    ledger.shotMap = { file: 'film/shots/shot-map.json', transcript: 'film/shots/transcript.json', source: join(root, 'src.mp4'), windows: { S1: { start: 0, end: 12 } } };
    await writeFile(join(root, 'film', 'ledger.json'), JSON.stringify(ledger));
    const bad = await filmShow(root, { segment: 'S1' }, libtv);
    const codes = bad.preflight.findings.map(f => f.code);
    for (const c of ['shot_cut_unwritten', 'shot_extra_cut', 'camera_extra_move', 'camera_fixed_unwritten', 'performance_missing']) assert.ok(codes.includes(c), c);
    assert.equal(bad.preflight.pass, false);
    libtv.nodes.get('v-1').data.params.prompt = [
      '固定机位，镜头全程不动，不推拉、不摇移；同一机位跳剪，背景和取景不变。0–3.3 秒正面。3.3 秒硬切到背面。',
      '',
      '逐句表演',
      '- 0.5–3 秒：因为想让大胸观众觉得被说中，她直视镜头，眉头微皱、嘴角下撇，语气拖长带点自嘲。',
      '- 4–8 秒：她想安慰观众，回头看镜头，笑着挑眉，语速加快、声音上扬，手指拉起肩带。'
    ].join('\n');
    const unbound = await filmShow(root, { segment: 'S1' }, libtv);
    assert.deepEqual([...new Set(unbound.preflight.findings.filter(f => f.level === 'BLOCK').map(f => f.code))], ['source_not_bound', 'shot_image_missing', 'residue_missing', 'replication_method_missing']);
    libtv.nodes.get('v-1').data.params.videoList = [{ nodeId: 'v-9', label: '原片', url: 'https://x/ref.mp4', durationSec: 12 }];
    libtv.videoColor = async () => 42;
    const unseen = await filmShow(root, { segment: 'S1' }, libtv);
    assert.deepEqual(unseen.preflight.findings.filter(f => f.level === 'BLOCK').map(f => f.code), ['residue_missing'], 'nothing goes out before the residue check');
    await residueDone(root, 'S1', packageMediaKey(nodePackage(libtv.nodes.get('v-1'))));
    const good = await filmShow(root, { segment: 'S1' }, libtv);
    assert.equal(good.preflight.pass, true, JSON.stringify(good.preflight.findings));
    assert.ok(good.preflight.findings.some(f => f.code === 'keyframes_unchecked'), 'keyframes not measured yet only warns');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('film shots re-run on another source measures the new source, not the previous clip (2026-11-30)', async () => {
  const { dir, root } = await project();
  try {
    await filmStart(root, { title: 't', kind: 'A' });
    const a = join(dir, 'a.mp4'); const b = join(dir, 'b.mp4');
    await writeFile(a, 'A'); await writeFile(b, 'B');
    const transcript = join(dir, 't.json'); await writeFile(transcript, JSON.stringify({ segments: [] }));
    const cutFrom = [];
    // like ffmpeg -n: never overwrites an existing clip
    const media = {
      cutClip: async (src, out) => { if (!existsSync(out)) await writeFile(out, await readFile(src)); cutFrom.push(String(await readFile(out))); },
      probeVideo: async () => ({ width: 160, height: 284, fps: 10, duration: 4 }),
      decodeFrames: async () => ({ frames: [] })
    };
    const runner = async (cmd, args) => ({ code: 0, stdout: JSON.stringify({ start: Number(args[args.indexOf('--start') + 1]), end: Number(args[args.indexOf('--end') + 1]), samples: [], cutPairs: [] }), stderr: '' });
    const deps = { runner, transcriber: { python: 'python3', script: 'x' }, media };
    await filmShots(root, { source: a, segments: 'S1:0-4', transcript }, deps);
    await filmShots(root, { source: b, segments: 'S1:0-4', transcript }, deps);
    assert.deepEqual(cutFrom, ['A', 'B'], 'the second run cuts the new source');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('film shots takes frame-checked manual cuts only with evidence, and records them (2026-12-09 1208-2 missed 2.57)', async () => {
  assert.deepEqual(parseManualCuts(undefined), []);
  assert.throws(() => parseManualCuts('2.57'), /cuts-evidence/);
  assert.throws(() => parseManualCuts('abc', '逐帧核实：2.53 门外、2.60 店内，帧差 56'), /逗号分隔/);
  assert.deepEqual(parseManualCuts('16.73, 2.57,2.57', '逐帧核实：前后帧画面不同，帧差 56'), [2.57, 16.73]);
  assert.deepEqual(mergeCuts([1.7, 2.6], [2.57, 4.1]), [1.7, 2.6, 4.1], 'a manual cut next to a detected one is not doubled');
  const { dir, root } = await project();
  try {
    await filmStart(root, { title: 't', kind: 'A' });
    const a = join(dir, 'a.mp4'); await writeFile(a, 'A');
    const transcript = join(dir, 't.json'); await writeFile(transcript, JSON.stringify({ segments: [] }));
    const media = { cutClip: async (src, out) => writeFile(out, 'A'), probeVideo: async () => ({ width: 160, height: 284, fps: 10, duration: 5 }), decodeFrames: async () => ({ frames: [] }) };
    let trackCuts;
    const runner = async (cmd, args) => { trackCuts = args[args.indexOf('--cuts') + 1]; return { code: 0, stdout: JSON.stringify({ start: 0, end: 5, samples: [], cutPairs: [] }), stderr: '' }; };
    const out = await filmShots(root, { source: a, segments: 'S1:0-5', transcript, manualCuts: '2.57', manualCutsEvidence: '逐帧核实：2.53 门外斑马线、2.60 店内货架，帧差 56' }, { runner, transcriber: { python: 'python3', script: 'x' }, media });
    assert.deepEqual(out.cuts, [2.57]);
    assert.equal(trackCuts, '2.57', 'camera tracking also splits at the manual cut');
    const ledger = JSON.parse(await readFile(join(root, 'film/ledger.json'), 'utf8'));
    assert.deepEqual(ledger.shotMap.manualCuts, [2.57]);
    assert.match(ledger.shotMap.manualCutsEvidence, /帧差 56/);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('film shots drops a refuted cut only with evidence and only where one was detected (2026-12-14)', () => {
  assert.throws(() => parseManualCuts('8.87', undefined, '--not-cuts'), /--not-cuts-evidence/);
  assert.deepEqual(dropFalseCuts([4.4, 8.867, 12], []), { kept: [4.4, 8.867, 12], removed: [] });
  assert.deepEqual(dropFalseCuts([4.4, 8.867, 12], [8.87]), { kept: [4.4, 12], removed: [8.867] });
  assert.throws(() => dropFalseCuts([4.4, 12], [8.87]), /检测到 0 个切点/);
  assert.throws(() => dropFalseCuts([8.8, 8.9], [8.87]), /检测到 2 个切点/);
});

test('a close-up whose room cannot be measured passes only on the user\'s own words; a measured mismatch never does (2026-12-04)', async () => {
  const { dir, root } = await project();
  try {
    await filmStart(root, { title: 't', kind: 'A' });
    await mkdir(join(root, 'kf'), { recursive: true });
    await writeFile(join(root, 'kf/plate.png'), 'plate'); await writeFile(join(root, 'kf/close.png'), 'close');
    const { createHash } = await import('node:crypto');
    const sha = s => createHash('sha256').update(s).digest('hex');
    const ledgerFile = join(root, 'film/ledger.json');
    const setKf = async rows => {
      const l = JSON.parse(await readFile(ledgerFile, 'utf8'));
      l.keyframes = { R3: { decision: 'fail', base: 'kf/plate.png', rows, files: [{ file: 'kf/plate.png', sha256: sha('plate') }, { file: 'kf/close.png', sha256: sha('close') }] } };
      await writeFile(ledgerFile, JSON.stringify(l));
    };
    await assert.rejects(filmBgUserPass(root, { segment: 'R3', statement: '' }), /原话/);
    await setKf([{ name: 'kf/close.png', ok: false, problem: '背景偏移 9% 画宽' }]);
    await assert.rejects(filmBgUserPass(root, { segment: 'R3', statement: '我看图放行' }), /不能人工放行/);
    await setKf([{ name: 'kf/close.png', ok: false, unmeasured: true, problem: '背景配不上（特征点太少）' }]);
    assert.equal(keyframeGateFinding('R3', JSON.parse(await readFile(ledgerFile, 'utf8')).keyframes.R3).level, 'BLOCK');
    await writeFile(join(root, 'kf/close.png'), 'redrawn');
    await assert.rejects(filmBgUserPass(root, { segment: 'R3', statement: '我看图放行' }), /改过/);
    await writeFile(join(root, 'kf/close.png'), 'close');
    const ok = await filmBgUserPass(root, { segment: 'R3', statement: '保持近景，我看图放行' });
    assert.equal(ok.statement, '保持近景，我看图放行');
    const f = keyframeGateFinding('R3', JSON.parse(await readFile(ledgerFile, 'utf8')).keyframes.R3);
    assert.equal(f.level, 'WARN');
    assert.match(f.message, /保持近景，我看图放行/);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

/** Residue answers for exactly the media bound now, every shared pitfall seen. */
async function residueDone(root, key, mediaKey) {
  const file = join(root, 'film', 'ledger.json'); const l = JSON.parse(await readFile(file, 'utf8'));
  l.residue = { ...l.residue, [key]: { mediaKey, look: { images: 1, videos: [] }, pits: (await loadPitfalls()).map(p => p.id), answers: Object.fromEntries(Object.keys(RESIDUE_ITEMS).map(item => [item, { status: 'none', note: '看过，没有' }])) } };
  await writeFile(file, JSON.stringify(l));
}

/** Replication project with two shots (0–4, 4–12 s), K-1.0 registered, and node v-1 binding one video (colour 42 = original). */
async function swapProject(root, libtv, { color = 42, person = 'yes' } = {}) {
  const prompt = '固定机位，镜头全程不动。同一机位跳剪。4 秒硬切。';
  await filmStart(root, { title: 't', kind: 'A' });
  await mkdir(join(root, 'film', 'shots'), { recursive: true }); await mkdir(join(root, 'kf'), { recursive: true });
  await writeFile(join(root, 'film/shots/shot-map.json'), JSON.stringify({ start: 0, end: 12, cuts: [4], setups: 1, shots: [{ index: 1, start: 0, end: 4, setup: 1, camera: 'fixed' }, { index: 2, start: 4, end: 12, setup: 1, camera: 'fixed', cutFromPrevious: { sameSetup: true } }] }));
  const ledger = JSON.parse(await readFile(join(root, 'film/ledger.json'), 'utf8'));
  ledger.shotMap = { file: 'film/shots/shot-map.json', windows: { S1: { start: 0, end: 12 } } };
  await writeFile(join(root, 'film/ledger.json'), JSON.stringify(ledger));
  for (const n of ['K-1.0.png', 'K-5.5.png', 'K4.png']) await writeFile(join(root, 'kf', n), n);
  await filmAsset(root, { node: 'i-1', role: 'character', file: 'kf/K-1.0.png' });
  const rb = readback('v-1', { prompt });
  rb.data.params.videoList = [{ nodeId: 'v-9', label: '参考', url: 'https://x/ref.mp4', durationSec: 12 }];
  libtv.nodes.set('v-1', rb);
  libtv.videoColor = async () => { if (color === null) throw new Error('timeout'); return color; };
  await filmSwap(root, { person, statement: person === 'yes' ? '换脸' : '只换产品' });
  const codes = async () => (await filmShow(root, { segment: 'S1', node: 'v-1' }, libtv)).preflight.findings.filter(f => f.level === 'BLOCK' && !f.code.startsWith('residue_')).map(f => f.code);
  return { rb, codes };
}

test('糊脸原片和深度视频都放行，深度只提醒；读不出的视频不放行 (用户 2026-12-24，仅限复刻)', async () => {
  for (const person of ['yes', 'no']) {
    for (const [color, blocks, warned] of [[42, [], false], [null, ['bound_video_unmeasured', 'shot_image_missing'], false], [0, ['shot_image_missing'], true]]) {
      const { dir, root } = await project();
      try {
        const libtv = fakeLibtv();
        const { codes } = await swapProject(root, libtv, { color, person });
        assert.deepEqual(await codes(), blocks, `${person} ${color}`);
        const { preflight } = await filmShow(root, { segment: 'S1', node: 'v-1' }, libtv);
        assert.equal(preflight.findings.some(f => f.code === 'depth_route' && f.level === 'WARN'), warned);
      } finally { await rm(dir, { recursive: true, force: true }); }
    }
  }
});

test('分镜法单独走也放行，但每个镜头都要有图；绑原片时一段最多 3 个镜头 (用户 2026-12-24)', async () => {
  const { dir, root } = await project();
  try {
    const { rb, codes } = await swapProject(root, fakeLibtv());
    rb.data.params.videoList = [];
    assert.deepEqual(await codes(), ['shot_image_missing'], 'one storyboard picture, shot 2 still bare');
    rb.data.params.imageList.push({ nodeId: 'i-2', label: 'K5.5', url: 'https://x/2.png', width: 1536, height: 2048 });
    await filmAsset(root, { node: 'i-2', role: 'character', file: 'kf/K-5.5.png' });
    assert.deepEqual(await codes(), []);
  } finally { await rm(dir, { recursive: true, force: true }); }
  const shots = [0, 3, 6, 9].map((start, i) => ({ index: i + 1, start, end: start + 3 }));
  const count = (sourceBound, window, list = shots) => shotCountFindings({ sourceBound, shots: list, window }).map(f => f.code);
  assert.deepEqual(count(true, { start: 0, end: 12 }), ['segment_too_many_shots']);
  assert.deepEqual(count(true, { start: 0, end: 9 }), [], 'three shots are fine');
  assert.deepEqual(count(false, { start: 0, end: 12 }), [], 'depth and storyboard segments are not counted');
  assert.deepEqual(count(true, { start: 0, end: 4 }, [0, 1, 2, 3].map((start, i) => ({ index: i + 1, start, end: start + 1 }))), [], 'cannot be split into two parts of 4 s');
  assert.deepEqual(count(true, { start: 0, end: 12 }, [...shots.slice(0, 3), { index: 4, start: 9, end: 9.3 }]), [], 'a flash cut is not a shot');
});

test('只绑自己生成的片子（补段、改嘴型）只提醒不拦；原片切段不能登记成自己的片子', async () => {
  const { dir, root } = await project();
  try {
    const libtv = fakeLibtv();
    const { rb, codes } = await swapProject(root, libtv);
    await mkdir(join(root, 'film/outputs/S0'), { recursive: true });
    await writeFile(join(root, 'film/outputs/S0/a.mp4'), 'own'); await writeFile(join(root, 'src.mp4'), 'source');
    await assert.rejects(filmOwnClip(root, { node: 'v-9', file: 'src.mp4', note: '嘴型参考' }), /原片切段不能登记/);
    await filmOwnClip(root, { node: 'v-9', file: 'film/outputs/S0/a.mp4', note: 'S0 成片，嘴型参考' });
    rb.data.params.imageList.push({ nodeId: 'i-2', label: 'K5.5', url: 'https://x/2.png', width: 1536, height: 2048 });
    await filmAsset(root, { node: 'i-2', role: 'character', file: 'kf/K-5.5.png' });
    assert.deepEqual(await codes(), []);
    const show = await filmShow(root, { segment: 'S1', node: 'v-1' }, libtv);
    assert.ok(show.preflight.findings.some(f => f.code === 'source_only_own_clip'));
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('原片绑着就不要求逐镜配图；原片被拒后不绑原片的段每镜要图，跑号不算秒，跳过要写原因', async () => {
  const { dir, root } = await project();
  try {
    const { rb, codes } = await swapProject(root, fakeLibtv());
    assert.deepEqual(await codes(), [], 'original bound: one picture is enough');
    rb.data.params.videoList = [];
    const pictures = rb.data.params.imageList; rb.data.params.imageList = [];
    assert.ok((await codes()).includes('source_not_bound'), 'no source, no depth, no storyboard');
    rb.data.params.imageList = pictures;
    await assert.rejects(filmSourceRejected(root, { segment: 'S1', note: '' }), /--note/);
    await filmSourceRejected(root, { segment: 'S1', note: 'LibTV 上传原片：内容审核不通过' });
    assert.deepEqual(await codes(), ['shot_image_missing'], 'shot 2 has no picture');
    rb.data.params.imageList.push({ nodeId: 'i-2', label: 'K4', url: 'https://x/2.png', width: 1536, height: 2048 });
    await filmAsset(root, { node: 'i-2', role: 'character', file: 'kf/K4.png' });
    assert.ok((await codes()).includes('shot_image_missing'), 'K4 is the fourth picture, not second 4');
    await filmAsset(root, { node: 'i-2', role: 'character', file: 'kf/K4.png', t: 6 });
    assert.ok(!(await codes()).includes('shot_image_missing'));
    rb.data.params.imageList.pop();
    await assert.rejects(filmShotSkip(root, { shot: 2, note: '' }), /--note/);
    await assert.rejects(filmShotSkip(root, { shot: 9, note: '空镜，没有人也没有产品' }), /没有第 9 镜/);
    await filmShotSkip(root, { shot: 2, note: '空镜，没有人也没有产品' });
    assert.ok(!(await codes()).includes('shot_image_missing'));
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('film bindcheck applies the same two checks to a 小云雀 package of local files', async () => {
  const { dir, root } = await project();
  try {
    await swapProject(root, fakeLibtv());
    await writeFile(join(root, 'ref.mp4'), 'x');
    const src = { videoColor: async () => 42 };
    assert.deepEqual((await filmBindCheck(root, { segment: 'S1', images: ['kf/K-1.0.png'], videos: ['ref.mp4'] }, src)).findings.map(f => f.code), ['residue_missing']);
    await residueDone(root, 'S1', await filesMediaKey({ images: [join(root, 'kf/K-1.0.png')], videos: [join(root, 'ref.mp4')] }));
    assert.equal((await filmBindCheck(root, { segment: 'S1', images: ['kf/K-1.0.png'], videos: ['ref.mp4'] }, src)).pass, true);
    const none = await filmBindCheck(root, { segment: 'S1', images: ['kf/K-1.0.png'] }, src);
    assert.deepEqual([none.pass, none.findings.map(f => f.code)], [false, ['storyboard_route', 'shot_image_missing', 'residue_stale']]);
    const depth = await filmBindCheck(root, { segment: 'S1', images: ['kf/K-1.0.png'], videos: ['ref.mp4'] }, { videoColor: async () => 0 });
    assert.deepEqual(depth.findings.map(f => f.code), ['depth_route', 'shot_image_missing']);
    assert.equal((await filmBindCheck(root, { segment: 'S9', images: ['kf/K-1.0.png'] }, src)).findings[0].code, 'shot_window_missing');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('film fetch never records another canvas’s clip: the node task must be the ledger task (1211-9, 1212-3, 1214-10, 1215-1b)', async () => {
  const { dir, root } = await project();
  try {
    const libtv = fakeLibtv(); libtv.nodes.set('v-1', readback('v-1'));
    await filmStart(root, { title: 't', kind: 'B' });
    const shown = await filmShow(root, { segment: 'S1', node: 'v-1' }, libtv);
    await pass(root, 'S1');
    await filmApprove(root, { segment: 'S1', fingerprint: shown.fingerprint, statement: '同意' });
    const { taskId } = await filmSubmit(root, { segment: 'S1' }, libtv);
    const before = await readFile(join(root, 'film/ledger.json'), 'utf8');
    for (const other of [{ taskId: '9999', status: 2 }, null]) {
      libtv.nodes.get('v-1').data.taskInfo = other;
      await assert.rejects(filmFetch(root, { segment: 'S1' }, libtv), /不是同一个任务/);
    }
    assert.deepEqual(libtv.calls.download, []);
    assert.equal(await readFile(join(root, 'film/ledger.json'), 'utf8'), before, 'ledger untouched');
    libtv.nodes.get('v-1').data.taskInfo = { taskId, status: 2 };
    assert.equal((await filmFetch(root, { segment: 'S1' }, libtv)).outcome, 'done');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('an original story still stops a whole-film approval at a failed or rejected segment (batch-authorization 退回条件)', async () => {
  const { dir, root } = await project();
  try {
    const libtv = fakeLibtv();
    libtv.nodes.set('v-1', readback('v-1')); libtv.nodes.set('v-2', readback('v-2', { prompt: '第二段' }));
    await filmStart(root, { title: 't', kind: 'D' });
    await filmShow(root, { segment: 'S1', node: 'v-1' }, libtv); await filmShow(root, { segment: 'S2', node: 'v-2' }, libtv);
    await pass(root, 'S1'); await pass(root, 'S2');
    const { batch } = await filmStatus(root);
    await filmApprove(root, { segment: 'all', fingerprint: batch.fingerprint, statement: '整条都提交' });
    await filmSubmit(root, { segment: 'S1' }, libtv); await filmFetch(root, { segment: 'S1' }, libtv);
    await filmVerdict(root, { segment: 'S1', accepted: false, statement: '自查：店员换了人', selfCheck: true });
    const stopped = await filmSubmit(root, { segment: 'S2' }, libtv);
    assert.equal(stopped.submitted, false); assert.match(stopped.reason, /S1 不合格.*等用户决定/);
    assert.deepEqual(libtv.calls.run, ['v-1']);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('full autonomy is refused for B and D films; only simple replication may be handed over', async () => {
  for (const kind of ['B', 'D']) {
    const { dir, root } = await project();
    try {
      await filmStart(root, { title: 't', kind });
      await assert.rejects(filmAutopilot(root, { segments: 2, statement: '全权交给你' }), /不算简单复刻/);
    } finally { await rm(dir, { recursive: true, force: true }); }
  }
  const { dir, root } = await project();
  try {
    await filmStart(root, { title: 't', kind: 'C' });
    assert.equal((await filmAutopilot(root, { segments: 2, statement: '全权交给你' })).maxSubmissions, 4);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('an ordinary approval also refuses a take shorter than 10 s; a patch segment may be 4 s', async () => {
  const { dir, root } = await project();
  try {
    const libtv = fakeLibtv();
    const short = readback('v-1'); short.data.params.settings.duration = 6; libtv.nodes.set('v-1', short);
    const patch = readback('v-2', { prompt: '补段' }); patch.data.params.settings.duration = 4; libtv.nodes.set('v-2', patch);
    await filmStart(root, { title: 't', kind: 'B' });
    const s1 = await filmShow(root, { segment: 'S1', node: 'v-1' }, libtv); await pass(root, 'S1');
    await assert.rejects(filmApprove(root, { segment: 'S1', fingerprint: s1.fingerprint, statement: '可以' }), /不短于 10 秒/);
    const fix = await filmShow(root, { segment: 'S1fix', node: 'v-2' }, libtv); await pass(root, 'S1fix');
    assert.equal((await filmApprove(root, { segment: 'S1fix', fingerprint: fix.fingerprint, statement: '可以' })).scope, 'segment');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('小云雀 takes are recorded in the ledger and count against the autopilot cap', async () => {
  const { dir, root } = await project();
  try {
    await filmStart(root, { title: 't', kind: 'A', shotGate: false });
    await filmAutopilot(root, { segments: 1, extra: 0, statement: '简单复刻全权' });
    await assert.rejects(filmExternalSubmit(root, { tool: 'xyq', segment: 'S1', statement: ' ' }), /statement/);
    const first = await filmExternalSubmit(root, { tool: 'xyq', segment: 'S1', statement: '这段转小云雀，可以' });
    assert.equal(first.used, 1);
    await assert.rejects(filmExternalSubmit(root, { tool: 'xyq', segment: 'S1', statement: '再来一次' }), /额度用完/);
    assert.equal((await filmStatus(root)).autopilot.used, 1);
    const said = '参考素材上传失败，未提交生成：';
    await assert.rejects(filmExternalVoid(root, { segment: 'S1', cliOutput: '超时', ledgerCheck: '无新任务' }), /未提交生成/);
    await assert.rejects(filmExternalVoid(root, { segment: 'S1', cliOutput: said, submitRecord: '{"run_id":"skill_x"}', ledgerCheck: '无新任务' }), /任务号/);
    await assert.rejects(filmExternalVoid(root, { segment: 'S1', cliOutput: said, submitRecord: '{}', ledgerCheck: ' ' }), /流水/);
    assert.equal((await filmExternalVoid(root, { segment: 'S1', cliOutput: said, submitRecord: '{"status":"UNKNOWN"}', ledgerCheck: '无新任务' })).used, 0);
    assert.equal((await filmExternalSubmit(root, { tool: 'xyq', segment: 'S1', statement: '重提' })).used, 1);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('film depth-route keeps the user words that chose depth', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'film-depth-'));
  const root = join(dir, 'p');
  try {
    await filmStart(root, { title: 't', kind: 'A', shotGate: false, assetGate: false });
    await assert.rejects(filmDepthRoute(root, { segment: 'S1', statement: ' ' }), /原话/);
    assert.equal((await filmDepthRoute(root, { segment: 'S1', statement: '深度视频可以走本地' })).userRoute, '深度视频可以走本地');
    const { boundVideoFindings } = await import('../../src/domain/film-bind-gate.js');
    assert.equal(boundVideoFindings([], { userRoute: '走深度' })[0].code, 'depth_route_by_user');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('film extra-submit: a named user grant allows one more take per segment, no more', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'film-extra-'));
  const root = join(dir, 'p');
  try {
    await filmStart(root, { title: 't', kind: 'A', shotGate: false, assetGate: false });
    await filmAutopilot(root, { segments: 1, extra: 0, statement: '全权' });
    const go = segment => filmExternalSubmit(root, { tool: 'xyq', segment, statement: 'ok' });
    await assert.rejects(filmExtraSubmit(root, { segments: ['S1'], statement: '加一次' }), /还没用完/);
    await go('S1');
    await assert.rejects(go('S1'), /额度用完/);
    await filmExtraSubmit(root, { segments: ['S1'], statement: '加一次' });
    await assert.rejects(go('S2'), /额度用完/);
    await go('S1');
    await assert.rejects(go('S1'), /额度用完/);
    await assert.rejects(filmExtraSubmit(root, { segments: ['S1'], statement: '加一次' }), /已经用过/);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('复刻不许纯文字：B 类没绑原片、深度视频或分镜图就拦 (用户 2026-12-22)', async () => {
  const { dir, root } = await project();
  try {
    const libtv = fakeLibtv();
    const bare = readback('v-1'); bare.data.params.videoList = [];
    libtv.nodes.set('v-1', bare);
    await filmStart(root, { title: 't', kind: 'B' });
    const shown = await filmShow(root, { segment: 'S1', node: 'v-1' }, libtv);
    assert.equal(shown.preflight.pass, false);
    assert.match(JSON.stringify(shown.preflight.findings), /replication_method_missing/);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('a failed generation may use the one automatic redo; a second failure leaves the segment blank (用户 2026-12-22)', () => {
  const failed = { taskId: 't1', status: 'generation_failed' };
  const seg = history => ({ key: 'S1', status: 'shown', fingerprint: 'f', duration: 10, preflight: { pass: true }, review: { fingerprint: 'f', verdict: 'pass' }, history });
  const ledger = { order: [], segments: {}, autopilot: { maxSubmissions: 5 } };
  assert.equal(autopilotProblem(ledger, seg([failed]), '生成失败'), null);
  assert.match(autopilotProblem(ledger, seg([failed, { ...failed, taskId: 't2' }]), '又失败'), /先空着/);
});
