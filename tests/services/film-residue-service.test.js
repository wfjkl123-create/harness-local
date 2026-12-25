import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { addPitfall, alteredShare, parsePitfalls, parseResidueAnswer, residueFindings, shotAnswerProblems } from '../../src/domain/replication-residue.js';
import { filmBindCheck, filmShow, filmStart, filmSwap } from '../../src/services/film-service.js';
import { filmResidue } from '../../src/services/film-residue-service.js';
import { loadPitfalls, PITFALL_FILE, recordPitfall } from '../../src/services/replication-pitfall-service.js';

const PITS = [{ id: 'P01', when: '换人没糊脸', wrong: '脸长回去', act: '先糊脸', from: 'x' }];
const FULL = { face: '处理了：额头眉眼鼻子已糊，嘴留清楚', hair: '没有：原博主也是长直发，和模特一致', room: '处理了：绑了新房间图', pattern: '处理了：旧花纹已抹掉，绑了产品卡', voice: '保留：台词不改，用原声', outfit: '处理了：0–6 黑吊带 → 白波点', angle: '处理了：镜头1 对得上 K-1.0', back: '没有：全程正面，手里没拿东西' };

/** One frame of w×h rgb; the first `changed` share of pixels is white, the rest a mid colour. */
const frame = (changed = 0, base = [120, 90, 60]) => { const n = 36 * 64; const f = new Uint8Array(n * 3); for (let i = 0; i < n; i += 1) f.set(i < n * changed ? [255, 255, 255] : base, i * 3); return f; };
const fakeMedia = ({ altered = 0.05, hasAudio = true, gray = false } = {}) => ({
  sheets: [],
  probeVideo: async () => ({ duration: 6, hasAudio }),
  decodeFrames: async path => ({ frames: gray ? [frame(0, [90, 90, 90])] : [String(path).includes('src') ? frame(0) : frame(altered)] }),
  async renderContactSheet(path, out) { this.sheets.push(out); await writeFile(out, 'png'); }
});

async function film(run) {
  const dir = await mkdtemp(join(tmpdir(), 'residue-')); const root = join(dir, 'p');
  try {
    await filmStart(root, { title: 't', kind: 'A' });
    await filmSwap(root, { person: 'yes', statement: '换脸' });
    await mkdir(join(root, 'film', 'shots'), { recursive: true });
    await writeFile(join(root, 'film', 'shots', 'shot-map.json'), JSON.stringify({ cuts: [], setups: 1, shots: [{ index: 1, start: 0, end: 6, setup: 1, camera: 'fixed' }] }));
    for (const f of ['src.mp4', 'ref.mp4', 'K-1.0.png', 'voice.mp3']) await writeFile(join(root, f), f);
    const file = join(root, 'film', 'ledger.json'); const ledger = JSON.parse(await readFile(file, 'utf8'));
    ledger.shotMap = { file: 'film/shots/shot-map.json', source: join(root, 'src.mp4'), windows: { S1: { start: 0, end: 6 } } };
    await writeFile(file, JSON.stringify(ledger));
    await run(root);
  } finally { await rm(dir, { recursive: true, force: true }); }
}
const BOUND = { segment: 'S1', videos: ['ref.mp4'], images: ['K-1.0.png'], audios: ['voice.mp3'] };
const colour = { videoColor: async () => 42 };

test('没查残留、没写全、素材换了、坑表有新条目都不放行；补看新条目时原结论保留', () => film(async root => {
  const codes = async (pits = PITS, bound = BOUND) => (await filmBindCheck(root, bound, { ...colour, pits })).findings.map(f => f.code);
  assert.deepEqual(await codes(), ['residue_missing']);
  await assert.rejects(filmResidue(root, { ...BOUND, answers: FULL }, { media: fakeMedia(), pits: PITS }), /还没看过/, 'no answers before looking');
  const media = fakeMedia();
  const look = await filmResidue(root, BOUND, { media, pits: PITS });
  assert.equal(look.pass, false);
  assert.equal(media.sheets.length, 1);
  assert.deepEqual([Object.keys(look.ask).length, look.pitfalls.length, look.videos[0].kind], [8, 1, 'source']);
  assert.deepEqual([look.shots, look.images], [['镜头1 原片 0–6 秒'], ['K-1.0.png']]);
  assert.deepEqual(await codes(), ['residue_unanswered']);
  await assert.rejects(filmResidue(root, { ...BOUND, answers: { ...FULL, room: undefined } }, { media, pits: PITS }), /旧房间/, 'every item is required');
  assert.equal((await filmResidue(root, { ...BOUND, answers: FULL }, { media, pits: PITS })).pass, true);
  assert.deepEqual(await codes(), []);
  const more = [...PITS, { id: 'P02', when: '新坑', wrong: 'x', act: '先看这条', from: 'y' }];
  assert.deepEqual(await codes(more), ['pitfalls_new']);
  assert.equal((await filmResidue(root, BOUND, { media, pits: more })).pass, true, 'same media: the answers stay');
  assert.deepEqual(await codes(more), []);
  assert.deepEqual(await codes(more, { ...BOUND, audios: [] }), ['residue_stale'], 'a different set of files needs a new look');
}));

test('抠图换背景的视频被认出来，糊脸的不受影响；用户点头才放行', () => film(async root => {
  await assert.rejects(filmResidue(root, BOUND, { media: fakeMedia({ altered: 0.4 }), pits: PITS }), /40% 的画面被改过.*不许抠图换背景/s);
  assert.equal((await filmResidue(root, BOUND, { media: fakeMedia({ altered: 0.2 }), pits: PITS })).videos[0].altered, 0.2);
  assert.equal((await filmResidue(root, { ...BOUND, images: [], alteredOk: '用户：这条就这样' }, { media: fakeMedia({ altered: 0.4 }), pits: PITS })).videos[0].altered, 0.4);
  const depth = await filmResidue(root, { ...BOUND, audios: [] }, { media: fakeMedia({ gray: true }), pits: PITS });
  assert.deepEqual([depth.videos[0].kind, depth.videos[0].altered], ['depth', null], 'depth video is not compared with the source');
}));

test('结论和素材对不上就不收：换人不能保留脸和头发，不用原声时参考视频不能带声音，说处理了却没绑图', () => film(async root => {
  const go = async (answers, bound = BOUND, opts) => { const deps = { media: fakeMedia(opts), pits: PITS }; await filmResidue(root, bound, deps); return filmResidue(root, { ...bound, answers }, deps); };
  await assert.rejects(go({ ...FULL, hair: '保留：发型不用换' }), /旧发型.*不能保留/);
  await assert.rejects(go({ ...FULL, voice: '处理了：改了三个词，绑的是音色' }), /还带声音/);
  await assert.rejects(go(FULL, { ...BOUND, images: [] }), /一张图都没绑/);
  assert.equal((await go({ ...FULL, voice: '处理了：改了三个词，绑的是音色' }, { ...BOUND, audios: [] }, { hasAudio: false })).pass, true);
}));

test('LibTV 节点也能查：结论绑在节点当前的素材上，换了素材 film show 就拦', () => film(async root => {
  const params = { prompt: '固定机位', model: 'Wan 3.0 Prime', imageList: [{ nodeId: 'i-1', url: 'https://x/1.png' }], videoList: [{ nodeId: 'v-src', label: '原片', url: 'https://x/ref.mp4' }], audioList: [], settings: { duration: 6 } };
  const libtv = { readNode: async () => structuredClone({ nodeKey: 'v-1', data: { type: 'video', name: 'v-1', params } }), videoColor: async () => 42 };
  const blocked = async () => (await filmShow(root, { segment: 'S1', node: 'v-1' }, libtv)).preflight.findings.map(f => f.code).filter(c => /^residue_|^pitfalls_/.test(c));
  assert.deepEqual(await blocked(), ['residue_missing']);
  const deps = { media: fakeMedia(), libtv };
  assert.equal((await filmResidue(root, { segment: 'S1' }, deps)).videos[0].label, 'v-src 原片', 'the shown node is used when none is named');
  await filmResidue(root, { segment: 'S1', node: 'v-1', answers: FULL }, deps);
  assert.deepEqual(await blocked(), []);
  params.videoList[0].url = 'https://x/other.mp4';
  assert.deepEqual(await blocked(), ['residue_stale']);
}));

test('换装对应、机位角度、背面里子没填就拦；老记录只补缺的三项，写过的五项保留', () => film(async root => {
  const deps = { media: fakeMedia(), pits: PITS };
  const codes = async () => (await filmBindCheck(root, BOUND, { ...colour, pits: PITS })).findings;
  await filmResidue(root, BOUND, deps);
  for (const item of ['outfit', 'angle', 'back']) await assert.rejects(filmResidue(root, { ...BOUND, answers: { ...FULL, [item]: undefined } }, deps), /写成“没有/, item);
  // A record written before the three items existed.
  const file = join(root, 'film', 'ledger.json'); const ledger = JSON.parse(await readFile(file, 'utf8'));
  ledger.residue.S1.answers = Object.fromEntries(['face', 'hair', 'room', 'pattern', 'voice'].map(k => [k, parseResidueAnswer(k, FULL[k])]));
  await writeFile(file, JSON.stringify(ledger));
  const [found] = await codes();
  assert.deepEqual([found.level, found.code], ['BLOCK', 'residue_unanswered']);
  assert.match(found.message, /换装对应、机位角度、背面里子/);
  const again = await filmResidue(root, BOUND, deps);
  assert.deepEqual([again.pass, Object.keys(again.ask)], [false, ['outfit', 'angle', 'back']]);
  const done = await filmResidue(root, { ...BOUND, answers: { outfit: FULL.outfit, angle: FULL.angle, back: FULL.back } }, deps);
  assert.deepEqual([done.pass, done.answers.face.note], [true, '额头眉眼鼻子已糊，嘴留清楚']);
  assert.deepEqual(await codes(), []);
}));

test('三项说“处理了”就要写到每个镜头、每张图；对不上角度的镜头不能绑原片', () => {
  const ctx = { shots: [{ index: 3, start: 11, end: 13.2 }, { index: 4, start: 13.2, end: 16 }], window: { start: 11.1, end: 16 }, images: [['产品卡-背面.png', '产品卡-背面'], ['i-7']], videos: [{ kind: 'source' }] };
  const problems = (change = {}, more = {}) => shotAnswerProblems(Object.fromEntries(Object.entries({
    room: '处理了：绑了新房间图', outfit: '处理了：11.1–13.2 黑吊带 → 白波点；13.2–16 又穿回白内衣 → 不换', angle: '处理了：镜头3 对得上 K-11.5；镜头4 对得上 K-14', back: '处理了：13.2–16 秒露后背，绑产品卡-背面，写了黑色细肩带、黑背扣', ...change
  }).map(([k, v]) => [k, parseResidueAnswer(k, v)])), { ...ctx, ...more }).join('；');
  assert.equal(problems(), '');
  assert.equal(problems({ outfit: '没有：这条片不换产品', back: '没有：全程正面' }), '');
  assert.match(problems({ outfit: '处理了：11.1–13.2 黑吊带 → 白波点' }), /换装对应：镜头 4 没写全/);
  assert.match(problems({ outfit: '处理了：前半段甲款，后半段乙款' }), /换装对应：.*没写成/);
  assert.match(problems({ angle: '处理了：镜头3 对得上 K-11.5' }), /机位角度：镜头 4 没写/);
  assert.equal(problems({ angle: '处理了：镜头3–4 对得上 K-11.5' }), '');
  assert.match(problems({ angle: '处理了：镜头3 看过了；镜头4 对得上 K-14' }), /没写对得上还是对不上/);
  assert.match(problems({ angle: '处理了：镜头3 侧面，对不上；镜头4 对得上 K-14' }), /镜头 3 对不上还绑着原片/);
  assert.equal(problems({ angle: '处理了：镜头3 对不上，另画了一张侧面图；镜头4 对得上 K-14' }, { videos: [{ kind: 'depth' }] }), '');
  assert.match(problems({ angle: '没有：看过了没问题' }), /换了房间，要逐个镜头写/);
  assert.equal(problems({ angle: '没有：不换房间', room: '保留：需求写明房间不换' }), '');
  assert.match(problems({ back: '处理了：露后背那段写了黑色细肩带' }), /没写绑的是哪张产品图.*产品卡-背面\.png、i-7/);
  assert.match(problems({ back: '处理了：露后背那段绑了 i-7' }), /没写肩带、背扣或里子/);
});

test('写法太含糊的结论不收；读不到原片只提醒', () => {
  for (const text of ['', '没问题', '处理了', '处理了：ok']) assert.throws(() => parseResidueAnswer('face', text), /旧脸/);
  assert.deepEqual(parseResidueAnswer('face', '没有：背身，全程看不到脸'), { status: 'none', note: '背身，全程看不到脸' });
  const answers = Object.fromEntries(Object.keys(FULL).map(k => [k, parseResidueAnswer(k, FULL[k])]));
  const record = { mediaKey: 'k', answers, pits: ['P01'], look: { videos: [{ label: 'a', kind: 'source', altered: null }] } };
  assert.deepEqual(residueFindings(record, 'k', PITS).map(f => [f.level, f.code]), [['WARN', 'altered_unmeasured']]);
});

test('改动面积按最像的原片帧算：停帧、错位不会误判', () => {
  const [a, b] = [frame(0), frame(0, [20, 200, 90])];
  assert.equal(alteredShare([b, b, b], [a, b]), 0, 'a frozen frame still finds its source frame');
  assert.equal(alteredShare([frame(0.5)], [a, b]), 0.5);
  assert.equal(alteredShare([], [a]), null);
});

test('共用坑表读得出、编号不重复，pit-add 只追加一行，两个对话同时写不丢', async () => {
  const rows = await loadPitfalls();
  assert.ok(rows.length >= 16);
  assert.equal(new Set(rows.map(r => r.id)).size, rows.length);
  const before = await readFile(PITFALL_FILE, 'utf8');
  assert.equal((before.match(/^\| P\d+ /gm) ?? []).length, rows.length, 'every row has five cells');
  assert.throws(() => addPitfall(before, { when: rows[0].when, wrong: 'xx', act: rows[0].act, from: 'yy' }), /已经在表里/);
  const dir = await mkdtemp(join(tmpdir(), 'pits-')); const copy = join(dir, 'p.md');
  try {
    await writeFile(copy, before);
    await Promise.all(['甲', '乙', '丙'].map(x => recordPitfall({ when: `情况${x}`, wrong: '会|错', act: `做法${x}`, from: '某片 10' }, copy)));
    const after = parsePitfalls(await readFile(copy, 'utf8'));
    assert.deepEqual(after.slice(0, rows.length), rows);
    assert.equal(after.length, rows.length + 3);
    assert.equal(new Set(after.map(r => r.id)).size, after.length);
    assert.equal(after.at(-1).wrong, '会／错');
  } finally { await rm(dir, { recursive: true, force: true }); }
});
