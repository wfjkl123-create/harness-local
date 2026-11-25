// Source PCM timing references have their own clock; never reuse this mapping for video.
export function assertTimingAudioMappings(contract, segments = null) {
  const mappings = contract?.timingAudioMappings;
  if (mappings === undefined) return [];
  if (!Array.isArray(mappings) || !mappings.length) throw new Error('timingAudioMappings must be non-empty');
  const ids = new Set();
  for (const m of mappings) {
    if (!m || typeof m.segmentId !== 'string' || !m.segmentId || ids.has(m.segmentId)
      || !contract.sourceVideoIds?.includes(m.sourceVideoId) || m.sampleRate !== 44100) throw new Error('invalid timing audio mapping identity/sample rate');
    ids.add(m.segmentId);
    for (const range of [m.sourceRange, m.targetRange]) {
      if (!range || !Number.isFinite(range.startSec) || !Number.isFinite(range.endSec)
        || range.startSec < 0 || range.endSec <= range.startSec) throw new Error('invalid timing audio mapping range');
    }
    if (m.sourceRange.startSec < contract.sourceRange.startSec || m.sourceRange.endSec > contract.sourceRange.endSec + 1e-7)
      throw new Error('timing audio mapping exceeds approved source range');
    if ([m.sourceRange.startSec, m.sourceRange.endSec].some(t => Math.abs(t*44100-Math.round(t*44100)) > 1e-6))
      throw new Error('timing audio mapping requires exact PCM sample boundaries');
    if (segments) {
      const segment = segments.find(s => s.segmentId === m.segmentId);
      if (!segment || segment.startSec !== m.targetRange.startSec || segment.endSec !== m.targetRange.endSec)
        throw new Error('timing audio target must equal approved story segment');
    }
  }
  return mappings;
}
