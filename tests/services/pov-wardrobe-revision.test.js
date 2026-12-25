import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { appendPovWardrobeBindings } from '../../src/services/pov-wardrobe-binding-service.js';
import { materializeApprovedAssetManifest } from '../../src/services/asset-manifest-materialization-service.js';
import { verifyAssetManifestEvidence } from '../../src/services/asset-manifest-evidence-service.js';
import { writeJsonAtomic as write } from '../../src/storage/json-store.js';
import { sha256File } from '../../src/storage/checksum.js';
import { inspectVideoPackage } from '../../src/services/video-generation-service.js';
import { runCompileSeedance } from '../../src/commands/compile-seedance.js';

async function fixture(t) {
 const root = await mkdtemp(join(tmpdir(),'pov-revision-')); t.after(()=>rm(root,{recursive:true,force:true}));
 const state={artifacts:[]};
 async function add(id,type,path,body,extra={}) {
  await mkdir(join(root,'reviews'),{recursive:true}); await mkdir(join(root,'refs'),{recursive:true});
  await writeFile(join(root,path),body);
  const a={id,type,path,status:'locked',revision:1,sha256:await sha256File(join(root,path)),lockedByReviewId:`review-${id}`,...extra}; state.artifacts.push(a);
  await write(join(root,'reviews',`${a.lockedByReviewId}.json`),{id:a.lockedByReviewId,actor:'human',decision:'approved',artifactId:id,artifactSha256:a.sha256}); return a;
 }
 await add('story','story_plan','refs/story.json',JSON.stringify({shotPlanning:{shots:[{segmentId:'segment-001',shotContract:'奶奶主观视角',characterIds:['child']}]}}));
 const base=await add('scene','project_asset','refs/scene.png','scene',{assetType:'scene_multiview'});
 const grandma=await add('grandma','project_asset','refs/grandma.png','approved grandma pixels',{assetType:'character_identity_single_view',characterId:'grandma',visualContractVersion:1,visualAuditId:'visual-audit-grandma'});
 await write(join(root,'project-state.json'),state);
 const manifest={id:'segment-001-asset-manifest',segmentId:'segment-001',status:'awaiting_review',items:[{id:base.id,type:base.assetType,scope:'project',status:base.status,revision:base.revision,path:base.path,sha256:base.sha256,lockedByReviewId:base.lockedByReviewId,responsibility:'space',mustNotControl:['identity']}]};
 return {root,state,manifest,grandma,compileManifest:async()=>structuredClone(manifest)};
}
const bindings=[{artifactId:'grandma',characterId:'grandma',role:'pov_wardrobe_only'}];
test('POV clothing uses exact approved pixels and preserves visible cast; rejects identity role, visible role and tampering',async t=>{
 const f=await fixture(t); const m=await appendPovWardrobeBindings(f.root,f.state,f.manifest,bindings);
 const i=m.items.at(-1); assert.equal(i.type,'character_identity_single_view');assert.equal(i.sha256,f.grandma.sha256);assert.equal(i.supplementalRole,'pov_wardrobe_only');assert.ok(i.mustNotControl.includes('body proportions'));
 await assert.rejects(appendPovWardrobeBindings(f.root,f.state,f.manifest,[{...bindings[0],role:'identity'}]),/wardrobe-only/);
 await assert.rejects(appendPovWardrobeBindings(f.root,f.state,f.manifest,[{...bindings[0],characterId:'child'}]),/off-camera/);
 await writeFile(join(f.root,f.grandma.path),'changed pixels');await assert.rejects(appendPovWardrobeBindings(f.root,f.state,f.manifest,bindings),/checksum/);
});
test('manifest revision inherits actual Gate 3 approvals and retains locked baseline; forged approval is blocked',async t=>{
 const f=await fixture(t); const first=await materializeApprovedAssetManifest(f.root,'segment-001',{compileManifest:f.compileManifest}); const old=await readFile(join(f.root,'assets/segment-001-asset-manifest.json'));
 const second=await materializeApprovedAssetManifest(f.root,'segment-001',{compileManifest:f.compileManifest,revise:true,supplementalBindings:bindings});
 assert.equal(second.manifest.revision,2);assert.deepEqual(second.review.sourceAssetReviewIds,['review-grandma','review-scene']);
 assert.deepEqual(await readFile(join(f.root,`versions/segment-001-asset-manifest.${first.review.id}.locked.json`)),old);
 await verifyAssetManifestEvidence(f.root,f.state,second.manifest,'assets/segment-001-asset-manifest.json');
 await write(join(f.root,'reviews/review-grandma.json'),{actor:'system',decision:'approved',artifactId:'grandma',artifactSha256:f.grandma.sha256});
 await assert.rejects(materializeApprovedAssetManifest(f.root,'segment-001',{compileManifest:f.compileManifest,revise:true,supplementalBindings:bindings}),/checksum binding|human approval/);
});
test('compile rejects output aimed at a locked baseline before reading inputs',async t=>{
 const f=await fixture(t);f.state.artifacts.push({status:'locked',path:'prompts/segment-001/seedance-package.json'});await write(join(f.root,'project-state.json'),f.state);
 await assert.rejects(runCompileSeedance(['--project',f.root,'--segment','segment-001']),/overwrite a locked/);
});
test('generic inspector chooses newest locked version instead of corrupt legacy filename',async t=>{
 const f=await fixture(t);await mkdir(join(f.root,'prompts/segment-001'),{recursive:true});await writeFile(join(f.root,'prompts/segment-001/seedance-package.json'),'invalid old JSON');
 const path='prompts/segment-001/seedance-package-v2.json';await write(join(f.root,path),{duration:2.7,ratio:'9:16',resolution:'480p',imageInputs:[],videoInputs:[],audioInputs:[],promptPath:'prompts/segment-001/execution-prompt-v2.txt'});
 await writeFile(join(f.root,'prompts/segment-001/execution-prompt-v2.txt'),'承接上一段的动作继续拍摄。');
 const a={id:'package-v2',type:'execution_package',status:'locked',revision:2,path,sha256:await sha256File(join(f.root,path)),lockedByReviewId:'review-package'};f.state.artifacts.push(a);await write(join(f.root,'reviews/review-package.json'),{actor:'human',decision:'approved',artifactId:a.id,artifactSha256:a.sha256});await write(join(f.root,'project-state.json'),f.state);
 await assert.rejects(inspectVideoPackage(f.root,'segment-001'),/IMPLICIT_PRIOR_CONTEXT/);
});

test('verified responsibility authority-only revision preserves exact media and archives prior locked bytes; unchanged binding remains no-op',async t=>{
 const f=await fixture(t);const base=f.state.artifacts.find(a=>a.id==='scene');base.assetType='product_reference';f.manifest.items[0].type='product_reference';
 async function add(id,type,payload,extra={}) {const path=`refs/${id}.json`;await write(join(f.root,path),payload);const a={id,type,path,status:'locked',revision:1,sha256:await sha256File(join(f.root,path)),lockedByReviewId:`review-${id}`,...extra};f.state.artifacts.push(a);await write(join(f.root,'reviews',a.lockedByReviewId+'.json'),{actor:'human',decision:'approved',artifactId:id,artifactSha256:a.sha256});return a;}
 const palette=await add('palette','project_asset',{}, {assetType:'color_board'});f.manifest.items.push({id:palette.id,type:'color_board',scope:'project',status:'locked',revision:1,path:palette.path,sha256:palette.sha256,lockedByReviewId:palette.lockedByReviewId,responsibility:'palette only',mustNotControl:['product structure']});
 const seg=await add('seg-current','segmentation',{});const payload={segmentation:{id:seg.id,sha256:seg.sha256}};const old=await add('contract-old','segment_contract',payload,{segmentId:'segment-001'});f.manifest.sourceArtifactIds={segmentation:seg.id};await write(join(f.root,'project-state.json'),f.state);
 const bind=a=>({id:a.id,sha256:a.sha256,lockedByReviewId:a.lockedByReviewId});const input={kind:'asset_responsibility_bindings_v1',segmentId:'segment-001',authorityBindings:[f.state.artifacts.find(a=>a.id==='story'),old].map(bind),bindings:[{...bind(base),role:'product_structure_without_color'}]};
 const first=await materializeApprovedAssetManifest(f.root,'segment-001',{compileManifest:f.compileManifest,responsibilityBindings:input});const prior=await readFile(join(f.root,'assets/segment-001-asset-manifest.json'));
 const current=await add('contract-current','segment_contract',payload,{segmentId:'segment-001',revision:2});await write(join(f.root,'project-state.json'),f.state);const next=structuredClone(input);next.authorityBindings[1]=bind(current);
 const second=await materializeApprovedAssetManifest(f.root,'segment-001',{compileManifest:f.compileManifest,revise:true,responsibilityBindings:next});assert.equal(second.manifest.revision,2);assert.deepEqual(second.manifest.items,first.manifest.items);assert.notDeepEqual(second.manifest.responsibilityBindings,first.manifest.responsibilityBindings);assert.deepEqual(await readFile(join(f.root,`versions/segment-001-asset-manifest.${first.review.id}.locked.json`)),prior);
 await assert.rejects(materializeApprovedAssetManifest(f.root,'segment-001',{compileManifest:f.compileManifest,revise:true,responsibilityBindings:next}),/no input change/);
});
