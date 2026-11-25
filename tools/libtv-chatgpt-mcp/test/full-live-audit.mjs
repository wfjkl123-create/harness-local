import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js';
import {writeFile,mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {randomUUID} from 'node:crypto';
if(process.env.LIBTV_AUDIT_AUTHORIZED!=='1') throw Error('Explicit paid audit opt-in required');
const out=resolve(process.env.LIBTV_AUDIT_OUTPUT),project=process.env.LIBTV_AUDIT_PROJECT;
await mkdir(out,{recursive:true});
const c=new Client({name:'libtv-full-audit',version:'1.0'});
await c.connect(new StdioClientTransport({command:process.execPath,args:[resolve('src/server.mjs')],env:{...process.env,LIBTV_MCP_ALLOW_PAID:'1',LIBTV_MCP_REQUIRE_CONFIRMATION:'0'},stderr:'pipe'}));
const rows=[];let seq=0;
async function call(name,args){const r=await c.callTool({name,arguments:args},undefined,{timeout:120000});await writeFile(resolve(out,`${++seq}-${name}.json`),JSON.stringify(r,null,2),{mode:0o600});rows.push({name,ok:!r.isError});console.log(JSON.stringify({name,ok:!r.isError}));if(r.isError)throw Error(r.content?.[0]?.text??name);return r.structuredContent.result;}
async function finish(job){while(['running','checking'].includes(job.status))job=await call('get_job',{id:job.id});if(job.status!=='cli_finished')throw Error('Uncertain terminal status: '+job.status);const n=await call('read_node',{project,node:job.node});console.log(JSON.stringify({job:job.id,node:job.node,taskInfo:n.data?.taskInfo,urls:n.data?.url}));if(!n.data?.url?.length)throw Error('No output media');return n;}
try{
 const ts=await c.listTools();await writeFile(resolve(out,'tools.json'),JSON.stringify(ts,null,2));console.log(JSON.stringify({tools:ts.tools.map(t=>t.name)}));
 await call('connection_status',{});await call('list_models',{type:'image',query:'Seedream'});await call('list_models',{type:'video',query:'Mini'});await call('get_model',{model:'Seedream 5.0 Pro'});await call('get_model',{model:'Seedance 2.0 Mini'});await call('list_canvases',{page:1});await call('list_nodes',{project});
 const imageInput={project,type:'image',model:'Seedream 5.0 Pro',prompt:'生成一张用于接口验收的写实静物摄影。纯文本定义，无参考媒体：一只无图案的白色陶瓷咖啡杯放在浅木桌中央，杯内咖啡冒少量热气。中近景，50mm镜头，略高于桌面的三分之二侧面机位，左侧窗户柔和自然光，陶瓷具有细微真实纹理，背景为虚化的浅灰墙面。竖幅9:16，杯子完整入镜，单张照片。画面没有人物、手、文字、商标、水印或额外杯子。',ratio:'9:16',quality:'1K',modeType:'text2image',references:[]};
 await writeFile(resolve(out,'audit-plan.json'),JSON.stringify({scope:'integration-test',templateSource:'gpt-image-2-style-library/references/style-library.md#realistic-photography',skillsApplied:['gpt-image-2-style-library'],count:{image:1,video:1},autoRetry:false,imageInput,video:{model:'Seedance 2.0 Mini',duration:4,resolution:'480p',ratio:'9:16'}},null,2));
 const p=await call('prepare_generation',imageInput);const j=await call('submit_generation',{previewId:p.id,fingerprint:p.fingerprint});const img=await finish(j);const replay=await call('submit_generation',{previewId:p.id,fingerprint:p.fingerprint});if(replay.id!==j.id)throw Error('Replay job mismatch');
 const v=await call('generate_media',{project,type:'video',model:'Seedance 2.0 Mini',prompt:'以输入图片中的白色陶瓷咖啡杯、木桌和背景为唯一画面参考。4秒竖屏写实静物视频，固定镜头，杯子和桌面始终静止，只有杯中热气缓慢自然向上飘动。保持参考图构图、光线、颜色和杯子形状，不新增人物、物体、文字或水印，不切镜头。',ratio:'9:16',resolution:'480p',duration:4,modeType:'image2video',references:[img.nodeKey],requestId:randomUUID()});await finish(v);
}catch(e){console.log(JSON.stringify({error:e.message}));rows.push({error:e.message});process.exitCode=1;}finally{await writeFile(resolve(out,'summary.json'),JSON.stringify(rows,null,2));await c.close();}
