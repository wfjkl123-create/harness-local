import test from 'node:test';
import assert from 'node:assert/strict';
import { fullWindowTimeMapping, selectFullWindowPts } from '../../src/domain/generation-window-trim.js';

function mapping(start, count) {
  return fullWindowTimeMapping({ duration: count / 30, timeRange: [start / 30, (start + count) / 30],
    startState: { sourceStartFrame: start, sourceStartSec: start / 30 },
    endState: { sourceEndFrameExclusive: start + count, sourceEndSec: (start + count) / 30 },
    generationCoverage: { mappingKind: 'full_window_retime', durationSec: 4, generatedWindowSec: [0, 4],
      sourceFrameRange: [start, start + count], sourceFps: 30, outputFrameCount: count,
      samplingRule: 'durationSec*i/outputFrameCount', requiresActionCorrespondence: true }
  }, 4, count / 30);
}
test('fractional target PTS recover every ZOH source pose for all three shots', () => {
  for (const [start, count] of [[0, 20], [20, 19], [39, 21]]) {
    const picked = selectFullWindowPts(Array.from({ length: 120 }, (_, k) => k / 30), mapping(start, count));
    assert.deepEqual(picked.map(k => start + Math.floor(k * count / 120)),
      Array.from({ length: count }, (_, i) => start + i));
  }
});
test('actual PTS require full coverage and strict monotonicity', () => {
  assert.throws(() => selectFullWindowPts([0, 0.1], mapping(20, 19)), /complete mapped window/);
  assert.throws(() => selectFullWindowPts([0, 0], mapping(20, 19)), /increasing/);
});
