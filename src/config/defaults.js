export const RUNNINGHUB_VIDEO_ENDPOINT = '/openapi/v2/bytedance/seedance-2.0-global/multimodal-video';

// Project-wide policy; a higher source raster or platform default must not upgrade output.
export const VIDEO_DEFAULT_RESOLUTION = '480p';

// Default video model for new work (user 2026-11-14 / 2026-11-17: "默认都用wan3.0prime").
// The single human-readable source is docs/rules/quick-intake.md "默认设置"; keep the two in step.
// Wan 3.0 Prime's platform default is 720P, so callers must still send VIDEO_DEFAULT_RESOLUTION.
// Legacy compiled routes that were verified only on a named Seedance model keep that model explicitly.
export const VIDEO_DEFAULT_MODEL = 'Wan 3.0 Prime';
export const VIDEO_DEFAULT_MODEL_KEY = 'wanx3.0-prime';

export const RUNNINGHUB_DEFAULTS = Object.freeze({
  duration: 15,
  ratio: '9:16',
  resolution: VIDEO_DEFAULT_RESOLUTION,
  realPersonMode: true,
  generateAudio: true,
  pollIntervalMs: 5_000,
  maxWaitMs: 30 * 60 * 1_000
});
