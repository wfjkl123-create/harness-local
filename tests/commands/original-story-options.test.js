import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runOriginalStoryOptions } from '../../src/commands/original-story-options.js';
import { directorInputFingerprint, directorRouteFingerprint } from '../../src/services/director-interview-service.js';
import { intakeVideoRequest } from '../../src/services/video-intake-service.js';
import { NO_SYMLINK } from '../helpers/platform.js';

async function fixture(t,intent='idea_only'){
 const root=await mkdtemp(join(tmpdir(),'original-story-options-'));t.after(()=>rm(root,{recursive:true,force:true}));
 await mkdir(join(root,'brief'));await mkdir(join(root,'planning'));
 const requestText='制作家庭剧情视频';const inputs=intent==='idea_only'?[]:[{id:'src',mimeType:'video/mp4',path:'source.mp4'}];
 const {routeDecision,referenceWorkflow}=intakeVideoRequest({requestText,inputs,explicitReferenceIntent:intent});
 const projectId='test-original-options';const routeFingerprint=directorRouteFingerprint(routeDecision);
 await writeFile(join(root,'project-state.json'),JSON.stringify({projectId,routeDecision,referenceWorkflow,directionRevision:{routeFingerprint,interviewInputFingerprint:directorInputFingerprint(projectId,requestText,routeDecision)}}));
 await writeFile(join(root,'brief/director-intake-v1.json'),JSON.stringify({requestText,routeFingerprint}));
 return root;
}

test('read-only command preserves state bytes and outputs selected module resources',async t=>{
 const root=await fixture(t);const before=await readFile(join(root,'project-state.json'));
 const input='planning/choice.json';await writeFile(join(root,input),JSON.stringify({selectedModules:['segment_continuity'],decisionSource:'user_explicit',userDecision:'只选择衔接'}));
 const plan=await runOriginalStoryOptions(['--project',root,'--input',input]);
 assert.equal(plan.status,'selected_advisory_plan');assert.deepEqual(plan.selectedModules,['segment_continuity']);
 assert.deepEqual(await readFile(join(root,'project-state.json')),before);
 const none=await runOriginalStoryOptions(['--project',root]);assert.deepEqual(none.resources,[]);
});

test('selection file cannot override a persisted remake route',async t=>{
 const root=await fixture(t,'faithful_remake');const input='planning/choice.json';
 await writeFile(join(root,input),JSON.stringify({selectedModules:['character_realism'],decisionSource:'user_explicit',userDecision:'选人物',referenceIntent:'idea_only'}));
 await assert.rejects(runOriginalStoryOptions(['--project',root,'--input',input]),/only supports resolved original/);
});

test('choice symlink cannot read outside the project',{ skip: NO_SYMLINK },async t=>{
 const root=await fixture(t);const outside=join(root,'..','choice-outside-'+root.split(/[\\/]/).at(-1)+'.json');
 await writeFile(outside,'{}');t.after(()=>rm(outside,{force:true}));
 await symlink(outside,join(root,'planning/escape.json'));
 await assert.rejects(runOriginalStoryOptions(['--project',root,'--input','planning/escape.json']),/escape project root/);
});


test('stale original route cannot override a changed remake request or missing direction evidence',async t=>{
 const root=await fixture(t);const p=join(root,'brief/director-intake-v1.json');const intake=JSON.parse(await readFile(p));
 await writeFile(p,JSON.stringify({...intake,requestText:'按原片一比一复刻剧情，只替换产品'}));
 await assert.rejects(runOriginalStoryOptions(['--project',root]),/fingerprints conflict/);
 const statePath=join(root,'project-state.json');const state=JSON.parse(await readFile(statePath));delete state.directionRevision;
 await writeFile(statePath,JSON.stringify(state));await writeFile(p,JSON.stringify(intake));
 await assert.rejects(runOriginalStoryOptions(['--project',root]),/fingerprints conflict/);
});
