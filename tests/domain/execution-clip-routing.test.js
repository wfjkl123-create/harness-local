import test from 'node:test';
import assert from 'node:assert/strict';
import { assessExecutionClipRouting } from '../../src/domain/execution-clip-routing.js';
import { assessStoryPlanExecutability } from '../../src/domain/production-readiness.js';

const binding={storyPlanId:'story',storyPlanSha256:'a'.repeat(64)};
function fixture() {
  const ranges=[[0,66],[66,114],[114,176],[176,230],[230,389]];
  const story={id:'story',directorPlan:{projectType:'faithful_remake',transformMode:'faithful_remake',controlMode:'standard',fidelityTarget:'faithful'},
    videoSegments:[{segmentId:'segment-001',startSec:0,endSec:389/30}],shotPlanning:{mode:'shotlist',shots:ranges.map(([a,b],i)=>({shotId:`S${i+1}`,segmentId:'segment-001',startSec:a/30,endSec:b/30,durationSec:(b-a)/30,characterIds:['a','b','c'],directorIntent:{signals:{hasDialogue:true,productInteraction:'wearing'}}}))}};
  const plan={version:1,...binding,surface:{modelKey:'star-video2',resolution:'480p',lensMaxCount:1,multiShotsExposed:false},units:story.shotPlanning.shots.map((shot,i)=>({id:`unit-${i+1}`,parentSegmentId:'segment-001',shotIds:[shot.shotId],startSec:shot.startSec,endSec:shot.endSec,generationDuration:Math.max(4,Math.ceil(shot.durationSec))}))};
  return {story,plan};
}
test('five single-shot units preserve approved content and assess each unit rather than pretending the parent is one take',()=>{
  const {story,plan}=fixture();const before=JSON.stringify(story);
  assert.equal(assessStoryPlanExecutability(story).status,'WARN');
  const result=assessExecutionClipRouting(story,plan,binding);
  assert.notEqual(result.status,'BLOCKED');assert.equal(result.executionUnitGuidance.length,5);
  assert.equal(result.generationGuidance[0].generatedUnitCount,5);assert.equal(result.generationGuidance[0].generationDurationSec,22);
  assert.equal(JSON.stringify(story),before);assert(result.findings.some(f=>f.id==='PERFORMANCE_CAUSALITY_UNDECLARED'));
});
test('rejects missing shot, overlapping range and multi-shot execution unit',()=>{
  for(const mutate of [p=>p.units.pop(),p=>p.units[4].startSec-=1/30,p=>p.units[0].shotIds.push('S2')]){
    const {story,plan}=fixture();mutate(plan);assert.throws(()=>assessExecutionClipRouting(story,plan,binding));
  }
});
test('rejects stale story SHA, unsupported surface, undersized duration and duplicate units',()=>{
  for(const mutate of [p=>p.storyPlanSha256='b'.repeat(64),p=>p.surface.resolution='720p',p=>p.surface.multiShotsExposed=true,p=>p.units[0].generationDuration=3,p=>p.units[1].id=p.units[0].id]){
    const {story,plan}=fixture();mutate(plan);assert.throws(()=>assessExecutionClipRouting(story,plan,binding));
  }
});
test('complex three-person physics remains a warning through unit routing',()=>{
  const {story,plan}=fixture();story.shotPlanning.shots[0].directorIntent.signals.complexBlocking=true;
  const result=assessExecutionClipRouting(story,plan,binding);
  assert.equal(result.status,'WARN');
  assert(result.findings.some(f=>f.id==='MULTI_SUBJECT_PHYSICS_OVERLOAD'&&f.severity==='warning'));
});
