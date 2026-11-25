import { decodeAudioMono } from '../adapters/ffmpeg-media.js';
import { rmsEnvelope, audioAlignment, QC_THRESHOLDS } from '../domain/chain-qc.js';
import { insideProject } from './source-chain-paths.js';

/**
 * H7: does the generated video still carry the source voice?  10 ms envelope,
 * 0.5 s windows, ±150 ms lag search; near-silent reference windows are not judged.
 * A low score in a coarse check is not evidence of re-voicing until this passes or fails.
 */
export async function audioAlign(root, { generated, reference, offsetSeconds = 0 }, decode = decodeAudioMono) {
  const gen = rmsEnvelope(await decode(insideProject(root, generated)), 16000, 10);
  let ref = rmsEnvelope(await decode(insideProject(root, reference)), 16000, 10);
  if (offsetSeconds) ref = ref.slice(Math.round(offsetSeconds * 100));
  const windows = audioAlignment(gen, ref);
  const judged = windows.filter(w => !w.silent);
  const low = judged.filter(w => w.corr < QC_THRESHOLDS.audioMinCorr);
  const lags = judged.filter(w => w.corr >= QC_THRESHOLDS.audioMinCorr).map(w => w.lagMs);
  const medianLag = lags.length ? [...lags].sort((a, b) => a - b)[Math.floor(lags.length / 2)] : null;
  return {
    kind: 'audio_alignment',
    verdict: low.length === 0 ? 'source_voice_kept' : (low.length / (judged.length || 1) > 0.3 ? 'likely_revoiced_or_replaced' : 'mostly_kept_check_listed_windows'),
    medianLagMs: medianLag,
    lowWindows: low.map(w => ({ start: w.start, corr: w.corr })),
    judgedWindows: judged.length, silentWindows: windows.length - judged.length,
    note: '偏移（medianLagMs）是整段时间轴提前/延后，不是重配；只有 lowWindows 才需要人工听'
  };
}
