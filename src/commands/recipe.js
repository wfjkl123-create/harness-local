import { resolve } from 'node:path';
import { option } from './args.js';
import { readScopedJson } from '../services/context-evidence-service.js';
import { matchRecipeForRequest, promoteRecipe } from '../services/recipe-service.js';

export async function runRecipe(args) {
  const [action, ...rest] = args;
  if (action === 'match') {
    const { classification, match, recipe } = await matchRecipeForRequest({ requestText: option(rest, 'request') });
    return { classification, match, recipeTitle: recipe?.title ?? null };
  }
  if (action === 'promote') {
    const root = resolve(option(rest, 'project'));
    return promoteRecipe(root, {
      recipeId: option(rest, 'recipe-id'),
      draft: (await readScopedJson(root, option(rest, 'input'))).value,
      replace: rest.includes('--replace')
    });
  }
  throw new Error('recipe action must be match or promote');
}
