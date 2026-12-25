import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { assessExecutionClipRouting } from '../../src/domain/execution-clip-routing.js';
import { loadExecutionClipRouting } from '../../src/services/execution-clip-routing-service.js';

const binding={storyPlanId:'story',storyPlanSha256:'a'.repeat(64)};
function fixture() {
  const make=(id,start,end,unit,camera='fixed-front')=>({shotId:id,segmentId:id,sceneId:'scene',startSec:start,endSec:end,localStartSec:start,localEndSec:end,durationSec:end-start,generationUnitId:unit,shotContract:camera,characterIds:['presenter'],directorIntent:{signals:{hasDialogue:unit==='MAIN',relationshipBeat:true}}});
  const shots=[make('beat1',0,2,'MAIN'),make('beat2',2,3,'DETAIL','waist'),make('beat3',3,5,'MAIN'),make('beat4',5,6,'DETAIL','waist')];
  const contract={mode:'single_shot',maximumCameraCount:1,multiShotsRequested:false,requiresActualNodeReadback:true,sourceRgbBindingAllowed:false};
  const unit=(id,ids,duration,hook,dialogue)=>({id,shots:ids,durationSec:duration,hook,dialogue,model:'star-video2.5-draft',resolution:'480p',aspectRatio:'9:16',cameraCount:1,assistantMaySubmitPaidGeneration:false,executionControlContract:contract});
  const story={id:'story',directorPlan:{projectType:'faithful_remake',transformMode:'faithful_remake',controlMode:'standard',fidelityTarget:'adapted'},videoSegments:shots.map(s=>({segmentId:s.segmentId,startSec:s.startSec,endSec:s.endSec})),shotPlanning:{mode:'shotlist',shots},generationUnits:[unit('MAIN',['beat1','beat3'],6,1,[{speaker:'presenter',text:'Original approved dialogue'}]),unit('DETAIL',['beat2','beat4'],4,[1],[])]};
  const plan={version:2,...binding,surface:{modelKey:'star-video2.5-draft',resolution:'480p',lensMaxCount:1,multiShotsExposed:false},units:[{id:'MAIN',shotIds:['beat1','beat3'],generationDuration:6,edits:[{shotId:'beat1',sourceInSec:0,sourceOutSec:2},{shotId:'beat3',sourceInSec:3,sourceOutSec:5}]},{id:'DETAIL',shotIds:['beat2','beat4'],generationDuration:4,edits:[{shotId:'beat2',sourceInSec:0,sourceOutSec:1},{shotId:'beat4',sourceInSec:0,sourceOutSec:1}]}]};
  return {story,plan};
}
test('v2 preserves original beats/dialogue, routes complete main coverage and a reusable insert as two units',()=>{
  const {story,plan}=fixture(),before=JSON.stringify(story);const result=assessExecutionClipRouting(story,plan,binding);
  assert.notEqual(result.status,'BLOCKED');assert.equal(result.executionUnitGuidance.length,2);assert.equal(result.routingStory.shotPlanning.shots.length,4);assert.deepEqual(result.executionSegments.map(s=>[s.id,s.duration]),[['MAIN',6],['DETAIL',4]]);assert.equal(JSON.stringify(story),before);
});
test('v2 rejects missing/duplicate/reordered units or beats, changed duration and wrong clip-local trims',()=>{
  for (const mutate of [p=>p.units.pop(),p=>p.units.reverse(),p=>p.units[1].id='MAIN',p=>p.units[0].shotIds.pop(),p=>p.units[1].shotIds[0]='beat1',p=>p.units[0].generationDuration=7,p=>p.units[0].edits[1].sourceInSec=2,p=>p.units[1].edits[0].sourceOutSec=5]) {
    const {story,plan}=fixture();mutate(plan);assert.throws(()=>assessExecutionClipRouting(story,plan,binding));
  }
});
test('v2 rejects changed camera, media/model boundary, stale story and unsupported model surface',()=>{
  for (const mutate of [s=>s.shotPlanning.shots[2].shotContract='new-camera',s=>s.generationUnits[0].cameraCount=2,s=>s.generationUnits[0].model='star-video2',s=>s.generationUnits[0].resolution='720p',s=>s.generationUnits[0].assistantMaySubmitPaidGeneration=true,s=>s.generationUnits[0].executionControlContract.sourceRgbBindingAllowed=true]) {
    const {story,plan}=fixture();mutate(story);assert.throws(()=>assessExecutionClipRouting(story,plan,binding));
  }
  for(const mutate of [p=>p.storyPlanSha256='b'.repeat(64),p=>p.surface.modelKey='star-video2',p=>p.surface.resolution='720p',p=>p.surface.multiShotsExposed=true]) {const {story,plan}=fixture();mutate(plan);assert.throws(()=>assessExecutionClipRouting(story,plan,binding));}
});
test('v2 preserves complex blocking risk as a warning without vetoing the creative choice',()=>{
  const {story,plan}=fixture();story.shotPlanning.shots[0].characterIds=['a','b','c'];story.shotPlanning.shots[0].directorIntent.signals={hasDialogue:true,complexBlocking:true,productInteraction:'wearing'};
  const result=assessExecutionClipRouting(story,plan,binding);
  assert.equal(result.status,'WARN');
  assert(result.findings.some(f=>f.id==='MULTI_SUBJECT_PHYSICS_OVERLOAD'&&f.severity==='warning'));
});
test('v2 loader verifies actual model schema hash and 480p/lens/duration capabilities',async()=>{
  const root=await mkdtemp(join(tmpdir(),'clip-v2-'));const {story,plan}=fixture();const schema={modelKey:'star-video2.5-draft',schema:{properties:{lens:{maxCount:1},resolution:{enum:[{value:'480p'}]},duration:{min:4,max:30}}}};
  const save=async value=>{const text=JSON.stringify(value);await writeFile(join(root,'schema.json'),text);plan.surface.schemaPath='schema.json';plan.surface.schemaSha256=createHash('sha256').update(text).digest('hex');await writeFile(join(root,'plan.json'),JSON.stringify(plan));};
  await save(schema);assert.equal((await loadExecutionClipRouting(root,'plan.json',story,binding)).assessment.executionSegments.length,2);
  await writeFile(join(root,'schema.json'),'{}');await assert.rejects(loadExecutionClipRouting(root,'plan.json',story,binding),/SHA changed/);
  for(const mutate of [s=>s.modelKey='star-video2',s=>s.schema.properties.duration.max=15,s=>s.schema.properties.lens.maxCount=2,s=>s.schema.properties.multi_shots=true,s=>s.schema.properties.resolution.enum=['720p']]) {const x=structuredClone(schema);mutate(x);await save(x);await assert.rejects(loadExecutionClipRouting(root,'plan.json',story,binding),/does not prove/);}
  await save(schema);story.shotPlanning.shots[0].characterIds=['a','b','c'];story.shotPlanning.shots[0].directorIntent.signals={hasDialogue:true,complexBlocking:true,productInteraction:'wearing'};
  const result=await loadExecutionClipRouting(root,'plan.json',story,binding);
  assert.equal(result.assessment.status,'WARN');
  assert(result.assessment.findings.some(f=>f.id==='MULTI_SUBJECT_PHYSICS_OVERLOAD'&&f.severity==='warning'));
});
