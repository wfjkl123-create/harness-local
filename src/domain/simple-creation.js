// Bounded creation remains creative_production. No historical project is
// silently migrated and no paid authority is inferred from eligibility.
export function assessSimpleCreation({ requestText = '', referenceRoleStatus = 'not_applicable' } = {}) {
  const request = typeof requestText === 'string' ? requestText.trim() : '';
  const reject = reason => ({ eligible: false, reason });
  if (referenceRoleStatus !== 'not_applicable') return reject('参考片需要事实或灵感边界，使用既有复刻或剧情路线。');
  const complexity = request.replace(/(?:不需要|无需|不要|禁止|不得|不用|不做|无)(?:使用|采用|进行|任何)?\s*(?:复杂)?(?:多人(?:对话|对白)?|双人|两人|对话|对白|争吵|反转|短剧|复杂|深度(?:控制)?|depth|建模|Blender|跨段(?:连续性)?|连续性|多镜头?|多场景|切镜|换场|分镜|复刻|换脸|穿戴|穿上|脱下|接触形变|多阶段|多段)/gi, '');
  if (/(?:多人|双人|两人|对话|对白|争吵|反转|短剧|复杂|深度|depth|建模|Blender|跨段|连续性|多镜|多场景|切镜|换场|分镜|复刻|换脸|一比一|穿戴|穿上|脱下|接触形变|多阶段|多段|每段|下一段|拼接|首尾帧)/i.test(complexity)
    || /(?:两|二|三|多|2|3)\s*(?:位|个主体|件产品|个产品|个人)/.test(request)) {
    return reject('包含多人、剧情、强控制或跨镜头要求，需升级现有创作路线。');
  }
  const people = request.match(/女士|男士|女孩|男孩|妈妈|爸爸|孩子|老奶奶|老人|丈夫|妻子|伴侣|同事|阿姨|大爷|朋友|闺蜜/g) ?? [];
  if (new Set(people).size > 1 || /夫妻|情侣|母子|母女|父子|父女|另一位|另一个人|(?:两|二|三|四|五|六|七|八|九|十|[2-9])(?:位|名|个人)|产品.{0,6}(?:和|与|、).{0,6}产品/.test(request)) return reject('存在多个主体或关系决策，需升级现有创作路线。');
  const durationTokens = [...request.matchAll(/(\d+(?:\.\d+)?|[零〇一二两三四五六七八九十百半几数多点]+)\s*(秒(?:钟)?半?|s(?:ec(?:ond)?s?)?\b)/gi)];
  const chineseNumber = token => {
    const digits = { 零: 0, 〇: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
    if (/^\d+(?:\.\d+)?$/.test(token)) return Number(token);
    if (token === '半') return 0.5;
    if (Object.hasOwn(digits, token)) return digits[token];
    if (/^[一二两三四五六七八九]?十[一二三四五六七八九]?$/.test(token)) {
      const [tens, units] = token.split('十');
      return (tens ? digits[tens] : 1) * 10 + (units ? digits[units] : 0);
    }
    return NaN;
  };
  const durations = durationTokens.map(item => chineseNumber(item[1]) + (item[2].endsWith('半') ? 0.5 : 0));
  if (/秒(?:多|以上)|至少.{0,8}秒/.test(request) || durations.some(value => !Number.isFinite(value)) || (!durationTokens.length && /秒|\d\s*s(?:ec|econd)?s?\b/i.test(request))) return reject('明确时长尚无法唯一解析，不能用默认8秒覆盖。');
  if (new Set(durations).size > 1 || (durations.length > 0 && (durations[0] < 1 || durations[0] > 15))
    || /分钟|小时|(?:\d|[一二两三四五六七八九十半])分|秒.{0,3}(?:或|至|到)|[\d一二两三四五六七八九十]\s*[-~～—到至]\s*[\d一二两三四五六七八九十]/.test(request)) {
    return reject('轻量路线需要唯一、明确且不超过15秒的时长。');
  }
  if (!/单人|一位|一个人|无人|不出现人物|单品|产品|商品|女士|男士|女孩|男孩|单一主体/.test(request)) return reject('尚未明确单一主体或无人画面。');
  if (!/转动|旋转|展示|走|抬|拿|放|打开|合上|推近|拉远|移动|升起|落下|漂浮|静止|微动|微笑|口播|说/.test(request)) return reject('尚缺可观察的主体动作或画面变化。');
  if (/口播|说话/.test(request) && !/[“「"]([^”」"]+)[”」"]/.test(request)) return reject('口播台词尚未明确，先恢复或补齐内容。');
  const ratio = /横屏|16\s*:\s*9/.test(request) ? '16:9' : /1\s*:\s*1/.test(request) ? '1:1' : '9:16';
  const recommendations = [];
  if (!durations.length) recommendations.push({ field: 'durationSeconds', value: 8, basis: 'director_recommendation_pending_gate1' });
  if (!/单镜头|一镜到底|一个镜头|单一镜头/.test(request)) recommendations.push({ field: 'shots', value: 1, basis: 'minimum_scope_recommendation_pending_gate1' });
  if (!/竖屏|横屏|9\s*:\s*16|16\s*:\s*9|1\s*:\s*1/.test(request)) recommendations.push({ field: 'ratio', value: ratio, basis: 'director_recommendation_pending_gate1' });
  return { eligible: true, reason: '单一清晰主体、一个连续短镜头；恢复已知要求，按需生图，不创建无关资产。', durationSeconds: durations[0] ?? 8, ratio, recommendations, maxShots: 1, maxSegments: 1, maxSubjects: 1, maxScenes: 1, allowsImageGeneration: true, paidGenerationAuthorized: false };
}

export const SIMPLE_CREATION_ASSETS = Object.freeze(['first_frame', 'product_image', 'character_reference', 'prop_image', 'voice_reference']);

export function simpleCreationPlanViolation(plan, scope) {
  if (!plan || !Number.isFinite(plan.targetDurationSec) || plan.targetDurationSec < 1 || plan.targetDurationSec > 15 || plan.videoSegments?.length !== 1) return '轻量创作只能一个不超过15秒的生成段。';
  if (scope?.durationSeconds && plan.targetDurationSec !== scope.durationSeconds) return '故事计划时长与明确任务不一致，先修正或明确变更范围。';
  if (plan.characters?.length > 1 || (plan.videoSegments[0]?.sceneIds?.length ?? 0) > 1) return '多人或多场景规划需要升级创作路线。';
  if (plan.shotPlanning?.mode === 'shotlist' && plan.shotPlanning.shots?.length !== 1) return '多镜头规划需要升级创作路线。';
  if (plan.videoSegments.some(item => item.continuityStrategy === 'continuous_proxy_handoff')) return '跨段连续控制需要升级创作路线。';
  const heavy = new Set(['character_board', 'scene_multiview', 'scene_overhead', 'wardrobe_board', 'color_board', 'mannequin_grid', 'spatial_control_animatic', 'depth_video_reference', 'dialogue_axis_board']);
  if (plan.assetPlan?.some(item => item.decision !== 'skipped' && heavy.has(item.assetType))) return '当前资产计划需要多视图、空间或深度控制，需升级，不能强套轻量路线。';
  return null;
}
