import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { initializeProject } from '../../src/services/project-service.js';
import { persistVideoIntake, intakeVideoRequest } from '../../src/services/video-intake-service.js';
import { setWorkflowProfile, getWorkflowProfileView, setAssetSelection } from '../../src/services/workflow-profile-service.js';
import { synchronizeDirectorInterviewForWorkflow, prepareDirectorInterview } from '../../src/services/director-interview-service.js';
import { determineNextActions } from '../../src/services/next-action-service.js';
import { readJson, writeJsonAtomic } from '../../src/storage/json-store.js';

const requestText = '制作8秒9:16单镜头单品视频，产品缓慢旋转，先生成首帧，再做视频。';
async function project(request = requestText, newProject = false) {
  const root = await mkdtemp(join(tmpdir(), 'simple-creation-'));
  const routeDecision = intakeVideoRequest({ requestText: request, requestKind: 'video_creation', inputs: [] }).routeDecision;
  await initializeProject(root, { projectId: 'SIMPLE-CREATION', workflowVersion: 2, ...(!newProject ? { routeDecision } : {}) });
  const intake = await persistVideoIntake(root, { requestText: request, requestKind: 'video_creation', inputs: [], newProject });
  return { root, intake };
}

test('intake recommends a selectable creative profile but never migrates a project automatically', async () => {
  const pure = intakeVideoRequest({ requestText, requestKind: 'video_creation', inputs: [] });
  assert.equal(pure.routeDecision.executionClass, 'creative_production');
  assert.equal(pure.workflowRecommendation.id, 'simple_creation');
  const { root } = await project();
  const before = await readJson(join(root, 'project-state.json'));
  assert.equal(before.workflowProfile, undefined);
  const view = await getWorkflowProfileView(root);
  assert.equal(view.profiles.find(item => item.id === 'simple_creation').available, true);
  await setWorkflowProfile(root, { id: 'simple_creation' });
  const interview = await synchronizeDirectorInterviewForWorkflow(root);
  assert.equal(interview.status, 'complete');
  assert.deepEqual(interview.questions, []);
  assert.equal(interview.directorInputContract.planningMode, 'compact_single_shot');
  assert.equal(interview.directorInputContract.executionScope.paidGenerationAuthorized, false);
  const after = await readJson(join(root, 'project-state.json'));
  assert.deepEqual(after.artifacts, before.artifacts);
  assert.equal(after.directionRevision.status, 'confirmed');
  const next = await determineNextActions(root);
  assert.equal(next.actions[0].id, 'prepare_creative_brief');
  assert.equal(next.actions[0].planningMode, 'compact_single_shot');
  assert.deepEqual(next.actions[0].limits, { shots: 1, segments: 1, durationMaxSec: 15 });
});

test('resume preserves the completed compact interview and does not repeat narrative questions', async () => {
  const { root, intake } = await project();
  await setWorkflowProfile(root, { id: 'simple_creation' });
  const first = await synchronizeDirectorInterviewForWorkflow(root);
  const resumed = await prepareDirectorInterview(root, { projectId: 'SIMPLE-CREATION', requestText, routeDecision: intake.routeDecision });
  assert.equal(resumed.updatedAt, first.updatedAt);
  assert.equal(resumed.status, 'complete');
  assert.deepEqual((await getWorkflowProfileView(root)).assetDefaults.recommended, []);
  await setAssetSelection(root, { selected: ['first_frame'] });
  await assert.rejects(setAssetSelection(root, { selected: ['character_board'] }), /升级/);
});

test('an apparently simple task with depth or multiple people cannot select the short route', async () => {
  const { root } = await project(requestText + '采用深度控制并安排多人。');
  const view = await getWorkflowProfileView(root);
  assert.equal(view.profiles.find(item => item.id === 'simple_creation').available, false);
  await assert.rejects(setWorkflowProfile(root, { id: 'simple_creation' }), /升级/);
  assert.equal((await readJson(join(root, 'project-state.json'))).workflowProfile, undefined);
});


test('first unconfigured intake selects the short route while reopening an old project does not migrate it', async () => {
  const { root, intake } = await project('做产品缓慢旋转的视频，先生成首帧。', true);
  assert.equal(intake.directorInterview.status, 'complete');
  const state = await readJson(join(root, 'project-state.json'));
  assert.equal(state.workflowProfile.id, 'simple_creation');
  assert.equal(state.routeDecision.executionClass, 'creative_production');
  assert.equal(intake.directorInterview.directorInputContract.unknowns.some(item => item.id === 'suggested_durationSeconds' && item.status === 'director_recommendation'), true);
  const old = await project('做产品缓慢旋转的视频，先生成首帧。');
  await persistVideoIntake(old.root, { requestText: '做产品缓慢旋转的视频，先生成首帧。', requestKind: 'video_creation', inputs: [], newProject: true });
  assert.equal((await readJson(join(old.root, 'project-state.json'))).workflowProfile, undefined);
});


test('a known complex answer prevents a short-route switch before state is changed', async () => {
  const { root } = await project();
  const path = join(root, 'brief', 'director-interview-v1.json');
  const interview = await readJson(path);
  interview.questions[0].answer = 'Two people; 多人对白及反转。';
  await writeJsonAtomic(path, interview);
  await assert.rejects(setWorkflowProfile(root, { id: 'simple_creation' }), /升级/);
  assert.equal((await readJson(join(root, 'project-state.json'))).workflowProfile, undefined);
});
