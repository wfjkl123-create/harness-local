import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
const source=await readFile(new URL('../../apps/harness-studio/public/app.js',import.meta.url),'utf8');
const fn=source.slice(source.indexOf('async function loadProject(slug)'),source.indexOf('\n\nasync function createCanonicalSegmentation'));
function setup(){
 const pending={},rendered=[];
 const context=vm.createContext({request:url=>new Promise((resolve,reject)=>{pending[url.split('/').at(-1)]={resolve,reject};}),render:p=>rendered.push(p.status.projectId),resetPageScroll(){},focusAfterRender(){},alert(){}});
 vm.runInContext('let activeSlug="old", projectLoadRevision=0, selectedWorkspaceStage=null, activeProjectTab="overview", projectDetailsOpen=false; const data={};'+fn,context);
 return {context,pending,rendered};
}
test('latest project selection wins even when older response arrives last',async()=>{
 const {context,pending,rendered}=setup();
 const a=vm.runInContext('loadProject("a")',context),b=vm.runInContext('loadProject("b")',context);
 assert.equal(vm.runInContext('activeSlug',context),'old');
 pending.b.resolve({status:{projectId:'b'}});await b;
 pending.a.resolve({status:{projectId:'a'}});await a;
 assert.deepEqual(rendered,['b']);assert.equal(vm.runInContext('activeSlug',context),'b');
});
test('returning home invalidates pending project response',async()=>{
 const {context,pending,rendered}=setup();const a=vm.runInContext('loadProject("a")',context);
 vm.runInContext('projectLoadRevision+=1;activeSlug=null',context);
 pending.a.resolve({status:{projectId:'a'}});await a;
 assert.deepEqual(rendered,[]);assert.equal(vm.runInContext('activeSlug',context),null);
});
