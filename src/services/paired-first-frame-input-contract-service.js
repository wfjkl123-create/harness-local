import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { readFile } from 'node:fs/promises';
import { isDeepStrictEqual } from 'node:util';
import { currentArtifactsOf } from '../domain/current-artifact.js';
import { requireMatchingAssetVisualAudit } from '../domain/asset-visual-audit.js';
import { storyPlanSegmentationFingerprint } from '../domain/story-plan.js';
import { readJson, writeJsonAtomic } from '../storage/json-store.js';
import { sha256File, sha256Text } from '../storage/checksum.js';
import { verifyLockedArtifact, inspectArtifactFile } from './artifact-file-service.js';
import { registerArtifact } from './intake-service.js';
import { autoLockArtifact } from './review-service.js';

const proofs = new WeakMap();
const ensure = (condition, message) => { if (!condition) throw new Error(message); };
const binding = a => ({ id: a.id, revision: a.revision, sha256: a.sha256, lockedByReviewId: a.lockedByReviewId });
const same = (a, b) => isDeepStrictEqual(a, b);
const sha = value => createHash('sha256').update(value).digest('hex');
const reviewPath = a => `reviews/${encodeURIComponent(a.lockedByReviewId)}.json`;
export const pairedFirstFramePayloadSha = value => sha256Text(JSON.stringify(value));

async function lockedBinding(root, artifact, human = false) {
  ensure(artifact, 'paired first-frame evidence artifact missing');
  await verifyLockedArtifact(root, artifact);
  const path = reviewPath(artifact);
  const review = await readJson(join(root, path));
  ensure(!human || review.actor === 'human' && review.decision === 'approved', 'paired first-frame planning requires exact human approval');
  return { ...binding(artifact), reviewSha256: await sha256File(join(root, path)) };
}

async function documentAt(root, path) {
  const file = await inspectArtifactFile(root, path);
  return { path, sha256: file.sha256, value: await readJson(file.path) };
}

function assertScope(brief, story, segmentId) {
  const cast = story.characters?.map(c => c.characterId ?? c.id);
  const shots = story.shotPlanning?.shots;
  const segments = story.videoSegments;
  const required = story.assetPlan?.filter(a => a.decision === 'required');
  const names = required?.map(a => a.assetType).sort();
  ensure(brief.id === story.creativeBriefId && Array.isArray(cast) && cast.length === 2 && new Set(cast).size === 2
    && cast.every(c => typeof c === 'string' && c.length > 0)
    && segments?.length === 1 && segments[0].segmentId === segmentId
    && shots?.length === 1 && shots[0].segmentId === segmentId
    && same([...(shots[0].visibleCharacterIds ?? shots[0].characterIds ?? [])].sort(), [...cast].sort())
    && same(names, ['character_board', 'first_frame_state', 'product_reference']),
  'paired first-frame scope requires one approved two-character shot and exactly three declared asset roles');
  const briefText = JSON.stringify(brief.lockedConstraints ?? []);
  const scope = story.finalExecutionDecision?.assetScopeBasis ?? '';
  const castReason = required.find(a => a.assetType === 'character_board')?.reason ?? '';
  const frameReason = required.find(a => a.assetType === 'first_frame_state')?.reason ?? '';
  const affirmativeControl=(brief.lockedConstraints??[]).some(v=>typeof v==='string'
    && /^首帧\s*[＋+]\s*文本(?:控制)?(?:[；;。]|$)|^first.frame\s*\+\s*text(?: control)?(?:[.;]|$)/i.test(v));
  ensure(affirmativeControl
    && /双人|two.person/i.test(castReason) && /一张|1张|one/i.test(castReason)
    && !/(?:禁止|不得|不采用|不要).{0,8}(?:双人|首帧|三张)|(?:not|forbid).{0,8}(?:two.person|first.frame)/i.test(castReason+frameReason+scope)
    && /三张|三样|3张|three/i.test(scope) && /唯一.*输入|sole.*input/i.test(frameReason)
    && /原视频.*截帧.*分析|source.*analysis.only/i.test(briefText),
  'paired first-frame scope lacks human-approved three-image, sole-first-frame and source-analysis-only decisions');
  ensure(segments[0].continuityStrategy === 'canonical_open'
    && segments[0].startSec === 0 && Number.isFinite(segments[0].endSec)
    && segments[0].endSec >= 4 && segments[0].endSec <= 15,
  'paired first-frame contract only supports an initial 4-15 second single shot');
  return { characterIds: [...cast].sort(), shotId: shots[0].shotId, durationSec: segments[0].endSec };
}

async function imageProof(root, project, asset, role, identityCount) {
  ensure(asset?.status === 'locked' && asset.mediaKind === 'image'
    && !asset.sourceVideoId && !asset.handoffId && asset.observed !== true && asset.provenance !== 'raw_tail_frame',
  'paired first-frame requires canonical image assets, never source-video or tail derivatives');
  const approved = await lockedBinding(root, asset);
  const file = await inspectArtifactFile(root, asset.path);
  const bytes = await readFile(file.path);
  ensure(bytes.length > 24 && bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]))
    && bytes.subarray(12,16).toString() === 'IHDR' && bytes.readUInt32BE(16) > 0 && bytes.readUInt32BE(20) > 0,
  'paired first-frame requires actual PNG image bytes');
  const audit = requireMatchingAssetVisualAudit(project, asset);
  ensure(!audit.audit && audit.decision === 'PASS' && audit.inspectionMode === 'multimodal_pixels'
    && audit.inspectorContextMode === 'clean_zero_context' && audit.observedIdentityCount === identityCount
    && audit.blockerCount === 0, 'paired first-frame requires independent exact-count pixel PASS without exceptions');
  const auditBinding = await lockedBinding(root, audit);
  const payload = await readJson(join(root, audit.path));
  ensure(['id','assetId','assetType','assetRevision','assetSha256','decision','inspectionMode','inspectorContextMode',
    'inspectorTaskId','observedIdentityCount','blockerCount'].every(k => payload[k] === audit[k])
    && Array.isArray(payload.checks) && payload.checks.every(c => c.result !== 'FAIL'),
  'paired first-frame pixel payload differs from exact registered PASS');
  const requiredChecks = role === 'firstFrame'
    ? ['asset_role_fidelity','identity_wardrobe_match','product_visible_fidelity','opening_action_readiness','eyeline_and_composition','no_text_watermark']
    : ['asset_role_fidelity'];
  ensure(requiredChecks.every(id => payload.checks.some(c => c.id === id && c.result === 'PASS' && c.evidence)),
    'paired first-frame pixel audit lacks required visible-state evidence');
  return { ...approved, role, path: asset.path, assetType: asset.assetType, pixelAudit: auditBinding };
}

async function uploadProof(root, path, asset, expectedNodeId) {
  const doc = await documentAt(root, path);
  const node = doc.value;
  const url = node.data?.url?.[0] ?? node.cdnUrl;
  const meta = node.data?.resourceMeta?.items?.[0] ?? node.resourceMeta?.items?.[0];
  const bytes = await readFile((await inspectArtifactFile(root, asset.path)).path);
  ensure(node.nodeKey === expectedNodeId && typeof url === 'string' && meta?.hashSha1 === createHash('sha1').update(bytes).digest('hex')
    && meta.mimeType === 'image/png' && meta.byteSize === bytes.length,
  'paired first-frame upload node does not prove exact local image bytes');
  return { path: doc.path, sha256: doc.sha256, nodeId: node.nodeKey, url };
}

async function creationProof(root, asset, evidence, expectedInputs, uploads) {
  ensure(evidence && typeof evidence.requestPath === 'string' && typeof evidence.completionPath === 'string'
    && typeof evidence.receiptPath === 'string', 'paired first-frame requires complete image creation evidence paths');
  const request = await documentAt(root, evidence.requestPath);
  const completion = await documentAt(root, evidence.completionPath);
  const receipt = await documentAt(root, evidence.receiptPath);
  const r = request.value, n = completion.value, p = n.data?.params, t = n.data?.taskInfo, out = receipt.value.output;
  const normalizeModel=v=>String(v??'').toLowerCase().replace(/[\s._-]/g,'').replace(/^doubao/,'');
  const declaredModel=r.modelKey??r.model??asset.sourceGeneration?.model;
  ensure(r.lint?.decision === 'PASS' && r.count === 1 && r.autoRetry === false
    && r.promptSha256 === sha(r.prompt) && p?.prompt === r.prompt && p.count === 1 && p.modeType === 'image2image'
    && n.nodeKey === asset.sourceGeneration?.nodeKey && t?.taskId === asset.sourceGeneration?.taskId
    && t.status === 2 && t.loading === false && n.data.url?.length === 1
    && receipt.value.nodeKey === n.nodeKey && (receipt.value.taskId ?? receipt.value.taskInfo?.taskId) === t.taskId
    && receipt.value.requestFingerprint === r.requestFingerprint
    && out?.path === asset.path && out.sha256 === asset.sha256 && out.url === n.data.url[0]
    && asset.sourceGeneration?.provider==='LibTV official CLI'
    && (receipt.value.provider===undefined || receipt.value.provider==='LibTV official CLI')
    && normalizeModel(p.model)===normalizeModel(declaredModel)
    && normalizeModel(receipt.value.model)===normalizeModel(asset.sourceGeneration.model)
    && p.settings?.quality===r.outputSpec?.quality && p.settings?.ratio===r.outputSpec?.aspectRatio
    && r.inputBindings?.length === expectedInputs.length && p.imageList?.length === expectedInputs.length
    && p.imageListOrder?.length === expectedInputs.length && !(p.videoList ?? []).length && !(p.audioList ?? []).length,
  'paired first-frame creation request, completed CLI task or output receipt does not match');
  for (const [i, input] of expectedInputs.entries()) {
    const ref = r.inputBindings[i], upload = uploads[i];
    ensure(ref.artifactId === input.id && ref.path === input.path && ref.sha256 === input.sha256
      && ref.tag === `Image${i + 1}` && p.imageListOrder[i] === upload.nodeId
      && p.imageList[i].nodeId === upload.nodeId && p.imageList[i].url === upload.url,
    'paired first-frame ordered input/reference responsibility changed');
  }
  return { request: { path: request.path, sha256: request.sha256 }, completion: { path: completion.path, sha256: completion.sha256 },
    receipt: { path: receipt.path, sha256: receipt.sha256 }, requestFingerprint: r.requestFingerprint,
    promptSha256: r.promptSha256, nodeKey: n.nodeKey, taskId: t.taskId };
}

async function collect(root, project, options) {
  const current = currentArtifactsOf(project.artifacts);
  const story = current.find(a => a.id === options.storyPlanId && a.type === 'story_plan');
  ensure(story, 'paired first-frame requires current exact Story Plan');
  const storyPlanBinding = await lockedBinding(root, story, true);
  const storyPayload = await readJson(join(root, story.path));
  const brief = current.find(a => a.id === storyPayload.creativeBriefId && a.type === 'creative_brief');
  const creativeBriefBinding = await lockedBinding(root, brief, true);
  const briefPayload = await readJson(join(root, brief.path));
  const scope = assertScope(briefPayload, storyPayload, options.segmentId);
  const segmentations = current.filter(a => a.type === 'segmentation' && a.status === 'locked');
  ensure(segmentations.length === 1, 'paired first-frame requires exactly one current locked segmentation');
  const segmentationBinding = await lockedBinding(root, segmentations[0]);
  const segmentation = await readJson(join(root, segmentations[0].path));
  const segment = segmentation.segments?.find(s => s.id === options.segmentId);
  const storySegment=storyPayload.videoSegments[0];
  ensure(segment && segmentation.segments.length === 1 && segment.status === 'locked' && segment.duration === scope.durationSec
    && segmentation.storyPlanBinding?.storyPlanId === story.id
    && segmentation.storyPlanBinding?.storyPlanSemanticSha256===storyPlanSegmentationFingerprint(storyPayload)
    && segment.startState?.sourceStartSec===storySegment.startSec && segment.endState?.sourceEndSec===storySegment.endSec
    && same(segment.timeRange,[storySegment.startSec,storySegment.endSec])
    && (segment.sceneIds===undefined || same(segment.sceneIds,storySegment.sceneIds))
    && segment.continuityStrategy === 'canonical_open',
  'paired first-frame canonical segment and story scope differ: segmentation semantic fingerprint or source window mismatch');
  const roles = [['cast',options.castAssetId,'project_asset','cast_overview',2],
    ['product',options.productAssetId,'project_asset','product_reference',0],
    ['firstFrame',options.firstFrameAssetId,'segment_asset','paired_opening_frame_v1',2]];
  ensure(new Set(roles.map(r => r[1])).size === 3, 'paired first-frame assets must be three distinct bindings');
  const assets = {}, inputs = [];
  for (const [role,id,type,assetType,count] of roles) {
    const a = current.find(a => a.id === id);
    ensure(a?.type === type && a.assetType === assetType && (role !== 'firstFrame' || a.segmentId === segment.id),
      `paired first-frame ${role} asset role/type mismatch`);
    assets[role] = a;
    inputs.push(await imageProof(root, project, a, role, count));
  }
  ensure(same(assets.firstFrame.sourceBindings, [assets.cast, assets.product].map(a => ({id:a.id,revision:a.revision,sha256:a.sha256}))),
    'paired first-frame registered creation source bindings changed');
  const e = options.evidence;
  ensure(e?.productUploadPath && e?.castUploadPath, 'paired first-frame requires both exact upload readbacks');
  const castRequest = (await documentAt(root, e.cast.requestPath)).value;
  const frameRequest = (await documentAt(root, e.firstFrame.requestPath)).value;
  const castCompletion = (await documentAt(root, e.cast.completionPath)).value;
  const frameCompletion = (await documentAt(root, e.firstFrame.completionPath)).value;
  const productUpload = await uploadProof(root, e.productUploadPath, assets.product, castCompletion.data?.params?.imageListOrder?.[0]);
  const castUpload = await uploadProof(root, e.castUploadPath, assets.cast, frameCompletion.data?.params?.imageListOrder?.[0]);
  ensure(castRequest.inputBindings?.[0]?.artifactId === assets.product.id && frameRequest.inputBindings?.[0]?.artifactId === assets.cast.id,
    'paired first-frame declared image authority mismatch');
  const creation = { cast: await creationProof(root, assets.cast, e.cast, [assets.product], [productUpload]),
    firstFrame: await creationProof(root, assets.firstFrame, e.firstFrame, [assets.cast,assets.product], [castUpload,productUpload]) };
  return { story, storyPayload, briefPayload, segment, source: {creativeBriefBinding,storyPlanBinding,segmentationBinding,
    segmentId:segment.id,characterIds:scope.characterIds,shotId:scope.shotId,durationSec:scope.durationSec,inputs,
    uploads:{product:productUpload,cast:castUpload},creation} };
}

export async function createPairedFirstFrameInputContract(root, options) {
  ensure(/^[A-Za-z0-9_-]+$/.test(options.id ?? ''), 'safe paired first-frame contract ID required');
  const project = await readJson(join(root,'project-state.json'));
  const story = currentArtifactsOf(project.artifacts).find(a => a.type === 'story_plan' && a.status === 'locked');
  ensure(story, 'paired first-frame current story missing');
  const spec = {...options,storyPlanId:story.id}; delete spec.apply;
  const actual = await collect(root,project,spec);
  const document = {id:options.id,kind:'paired_first_frame_input_contract',version:1,projectId:project.projectId,
    inputStrategy:'singleImage2video',runtimeAssetId:options.firstFrameAssetId,selection:spec,...actual.source};
  if (!options.apply) return {status:'DRY_RUN',contract:document};
  const existing = currentArtifactsOf(project.artifacts).filter(a => a.type === 'asset_input_contract' && a.segmentId === options.segmentId);
  ensure(existing.length <= 1, 'multiple current paired first-frame input contracts');
  if (existing.length) {
    const existingDocument=await readJson((await inspectArtifactFile(root,existing[0].path)).path);
    if(existing[0].status==='draft') {
      ensure(existing[0].id===options.id && same(existingDocument,document),'another or changed draft paired first-frame contract already exists');
      const review=await autoLockArtifact(root,existing[0].id,'Recovered verified paired opening-image input contract; no paid generation permission.');
      return {status:'RECOVERED',artifact:{...existing[0],status:'locked',lockedByReviewId:review.id},contract:document};
    }
    const loaded = await loadPairedFirstFrameInputContract(root,project,story,options.segmentId);
    ensure(loaded && same(loaded.document,document), 'another or changed paired first-frame contract already exists');
    return {status:'ALREADY_CREATED',contract:loaded.document};
  }
  const path=`planning/input-contracts/${options.id}.json`;
  const prior=await readJson(join(root,path)).catch(err=>err.code==='ENOENT'?null:Promise.reject(err));
  ensure(!prior || same(prior,document), 'paired first-frame contract path already contains different evidence');
  if(!prior) await writeJsonAtomic(join(root,path),document);
  const artifact=await registerArtifact(root,{id:options.id,type:'asset_input_contract',segmentId:options.segmentId,
    revision:1,status:'draft',path,contractKind:document.kind});
  // Revalidate immediately before the existing system auto-lock service acts.
  ensure(same((await collect(root,await readJson(join(root,'project-state.json')),spec)).source,actual.source),
    'paired first-frame inputs changed before contract lock');
  const review=await autoLockArtifact(root,artifact.id,'Verified paired opening-image input contract; not human approval or paid generation permission.');
  return {status:'CREATED',artifact:{...artifact,status:'locked',lockedByReviewId:review.id},contract:document};
}

export async function loadPairedFirstFrameInputContract(root,project,story,segmentId) {
  const contracts=currentArtifactsOf(project.artifacts).filter(a=>a.type==='asset_input_contract' && a.segmentId===segmentId);
  const found=[];
  for(const artifact of contracts){ const d=await readJson((await inspectArtifactFile(root,artifact.path)).path);if(d.kind==='paired_first_frame_input_contract')found.push({artifact,document:d}); }
  ensure(found.length<=1,'multiple current paired first-frame input contracts');
  if(!found.length)return null;
  ensure(contracts.length===1,'paired first-frame contract cannot coexist with another input contract');
  const {artifact,document}=found[0];const contractBinding=await lockedBinding(root,artifact);
  ensure(document.version===1 && document.id===artifact.id && document.projectId===project.projectId
    && document.segmentId===segmentId && document.storyPlanBinding.id===story.id
    && document.inputStrategy==='singleImage2video' && document.runtimeAssetId===document.selection?.firstFrameAssetId,
  'paired first-frame contract identity/scope changed');
  const actual=await collect(root,project,document.selection);
  const expected={id:document.id,kind:document.kind,version:1,projectId:project.projectId,inputStrategy:'singleImage2video',
    runtimeAssetId:document.selection.firstFrameAssetId,selection:document.selection,...actual.source};
  ensure(same(document,expected),'paired first-frame current approvals, pixels or creation provenance changed');
  const c={contractBinding,document,payloadSha256:pairedFirstFramePayloadSha(document)};
  proofs.set(c,{artifacts:structuredClone(project.artifacts),story:structuredClone(actual.story),payload:structuredClone(actual.storyPayload),segment:structuredClone(actual.segment)});
  return c;
}

export function assertPairedFirstFrameContractForManifest(project,story,segment,contract) {
  const proof=proofs.get(contract);
  ensure(proof && same(proof.artifacts,project.artifacts) && same(binding(proof.story),binding(story))
    && same(proof.segment,segment) && proof.payload.id===story.id
    && project.verifiedStoryPlanId===story.id && project.verifiedStoryPlanPayloadSha256===story.sha256
    && same(proof.payload,project.verifiedStoryPlanPayload), 'paired first-frame compilation requires freshly verified exact contract proof');
  return contract;
}

export function pairedFirstFrameManifestItems(contract) {
  const d=contract.document;
  return d.inputs.map(ref=>({id:ref.id,revision:ref.revision,sha256:ref.sha256,lockedByReviewId:ref.lockedByReviewId,
    type:ref.role==='firstFrame'?'paired_opening_frame':ref.assetType,sourceAssetType:ref.assetType,
    scope:ref.role==='firstFrame'?'segment':'project',...(ref.role==='firstFrame'?{segmentId:d.segmentId,
      segmentationId:d.segmentationBinding.id,segmentationSha256:d.segmentationBinding.sha256}:{}),
    status:'locked',path:ref.path,mediaKind:'image',visualAuditId:ref.pixelAudit.id,
    required:ref.role==='firstFrame',excludeFromGeneration:ref.role!=='firstFrame',requiredEvidence:ref.role!=='firstFrame',
    responsibility:ref.role==='firstFrame'?'approved paired opening state: visible identities, wardrobe, product appearance, scene and initial positions':`non-runtime ${ref.role} creation-lineage evidence only`,
    mustNotControl:ref.role==='firstFrame'?['unapproved dialogue','unapproved future motion','hidden body or product structure']:['runtime media','video camera movement','dialogue','future motion']}));
}

export function compilePairedFirstFrameManifest(project,story,segment,contract=project.verifiedPairedFirstFrameInputContract) {
  assertPairedFirstFrameContractForManifest(project,story,segment,contract);
  const d=contract.document;const frame=d.inputs.find(i=>i.role==='firstFrame');
  return {id:`${segment.id}-asset-manifest`,segmentId:segment.id,status:'awaiting_review',inputMode:'singleImage2video',
    storyPlanBinding:binding(story),sourceArtifactIds:{script:story.id,shotlist:story.id,segmentation:d.segmentationBinding.id},
    pairedFirstFrameInputContract:contract,firstFrameState:{kind:'paired_first_frame_input',version:1,
      assetId:frame.id,assetRevision:frame.revision,assetSha256:frame.sha256,profileId:'paired_opening_frame_v1',
      contractId:contract.contractBinding.id,contractSha256:contract.contractBinding.sha256,
      storyPlanId:story.id,storyPlanSha256:story.sha256,segmentationId:d.segmentationBinding.id,segmentationSha256:d.segmentationBinding.sha256},
    observedHandoffId:null,canonicalHdRestorationHandoffId:null,handoffReconciliationId:null,items:pairedFirstFrameManifestItems(contract)};
}

export function assertPairedFirstFrameManifest(manifest) {
  const c=manifest?.pairedFirstFrameInputContract,d=c?.document;
  ensure(d && Array.isArray(d.inputs) && d.inputs.length===3 && new Set(d.inputs.map(i=>i.id)).size===3
    && same(d.inputs.map(i=>i.role).sort(),['cast','firstFrame','product'])
    && Array.isArray(d.characterIds) && d.characterIds.length===2 && new Set(d.characterIds).size===2
    && d.inputs.every(i=>/^[a-f0-9]{64}$/.test(i.sha256??'') && Number.isInteger(i.revision) && i.revision>0)
    && d.inputs.find(i=>i.role==='firstFrame').id===d.runtimeAssetId,
  'paired first-frame manifest requires exact three roles and two character identities');
  const f=d.inputs.find(i=>i.role==='firstFrame');
  const expectedFrame={kind:'paired_first_frame_input',version:1,assetId:f.id,assetRevision:f.revision,assetSha256:f.sha256,
    profileId:'paired_opening_frame_v1',contractId:c.contractBinding?.id,contractSha256:c.contractBinding?.sha256,
    storyPlanId:d.storyPlanBinding?.id,storyPlanSha256:d.storyPlanBinding?.sha256,
    segmentationId:d.segmentationBinding?.id,segmentationSha256:d.segmentationBinding?.sha256};
  ensure(d?.kind==='paired_first_frame_input_contract' && c.payloadSha256===pairedFirstFramePayloadSha(d)
    && manifest.inputMode==='singleImage2video' && manifest.segmentId===d.segmentId
    && same(manifest.firstFrameState,expectedFrame)
    && manifest.sourceArtifactIds?.script===d.storyPlanBinding.id && manifest.sourceArtifactIds?.shotlist===d.storyPlanBinding.id
    && manifest.sourceArtifactIds?.segmentation===d.segmentationBinding.id
    && same(manifest.items,pairedFirstFrameManifestItems(c)), 'paired first-frame manifest runtime image or evidence roles changed');
  return manifest;
}

export async function verifyPairedFirstFrameManifest(root,project,manifest) {
  if(!manifest.pairedFirstFrameInputContract)return false;
  assertPairedFirstFrameManifest(manifest);
  const story=currentArtifactsOf(project.artifacts).find(a=>a.id===manifest.sourceArtifactIds?.shotlist && a.type==='story_plan');
  ensure(story,'paired first-frame manifest current story missing');
  const loaded=await loadPairedFirstFrameInputContract(root,project,story,manifest.segmentId);
  ensure(loaded && same(loaded,manifest.pairedFirstFrameInputContract),'paired first-frame serialized contract differs from current proof');
  const proof=proofs.get(loaded);
  const context={...project,verifiedStoryPlanId:story.id,verifiedStoryPlanPayloadSha256:story.sha256,verifiedStoryPlanPayload:proof.payload};
  const expected=compilePairedFirstFrameManifest(context,story,proof.segment,loaded);
  for(const key of ['firstFrameState','sourceArtifactIds','storyPlanBinding','inputMode','items'])ensure(same(manifest[key],expected[key]),`paired first-frame manifest ${key} changed`);
  return true;
}
