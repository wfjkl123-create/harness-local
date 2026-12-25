import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, mkdir, writeFile, readFile, rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
import {initializeProject} from '../../src/services/project-service.js';
import {readJson,writeJsonAtomic} from '../../src/storage/json-store.js';
import {materializeApprovedAssetManifest} from '../../src/services/asset-manifest-materialization-service.js';
import {rebindAssetManifest} from '../../src/services/asset-manifest-rebind-service.js';
import {verifyAssetManifestEvidence} from '../../src/services/asset-manifest-evidence-service.js';
const sha=v=>createHash('sha256').update(v).digest('hex');
const manifestSha=v=>sha(`${JSON.stringify(v,null,2)}\n`);

async function fixture(t) {
 const root=await mkdtemp(join(tmpdir(),'materialize-pending-rebind-'));
 t.after(()=>rm(root,{recursive:true,force:true}));
 await initializeProject(root,{projectId:'PENDING-REBIND'});
 await mkdir(join(root,'assets'),{recursive:true});
 async function asset(id,actor='human') {
  const bytes=`accepted pixels for ${id}`;
  const a={id,type:'project_asset',assetType:'product_reference',revision:1,status:'locked',path:`assets/${id}.png`,sha256:sha(bytes),lockedByReviewId:`review-${id}`};
  await writeFile(join(root,a.path),bytes);
  await writeJsonAtomic(join(root,'reviews',`${a.lockedByReviewId}.json`),{id:a.lockedByReviewId,artifactId:id,actor,decision:'approved',artifactSha256:a.sha256,...(actor==='system'?{machineReviewed:true}:{})});
  const s=await readJson(join(root,'project-state.json'));s.artifacts.push(a);await writeJsonAtomic(join(root,'project-state.json'),s);
  return {id:a.id,type:a.assetType,scope:'project',status:'locked',revision:a.revision,path:a.path,sha256:a.sha256,lockedByReviewId:a.lockedByReviewId,mediaKind:'image',responsibility:'product structure only',mustNotControl:['identity','sound']};
 }
 const item=await asset('human-product');
 const initial={id:'segment-002-asset-manifest',segmentId:'segment-002',status:'awaiting_review',sourceArtifactIds:{script:'story-v8',shotlist:'story-v8',segmentation:'seg-v1'},items:[item]};
 const original=await materializeApprovedAssetManifest(root,'segment-002',{compileManifest:async()=>structuredClone(initial)});
 const next={...structuredClone(initial),sourceArtifactIds:{...initial.sourceArtifactIds,segmentation:'seg-v3'}};
 async function stage(candidate=next) {return rebindAssetManifest(root,'segment-002','technical current canonical segmentation rebind; same human-approved files',{compileManifest:async()=>structuredClone(candidate)});}
 return {root,asset,initial,original,next,stage,path:join(root,'assets','segment-002-asset-manifest.json')};
}

async function materialize(f,compiled=f.next) {return materializeApprovedAssetManifest(f.root,'segment-002',{compileManifest:async()=>structuredClone(compiled)});}

test('supported exact pending rebind rematerializes a system checkpoint bridge and retains the original receipts',async t=>{
 const f=await fixture(t);assert.equal(f.original.review.actor,'system');assert.equal(f.original.review.delegatedByCheckpoint,'checkpoint_assets');
 const evidence=await f.stage();assert.equal(evidence.nextManifestSha256,manifestSha(f.next));
 const snapshotBefore=await readFile(join(f.root,evidence.previousSnapshotPath),'utf8');
 assert.equal(sha(snapshotBefore),evidence.previousManifestSha256);
 const stateBefore=await readFile(join(f.root,'project-state.json'),'utf8');
 const result=await materialize(f);
 assert.equal(result.manifest.status,'locked');assert.equal(result.review.actor,'system');assert.equal(result.review.machineReviewed,true);assert.equal(result.review.delegatedByCheckpoint,'checkpoint_assets');
 assert.deepEqual(result.manifest.items,f.original.manifest.items);assert.deepEqual(result.review.sourceAssetReviewIds,[f.next.items[0].lockedByReviewId]);
 assert.notEqual(result.review.id,f.original.review.id);assert.equal(result.manifest.sourceArtifactIds.segmentation,'seg-v3');
 assert.equal(await readFile(join(f.root,evidence.previousSnapshotPath),'utf8'),snapshotBefore);assert.equal(await readFile(join(f.root,'project-state.json'),'utf8'),stateBefore);
 assert.deepEqual(await readJson(join(f.root,'reviews',`${f.original.review.id}.json`)),f.original.review);
 await verifyAssetManifestEvidence(f.root,await readJson(join(f.root,'project-state.json')),result.manifest,'assets/segment-002-asset-manifest.json');
});

for(const [name,alter,error] of [
 ['forged nextManifestSHA',async(f,e)=>{e.nextManifestSha256='0'.repeat(64);await writeJsonAtomic(join(f.root,'evidence','asset-manifest-rebinds',`${e.id}.json`),e);},/awaiting-review/],
 ['corrupt old snapshot',async(f,e)=>{const v=await readJson(join(f.root,e.previousSnapshotPath));v.items[0].responsibility='tampered';await writeJsonAtomic(join(f.root,e.previousSnapshotPath),v);},/snapshot checksum/],
 ['current canonical compilation differs from pending',async f=>{f.compiled={...structuredClone(f.next),observedHandoffId:'unexpected'};},/differs from current canonical/],
 ['ordinary awaiting manifest without evidence',async f=>{await rm(join(f.root,'evidence','asset-manifest-rebinds'),{recursive:true,force:true});},/awaiting-review/]
]) test(`pending rebind bridge rejects ${name} without overwriting candidate`,async t=>{
 const f=await fixture(t);const evidence=await f.stage();await alter(f,evidence);const before=await readFile(f.path,'utf8');
 await assert.rejects(materialize(f,f.compiled??f.next),error);assert.equal(await readFile(f.path,'utf8'),before);
});

test('pending rebind refuses a newly added locked input lacking exact human approval',async t=>{
 const f=await fixture(t);const systemItem=await f.asset('new-system-product','system');f.next.items.push(systemItem);
 const evidence=await f.stage();assert.equal(evidence.nextManifestSha256,manifestSha(f.next));
 const before=await readFile(f.path,'utf8');await assert.rejects(materialize(f),/lacks an exact human approval/);assert.equal(await readFile(f.path,'utf8'),before);
});
