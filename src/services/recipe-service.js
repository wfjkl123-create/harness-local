import { createHash } from 'node:crypto';
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readJson, writeJsonAtomic } from '../storage/json-store.js';
import { withProjectLock } from '../storage/project-lock.js';

export const DEFAULT_KNOWLEDGE_ROOT = fileURLToPath(new URL('../../knowledge/', import.meta.url));
export const RECIPE_PREFILL_PATH = 'brief/recipe-prefill-v1.json';

const ROUTES = ['koc_remake', 'depth_remake', 'storyboard_remake', 'source_modification', 'original_talking_head', 'original_creative'];
const RECIPE_STATUSES = ['backfilled_unverified', 'gate5_verified'];

const CATEGORY_PATTERNS = Object.freeze({
  shapewear: /(?:塑身|塑形|收腹|体雕|束腰|shapewear)/i,
  briefs: /(?:内裤|三角裤|平角裤|briefs)/i,
  bra: /(?:文胸|胸罩|聚拢|无钢圈|\bbra\b)/i,
  underwear: /内衣/
});
const HOOK_PATTERNS = Object.freeze({
  age_reveal: /(?:\d{2}\s*岁|年龄|奶奶)/,
  contrast_before_after: /(?:对比|反差|前后|before)/i,
  problem_question: /(?:痛点|为什么|是不是|你有没有)/,
  pov_first_person: /(?:第一视角|POV|手持)/i,
  talking_head: /(?:口播|讲解|说话主角)/,
  price_anchor: /(?:价格|划算|\d+\s*元)/
});

function sha256(value) {
  return createHash('sha256').update(value).digest('hex');
}

async function listJson(directory) {
  const entries = await readdir(directory, { withFileTypes: true }).catch(error => {
    if (error.code === 'ENOENT') return [];
    throw error;
  });
  // AppleDouble files (._*) appear on exFAT volumes and are not recipe data.
  return entries
    .filter(entry => entry.isFile() && entry.name.endsWith('.json') && !entry.name.startsWith('._') && !entry.name.endsWith('.schema.json'))
    .map(entry => join(directory, entry.name))
    .sort();
}

export function assertRecipe(recipe) {
  if (recipe?.schemaVersion !== 1) throw new TypeError('recipe schemaVersion must be 1');
  if (typeof recipe.id !== 'string' || !/^[a-z0-9][a-z0-9-]{2,95}$/.test(recipe.id)) throw new TypeError('recipe id must be a lowercase slug');
  if (typeof recipe.title !== 'string' || recipe.title.trim() === '') throw new TypeError(`recipe ${recipe.id} title is required`);
  if (!RECIPE_STATUSES.includes(recipe.status)) throw new TypeError(`recipe ${recipe.id} status must be one of ${RECIPE_STATUSES.join(', ')}`);
  const routes = recipe.match?.routes;
  if (!Array.isArray(routes) || routes.length === 0 || routes.some(route => !ROUTES.includes(route))) {
    throw new TypeError(`recipe ${recipe.id} match.routes must use known routes`);
  }
  if (!Array.isArray(recipe.match.categories) || !Array.isArray(recipe.match.hooks)) throw new TypeError(`recipe ${recipe.id} match.categories and match.hooks must be arrays`);
  if (typeof recipe.defaults !== 'object' || recipe.defaults === null) throw new TypeError(`recipe ${recipe.id} defaults is required`);
  // A recipe can never raise the project-wide 480p default; higher resolution needs a per-node user request.
  if (recipe.defaults.resolution !== undefined && recipe.defaults.resolution !== '480p') {
    throw new TypeError(`recipe ${recipe.id} defaults.resolution must be 480p`);
  }
  if (typeof recipe.interviewDefaults !== 'object' || recipe.interviewDefaults === null) throw new TypeError(`recipe ${recipe.id} interviewDefaults is required`);
  if (!Array.isArray(recipe.diffQuestions) || recipe.diffQuestions.some(item => typeof item?.id !== 'string' || typeof item.prompt !== 'string')) {
    throw new TypeError(`recipe ${recipe.id} diffQuestions must have id and prompt`);
  }
  if (!Array.isArray(recipe.knownPitfalls)) throw new TypeError(`recipe ${recipe.id} knownPitfalls must be an array`);
  if (!Array.isArray(recipe.provenance?.projects)) throw new TypeError(`recipe ${recipe.id} provenance.projects must be an array`);
  if (recipe.status === 'gate5_verified' && !(recipe.provenance.gate5ReviewIds?.length > 0)) {
    throw new TypeError(`recipe ${recipe.id} gate5_verified requires provenance.gate5ReviewIds`);
  }
  return recipe;
}

export async function loadRecipes(knowledgeRoot = DEFAULT_KNOWLEDGE_ROOT) {
  const recipes = [];
  for (const path of await listJson(join(knowledgeRoot, 'recipes'))) recipes.push(assertRecipe(await readJson(path)));
  return recipes;
}

async function loadPreferences(knowledgeRoot) {
  return readJson(join(knowledgeRoot, 'profile', 'user-preferences.json')).catch(error => {
    if (error.code === 'ENOENT') return null;
    throw error;
  });
}

async function loadProducts(knowledgeRoot) {
  const products = [];
  for (const path of await listJson(join(knowledgeRoot, 'profile', 'products'))) products.push(await readJson(path));
  return products;
}

export function classifyRequest({ requestText, routeDecision = {}, referenceWorkflow = null }) {
  const request = String(requestText ?? '');
  const authority = routeDecision.referenceRoleStatus === 'authority' || referenceWorkflow?.sourceRole === 'authority';
  let route = 'original_creative';
  if (/KOC/i.test(request)) route = 'koc_remake';
  else if (/深度(?:图|视频|控制)/.test(request)) route = 'depth_remake';
  else if (authority && /分镜图/.test(request)) route = 'storyboard_remake';
  else if (authority) route = 'source_modification';
  else if (/(?:口播|第一视角|手持)/.test(request)) route = 'original_talking_head';
  const categories = Object.entries(CATEGORY_PATTERNS).filter(([, pattern]) => pattern.test(request)).map(([id]) => id);
  const hooks = Object.entries(HOOK_PATTERNS).filter(([, pattern]) => pattern.test(request)).map(([id]) => id);
  return Object.freeze({ route, categories, hooks, method: 'deterministic_keyword_v1' });
}

export function matchRecipes(classification, recipes) {
  const scored = recipes
    .filter(recipe => recipe.match.routes.includes(classification.route))
    .map(recipe => {
      const categoryHits = classification.categories.filter(item => recipe.match.categories.includes(item));
      const hookHits = classification.hooks.filter(item => recipe.match.hooks.includes(item));
      return {
        recipeId: recipe.id,
        status: recipe.status,
        score: 3 + (categoryHits.length > 0 ? 2 : 0) + hookHits.length,
        matchedOn: { route: classification.route, categories: categoryHits, hooks: hookHits }
      };
    })
    .sort((a, b) => b.score - a.score
      || Number(b.status === 'gate5_verified') - Number(a.status === 'gate5_verified')
      || a.recipeId.localeCompare(b.recipeId));
  return { best: scored[0] ?? null, alternates: scored.slice(1, 3) };
}

function satisfied(pattern, request) {
  if (typeof pattern !== 'string' || pattern === '') return false;
  try {
    return new RegExp(pattern, 'i').test(request);
  } catch {
    return false;
  }
}

export function buildRecipePrefill({ projectId, requestText, classification, match, recipe, preferences, products, interviewQuestions, now }) {
  const request = String(requestText);
  const parameters = {};
  for (const [key, value] of Object.entries(preferences?.production ?? {})) parameters[key] = { value, source: 'user_preferences' };
  for (const [key, value] of Object.entries(recipe?.defaults ?? {})) parameters[key] = { value, source: `recipe:${recipe.id}` };
  // Regardless of preference or recipe content, intake prefill never proposes anything above 480p.
  parameters.resolution = { value: '480p', source: parameters.resolution?.source ?? 'project_rule' };

  const proposedAnswers = [];
  const diffQuestions = [];
  for (const question of interviewQuestions ?? []) {
    const proposed = recipe?.interviewDefaults?.[question.id];
    if (proposed) proposedAnswers.push({ questionId: question.id, prompt: question.prompt, proposedAnswer: proposed, source: `recipe:${recipe.id}` });
    else diffQuestions.push({ id: question.id, prompt: question.prompt, source: 'director_interview' });
  }
  for (const item of recipe?.diffQuestions ?? []) {
    if (!satisfied(item.satisfiedBy, request)) diffQuestions.push({ id: item.id, prompt: item.prompt, source: `recipe:${recipe.id}` });
  }

  const matchedProducts = products
    .filter(product => [product.name, ...(product.aliases ?? [])].some(name => typeof name === 'string' && name !== '' && request.includes(name)))
    .map(product => ({ id: product.id, name: product.name, sellingPoints: product.sellingPoints ?? [], forbiddenClaims: product.forbiddenClaims ?? [], lockedAssets: product.lockedAssets ?? [] }));

  return {
    schemaVersion: 1,
    id: 'recipe-prefill-v1',
    projectId,
    authority: 'advisory_until_user_confirms',
    requestSha256: sha256(request),
    classification,
    match: match.best ? { ...match.best, title: recipe.title } : null,
    alternates: match.alternates,
    parameters,
    proposedAnswers,
    diffQuestions,
    knownPitfalls: recipe?.knownPitfalls ?? [],
    creativeHabits: preferences?.creativeHabits ?? [],
    products: matchedProducts,
    note: recipe
      ? (recipe.status === 'gate5_verified'
          ? '已命中经 Gate 5 验证的配方；proposedAnswers 可一次确认，只需回答 diffQuestions。'
          : '已命中回填配方（未经 Gate 5 验证）；proposedAnswers 仅供参考，需用户确认。')
      : '没有命中配方；按 director interview 正常提问。',
    createdAt: now
  };
}

export async function matchRecipeForRequest(input, options = {}) {
  const knowledgeRoot = options.knowledgeRoot ?? DEFAULT_KNOWLEDGE_ROOT;
  const recipes = await loadRecipes(knowledgeRoot);
  const classification = classifyRequest(input);
  const match = matchRecipes(classification, recipes);
  return { classification, match, recipe: recipes.find(recipe => recipe.id === match.best?.recipeId) ?? null, knowledgeRoot };
}

export async function prepareRecipePrefill(root, input, options = {}) {
  const { classification, match, recipe, knowledgeRoot } = await matchRecipeForRequest(input, options);
  const prefill = buildRecipePrefill({
    projectId: input.projectId,
    requestText: input.requestText,
    classification,
    match,
    recipe,
    preferences: await loadPreferences(knowledgeRoot),
    products: await loadProducts(knowledgeRoot),
    interviewQuestions: input.interviewQuestions,
    now: (options.now ?? (() => new Date().toISOString()))()
  });
  await withProjectLock(root, () => writeJsonAtomic(join(root, RECIPE_PREFILL_PATH), prefill));
  return prefill;
}

async function approvedGate5ReviewIds(root) {
  const ids = [];
  for (const path of await listJson(join(root, 'reviews'))) {
    const review = await readJson(path).catch(() => null);
    if (review?.kind === 'quality_review' && review.actor === 'human' && review.decision === 'approved' && typeof review.id === 'string') ids.push(review.id);
  }
  return ids.sort();
}

export async function promoteRecipe(root, { recipeId, draft, replace = false }, options = {}) {
  const knowledgeRoot = options.knowledgeRoot ?? DEFAULT_KNOWLEDGE_ROOT;
  const project = await readJson(join(root, 'project-state.json'));
  const reviewIds = await approvedGate5ReviewIds(root);
  if (reviewIds.length === 0) {
    throw new Error('recipe promote requires at least one approved human Gate 5 quality review in the project');
  }
  const recipe = assertRecipe({
    ...draft,
    schemaVersion: 1,
    id: recipeId,
    status: 'gate5_verified',
    provenance: {
      ...(draft.provenance ?? {}),
      projects: [...new Set([...(draft.provenance?.projects ?? []), project.projectId])],
      gate5ReviewIds: reviewIds,
      promotedAt: (options.now ?? (() => new Date().toISOString()))()
    }
  });
  const path = join(knowledgeRoot, 'recipes', `${recipeId}.json`);
  const existing = await readJson(path).catch(error => {
    if (error.code === 'ENOENT') return null;
    throw error;
  });
  if (existing && !replace) throw new Error(`recipe ${recipeId} already exists; pass --replace to supersede it`);
  await writeJsonAtomic(path, recipe);
  return { recipe, path, replaced: existing !== null };
}
