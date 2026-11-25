import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveCharacterIdentityScope } from '../../src/domain/character-identity-scope.js';

function scoped() {
  return { characters: [{characterId:'emily'}, {characterId:'grace'}],
    assetPlan: [
      {assetType:'character_identity_material_board_v1',decision:'required',characterIds:['emily']},
      {assetType:'character_board',decision:'required',characterIds:['grace']}
    ], shotPlanning:{mode:'shotlist',shots:[{characterIds:['emily','grace']}]} };
}
test('unscoped identity plans preserve legacy rules without requiring character declarations', () => {
  assert.equal(resolveCharacterIdentityScope({assetPlan:[{assetType:'character_board',decision:'required'}]}), null);
});
test('single take with implicit cast still requires scoped ownership of every identity role', () => {
  const p=scoped();p.assetPlan.pop();p.shotPlanning={mode:'single_take',continuousTakePlan:{}};
  assert.throws(()=>resolveCharacterIdentityScope(p), /missing visible character grace/);
  p.characters[1].identityAssetRequired=false;
  assert.equal(resolveCharacterIdentityScope(p).owners.get('emily'),'character_identity_material_board_v1');
});
for (const [label, mutate, error] of [
  ['non-array',p=>{p.assetPlan[0].characterIds='emily';},/missing characterIds/],
  ['duplicate role',p=>{p.assetPlan[0].characterIds.push('emily');},/overlaps/],
  ['conditional ownership',p=>{p.assetPlan[0].decision='conditional';},/required identity/],
  ['duplicate type',p=>{p.assetPlan.push({...p.assetPlan[0],characterIds:['grace']});},/duplicates asset type/],
  ['undeclared visible role',p=>{p.shotPlanning.shots[0].characterIds.push('unknown');},/undeclared visible character/]
]) test(`identity scope rejects ${label}`,()=>{
  const p=scoped();mutate(p);assert.throws(()=>resolveCharacterIdentityScope(p),error);
});

test('removing every scope cannot downgrade mixed new and legacy identities to legacy routing', () => {
  const p=scoped();for(const entry of p.assetPlan) delete entry.characterIds;
  assert.throws(()=>resolveCharacterIdentityScope(p), /missing characterIds/);
});
test('old multiple identity categories without the new type keep legacy scope behavior', () => {
  const p=scoped();p.assetPlan[0].assetType='character_identity_single_view';
  for(const entry of p.assetPlan) delete entry.characterIds;
  assert.equal(resolveCharacterIdentityScope(p),null);
});
test('new category alone without scope keeps all-visible-cast coverage behavior', () => {
  const p=scoped();p.assetPlan.pop();delete p.assetPlan[0].characterIds;
  assert.equal(resolveCharacterIdentityScope(p),null);
});
