import { routedShotsForSegment } from './director-capability.js';

const GENERIC_GESTURES = Object.freeze(['无动机挥手', '呆滞凝视', '标准笑容', '机械重复']);
const CAPSULE_ID = 'director-capability-v1';
const SCREEN_CONSTRAINT_ID = 'director-constraints-v1';
const SPATIAL_FIRST_FRAME_POLICIES = new Set(['all_required_visible', 'deliberate_reveal']);
const SPATIAL_SHOT_MODES = new Set(['single_continuous_take', 'controlled_multi_shot']);
const SPATIAL_DEPTH_LAYERS = new Set(['foreground', 'midground', 'background']);
const SPATIAL_CUT_TYPES = new Set(['hard_cut', 'smash_cut', 'match_cut', 'insert_cut', 'reverse_cut', 'whip_cut']);
const PROP_HANDS = new Set(['left', 'right', 'both', 'none']);
const OBSERVABLE_HINTS = Object.freeze([
  '眼', '视线', '眉', '嘴', '唇', '下颌', '呼吸', '肩', '头', '手', '指', '身体', '重心',
  '看', '眨', '抬', '低', '转', '停', '收', '松', '握', '推', '拉', '拿', '放', '退', '迈',
  '站', '坐', '走', '吞咽', '碰', '摩擦', '对方', '桌', '门', '产品'
]);

function text(value, field) {
  if (typeof value !== 'string' || value.trim() === '') throw new TypeError(`${field} must be a non-empty string`);
}

function textList(value, field, { min = 1, max = Infinity } = {}) {
  if (!Array.isArray(value) || value.length < min || value.length > max) throw new TypeError(`${field} must contain ${min}-${max === Infinity ? 'many' : max} entries`);
  value.forEach((entry, index) => text(entry, `${field}[${index}]`));
}

function observable(value) {
  return OBSERVABLE_HINTS.some(hint => value.includes(hint));
}

function objectEntries(value, field, max) {
  if (!Array.isArray(value) || value.length === 0 || value.length > max) throw new TypeError(`${field} must contain 1-${max} entries`);
  for (const [index, entry] of value.entries()) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) throw new TypeError(`${field}[${index}] must be an object`);
  }
  return value.entries();
}

function knownFields(value, names, field) {
  for (const name of Object.keys(value)) {
    if (!names.includes(name)) throw new TypeError(`${field}.${name} is not supported`);
  }
}

// Only explicit keyed facts are compared. These checks do not infer semantics,
// validate platform multi-shot capability, or inspect generated video.
function assertTimedContinuity(plan, subjectIds, field) {
  if (plan.attentionPlan !== undefined) {
    const attention = plan.attentionPlan;
    if (!attention || typeof attention !== 'object' || Array.isArray(attention)) throw new TypeError(`${field}.attentionPlan must be an object`);
    knownFields(attention, ['focalSubjectId', 'visualPriority', 'supportingSubjects'], `${field}.attentionPlan`);
    text(attention.focalSubjectId, `${field}.attentionPlan.focalSubjectId`);
    text(attention.visualPriority, `${field}.attentionPlan.visualPriority`);
    if (!subjectIds.has(attention.focalSubjectId)) throw new TypeError(`${field}.attentionPlan.focalSubjectId must be declared in subjects`);
    if (!Array.isArray(attention.supportingSubjects) || attention.supportingSubjects.length > 11) throw new TypeError(`${field}.attentionPlan.supportingSubjects must contain 0-11 entries`);
    const seen = new Set([attention.focalSubjectId]);
    for (const [index, support] of attention.supportingSubjects.entries()) {
      const path = `${field}.attentionPlan.supportingSubjects[${index}]`;
      if (!support || typeof support !== 'object' || Array.isArray(support)) throw new TypeError(`${path} must be an object`);
      knownFields(support, ['subjectId', 'visibility', 'treatment'], path);
      text(support.subjectId, `${path}.subjectId`);
      text(support.treatment, `${path}.treatment`);
      if (!subjectIds.has(support.subjectId)) throw new TypeError(`${path}.subjectId must be declared in subjects`);
      if (seen.has(support.subjectId)) throw new TypeError(`${path}.subjectId must not repeat focus or supporting subject`);
      seen.add(support.subjectId);
      if (!['visible', 'offscreen'].includes(support.visibility)) throw new TypeError(`${path}.visibility is invalid`);
      if (support.visibility === 'offscreen' && plan.firstFramePolicy === 'all_required_visible' && plan.requiredSubjects.includes(support.subjectId)) throw new TypeError(`${path} offscreen contradicts all_required_visible required subject`);
    }
  }
  if (plan.keyProps !== undefined) {
    const ids = new Set();
    for (const [index, prop] of objectEntries(plan.keyProps, `${field}.keyProps`, 12)) {
      const path = `${field}.keyProps[${index}]`;
      knownFields(prop, ['propId', 'immutableStructure'], path);
      text(prop.propId, `${path}.propId`);
      textList(prop.immutableStructure, `${path}.immutableStructure`, { min: 1, max: 12 });
      if (ids.has(prop.propId)) throw new TypeError(`${field}.keyProps must not repeat propId`);
      ids.add(prop.propId);
      if (!(plan.keyPropStates ?? []).some(state => state.propId === prop.propId)) throw new TypeError(`${path}.propId needs at least one keyPropStates entry`);
    }
    for (const state of plan.keyPropStates ?? []) if (!ids.has(state.propId)) throw new TypeError(`${field}.keyPropStates.propId must be declared in keyProps when provided`);
  }
  if (plan.backgroundAnchors !== undefined) {
    const keys = new Set();
    for (const [index, anchor] of objectEntries(plan.backgroundAnchors, `${field}.backgroundAnchors`, 24)) {
      const path = `${field}.backgroundAnchors[${index}]`;
      knownFields(anchor, ['viewId', 'subjectId', 'anchor', 'screenRelation'], path);
      for (const name of ['viewId', 'subjectId', 'anchor', 'screenRelation']) text(anchor[name], `${path}.${name}`);
      if (!subjectIds.has(anchor.subjectId)) throw new TypeError(`${path}.subjectId must be declared in subjects`);
      const key = JSON.stringify([anchor.viewId, anchor.subjectId]);
      if (keys.has(key)) throw new TypeError(`${field}.backgroundAnchors must not repeat viewId + subjectId`);
      keys.add(key);
    }
  }
  for (const [cutIndex, cut] of (plan.cutPlan ?? []).entries()) {
    if (cut.stateComparisons === undefined) continue;
    const path = `${field}.cutPlan[${cutIndex}].stateComparisons`;
    const elements = new Set();
    for (const [index, state] of objectEntries(cut.stateComparisons, path, 12)) {
      knownFields(state, ['element', 'before', 'after', 'policy', 'trigger'], `${path}[${index}]`);
      for (const name of ['element', 'before', 'after']) text(state[name], `${path}[${index}].${name}`);
      if (!['preserve', 'change'].includes(state.policy)) throw new TypeError(`${path}[${index}].policy is invalid`);
      if (elements.has(state.element)) throw new TypeError(`${path} must not repeat element`);
      elements.add(state.element);
      if (state.policy === 'preserve' && state.before !== state.after) throw new TypeError(`${path}[${index}] preserve requires identical before and after`);
      if (state.policy === 'change') {
        if (state.before === state.after) throw new TypeError(`${path}[${index}] change requires different before and after`);
        text(state.trigger, `${path}[${index}].trigger`);
      } else if (state.trigger !== undefined) throw new TypeError(`${path}[${index}].trigger is allowed only for change`);
    }
  }
  if (plan.keyPropStates !== undefined) {
    const keys = new Set();
    const previousByProp = new Map();
    for (const [index, state] of objectEntries(plan.keyPropStates, `${field}.keyPropStates`, 24)) {
      const path = `${field}.keyPropStates[${index}]`;
      knownFields(state, ['propId', 'atBeat', 'holderSubjectId', 'hand', 'location', 'orientation', 'usageState', 'changeTrigger'], path);
      for (const name of ['propId', 'atBeat', 'location', 'orientation']) text(state[name], `${path}.${name}`);
      if (!PROP_HANDS.has(state.hand)) throw new TypeError(`${path}.hand is invalid`);
      if (state.holderSubjectId !== undefined) {
        text(state.holderSubjectId, `${path}.holderSubjectId`);
        if (!subjectIds.has(state.holderSubjectId)) throw new TypeError(`${path}.holderSubjectId must be declared in subjects`);
        if (state.hand === 'none') throw new TypeError(`${path} a held prop requires left, right or both hand`);
      } else if (state.hand !== 'none') throw new TypeError(`${path} an unheld prop requires hand none`);
      const key = JSON.stringify([state.propId, state.atBeat]);
      if (keys.has(key)) throw new TypeError(`${field}.keyPropStates must not repeat propId + atBeat`);
      keys.add(key);
      if (state.usageState !== undefined) text(state.usageState, `${path}.usageState`);
      const previous = previousByProp.get(state.propId);
      const changed = previous && ['holderSubjectId', 'hand', 'location', 'orientation', 'usageState'].some(name => previous[name] !== state[name]);
      if (changed) text(state.changeTrigger, `${path}.changeTrigger`);
      else if (state.changeTrigger !== undefined) text(state.changeTrigger, `${path}.changeTrigger`);
      previousByProp.set(state.propId, state);
    }
  }
}

export function assertRealismPlan(plan, field = 'realismPlan') {
  if (!plan || typeof plan !== 'object' || Array.isArray(plan)) throw new TypeError(`${field} must be an object`);
  for (const name of ['focusedCharacter', 'motivatedAction', 'physicalEndpoint', 'naturalVariation']) text(plan[name], `${field}.${name}`);
  if (!observable(plan.motivatedAction)) throw new TypeError(`${field}.motivatedAction must be camera-observable`);
  if (!observable(plan.physicalEndpoint)) throw new TypeError(`${field}.physicalEndpoint must be camera-observable`);
  textList(plan.forbiddenGenericActions, `${field}.forbiddenGenericActions`, { min: GENERIC_GESTURES.length, max: 8 });
  for (const required of GENERIC_GESTURES) {
    if (!plan.forbiddenGenericActions.some(item => item.includes(required))) throw new TypeError(`${field}.forbiddenGenericActions must include ${required}`);
  }
  if (!Array.isArray(plan.persistentMicroMotions)) throw new TypeError(`${field}.persistentMicroMotions must be an array`);
  const tags = new Set();
  for (const [index, item] of plan.persistentMicroMotions.entries()) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw new TypeError(`${field}.persistentMicroMotions[${index}] must be an object`);
    text(item.characterId, `${field}.persistentMicroMotions[${index}].characterId`);
    text(item.action, `${field}.persistentMicroMotions[${index}].action`);
    if (!observable(item.action)) throw new TypeError(`${field}.persistentMicroMotions[${index}].action must be camera-observable`);
    if (tags.has(item.characterId)) throw new TypeError(`${field}.persistentMicroMotions contains duplicate ${item.characterId}`);
    tags.add(item.characterId);
  }
  return plan;
}

export function assertInteractionPlan(plan, field = 'interactionPlan') {
  if (!plan || typeof plan !== 'object' || Array.isArray(plan)) throw new TypeError(`${field} must be an object`);
  textList(plan.participants, `${field}.participants`, { min: 2, max: 8 });
  for (const name of ['focusedCharacter', 'partnerCharacter', 'trigger', 'gazeTarget', 'eyeLineAction', 'partnerReaction', 'axisConstraint', 'endState']) text(plan[name], `${field}.${name}`);
  if (plan.focusedCharacter === plan.partnerCharacter) throw new TypeError(`${field} requires two different focused and partner characters`);
  if (!plan.participants.includes(plan.focusedCharacter) || !plan.participants.includes(plan.partnerCharacter)) throw new TypeError(`${field} participants must contain focused and partner characters`);
  if (!plan.gazeTarget.includes(plan.partnerCharacter) && !plan.gazeTarget.includes('产品') && !plan.gazeTarget.includes('道具')) {
    throw new TypeError(`${field}.gazeTarget must name the partner or a motivated object`);
  }
  for (const name of ['eyeLineAction', 'partnerReaction', 'endState']) if (!observable(plan[name])) throw new TypeError(`${field}.${name} must be camera-observable`);
  return plan;
}

// This is intentionally a camera-observable contract, not a second prompt grammar.
// It records the minimum facts that commonly drift in multi-person, landmark-sensitive
// and controlled-cut shots; the canonical Seedance skill remains responsible for prose.
export function assertSpatialContract(plan, field = 'spatialContract') {
  if (!plan || typeof plan !== 'object' || Array.isArray(plan)) throw new TypeError(`${field} must be an object`);
  if (!SPATIAL_FIRST_FRAME_POLICIES.has(plan.firstFramePolicy)) throw new TypeError(`${field}.firstFramePolicy is invalid`);
  textList(plan.requiredSubjects, `${field}.requiredSubjects`, { min: 1, max: 12 });
  text(plan.cameraSide, `${field}.cameraSide`);
  if (!SPATIAL_SHOT_MODES.has(plan.shotMode)) throw new TypeError(`${field}.shotMode is invalid`);
  if (!Array.isArray(plan.subjects) || plan.subjects.length === 0 || plan.subjects.length > 12) {
    throw new TypeError(`${field}.subjects must contain 1-12 entries`);
  }
  const subjectIds = new Set();
  for (const [index, subject] of plan.subjects.entries()) {
    if (!subject || typeof subject !== 'object' || Array.isArray(subject)) throw new TypeError(`${field}.subjects[${index}] must be an object`);
    for (const name of ['subjectId', 'screenPosition', 'worldPosition', 'bodyFacing', 'gazeTarget', 'movementDirection']) {
      text(subject[name], `${field}.subjects[${index}].${name}`);
    }
    if (!SPATIAL_DEPTH_LAYERS.has(subject.depthLayer)) throw new TypeError(`${field}.subjects[${index}].depthLayer is invalid`);
    if (subject.landmarkAnchor !== undefined) text(subject.landmarkAnchor, `${field}.subjects[${index}].landmarkAnchor`);
    if (subjectIds.has(subject.subjectId)) throw new TypeError(`${field}.subjects subjectId values must be unique`);
    subjectIds.add(subject.subjectId);
  }
  for (const subjectId of plan.requiredSubjects) {
    if (!subjectIds.has(subjectId)) throw new TypeError(`${field}.requiredSubjects must be declared in subjects`);
  }
  if (plan.firstFramePolicy === 'deliberate_reveal') text(plan.revealAction, `${field}.revealAction`);
  else if (plan.revealAction !== undefined) throw new TypeError(`${field}.revealAction is allowed only for deliberate_reveal`);
  if (plan.shotMode === 'controlled_multi_shot') {
    if (!Array.isArray(plan.cutPlan) || plan.cutPlan.length === 0 || plan.cutPlan.length > 6) throw new TypeError(`${field}.cutPlan must contain 1-6 entries for controlled_multi_shot`);
    for (const [index, cut] of plan.cutPlan.entries()) {
      if (!cut || typeof cut !== 'object' || Array.isArray(cut)) throw new TypeError(`${field}.cutPlan[${index}] must be an object`);
      if (!SPATIAL_CUT_TYPES.has(cut.type)) throw new TypeError(`${field}.cutPlan[${index}].type is invalid`);
      text(cut.afterBeat, `${field}.cutPlan[${index}].afterBeat`);
      text(cut.reason, `${field}.cutPlan[${index}].reason`);
    }
  } else if (plan.cutPlan !== undefined) {
    throw new TypeError(`${field}.cutPlan is allowed only for controlled_multi_shot`);
  }
  assertTimedContinuity(plan, subjectIds, field);
  return plan;
}

export function assertScenePhotography(plan, field = 'scenePhotography') {
  if (!plan || typeof plan !== 'object' || Array.isArray(plan)) throw new TypeError(`${field} must be an object`);
  knownFields(plan, ['sceneFacts', 'photography'], field);
  textList(plan.sceneFacts, `${field}.sceneFacts`, { min: 1, max: 12 });
  textList(plan.photography, `${field}.photography`, { min: 1, max: 12 });
}

function scenePhotographyLines(shot) {
  if (shot.scenePhotography === undefined) return [];
  assertScenePhotography(shot.scenePhotography);
  return [
    `场景基准只负责布局、材质与基础光线：${shot.scenePhotography.sceneFacts.join('；')}。`,
    `当前镜头摄影：${shot.scenePhotography.photography.join('；')}。`
  ];
}

export function assertDirectorNarrationShot(shot) {
  if (shot.scenePhotography !== undefined) assertScenePhotography(shot.scenePhotography);
  if (shot.skillsApplied !== undefined) textList(shot.skillsApplied, 'shot.skillsApplied', { min: 1, max: 12 });
  if (shot.realismPlan !== undefined) assertRealismPlan(shot.realismPlan);
  if (shot.interactionPlan !== undefined) assertInteractionPlan(shot.interactionPlan);
  if (shot.spatialContract !== undefined) assertSpatialContract(shot.spatialContract);
  return shot;
}

// Earlier director plans used a unit id for the complete narrated beat (u01_unit),
// while their route contract names that same one-shot unit u01.  This is a
// presentation-only bridge: it is deliberately bijective and only strips one
// terminal `_unit`.  The persisted narration and route stay byte-for-byte intact.
function reconcileNarrationShotIds(narration, routes) {
  const routeIds = new Set(routes.map(route => route.shotId));
  const usedRouteIds = new Set();
  const shots = narration.shots.map(shot => {
    const candidates = [shot.shotId];
    if (typeof shot.shotId === 'string' && shot.shotId.endsWith('_unit')) {
      candidates.push(shot.shotId.slice(0, -'_unit'.length));
    }
    const routeId = candidates.find(candidate => routeIds.has(candidate));
    if (!routeId || usedRouteIds.has(routeId)) {
      throw new Error(`shot narration contains unrouted shot ${shot.shotId}`);
    }
    usedRouteIds.add(routeId);
    return routeId === shot.shotId ? shot : { ...shot, shotId: routeId };
  });
  if (usedRouteIds.size !== routeIds.size) {
    const missing = [...routeIds].find(id => !usedRouteIds.has(id));
    throw new Error(`shot narration is missing routed shot ${missing}`);
  }
  return { ...narration, shots };
}

function resolveNarrationRoutes(narration, manifest, manifestSha256) {
  if (narration.capabilityManifestId !== manifest.id || narration.capabilityManifestSha256 !== manifestSha256) {
    throw new Error(`shot narration must bind exact capability manifest ${manifest.id} and SHA`);
  }
  const routes = routedShotsForSegment(manifest, narration.segmentId);
  return { routes, narration: reconcileNarrationShotIds(narration, routes) };
}

export function assertNarrationMatchesCapabilityManifest(narration, manifest, manifestSha256) {
  const resolved = resolveNarrationRoutes(narration, manifest, manifestSha256);
  const { routes } = resolved;
  const byShot = new Map(resolved.narration.shots.map(shot => [shot.shotId, shot]));
  for (const route of routes) {
    const shot = byShot.get(route.shotId);
    if (!shot) throw new Error(`shot narration is missing routed shot ${route.shotId}`);
    if (shot.scenePhotography !== undefined) assertScenePhotography(shot.scenePhotography, `shot ${shot.shotId}.scenePhotography`);
    // Optional spatial evidence must be checked on every routed shot, including
    // non-relationship shots and historical revision-one authoring inputs.
    if (shot.spatialContract !== undefined) assertSpatialContract(shot.spatialContract, `shot ${shot.shotId}.spatialContract`);
    textList(shot.skillsApplied, `shot ${shot.shotId}.skillsApplied`, { min: 1, max: 12 });
    for (const skill of route.requiredSkillIds) {
      if (!shot.skillsApplied.includes(skill)) throw new Error(`shot ${shot.shotId} must apply routed skill ${skill}`);
    }
    const capabilityIds = new Set(route.capabilities.map(item => item.id));
    if (capabilityIds.has('character-performance-v1')) {
      assertRealismPlan(shot.realismPlan, `shot ${shot.shotId}.realismPlan`);
      if (!route.characterIds.includes(shot.realismPlan.focusedCharacter)) throw new Error(`shot ${shot.shotId} realism focus is not a routed character`);
      const requiredBackground = route.characterIds.filter(id => id !== shot.realismPlan.focusedCharacter);
      for (const id of requiredBackground) {
        if (!shot.realismPlan.persistentMicroMotions.some(item => item.characterId === id)) throw new Error(`shot ${shot.shotId} requires persistent micro-motion for ${id}`);
      }
    }
    if (capabilityIds.has('relationship-eyeline-v1')) {
      assertInteractionPlan(shot.interactionPlan, `shot ${shot.shotId}.interactionPlan`);
      // Revision 2 upgrades new relationship shots to explicit spatial evidence.
      // Revision 1 remains readable/compilable so locked historical packages are not invalidated.
      if (resolved.narration.revision >= 2) assertSpatialContract(shot.spatialContract, `shot ${shot.shotId}.spatialContract`);
      for (const participant of shot.interactionPlan.participants) {
        if (!route.characterIds.includes(participant)) throw new Error(`shot ${shot.shotId} interaction participant ${participant} is not routed for the shot`);
        if (resolved.narration.revision >= 2 && !shot.spatialContract.subjects.some(subject => subject.subjectId === participant)) {
          throw new Error(`shot ${shot.shotId} interaction participant ${participant} is missing from spatialContract`);
        }
      }
    }
    if (capabilityIds.has('emotion-performance-v1') && shot.performanceMode !== 'emotion_dlc') {
      throw new Error(`shot ${shot.shotId} must use performanceMode emotion_dlc`);
    }
  }
  return true;
}

function renderRoute(route, shot) {
  // Current routes persist the derived `resultContract`; some already-locked
  // routes retain the semantically identical source `directorIntent` instead.
  // Rendering the archival capsule must support both accepted shapes without
  // weakening the manifest or narration validation path.
  const resultContract = route.resultContract ?? route.directorIntent;
  if (!resultContract || !Array.isArray(resultContract.intentCarriers)) {
    throw new Error(`routed shot ${route.shotId} is missing an intent contract for the archival capsule`);
  }
  const carriers = resultContract.intentCarriers.map(item => `${item.channel}：${item.instruction}；验收=${item.visibleEvidence}`).join('；');
  const realism = shot.realismPlan
    ? [
      `真人感主动作：${shot.realismPlan.motivatedAction}`,
      `动作终点：${shot.realismPlan.physicalEndpoint}`,
      `自然变化：${shot.realismPlan.naturalVariation}`,
      `非焦点人物微动作：${shot.realismPlan.persistentMicroMotions.map(item => `${item.characterId}=${item.action}`).join('；') || '无'}`,
      `禁止样板动作：${shot.realismPlan.forbiddenGenericActions.join('；')}`
    ].join('\n')
    : '真人感计划：本镜无人物。';
  const interaction = shot.interactionPlan
    ? [
      `互动触发：${shot.interactionPlan.trigger}`,
      `视线动作：${shot.interactionPlan.focusedCharacter} ${shot.interactionPlan.eyeLineAction}；目标=${shot.interactionPlan.gazeTarget}`,
      `对方反应：${shot.interactionPlan.partnerCharacter} ${shot.interactionPlan.partnerReaction}`,
      `轴线约束：${shot.interactionPlan.axisConstraint}`,
      `互动终点：${shot.interactionPlan.endState}`
    ].join('\n')
    : '互动计划：本镜不需要双人视线反应链。';
  return [
    `【director-capability-v1｜${route.shotId}】`,
    `必用能力：${route.capabilities.map(item => item.id).join('、')}`,
    `实际技能：${shot.skillsApplied.join('、')}`,
    `叙事工作：${resultContract.narrativeFunction}`,
    `价值变化：${resultContract.valueTurn}`,
    `观众感受：${resultContract.feltIntent}`,
    `镜头理由：${resultContract.whyThisShot}`,
    `观看顺序：${resultContract.audienceAttention}`,
    `表达细节：${resultContract.expressiveDetail}`,
    `表达载体：${carriers}`,
    realism,
    interaction,
    ...scenePhotographyLines(shot),
    ...(shot.spatialContract ? timedContinuityLines(shot.spatialContract) : []),
    `【/director-capability-v1｜${route.shotId}】`
  ].join('\n');
}

export function renderDirectorCapabilityCapsules(narration, manifest, manifestSha256) {
  assertNarrationMatchesCapabilityManifest(narration, manifest, manifestSha256);
  const resolved = resolveNarrationRoutes(narration, manifest, manifestSha256);
  const byShot = new Map(resolved.narration.shots.map(shot => [shot.shotId, shot]));
  return resolved.routes.map(route => renderRoute(route, byShot.get(route.shotId))).join('\n\n');
}

function timedContinuityLines(spatial) {
  const lines = [];
  if (spatial.attentionPlan) {
    const attention = spatial.attentionPlan;
    lines.push(`观看重点：${attention.focalSubjectId}；${attention.visualPriority}。`);
    for (const support of attention.supportingSubjects) lines.push(`配角注意力：${support.subjectId}${support.visibility === 'offscreen' ? '留在画外' : '在画面内'}；${support.treatment}。`);
  }
  for (const prop of spatial.keyProps ?? []) lines.push(`道具不变结构：${prop.propId}保持${prop.immutableStructure.join('；')}。`);
  for (const anchor of spatial.backgroundAnchors ?? []) {
    lines.push(`背景锚点：${anchor.viewId}机位，${anchor.subjectId} 的${anchor.screenRelation}是${anchor.anchor}。`);
  }
  for (const cut of spatial.cutPlan ?? []) {
    for (const state of cut.stateComparisons ?? []) {
      lines.push(state.policy === 'preserve'
        ? `转场保持：${cut.afterBeat}后的切点两侧，${state.element}均为${state.before}。`
        : `转场变化：${cut.afterBeat}后的切点，${state.trigger}触发${state.element}从${state.before}变为${state.after}。`);
    }
  }
  const hands = { left: '左手', right: '右手', both: '双手', none: '无人持握' };
  for (const state of spatial.keyPropStates ?? []) {
    lines.push(`关键道具：${state.atBeat}时，${state.propId}${state.holderSubjectId ? `由${state.holderSubjectId}用${hands[state.hand]}持握` : '无人持握'}；位置=${state.location}；朝向=${state.orientation}${state.usageState ? `；使用状态=${state.usageState}` : ''}${state.changeTrigger ? `；变化触发=${state.changeTrigger}` : ''}。`);
  }
  return lines;
}

export function renderNarrationTimedContinuityEvidence(narration) {
  return (narration.shots ?? []).flatMap(shot => {
    if (shot.spatialContract !== undefined) assertSpatialContract(shot.spatialContract, `shot ${shot.shotId}.spatialContract`);
    const lines = [...scenePhotographyLines(shot), ...(shot.spatialContract ? timedContinuityLines(shot.spatialContract) : [])];
    return lines.length ? [`【空间连续性证据｜${shot.shotId}】\n${lines.join('\n')}`] : [];
  }).join('\n\n');
}

function renderShotScreenConstraints(route, shot) {
  const lines = scenePhotographyLines(shot);
  if (shot.spatialContract) {
    const spatial = shot.spatialContract;
    const opening = spatial.firstFramePolicy === 'all_required_visible'
      ? `首帧：${spatial.requiredSubjects.join('、')} 已全部在画面中，空间关系立刻可读。`
      : `首帧揭示：${spatial.revealAction}`;
    lines.push(opening);
    lines.push(`机位侧：${spatial.cameraSide}`);
    for (const subject of spatial.subjects) {
      lines.push(`空间：${subject.subjectId} 位于${subject.screenPosition}、${subject.depthLayer}；世界位置=${subject.worldPosition}；身体朝向=${subject.bodyFacing}；视线目标=${subject.gazeTarget}；运动方向=${subject.movementDirection}${subject.landmarkAnchor ? `；地标锚点=${subject.landmarkAnchor}` : ''}`);
    }
    if (spatial.cutPlan) lines.push(`切镜纪律：${spatial.cutPlan.map(cut => `${cut.type} 在${cut.afterBeat}后，仅因${cut.reason}`).join('；')}`);
    lines.push(...timedContinuityLines(spatial));
  }
  if (shot.interactionPlan) {
    // `gazeTarget` also proves the technical relationship partner for routing, but that
    // partner can intentionally remain offscreen.  The model-facing constraint must use
    // the director's camera-observable eye-line action so an offscreen bookkeeping role
    // is never pulled back into frame or mistaken for the visible target.
    const eyeLine = shot.interactionPlan.eyeLineAction.replace(/^视线动作[：:]\s*/, '');
    lines.push(`视线目标：${shot.interactionPlan.focusedCharacter} ${eyeLine}`);
    lines.push(`轴线约束：${shot.interactionPlan.axisConstraint}`);
  }
  if (shot.realismPlan) {
    lines.push(`动作终点：${shot.realismPlan.physicalEndpoint}`);
    lines.push(`禁止动作：${shot.realismPlan.forbiddenGenericActions.join('；')}`);
  }
  if (lines.length === 0) return '';
  return [
    `【${SCREEN_CONSTRAINT_ID}｜${route.shotId}】`,
    ...lines,
    `【/${SCREEN_CONSTRAINT_ID}｜${route.shotId}】`
  ].join('\n');
}

// Authoring reference: the Prompt Skill selects necessary visible constraints.
// Prefer prose, or retain a useful concise block; never require exact paste.
export function renderDirectorScreenConstraints(narration, manifest, manifestSha256) {
  assertNarrationMatchesCapabilityManifest(narration, manifest, manifestSha256);
  const resolved = resolveNarrationRoutes(narration, manifest, manifestSha256);
  const byShot = new Map(resolved.narration.shots.map(shot => [shot.shotId, shot]));
  return resolved.routes
    .map(route => renderShotScreenConstraints(route, byShot.get(route.shotId)))
    .filter(Boolean)
    .join('\n\n');
}

export function assertPromptExcludesDirectorCapsuleMetadata(promptText) {
  text(promptText, 'promptText');
  if (promptText.includes(`【${CAPSULE_ID}｜`)) {
    throw new Error(`Seedance prompt must not embed the ${CAPSULE_ID} capsule; capsules are archived audit metadata and repeating them degrades the shot`);
  }
  return true;
}

export const REQUIRED_GENERIC_PERFORMANCE_BANS = GENERIC_GESTURES;
export const DIRECTOR_SCREEN_CONSTRAINT_ID = SCREEN_CONSTRAINT_ID;
export const DIRECTOR_CAPSULE_ID = CAPSULE_ID;
