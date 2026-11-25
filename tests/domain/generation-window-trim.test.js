import test from 'node:test';
import assert from 'node:assert/strict';
import { generationWindowTrim, fullWindowTimeMapping, assertPostprocessTimeMapping } from '../../src/domain/generation-window-trim.js';

test('overlapping 15-second generation keeps only its locked tail', () => {
  const coverage = { durationSec: 15, editInSec: 313 / 30, editOutSec: 15 };
  assert.deepEqual(generationWindowTrim({ generationCoverage: coverage }, 15, 137 / 30),
    { startSeconds: 313 / 30, endSeconds: 15, holdTailSeconds: 0 });
});

const retimeSegment = (start, end) => ({ duration: (end - start) / 30, timeRange: [start / 30, end / 30],
  startState: { sourceStartFrame: start, sourceStartSec: start / 30 },
  endState: { sourceEndFrameExclusive: end, sourceEndSec: end / 30 },
  generationCoverage: { mappingKind: 'full_window_retime', durationSec: 4, generatedWindowSec: [0, 4],
    sourceFrameRange: [start, end], sourceFps: 30, outputFrameCount: end - start,
    samplingRule: 'durationSec*i/outputFrameCount', requiresActionCorrespondence: true } });

test('all three short source shots map their complete four-second output without prefix trim', () => {
  for (const [start, end] of [[0, 20], [20, 39], [39, 60]]) {
    const segment = retimeSegment(start, end);
    const mapping = fullWindowTimeMapping(segment, 4, segment.duration);
    assert.equal(mapping.outputFrameCount, end - start);
    assert.deepEqual(mapping.generatedWindowSec, [0, 4]);
    assert.deepEqual(mapping.sourceTimeRange, [start / 30, end / 30]);
    assert.deepEqual(assertPostprocessTimeMapping(mapping), mapping);
    assert.throws(() => generationWindowTrim(segment, 4, segment.duration), /never a trim/);
  }
});

test('full-window mappings reject fake source clocks, prefixes, frame drift and missing action review', () => {
  for (const patch of [
    { sourceClockPreserved: true }, { editInSec: 0 }, { finalEditTrimLocalSec: [0, 2 / 3] },
    { generatedWindowSec: [0, 2 / 3] }, { outputFrameCount: 19 }, { sourceFrameRange: [1, 21] },
    { sourceFps: 25 }, { requiresActionCorrespondence: false }, { durationSec: 3 },
    { samplingRule: 'prefix' }
  ]) {
    const segment = retimeSegment(0, 20);
    Object.assign(segment.generationCoverage, patch);
    assert.throws(() => fullWindowTimeMapping(segment, 4, segment.duration), /invalid full_window/);
  }
  const segment = retimeSegment(0, 20);
  segment.startState.sourceStartFrame = 1;
  assert.throws(() => fullWindowTimeMapping(segment, 4, segment.duration), /invalid full_window/);
});
test('legacy duration padding remains unchanged without coverage', () => {
  assert.deepEqual(generationWindowTrim({}, 15, 14),
    { startSeconds: 0, endSeconds: 14, holdTailSeconds: 1 });
});
test('stale coverage and out-of-bounds trims fail rather than discard the wrong frames', () => {
  for (const coverage of [
    { durationSec: 14, editInSec: 10, editOutSec: 15 },
    { durationSec: 15, editInSec: -1, editOutSec: 4 },
    { durationSec: 15, editInSec: 11, editOutSec: 16 },
    { durationSec: 15, editInSec: 0, editOutSec: 15 },
  ]) assert.throws(() => generationWindowTrim({ generationCoverage: coverage }, 15, 5));
});
