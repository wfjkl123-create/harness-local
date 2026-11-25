import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
const source=await readFile(new URL('../../apps/harness-studio/public/app.js',import.meta.url),'utf8');
const start=source.indexOf('async function submitDirectorEngine(');
const code=source.slice(start,source.indexOf('\nfunction formField(',start));
function fixture(request) {
 const attrs=new Map(), listeners=new Map(), appended=[], calls=[];
 const button={disabled:false}, close={disabled:false};
 const form={elements:{authorize:{checked:true,disabled:false},model:{value:'model-one',disabled:false}},getAttribute:k=>attrs.get(k),setAttribute:(k,v)=>attrs.set(k,v),removeAttribute:k=>attrs.delete(k),querySelector:()=>button,appendChild:e=>appended.push(e)};
 const dialog={querySelector:()=>close,addEventListener:(k,v)=>listeners.set(k,v),removeEventListener:(k,v)=>{if(listeners.get(k)===v)listeners.delete(k);},close:()=>calls.push(['close'])};
 const context={dialog,request,activeSlug:'wrong-project',refreshAll:async()=>calls.push(['refresh']),loadProject:async slug=>calls.push(['load',slug]),openArtifact:async(id,slug)=>calls.push(['artifact',id,slug]),document:{createElement:()=>{const pre={},back={};return{querySelector:s=>s==='pre'?pre:back};}}};
 vm.createContext(context);vm.runInContext(code,context);
 return {form,button,close,listeners,appended,calls,submit:()=>context.submitDirectorEngine({preventDefault(){},currentTarget:form},{model:'model-one',maxBudgetUsd:.25},{id:'auth',taskSha256:'task',promptSha256:'prompt'},'original-project')};
}
test('director submit locks all controls and duplicate clicks share one captured-project request',async()=>{
 let release; const urls=[];
 const f=fixture(url=>{urls.push(url);return new Promise(resolve=>release=resolve);});
 const pending=f.submit();await f.submit();
 assert.equal(urls.length,1);assert.match(urls[0],/original-project\/director-engine\/generate$/);
 assert.equal(f.button.disabled,true);assert.equal(f.close.disabled,true);assert.equal(f.form.elements.model.disabled,true);assert.equal(f.form.elements.authorize.disabled,true);
 let prevented=false;f.listeners.get('cancel')({preventDefault(){prevented=true;}});assert.equal(prevented,true);
 release({artifact:{id:'new-brief'}});await pending;
 assert.deepEqual(f.calls,[['close'],['refresh'],['load','original-project'],['artifact','new-brief','original-project']]);
 assert.equal(f.close.disabled,false);assert.equal(f.listeners.size,0);
});
test('director failure unlocks dismissal without automatic resubmission',async()=>{
 let attempts=0;const f=fixture(async()=>{attempts++;throw new Error('simulated failure');});
 await f.submit();
 assert.equal(attempts,1);assert.equal(f.close.disabled,false);assert.equal(f.button.disabled,true);assert.equal(f.listeners.size,0);assert.equal(f.appended.length,1);assert.match(f.appended[0].innerHTML,/暂不重复提交/);assert.deepEqual(f.calls,[]);
 await f.appended[0].querySelector('button').onclick();
 assert.deepEqual(f.calls,[['close'],['refresh'],['load','original-project']]);assert.equal(attempts,1);
});
