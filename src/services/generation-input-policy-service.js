import { FORBIDDEN_POST_GENERATION_AUDIO_STRATEGIES, postGenerationAudioForbidden } from '../domain/audio-execution-plan.js';

// Locally retained evidence stays checksum-bound in contracts but never occupies
// a model media slot. There is no final-mux exception any more: approved source
// audio is either bound into generation (reference_guided) or not used, because
// post-generation audio is forbidden (user rule 2026-11-11).
export function applyGenerationInputPolicy(items, { artifacts = [], audioExecutionPlan = null, promptText = '' } = {}) {
  if (FORBIDDEN_POST_GENERATION_AUDIO_STRATEGIES.includes(audioExecutionPlan?.strategy)) {
    throw postGenerationAudioForbidden(`audio strategy ${audioExecutionPlan.strategy} cannot route source audio to a local final mux`);
  }
  const sourceAudio = audioExecutionPlan?.approvedSourceAudio;
  return items.map(item => {
    const registered = artifacts.find(artifact => artifact.id === item.id);
    const explicitlyLocal = item.generationInputAllowed === false || registered?.generationInputAllowed === false;
    if (!explicitlyLocal) return item;
    if (audioExecutionPlan?.strategy === 'reference_guided' && item.id === sourceAudio?.artifactId) {
      throw new Error('reference_guided approved audio cannot be generationInputAllowed=false');
    }
    if (promptText.includes(`@素材[${item.id}]`)) throw new Error(`model prompt cannot reference generation-excluded local input ${item.id}`);
    return { ...item, generationInputAllowed: false, required: false, excludeFromGeneration: true,
      excludeFromGenerationReason: item.excludeFromGenerationReason ?? 'excluded: locked source artifact forbids generation upload' };
  });
}

// A per-compilation exclusion for offscreen still references in original scenes.
// Keep the reviewed manifest untouched; source/control media are never eligible.
export function excludeOffscreenStillInputs(manifest, ids, { promptText = '', referenceRoleStatus, requiredBindings = null } = {}) {
  if (!Array.isArray(ids) || !ids.length || new Set(ids).size !== ids.length) throw new Error('offscreen exclusions require distinct explicit IDs');
  if (referenceRoleStatus !== 'inspiration' && referenceRoleStatus !== 'idea_only') throw new Error('offscreen exclusions are restricted to original or inspiration-only scenes');
  const selected = new Set(ids);
  for (const id of ids) {
    const item = manifest.items.find(x => x.id === id);
    if (!item) throw new Error(`unknown offscreen exclusion: ${id}`);
    if (!['character_reference_three_panel', 'product_reference'].includes(item.type) || (item.mediaKind && item.mediaKind !== 'image')) throw new Error(`offscreen exclusion cannot remove authority/control media: ${id}`);
    if (manifest.firstFrameState || manifest.frameControlContract || manifest.identityAgeCoverage || item.sourcePreservation || item.sourceTimedGraphicOverlayMap) throw new Error(`offscreen exclusion conflicts with authority control: ${id}`);
    if (requiredBindings && JSON.stringify(requiredBindings).includes(`"${id}"`)) throw new Error(`offscreen exclusion conflicts with required authority binding: ${id}`);
    if (promptText.includes(`@素材[${id}]`) || promptText.includes(`@Asset[${id}]`)) throw new Error(`model prompt still references offscreen exclusion: ${id}`);
  }
  const marked = manifest.items.map(item => selected.has(item.id) ? { ...item, generationInputAllowed: false } : { ...item });
  const items = applyGenerationInputPolicy(marked, { promptText }).map(item => selected.has(item.id) ? { ...item, excludeFromGenerationReason: 'excluded: explicit current-segment offscreen still; retained as local reviewed evidence only' } : item);
  return { ...manifest, items };
}
