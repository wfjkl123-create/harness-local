// Advisory only: no project state, approvals, asset binding, or generation effects.
export const ORIGINAL_STORY_MODULES = Object.freeze([
  { id: 'character_realism', label: '人物真实感与身份资产', reference: 'knowledge/original-story/character-realism.md', template: 'templates/original-story/character-asset-card.json' },
  { id: 'scene_realism', label: '生活化场景与空间资产', reference: 'knowledge/original-story/scene-realism.md', template: 'templates/original-story/scene-asset-card.json' },
  { id: 'segment_continuity', label: '表演因果与段间衔接', reference: 'knowledge/original-story/segment-continuity.md', template: 'templates/original-story/continuity-card.json' }
].map(Object.freeze));

export function isOriginalStoryEligible({ routeDecision, referenceWorkflow } = {}) {
  return routeDecision?.harnessRequired === true
    && routeDecision.executionClass === 'creative_production'
    && ['not_applicable', 'inspiration'].includes(routeDecision.referenceRoleStatus)
    && referenceWorkflow?.status === 'routed'
    && referenceWorkflow.workflowRoute === 'standard_creation'
    && ['idea_only', 'inspiration_only'].includes(referenceWorkflow.referenceIntent)
    && ['none', 'inspiration'].includes(referenceWorkflow.sourceRole)
    && referenceWorkflow.requiresSourceFactWorkflow === false;
}

export function offerOriginalStoryOptions(context) {
  if (!isOriginalStoryEligible(context)) return null;
  return {
    id: 'original-story-options-v1', scope: 'original_story_only', authority: 'advisory',
    selectedModules: [], defaultEnabled: false, blocksProgress: false,
    guide: 'knowledge/original-story/README.md',
    question: '这次原创剧情是否采用可选增强？可不采用，也可单选或组合：人物真实感、生活化场景、段间衔接。',
    options: ORIGINAL_STORY_MODULES.map(item => ({ ...item, selected: false })),
    note: '无需另开审批；在已有立项交流中给出选择，未选择按现有流程继续。此选项不适用于复刻或源片修改。'
  };
}

export function planOriginalStoryOptions(context, selection = {}) {
  if (!isOriginalStoryEligible(context)) throw new Error('original-story-options only supports resolved original creation; remake, source modification, unresolved and mechanical routes are excluded');
  if (!selection || typeof selection !== 'object' || Array.isArray(selection)) throw new TypeError('selection must be an object');
  const ids = selection.selectedModules ?? [];
  if (!Array.isArray(ids) || ids.some(id => !ORIGINAL_STORY_MODULES.some(item => item.id === id)) || new Set(ids).size !== ids.length) throw new TypeError('selectedModules must contain unique known original-story option ids');
  if (ids.length && (selection.decisionSource !== 'user_explicit' || typeof selection.userDecision !== 'string' || !selection.userDecision.trim())) throw new Error('selected options require the explicit user choice; assistant recommendation is not selection');
  return {
    ...offerOriginalStoryOptions(context), selectedModules: [...ids],
    options: ORIGINAL_STORY_MODULES.map(item => ({ ...item, selected: ids.includes(item.id) })),
    status: ids.length ? 'selected_advisory_plan' : 'not_selected',
    userDecision: ids.length ? selection.userDecision.trim() : null,
    resources: ids.length ? ['knowledge/original-story/README.md', ...ORIGINAL_STORY_MODULES.filter(item => ids.includes(item.id)).flatMap(item => [item.reference, item.template])] : [],
    projectStateModified: false, grantsGenerationApproval: false,
    executionNote: '选中资源由操作者按既有剧本、资产规划和审核入口使用；本命令只读并返回建议，不注册、锁定或自动消费模板。'
  };
}
