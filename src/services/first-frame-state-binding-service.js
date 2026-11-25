import { join, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { assertFirstFrameStateSelection } from '../domain/first-frame-state-binding.js';
import { currentArtifactsOf } from '../domain/current-artifact.js';
import { requireMatchingAssetVisualAudit } from '../domain/asset-visual-audit.js';
import { storyPlanSegmentationFingerprint } from '../domain/story-plan.js';
import { readJson } from '../storage/json-store.js';
import { inspectArtifactFile, verifyLockedArtifact } from './artifact-file-service.js';
import { verifyPairedFirstFrameManifest } from './paired-first-frame-input-contract-service.js';

async function humanLocked(root, project, artifact) {
  if (!artifact) throw new Error('first-frame provenance asset is missing');
  await verifyLockedArtifact(root, artifact);
  const review = await readJson(join(root, 'reviews', `${encodeURIComponent(artifact.lockedByReviewId)}.json`));
  if (review.actor !== 'human') throw new Error(`first-frame inputs require exact human approval: ${artifact.id}`);
  const matching = requireMatchingAssetVisualAudit(project, artifact);
  const audit = matching.audit ?? matching;
  await verifyLockedArtifact(root, audit);
  return audit;
}

async function provenanceDocument(root, provenance, prefix) {
  const inspected = await inspectArtifactFile(root, provenance[`${prefix}Path`]);
  if (inspected.sha256 !== provenance[`${prefix}Sha256`]) throw new Error(`first-frame ${prefix} checksum changed`);
  return readJson(inspected.path);
}

// Adoption is separate from creation: historical request/profile/FAIL evidence stay immutable.
async function reviewedStaticReuseInputs(root, project, segment, asset, story, provenance, assets) {
  const reuse = await provenanceDocument(root, provenance, 'reviewedStaticReuse');
  const source = assets.find(a => a.id === reuse.sourceAssetId);
  if (reuse.kind !== 'reviewed_static_frame_reuse' || reuse.version !== 1
    || reuse.profileId !== 'reviewed_static_reuse_v1'
    || reuse.assetId !== asset.id || reuse.assetSha256 !== asset.sha256
    || reuse.storyPlanId !== story.id || reuse.storyPlanSha256 !== story.sha256
    || asset.reuseSourceAssetId !== source?.id || asset.unchangedPixels !== true
    || !source || source.type !== 'segment_asset' || source.assetType !== 'camera_blocking'
    || source.segmentId !== segment.id || source.path !== asset.path || source.sha256 !== asset.sha256
    || source.mediaKind !== undefined && source.mediaKind !== 'image'
    || reuse.sourceAssetSha256 !== source.sha256 || source.observed === true
    || source.sourceVideoId || source.handoffId || source.provenance === 'raw_tail_frame'
    || reuse.initialVisibleStateOnly !== true || reuse.unverifiedProductMicrostructure !== true) {
    throw new Error('reviewed static reuse requires same-byte static provenance and current story; never raw video/tail authority');
  }
  const sourceFile = await inspectArtifactFile(root, source.path);
  if (sourceFile.sha256 !== source.sha256) throw new Error('reviewed static source checksum changed');
  // Older image_gen descriptors may omit mediaKind. Only this explicit adoption
  // route can establish image transport from the human-locked unchanged bytes.
  const pixels = await readFile(sourceFile.path);
  const extension = extname(source.path).toLowerCase();
  const png = pixels.length > 24 && pixels.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
    && pixels.subarray(12, 16).toString('ascii') === 'IHDR' && pixels.readUInt32BE(16) > 0 && pixels.readUInt32BE(20) > 0;
  const jpeg = pixels.length > 4 && pixels[0] === 255 && pixels[1] === 216 && pixels[2] === 255
    && pixels[pixels.length - 2] === 255 && pixels[pixels.length - 1] === 217;
  if (!(extension === '.png' && png || ['.jpg', '.jpeg'].includes(extension) && jpeg)) {
    throw new Error('reviewed static reuse requires actual PNG/JPEG image bytes and matching extension');
  }

  const scope = await provenanceDocument(root, reuse, 'scopeEvidence');
  const storyPayload = await readJson(join(root, story.path));
  const shots = (storyPayload.shotPlanning?.shots ?? []).filter(s => s.segmentId === segment.id);
  if (shots.length !== 1 || !shots[0].shotId || shots[0].shotId !== scope.shotId) {
    throw new Error('reviewed static reuse scope must match the exact current Story Plan shot');
  }
  const matching = requireMatchingAssetVisualAudit(project, asset);
  const auditAsset = matching.audit ?? matching;
  const audit = await readJson(join(root, auditAsset.path));
  if (asset.acceptanceScopeEvidencePath !== reuse.scopeEvidencePath
    || scope.kind !== 'user_shot_acceptance_scope_confirmation' || scope.shotId !== audit.scope?.shotId
    || scope.answer !== audit.scope?.userAnswer || scope.productSpecificationUnchanged !== true
    || !Array.isArray(scope.deferredToShoulderCloseup) || scope.deferredToShoulderCloseup.length === 0
    || audit.scope?.evidencePath !== reuse.scopeEvidencePath || audit.scope?.mediumShotOnly !== true
    || audit.scope?.unchangedPixels !== true || audit.scope?.reuseSourceAssetId !== source.id
    || !Array.isArray(audit.scope?.deferred) || audit.scope.deferred.length === 0) {
    throw new Error('reviewed static reuse requires the exact human medium-shot scope and independent PASS scope');
  }
  const plan = await provenanceDocument(root, provenance, 'plan');
  const capability = project.artifacts.find(a => a.id === plan.capabilityBinding?.id && a.type === 'capability_manifest');
  if (!capability || plan.capabilityBinding.storyPlanId !== story.id || plan.capabilityBinding.storyPlanSha256 !== story.sha256
    || capability.storyPlanId !== story.id || capability.storyPlanSha256 !== story.sha256) {
    throw new Error('reviewed static reuse original plan must bind the exact current Story Plan capability');
  }
  await verifyLockedArtifact(root, capability);
  const requests = (plan.requests ?? []).filter(r => r.id === provenance.requestId);
  const request = requests[0];
  const receipt = await provenanceDocument(root, provenance, 'toolReceipt');
  if (requests.length !== 1 || request.atomicAssetId !== source.id || request.segmentId !== segment.id
    || request.profileId !== 'camera_blocking_v1' || reuse.sourceProfileId !== request.profileId
    || request.operation !== 'create' || request.count !== 1 || request.outputSpec?.frameCount !== 1
    || request.lint?.decision !== 'PASS' || request.requestFingerprint !== source.requestFingerprint
    || request.promptSha256 !== source.promptSha256
    || receipt.kind !== 'actual_builtin_image_tool_receipt' || receipt.tool !== 'image_gen.imagegen'
    || receipt.requestFingerprint !== request.requestFingerprint || receipt.promptSha256 !== request.promptSha256
    || receipt.actualPrompt !== request.prompt
    || createHash('sha256').update(request.prompt ?? '').digest('hex') !== request.promptSha256
    || receipt.outputPath !== source.path || receipt.outputSha256 !== source.sha256) {
    throw new Error('reviewed static reuse creation request/tool receipt provenance changed');
  }
  const inputs = request.inputBindings ?? [];
  const roles = reuse.canonicalInputRoles ?? {};
  const roleValues = Object.values(roles);
  if (inputs.length === 0 || new Set(inputs.map(i => i.artifactId)).size !== inputs.length
    || JSON.stringify(receipt.actualReferencedImagePaths) !== JSON.stringify(inputs.map(i => resolve(root, i.path)))
    || JSON.stringify(source.canonicalSourceIds) !== JSON.stringify(inputs.map(i => i.artifactId))
    || Object.keys(roles).length !== inputs.length || !roleValues.includes('identity')
    || roleValues.filter(r => r === 'scene').length !== 1
    || roleValues.filter(r => r === 'product_appearance').length !== 1
    || roleValues.filter(r => r === 'product_structure').length !== 1) {
    throw new Error('reviewed static reuse requires complete actual canonical input provenance');
  }
  const visibleCast = shots[0].visibleCharacterIds ?? shots[0].characterIds;
  const inputCast = inputs.filter(i => roles[i.artifactId] === 'identity')
    .map(i => assets.find(a => a.id === i.artifactId)?.characterId);
  if (!Array.isArray(visibleCast) || visibleCast.length === 0 || inputCast.some(id => !id)
    || new Set(inputCast).size !== inputCast.length
    || JSON.stringify([...inputCast].sort()) !== JSON.stringify([...visibleCast].sort())) {
    throw new Error('reviewed static reuse identities must match every current visible Story Plan role');
  }
  for (const input of inputs) {
    const canonical = assets.find(a => a.id === input.artifactId);
    const types = { identity: ['character_identity_single_view', 'character_front_face_closeup_v1'],
      scene: ['scene_multiview'], product_appearance: ['product_reference'],
      product_structure: ['product_reference'] }[roles[input.artifactId]];
    if (!types || !canonical || canonical.type !== 'project_asset' || !types.includes(canonical.assetType)
      || canonical.path !== input.path || canonical.sha256 !== input.sha256
      || canonical.observed === true || canonical.sourceVideoId || canonical.handoffId
      || canonical.provenance === 'raw_tail_frame') throw new Error('reviewed static reuse canonical role/checksum mismatch');
    if (roles[input.artifactId] === 'identity'
      && (!/inner face/i.test(input.primaryRole ?? '') || !Array.isArray(input.transfer) || input.transfer.length === 0
        || input.transfer.some(value => !/^only(?:\s+[a-z-]+){0,4}\s+inner face identity$/i.test(value.trim()))
        || !Array.isArray(input.ignore) || !input.ignore.some(value => /clothing|wardrobe/i.test(value)))) {
      throw new Error('reviewed static reuse identity input must transfer inner face only and ignore clothing');
    }
    await humanLocked(root, project, canonical);
  }
  return inputs;
}

// Opt-in bridge for an independently approved, canonical-derived static state.
// It does not mutate the media artifact or relax legacy segmentation filtering.
export async function bindFirstFrameStateManifest(root, project, segment, manifest, options = {}) {
  if (options.axisEvidenceAssetId !== undefined && segment.frameControlCandidate?.mode !== 'frames2video') {
    throw new Error('explicit axis evidence is supported only by the approved frames2video route');
  }
  if (segment.frameControlCandidate?.mode === 'frames2video' && options.allowHistorical !== true) {
    if (segment.firstFrameProvenance || manifest.firstFrameState) throw new Error('frames2video cannot reuse a single-frame bridge');
    const candidate = segment.frameControlCandidate;
    if (candidate.plannedMediaCount !== 2 || JSON.stringify(candidate.mediaOrder) !== JSON.stringify(['first_frame', 'last_frame'])) {
      throw new Error('frames2video selection requires exact first/last order and two frames');
    }
    const ids = ['first', 'last'].map(role => {
      const sourceId = candidate[`${role}FrameAssetId`];
      return options.resolvedAssetSuccessorMap?.[sourceId] ?? sourceId;
    });
    const current = currentArtifactsOf(project.artifacts);
    const story = current.find(asset => asset.id === manifest.sourceArtifactIds?.shotlist
      && asset.type === 'story_plan' && asset.status === 'locked');
    if (!story) throw new Error('frames2video requires current locked Story Plan binding');
    await verifyLockedArtifact(root, story);
    const selected = ids.map(id => {
      const asset = current.find(asset => asset.id === id);
      if (!asset || asset.status !== 'locked' || asset.type !== 'segment_asset' || asset.assetType !== 'camera_blocking'
        || asset.mediaKind !== 'image' || asset.segmentId !== segment.id
        || asset.storyPlanId !== story.id || asset.storyPlanSha256 !== story.sha256) {
        throw new Error('frames2video endpoints must be exact current story-bound locked segment images');
      }
      const existing = manifest.items.find(item => item.id === id);
      if (existing && (existing.sha256 !== asset.sha256 || existing.path !== asset.path)) {
        throw new Error('frames2video endpoint differs from its existing manifest evidence');
      }
      return { ...existing, id: asset.id, type: 'camera_blocking', scope: 'segment', segmentId: segment.id,
        status: 'locked', revision: asset.revision, path: asset.path, sha256: asset.sha256,
        lockedByReviewId: asset.lockedByReviewId, mediaKind: 'image', visualContractVersion: 1,
        visualAuditId: asset.visualAuditId, required: true, excludeFromGeneration: false,
        responsibility: ids[0] === id ? 'approved first-frame state' : 'approved last-frame state',
        mustNotControl: ['unapproved dialogue', 'unapproved future motion', 'raw previous tail identity'] };
    });
    let axisEvidence = null;
    if (options.axisEvidenceAssetId !== undefined) {
      const asset = current.find(asset => asset.id === options.axisEvidenceAssetId);
      if (!asset || asset.type !== 'segment_asset' || asset.assetType !== 'dialogue_axis_board'
        || asset.mediaKind !== 'image' || asset.segmentId !== segment.id
        || asset.storyPlanId !== story.id || asset.storyPlanSha256 !== story.sha256) {
        throw new Error('explicit axis evidence must be an exact current story-bound segment dialogue axis image');
      }
      const axisAudit = await humanLocked(root, project, asset);
      axisEvidence = { id: asset.id, type: 'dialogue_axis_board', scope: 'segment', segmentId: segment.id,
        status: 'locked', revision: asset.revision, path: asset.path, sha256: asset.sha256,
        lockedByReviewId: asset.lockedByReviewId, mediaKind: 'image', visualContractVersion: 1,
        visualAuditId: axisAudit.id, required: false, excludeFromGeneration: true,
        requiredEvidence: true, responsibility: 'approved schematic dialogue axis evidence only',
        mustNotControl: ['runtime media', 'identity', 'product appearance', 'measured geometry'],
        excludeFromGenerationReason: 'technical Gate3 axis evidence; first-last execution binds exactly two approved endpoint images' };
    }
    const frameControlContract = { firstFrameAssetId: ids[0], firstFrameSha256: selected[0].sha256,
      lastFrameAssetId: ids[1], lastFrameSha256: selected[1].sha256 };
    const bound = { ...manifest, inputMode: 'frames2video', frameControlContract,
      ...(axisEvidence ? { axisEvidenceAssetId: axisEvidence.id } : {}),
      items: [...manifest.items.filter(item => !ids.includes(item.id))
        .filter(item => !axisEvidence || item.id !== axisEvidence.id)
        .filter(item => !(item.id === `${segment.id}-camera_blocking` && item.type === 'camera_blocking'
          && item.status === 'awaiting_review' && !item.path && !item.sha256
          && !project.artifacts.some(asset => asset.id === item.id)))
        .filter(item => !(axisEvidence && item.id === `${segment.id}-dialogue_axis_board` && item.type === 'dialogue_axis_board'
          && item.status === 'awaiting_review' && !item.path && !item.sha256
          && !project.artifacts.some(asset => asset.id === item.id)))
        .map(item => ({ ...item, required: false, excludeFromGeneration: true,
          excludeFromGenerationReason: 'locked canonical review evidence; first-last execution binds exactly two approved endpoint images' })), ...selected, ...(axisEvidence ? [axisEvidence] : [])] };
    await verifyFirstFrameStateManifest(root, project, bound);
    return bound;
  }
  const selection = assertFirstFrameStateSelection(segment);
  if (!selection) return manifest;
  const current = currentArtifactsOf(project.artifacts);
  const segmentation = options.allowHistorical === true
    ? project.artifacts.find(a => a.id === manifest.sourceArtifactIds.segmentation && a.type === 'segmentation' && a.status === 'locked')
    : current.filter(a => a.type === 'segmentation' && a.status === 'locked').sort((a, b) => b.revision - a.revision)[0];
  if (!segmentation || manifest.sourceArtifactIds.segmentation !== segmentation.id) throw new Error('first-frame manifest requires current segmentation');
  await verifyLockedArtifact(root, segmentation);
  const canonical = await readJson(join(root, segmentation.path));
  const boundSegment = canonical.segments.find(s => s.id === segment.id);
  if (!boundSegment || boundSegment.status !== 'locked'
    || JSON.stringify(assertFirstFrameStateSelection(boundSegment)) !== JSON.stringify(selection)) throw new Error('first-frame selection does not match current locked segment');
  const story = (options.allowHistorical === true ? project.artifacts : current)
    .find(a => a.id === manifest.sourceArtifactIds.shotlist && a.type === 'story_plan' && a.status === 'locked');
  if (!story || canonical.storyPlanBinding?.storyPlanId !== story.id) throw new Error('first-frame requires current Story Plan binding');
  await verifyLockedArtifact(root, story);
  if (storyPlanSegmentationFingerprint(await readJson(join(root, story.path))) !== canonical.storyPlanBinding.storyPlanSemanticSha256) throw new Error('first-frame Story Plan semantic binding changed');
  const provenanceAssets = options.allowHistorical === true ? project.artifacts : current;
  const asset = provenanceAssets.find(a => a.id === selection.assetId);
  const reused = selection.provenance.profileId === 'reviewed_static_reuse_v1';
  if (!asset || asset.type !== 'segment_asset' || asset.assetType !== 'camera_blocking'
    || !(asset.mediaKind === 'image' || reused && asset.mediaKind === undefined)
    || asset.segmentId !== segment.id || asset.sha256 !== selection.sha256
    || asset.observed === true || asset.sourceVideoId || asset.handoffId || asset.provenance === 'raw_tail_frame') throw new Error('first-frame must be the exact canonical-derived segment state image, never a raw tail frame');
  await humanLocked(root, project, asset);
  let inputs;
  if (reused) {
    inputs = await reviewedStaticReuseInputs(root, project, segment, asset, story, selection.provenance, provenanceAssets);
  } else {
    const plan = await provenanceDocument(root, selection.provenance, 'plan');
    const requests = (plan.requests ?? []).filter(r => r.id === selection.provenance.requestId);
    const request = requests[0];
    if (requests.length !== 1 || request.assetId !== asset.id || request.segmentId !== segment.id
      || request.profileId !== 'first_frame_state_v1' || request.operation !== 'create'
      || request.outputSpec?.count !== 1 || request.lint?.decision !== 'PASS') throw new Error('first-frame provenance must name one validated static-state create request');
    const executionManifest = await provenanceDocument(root, selection.provenance, 'executionManifest');
    const executions = (Array.isArray(executionManifest) ? executionManifest : []).filter(r => r.id === asset.id);
    const execution = executions[0];
    const history = await provenanceDocument(root, selection.provenance, 'executionHistory');
    const records = (history.records ?? []).filter(r => r.id === asset.id && r.outputSha256 === asset.sha256);
    const record = records[0];
    if (executions.length !== 1 || records.length !== 1 || record.operation !== 'create'
      || record.outputPath !== asset.path || execution.requestFingerprint !== request.requestFingerprint
      || record.compiledRequestFingerprint !== request.requestFingerprint
      || record.planPath !== selection.provenance.planPath || record.planSha256 !== selection.provenance.planSha256
      || record.promptPath !== execution.path || record.promptSha256 !== execution.promptSha256
      || JSON.stringify(record.inputBindings) !== JSON.stringify(request.inputBindings)) throw new Error('first-frame execution provenance does not match exact request/output');
    const prompt = await inspectArtifactFile(root, execution.path);
    if (prompt.sha256 !== execution.promptSha256) throw new Error('first-frame executed prompt checksum changed');
    inputs = request.inputBindings ?? [];
    if (inputs.length === 0 || new Set(inputs.map(i => i.artifactId)).size !== inputs.length
      || JSON.stringify(execution.refs) !== JSON.stringify(inputs.map(i => resolve(root, i.path)))) throw new Error('first-frame canonical input provenance is incomplete');
  }
  // A sole-frame binding carries actual canonical provenance, not an unmade
  // legacy axis-board placeholder. Registered controls are retained and still
  // subject to the manifest's normal locked-input validation.
  const items = manifest.items.filter(i => i.id !== asset.id)
    .filter(i => !(i.id === `${segment.id}-dialogue_axis_board`
      && i.type === 'dialogue_axis_board' && i.scope === 'segment'
      && i.status === 'awaiting_review' && !i.path && !i.sha256
      && !project.artifacts.some(a => a.id === i.id)))
    .map(i => ({ ...i, required: false, excludeFromGeneration: true,
    excludeFromGenerationReason: 'canonical review/provenance evidence only; singleImage2video uses the approved static first frame' }));
  for (const input of inputs) {
    const canonicalAsset = provenanceAssets.find(a => a.id === input.artifactId);
    if (!canonicalAsset || canonicalAsset.type !== 'project_asset' || canonicalAsset.sha256 !== input.sha256
      || canonicalAsset.path !== input.path || !(reused ? ['character_identity_single_view', 'character_front_face_closeup_v1', 'scene_multiview', 'product_reference']
        : ['character_identity_single_view', 'scene_multiview']).includes(canonicalAsset.assetType)) throw new Error('first-frame source must be exact locked canonical identity/scene assets');
    await humanLocked(root, project, canonicalAsset);
    const existing = items.find(i => i.id === input.artifactId);
    if (existing && existing.sha256 !== input.sha256) throw new Error('first-frame source canonical mismatch in review manifest');
    if (!existing) items.push({ id: canonicalAsset.id, type: canonicalAsset.assetType, scope: 'project', status: 'locked',
      revision: canonicalAsset.revision, path: canonicalAsset.path, sha256: canonicalAsset.sha256,
      lockedByReviewId: canonicalAsset.lockedByReviewId, mediaKind: 'image', visualContractVersion: 1,
      visualAuditId: canonicalAsset.visualAuditId, ...(canonicalAsset.characterId ? { characterId: canonicalAsset.characterId } : {}),
      responsibility: 'canonical source provenance of the approved static first-frame state',
      mustNotControl: ['additional generation input', 'unapproved future actions'], required: false, excludeFromGeneration: true,
      excludeFromGenerationReason: 'canonical review/provenance evidence only; singleImage2video uses the approved static first frame' });
  }
  const firstFrameState = { version: 1, inputMode: 'singleImage2video', assetId: asset.id, assetSha256: asset.sha256,
    segmentation: { id: segmentation.id, sha256: segmentation.sha256 }, provenance: structuredClone(selection.provenance),
    canonicalInputs: inputs.map(i => ({ artifactId: i.artifactId, sha256: i.sha256 })),
    ...(reused ? { profileId: 'reviewed_static_reuse_v1', initialVisibleStateOnly: true,
      unverifiedProductMicrostructure: true } : {}) };
  items.push({ id: asset.id, type: 'camera_blocking', scope: 'segment', segmentId: segment.id,
    status: 'locked', revision: asset.revision, path: asset.path, sha256: asset.sha256,
    lockedByReviewId: asset.lockedByReviewId, mediaKind: 'image', visualContractVersion: 1, visualAuditId: asset.visualAuditId,
    segmentationId: segmentation.id, segmentationSha256: segmentation.sha256, required: true,
    responsibility: 'sole approved static first-frame state: canonical-derived appearance, scene, camera and start pose',
    mustNotControl: ['unapproved future actions', 'unapproved dialogue', 'raw previous tail frame identity'] });
  return { ...manifest, inputMode: 'singleImage2video', firstFrameState, items };
}

export async function verifyFirstFrameStateManifest(root, project, manifest, options = {}) {
  if (manifest.pairedFirstFrameInputContract) return verifyPairedFirstFrameManifest(root, project, manifest);
  if (!manifest.firstFrameState && !manifest.inputMode) return;
  if (manifest.inputMode !== 'singleImage2video') {
    if (manifest.firstFrameState) throw new Error('non-single-image manifest must not contain firstFrameState provenance');
    if (manifest.inputMode !== 'frames2video') throw new Error('unsupported explicit frame manifest inputMode');
    const contract = manifest.frameControlContract;
    const runtime = manifest.items.filter(item => item.excludeFromGeneration !== true);
    if (!contract || runtime.length !== 2 || runtime.some(item => item.mediaKind !== 'image')
      || contract.firstFrameAssetId === contract.lastFrameAssetId) {
      throw new Error('frames2video manifest requires exactly two first/last image-only bindings');
    }
    const current = currentArtifactsOf(project.artifacts);
    if (manifest.axisEvidenceAssetId !== undefined) {
      const story = current.find(asset => asset.id === manifest.sourceArtifactIds?.shotlist
        && asset.type === 'story_plan' && asset.status === 'locked');
      const axis = current.find(asset => asset.id === manifest.axisEvidenceAssetId);
      const items = manifest.items.filter(item => item.id === manifest.axisEvidenceAssetId);
      if (!story || !axis || axis.type !== 'segment_asset' || axis.assetType !== 'dialogue_axis_board'
        || axis.mediaKind !== 'image' || axis.segmentId !== manifest.segmentId
        || axis.storyPlanId !== story.id || axis.storyPlanSha256 !== story.sha256
        || items.length !== 1 || items[0].sha256 !== axis.sha256 || items[0].path !== axis.path
        || items[0].excludeFromGeneration !== true || items[0].required !== false || items[0].requiredEvidence !== true) {
        throw new Error('explicit axis evidence binding or non-runtime scope changed');
      }
      await verifyLockedArtifact(root, story);
      await humanLocked(root, project, axis);
    }
    for (const role of ['first', 'last']) {
      const id = contract[`${role}FrameAssetId`];
      const sha256 = contract[`${role}FrameSha256`];
      const item = runtime.find(item => item.id === id && item.sha256 === sha256);
      const asset = current.find(asset => asset.id === id);
      if (!/^[a-f0-9]{64}$/.test(sha256 ?? '') || !item || !asset || asset.sha256 !== sha256
        || item.path !== asset.path || asset.type !== 'segment_asset' || asset.assetType !== 'camera_blocking'
        || asset.mediaKind !== 'image' || asset.segmentId !== manifest.segmentId
        || asset.provenance === 'raw_tail_frame' || asset.observed === true || asset.sourceVideoId || asset.handoffId) {
        throw new Error('frames2video manifest requires exact current canonical-derived segment assets');
      }
      await humanLocked(root, project, asset);
    }
    return;
  }
  const segmentation = project.artifacts.find(a => a.id === manifest.firstFrameState?.segmentation?.id);
  if (!segmentation) throw new Error('first-frame manifest lacks segmentation binding');
  const segment = (await readJson(join(root, segmentation.path))).segments.find(s => s.id === manifest.segmentId);
  const expected = await bindFirstFrameStateManifest(root, project, segment, manifest, options);
  if (manifest.inputMode !== 'singleImage2video' || JSON.stringify(expected.firstFrameState) !== JSON.stringify(manifest.firstFrameState)
    || JSON.stringify(expected.items) !== JSON.stringify(manifest.items)) throw new Error('first-frame manifest media or provenance binding changed');
}


// A reviewed dual-frame manifest binds the current segmentation/story as a whole;
// endpoint images need not pretend that their original descriptors had segmentation metadata.
export async function verifyFramesManifestSource(root, project, manifest, segmentation) {
  const currentSegmentation = currentArtifactsOf(project.artifacts)
    .filter(asset => asset.type === 'segmentation' && asset.status === 'locked')
    .sort((left, right) => right.revision - left.revision)[0];
  if (!currentSegmentation || currentSegmentation.id !== segmentation?.id || currentSegmentation.sha256 !== segmentation.sha256) {
    throw new Error('frames2video manifest requires the exact current segmentation binding');
  }
  if (manifest.inputMode !== 'frames2video' || manifest.sourceArtifactIds?.segmentation !== segmentation?.id) {
    throw new Error('frames2video manifest requires the exact current segmentation binding');
  }
  await verifyLockedArtifact(root, segmentation);
  const canonical = await readJson(join(root, segmentation.path));
  const segment = canonical.segments?.find(segment => segment.id === manifest.segmentId);
  const story = currentArtifactsOf(project.artifacts).find(artifact => artifact.type === 'story_plan'
    && artifact.status === 'locked' && artifact.id === manifest.sourceArtifactIds?.shotlist);
  if (!story || segment?.frameControlCandidate?.mode !== 'frames2video'
    || segment.frameControlCandidate.plannedMediaCount !== 2
    || JSON.stringify(segment.frameControlCandidate.mediaOrder) !== JSON.stringify(['first_frame', 'last_frame'])
    || canonical.storyPlanBinding?.storyPlanId !== story.id) {
    throw new Error('frames2video manifest requires the current locked story and exact two-frame segment route');
  }
  await verifyLockedArtifact(root, story);
  if (storyPlanSegmentationFingerprint(await readJson(join(root, story.path))) !== canonical.storyPlanBinding.storyPlanSemanticSha256) {
    throw new Error('frames2video manifest Story Plan semantic binding changed');
  }
  for (const role of ['first', 'last']) {
    const id = manifest.frameControlContract?.[`${role}FrameAssetId`];
    const asset = currentArtifactsOf(project.artifacts).find(asset => asset.id === id);
    if (!asset || asset.storyPlanId !== story.id || asset.storyPlanSha256 !== story.sha256) {
      throw new Error('frames2video endpoint Story Plan checksum binding changed');
    }
  }
  await verifyFirstFrameStateManifest(root, project, manifest);
}
