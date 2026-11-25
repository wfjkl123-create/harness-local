import { requireIndependentCreativeAudit } from './independent-creative-audit-service.js';
import { requireThirdPartyPromptAudit } from './third-party-prompt-audit-service.js';
import { assertWanFirstOnlyVoiceContract } from './video-generation-service.js';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { readJson } from '../storage/json-store.js';
import { inspectArtifactFile, verifyLockedArtifact } from './artifact-file-service.js';
import { compileSeedanceMediaBoundPrompt, assertSeedanceSourcePromptReferences } from './seedance-media-binding-service.js';
import { requireCleanSeedanceExecutionPrompt, requireSeedanceNarrativePerformancePrompt } from './seedance-prompt-lint-service.js';
import { assertExecutionControlContract } from '../domain/execution-control-contract.js';
import { selectedExecutionPackageId } from './execution-package-selection.js';
import { assertLibTvOperationSpec } from './operation-spec-service.js';

const hash = text => createHash('sha256').update(text).digest('hex');
async function exact(root, ref) {
  const file = await inspectArtifactFile(root, ref.path);
  if (file.sha256 !== ref.sha256) throw new Error(`provenance checksum changed: ${ref.path}`);
  return readFile(file.path, 'utf8');
}
async function locked(root, state, id, type) {
  const matches = state.artifacts.filter(a => a.id === id);
  if (matches.length !== 1 || matches[0].type !== type || matches[0].invalidatedByScopeRevisionId || (type === 'story_plan' && matches[0].supersededByArtifactId)) throw new Error(`invalid locked ${type}: ${id}`);
  await verifyLockedArtifact(root, matches[0]);
  return matches[0];
}
// Compiles truthful story generationUnits; never synthesizes legacy segments or approvals.
export async function compileWan3StoryExecution(root, recipe) {
  const modeType = recipe.modeType ?? 'frames2video';
  if (!['frames2video', 'mixed2video'].includes(modeType)) throw new Error('unsupported explicit Wan story mode');
  const state = await readJson(resolve(root, 'project-state.json'));
  const storyArtifact = await locked(root, state, recipe.storyArtifactId, 'story_plan');
  const oldArtifact = await locked(root, state, recipe.sourcePackageArtifactId, 'execution_package');
  const story = JSON.parse(await exact(root, storyArtifact));
  const old = JSON.parse(await exact(root, oldArtifact));
  const units = (story.generationUnits ?? []).filter(u => u.id === recipe.segmentId);
  if (units.length !== 1 || old.segmentId !== recipe.segmentId || oldArtifact.segmentId !== recipe.segmentId) throw new Error('exact story generation unit and source package required');
  const unit = units[0];
  if (unit.cameraCount !== 1 || old.executionControlContract?.generatedUnitShotCount !== 1) throw new Error('Wan adapter supports single take only');
  if (!Number.isInteger(old.duration) || old.duration !== unit.durationSec || old.ratio !== unit.aspectRatio || old.resolution !== '480p' || unit.resolution !== '480p' || old.duration < 2 || old.duration > 30 || old.generateAudio !== true) throw new Error('story/source parameters disagree or unsupported Wan parameters');
  const source = await exact(root, recipe.prompt);
  if (source !== await exact(root, old.compiledFrom.prompt)) throw new Error('approved source prompt must remain byte-identical');
  const bindingText = await exact(root, recipe.mediaBinding);
  if (bindingText !== await exact(root, old.compiledFrom.mediaBinding)) throw new Error('approved media binding must remain byte-identical');
  const binding = JSON.parse(bindingText);
  const imageCount = binding.images?.length;
  if (!(modeType === 'mixed2video' ? imageCount >= 1 && imageCount <= 2 : imageCount === 1) || binding.audios?.length !== 1 || binding.videos?.length !== 0) throw new Error('Wan story voice route requires one or two mixed images (one frame image) and one audio');
  const media = [];
  for (const item of [...binding.images, ...binding.audios]) {
    const artifacts = state.artifacts.filter(a => a.id === item.assetId);
    if (artifacts.length !== 1 || artifacts[0].invalidatedByScopeRevisionId || artifacts[0].supersededByArtifactId || artifacts[0].generationInputAllowed === false || artifacts[0].excludeFromGeneration === true || artifacts[0].videoBindingAllowed === false) throw new Error('media authority missing or forbidden');
    await verifyLockedArtifact(root, artifacts[0]);
    if (artifacts[0].path !== item.path || artifacts[0].sha256 !== item.sha256 || item.status !== 'locked') throw new Error('media binding differs from locked artifact');
    media.push({ id:item.assetId,path:item.path,sha256:item.sha256,status:'locked',...(item.durationSec ? {durationSec:item.durationSec}: {}) });
  }
  if (new Set(media.map(item => item.sha256)).size !== media.length) throw new Error('ambiguous duplicate media');
  assertSeedanceSourcePromptReferences(source);
  const ids = [...source.matchAll(/@素材\[([^\]]+)\]/g)].map(x=>x[1]);
  if (JSON.stringify([...new Set(ids)].sort()) !== JSON.stringify(media.map(x=>x.id).sort())) throw new Error('source media references mismatch');
  const capability = JSON.parse(await exact(root, recipe.capabilityEvidence));
  const properties = capability.schema?.properties;
  const slots = properties?.modeType?.items?.[modeType];
  const modeSupported = modeType === 'frames2video' ? slots?.[0] === 1 : Array.isArray(slots) && slots[0] <= media.length && slots[1] >= media.length;
  if (capability.modelKey !== 'wanx3.0' || capability.modality !== 'video' || !properties?.resolution?.enum?.includes('480P') || !modeSupported || old.duration < properties.duration?.min || old.duration > properties.duration?.max || !Number.isFinite(properties.duration?.max)) throw new Error('exact Wan selected-mode 480P capability evidence required');
  const control = {version:1,plannedShotCount:1,generatedUnitShotCount:1,executionUnitStrategy:'single_take',requiresIndependentShotControl:false,platformCapability:{surface:'libtv',profileId:'wan-3-libtv-v1',parameter:'multi_shots',evidence:`${recipe.capabilityEvidence.path} SHA256 ${recipe.capabilityEvidence.sha256}`,exposed:false,enabled:false}};
  assertExecutionControlContract(control);
  const base = {projectId:state.projectId,segmentId:unit.id,executionUnitId:unit.id,model:'Wan 3.0',videoModelProfileId:'wan-3-libtv-v1',modeType,inputMode:modeType,duration:old.duration,ratio:old.ratio,resolution:'480p',generateAudio:true,enableSound:true,imageInputs:media.slice(0,imageCount),videoInputs:[],audioInputs:media.slice(imageCount),responsibilityMap:old.responsibilityMap,executionControlContract:control};
  const bound = compileSeedanceMediaBoundPrompt(source, base);
  requireCleanSeedanceExecutionPrompt(bound.text,{bindings:bound.bindings});
  requireSeedanceNarrativePerformancePrompt(bound.text);
  return {schemaVersion:1,kind:'wan3_story_execution_package',...base,recipe:structuredClone(recipe),compiledFrom:{story:{id:storyArtifact.id,path:storyArtifact.path,sha256:storyArtifact.sha256},sourcePackage:{id:oldArtifact.id,path:oldArtifact.path,sha256:oldArtifact.sha256},prompt:recipe.prompt,mediaBinding:recipe.mediaBinding},...(modeType === 'frames2video' ? {frameControlContract:{version:1,mode:'first_only',firstFrameAssetId:media[0].id,firstFrameSha256:media[0].sha256,voiceReferenceAssetId:media[1].id,voiceReferenceSha256:media[1].sha256,voiceReferenceEffectVerified:false}} : {}),...(recipe.executionPromptPath ? {executionPromptPath:recipe.executionPromptPath}: {}),mediaBindingContractVersion:bound.contractVersion,mediaBindings:bound.bindings,executionPrompt:bound.text,executionPromptSha256:hash(bound.text),remainingLimitations:['Voice reference transport is experimental; timbre fidelity and omission of source words require generated-output review.',modeType === 'frames2video' ? 'First-frame binding does not establish identity or performance fidelity throughout the output.' : 'Mixed visual references do not lock a first or last frame; identity and performance fidelity require generated-output review.','Current scope holds, new independent prompt audit and exact-node paid authorization remain required.'],canvasPreparationAllowed:false,paidGenerationSubmitted:false};
}

// Local structural validation is deliberately separate from the executable inspector.
export async function inspectWan3StoryDraft(root, value) {
  const rebuilt = await compileWan3StoryExecution(root,value.recipe);
  if (JSON.stringify(value) !== JSON.stringify(rebuilt)) throw new Error('Wan package differs from deterministic compilation');
  const spec = await readJson(resolve(root,'brief/operation-spec.json'));
  return {structuralStatus:'PASS',segmentId:value.segmentId,scopeHeld:spec.inputConstraints?.heldSegmentIds?.includes(value.segmentId) === true,registered:false,canvasPreparationAllowed:false,paidGenerationAllowed:false};
}

async function inspectBoundWanPackage(root, segmentId, {libtvProjectUuid,nodeName,model='Wan 3.0'}={}) {
  if (model !== 'Wan 3.0' || !/^[a-f0-9]{32}$/i.test(libtvProjectUuid ?? '') || !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(nodeName ?? '')) throw new Error('invalid Wan canvas target');
  const state = await readJson(resolve(root,'project-state.json'));
  const spec = await readJson(resolve(root,'brief/operation-spec.json'));
  if (spec.inputConstraints?.heldSegmentIds?.includes(segmentId)) throw new Error('segment_input_preparation_held');
  const selected = selectedExecutionPackageId(spec,segmentId);
  if (!selected) throw new Error('Wan execution requires explicit package selection');
  const artifact = await locked(root,state,selected,'execution_package');
  if (artifact.segmentId !== segmentId || artifact.supersededByArtifactId) throw new Error('selected package segment/current mismatch');
  const value = JSON.parse(await exact(root,artifact));
  if (value.kind !== 'wan3_story_execution_package' || value.segmentId !== segmentId) throw new Error('wrong Wan execution package');
  await inspectWan3StoryDraft(root,value);
  if (!value.executionPromptPath || await exact(root,{path:value.executionPromptPath,sha256:value.executionPromptSha256}) !== value.executionPrompt) throw new Error('exact execution prompt file required');
  if (value.modeType === 'frames2video') assertWanFirstOnlyVoiceContract(model,value.frameControlContract,{images:value.imageInputs,audio:value.audioInputs,videos:[]});
  const generationContract = {provider:'libtv',transport:'official_cli',projectUuid:libtvProjectUuid,nodeName,model,modeType:value.modeType,...(value.frameControlContract ? {frameControlContract:value.frameControlContract} : {}),request:{duration:value.duration,ratio:value.ratio,resolution:'480P',enableSound:true,count:1,extendPrompt:0}};
  const fingerprint = {segmentId,executionUnitId:segmentId,videoModelProfileId:value.videoModelProfileId,generationContract,...(value.frameControlContract ? {frameControlContract:value.frameControlContract} : {}),executionControlContract:value.executionControlContract,packagePath:artifact.path,packageSha256:artifact.sha256,sourcePromptPath:value.recipe.prompt.path,sourcePromptSha256:value.recipe.prompt.sha256,executionPromptPath:value.executionPromptPath,executionPromptSha256:value.executionPromptSha256,promptPath:value.executionPromptPath,promptSha256:value.executionPromptSha256,inputMedia:{images:value.imageInputs.map(({id,path,sha256})=>({id,path,sha256})),videos:[],audio:value.audioInputs.map(({id,path,sha256})=>({id,path,sha256}))}};
  fingerprint.sha256=hash(JSON.stringify(fingerprint));
  const result = {value,fingerprint,input:{prompt:value.executionPrompt,duration:value.duration,ratio:value.ratio,resolution:'480p',generateAudio:true,imageInputs:value.imageInputs.map(x=>resolve(root,x.path)),videoInputs:[],audioInputs:value.audioInputs.map(x=>resolve(root,x.path))},plan:{executor:'libtv',mutatesLibTv:false,requiresPaidApproval:true,generationContract}};
  await assertLibTvOperationSpec(root,result,model);
  return result;
}

// Audit preparation exposes evidence only, never the input/plan accepted by canvas services.
export async function inspectWan3StoryAuditEvidence(root, segmentId, options) {
  const {value,fingerprint}=await inspectBoundWanPackage(root,segmentId,options);
  return {value,fingerprint,auditPreparationOnly:true,canvasPreparationAllowed:false};
}
export async function inspectWan3StoryExecutionPackage(root, segmentId, options) {
  const result=await inspectBoundWanPackage(root,segmentId,options);
  result.fingerprint.independentCreativeAudit=await requireIndependentCreativeAudit(root,segmentId,result.fingerprint);
  result.fingerprint.thirdPartyPromptAudit=await requireThirdPartyPromptAudit(root,segmentId,result.fingerprint);
  delete result.fingerprint.sha256;
  result.fingerprint.sha256=hash(JSON.stringify(result.fingerprint));
  return result;
}
