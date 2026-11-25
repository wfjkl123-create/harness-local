import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, access } from 'node:fs/promises';
import { intakeVideoRequest } from '../../src/services/video-intake-service.js';
import { offerOriginalStoryOptions, planOriginalStoryOptions } from '../../src/domain/original-story-options.js';

const source = {id:'source',mimeType:'video/mp4',path:'inputs/source.mp4'};
const original = () => intakeVideoRequest({requestText:'制作一条家庭原创剧情视频',explicitReferenceIntent:'idea_only',inputs:[]});

test('original intake offers a choice, with every option unselected and no blocking', () => {
  const result=original();const choice=result.originalStoryOptions;
  assert.equal(choice.defaultEnabled,false);assert.equal(choice.blocksProgress,false);
  assert.deepEqual(choice.selectedModules,[]);assert.ok(choice.options.every(x=>x.selected===false));
  assert.deepEqual(planOriginalStoryOptions(result).resources,[]);
});

test('inspiration remains original but source authority, unresolved, mechanical and bypass do not receive the kit', () => {
  const inspiration=intakeVideoRequest({requestText:'只借鉴原片叙事机制，制作新剧情视频',explicitReferenceIntent:'inspiration_only',inputs:[source]});
  assert.ok(inspiration.originalStoryOptions);
  for(const input of [
    {requestText:'照原片复刻剧情',explicitReferenceIntent:'faithful_remake',inputs:[source]},
    {requestText:'原片只换产品',explicitReferenceIntent:'source_modification',inputs:[source]},
    {requestText:'制作一条视频',inputs:[source]},
    {requestText:'只解释视频',requestKind:'question_answering',inputs:[source]},
    {requestText:'制作原创剧情视频',explicitOptOut:true,inputs:[]}
  ]){
    const result=intakeVideoRequest(input);assert.equal(Object.hasOwn(result,'originalStoryOptions'),false);
    assert.throws(()=>planOriginalStoryOptions(result,{selectedModules:['character_realism'],decisionSource:'user_explicit',userDecision:'选人物'}),/only supports resolved original/);
  }
  const mechanical=original();mechanical.routeDecision={...mechanical.routeDecision,executionClass:'mechanical_asset_prompt'};
  assert.equal(offerOriginalStoryOptions(mechanical),null);
});

test('explicit subset loads only chosen resources; recommendation does not become selection', async () => {
  const context=original();const before=JSON.stringify(context);
  assert.throws(()=>planOriginalStoryOptions(context,{selectedModules:['character_realism']}),/explicit user choice/);
  assert.throws(()=>planOriginalStoryOptions(context,{selectedModules:['character_realism'],decisionSource:'assistant_recommendation',userDecision:'推荐'}),/explicit user choice/);
  const plan=planOriginalStoryOptions(context,{selectedModules:['character_realism'],decisionSource:'user_explicit',userDecision:'本次只选人物真实感'});
  assert.equal(JSON.stringify(context),before);assert.deepEqual(plan.options.filter(x=>x.selected).map(x=>x.id),['character_realism']);assert.equal(plan.projectStateModified,false);assert.equal(plan.grantsGenerationApproval,false);
  assert.ok(plan.resources.includes('knowledge/original-story/character-realism.md'));
  assert.ok(!plan.resources.some(x=>/scene-realism|segment-continuity/.test(x)));
  for(const path of plan.resources)await access(new URL('../../'+path,import.meta.url));
});

test('invalid ids, duplicate selections and conflicting source roles cannot enable the kit', () => {
  for(const selectedModules of [['all'],['character_realism','character_realism'],'character_realism'])
    assert.throws(()=>planOriginalStoryOptions(original(),{selectedModules,decisionSource:'user_explicit',userDecision:'选择'}),/unique known/);
  const context=original();context.referenceWorkflow={...context.referenceWorkflow,sourceRole:'authority'};
  assert.equal(offerOriginalStoryOptions(context),null);
});

test('every offered resource and optional draft card is reachable, without ready-to-submit claims', async () => {
  for(const item of original().originalStoryOptions.options){
    await access(new URL('../../'+item.reference,import.meta.url));
    const card=JSON.parse(await readFile(new URL('../../'+item.template,import.meta.url),'utf8'));
    assert.equal(card.scope,'original_story_only');assert.equal(card.draftOnly,true);
  }
});
