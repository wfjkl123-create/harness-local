import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  answerDirectorInterview,
  directorInterviewSummary,
  getDirectorInterview,
  planDirectorQuestions,
  prepareDirectorInterview,
  synchronizeDirectorInterviewForWorkflow
} from '../../src/services/director-interview-service.js';
import { readJson, writeJsonAtomic } from '../../src/storage/json-store.js';
import { initializeProject } from '../../src/services/project-service.js';
import { setRemakeControlSelection, setWorkflowProfile } from '../../src/services/workflow-profile-service.js';

function route(referenceRoleStatus = 'not_applicable') {
  return {
    policyVersion: 'ingress-route-v1',
    harnessRequired: true,
    reason: referenceRoleStatus === 'not_applicable' ? 'video_creation_intent' : 'video_input_and_creation_intent',
    referenceRoleStatus,
    inputTypes: ['video'],
    sourceVideoIds: referenceRoleStatus === 'not_applicable' ? [] : ['reference-video-001']
  };
}

const answers = Object.freeze({
  story_core: '妈妈在犹豫时收到孩子的画，第一次决定真正开始自己的项目。',
  audience_feeling: '害怕也可以往前走一步，不必等到完全准备好。',
  ending_picture: '她按下提交按钮，然后牵着孩子出门；不要突然变成成功人士。'
});

test('director question plan stays within five high-impact questions and adapts to route role', () => {
  const original = planDirectorQuestions({ requestText: '创作一条 AI 产品视频', routeDecision: route() });
  assert.equal(original.questions.length, 3);
  assert.deepEqual(original.questions.map(item => item.id), ['story_core', 'audience_feeling', 'ending_picture']);

  const inspiration = planDirectorQuestions({ requestText: '参考原片氛围创作视频', routeDecision: route('inspiration') });
  assert.equal(inspiration.questions.at(-1).id, 'inspiration_boundary');

  const authority = planDirectorQuestions({ requestText: '复刻原片并换产品', routeDecision: route('authority') });
  assert.equal(authority.questions.at(-1).id, 'source_authority_control');
  assert.match(authority.questions.at(-1).prompt, /分镜图、深度视频、原视频.*KOC/);

  const alreadyDetailed = planDirectorQuestions({
    requestText: '最终交付15秒9:16竖屏成片，验收标准是观众相信产品有效。受众是抖音精致妈妈，用于广告投放。痛点冲突由产品解决，禁止夸张。开头看见不适，中段完成调节，结尾自然活动。',
    routeDecision: route()
  });
  assert.deepEqual(alreadyDetailed.questions.map(item => item.id), ['direction_confirmation']);
});

test('prepared interview is recoverable and explicitly records that no model ran', async () => {
  const root = await mkdtemp(join(tmpdir(), 'director-interview-'));
  const first = await prepareDirectorInterview(root, {
    projectId: 'DIRECTOR-001',
    requestText: '创作一条 AI 产品视频',
    routeDecision: route()
  }, { now: () => '2026-08-19T01:00:00.000Z' });

  assert.equal(first.status, 'awaiting_answers');
  assert.equal(first.modelCallExecuted, false);
  assert.equal(first.questions.length, 3);
  assert.equal((await getDirectorInterview(root)).inputFingerprint, first.inputFingerprint);
  assert.equal((await readJson(join(root, 'brief', 'director-intake-v1.json'))).requestText, '创作一条 AI 产品视频');
  assert.equal((await readJson(join(root, 'brief', 'director-interview-v1.json'))).status, 'awaiting_answers');

  const repeated = await prepareDirectorInterview(root, {
    projectId: 'DIRECTOR-001', requestText: '创作一条 AI 产品视频', routeDecision: route()
  }, { now: () => '2026-08-19T02:00:00.000Z' });
  assert.equal(repeated.updatedAt, '2026-08-19T01:00:00.000Z');
});

test('simple remake completes Gate 0, rejects a silent narrative switch, and can inspect a legacy narrative state', async () => {
  const root = await mkdtemp(join(tmpdir(), 'director-interview-simple-remake-'));
  await initializeProject(root, { projectId: 'REMAKE-001', routeDecision: route('authority') });
  await prepareDirectorInterview(root, {
    projectId: 'REMAKE-001',
    requestText: '复刻原片 0 到 190 秒，只把手上的商品替换为灰色 069 收腹裤。',
    routeDecision: route('authority')
  }, { now: () => '2026-08-27T01:00:00.000Z' });
  await setWorkflowProfile(root, { id: 'simple_remake', selectedBy: 'user' });
  await setRemakeControlSelection(root, { selectedModes: ['native_source'] });

  const completed = await synchronizeDirectorInterviewForWorkflow(root, { now: () => '2026-08-27T01:01:00.000Z' });
  assert.equal(completed.status, 'complete');
  assert.equal(completed.method, 'deterministic_simple_remake_intake');
  assert.equal(completed.questions.length, 0);
  assert.equal(completed.directorInputContract.mustAnswerNow.length, 0);
  assert.match(completed.gate1DraftTask.constraints.join('\n'), /Do not invent a new story/);

  await assert.rejects(() => setWorkflowProfile(root, { id: 'narrative', selectedBy: 'user' }), /保留原片/);
  // Historical files remain readable; this fixture deliberately represents
  // the conflicting combination that the current mutation API now rejects.
  const legacyState = await readJson(join(root, 'project-state.json'));
  legacyState.workflowProfile = { ...legacyState.workflowProfile, id: 'narrative' };
  await writeJsonAtomic(join(root, 'project-state.json'), legacyState);
  const restored = await synchronizeDirectorInterviewForWorkflow(root, { now: () => '2026-08-27T01:02:00.000Z' });
  assert.equal(restored.status, 'awaiting_answers');
  assert.equal(restored.method, 'deterministic_gap_and_route_aware_questions');
  assert.ok(restored.questions.length > 0);
});

test('all required answers produce a versioned Gate 1 draft task contract without generating the brief', async () => {
  const root = await mkdtemp(join(tmpdir(), 'director-interview-complete-'));
  await prepareDirectorInterview(root, {
    projectId: 'DIRECTOR-002', requestText: '创作一条 AI 产品视频', routeDecision: route()
  }, { now: () => '2026-08-19T01:00:00.000Z' });

  await assert.rejects(
    answerDirectorInterview(root, { answers: { ...answers, ending_picture: '' }, routeDecision: route() }),
    /answers\.ending_picture must be a non-empty string/
  );

  const completed = await answerDirectorInterview(root, {
    answers,
    routeDecision: route()
  }, { now: () => '2026-08-19T03:00:00.000Z' });
  assert.equal(completed.status, 'complete');
  assert.equal(completed.directorInputContract.mustAnswerNow.length, 0);
  assert.equal(completed.directorInputContract.confirmedFacts.length, 3);
  assert.equal(completed.gate1DraftTask.status, 'ready_for_director_engine');
  assert.equal(completed.gate1DraftTask.modelCallExecuted, false);
  assert.equal(completed.gate1DraftTask.outputContract.artifactType, 'creative_brief');
  assert.equal(completed.gate1DraftTask.outputContract.requiresHumanGate, true);
  assert.equal(directorInterviewSummary(completed).answeredCount, 3);

  const repeated = await answerDirectorInterview(root, {
    answers,
    routeDecision: route()
  }, { now: () => '2026-08-19T04:00:00.000Z' });
  assert.equal(repeated.updatedAt, '2026-08-19T03:00:00.000Z');
});

test('answering a stale interview after the Gate 0 route changes is rejected', async () => {
  const root = await mkdtemp(join(tmpdir(), 'director-interview-stale-'));
  await prepareDirectorInterview(root, {
    projectId: 'DIRECTOR-003', requestText: '创作一条 AI 产品视频', routeDecision: route()
  });

  await assert.rejects(
    answerDirectorInterview(root, { answers, routeDecision: route('inspiration') }),
    /interview is stale/
  );
});

const explicitRequest = '最终交付15秒9:16竖屏成片，验收标准：1.开场状态清楚；2.接触变化可见；3.终态稳定，观众相信产品有效。暂不付费生成。受众是抖音精致妈妈，用于广告投放。痛点冲突由产品解决，禁止夸张。开头看见不适，中段完成调节，结尾自然活动。最高优先级是变化过程可见。';

test('zero suggested questions require evidence review and never auto-confirm the direction', async () => {
  const root = await mkdtemp(join(tmpdir(), 'director-interview-evidence-'));
  await initializeProject(root, { projectId: 'EVIDENCE-001', routeDecision: route() });
  const prepared = await prepareDirectorInterview(root, {
    projectId: 'EVIDENCE-001', requestText: explicitRequest, routeDecision: route()
  });
  assert.equal(prepared.status, 'awaiting_answers');
  assert.equal(prepared.evidenceReviewRequired, true);
  assert.deepEqual(prepared.questions, []);
  assert.equal(prepared.directorInputContract, null);
  assert.equal(prepared.gate1DraftTask, null);
  assert.equal((await readJson(join(root, 'project-state.json'))).directionRevision.status, 'awaiting_answers');
  const completed = await answerDirectorInterview(root, { answers: {}, routeDecision: route() });
  assert.deepEqual(completed.directorInputContract.confirmedFacts, [
    { id: 'user_request', statement: explicitRequest, source: 'user_intake_request' }
  ]);
  assert.equal(completed.gate1DraftTask.outputContract.requiresHumanGate, true);
  assert.equal(prepared.modelCallExecuted, false);
  const state = await readJson(join(root, 'project-state.json'));
  assert.equal(state.directionRevision.status, 'confirmed');
  assert.equal(state.directionRevision.interviewInputFingerprint, prepared.inputFingerprint);
  assert.equal(state.directionRevision.routeFingerprint, prepared.routeFingerprint);
  const repeated = await prepareDirectorInterview(root, {
    projectId: 'EVIDENCE-001', requestText: explicitRequest, routeDecision: route()
  });
  assert.deepEqual(repeated, completed);
  await assert.rejects(answerDirectorInterview(root, { answers: {}, routeDecision: route('authority') }), /interview is stale/);
});

test('explicit native source and KOC selections are recognized but rejected or undecided options are not', () => {
  for (const selection of ['使用原视频控制', '采用KOC复刻']) {
    const planned = planDirectorQuestions({
      requestText: `${explicitRequest}保留原声，只替换人物。${selection}。`, routeDecision: route('authority')
    });
    assert.ok(!planned.questions.some(item => item.id === 'source_authority_control'));
    assert.ok(!planned.questions.some(item => item.id === 'direction_confirmation'));
  }
  for (const selection of ['不要KOC复刻', '使用原视频还是KOC复刻', '使用原视频或分镜图', '原视频只作分析']) {
    const planned = planDirectorQuestions({
      requestText: `${explicitRequest}保留原声，只替换人物。${selection}。`, routeDecision: route('authority')
    });
    assert.ok(planned.questions.some(item => item.id === 'source_authority_control'), selection);
  }
});

test('story and priority alone do not silently confirm missing delivery specifications', () => {
  const planned = planDirectorQuestions({
    requestText: '开头妈妈不敢开始，中段决定行动。希望观众相信勇气。结尾她完成提交。最高优先级是保留孩子的鼓励。',
    routeDecision: route()
  });
  assert.deepEqual(planned.questions.map(item => item.id), ['outcome_and_acceptance', 'audience_and_use', 'production_constraints']);
});


test('KOC recognition still requires an explicit first-frame policy', () => {
  const requestText = `${explicitRequest}保留原声，只替换人物。采用KOC复刻。`;
  const pending = planDirectorQuestions({ requestText, routeDecision: route('authority') });
  assert.deepEqual(pending.questions.map(item => item.id), ['koc_first_frame_policy']);
  const decided = planDirectorQuestions({ requestText: `${requestText}不需要首帧。`, routeDecision: route('authority') });
  assert.deepEqual(decided.questions, []);
});


test('unresolved statements cannot acquire automatic intake completion', () => {
  for (const requestText of [explicitRequest.replace('最高优先级是变化过程可见', '最高优先级未确定'), explicitRequest.replace('15秒', '时长待定')]) {
    assert.ok(planDirectorQuestions({ requestText, routeDecision: route() }).questions.length > 0);
  }
});


test('complete changed request cannot replace a confirmed scope through interview preparation', async () => {
  const root = await mkdtemp(join(tmpdir(), 'director-interview-scope-'));
  await initializeProject(root, { projectId: 'SCOPE-001', routeDecision: route() });
  const input = { projectId: 'SCOPE-001', requestText: explicitRequest, routeDecision: route() };
  await prepareDirectorInterview(root, input);
  await answerDirectorInterview(root, { answers: {}, routeDecision: route() });
  const before = await readJson(join(root, 'project-state.json'));
  await assert.rejects(prepareDirectorInterview(root, { ...input, requestText: explicitRequest.replace('15秒', '30秒') }), /explicit scope revision confirmation/);
  await assert.rejects(prepareDirectorInterview(root, { ...input, routeDecision: route('authority') }), /persisted project and route/);
  assert.deepEqual(await readJson(join(root, 'project-state.json')), before);
  assert.equal((await getDirectorInterview(root)).requestText, explicitRequest);
});

test('generic acceptance and missing cost evidence cannot complete a keyword-rich intake', () => {
  const requestText = explicitRequest.replace('验收标准：1.开场状态清楚；2.接触变化可见；3.终态稳定，观众相信产品有效', '验收标准是观众相信产品有效').replace('暂不付费生成。', '');
  const result = planDirectorQuestions({ requestText, routeDecision: route() });
  assert.deepEqual(result.questions.map(item => item.id), ['observable_acceptance', 'cost_boundary']);
});


test('uncertain control and policy statements retain real questions', () => {
  const base = `${explicitRequest}保留原声，只替换人物。`;
  for (const part of ['考虑KOC复刻。', '采用KOC复刻？', '不要KOC复刻，使用原视频控制。']) {
    const result = planDirectorQuestions({ requestText: `${base}${part}`, routeDecision: route('authority') });
    assert.ok(!result.questions.some(item => item.id === 'koc_first_frame_policy'));
    if (!part.includes('使用原视频控制')) assert.ok(result.questions.some(item => item.id === 'source_authority_control'));
  }
  for (const part of ['每段需要原声。', '不是不需要首帧。', '不需要首帧？']) {
    const result = planDirectorQuestions({ requestText: `${base}采用KOC复刻。${part}`, routeDecision: route('authority') });
    assert.ok(result.questions.some(item => item.id === 'koc_first_frame_policy'));
  }
  for (const requestText of [explicitRequest.replace('15秒', '15秒或30秒'), explicitRequest.replace('9:16', '9:16还是16:9')]) {
    assert.ok(planDirectorQuestions({ requestText, routeDecision: route() }).questions.some(item => item.id === 'production_constraints'));
  }
});
