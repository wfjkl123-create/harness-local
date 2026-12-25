import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, mkdir, writeFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {verifyContractAssetManifestSegmentation} from '../../src/services/segment-contract-service.js';
import {storyPlanSegmentationFingerprint} from '../../src/domain/story-plan.js';

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'same-segment-camera-'));
  t.after(() => rm(root, {recursive:true, force:true}));
  await mkdir(join(root,'reviews'));
  async function locked(id,type,payload,extra={},actor='human') {
    const bytes = typeof payload==='string'?payload:JSON.stringify(payload);
    const a={id,type,revision:1,status:'locked',path:`${id}.json`,lockedByReviewId:`review-${id}`,sha256:createHash('sha256').update(bytes).digest('hex'),...extra};
    await writeFile(join(root,a.path),bytes);
    await writeFile(join(root,'reviews',`${a.lockedByReviewId}.json`),JSON.stringify({artifactId:id,actor,decision:'approved',artifactSha256:a.sha256,...(actor==='system'?{autoLocked:true}:{})}));
    return a;
  }
  const storyPayload={id:'story-plan-v8',videoSegments:[{segmentId:'segment-003'}]};
  const story=await locked('story-plan-v8','story_plan',storyPayload);
  const asset=await locked('strap-frame-v3','segment_asset','exact accepted pixels',{assetType:'camera_blocking',segmentId:'segment-003',mediaKind:'image',visualAuditId:'audit-frame'});
  const auditPayload={id:'audit-frame',kind:'asset_visual_audit',assetId:asset.id,assetType:asset.assetType,assetRevision:1,assetSha256:asset.sha256,decision:'PASS',inspectionMode:'multimodal_pixels',inspectorContextMode:'clean_zero_context',inspectorTaskId:'/independent/pixels',observedIdentityCount:0,blockerCount:0,checks:[{id:'asset_role_fidelity',result:'PASS',evidence:'exact frame inspected'}],reviewedAt:'2026-10-12T01:00:00Z'};
  const audit=await locked('audit-frame','asset_visual_audit',auditPayload,{...auditPayload,kind:undefined},'system');
  const canonical={storyPlanBinding:{storyPlanId:story.id,storyPlanSemanticSha256:storyPlanSegmentationFingerprint(storyPayload)},segments:[{id:'segment-003',status:'locked',projectAssetIds:[asset.id]}]};
  const segmentation=await locked('segmentation-v3','segmentation',canonical);
  const state={artifacts:[story,asset,audit,segmentation]};
  const item={id:asset.id,type:'camera_blocking',scope:'segment',segmentId:asset.segmentId,status:'locked',revision:asset.revision,path:asset.path,sha256:asset.sha256,lockedByReviewId:asset.lockedByReviewId};
  const candidate={status:'locked',segmentId:'segment-003',sourceArtifactIds:{segmentation:segmentation.id,script:story.id,shotlist:story.id},items:[item]};
  async function replaceCanonical() {
    const bytes=JSON.stringify(canonical);segmentation.sha256=createHash('sha256').update(bytes).digest('hex');
    await writeFile(join(root,segmentation.path),bytes);
    await writeFile(join(root,'reviews',`${segmentation.lockedByReviewId}.json`),JSON.stringify({artifactId:segmentation.id,actor:'human',decision:'approved',artifactSha256:segmentation.sha256}));
  }
  return {root,state,asset,audit,item,candidate,segmentation,canonical,replaceCanonical};
}
const check=f=>verifyContractAssetManifestSegmentation(f.root,f.state,f.candidate,f.segmentation,'segment-003');

test('explicit current same-segment camera asset is accepted without altering its human-approved metadata',async t=>{
 const f=await fixture(t);const before=structuredClone(f.state);assert.equal(await check(f),true);assert.deepEqual(f.state,before);assert.equal(Object.hasOwn(f.asset,'segmentationId'),false);
});
for(const [name,change] of [
 ['changed item SHA',async f=>{f.item.sha256='0'.repeat(64);}],
 ['changed file bytes',async f=>{await writeFile(join(f.root,f.asset.path),'different pixels');}],
 ['cross-segment artifact',async f=>{f.asset.segmentId='segment-002';f.item.segmentId='segment-002';}],
 ['unlisted canonical asset',async f=>{f.canonical.segments[0].projectAssetIds=[];await f.replaceCanonical();}],
 ['historical segmentation stamps',async f=>{f.asset.segmentationId=f.item.segmentationId='old-segment';f.asset.segmentationSha256=f.item.segmentationSha256='a'.repeat(64);}],
 ['partially declared segmentation stamp',async f=>{f.item.segmentationId='old-segment';}],
 ['stale manifest Story binding',async f=>{f.candidate.sourceArtifactIds.script='story-plan-v7';}],
 ['stale semantic Story binding',async f=>{f.canonical.storyPlanBinding.storyPlanSemanticSha256='b'.repeat(64);await f.replaceCanonical();}],
 ['invalidated pixel audit',async f=>{f.audit.invalidatedByScopeRevisionId='scope-change';}],
 ['FAIL pixel audit',async f=>{f.audit.decision='FAIL';}],
 ['non-human asset review',async f=>{await writeFile(join(f.root,'reviews',`${f.asset.lockedByReviewId}.json`),JSON.stringify({artifactId:f.asset.id,actor:'system',machineReviewed:true,decision:'approved',artifactSha256:f.asset.sha256}));}]
]) test(`same-segment camera proof rejects ${name}`,async t=>{const f=await fixture(t);await change(f);await assert.rejects(check(f));});
