import { assessStoryPlanExecutability } from './production-readiness.js';

const near = (a, b) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a-b) < 0.000001;

// Execution precision only: retain all approved shot content and parent IDs.
export function assessExecutionClipRouting(story, plan, binding) {
  if (plan?.version === 2) return assessExecutionUnitsV2(story, plan, binding);
  if (plan?.version !== 1 || plan.storyPlanId !== binding.storyPlanId || plan.storyPlanSha256 !== binding.storyPlanSha256) {
    throw new Error('execution clip plan must bind the exact locked story ID and SHA');
  }
  const surface = plan.surface;
  if (surface?.modelKey !== 'star-video2' || surface.resolution !== '480p' || surface.lensMaxCount !== 1 || surface.multiShotsExposed !== false) {
    throw new Error('execution clip routing requires proven star-video2 single-shot 480p surface');
  }
  const shots = story.shotPlanning?.shots;
  if (story.shotPlanning?.mode !== 'shotlist' || !Array.isArray(plan.units) || plan.units.length !== shots?.length) {
    throw new Error('execution clip plan must cover every approved shot exactly once');
  }
  const ids = new Set();
  const projected = structuredClone(story);
  projected.videoSegments = [];
  projected.shotPlanning.shots = [];
  for (const [index, shot] of shots.entries()) {
    const unit = plan.units[index];
    if (typeof unit.id !== 'string' || !unit.id.trim() || ids.has(unit.id)) throw new Error('execution unit IDs must be unique');
    ids.add(unit.id);
    if (unit.parentSegmentId !== shot.segmentId || !Array.isArray(unit.shotIds) || unit.shotIds.length !== 1 || unit.shotIds[0] !== shot.shotId
      || !near(unit.startSec, shot.startSec) || !near(unit.endSec, shot.endSec)) {
      throw new Error('each execution unit must preserve one exact approved shot and cut range');
    }
    if (index && !near(plan.units[index-1].endSec, unit.startSec)) throw new Error('execution units must be contiguous without overlap');
    if (!Number.isInteger(unit.generationDuration) || unit.generationDuration < 4 || unit.generationDuration > 15 || unit.generationDuration < Math.ceil(shot.durationSec)) {
      throw new Error('single-shot generation duration must cover its cut and fit the 4-15 second surface');
    }
    projected.shotPlanning.shots.push({ ...structuredClone(shot), segmentId:unit.id });
    projected.videoSegments.push({ ...structuredClone(story.videoSegments.find(s=>s.segmentId===shot.segmentId)), segmentId:unit.id,
      startSec:shot.startSec,endSec:shot.endSec,generationCoverage:{durationSec:unit.generationDuration,editInSec:0,editOutSec:shot.durationSec} });
  }
  if (!near(plan.units[0].startSec, story.videoSegments[0].startSec) || !near(plan.units.at(-1).endSec, story.videoSegments.at(-1).endSec)) {
    throw new Error('execution units must cover the complete approved parent timeline');
  }
  const assessed = assessStoryPlanExecutability(projected);
  return { ...assessed, executionUnitGuidance:assessed.generationGuidance,
    generationGuidance:story.videoSegments.map(segment=>{
      const units=plan.units.filter(unit=>unit.parentSegmentId===segment.segmentId);
      return {segmentId:segment.segmentId,finalEditDurationSec:segment.endSec-segment.startSec,
        generationDurationSec:units.reduce((n,u)=>n+u.generationDuration,0),unit:'segmented_editorial',generatedUnitCount:units.length,
        maxUnitDurationSec:Math.max(...units.map(u=>u.generationDuration))};
    }) };
}

// A generation unit may carry several performance beats in one unchanged camera.
// Editorial inserts reuse a separately generated clip; they are not paid units.
export function assessExecutionUnitsV2(story, plan, binding) {
  if (plan.storyPlanId !== binding.storyPlanId || plan.storyPlanSha256 !== binding.storyPlanSha256) throw new Error('execution clip plan must bind the exact locked story ID and SHA');
  const surface = plan.surface;
  if (surface?.modelKey !== 'star-video2.5-draft' || surface.resolution !== '480p' || surface.lensMaxCount !== 1 || surface.multiShotsExposed !== false) throw new Error('v2 requires proven star-video2.5-draft single-shot 480p surface');
  const approved = story.generationUnits;
  const shots = story.shotPlanning?.shots;
  if (story.shotPlanning?.mode !== 'shotlist' || !Array.isArray(approved) || !approved.length || !Array.isArray(plan.units) || plan.units.length !== approved.length) throw new Error('v2 must cover every approved generation unit');
  const shotMap = new Map(shots.map(s => [s.shotId, s]));
  const seenShots = new Set(), seenUnits = new Set();
  const projected = structuredClone(story);
  projected.videoSegments = [];
  projected.shotPlanning.shots = [];
  let cursor = 0;
  for (const [index, unit] of plan.units.entries()) {
    const original = approved[index];
    if (unit.id !== original.id || seenUnits.has(unit.id) || unit.generationDuration !== original.durationSec || !Number.isInteger(unit.generationDuration) || unit.generationDuration < 4 || unit.generationDuration > 30) throw new Error('v2 unit ID/order/duration must equal approved generationUnits');
    seenUnits.add(unit.id);
    const control = original.executionControlContract;
    if (original.model !== surface.modelKey || original.resolution !== surface.resolution || original.aspectRatio !== '9:16' || original.cameraCount !== 1 || original.assistantMaySubmitPaidGeneration !== false || control?.mode !== 'single_shot' || control.maximumCameraCount !== 1 || control.multiShotsRequested !== false || control.requiresActualNodeReadback !== true || control.sourceRgbBindingAllowed !== false) throw new Error('v2 approved unit must retain model, resolution, single-shot and unpaid boundary');
    if (JSON.stringify(unit.shotIds) !== JSON.stringify(original.shots) || !Array.isArray(unit.edits) || unit.edits.length !== unit.shotIds.length) throw new Error('v2 must retain exact approved shot coverage');
    const offscreen = unit.offscreenCharacterIds ?? [];
    if (!Array.isArray(offscreen) || new Set(offscreen).size !== offscreen.length) throw new Error('v2 offscreen role IDs must be unique');
    for (const roleId of offscreen) {
      const role = story.characters?.find(c=>c.characterId===roleId);
      if (!role || !/画外|offscreen/i.test(role.tag ?? '') || !/只有.*手|hand.only/i.test(role.appearance ?? '')) throw new Error('v2 offscreen mapping requires explicit approved hand-only offscreen character');
    }
    const cameraContracts = new Set();
    const priorDuration = typeof original.hook === 'number' ? approved.slice(0,index).filter(u => u.hook === original.hook).reduce((n,u) => n+u.durationSec,0) : 0;
    for (const [editIndex, edit] of unit.edits.entries()) {
      const shot = shotMap.get(unit.shotIds[editIndex]);
      if (!shot || seenShots.has(shot.shotId) || shot.generationUnitId !== unit.id || edit.shotId !== shot.shotId) throw new Error('v2 missing, duplicate or incorrect beat mapping');
      seenShots.add(shot.shotId);
      if (typeof shot.shotContract !== 'string' || !shot.shotContract.trim()) throw new Error('v2 requires an explicit camera contract');
      if (offscreen.some(id=>!shot.characterIds.includes(id)) || (offscreen.length && !/只伸麦|offscreen/i.test(shot.blocking ?? ''))) throw new Error('v2 offscreen role must occur in approved offscreen hand blocking');
      const expectedIn = original.dialogue.length ? shot.localStartSec-priorDuration : 0;
      const expectedOut = expectedIn+shot.durationSec;
      if (!near(edit.sourceInSec,expectedIn) || !near(edit.sourceOutSec,expectedOut) || edit.sourceInSec < 0 || edit.sourceOutSec > unit.generationDuration) throw new Error('v2 clip-local edit window must preserve exact approved beat duration/placement');
      cameraContracts.add(shot.shotContract);
      projected.shotPlanning.shots.push({...structuredClone(shot),segmentId:unit.id,sourceSegmentId:shot.segmentId,
        ...(offscreen.length ? {visibleCharacterIds:shot.characterIds.filter(id=>!offscreen.includes(id)),offscreenCharacterIds:offscreen} : {})});
    }
    if (cameraContracts.size !== 1) throw new Error('v2 cannot combine different camera contracts in one single-shot unit');
    projected.videoSegments.push({segmentId:unit.id,startSec:cursor,endSec:cursor+unit.generationDuration,sceneIds:[...new Set(unit.shotIds.map(id=>shotMap.get(id).sceneId))]});
    cursor += unit.generationDuration;
  }
  if (seenShots.size !== shots.length) throw new Error('v2 must cover every approved editorial beat exactly once');
  const assessed = assessStoryPlanExecutability(projected);
  return {...assessed,executionUnitGuidance:assessed.generationGuidance,routingStory:projected,executionSegments:projected.videoSegments.map(s=>({id:s.segmentId,start:s.startSec,end:s.endSec,duration:s.endSec-s.startSec,executionClock:'generation_unit_index_not_final_film'}))};
}
