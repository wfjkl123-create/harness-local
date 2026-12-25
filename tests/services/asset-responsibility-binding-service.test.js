import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sha256File } from '../../src/storage/checksum.js';
import { writeJsonAtomic } from '../../src/storage/json-store.js';
import { applyAssetResponsibilityBindings } from '../../src/services/asset-responsibility-binding-service.js';
import { compileAssetManifest } from '../../src/services/asset-service.js';

async function fixture() {
 const root=await mkdtemp(join(tmpdir(),'responsibility-bindings-')); await mkdir(join(root,'reviews'));
 const artifacts=[];
 for (const [id,type,payload] of [['story','story_plan',{}],['contract','segment_contract',{audioExecutionPlan:{strategy:'native_generate',promptPolicy:{prohibitedClaims:['新增旁白']}}}]]) {
  const path=id+'.json';await writeJsonAtomic(join(root,path),payload);const sha256=await sha256File(join(root,path));
  const a={id,type,status:'locked',segmentId:'segment-001',revision:1,path,sha256,lockedByReviewId:'review-'+id};artifacts.push(a);
  await writeJsonAtomic(join(root,'reviews',a.lockedByReviewId+'.json'),{id:a.lockedByReviewId,artifactId:id,actor:'human',decision:'approved',artifactSha256:sha256});
 }
 const items=[{id:'wear',type:'character_product_state',sourceAssetType:'product_wearing_reference'}, {id:'product',type:'product_reference'},{id:'audio',type:'timing_audio_reference'},{id:'palette',type:'color_board'}].map(x=>({...x,status:'locked',sha256:'a'.repeat(64),lockedByReviewId:'review-'+x.id}));
 const manifest={segmentId:'segment-001',items};
 const input={kind:'asset_responsibility_bindings_v1',segmentId:'segment-001',authorityBindings:artifacts.map(({id,sha256,lockedByReviewId})=>({id,sha256,lockedByReviewId})),bindings:['wearing_opening_canonical','product_structure_without_color','non_dialogue_action_timing'].map((role,i)=>({role,id:items[i].id,sha256:items[i].sha256,lockedByReviewId:items[i].lockedByReviewId}))};
 return {root,project:{artifacts},manifest,input};
}

test('bound roles preserve input identity and restrict only exact requested semantic references',async()=>{
 const f=await fixture();const before=structuredClone(f.manifest);const out=await applyAssetResponsibilityBindings(f.root,f.project,f.manifest,f.input);
 assert.deepEqual(f.manifest,before);assert.equal(out.items[0].id,'wear');assert.equal(out.items[0].sha256,before.items[0].sha256);
 assert.ok(!out.items[0].mustNotControl.includes('scene'));assert.ok(out.items[0].mustNotControl.includes('new identity'));
 assert.ok(out.items[1].mustNotControl.includes('original reference color'));assert.match(out.items[2].responsibility,/action rhythm/);assert.deepEqual(out.items[3],before.items[3]);
});

test('generic identity role excludes shot-specific wardrobe without adding generated-source requirements',async()=>{
 const f=await fixture();
 const identity={id:'identity',type:'character_identity_single_view',status:'locked',sha256:'c'.repeat(64),lockedByReviewId:'review-identity'};
 f.manifest.items.push(identity);
 f.input.bindings.push({id:identity.id,role:'identity_face_hair_only',sha256:identity.sha256,lockedByReviewId:identity.lockedByReviewId});
 const out=await applyAssetResponsibilityBindings(f.root,f.project,f.manifest,f.input);
 const bound=out.items.at(-1);
 assert.equal(bound.responsibilityRole,'identity_face_hair_only');
 assert.match(bound.responsibility,/identity, face and hair only/);
 for(const forbidden of ['wardrobe','body proportions','pose','background','scene','product appearance','story action'])assert.ok(bound.mustNotControl.includes(forbidden));
 const {declaredResponsibilities}=await import('../../src/services/seedance-package-service.js');
 assert.deepEqual(declaredResponsibilities([bound]).identity.controls,['identity','hair']);
 f.manifest.items.at(-1).type='character_product_state';
 await assert.rejects(applyAssetResponsibilityBindings(f.root,f.project,f.manifest,f.input),/supported semantic type/);
});

test('rejects wrong checksum, unlocked authority, wrong semantic type and unauthorized audio policy',async()=>{
 for(const mutation of [f=>f.input.bindings[0].sha256='b'.repeat(64),f=>f.manifest.items[0].status='draft',f=>f.project.artifacts[0].status='draft',f=>f.manifest.items[0].sourceAssetType='character_product_state',f=>f.input.bindings[1].id='palette']){
  const f=await fixture();mutation(f);await assert.rejects(applyAssetResponsibilityBindings(f.root,f.project,f.manifest,f.input));
 }
 const f=await fixture();await writeJsonAtomic(join(f.root,'contract.json'),{audioExecutionPlan:{strategy:'source_exact'}});const a=f.project.artifacts[1];a.sha256=await sha256File(join(f.root,a.path));f.input.authorityBindings[1].sha256=a.sha256;await writeJsonAtomic(join(f.root,'reviews',a.lockedByReviewId+'.json'),{artifactId:a.id,actor:'human',decision:'approved',artifactSha256:a.sha256});await assert.rejects(applyAssetResponsibilityBindings(f.root,f.project,f.manifest,f.input),/approved no-narration/);
});


test('depth role is bound to exact approved depth asset and forbids camera and product transfer',async()=>{
 const f=await fixture();const depth={id:'depth',type:'depth_video_reference',status:'locked',sha256:'d'.repeat(64),lockedByReviewId:'review-depth'};f.manifest.items.push(depth);
 f.input.bindings.push({id:depth.id,sha256:depth.sha256,lockedByReviewId:depth.lockedByReviewId,role:'depth_body_motion_only'});
 const out=await applyAssetResponsibilityBindings(f.root,f.project,f.manifest,f.input);const bound=out.items.at(-1);
 assert.equal(bound.responsibilityRole,'depth_body_motion_only');assert.equal(bound.sha256,depth.sha256);
 for(const exclusion of ['camera path','camera framing','framing','subject scale','identity','wardrobe','product structure','product color'])assert.ok(bound.mustNotControl.includes(exclusion));
 f.manifest.items.at(-1).type='reference_video';await assert.rejects(applyAssetResponsibilityBindings(f.root,f.project,f.manifest,f.input),/supported semantic type/);
});

async function generatedFaceFixture() {
 const f=await fixture();
 const story=f.project.artifacts[0];
 await writeJsonAtomic(join(f.root,story.path),{characters:[{characterId:'lead'}],shotPlanning:{mode:'shotlist',shots:[{segmentId:'segment-001',visibleCharacterIds:['lead']}]}});
 story.sha256=await sha256File(join(f.root,story.path));f.input.authorityBindings[0].sha256=story.sha256;
 await writeJsonAtomic(join(f.root,'reviews',story.lockedByReviewId+'.json'),{artifactId:story.id,actor:'human',decision:'approved',artifactSha256:story.sha256});
 const sourceVideo={id:'source-video',type:'reference_video',status:'locked',sha256:'c'.repeat(64)};f.project.artifacts.push(sourceVideo);
 const crop={kind:'exact_source_face_crop_v1',referenceVideoId:sourceVideo.id,referenceVideoSha256:sourceVideo.sha256,
  storyPlanId:story.id,storyPlanSha256:story.sha256,segmentId:'segment-001',characterId:'lead',sourceFrameIndex:1,
  cropBounds:{x:0,y:0,width:10,height:10},decodedRgbSha256:'d'.repeat(64)};
 for(const [id,bytes] of [['source-face','source crop bytes'],['accepted','reconstructed portrait bytes'],['ready','reconstructed portrait bytes']]){
  const path=id+'.png';await writeFile(join(f.root,path),bytes);
  const a={id,type:'project_asset',assetType:id==='source-face'?'character_identity_source_face_crop_v1':'character_front_face_closeup_v1',
   path,sha256:await sha256File(join(f.root,path)),revision:1,status:'locked',lockedByReviewId:'review-'+id,
   characterId:'lead',visualContractVersion:1,mediaKind:'image',visualAuditId:'audit-'+id,
   ...(id==='source-face'?{sourceFaceCrop:crop}:{generatedReconstruction:true,generationInputAllowed:id==='ready'})};
  f.project.artifacts.push(a,{id:a.visualAuditId,type:'asset_visual_audit',revision:1,status:'locked',assetId:id,assetType:a.assetType,
   assetRevision:1,assetSha256:a.sha256,decision:'PASS',inspectionMode:'multimodal_pixels',inspectorContextMode:'clean_zero_context',
   inspectorTaskId:'isolated-pixel-review',observedIdentityCount:1,blockerCount:0,
   checkIds:['single_identity','front_face_closeup','identity_anchor_match','hair_silhouette_consistency','natural_skin_texture','natural_eye_focus','natural_asymmetry_no_plastic_ai_face','no_extra_subject_text_watermark','source_visible_face_hair_only','inferred_microdetail_not_fact_authority'],
   ...(id==='source-face'?{sourceFaceCrop:crop,sourceFaceCropVerified:true}:{})});
  await writeJsonAtomic(join(f.root,'reviews',a.lockedByReviewId+'.json'),{artifactId:id,actor:'human',decision:'approved',artifactSha256:a.sha256});
 }
 const ready=f.project.artifacts.find(a=>a.id==='ready'),parent=f.project.artifacts.find(a=>a.id==='accepted'),source=f.project.artifacts.find(a=>a.id==='source-face');
 Object.assign(ready,{parentAcceptedImageId:parent.id,parentAcceptedImageSha256:parent.sha256,parentAcceptedImageReviewId:parent.lockedByReviewId,
  generationProvenance:{sourceInput:{tag:'Image1',artifactId:source.id,path:source.path,sha256:source.sha256}}});
 f.manifest.items=[{id:ready.id,type:'character_identity_single_view',sourceAssetType:ready.assetType,characterId:'lead',status:'locked',sha256:ready.sha256,lockedByReviewId:ready.lockedByReviewId}];
 f.input.bindings=[{id:ready.id,role:'generated_source_visible_face_hair_identity',sha256:ready.sha256,lockedByReviewId:ready.lockedByReviewId}];
 return {...f,ready,parent,source};
}

test('generated source-visible face/hair role requires exact accepted pixels and retains reconstruction limits',async()=>{
 const f=await generatedFaceFixture();const out=await applyAssetResponsibilityBindings(f.root,f.project,f.manifest,f.input);
 assert.match(out.items[0].responsibility,/face identity and hair silhouette only/);
 assert.ok(!out.items[0].mustNotControl.includes('hair'));
 for(const forbidden of ['wardrobe','body shape','body proportions','scene','first frame','pose','audio','unresolved skin texture as source fact'])assert.ok(out.items[0].mustNotControl.includes(forbidden));
 assert.equal(out.items[0].id,f.ready.id);assert.equal(out.items[0].sha256,f.parent.sha256);
});

test('real manifest compilation retains the generated front-face profile for exact responsibility binding',async()=>{
 const f=await generatedFaceFixture();const story=f.project.artifacts[0];
 const segment={id:'segment-001',status:'locked',lockedByReviewId:'review-segment',previousSegmentId:null,nextSegmentId:null,
  projectAssetIds:[],segmentAssetRequirements:['character_identity_single_view']};
 f.ready.supersedesArtifactId=f.source.id;
 Object.assign(f.project,{workflowVersion:2,segments:[segment],verifiedStoryPlanId:story.id,
  verifiedStoryPlanPayload:{id:story.id,characters:[{characterId:'lead'}],shotPlanning:{mode:'shotlist',shots:[{segmentId:segment.id,visibleCharacterIds:['lead']}]}},
  verifiedStoryPlanPayloadSha256:story.sha256});
 const manifest=compileAssetManifest(f.project,segment);
 assert.equal(manifest.items.length,1);
 assert.equal(manifest.items[0].id,f.ready.id);
 assert.equal(manifest.items[0].type,'character_identity_single_view');
 assert.equal(manifest.items[0].sourceAssetType,'character_front_face_closeup_v1');
 const bound=await applyAssetResponsibilityBindings(f.root,f.project,manifest,f.input);
 assert.equal(bound.items[0].responsibilityRole,'generated_source_visible_face_hair_identity');
 assert.match(bound.items[0].responsibility,/face identity and hair silhouette only/);
 assert.equal(bound.items[0].sha256,f.ready.sha256);
 // A generic profile must not acquire generated-source classification.
 delete f.ready.generatedReconstruction;
 const ordinary=compileAssetManifest(f.project,segment);
 assert.equal(ordinary.items[0].sourceAssetType,undefined);
 await assert.rejects(applyAssetResponsibilityBindings(f.root,f.project,ordinary,f.input),/supported semantic type/);
});

for(const [name,mutate] of [
 ['disabled input',f=>{f.ready.generationInputAllowed=false;}],
 ['non-generated input',f=>{f.ready.generatedReconstruction=false;}],
 ['changed parent SHA',f=>{f.ready.parentAcceptedImageSha256='e'.repeat(64);}],
 ['wrong role',f=>{f.ready.characterId='stranger';f.manifest.items[0].characterId='stranger';}],
 ['wrong source SHA',f=>{f.ready.generationProvenance.sourceInput.sha256='e'.repeat(64);}],
 ['different source segment',f=>{f.source.sourceFaceCrop.segmentId='segment-002';}],
 ['native-crop masquerade',f=>{f.ready.sourceFaceCrop=f.source.sourceFaceCrop;}],
 ['failed pixel audit',f=>{f.project.artifacts.find(a=>a.id==='audit-ready').decision='FAIL';}],
 ['missing reconstruction audit boundary',f=>{f.project.artifacts.find(a=>a.id==='audit-ready').checkIds=[];}],
 ['ambiguous model-ready identity',f=>{f.project.artifacts.push({...f.ready,id:'ready-other'});}],
 ['unapproved parent',f=>{f.parent.status='draft';}]
])test(`generated face/hair role rejects ${name}`,async()=>{
 const f=await generatedFaceFixture();mutate(f);await assert.rejects(applyAssetResponsibilityBindings(f.root,f.project,f.manifest,f.input));
});

test('generated face/hair role rejects system approval and stale story authority',async()=>{
 const f=await generatedFaceFixture();
 await writeJsonAtomic(join(f.root,'reviews',f.parent.lockedByReviewId+'.json'),{artifactId:f.parent.id,actor:'system',machineReviewed:true,decision:'approved',artifactSha256:f.parent.sha256});
 await assert.rejects(applyAssetResponsibilityBindings(f.root,f.project,f.manifest,f.input),/human image approval/);
 const g=await generatedFaceFixture();g.project.artifacts.push({...g.project.artifacts[0],id:'story-new',revision:2});
 await assert.rejects(applyAssetResponsibilityBindings(g.root,g.project,g.manifest,g.input),/latest exact story/);
 const h=await generatedFaceFixture();h.manifest.items[0].responsibilityRole='generated_source_visible_face_hair_identity';h.input.bindings=[];
 await assert.rejects(applyAssetResponsibilityBindings(h.root,h.project,h.manifest,h.input),/explicit exact authority binding/);
});

async function historicalGeneratedManifestFixture() {
 const f=await generatedFaceFixture();
 const segmentation={id:'segmentation',type:'segmentation',revision:1,status:'locked',path:'segmentation.json',lockedByReviewId:'review-segmentation'};
 await writeJsonAtomic(join(f.root,segmentation.path),{segments:['segment-001']});segmentation.sha256=await sha256File(join(f.root,segmentation.path));
 await writeJsonAtomic(join(f.root,'reviews',segmentation.lockedByReviewId+'.json'),{artifactId:segmentation.id,actor:'human',decision:'approved',artifactSha256:segmentation.sha256});
 f.project.artifacts.push(segmentation);
 const original=f.project.artifacts[1];
 const payload={segmentation:{id:segmentation.id,sha256:segmentation.sha256}};
 await writeJsonAtomic(join(f.root,original.path),payload);original.sha256=await sha256File(join(f.root,original.path));f.input.authorityBindings[1].sha256=original.sha256;
 await writeJsonAtomic(join(f.root,'reviews',original.lockedByReviewId+'.json'),{artifactId:original.id,actor:'human',decision:'approved',artifactSha256:original.sha256});
 f.manifest.sourceArtifactIds={segmentation:segmentation.id};
 const previous=await applyAssetResponsibilityBindings(f.root,f.project,f.manifest,f.input);
 const successor={...original,id:'contract-r2',revision:2,path:'contract-r2.json',lockedByReviewId:'review-contract-r2'};
 await writeJsonAtomic(join(f.root,successor.path),{...payload,requiredBindings:['ready']});successor.sha256=await sha256File(join(f.root,successor.path));
 await writeJsonAtomic(join(f.root,'reviews',successor.lockedByReviewId+'.json'),{artifactId:successor.id,actor:'human',decision:'approved',artifactSha256:successor.sha256});
 f.project.artifacts.push(successor);
 return {...f,segmentation,previous,successor};
}

test('generated face/hair manifest migrates to a new contract while historical validation preserves same story and segmentation',async()=>{
 const f=await historicalGeneratedManifestFixture();
 await assert.rejects(applyAssetResponsibilityBindings(f.root,f.project,f.previous,f.input),/latest exact story and segment contract/);
 const verified=await applyAssetResponsibilityBindings(f.root,f.project,f.previous,f.input,{allowHistoricalContractAuthority:true});
 assert.deepEqual(verified,f.previous);
 const currentInput=structuredClone(f.input);
 currentInput.authorityBindings[1]=Object.fromEntries(['id','sha256','lockedByReviewId'].map(k=>[k,f.successor[k]]));
 const revised=await applyAssetResponsibilityBindings(f.root,f.project,f.previous,currentInput);
 assert.equal(revised.responsibilityBindings.authorityBindings[1].id,f.successor.id);
 assert.deepEqual(revised.items,f.previous.items);
});

test('historical generated face/hair validation rejects changed segmentation and stale story',async()=>{
 const f=await historicalGeneratedManifestFixture();f.previous.sourceArtifactIds.segmentation='other-segmentation';
 await assert.rejects(applyAssetResponsibilityBindings(f.root,f.project,f.previous,f.input,{allowHistoricalContractAuthority:true}),/unchanged current segmentation/);
 const changed=await historicalGeneratedManifestFixture();changed.segmentation.sha256='e'.repeat(64);
 await assert.rejects(applyAssetResponsibilityBindings(changed.root,changed.project,changed.previous,changed.input,{allowHistoricalContractAuthority:true}),/unchanged current segmentation/);
 const g=await historicalGeneratedManifestFixture();g.project.artifacts.push({...g.project.artifacts[0],id:'story-r2',revision:2});
 await assert.rejects(applyAssetResponsibilityBindings(g.root,g.project,g.previous,g.input,{allowHistoricalContractAuthority:true}),/exact same current Story/);
});

async function sourceRepairFixture() {
 const f=await fixture();
 const story={directorPlan:{transformMode:'local_edit'},creativeDecision:{referenceWorkflow:{referenceIntent:'source_modification'}},videoSegments:[{segmentId:'segment-001'}]};
 const contract={immutableConstraints:['只修改产品区域，原人物和场景保留'],lockedInputs:[],assetResponsibilities:{wear:'original opening identity wardrobe scene'}};
 await writeFile(join(f.root,'wear.png'),'exact approved repaired opening pixels');
 const asset={id:'wear',type:'segment_asset',assetType:'character_product_state',segmentId:'segment-001',mediaKind:'image',status:'locked',revision:1,path:'wear.png',sha256:await sha256File(join(f.root,'wear.png')),lockedByReviewId:'review-wear',visualAuditId:'audit-wear'};
 f.project.artifacts.push(asset,{id:'audit-wear',type:'asset_visual_audit',status:'locked',revision:1,path:'audit.json',lockedByReviewId:'review-audit',assetId:asset.id,assetType:asset.assetType,assetRevision:1,assetSha256:asset.sha256,decision:'PASS',inspectionMode:'multimodal_pixels',inspectorContextMode:'clean_zero_context',inspectorTaskId:'independent-pixels',observedIdentityCount:1,blockerCount:0});
 await writeJsonAtomic(join(f.root,'reviews/review-wear.json'),{artifactId:asset.id,actor:'human',decision:'approved',artifactSha256:asset.sha256});
 Object.assign(f.manifest.items[0],{scope:'segment',segmentId:'segment-001',mediaKind:'image',sha256:asset.sha256,lockedByReviewId:asset.lockedByReviewId});
 contract.lockedInputs=[{id:asset.id,type:'segment_asset',sha256:asset.sha256}];
 for(const [index,payload]of [story,contract].entries()){
  const a=f.project.artifacts[index];await writeJsonAtomic(join(f.root,a.path),payload);a.sha256=await sha256File(join(f.root,a.path));f.input.authorityBindings[index].sha256=a.sha256;
  await writeJsonAtomic(join(f.root,'reviews',a.lockedByReviewId+'.json'),{artifactId:a.id,actor:'human',decision:'approved',artifactSha256:a.sha256});
 }
 f.input.bindings=[{id:asset.id,role:'source_repaired_opening_canonical',sha256:asset.sha256,lockedByReviewId:asset.lockedByReviewId}];
 return { ...f, story, contract, asset };
}

test('source-repaired opening role gives original visual anchors only via exact approved local-edit authorities',async()=>{
 const f=await sourceRepairFixture();const out=await applyAssetResponsibilityBindings(f.root,f.project,f.manifest,f.input);
 const {declaredResponsibilities}=await import('../../src/services/seedance-package-service.js');
 const controls=declaredResponsibilities([out.items[0]])[f.asset.id].controls;
 assert.deepEqual(controls,['identity','wardrobe','scene_structure','camera_framing','initial_pose','prop_appearance','lighting','character_product_state']);
 assert.ok(!controls.includes('product_structure'));assert.ok(!controls.includes('product_color'));
 assert.ok(out.items[0].mustNotControl.includes('new identity'));assert.ok(out.items[0].mustNotControl.includes('motion clock'));
 assert.equal(out.items[0].sha256,f.asset.sha256);
});

for(const condition of ['global','draft','wrong segment','no audit','stale audit','invalidated story','newer contract','no product','no palette'])test(`source-repaired role rejects ${condition}`,async()=>{
 const f=await sourceRepairFixture();
 if(condition==='global')f.manifest.items[0].scope='project';
 if(condition==='draft')f.asset.status='draft';
 if(condition==='wrong segment')f.asset.segmentId='segment-002';
 if(condition==='no audit')f.project.artifacts=f.project.artifacts.filter(a=>a.id!=='audit-wear');
 if(condition==='stale audit')f.project.artifacts.find(a=>a.id==='audit-wear').assetSha256='e'.repeat(64);
 if(condition==='invalidated story')f.project.artifacts[0].invalidatedByScopeRevisionId='revision-new';
 if(condition==='newer contract')f.project.artifacts.push({...f.project.artifacts[1],id:'contract-latest',revision:2});
 if(condition==='no product')f.manifest.items=f.manifest.items.filter(a=>a.type!=='product_reference');
 if(condition==='no palette')f.manifest.items=f.manifest.items.filter(a=>a.type!=='color_board');
 await assert.rejects(applyAssetResponsibilityBindings(f.root,f.project,f.manifest,f.input));
});

for(const condition of ['wrong transform','wrong reference','not product only','people not protected'])test(`source-repaired role rejects ${condition} approved scope`,async()=>{
 const f=await sourceRepairFixture();
 if(condition==='wrong transform')f.story.directorPlan.transformMode='redesign';
 if(condition==='wrong reference')f.story.creativeDecision.referenceWorkflow.referenceIntent='inspiration_only';
 if(condition==='not product only')f.contract.immutableConstraints=['保留原人物和场景，重新设计整图'];
 if(condition==='people not protected')f.contract.immutableConstraints=['只修改产品区域'];
 for(const [index,payload]of [f.story,f.contract].entries()){
  const a=f.project.artifacts[index];await writeJsonAtomic(join(f.root,a.path),payload);a.sha256=await sha256File(join(f.root,a.path));f.input.authorityBindings[index].sha256=a.sha256;
  await writeJsonAtomic(join(f.root,'reviews',a.lockedByReviewId+'.json'),{artifactId:a.id,actor:'human',decision:'approved',artifactSha256:a.sha256});
 }
 await assert.rejects(applyAssetResponsibilityBindings(f.root,f.project,f.manifest,f.input),/product-only local edit/);
});

test('source-repaired secondary scene role owns no identity, product surface or palette authority',async()=>{
 const f=await sourceRepairFixture();f.input.bindings[0].role='source_repaired_scene_canonical';const out=await applyAssetResponsibilityBindings(f.root,f.project,f.manifest,f.input);
 const {declaredResponsibilities}=await import('../../src/services/seedance-package-service.js');const c=declaredResponsibilities([out.items[0]])[f.asset.id];
 assert.deepEqual(c.controls,['scene_structure','camera_framing','initial_pose','wardrobe_state','prop_position','lighting']);
 for(const forbidden of ['identity','product_structure','product_surface','product_color','action_timing'])assert.ok(!c.controls.includes(forbidden));
 for(const prohibited of ['identity','product structure','product surface','product color','action clock','sound'])assert.ok(c.mustNotControl.includes(prohibited));
 assert.equal(out.items[0].id,f.asset.id);assert.equal(out.items[0].sha256,f.asset.sha256);
});
for(const condition of ['global','draft','wrong segment','missing audit','no canonical product','no palette'])test(`source repaired scene role rejects ${condition}`,async()=>{
 const f=await sourceRepairFixture();f.input.bindings[0].role='source_repaired_scene_canonical';
 if(condition==='global')f.manifest.items[0].scope='project';
 if(condition==='draft')f.asset.status='draft';
 if(condition==='wrong segment')f.asset.segmentId='unbound-old-segment';
 if(condition==='missing audit')f.project.artifacts=f.project.artifacts.filter(a=>a.id!=='audit-wear');
 if(condition==='no canonical product')f.manifest.items=f.manifest.items.filter(a=>a.type!=='product_reference');
 if(condition==='no palette')f.manifest.items=f.manifest.items.filter(a=>a.type!=='color_board');
 await assert.rejects(applyAssetResponsibilityBindings(f.root,f.project,f.manifest,f.input));
});

test('historical responsibility verification is explicit, exact same Story/segmentation, and never changes normal current-authority rules',async()=>{
 const f=await sourceRepairFixture();const seg={id:'seg-current',type:'segmentation',revision:1,status:'locked',path:'seg-current.json',lockedByReviewId:'review-seg-current'};await writeJsonAtomic(join(f.root,seg.path),{});seg.sha256=await sha256File(join(f.root,seg.path));await writeJsonAtomic(join(f.root,'reviews/review-seg-current.json'),{actor:'human',decision:'approved',artifactId:seg.id,artifactSha256:seg.sha256});f.project.artifacts.push(seg);f.manifest.sourceArtifactIds={segmentation:seg.id};
 f.contract.segmentation={id:seg.id,sha256:seg.sha256};const old=f.project.artifacts[1];await writeJsonAtomic(join(f.root,old.path),f.contract);old.sha256=await sha256File(join(f.root,old.path));await writeJsonAtomic(join(f.root,'reviews',old.lockedByReviewId+'.json'),{actor:'human',decision:'approved',artifactId:old.id,artifactSha256:old.sha256});f.input.authorityBindings[1].sha256=old.sha256;
 const next={...old,id:'contract-current',revision:2,path:'contract-current.json',lockedByReviewId:'review-contract-current'};await writeJsonAtomic(join(f.root,next.path),f.contract);next.sha256=await sha256File(join(f.root,next.path));await writeJsonAtomic(join(f.root,'reviews',next.lockedByReviewId+'.json'),{actor:'human',decision:'approved',artifactId:next.id,artifactSha256:next.sha256});f.project.artifacts.push(next);
 await assert.rejects(applyAssetResponsibilityBindings(f.root,f.project,f.manifest,f.input),/current exact/);
 const historical=await applyAssetResponsibilityBindings(f.root,f.project,f.manifest,f.input,{allowHistoricalContractAuthority:true});assert.equal(historical.items[0].responsibilityRole,'source_repaired_opening_canonical');
 f.manifest.sourceArtifactIds.segmentation='other';await assert.rejects(applyAssetResponsibilityBindings(f.root,f.project,f.manifest,f.input,{allowHistoricalContractAuthority:true}),/unchanged current segmentation/);f.manifest.sourceArtifactIds.segmentation=seg.id;
 const currentInput=structuredClone(f.input);currentInput.authorityBindings[1]={id:next.id,sha256:next.sha256,lockedByReviewId:next.lockedByReviewId};assert.equal((await applyAssetResponsibilityBindings(f.root,f.project,f.manifest,currentInput)).items[0].responsibilityRole,'source_repaired_opening_canonical');
 const newStory={...f.project.artifacts[0],id:'new-story',revision:2};f.project.artifacts.push(newStory);await assert.rejects(applyAssetResponsibilityBindings(f.root,f.project,f.manifest,f.input,{allowHistoricalContractAuthority:true}),/same current Story/);
});
