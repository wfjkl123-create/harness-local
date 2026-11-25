import test from 'node:test';
import assert from 'node:assert/strict';
import { audioFindings, audioHints, listenSpans, listenMarkdown } from '../../src/domain/film-listen.js';

const line = (start, end, text, extra = {}) => ({ start, end, text, chars_per_sec: 5, pitch_range_semitones: 8, ...extra });

test('a line crossing a seam or ending right at a segment end is flagged as possibly cut off', () => {
  const lines = [line(0, 3, '一'), line(13, 15.9, '二'), line(16.5, 20, '三', { gap_to_next: 1 }), line(21, 29.9, '四')];
  const f = audioFindings({ lines, seamTimes: [16], duration: 30 });
  assert.deepEqual(f.cutoffs.map(c => c.text), ['二', '四']);
  const across = audioFindings({ lines: [line(14, 18, '跨')], seamTimes: [16], duration: 30 });
  assert.match(across.cutoffs[0].why, /跨过了 16s/);
});

test('flat or rushed delivery becomes a listening span; normal lines do not', () => {
  const lines = [line(0, 2, '平', { pitch_range_semitones: 2.1 }), line(3, 5, '快', { chars_per_sec: 8.2 }), line(6, 8, '好')];
  const f = audioFindings({ lines, seamTimes: [], duration: 10 });
  assert.deepEqual(f.monotone.map(x => x.text), ['平']);
  assert.deepEqual(f.fast.map(x => x.text), ['快']);
  assert.match(audioHints(f).emotion, /重点听/);
  const calm = audioFindings({ lines: [line(6, 8, '好')], seamTimes: [], duration: 10 });
  assert.match(audioHints(calm).emotion, /仍要听/);
});

test('voice samples take the first line of every segment; lip times cover speech and pauses', () => {
  const lines = [line(0, 2, 'a', { gap_to_next: 1 }), line(3, 5, 'b'), line(16, 18, 'c', { gap_to_next: 0.2 }), line(18.2, 20, 'd')];
  const f = audioFindings({ lines, seamTimes: [15], duration: 25 });
  assert.deepEqual(f.voiceSamples.map(v => v.text), ['a', 'c']);
  assert.ok(f.lipTimes.speaking.includes(1));
  assert.deepEqual(f.lipTimes.silent, [2.5]);
});

test('character diffs are reported and spans are merged in time order', () => {
  const lines = [line(0, 2, 'a', { pitch_range_semitones: 1 }), line(1.9, 4, 'b', { chars_per_sec: 9 })];
  const f = audioFindings({ lines, comparison: { char_diff: { 多: 1, 少: 0, 改: 2 } }, seamTimes: [], duration: 10 });
  assert.equal(f.wordsChanged, 3);
  assert.match(audioHints(f).lines, /多 1 字、少 0 字、改 2 字/);
  const spans = listenSpans(f);
  assert.equal(spans[0].start, 0);
  assert.equal(spans[0].end, 4, 'overlapping spans merge into one');
  assert.match(listenMarkdown({ lines, findings: f, spans, lipStrip: null }), /要发给用户听的片段/);
});
