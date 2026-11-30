import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { compareWords, transcriptWords, alignWords } from '../../src/domain/film-words.js';

// Real local transcripts (tools/asr-whisper, small model) of 2026-11-27 takes:
// a-* = ① 粉红换红唇 S1 (source 0–12.77 s), b-* = ② 浴室换装 S1 (source 0–12.8 s),
// e-* = 黑蕾丝圣诞树 (source whole 25.5 s, S1 0–11.533, S2 from 11.533).
const fixture = name => JSON.parse(readFileSync(join('tests', 'fixtures', 'film-words', `${name}.json`), 'utf8'));
const within = (t, from, to) => ({ segments: t.segments.map(s => ({ ...s, words: (s.words ?? []).filter(w => w.start >= from - 0.05 && w.start < to) })).filter(s => s.words.length) });

test('re-voiced takes fail: ① S1 v1 (words garbled) and ② S1 v3 (words changed, talks 1.55 s early)', () => {
  const v1 = compareWords(fixture('a-s1src'), fixture('a-s1v1'));
  assert.equal(v1.decision, 'fail');
  assert.ok(v1.wer > 0.35);
  assert.ok(v1.spans.some(s => s.changed >= 10), 'a long run of changed words is reported');
  const v3 = compareWords(fixture('b-s1'), fixture('b-s1v3'));
  assert.equal(v3.decision, 'fail');
  assert.ok(Math.abs(v3.onsetShift + 1.55) < 0.05, `onset shift ${v3.onsetShift}`);
});

test('good takes pass despite one-word mishearings (jelly bras/balls, curvy/curly)', () => {
  const v2 = compareWords(fixture('a-s1src'), fixture('a-s1v2'));
  assert.equal(v2.decision, 'pass');
  assert.ok(v2.errors > 0 && v2.errors <= 4, 'scattered mishearings are counted but tolerated');
  const e1 = compareWords(within(fixture('e-src'), 0, 11.533), fixture('e-s1'));
  assert.equal(e1.decision, 'pass');
});

test('a stretch the transcriber hears differently goes to the user, not to a reject (黑蕾丝 S2 “v-neck tops”)', () => {
  const e2 = compareWords(within(fixture('e-src'), 11.533, 26), fixture('e-s2'), { sourceOffset: 11.533 });
  assert.equal(e2.decision, 'listen');
  assert.ok(Math.abs(e2.onsetShift) < 0.2, 'times are compared on the segment clock');
});

test('silence on both sides passes; words where the source is silent fail', () => {
  assert.equal(compareWords({ segments: [] }, { segments: [] }).decision, 'pass');
  const talked = compareWords({ segments: [] }, { segments: [{ start: 0, end: 1, text: 'hello there', words: [{ start: 0, end: 0.5, word: ' hello' }, { start: 0.5, end: 1, word: ' there' }] }] });
  assert.equal(talked.decision, 'fail');
});

test('tokens ignore case and punctuation; alignment marks substitutions, drops and additions', () => {
  const t = transcriptWords({ segments: [{ words: [{ start: 0, end: 1, word: " That's" }, { start: 1, end: 2, word: ' WHY,' }] }] });
  assert.deepEqual(t.map(w => w.token), ["that's", 'why']);
  const w = s => s.split(' ').map((token, i) => ({ token, start: i, end: i + 0.5 }));
  const ops = alignWords(w('you need this bra'), w('you need that bra now')).map(o => o.op);
  assert.deepEqual(ops, ['same', 'same', 'sub', 'same', 'ins']);
});
