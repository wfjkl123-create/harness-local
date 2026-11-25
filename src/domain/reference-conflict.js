// H4: warn when a prompt tries to forbid an action that the motion reference
// actually contains.  The reference usually wins: the model keeps the motion and
// fills the gap with source pixels (nails, clips, other hands).  Warnings only.

export const REFERENCE_ACTIONS = Object.freeze({
  lift_garment: {
    label: '原片里撩起/卷起衣服',
    forbids: [/never (?:be )?lift/i, /worn normally the whole time/i, /(?:bra|underneath) is (?:not|never) (?:ever )?visible/i, /nothing underneath (?:is )?(?:ever )?visible/i, /stays? (?:pulled )?down/i, /not lifted/i, /never rolled up/i, /不撩/, /不掀/, /全程放下/, /保持放下/]
  },
  push_in: {
    label: '原片里推镜/特写',
    forbids: [/no close-?up/i, /does not move in/i, /not move closer/i, /stays at (?:that|the) same distance/i, /不推近/, /不要特写/]
  },
  other_hands: {
    label: '原片里出现别人的手',
    forbids: [/no (?:other|another) (?:person'?s? )?hand/i, /nobody touches/i, /only her own (?:two )?hands/i, /不出现别人的手/, /没有别人的手/]
  },
  touch_body: {
    label: '原片里手碰身体/产品',
    forbids: [/does not touch/i, /never touches/i, /不碰/, /不摸/]
  }
});

const SHOWS_GARMENT_UNDER = [/lift(?:s|ing)? (?:her|the) (?:t-?shirt|top|shirt)/i, /rolled-?up top/i, /bra (?:is )?(?:fully )?visible/i, /撩起/, /露出.*文胸/];

export function referenceConflicts({ prompt, referenceActions = [], productRefs = [] }) {
  const warnings = [];
  for (const action of referenceActions) {
    const rule = REFERENCE_ACTIONS[action];
    if (!rule) { warnings.push({ code: 'unknown_reference_action', action }); continue; }
    const hit = rule.forbids.find(re => re.test(prompt));
    if (hit) warnings.push({
      code: 'prompt_contradicts_reference', action,
      detail: `${rule.label}，但提示词要求相反（匹配：${hit}）`,
      advice: '参考比提示词强：要么接受原片动作并照原片写，要么改参考（换片段/裁剪/遮挡），不要只靠一句提示词对抗'
    });
  }
  const garmentDown = REFERENCE_ACTIONS.lift_garment.forbids.some(re => re.test(prompt));
  if (productRefs.length && garmentDown && !SHOWS_GARMENT_UNDER.some(re => re.test(prompt))) {
    warnings.push({
      code: 'underwear_ref_without_reveal', detail: '绑了内衣/产品参考图，但提示词写衣服全程放下',
      advice: '模型可能自己加一次撩衣把产品露出来（17-④ 首版）；这段不露产品就去掉产品参考图'
    });
  }
  return warnings;
}
