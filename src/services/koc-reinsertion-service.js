import { postGenerationAudioForbidden } from '../domain/audio-execution-plan.js';

// KOC reinsertion assembled accepted A-roll visuals back into the source and
// stream-copied the whole original audio track over them, i.e. it restored the
// original sound after generation. The user forbade every post-generation audio
// step on 2026-11-11 (docs/rules/audio-at-generation.md), so the route is
// retired: both entry points fail closed before reading or writing anything.
// Sound must be completed inside each generation node instead.
const REASON = 'koc-reinsert restores the whole original audio track after generation';

export async function buildKocReinsertionPlan() {
  throw postGenerationAudioForbidden(REASON);
}

export async function executeKocReinsertion() {
  throw postGenerationAudioForbidden(REASON);
}
