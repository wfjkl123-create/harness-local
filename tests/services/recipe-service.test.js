import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { cp, mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { persistVideoIntake } from '../../src/services/video-intake-service.js';
import { initializeProject } from '../../src/services/project-service.js';
import { readJson } from '../../src/storage/json-store.js';
import {
  DEFAULT_KNOWLEDGE_ROOT,
  assertRecipe,
  classifyRequest,
  loadRecipes,
  matchRecipes,
  promoteRecipe
} from '../../src/services/recipe-service.js';

async function isolatedKnowledge() {
  const root = await mkdtemp(join(tmpdir(), 'recipe-knowledge-'));
  await cp(join(DEFAULT_KNOWLEDGE_ROOT, 'recipes'), join(root, 'recipes'), { recursive: true });
  await cp(join(DEFAULT_KNOWLEDGE_ROOT, 'profile'), join(root, 'profile'), { recursive: true });
  return root;
}

test('shipped recipe cards are valid, 480p, and cover KOC, depth and original talking-head routes', async () => {
  const recipes = await loadRecipes();
  const routes = new Set(recipes.flatMap(recipe => recipe.match.routes));
  for (const route of ['koc_remake', 'depth_remake', 'original_talking_head']) assert.ok(routes.has(route), route);
  for (const recipe of recipes) assert.equal(recipe.defaults.resolution, '480p', recipe.id);
});

test('recipe cards cannot raise resolution above 480p', () => {
  assert.throws(() => assertRecipe({
    schemaVersion: 1, id: 'bad-recipe', title: 'x', status: 'backfilled_unverified',
    match: { routes: ['koc_remake'], categories: [], hooks: [] },
    defaults: { resolution: '720p' }, interviewDefaults: {}, diffQuestions: [], knownPitfalls: [], provenance: { projects: [] }
  }), /480p/);
});

test('classification routes by category x route x hook and only route-compatible recipes match', async () => {
  const recipes = await loadRecipes();
  const koc = classifyRequest({ requestText: '用KOC复刻这条塑身衣口播', routeDecision: { referenceRoleStatus: 'authority' } });
  assert.deepEqual([koc.route, koc.categories, koc.hooks], ['koc_remake', ['shapewear'], ['talking_head']]);
  assert.equal(matchRecipes(koc, recipes).best.recipeId, 'underwear-koc-remake');

  const unknownRoute = classifyRequest({ requestText: '做一条咖啡品牌的动画故事片' });
  assert.equal(matchRecipes(unknownRoute, recipes).best, null);
});

test('new isolated project hits a recipe at intake and gets a prefilled brief that only asks diff questions', async () => {
  const knowledgeRoot = await isolatedKnowledge();
  const root = await mkdtemp(join(tmpdir(), 'recipe-intake-'));
  await initializeProject(root, { projectId: 'RECIPE-INTAKE-001', workflowVersion: 2 });

  const requestText = '做一条塑身衣手持第一视角口播，85岁奶奶揭示年龄反差，用于抖音千川投放，只参考风格不复刻原片。';
  const result = await persistVideoIntake(root, { requestText, inputs: [] }, { knowledgeRoot });
  const prefill = await readJson(join(root, 'brief', 'recipe-prefill-v1.json'));

  assert.deepEqual(result.recipePrefill, prefill);
  assert.equal(prefill.authority, 'advisory_until_user_confirms');
  assert.equal(prefill.match.recipeId, 'shapewear-original-talking-head');
  assert.equal(prefill.parameters.resolution.value, '480p');
  assert.equal(prefill.parameters.generateAudio.value, true);

  const interviewIds = result.directorInterview.questions.map(question => question.id);
  const covered = prefill.proposedAnswers.map(item => item.questionId);
  const asked = prefill.diffQuestions.map(item => item.id);
  assert.ok(covered.length > 0, 'recipe should cover at least one interview question');
  assert.deepEqual([...covered, ...asked.filter(id => interviewIds.includes(id))].sort(), [...interviewIds].sort());
  assert.ok(!asked.includes('persona'), 'persona is answered in the request (85岁奶奶) and must not be re-asked');
  assert.ok(asked.includes('product_name'));

  // The prefill is advisory: the director interview gate is not marked complete by it.
  const interview = await readJson(join(root, 'brief', 'director-interview-v1.json'));
  assert.notEqual(interview.status, 'complete');
});

test('intake still succeeds when the recipe knowledge is broken', async () => {
  const knowledgeRoot = await isolatedKnowledge();
  await writeFile(join(knowledgeRoot, 'recipes', 'broken.json'), '{"schemaVersion":1}');
  const root = await mkdtemp(join(tmpdir(), 'recipe-broken-'));
  await initializeProject(root, { projectId: 'RECIPE-BROKEN-001', workflowVersion: 2 });
  const result = await persistVideoIntake(root, { requestText: '做一条塑身衣手持口播 AI 视频，只参考风格不复刻原片', inputs: [] }, { knowledgeRoot });
  assert.equal(result.persisted, true);
  assert.equal(result.recipePrefill.status, 'unavailable');
});

test('recipe promote requires an approved human Gate 5 review and records it as provenance', async () => {
  const knowledgeRoot = await isolatedKnowledge();
  const root = await mkdtemp(join(tmpdir(), 'recipe-promote-'));
  await initializeProject(root, { projectId: 'RECIPE-PROMOTE-001', workflowVersion: 2 });
  const draft = JSON.parse(await readFile(join(knowledgeRoot, 'recipes', 'underwear-koc-remake.json'), 'utf8'));

  await assert.rejects(() => promoteRecipe(root, { recipeId: 'koc-promoted', draft }, { knowledgeRoot }), /Gate 5/);

  await mkdir(join(root, 'reviews'), { recursive: true });
  await writeFile(join(root, 'reviews', 'review-machine.json'), JSON.stringify({ id: 'review-machine', kind: 'quality_review', actor: 'system', decision: 'approved' }));
  await assert.rejects(() => promoteRecipe(root, { recipeId: 'koc-promoted', draft }, { knowledgeRoot }), /Gate 5/);

  await writeFile(join(root, 'reviews', 'review-gate5.json'), JSON.stringify({ id: 'review-gate5', kind: 'quality_review', actor: 'human', decision: 'approved' }));
  const promoted = await promoteRecipe(root, { recipeId: 'koc-promoted', draft }, { knowledgeRoot });
  assert.equal(promoted.recipe.status, 'gate5_verified');
  assert.deepEqual(promoted.recipe.provenance.gate5ReviewIds, ['review-gate5']);
  assert.ok(promoted.recipe.provenance.projects.includes('RECIPE-PROMOTE-001'));

  await assert.rejects(() => promoteRecipe(root, { recipeId: 'koc-promoted', draft }, { knowledgeRoot }), /already exists/);
  const recipes = await loadRecipes(knowledgeRoot);
  assert.ok(recipes.some(recipe => recipe.id === 'koc-promoted' && recipe.status === 'gate5_verified'));
});
