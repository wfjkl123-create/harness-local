import { readScopedJson, MAX_CONTEXT_STATE_BYTES } from './context-evidence-service.js';
import { inspectArtifactFile, verifyLockedArtifact } from './artifact-file-service.js';
import { requireMatchingAssetVisualAudit } from '../domain/asset-visual-audit.js';
import { verifySourceFaceCrop } from './source-face-crop-service.js';
import { currentArtifactsOf } from '../domain/current-artifact.js';
import { fullWindowTimeMapping } from '../domain/generation-window-trim.js';
import { isDeepStrictEqual } from 'node:util';

const categories = ['correction', 'preference_exploration', 'new_scope', 'platform_limit'];
const object = value => value && typeof value === 'object' && !Array.isArray(value);
const strings = value => Array.isArray(value) && value.every(item => typeof item === 'string' && item.length);

export function assertOperationSpec(spec, projectId) {
  if (!object(spec) || spec.schemaVersion !== 1 || spec.projectId !== projectId
      || !Number.isInteger(spec.revision) || spec.revision < 1
      || !['exploration', 'production'].includes(spec.mode)
      || typeof spec.purpose !== 'string' || !spec.purpose.trim()
      || !strings(spec.allowedChanges) || !strings(spec.invariants)
      || spec.allowedChanges.some(item => spec.invariants.includes(item))
      || !object(spec.parameters) || !Array.isArray(spec.references)
      || !object(spec.source) || typeof spec.source.path !== 'string' || !spec.source.path
      || typeof spec.source.reason !== 'string' || !spec.source.reason) {
    throw new Error('invalid operation spec: identity, revision, scope and decision source are required');
  }
  if (spec.executionUnits !== undefined) {
    const units = spec.executionUnits;
    if (!object(units) || units.authority !== 'locked_segmentation_generation_coverage'
      || typeof units.segmentationId !== 'string' || !units.segmentationId
      || !/^[a-f0-9]{64}$/.test(units.segmentationSha256 ?? '')
      || units.finalDurationParameter !== 'durationSec'
      || !Number.isFinite(spec.parameters.durationSec) || spec.parameters.durationSec <= 0) {
      throw new Error('invalid operation executionUnits binding');
    }
    if (units.mappingKind !== undefined && (units.mappingKind !== 'editorial_target'
      || units.trimStatus !== 'pending_generated_review' || units.finalDurationStatus !== 'editorial_estimate')) {
      throw new Error('invalid editorial target executionUnits declaration');
    }
  }
  if (spec.inputConstraints !== undefined) {
    const c = spec.inputConstraints;
    if (!object(c) || (c.forbiddenMediaKinds !== undefined && (!strings(c.forbiddenMediaKinds)
      || c.forbiddenMediaKinds.some(kind => !['image', 'video', 'audio'].includes(kind))))
      || (c.requiredImageIdsBySegment !== undefined && (!object(c.requiredImageIdsBySegment)
        || Object.entries(c.requiredImageIdsBySegment).some(([segmentId, ids]) => !segmentId || !strings(ids) || !ids.length || new Set(ids).size !== ids.length)))) {
      throw new Error('invalid operation inputConstraints');
    }
    if (c.forbiddenAssetIds !== undefined && !strings(c.forbiddenAssetIds)) throw new Error('invalid forbidden asset IDs');
    if (c.heldSegmentIds !== undefined && !strings(c.heldSegmentIds)) throw new Error('invalid held segment IDs');
    if (c.forbiddenMediaKindsBySegment !== undefined && (!object(c.forbiddenMediaKindsBySegment)
      || Object.entries(c.forbiddenMediaKindsBySegment).some(([segmentId, kinds]) => !segmentId || !strings(kinds) || kinds.some(kind => !['image', 'video', 'audio'].includes(kind))))) throw new Error('invalid operation per-segment inputConstraints');
  }
  const ids = new Set();
  for (const ref of spec.references) {
    if (!object(ref) || typeof ref.id !== 'string' || !ref.id || ids.has(ref.id)
        || typeof ref.purpose !== 'string' || !ref.purpose || !strings(ref.forbiddenTransfer)
        || !['unbound', 'recorded'].includes(ref.bindingStatus)) throw new Error('invalid operation reference');
    if (ref.executionRole === 'analysis_and_local_reuse'
      && (ref.bindingStatus !== 'recorded' || ref.generationInputAllowed !== false
        || !/^[a-f0-9]{64}$/.test(ref.sha256 ?? ''))) {
      throw new Error('analysis_and_local_reuse requires recorded SHA and generationInputAllowed false');
    }
    if (ref.executionRole === 'analysis_only_evidence' && (ref.bindingStatus !== 'recorded' || ref.generationInputAllowed !== false || !/^[a-f0-9]{64}$/.test(ref.sha256 ?? '') || typeof ref.path !== 'string' || !ref.path || !['image','video','audio'].includes(ref.mediaKind))) throw new Error('analysis_only_evidence requires recorded file SHA, media kind and generationInputAllowed false');
    if (ref.appliesToSegmentIds !== undefined && (!strings(ref.appliesToSegmentIds) || !ref.appliesToSegmentIds.length || new Set(ref.appliesToSegmentIds).size !== ref.appliesToSegmentIds.length)) throw new Error('reference segment scope must contain unique nonempty IDs');
    ids.add(ref.id);
  }
  return spec;
}

export async function readOperationSpec(root, projectId) {
  const evidence = await readScopedJson(root, 'brief/operation-spec.json', { optional: true });
  if (!evidence) return { status: 'not_recorded', path: 'brief/operation-spec.json', defaultParametersApplied: false };
  const spec = assertOperationSpec(evidence.value, projectId);
  return { status: 'recorded', path: evidence.path, sha256: evidence.sha256, spec,
    defaultParametersApplied: false, actualBindingVerified: false,
    authority: 'operation_scope_index; current locked contracts and platform readback still required' };
}

function inputConstraintIssues(spec, fingerprint) {
  const constraints = spec.inputConstraints;
  if (!constraints) return [];
  if (!object(fingerprint?.inputMedia)) return [{ code: 'input_media_evidence_missing' }];
  const buckets = fingerprint.inputMedia;
  const allInputs = Object.values(buckets).filter(Array.isArray).flat();
  const ofKind = kind => Object.entries(buckets).filter(([, entries]) => Array.isArray(entries))
    .flatMap(([key, entries]) => entries.filter(item => key === kind || key === `${kind}s` || item?.mediaKind === kind));
  const issues = [];
  if (constraints.heldSegmentIds?.includes(fingerprint.segmentId)) issues.push({ code: 'segment_input_preparation_held', segmentId: fingerprint.segmentId });
  for (const item of allInputs) if (constraints.forbiddenAssetIds?.includes(item?.id)) issues.push({ code: 'forbidden_input_asset', id: item.id });
  for (const kind of new Set([...(constraints.forbiddenMediaKinds ?? []), ...(constraints.forbiddenMediaKindsBySegment?.[fingerprint.segmentId] ?? [])])) {
    if (ofKind(kind).length) issues.push({ code: 'forbidden_input_media_kind', mediaKind: kind });
  }
  if (constraints.requiredImageIdsBySegment !== undefined) {
    const expected = constraints.requiredImageIdsBySegment[fingerprint.segmentId];
    const actual = ofKind('image').map(item => item?.id).sort();
    if (!Array.isArray(expected) || JSON.stringify([...expected].sort()) !== JSON.stringify(actual)) {
      issues.push({ code: 'required_image_ids_mismatch', segmentId: fingerprint.segmentId });
    }
  }
  return issues;
}

// Consistency check of a proposed operation, never platform or visual acceptance.
export function checkOperationSpec(spec, proposal) {
  assertOperationSpec(spec, spec.projectId);
  if (!object(proposal) || !strings(proposal.changes) || !object(proposal.parameters)
      || !strings(proposal.boundReferenceIds) || !categories.includes(proposal.changeCategory)) {
    throw new Error('invalid operation proposal');
  }
  const issues = inputConstraintIssues(spec, proposal.fingerprint);
  if (spec.references.some(ref=>ref.appliesToSegmentIds) && !proposal.fingerprint?.segmentId) issues.push({code:'reference_scope_segment_missing'});
  if (proposal.specRevision !== spec.revision) issues.push({ code: 'stale_spec_revision' });
  for (const field of proposal.changes) {
    if (!spec.allowedChanges.includes(field) || spec.invariants.includes(field)) issues.push({ code: 'change_outside_scope', field });
  }
  for (const [field, value] of Object.entries(spec.parameters)) {
    if (JSON.stringify(proposal.parameters[field]) !== JSON.stringify(value)) issues.push({ code: 'parameter_drift', field });
  }
  for (const ref of spec.references) {
    const forbidden = ref.generationInputAllowed === false;
    const media = Object.values(proposal.fingerprint?.inputMedia ?? {}).flatMap(value => Array.isArray(value) ? value : []);
    if (forbidden && (proposal.boundReferenceIds.includes(ref.id)
      || media.some(item => item.id === ref.id || (ref.sha256 && item.sha256 === ref.sha256)))) {
      issues.push({ code: 'forbidden_analysis_source_input', id: ref.id });
    }
    if (ref.appliesToSegmentIds && !ref.appliesToSegmentIds.includes(proposal.fingerprint?.segmentId)) {
      if (proposal.boundReferenceIds.includes(ref.id) || media.some(item=>item.id===ref.id || item.sha256===ref.sha256)) issues.push({code:'reference_outside_segment_scope',id:ref.id});
      continue;
    }
    if (ref.bindingStatus !== 'recorded' || (!forbidden && !proposal.boundReferenceIds.includes(ref.id))) {
      issues.push({ code: 'reference_binding_not_recorded', id: ref.id });
    }
  }
  if (proposal.claimedComplete === true) issues.push({ code: 'completion_requires_actual_acceptance_evidence' });
  // Proposal classification is not an attribution verdict or scope authorization.
  return { kind: 'operation_spec_check', readOnly: true, status: issues.length ? 'blocked' : 'consistent', issues,
    changeCategory: proposal.changeCategory, executionErrorInferred: false,
    actualBindingVerified: false, platformCompatibilityVerified: false, finalAcceptanceVerified: false,
    samplePolicy: 'only_for_critical_uncertainty_or_expensive_batch; real_small_loop_for_complex_integration',
    sampleRequiredByThisCheck: false, paidSubmissionAuthorized: false };
}

// Guard the inspected local execution parameters before any LibTV upload/claim.
// It never derives editing semantics or certifies platform/visual acceptance.
async function checkedExecutionUnitDuration(root, state, spec, segmentId, fingerprint) {
  const binding = spec.executionUnits;
  if (!binding) return null;
  const artifact = currentArtifactsOf(state.artifacts ?? []).find(a => a.id === binding.segmentationId && a.type === 'segmentation'
    && a.status === 'locked' && a.sha256 === binding.segmentationSha256 && !a.invalidatedByScopeRevisionId);
  if (!artifact) throw new Error('operation executionUnits requires exact locked segmentation SHA');
  await verifyLockedArtifact(root, artifact);
  const payload = await readScopedJson(root, artifact.path);
  const segments = payload.value.segments;
  if (!Array.isArray(segments) || !segments.length) throw new Error('operation executionUnits requires locked segments');
  const close = (a, b) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) < 1e-8;
  const editorialTarget = binding.mappingKind === 'editorial_target';
  if (editorialTarget && (!['inspiration', 'not_applicable'].includes(state.routeDecision?.referenceRoleStatus)
    || !['creative_production', 'simple_creation'].includes(state.routeDecision?.executionClass)
    || fingerprint?.postprocessTimeMapping !== undefined)) {
    throw new Error('editorial target requires original creation without source-clock or retime authority');
  }
  let end = 0;
  const ids = new Set();
  for (const segment of segments) {
    const coverage = segment.generationCoverage;
    if (ids.has(segment.id) || segment.status !== 'locked' || !segment.lockedByReviewId
      || !Array.isArray(segment.timeRange) || !close(segment.timeRange[0], end)
      || !close(segment.timeRange[1] - segment.timeRange[0], segment.duration)
      || !coverage
      || !Number.isFinite(coverage.durationSec) || coverage.durationSec < segment.duration
      ) {
      throw new Error('operation executionUnits has invalid source-clock or trim coverage');
    }
    if (editorialTarget) {
      // These are provisional editorial targets, not source-clock preservation
      // or instructions to trim generated footage before its performance review.
      // Coverage is already finite and at least the positive segment duration.
      // Model-specific duration support belongs to the execution schema, not a
      // fixed 4/8-second editorial sampling assumption in this scope guard.
      if (segment.duration <= 0
        || !close(coverage.editInSec, 0) || !close(coverage.editOutSec, segment.duration)
        || ['mappingKind', 'sourceClockPreserved', 'retainedSourceDurationSec', 'finalEditTrimLocalSec',
          'sourceFrameRange', 'sourceFps', 'generatedWindowSec', 'outputFrameCount', 'samplingRule',
          'requiresActionCorrespondence'].some(key => coverage[key] !== undefined)) {
        throw new Error('invalid original editorial target coverage; final trim must remain pending');
      }
    } else if (coverage.mappingKind === 'full_window_retime') {
      const mapping = fullWindowTimeMapping(segment, coverage.durationSec, segment.duration);
      if (segment.id === segmentId && !isDeepStrictEqual(mapping, fingerprint?.postprocessTimeMapping)) {
        throw new Error('operation executionUnits full-window time mapping differs from execution fingerprint');
      }
    } else if (coverage.sourceClockPreserved !== true
      || !close(coverage.retainedSourceDurationSec, segment.duration)
      || !Array.isArray(coverage.finalEditTrimLocalSec)
      || !close(coverage.finalEditTrimLocalSec[0], 0)
      || !close(coverage.finalEditTrimLocalSec[1], segment.duration)) {
      throw new Error('operation executionUnits has invalid source-clock or trim coverage');
    }
    ids.add(segment.id); end = segment.timeRange[1];
  }
  if (!close(end, spec.parameters.durationSec)) throw new Error('operation executionUnits final duration does not match operation spec');
  const segment = segments.find(s => s.id === segmentId);
  if (!segment) throw new Error('operation executionUnits does not include this segment');
  return segment.generationCoverage.durationSec;
}

export async function assertLibTvOperationSpec(root, inspected, model) {
  const evidence = await readScopedJson(root, 'brief/operation-spec.json', { optional: true });
  if (!evidence) return { status: 'not_recorded', enforced: false };
  const state = await readScopedJson(root, 'project-state.json', { maxBytes: MAX_CONTEXT_STATE_BYTES });
  const spec = assertOperationSpec(evidence.value, state.value.projectId);
  const input = inspected.input ?? {};
  const request = inspected.fingerprint?.generationContract?.request ?? {};
  // Match the fields used by buildLibTvVideoPlan; ratio/duration may come from the exact contract.
  const duration = request.duration ?? input.duration;
  const ratio = request.ratio ?? input.ratio;
  const unitDuration = await checkedExecutionUnitDuration(root, state.value, spec, inspected.fingerprint?.segmentId, inspected.fingerprint);
  const actual = { resolution: input.resolution, ratio, aspectRatio: ratio,
    duration, durationSec: unitDuration === null ? duration : spec.parameters.durationSec, model, tool: 'libtv',
    enableSound: request.enableSound ?? input.enableSound ?? input.generateAudio,
    generateAudio: input.generateAudio ?? request.generateAudio ?? request.enableSound };
  const issues = inputConstraintIssues(spec, inspected.fingerprint);
  if (spec.references.some(ref=>ref.appliesToSegmentIds) && !inspected.fingerprint?.segmentId) issues.push({code:'reference_scope_segment_missing'});
  if (unitDuration !== null && duration !== unitDuration) issues.push({ code: 'execution_unit_duration_drift', segmentId: inspected.fingerprint?.segmentId });
  const uncheckedParameterKeys = [];
  for (const [field, value] of Object.entries(spec.parameters)) {
    if (!(field in actual)) { uncheckedParameterKeys.push(field); continue; }
    if (JSON.stringify(value) !== JSON.stringify(actual[field])) issues.push({ code: 'parameter_drift', field });
  }
  const media = Object.values(inspected.fingerprint?.inputMedia ?? {}).filter(Array.isArray).flat();
  for (const item of media) {
    const artifact = state.value.artifacts?.find(a => a.id === item.id);
    if (artifact && (artifact.generationInputAllowed === false || artifact.excludeFromGeneration === true
      || artifact.videoBindingAllowed === false || artifact.purpose === 'intra_asset_generation_only')) {
      issues.push({ code: 'forbidden_input_asset_authority', id: item.id });
    }
  }
  for (const ref of spec.references) {
    const binding = media.find(item => item.id === ref.id);
    const sameSource = media.some(item=>item.id===ref.id || (ref.sha256 && item.sha256===ref.sha256));
    if (sameSource && ref.generationInputAllowed === false) issues.push({ code: 'forbidden_input_asset_authority', id: ref.id });
    if (ref.appliesToSegmentIds && !ref.appliesToSegmentIds.includes(inspected.fingerprint?.segmentId)) {
      if (sameSource) issues.push({code:'reference_outside_segment_scope',id:ref.id});
      continue;
    }
    // Exact, human-approved source derivatives are runtime inputs; the parent
    // source stays provenance. Local product compositing is likewise not a
    // generation slot. These roles must be explicitly recorded, never inferred.
    let scopedEvidence = false;
    if (ref.executionRole === 'analysis_only_evidence') {
      const file = await inspectArtifactFile(root,ref.path);
      if (file.sha256 !== ref.sha256) throw new Error('analysis-only evidence file SHA changed: '+ref.id);
      const buckets=inspected.fingerprint?.inputMedia;
      const complete=object(buckets) && Array.isArray(buckets.images) && Array.isArray(buckets.videos) && (Array.isArray(buckets.audio)||Array.isArray(buckets.audios)) && Object.values(buckets).every(Array.isArray);
      scopedEvidence = complete && !sameSource;
    }
    if (ref.executionRole === 'analysis_and_local_reuse') {
      // This source is still a verified authority, but explicitly has no
      // generation slot. Reject both its ID and byte-identical aliases in any
      // media bucket; missing/partial media evidence cannot prove isolation.
      const buckets = inspected.fingerprint?.inputMedia;
      const completeMedia = object(buckets) && Array.isArray(buckets.images) && Array.isArray(buckets.videos)
        && (Array.isArray(buckets.audio) || Array.isArray(buckets.audios))
        && Object.values(buckets).every(Array.isArray);
      const sourceBound = media.some(item => item.id === ref.id || item.sha256 === ref.sha256);
      if (sourceBound) issues.push({ code: 'forbidden_analysis_source_input', id: ref.id });
      const source = currentArtifactsOf(state.value.artifacts ?? []).find(a => a.id === ref.id
        && a.type === 'reference_video' && a.status === 'locked' && a.sha256 === ref.sha256
        && !a.invalidatedByScopeRevisionId);
      if (source) await verifyLockedArtifact(root, source);
      scopedEvidence = Boolean(source && completeMedia && !sourceBound);
    }
    if (ref.bindingStatus === 'recorded' && ref.executionRole === 'approved_derivative_input') {
      const segmentId = inspected.fingerprint?.segmentId;
      const requiredIds = ref.requiredDerivativeAssetIdsBySegment?.[segmentId];
      const parent = state.value.artifacts?.find(a => a.id === ref.id && a.status === 'locked' && a.sha256 === ref.sha256 && !a.invalidatedByScopeRevisionId);
      if (parent) await verifyLockedArtifact(root, parent);
      const matches = [];
      for (const id of Array.isArray(requiredIds) ? requiredIds : []) {
        const item = media.find(item => item.id === id);
        const artifact = item && state.value.artifacts?.find(a => a.id === item.id && a.status === 'locked'
          && a.sha256 === item.sha256 && !a.invalidatedByScopeRevisionId);
        if (!parent || !artifact) continue;
        const legacyDerivative = ((artifact.assetType === 'source_video_reference' && artifact.mediaKind === 'video')
          || (artifact.assetType === 'timing_audio_reference' && artifact.mediaKind === 'audio'))
          && artifact.appliesToSegmentIds?.includes(segmentId)
          && artifact.origin?.sourceId === ref.id && artifact.origin?.sourceSha256 === ref.sha256;
        const depthDerivative = artifact.assetType === 'depth_video_reference' && artifact.mediaKind === 'video'
          && inspected.fingerprint?.inputMedia?.videos?.includes(item)
          && artifact.segmentId === segmentId && artifact.sourceVideoId === ref.id && artifact.sourceVideoSha256 === ref.sha256
          && spec.executionUnits && artifact.segmentationId === spec.executionUnits.segmentationId
          && artifact.segmentationSha256 === spec.executionUnits.segmentationSha256;
        const faceDerivative = artifact.assetType === 'character_identity_source_face_crop_v1' && artifact.mediaKind === 'image'
          && inspected.fingerprint?.inputMedia?.images?.includes(item)
          && artifact.sourceFaceCrop?.segmentId === segmentId && artifact.sourceFaceCrop.referenceVideoId === ref.id
          && artifact.sourceFaceCrop.referenceVideoSha256 === ref.sha256;
        if (!legacyDerivative && !depthDerivative && !faceDerivative) continue;
        if ((depthDerivative || faceDerivative) && (parent.type !== 'reference_video'
          || !currentArtifactsOf(state.value.artifacts ?? []).some(a => a.id === parent.id)
          || !currentArtifactsOf(state.value.artifacts ?? []).some(a => a.id === artifact.id))) continue;
        await verifyLockedArtifact(root, artifact);
        if (depthDerivative || faceDerivative) requireMatchingAssetVisualAudit(state.value, artifact);
        if (faceDerivative) await verifySourceFaceCrop(root, state.value, artifact);
        const review = await readScopedJson(root, `reviews/${encodeURIComponent(artifact.lockedByReviewId)}.json`, { optional: true });
        if (review?.value.actor === 'human' && review.value.decision === 'approved'
          && review.value.artifactId === artifact.id
          && (review.value.artifactSha256 ?? review.value.submittedArtifactSha256) === artifact.sha256) matches.push(id);
      }
      scopedEvidence = Array.isArray(requiredIds) && requiredIds.length > 0
        && new Set(requiredIds).size === requiredIds.length && matches.length === requiredIds.length;
    }
    if (ref.bindingStatus === 'recorded' && ref.executionRole === 'local_postproduction') {
      const artifact = state.value.artifacts?.find(a => a.id === ref.lockedArtifactId && a.status === 'locked'
        && a.type === 'project_asset' && a.assetType === 'product_reference' && a.mediaKind === 'image'
        && a.sha256 === ref.sha256 && !a.invalidatedByScopeRevisionId);
      if (artifact) {
        await verifyLockedArtifact(root, artifact);
        const bytes = await readScopedJson(root, `reviews/${encodeURIComponent(artifact.lockedByReviewId)}.json`, { optional: true });
        scopedEvidence = bytes?.value.actor === 'human' && bytes.value.decision === 'approved'
          && bytes.value.artifactId === artifact.id
          && (bytes.value.artifactSha256 ?? bytes.value.submittedArtifactSha256) === artifact.sha256;
      }
    }
    const explicitScopedRole = ['approved_derivative_input', 'local_postproduction', 'analysis_and_local_reuse', 'analysis_only_evidence'].includes(ref.executionRole);
    if (ref.bindingStatus !== 'recorded' || (explicitScopedRole ? !scopedEvidence : !binding)) issues.push({ code: 'reference_binding_not_recorded', id: ref.id });
    else if (binding && ref.sha256 && ref.sha256 !== binding.sha256) issues.push({ code: 'reference_sha_mismatch', id: ref.id });
  }
  if (issues.length) throw Object.assign(new Error(JSON.stringify({ kind: 'operation_spec_execution_guard', status: 'blocked', issues })), { code: 'OPERATION_SPEC_MISMATCH' });
  return { status: 'consistent', enforced: true, specSha256: evidence.sha256, specRevision: spec.revision,
    ...(unitDuration === null ? {} : { executionUnitDurationSec: unitDuration, finalDurationSec: spec.parameters.durationSec,
      ...(spec.executionUnits?.mappingKind === 'editorial_target' ? { finalDurationStatus: 'editorial_estimate', trimStatus: 'pending_generated_review' } : {}) }),
    checkedParameters: Object.keys(spec.parameters).filter(field => field in actual), uncheckedParameterKeys,
    scopeChangesVerified: false, actualBindingVerified: false, finalAcceptanceVerified: false };
}
