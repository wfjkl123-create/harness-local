import test from 'node:test';
import assert from 'node:assert/strict';
import { assessSimpleCreation, simpleCreationPlanViolation } from '../../src/domain/simple-creation.js';
import { recommendWorkflowProfile, assetDefaultsForProfile, humanGatesForProfile } from '../../src/domain/workflow-profile.js';

const request = '制作8秒9:16单镜头单品视频，产品缓慢旋转，先生成首帧，再做视频。';

test('a bounded new-image creative task is eligible without becoming mechanical or approving paid work', () => {
  const scope = assessSimpleCreation({ requestText: request });
  assert.equal(scope.eligible, true);
  assert.equal(scope.allowsImageGeneration, true);
  assert.equal(scope.paidGenerationAuthorized, false);
  assert.equal(recommendWorkflowProfile({ requestText: request }).id, 'simple_creation');
  assert.deepEqual(humanGatesForProfile('simple_creation'), [1, 2, 3, 4, 5]);
  assert.deepEqual(assetDefaultsForProfile('simple_creation', { requestText: request }).recommended, []);
});

test('simple wording cannot hide missing scope or complex control requirements', () => {
  for (const value of [
    '做一个简单视频', request.replace('8秒', '30秒'), request.replace('8秒', '8到12秒'),
    request.replace('单镜头', '多镜头'), request.replace('单品', '两个人'),
    request + '采用深度控制', request + '跨段连续性', request + '换脸', request + '复杂穿戴动作'
  ]) assert.equal(assessSimpleCreation({ requestText: value }).eligible, false, value);
  for (const referenceRoleStatus of ['authority', 'inspiration', 'awaiting_reference_role']) {
    assert.equal(assessSimpleCreation({ requestText: request, referenceRoleStatus }).eligible, false);
  }
  assert.equal(assessSimpleCreation({ requestText: request + '不要多人对话，不需要深度控制。' }).eligible, true);
});

test('compact plan must stay one short shot with visible dependencies', () => {
  const plan = { targetDurationSec: 8, characters: [], videoSegments: [{ sceneIds: ['white-studio'] }], shotPlanning: { mode: 'shotlist', shots: [{}] }, assetPlan: [{ assetType: 'first_frame_state', decision: 'required' }] };
  assert.equal(simpleCreationPlanViolation(plan, { durationSeconds: 8 }), null);
  assert.match(simpleCreationPlanViolation({ ...plan, videoSegments: [{}, {}] }), /生成段/);
  assert.match(simpleCreationPlanViolation({ ...plan, characters: [{}, {}] }), /多人/);
  assert.match(simpleCreationPlanViolation({ ...plan, shotPlanning: { mode: 'shotlist', shots: [{}, {}] } }), /多镜头/);
  assert.match(simpleCreationPlanViolation({ ...plan, assetPlan: [{ assetType: 'depth_video_reference', decision: 'required' }] }), /升级/);
  assert.equal(simpleCreationPlanViolation({ ...plan, assetPlan: [{ assetType: 'character_board', decision: 'skipped' }] }), null);
});


test('explicit Chinese or English durations are never replaced by a short default', () => {
  for (const duration of ['三十秒', '30s', '30 sec', '30 seconds', '十六秒', '几秒', '八到十二秒', '一分半', '十五秒半', '十五秒以上']) {
    assert.equal(assessSimpleCreation({ requestText: `制作${duration}单品缓慢旋转展示视频` }).eligible, false, duration);
  }
  for (const [duration, seconds] of [['十五秒', 15], ['八秒', 8], ['8s', 8], ['12 sec', 12], ['十秒半', 10.5]]) {
    const scope = assessSimpleCreation({ requestText: `制作${duration}单品缓慢旋转视频` });
    assert.equal(scope.eligible, true, duration);
    assert.equal(scope.durationSeconds, seconds, duration);
  }
});

test('explicit connected people and couples escalate rather than pretending one subject', () => {
  for (const subjects of ['一位女士和丈夫', '一位男士与妻子', '阿姨跟伴侣', '一对夫妻', '两名女士']) {
    assert.equal(assessSimpleCreation({ requestText: `制作8秒${subjects}一起展示产品的视频` }).eligible, false, subjects);
  }
});
