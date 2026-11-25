import test from 'node:test';
import assert from 'node:assert/strict';
import {
  lintSeedanceExecutionPrompt,
  hasSingleSpeakerSequenceCoverage,
  hasSimpleDialogueSequenceCoverage,
  lintSeedanceNarrativePerformance,
  requireCleanSeedanceExecutionPrompt,
  requireSeedanceNarrativePerformancePrompt
} from '../../src/services/seedance-prompt-lint-service.js';
import { compileSeedanceMediaBoundPrompt } from '../../src/services/seedance-media-binding-service.js';
import { createHash } from 'node:crypto';

test('verified event clocks accept two real beats and reject stale bindings, altered lines and missing states', () => {
  const prompt = '0–0.6秒：孙女已在近前，笑着喊一次“奶奶！”，半步抱实大腿。0.6–4秒：保持同一次拥抱，奶奶站立。';
  const narration = { shots: [{ shotId: 'SH01', physicalActions: ['半步抱实大腿'], performancePlan: {
    trigger: '奶奶就在近前', startBehavior: '孩子已伸手', primaryAction: '半步抱实', endBehavior: '继续抱住',
    dialoguePerformance: [{ speaker: 'granddaughter', lineText: '奶奶！' }]
  } }] };
  const digest = text => createHash('sha256').update(text).digest('hex');
  const options = () => {
    const narrationText = JSON.stringify(narration);
    return { mode: 'verified_narration_event', requestedDurationSeconds: 4,
      sourcePromptText: prompt, sourcePromptBinding: { id: 'source', status: 'locked', sha256: digest(prompt) },
      narrationText, narrationBinding: { id: 'narration', status: 'locked', sha256: digest(narrationText) } };
  };
  const result = lintSeedanceNarrativePerformance(prompt, options());
  assert.equal(result.decision, 'PASS');
  assert.equal(result.semanticReviewRequired, true);
  assert.equal(result.evidenceScope, 'byte_bindings_dialogue_timeline_and_state_completeness_only');
  // A bare text has no validated authority contract and retains the old gate.
  assert.equal(lintSeedanceNarrativePerformance(prompt).decision, 'FAIL');
  const stale = options(); stale.sourcePromptBinding.sha256 = 'a'.repeat(64);
  assert.ok(lintSeedanceNarrativePerformance(prompt, stale).errors.some(e => e.code === 'EVENT_AUTHORITY_BINDING_MISMATCH'));
  const staleNarration = options(); staleNarration.narrationText += ' ';
  assert.ok(lintSeedanceNarrativePerformance(prompt, staleNarration).errors.some(e => e.code === 'EVENT_AUTHORITY_BINDING_MISMATCH'));
  assert.ok(lintSeedanceNarrativePerformance(prompt.replace('奶奶！', '妈妈！'), options()).errors.some(e => e.code === 'EVENT_DIALOGUE_MISMATCH'));
  for (const altered of [prompt.replace('0.6–4', '0.8–4'), prompt.replace('0.6–4', '0.6–3.8')]) {
    assert.ok(lintSeedanceNarrativePerformance(altered, options()).errors.some(e => e.code === 'EVENT_TIMELINE_MISMATCH'));
  }
  const empty = options(); const value = JSON.parse(empty.narrationText); value.shots[0].performancePlan.primaryAction = '';
  empty.narrationText = JSON.stringify(value); empty.narrationBinding.sha256 = digest(empty.narrationText);
  assert.ok(lintSeedanceNarrativePerformance(prompt, empty).errors.some(e => e.code === 'EVENT_NARRATION_INCOMPLETE'));
});

test('accepts a self-contained prompt whose indexed media references are bound', () => {
  const result = lintSeedanceExecutionPrompt(
    '@图1只锁人物身份。@图2只锁场景。@音频1只锁对白时钟。生成独立完整的真人短片。',
    { imageCount: 2, videoCount: 0, audioCount: 1 }
  );
  assert.equal(result.decision, 'PASS');
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.warnings, []);
});

test('rejects human audit appendices, hidden context and media indexes that are not bound', () => {
  const text = '按之前的设定生成。@图3负责场景。\n## Skill 自检\n- 已检查';
  const result = lintSeedanceExecutionPrompt(text, { imageCount: 2, videoCount: 0, audioCount: 0 });
  assert.equal(result.decision, 'FAIL');
  assert.deepEqual(result.errors.map(item => item.code), [
    'IMPLICIT_PRIOR_CONTEXT',
    'HUMAN_REVIEW_TEXT_IN_EXECUTION_PROMPT',
    'UNBOUND_MEDIA_REFERENCE'
  ]);
});

test('rejects unrecognized or incomplete internal contract labels', () => {
  const result = lintSeedanceExecutionPrompt(
    '【story-spine-v1】内部故事字段。\n【performance-continuity-v1｜S01】内部连续性字段。',
    { imageCount: 0, videoCount: 0, audioCount: 0 }
  );
  assert.equal(result.decision, 'FAIL');
  assert.ok(result.errors.some(item => item.code === 'INTERNAL_DIRECTOR_METADATA_IN_EXECUTION_PROMPT'));
});

test('rejects production workflow and transport prose from the exact model-facing prompt', () => {
  const result = lintSeedanceExecutionPrompt(
    'B-roll control boundary: send this to Seedance after Gate 5. LibTV transport context uses controller asset IDs and SHA-256.',
    { imageCount: 0, videoCount: 0, audioCount: 0 }
  );
  assert.equal(result.decision, 'FAIL');
  assert.deepEqual(result.errors.map(item => item.code), [
    'ROLL_LABEL_IN_EXECUTION_PROMPT',
    'WORKFLOW_GATE_IN_EXECUTION_PROMPT',
    'PLATFORM_NAME_IN_EXECUTION_PROMPT',
    'TRANSPORT_METADATA_IN_EXECUTION_PROMPT',
    'INTERNAL_IDENTIFIER_IN_EXECUTION_PROMPT'
  ]);
});

test('rejects opaque internal segment and controller identifiers from the exact model-facing prompt', () => {
  const result = lintSeedanceExecutionPrompt(
    '按 segment-003、BR001、多段-001 和版本v2 的 anonymous-control-clip-v2 继续处理。',
    { imageCount: 0, videoCount: 0, audioCount: 0 }
  );
  assert.equal(result.decision, 'FAIL');
  assert.ok(result.errors.some(item => item.code === 'INTERNAL_IDENTIFIER_IN_EXECUTION_PROMPT'));
});

test('keeps FACS and AU codes in audit metadata while accepting natural-language facial action', () => {
  const coded = lintSeedanceExecutionPrompt('听到关键词后眉间收紧、下眼睑绷住，使用AU4与AU7。');
  assert.equal(coded.decision, 'FAIL');
  assert.ok(coded.errors.some(item => item.code === 'INTERNAL_FACS_METADATA_IN_EXECUTION_PROMPT'));

  const uncoded = lintSeedanceExecutionPrompt('眉间逐渐收紧，内部再用Action Unit与AU校准。');
  assert.equal(uncoded.decision, 'FAIL');
  assert.ok(uncoded.errors.some(item => item.code === 'INTERNAL_FACS_METADATA_IN_EXECUTION_PROMPT'));

  const visible = lintSeedanceExecutionPrompt('听到关键词后眉间逐渐收紧，下眼睑短暂绷住，开口前两处变化都松开。');
  assert.equal(visible.decision, 'PASS');
});

test('rejects original-video language when no video is in the compiled package', () => {
  assert.throws(
    () => requireCleanSeedanceExecutionPrompt('复刻原视频的动作。@图1只锁人物。', {
      imageCount: 1, videoCount: 0, audioCount: 0
    }),
    /UNBOUND_SOURCE_VIDEO_REFERENCE/
  );
  assert.doesNotThrow(() => requireCleanSeedanceExecutionPrompt('参考视频@视频1只控制动作。', {
    imageCount: 0, videoCount: 1, audioCount: 0
  }));
});

test('rejects free aliases and prior-segment language that a zero-context model cannot resolve', () => {
  const result = lintSeedanceExecutionPrompt('@产品图锁产品，外观与上一段完全一致。', {
    imageCount: 1, videoCount: 0, audioCount: 0
  });
  assert.equal(result.decision, 'FAIL');
  assert.ok(result.errors.some(item => item.code === 'IMPLICIT_PRIOR_CONTEXT'));
  assert.ok(result.errors.some(item => item.code === 'UNSUPPORTED_MEDIA_ALIAS'));
  assert.ok(result.errors.some(item => item.code === 'MEDIA_ROLES_NOT_INDEXED'));
});

test('accepts clean compiled text and rejects media-binding audit headers', () => {
  const packageValue = {
    imageInputs: [{ id: 'product-v1', sha256: 'a'.repeat(64) }], videoInputs: [], audioInputs: [],
    responsibilityMap: { 'product-v1': { controls: ['product_structure'], mustNotControl: ['scene'] } }
  };
  const compiled = compileSeedanceMediaBoundPrompt('只展示@素材[product-v1]。', packageValue);
  assert.equal(lintSeedanceExecutionPrompt(compiled.text, { bindings: compiled.bindings }).decision, 'PASS');
  const tampered = `【参考素材｜本次实际上传】\n@图1=product-v1｜R1\nR1｜控:product_structure\n\n【执行提示词正文】\n${compiled.text}`;
  const result = lintSeedanceExecutionPrompt(tampered, { bindings: compiled.bindings });
  assert.equal(result.decision, 'FAIL');
  assert.ok(result.errors.some(item => item.code === 'INTERNAL_MEDIA_BINDING_METADATA_IN_EXECUTION_PROMPT'));
});

test('blocks abstract multi-person dialogue even when ordinary zero-context lint passes', () => {
  const text = '两个人自然聊天。甲说：“你怎么还穿这个？”乙尴尬地回答：“那我穿什么？”不要僵硬，不要假笑，不要字幕，不要文字，不要水印，不要夸张，不要卡顿，不要多余动作，不要塑料皮肤。';
  assert.equal(lintSeedanceExecutionPrompt(text).decision, 'PASS');
  const result = lintSeedanceNarrativePerformance(text);
  assert.equal(result.applicable, true);
  assert.equal(result.decision, 'FAIL');
  assert.ok(result.errors.some(item => item.code === 'MISSING_PERFORMANCE_TIMELINE'));
  assert.ok(result.errors.some(item => item.code === 'ABSTRACT_EMOTION_WITHOUT_CARRIER'));
  assert.ok(result.errors.some(item => item.code === 'NEGATIVE_OVERLOAD'));
  assert.doesNotThrow(() => requireCleanSeedanceExecutionPrompt(text));
  assert.throws(() => requireSeedanceNarrativePerformancePrompt(text), error => error.code === 'SEEDANCE_NARRATIVE_PERFORMANCE_LINT_FAILED');
});

test('accepts timecoded dialogue with visible trigger, body leak, choice, listener response and end state', () => {
  const text = '0-1秒：乙原本捏着包带，甲看到后视线从衣领移到乙脸上。1-3秒：甲下颌轻收，开口说：“这件不合适。”听者乙听见后拇指停住，没有立刻转头。3-5秒：乙眼睛先看向甲，头晚半拍跟过去，选择松开包带，开口问：“那我穿什么？”对方甲肩膀放松一点。5-6秒：收尾末态保持两人原位，远处路人经过，人物没有定格。';
  const result = lintSeedanceNarrativePerformance(text);
  assert.equal(result.applicable, true);
  assert.equal(result.decision, 'PASS');
  assert.doesNotThrow(() => requireCleanSeedanceExecutionPrompt(text));
  assert.doesNotThrow(() => requireSeedanceNarrativePerformancePrompt(text));
});

test('recognizes English performance evidence while retaining each required category', () => {
  const evidence = {
    trigger: 'When Ava hears the request, the interruption registers.',
    attention: 'Her gaze shifts toward Ben.',
    body: 'Her shoulders tighten and her fingers stop.',
    choice: 'She chooses to set the cup on the table.',
    counterpart: 'The listener Ben nods once.',
    ending: 'Finally, they remain beside the table.'
  };
  const prompt = omitted => `0-1s: ${Object.entries(evidence).filter(([key]) => key !== omitted).map(([, value]) => value).join(' ')}\n1-3s: Ava says: “Give me a minute.”\n3-5s: Ben says: “All right.”`;
  assert.equal(lintSeedanceNarrativePerformance(prompt()).applicable, true);
  assert.equal(lintSeedanceNarrativePerformance(prompt()).decision, 'PASS');
  for (const category of Object.keys(evidence)) {
    const result = lintSeedanceNarrativePerformance(prompt(category));
    assert.equal(result.decision, 'FAIL', category);
    assert.ok(result.errors.some(item => item.code === `MISSING_${category.toUpperCase()}_EVIDENCE`), category);
  }
  assert.ok(lintSeedanceNarrativePerformance(prompt().replace(/\d-\ds:/g, '')).errors.some(item => item.code === 'MISSING_PERFORMANCE_TIMELINE'));
  assert.equal(lintSeedanceNarrativePerformance('The product rotates on a white table under soft daylight.').applicable, false);
});

test('optional constraint labels pass purity but do not inflate performance evidence', () => {
  const core = '0-1秒：人物看到产品，视线移向手指。1-2秒：人物说到舒服后才靠近，开口说：“真的很舒服。”听者从镜头看见她的呼吸变化，肩膀放松，没有立刻移开视线。2-3秒：她选择继续看向镜头，手指松开布料。3-4秒：最后保持原位，留下呼吸余波。';
  const governance = Array.from({ length: 6 }, (_, index) => `【director-constraints-v1｜S0${index + 1}】\n动作终点：人物保持当前末态。\n禁止动作：机械重复\n【/director-constraints-v1｜S0${index + 1}】\n【performance-continuity-v1｜S0${index + 1}｜person-a】\n禁止提前反应：直到原音频说出“舒服”才进入下一动作。\n结束状态：人物保持当前末态。\n连续保留：身份和位置不变。\n【/performance-continuity-v1｜S0${index + 1}】`).join('\n');
  assert.equal(lintSeedanceExecutionPrompt(`${core}\n${governance}`).decision, 'PASS');
  const result = lintSeedanceNarrativePerformance(`${core}\n${governance}`);
  assert.equal(result.decision, 'PASS');
  assert.ok(!result.errors.some(item => item.code === 'NEGATIVE_OVERLOAD'));
});

test('legacy internal blocks do not supply relationship-performance evidence', () => {
  const productShot = '人物站定展示产品，肩线稳定，画面没有对白。\n【director-constraints-v1｜S03】\n禁止动作：无动机挥手；呆滞凝视；标准笑容；机械重复\n【/director-constraints-v1｜S03】';
  const result = lintSeedanceNarrativePerformance(productShot);
  assert.equal(result.applicable, false);
  assert.equal(result.decision, 'PASS');
});

test('mismatched governance block types or Shot IDs cannot hide negative prose', () => {
  const core = '0-1秒：人物看到产品，视线移向手指。1-2秒：人物说到舒服后才靠近，开口说：“真的很舒服。”听者从镜头看见她的呼吸变化，肩膀放松，没有立刻移开视线。2-3秒：她选择继续看向镜头，手指松开布料。3-4秒：最后保持原位，留下呼吸余波。';
  const malformed = '【director-constraints-v1｜S01】禁止挥手，不要假笑，不得跳切，不能重置，避免穿模，无字幕，无文字，无水印，不看镜头。【/performance-continuity-v1｜S02】';
  const execution = lintSeedanceExecutionPrompt(`${core}\n${malformed}`);
  assert.equal(execution.decision, 'FAIL');
  assert.ok(execution.errors.some(item => item.code === 'INTERNAL_DIRECTOR_METADATA_IN_EXECUTION_PROMPT'));
  const narrative = lintSeedanceNarrativePerformance(`${core}\n${malformed}`);
  assert.equal(narrative.decision, 'FAIL');
  assert.ok(narrative.errors.some(item => item.code === 'NEGATIVE_OVERLOAD'));
});

test('counts real dialogue longer than 100 characters', () => {
  const longLine = 'This deliberately long spoken sentence contains more than one hundred characters so the validator must keep the whole real dialogue turn instead of silently dropping it.';
  const text = `0-1秒：人物看到产品，视线移向手指。1-2秒：人物说到舒服后才靠近，开口说：“${longLine}”听者从镜头看见她的呼吸变化，肩膀放松，没有立刻移开视线。2-3秒：她选择继续看向镜头，手指松开布料。3-4秒：最后保持原位，留下呼吸余波。`;
  assert.equal(lintSeedanceNarrativePerformance(text).decision, 'PASS');
});

test('treats an explicitly visible body posture as the carrier for natural performance', () => {
  const text = '0-1秒：人物身体自然前倾，看到镜头后的听者后目光保持在镜头中心。1-3秒：她嘴角收住，开口说：“这件会越来越难受。”听者听见后从镜头看见她的呼吸变化，她没有立刻移开视线。3-5秒：她选择继续锁住镜头，肩膀慢慢放松。5-6秒：最后保持原位，留下呼吸余波。';
  const result = lintSeedanceNarrativePerformance(text);
  assert.equal(result.decision, 'PASS');
  assert.ok(!result.errors.some(item => item.code === 'ABSTRACT_EMOTION_WITHOUT_CARRIER'));
});

test('does not impose dialogue timing on non-narrative prompts', () => {
  const result = lintSeedanceNarrativePerformance('产品在白色台面上缓慢旋转，光线扫过材质。');
  assert.equal(result.applicable, false);
  assert.equal(result.decision, 'PASS');
});

test('does not mistake a single sculpture\'s material geometry for silent relationship acting', () => {
  const text = '一座成年女性冷灰矿物泥塑从发顶至髋部完整可见。胸前体块下移后，肩背、头颈与胸前保持同一低位几何关系；无旁白、对白或人物互动。';
  const result = lintSeedanceNarrativePerformance(text);
  assert.equal(result.applicable, false);
  assert.equal(result.decision, 'PASS');
});

test('applies the performance gate to one spoken line and to silent relationship acting', () => {
  const spoken = lintSeedanceNarrativePerformance('人物甲开口说：“你还好吗？”');
  assert.equal(spoken.applicable, true);
  assert.equal(spoken.decision, 'FAIL');
  const silent = lintSeedanceNarrativePerformance('两个人物对视，关系从回避变成接受。');
  assert.equal(silent.applicable, true);
  assert.equal(silent.decision, 'FAIL');
});

test('native source replacement does not invent a second dialogue-performance timeline', () => {
  const prompt = '人物甲开口说：“沿用原片台词。”原片是人物、动作、台词、口型和声音的唯一事实权威；只把原产品替换成目标产品。';
  assert.throws(() => requireSeedanceNarrativePerformancePrompt(prompt), /narrative performance lint failed/);
  const result = requireSeedanceNarrativePerformancePrompt(prompt, { sourceControlledPerformance: true });
  assert.equal(result.applicable, false);
  assert.equal(result.decision, 'PASS');
});

test('applies the performance gate to ordinary quoted speech verbs without role keywords', () => {
  for (const text of ['甲说：“你走吧。”乙沉默。', '甲轻声讲“你走吧。”乙沉默。', 'Character A says “Please leave.” Character B stays silent.']) {
    const result = lintSeedanceNarrativePerformance(text);
    assert.equal(result.applicable, true);
    assert.equal(result.decision, 'FAIL');
    assert.ok(result.errors.some(item => item.code === 'MISSING_PERFORMANCE_TIMELINE'));
  }
});

test('reference-video identity edit uses locked source cuts instead of inventing three performance beats', () => {
  const text = '0–5.7 秒：保持@视频1的第一个完整镜头，人物看到对象后视线和呼吸服从原片。5.7–6.633333 秒：保持第二个完整镜头直到参考结尾。6.633333–7 秒：只保持最后一帧末态。参考视频@视频1是除脸内身份外全部画面、表演和声音时钟的唯一权威；全片唯一允许的变化是面部身份替换。';
  const options = {
    mode: 'reference_video_identity_edit',
    expectedCutTimesSec: [5.7],
    sourceExactSeconds: 6.633333,
    requestedDurationSeconds: 7
  };
  const result = lintSeedanceNarrativePerformance(text, options);
  assert.equal(result.decision, 'PASS');
  assert.doesNotThrow(() => requireCleanSeedanceExecutionPrompt(text, {
    videoCount: 1,
    narrativePerformance: options
  }));
});

test('reference-video identity edit rejects artificial boundaries and internal shot labels', () => {
  const text = '0–2.2 秒：F01保持@视频1。2.2–5.7 秒：保持@视频1。5.7–6.633333 秒：保持@视频1。6.633333–7 秒：保持末态。参考视频@视频1是除脸内身份外全部画面、表演和声音时钟的唯一权威；全片只做一次最小差异换脸。';
  const result = lintSeedanceNarrativePerformance(text, {
    mode: 'reference_video_identity_edit',
    expectedCutTimesSec: [5.7],
    sourceExactSeconds: 6.633333,
    requestedDurationSeconds: 7
  });
  assert.equal(result.decision, 'FAIL');
  assert.ok(result.errors.some(item => item.code === 'REFERENCE_EDIT_TIMELINE_MISMATCH'));
  assert.ok(result.errors.some(item => item.code === 'REFERENCE_EDIT_INTERNAL_LABEL'));
});

test('optional constraint wrappers never hide prohibited metadata in their contents', () => {
  for (const type of ['director-constraints-v1', 'performance-continuity-v1']) {
    const result = lintSeedanceExecutionPrompt(`【${type}｜S01】\nGate 5 transport uses SHA-256.\n【/${type}｜S01】`);
    assert.equal(result.decision, 'FAIL');
    assert.ok(result.errors.some(item => item.code === 'WORKFLOW_GATE_IN_EXECUTION_PROMPT'));
    assert.ok(result.errors.some(item => item.code === 'INTERNAL_IDENTIFIER_IN_EXECUTION_PROMPT'));
  }
});

test('useful English camera terms and necessary constraints are not blanket banned', () => {
  const prose = '固定 medium shot，人物听到回答后才转身，保持 eye-level 机位。';
  assert.equal(lintSeedanceExecutionPrompt(prose).decision, 'PASS');
});

test('hyphenated camera terminology is allowed while known workflow IDs remain blocked', () => {
  const useful = 'over-the-shoulder 机位，浅 depth-of-field，让前景肩膀只占画面一角。';
  assert.equal(lintSeedanceExecutionPrompt(useful).decision, 'PASS');
  assert.equal(lintSeedanceExecutionPrompt(`【director-constraints-v1｜S01】\n${useful}\n【/director-constraints-v1｜S01】`).decision, 'PASS');
  assert.equal(lintSeedanceExecutionPrompt('使用 asset-input-003 作为内部绑定。').decision, 'FAIL');
});

test('optional block headers cannot conceal workflow or checksum metadata', () => {
  for (const type of ['director-constraints-v1', 'performance-continuity-v1']) {
    const result = lintSeedanceExecutionPrompt(`【${type}｜S01｜Gate 4｜SHA256 fake】\n女主在前景。\n【/${type}｜S01】`);
    assert.equal(result.decision, 'FAIL');
    assert.ok(result.errors.some(item => item.code === 'WORKFLOW_GATE_IN_EXECUTION_PROMPT'));
    assert.ok(result.errors.some(item => item.code === 'INTERNAL_IDENTIFIER_IN_EXECUTION_PROMPT'));
  }
});

test('verified single-speaker sequence preserves exact states without inventing timecoded beats', () => {
  const prompt = '手持礼物。先低头，再看妈妈。结束仍持礼物。妈妈对外婆说：“收下吧。”生成4秒';
  const narration = { shots: [{ shotId: 'R04', physicalActions: ['先低头，再看妈妈。'], performancePlan: {
    trigger: '手持礼物。', startBehavior: '手持礼物。', primaryAction: '先低头，再看妈妈。', endBehavior: '结束仍持礼物。',
    dialoguePerformance: [{ speaker: 'mother', lineText: '收下吧。' }]
  } }] };
  const digest = value => createHash('sha256').update(value).digest('hex');
  const options = () => { const narrationText = JSON.stringify(narration); return {
    mode: 'verified_single_speaker_sequence', requestedDurationSeconds: 4,
    sourcePromptText: prompt, sourcePromptBinding: { id: 'source', status: 'locked', sha256: digest(prompt) },
    narrationText, narrationBinding: { id: 'narration', status: 'locked', sha256: digest(narrationText) }
  }; };
  assert.equal(lintSeedanceNarrativePerformance(prompt, options()).decision, 'PASS');
  assert.equal(lintSeedanceNarrativePerformance(prompt).decision, 'FAIL');
  for (const bad of [prompt.replace('收下吧。', '别买了。'), prompt.replace('结束仍持礼物。', ''), prompt.replace('生成4秒', '生成5秒'), `${prompt}0–2秒：停住。`]) {
    assert.equal(lintSeedanceNarrativePerformance(bad, options()).decision, 'FAIL');
  }
  const stale = options(); stale.sourcePromptBinding.sha256 = '0'.repeat(64);
  assert.equal(lintSeedanceNarrativePerformance(prompt, stale).decision, 'FAIL');
  narration.shots[0].performancePlan.dialoguePerformance.push({ speaker: 'grandma', lineText: '好。' });
  assert.ok(lintSeedanceNarrativePerformance(prompt, options()).errors.some(e => e.code === 'SEQUENCE_SINGLE_SPEAKER_REQUIRED'));
});


test('single spoken turn can include a silent visible listener without admitting complex or multi-speaker coverage', () => {
  const route = { shotId: 'R03', characterIds: ['mother', 'daughter'], signals: { complexBlocking: false, complexPhysicalAction: false } };
  const narration = { shots: [{ shotId: 'R03', performancePlan: { dialoguePerformance: [{ speaker: 'daughter', lineText: '外婆好臭！' }] } }] };
  assert.equal(hasSingleSpeakerSequenceCoverage([route], narration), true);
  for (const signals of [{ complexBlocking: true, complexPhysicalAction: false }, { complexBlocking: false, complexPhysicalAction: true }, {}]) {
    assert.equal(hasSingleSpeakerSequenceCoverage([{ ...route, signals }], narration), false);
  }
  assert.equal(hasSingleSpeakerSequenceCoverage([{ ...route, characterIds: ['mother'] }], narration), false);
  assert.equal(hasSingleSpeakerSequenceCoverage([route, route], narration), false);
  assert.equal(hasSingleSpeakerSequenceCoverage([{ ...route, shotId: 'other' }], narration), false);
  narration.shots[0].performancePlan.dialoguePerformance.push({ speaker: 'mother', lineText: '好。' });
  assert.equal(hasSingleSpeakerSequenceCoverage([route], narration), false);
});


test('natural color optics language and drape are not abstract emotions, while hollow acting remains rejected', () => {
  const context = '妈妈对外婆说：“请收下。”';
  for (const phrase of ['肤色自然', '自然肤色', '自然透视', '自然普通话', '自然的普通话', '布料被托着自然下垂', '自然日光', '光线明亮自然', '光照柔和自然', '自然皮肤质感', '句尾自然落下', '语调自然地上扬']) {
    const result = lintSeedanceNarrativePerformance(`${phrase}。${context}`);
    assert.equal(result.errors.some(error => error.code === 'ABSTRACT_EMOTION_WITHOUT_CARRIER'), false, phrase);
  }
  for (const phrase of ['自然聊天', '自然等待', '自然表演', '表现得自然', '肤色自然，但两个人自然聊天', '自然普通话，人物自然等待', '光线明亮自然，但人物自然表演', '自然皮肤质感，人物自然等待', '句尾自然落下，人物自然聊天', '光线让人物自然等待', '句尾自然表演']) {
    const result = lintSeedanceNarrativePerformance(`${phrase}。${context}`);
    assert.equal(result.errors.some(error => error.code === 'ABSTRACT_EMOTION_WITHOUT_CARRIER'), true, phrase);
  }
});

function simpleDialogueFixture() {
  const prompt = 'Emily先看镜子，再看Grace。Grace听完点头。Emily说：“Mom, what do you think?”Grace说：“Honey, you look gorgeous.”生成7秒';
  const speakers = ['emily', 'grace'];
  const narration = { shots: [{ shotId: 'SH01', physicalActions: ['Emily先看镜子，再看Grace。', 'Grace听完点头。'], performancePlan: {
    trigger: 'Emily看见镜中的裙子', startBehavior: '两人在镜前站定', primaryAction: 'Emily征询意见，Grace回答', endBehavior: 'Emily微笑',
    dialoguePerformance: ['Mom, what do you think?', 'Honey, you look gorgeous.'].map((lineText, i) => ({
      speaker: speakers[i], respondingCharacter: speakers[1 - i], lineText,
      triggerCue: i ? '听完Emily的问题' : '看见镜中的裙子', preSpeechState: '先看对方',
      visibleResponse: '对方听完后点头', voiceBreathPause: '正常音量，句间留气口', postSpeechState: '说完继续看对方'
    }))
  } }] };
  const digest = value => createHash('sha256').update(value).digest('hex');
  const options = () => {
    const narrationText = JSON.stringify(narration);
    return { mode: 'verified_simple_dialogue_sequence', requestedDurationSeconds: 7,
      sourcePromptText: prompt, sourcePromptBinding: { id: 'source', status: 'locked', sha256: digest(prompt) },
      narrationText, narrationBinding: { id: 'narration', status: 'locked', sha256: digest(narrationText) } };
  };
  const route = { shotId: 'SH01', characterIds: speakers, signals: { complexBlocking: false, complexPhysicalAction: false } };
  return { prompt, narration, options, route };
}

test('verified simple two-person exchange has exact authority and explicitly limited semantic evidence', () => {
  const f = simpleDialogueFixture();
  assert.equal(hasSimpleDialogueSequenceCoverage([f.route], f.narration), true);
  const result = lintSeedanceNarrativePerformance(f.prompt, f.options());
  assert.equal(result.decision, 'PASS');
  assert.equal(result.semanticReviewRequired, true);
  assert.equal(result.evidenceScope, 'byte_bindings_dialogue_timeline_and_state_completeness_only');
  assert.equal(lintSeedanceNarrativePerformance(f.prompt).decision, 'FAIL');
  for (const key of ['sourcePromptBinding', 'narrationBinding']) {
    const options = f.options(); options[key].sha256 = '0'.repeat(64);
    assert.equal(lintSeedanceNarrativePerformance(f.prompt, options).decision, 'FAIL');
    options[key].sha256 = f.options()[key].sha256; options[key].status = 'draft';
    assert.equal(lintSeedanceNarrativePerformance(f.prompt, options).decision, 'FAIL');
  }
});

for (const field of ['respondingCharacter', 'triggerCue', 'preSpeechState', 'visibleResponse', 'voiceBreathPause', 'postSpeechState']) {
  test(`verified simple exchange rejects missing ${field} in either spoken turn`, () => {
    for (const index of [0, 1]) {
      const f = simpleDialogueFixture(); delete f.narration.shots[0].performancePlan.dialoguePerformance[index][field];
      assert.equal(lintSeedanceNarrativePerformance(f.prompt, f.options()).decision, 'FAIL');
    }
  });
}

test('simple exchange routing rejects extra cast, shots, unowned speakers and complex action', () => {
  const f = simpleDialogueFixture();
  for (const route of [
    { ...f.route, characterIds: ['emily'] }, { ...f.route, characterIds: ['emily', 'other'] },
    { ...f.route, characterIds: ['emily', 'grace', 'other'] }, { ...f.route, shotId: 'other' },
    { ...f.route, signals: {} },
    { ...f.route, signals: { ...f.route.signals, complexBlocking: true } },
    { ...f.route, signals: { ...f.route.signals, complexPhysicalAction: true } }
  ]) assert.equal(hasSimpleDialogueSequenceCoverage([route], f.narration), false);
  assert.equal(hasSimpleDialogueSequenceCoverage([f.route, f.route], f.narration), false);
  f.narration.shots[0].performancePlan.dialoguePerformance[1].speaker = 'emily';
  assert.equal(hasSimpleDialogueSequenceCoverage([f.route], f.narration), false);
  assert.equal(lintSeedanceNarrativePerformance(f.prompt, f.options()).decision, 'FAIL');
});

test('simple exchange rejects changed dialogue, nonreciprocal response and partial time ranges', () => {
  const f = simpleDialogueFixture();
  for (const prompt of [f.prompt.replace('Honey, you look gorgeous.', 'Buy another dress.'), `${f.prompt}0–2秒：看镜子。`, `${f.prompt}0–3秒：看镜子。4–7秒：点头。`]) {
    assert.equal(lintSeedanceNarrativePerformance(prompt, f.options()).decision, 'FAIL');
  }
  f.narration.shots[0].performancePlan.dialoguePerformance[1].respondingCharacter = 'grace';
  assert.equal(lintSeedanceNarrativePerformance(f.prompt, f.options()).decision, 'FAIL');
});

test('simple exchange duration cannot match a suffix of a longer number', () => {
  const f = simpleDialogueFixture();
  for (const duration of ['17', '27', '7.5']) {
    assert.equal(lintSeedanceNarrativePerformance(f.prompt.replace('生成7秒', `生成${duration}秒`), f.options()).decision, 'FAIL', duration);
  }
});
