// A projection of declared directing facts, not a second interview or approval.
export function compileDirectorEvents(plan) {
  const characters = new Map((plan.characters ?? []).map(c => [c.characterId, c]));
  const shots = plan.shotPlanning?.mode === 'single_take'
    ? [{ ...plan.shotPlanning.continuousTakePlan, shotId: 'continuous_take',
        subjectAction: plan.shotPlanning.continuousTakePlan.phases.join(' → ') }]
    : plan.shotPlanning?.shots ?? [];
  return shots.map(shot => {
    const interaction = shot.interactionPlan;
    const intent = shot.directorIntent ?? {};
    const ids = shot.characterIds ?? interaction?.participants ?? [];
    return {
      shotId: shot.shotId,
      event: shot.subjectAction ?? null,
      purpose: shot.purpose ?? intent.narrativeFunction ?? null,
      startState: shot.startState ?? null,
      trigger: interaction?.trigger ?? shot.trigger ?? null,
      characterIntent: ids.map(characterId => ({ characterId, objective: characters.get(characterId)?.objective ?? null })),
      speakingTo: interaction?.partnerCharacter ?? null,
      listenerReaction: interaction?.partnerReaction ?? null,
      endState: shot.endState ?? interaction?.endState ?? null,
      evidenceBasis: 'declared_story_and_shot_fields_only',
      unresolved: [
        ...(intent.signals?.hasDialogue && !interaction ? ['dialogue_target_and_reaction'] : []),
        ...(!shot.startState ? ['start_state'] : []),
        ...(!interaction?.trigger && !shot.trigger ? ['trigger_not_separately_declared'] : [])
      ]
    };
  });
}

export function imagePreparationFromIr(ir) {
  return {
    version: 1,
    shotUse: ir.purpose,
    framing: structuredClone(ir.compositionContract),
    allowedChange: ir.editScope?.change ?? ir.responsibility,
    preserve: [...ir.preserve],
    inputs: ir.inputBindings.map(b => ({ tag: b.tag, artifactId: b.artifactId, sha256: b.sha256,
      useFor: b.primaryRole, transfer: [...b.transfer], ignore: [...b.ignore] })),
    acceptanceChecks: [...ir.acceptanceChecks],
    acceptanceScope: 'declared_shot_use_and_framing_only',
    completionClaim: 'prompt_prepared_not_image_accepted'
  };
}

// Only explicit related variants depend on a master. Independent single images
// and scenes have no mandatory sampling stage or extra human approval.
export function stageImageSeries(tasks, series = [], verifiedMasters = []) {
  if (!Array.isArray(series)) throw new TypeError('seriesExpansion must be an array');
  const byId = new Map(tasks.map(t => [t.request.atomicAssetId, t]));
  const masters = new Map(verifiedMasters.map(a => [a.id, a]));
  const deferred = new Map();
  const reused = new Set();
  const children = new Set();
  const masterIds = new Set(series.map(s => s.masterAssetId));
  for (const group of series) {
    if (!group || typeof group.masterAssetId !== 'string' || !group.masterAssetId.trim()
      || !Array.isArray(group.derivedAssetIds) || group.derivedAssetIds.length === 0) {
      throw new TypeError('seriesExpansion requires masterAssetId and derivedAssetIds');
    }
    const master = masters.get(group.masterAssetId);
    if (!master && !byId.has(group.masterAssetId)) throw new Error('series master must be planned or an exact reviewed asset');
    if (master && byId.has(group.masterAssetId)) reused.add(group.masterAssetId);
    for (const childId of group.derivedAssetIds) {
      if (masterIds.has(childId) || children.has(childId)) throw new Error('series expansion must be one master stage with unique derived assets');
      children.add(childId);
      const task = byId.get(childId);
      if (!task) throw new Error(`unknown series derived asset ${childId}`);
      if (!master) {
        deferred.set(childId, { atomicAssetId: childId, masterAssetId: group.masterAssetId,
          reason: 'master_requires_existing_asset_review_before_expansion' });
        continue;
      }
      if (!task.request.inputBindings.some(b => b.artifactId === master.id && b.sha256 === master.sha256 && b.path === master.path)) {
        throw new Error(`series derivative ${childId} must bind the exact reviewed master pixels`);
      }
    }
  }
  const ready = tasks.filter(t => !deferred.has(t.request.atomicAssetId) && !reused.has(t.request.atomicAssetId));
  const readyIds = new Set(ready.map(t => t.id));
  for (const task of ready) {
    if (task.dependencies.some(id => !readyIds.has(id))) throw new Error('ready image task depends on a deferred or reused task; bind its reviewed pixels instead');
  }
  return { ready, deferred: [...deferred.values()], reusedMasterAssetIds: [...reused] };
}

export function manifestImagePreparation(item, sources, prompt) {
  if (typeof prompt !== 'string' || !prompt.trim()) throw new Error(`asset ${item.id} requires its complete prompt before generation`);
  if (item.editScope) {
    if (typeof item.editScope.change !== 'string' || !item.editScope.change.trim()
      || !Array.isArray(item.preserve) || !item.preserve.length
      || item.preserve.some(p => typeof p !== 'string' || !p.trim())
      || !Array.isArray(item.inputAssetIds) || !item.inputAssetIds.length) {
      throw new Error('local asset edits require explicit change, preserve and inputAssetIds');
    }
  }
  if (item.seriesMasterAssetId && !sources.some(s => s.id === item.seriesMasterAssetId && s.status === 'locked' && s.path && s.sha256)) {
    throw new Error('series expansion requires an existing reviewed locked master input');
  }
  return {
    version: 1, shotUse: item.shotUse ?? item.responsibility,
    allowedChange: item.editScope?.change ?? item.responsibility,
    preserve: [...(item.preserve ?? [])],
    inputs: sources.map(s => ({ artifactId: s.id, sha256: s.sha256, useFor: s.responsibility, mustNotControl: s.mustNotControl })),
    acceptanceChecks: [...(item.acceptanceChecks ?? [])],
    acceptanceScope: 'declared_shot_use_and_framing_only',
    completionClaim: 'prompt_prepared_not_image_accepted'
  };
}
