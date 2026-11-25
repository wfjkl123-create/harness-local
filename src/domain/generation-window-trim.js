// A generation window may overlap an earlier editorial segment. Preserve its
// locked in/out points when a caller requests the longer generation duration.
export function generationWindowTrim(segment, generationDuration, editorialDuration) {
  const coverage = segment?.generationCoverage;
  if (coverage?.mappingKind === 'full_window_retime') {
    throw new Error('full_window_retime requires a time mapping, never a trim');
  }
  if (!coverage) return { startSeconds: 0, endSeconds: editorialDuration,
    holdTailSeconds: Number((generationDuration - editorialDuration).toFixed(6)) };
  const { durationSec, editInSec, editOutSec } = coverage;
  const epsilon = 1e-6;
  if (![durationSec, editInSec, editOutSec].every(Number.isFinite)
    || Math.abs(durationSec - generationDuration) > epsilon
    || editInSec < 0 || editOutSec <= editInSec
    || editOutSec > generationDuration + epsilon
    || Math.abs(editOutSec - editInSec - editorialDuration) > epsilon) {
    throw new Error('locked generationCoverage must match generation duration and editorial trim duration');
  }
  return { startSeconds: editInSec, endSeconds: editOutSec, holdTailSeconds: 0 };
}

// This is a planned mapping, not proof that the generated actions match the
// source. Execution must wait for action-correspondence review of actual PTS.
export function fullWindowTimeMapping(segment, generationDuration, editorialDuration) {
  const coverage = segment?.generationCoverage;
  const close = (a, b) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) < 1e-8;
  const range = coverage?.sourceFrameRange;
  const sourceTimeRange = segment?.timeRange;
  if (coverage?.mappingKind !== 'full_window_retime'
    || !Number.isFinite(generationDuration) || generationDuration <= 0
    || !close(coverage.durationSec, generationDuration)
    || !Array.isArray(coverage.generatedWindowSec) || coverage.generatedWindowSec.length !== 2
    || !close(coverage.generatedWindowSec[0], 0) || !close(coverage.generatedWindowSec[1], generationDuration)
    || !Array.isArray(range) || range.length !== 2
    || !range.every(n => Number.isInteger(n) && n >= 0) || range[1] <= range[0]
    || !Number.isFinite(coverage.sourceFps) || coverage.sourceFps <= 0
    || !Number.isInteger(coverage.outputFrameCount) || coverage.outputFrameCount !== range[1] - range[0]
    || !close(coverage.outputFrameCount / coverage.sourceFps, editorialDuration)
    || !Array.isArray(sourceTimeRange) || sourceTimeRange.length !== 2
    || !close(sourceTimeRange[0], range[0] / coverage.sourceFps)
    || !close(sourceTimeRange[1], range[1] / coverage.sourceFps)
    || !close(segment.duration, editorialDuration)
    || segment.startState?.sourceStartFrame !== range[0]
    || segment.endState?.sourceEndFrameExclusive !== range[1]
    || !close(segment.startState?.sourceStartSec, sourceTimeRange[0])
    || !close(segment.endState?.sourceEndSec, sourceTimeRange[1])
    || coverage.samplingRule !== 'durationSec*i/outputFrameCount'
    || coverage.requiresActionCorrespondence !== true
    || ['sourceClockPreserved', 'editInSec', 'editOutSec', 'finalEditTrimLocalSec'].some(key => Object.hasOwn(coverage, key))) {
    throw new Error('invalid full_window_retime coverage or source-frame mapping');
  }
  return {
    mappingKind: 'full_window_retime', durationSec: generationDuration,
    generatedWindowSec: [0, generationDuration], sourceFrameRange: [...range],
    sourceTimeRange: [...sourceTimeRange], sourceFps: coverage.sourceFps,
    outputFrameCount: coverage.outputFrameCount, finalDurationSec: editorialDuration,
    samplingRule: coverage.samplingRule,
    ptsSelection: 'first_frame_at_or_after_target_time',
    requiresActionCorrespondence: true
  };
}

// Invert a zero-order-hold control without selecting the preceding pose at a
// fractional frame boundary. Actual model motion still needs separate review.
export function selectFullWindowPts(ptsSeconds, mapping) {
  assertPostprocessTimeMapping(mapping);
  if (!Array.isArray(ptsSeconds) || !ptsSeconds.length
    || ptsSeconds.some((t, i) => !Number.isFinite(t) || t < 0 || (i && t <= ptsSeconds[i - 1]))) {
    throw new Error('strictly increasing actual PTS are required');
  }
  return Array.from({ length: mapping.outputFrameCount }, (_, i) => {
    const target = mapping.durationSec * i / mapping.outputFrameCount;
    const index = ptsSeconds.findIndex(t => t + 1e-9 >= target);
    if (index < 0 || ptsSeconds[index] >= mapping.generatedWindowSec[1]) {
      throw new Error('generated output does not cover the complete mapped window');
    }
    return index;
  });
}

export function assertPostprocessTimeMapping(mapping) {
  if (!mapping || typeof mapping !== 'object') throw new Error('postprocessTimeMapping is required');
  const range = mapping.sourceTimeRange;
  const frames = mapping.sourceFrameRange;
  const expected = fullWindowTimeMapping({
    generationCoverage: mapping, duration: mapping.finalDurationSec, timeRange: range,
    startState: { sourceStartSec: range?.[0], sourceStartFrame: frames?.[0] },
    endState: { sourceEndSec: range?.[1], sourceEndFrameExclusive: frames?.[1] }
  }, mapping.durationSec, mapping.finalDurationSec);
  // Reject extra fields as well as inconsistent values: only this canonical
  // representation is allowed into the reviewed execution fingerprint.
  if (Object.keys(mapping).length !== Object.keys(expected).length
    || Object.entries(expected).some(([key, value]) => JSON.stringify(mapping[key]) !== JSON.stringify(value))) {
    throw new Error('postprocessTimeMapping must be the canonical full-window mapping');
  }
  return expected;
}
