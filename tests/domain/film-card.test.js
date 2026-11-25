import test from 'node:test';
import assert from 'node:assert/strict';
import { CARD_ROWS, cardTemplate, validateCard, decideCard, cardMarkdown } from '../../src/domain/film-card.js';

const images = new Set(['frames/t000.png', 'frames/t005.png', 'seams.png', 'motion/lips.png']);
const imageExists = p => images.has(p);

function filled(change = () => {}) {
  const card = cardTemplate({ check: 'c', duration: 12 });
  card.reviewer = '零上下文审查 agent';
  for (const row of card.rows) {
    Object.assign(row, { verdict: 'pass', note: '看过', evidence: [{ time: 0, image: 'frames/t000.png' }] });
    if (row.kind === 'audio') Object.assign(row, { by: 'audio_model', evidence: [] });
  }
  change(card);
  return card;
}
const row = (card, id) => card.rows.find(r => r.id === id);
const problems = card => validateCard(card, { duration: 12, imageExists }).problems;

test('the card covers what the user looks at first and the audio the assistant cannot hear', () => {
  const ids = CARD_ROWS.map(r => r.id);
  for (const id of ['seam', 'stutter', 'goof', 'product', 'ai_look', 'blocking', 'emotion', 'lipsync', 'voice', 'lines']) assert.ok(ids.includes(id), id);
  assert.equal(new Set(ids).size, ids.length, 'row ids are unique');
  assert.deepEqual(CARD_ROWS.filter(r => r.kind === 'audio').map(r => r.id), ['lines', 'emotion', 'lipsync', 'voice']);
});

test('the empty template is not a review', () => {
  const p = problems(cardTemplate({ check: 'c', duration: 12 }));
  assert.ok(p.some(x => /reviewer/.test(x)));
  assert.ok(p.some(x => /verdict/.test(x)));
});

test('a fully answered card with evidence is valid and ready', () => {
  const card = filled();
  assert.deepEqual(problems(card), []);
  assert.equal(decideCard(card).decision, 'ready');
});

test('every row must be answered once', () => {
  assert.ok(problems(filled(c => { c.rows = c.rows.filter(r => r.id !== 'product'); })).some(x => /产品：没有填/.test(x)));
  assert.ok(problems(filled(c => { c.rows.push({ ...row(c, 'goof') }); })).some(x => /重复/.test(x)));
});

test('pass needs a looked-at image; fail and unsure need a note and a time; na needs a reason', () => {
  assert.ok(problems(filled(c => { row(c, 'goof').evidence = []; })).some(x => /pass 也要附/.test(x)));
  assert.ok(problems(filled(c => { Object.assign(row(c, 'goof'), { verdict: 'fail', note: '', evidence: [] }); })).some(x => /要写清问题/.test(x)));
  assert.ok(problems(filled(c => { Object.assign(row(c, 'goof'), { verdict: 'unsure', note: '手像六指', evidence: [] }); })).some(x => /时间点/.test(x)));
  assert.ok(problems(filled(c => { Object.assign(row(c, 'coverage'), { verdict: 'na', note: '', evidence: [] }); })).some(x => /不适用/.test(x)));
  assert.deepEqual(problems(filled(c => { Object.assign(row(c, 'coverage'), { verdict: 'na', note: '单人口播，没有对话', evidence: [] }); })), []);
});

test('evidence must be inside the film and inside the check folder', () => {
  assert.ok(problems(filled(c => { row(c, 'seam').evidence = [{ time: 30, image: 'seams.png' }]; })).some(x => /不在成片/.test(x)));
  assert.ok(problems(filled(c => { row(c, 'seam').evidence = [{ time: 3, image: 'frames/t099.png' }]; })).some(x => /不在本检查目录/.test(x)));
});

test('audio can only be passed by someone who listened', () => {
  assert.ok(problems(filled(c => { row(c, 'emotion').by = 'vision'; })).some(x => /听不到声音/.test(x)));
  assert.ok(problems(filled(c => { Object.assign(row(c, 'emotion'), { by: 'user', note: '' }); })).some(x => /用户原话/.test(x)));
  assert.deepEqual(problems(filled(c => { Object.assign(row(c, 'emotion'), { by: 'user', note: '用户：情绪到位' }); })), []);
});

test('decision order: any fail → rework; visual unsure → ask; only audio unsure → listen', () => {
  const fail = filled(c => { Object.assign(row(c, 'product'), { verdict: 'fail', note: '扣画错', evidence: [{ time: 5, image: 'frames/t005.png' }] }); Object.assign(row(c, 'lines'), { verdict: 'unsure', by: '', note: '要听', evidence: [{ time: 1, until: 4 }] }); });
  assert.equal(decideCard(fail).decision, 'rework');
  const ask = filled(c => { Object.assign(row(c, 'ai_look'), { verdict: 'unsure', note: '手指可能多一根', evidence: [{ time: 5, image: 'frames/t005.png' }] }); });
  assert.equal(decideCard(ask).decision, 'ask');
  const listen = filled(c => { Object.assign(row(c, 'lines'), { verdict: 'unsure', by: '', note: '要听', evidence: [{ time: 1, until: 4 }] }); });
  const r = decideCard(listen);
  assert.equal(r.decision, 'listen');
  assert.deepEqual(r.listen.map(x => x.id), ['lines']);
  const md = cardMarkdown(listen, r);
  assert.match(md, /要听的声音/);
  assert.match(md, /1–4s/);
});

test('local transcription may pass the lines row and a lip strip the lipsync row; emotion and voice still need a listener', () => {
  assert.deepEqual(problems(filled(c => { Object.assign(row(c, 'lines'), { by: 'local_asr', note: '逐字比对多 0 少 0 改 0' }); })), []);
  assert.ok(problems(filled(c => { Object.assign(row(c, 'lines'), { by: 'local_asr', note: '' }); })).some(x => /逐字比对/.test(x)));
  assert.deepEqual(problems(filled(c => { Object.assign(row(c, 'lipsync'), { by: 'vision', evidence: [{ time: 1, image: 'motion/lips.png' }] }); })), []);
  assert.ok(problems(filled(c => { Object.assign(row(c, 'lipsync'), { by: 'vision', evidence: [{ time: 1, image: 'frames/t000.png' }] }); })).some(x => /口型连拍/.test(x)));
  assert.ok(problems(filled(c => { row(c, 'emotion').by = 'local_asr'; })).some(x => /听不到声音/.test(x)));
  assert.ok(problems(filled(c => { row(c, 'voice').by = 'vision'; })).some(x => /听不到声音/.test(x)));
});
