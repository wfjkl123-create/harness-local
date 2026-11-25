import { verifySourceSegmentAssetReuse, isVerifiedSourceSegmentAssetReuse } from './source-segment-asset-reuse-service.js';
import { verifyGeometryAxisResolution, verifiedGeometryAxisResolution, assertGeometryAxisContractBinding } from './geometry-axis-resolution-service.js';
import { isDeepStrictEqual } from 'node:util';
import { createHash } from 'node:crypto';
import { join, resolve } from 'node:path';
import { assertQualityRubric } from '../domain/quality-review.js';
import { assertProjectState } from '../domain/project-state.js';
import { readJson } from '../storage/json-store.js';
import { commitJsonTransaction, recoverJsonTransactions } from '../storage/transaction-journal.js';
import { withProjectLock } from '../storage/project-lock.js';
import { verifyLockedArtifact } from './artifact-file-service.js';
import { verifyFramesManifestSource } from './first-frame-state-binding-service.js';
import { verifyAssetManifestEvidence } from './asset-manifest-evidence-service.js';
import { assertExecutionControlContract } from '../domain/execution-control-contract.js';
import { assertRequiredBindings, assertRequiredBindingsSatisfied, deriveRequiredBindingsFromAssets } from '../domain/realism-contracts.js';
import { assertAudioExecutionPlan } from '../domain/audio-execution-plan.js';
import { currentArtifactsOf } from '../domain/current-artifact.js';
import { assertFirstFrameStateSelection } from '../domain/first-frame-state-binding.js';
import { requireMatchingAssetVisualAudit, assertAssetVisualAudit } from '../domain/asset-visual-audit.js';
import { storyPlanSegmentationFingerprint } from '../domain/story-plan.js';

async function verifyExplicitSameSegmentCameraAsset(root, state, item, asset, candidate, segmentation, story) {
  const unstamped = value => !Object.hasOwn(value, 'segmentationId') && !Object.hasOwn(value, 'segmentationSha256');
  if (!asset || !unstamped(item) || !unstamped(asset) || asset.type !== 'segment_asset'
    || asset.assetType !== 'camera_blocking' || asset.mediaKind !== 'image'
    || item.type !== 'camera_blocking' || item.status !== 'locked'
    || asset.segmentId !== candidate.segmentId || item.segmentId !== asset.segmentId
    || !currentArtifactsOf(state.artifacts).some(a => a.id === asset.id && a.status === 'locked')
    || item.revision !== asset.revision || item.sha256 !== asset.sha256
    || item.lockedByReviewId !== asset.lockedByReviewId || (item.outputPath ?? item.path) !== asset.path
    || !currentArtifactsOf(state.artifacts).some(a => a.id === segmentation.id && a.status === 'locked')
    || candidate.sourceArtifactIds?.script !== story.id || candidate.sourceArtifactIds?.shotlist !== story.id) return false;
  const canonical = await readJson((await verifyLockedArtifact(root, segmentation)).path);
  const segment = canonical.segments?.find(s => s.id === candidate.segmentId && s.status === 'locked');
  if (canonical.storyPlanBinding?.storyPlanId !== story.id || !segment?.projectAssetIds?.includes(asset.id)) return false;
  const storyPayload = await readJson((await verifyLockedArtifact(root, story)).path);
  if (canonical.storyPlanBinding.storyPlanSemanticSha256 !== storyPlanSegmentationFingerprint(storyPayload)) return false;
  await verifyLockedArtifact(root, asset);
  const humanReview = await readJson(join(root, 'reviews', `${encodeURIComponent(asset.lockedByReviewId)}.json`));
  if (humanReview.actor !== 'human') throw new Error('same-segment camera asset requires exact human approval');
  const audit = requireMatchingAssetVisualAudit(state, asset);
  if (audit.audit || !currentArtifactsOf(state.artifacts).some(a => a.id === audit.id && a.status === 'locked')) {
    throw new Error('same-segment camera asset requires current pixel PASS without exception');
  }
  const payload = assertAssetVisualAudit(await readJson((await verifyLockedArtifact(root, audit)).path));
  if (payload.decision !== 'PASS' || payload.assetId !== asset.id || payload.assetRevision !== asset.revision
    || payload.assetSha256 !== asset.sha256 || payload.assetType !== asset.assetType) {
    throw new Error('same-segment camera asset pixel audit binding mismatch');
  }
  return true;
}

// A current manifest cannot silently disappear from contract governance just
// because its approved reused assets retain their original segmentation stamp.
export async function verifyContractAssetManifestSegmentation(root, state, candidate, segmentation, segmentId) {
  if (candidate?.status !== 'locked' || candidate.segmentId !== segmentId
    || candidate.sourceArtifactIds?.segmentation !== segmentation.id) return false;
  if (!Array.isArray(candidate.items)) throw new Error('current locked asset manifest requires items');
  const stale = candidate.items.filter(item => item.scope === 'segment'
    && (item.segmentationId !== segmentation.id || item.segmentationSha256 !== segmentation.sha256));
  if (stale.length) {
    const stories = currentArtifactsOf(state.artifacts, a => a.type === 'story_plan' && a.status === 'locked');
    if (stories.length !== 1) throw new Error('current manifest historical inputs require one current human Story');
    const file = await verifyLockedArtifact(root, stories[0]);
    await verifySourceSegmentAssetReuse(root, state, stories[0], await readJson(file.path));
    for (const item of stale) {
      const asset = state.artifacts.find(a=>a.id === item.id);
      if (await verifyExplicitSameSegmentCameraAsset(root, state, item, asset, candidate, segmentation, stories[0])) continue;
      if (!asset || item.segmentId !== asset.segmentId || item.revision !== asset.revision || item.sha256 !== asset.sha256
        || item.lockedByReviewId !== asset.lockedByReviewId || (item.outputPath ?? item.path) !== asset.path
        || !isVerifiedSourceSegmentAssetReuse(state, asset, segmentId)) throw new Error('current locked asset manifest contains an unapproved historical segmentation input');
    }
  }
  return true;
}

const REALISM_AUTHORITY_ARTIFACT_TYPES = new Set([
  'character_acting_master', 'character_story_state', 'voice_identity', 'scene_geometry', 'handoff_reconciliation'
]);

const STRATEGIES = new Set(['refine', 'pivot', 'escalate']);
const TIME_EPSILON = 0.000001;

function text(value, field) {
  if (typeof value !== 'string' || value.trim() === '') throw new TypeError(`${field} must be a non-empty string`);
}

function textArray(value, field) {
  if (!Array.isArray(value) || value.length === 0) throw new TypeError(`${field} must be a non-empty array`);
  value.forEach((item, index) => text(item, `${field}[${index}]`));
}

function attemptLimit(value, field) {
  if (value !== null && (!Number.isInteger(value) || value < 1)) throw new TypeError(`${field} must be null or a positive integer`);
}

function sourceTime(value, field) {
  if (!Number.isFinite(value)) throw new TypeError(`${field} must be a finite number`);
  return value;
}

function sourceFrame(value, field) {
  if (!Number.isInteger(value) || value < 0) throw new TypeError(`${field} must be a non-negative integer`);
  return value;
}

// A segmented-editorial control contract only says one paid unit can contain
// one shot.  For source-authority work, retain the concrete unit ledger too;
// otherwise a coarse Story Plan shot can hide several hard source cuts behind
// that declaration.
function assertExecutionUnits(value, executionControl) {
  if (value === undefined) return null;
  if (!Array.isArray(value) || value.length === 0) throw new TypeError('executionUnits must be a non-empty array');
  if (!executionControl || executionControl.executionUnitStrategy !== 'segmented_editorial') {
    throw new Error('executionUnits require segmented_editorial execution control');
  }
  if (value.length !== executionControl.plannedShotCount) {
    throw new Error('segmented_editorial executionUnits must equal executionControl.plannedShotCount');
  }
  const ids = new Set();
  let previousEndSec = null;
  let previousEndFrame = null;
  return value.map((unit, index) => {
    if (!unit || typeof unit !== 'object' || Array.isArray(unit)) throw new TypeError(`executionUnits[${index}] must be an object`);
    text(unit.id, `executionUnits[${index}].id`);
    text(unit.sourceFactRowId, `executionUnits[${index}].sourceFactRowId`);
    if (ids.has(unit.id)) throw new Error(`duplicate execution unit ID: ${unit.id}`);
    ids.add(unit.id);
    const startSec = sourceTime(unit.startSec, `executionUnits[${index}].startSec`);
    const endSec = sourceTime(unit.endSec, `executionUnits[${index}].endSec`);
    const sourceFrameStartInclusive = sourceFrame(unit.sourceFrameStartInclusive, `executionUnits[${index}].sourceFrameStartInclusive`);
    const sourceFrameEndExclusive = sourceFrame(unit.sourceFrameEndExclusive, `executionUnits[${index}].sourceFrameEndExclusive`);
    if (endSec <= startSec) throw new Error(`executionUnits[${index}] must have a positive duration`);
    if (sourceFrameEndExclusive <= sourceFrameStartInclusive) throw new Error(`executionUnits[${index}] must contain at least one frame`);
    if (unit.generationShotCount !== 1) throw new Error(`executionUnits[${index}].generationShotCount must be 1`);
    if (previousEndSec !== null && Math.abs(startSec - previousEndSec) > TIME_EPSILON) {
      throw new Error(`executionUnits[${index}] must start at the preceding unit end`);
    }
    if (previousEndFrame !== null && sourceFrameStartInclusive !== previousEndFrame) {
      throw new Error(`executionUnits[${index}] must start at the preceding frame end`);
    }
    previousEndSec = endSec;
    previousEndFrame = sourceFrameEndExclusive;
    return { id: unit.id, sourceFactRowId: unit.sourceFactRowId, startSec, endSec, sourceFrameStartInclusive, sourceFrameEndExclusive, generationShotCount: 1 };
  });
}

async function assertSourceAuthorityExecutionUnits(root, state, segment, executionControl, executionUnits) {
  if (!executionControl || executionControl.executionUnitStrategy !== 'segmented_editorial') return null;
  if (!executionUnits) throw new Error('source-authority segmented-editorial work requires an explicit executionUnits ledger');
  const sourceFacts = currentArtifactsOf(state.artifacts, artifact => artifact.type === 'source_fact_analysis' && artifact.status === 'locked');
  if (sourceFacts.length !== 1) throw new Error('source-authority segmented-editorial work requires exactly one current locked source fact analysis');
  const sourceFactArtifact = sourceFacts[0];
  await verifyLockedArtifact(root, sourceFactArtifact);
  const analysis = await readJson(join(root, sourceFactArtifact.path));
  if (!Array.isArray(analysis?.timeline)) throw new Error('current source fact analysis lacks a timeline');
  const segmentStartSec = sourceTime(segment.startState?.sourceStartSec, 'segment startState.sourceStartSec');
  const segmentEndSec = sourceTime(segment.endState?.sourceEndSec, 'segment endState.sourceEndSec');
  const expectedRows = analysis.timeline.filter(row => (
    Number.isFinite(row?.startSec)
      && Number.isFinite(row?.endSec)
      && row.startSec >= segmentStartSec - TIME_EPSILON
      && row.endSec <= segmentEndSec + TIME_EPSILON
  ));
  if (expectedRows.length === 0) throw new Error('current source fact analysis has no rows fully covering this segment');
  if (executionUnits.length !== expectedRows.length) {
    throw new Error('executionUnits must have one entry for each source-fact boundary within the segment');
  }
  if (executionUnits[0].startSec !== segmentStartSec || executionUnits.at(-1).endSec !== segmentEndSec) {
    throw new Error('executionUnits must cover the exact locked segment time range');
  }
  const startFrame = segment.startState?.sourceStartFrame;
  const endFrameExclusive = segment.endState?.sourceEndFrameExclusive;
  if (Number.isInteger(startFrame) && executionUnits[0].sourceFrameStartInclusive !== startFrame) {
    throw new Error('executionUnits must start at the locked segment frame');
  }
  if (Number.isInteger(endFrameExclusive) && executionUnits.at(-1).sourceFrameEndExclusive !== endFrameExclusive) {
    throw new Error('executionUnits must end at the locked segment frame boundary');
  }
  for (let index = 0; index < expectedRows.length; index += 1) {
    const expected = expectedRows[index];
    const unit = executionUnits[index];
    if (unit.sourceFactRowId !== expected.rowId
      || Math.abs(unit.startSec - expected.startSec) > TIME_EPSILON
      || Math.abs(unit.endSec - expected.endSec) > TIME_EPSILON) {
      throw new Error(`executionUnits[${index}] must match source fact row ${expected.rowId} exactly`);
    }
  }
  return sourceFactArtifact;
}

export async function createSegmentContract(root, input) {
  // Transaction entries are relative to the project root. Normalise callers
  // here so a relative root cannot be joined twice during the commit.
  root = resolve(root);
  for (const field of ['id', 'segmentId', 'rubricId']) text(input?.[field], field);
  if (!Number.isInteger(input.revision) || input.revision < 1) throw new TypeError('revision must be a positive integer');
  textArray(input.immutableConstraints, 'immutableConstraints');
  textArray(input.allowedStrategies, 'allowedStrategies');
  textArray(input.completionEvidence, 'completionEvidence');
  for (const strategy of input.allowedStrategies) if (!STRATEGIES.has(strategy)) throw new TypeError(`unknown strategy: ${strategy}`);
  if (!input.attemptPolicy || input.attemptPolicy.automaticPaidRetries !== false) throw new Error('automatic paid retries must remain disabled');
  attemptLimit(input.attemptPolicy.maxPaidAttempts, 'maxPaidAttempts');
  attemptLimit(input.attemptPolicy.maxAssetAttempts, 'maxAssetAttempts');
  if (!input.assetResponsibilities || typeof input.assetResponsibilities !== 'object' || Array.isArray(input.assetResponsibilities)) {
    throw new TypeError('assetResponsibilities must be an object');
  }

  if (input.supersedesArtifactId !== undefined) text(input.supersedesArtifactId, 'supersedesArtifactId');
  const supersedesArtifactId = input.supersedesArtifactId ?? null;

  const state = await readJson(join(root, 'project-state.json'));
  if (supersedesArtifactId) {
    const predecessor = state.artifacts.find(artifact => artifact.id === supersedesArtifactId);
    if (!predecessor || predecessor.type !== 'segment_contract' || predecessor.segmentId !== input.segmentId || predecessor.status !== 'locked') {
      throw new Error('supersedesArtifactId must name a locked contract for the same segment');
    }
    await verifyLockedArtifact(root, predecessor);
  }
  const strictVideoGovernance = state.videoGovernanceVersion === 2;
  const strictRealismContracts = state.realismContractsVersion === 2;
  if (strictVideoGovernance && input.executionControl === undefined) {
    throw new Error('workflow v2 video projects require an executionControl contract before Gate 3/4');
  }
  const executionControl = input.executionControl === undefined
    ? null
    : structuredClone(assertExecutionControlContract(input.executionControl));
  const executionUnits = assertExecutionUnits(input.executionUnits, executionControl);
  if (strictRealismContracts && input.audioExecutionPlan === undefined) {
    throw new Error('realism contracts v2 require an audioExecutionPlan before the segment contract enters review');
  }
  const audioExecutionPlan = input.audioExecutionPlan === undefined
    ? null
    : structuredClone(assertAudioExecutionPlan(input.audioExecutionPlan));
  const segmentation = currentArtifactsOf(state.artifacts, artifact => artifact.type === 'segmentation' && artifact.status === 'locked')
    .sort((left, right) => right.revision - left.revision)[0];
  if (!segmentation) throw new Error('locked segmentation is required');
  await verifyLockedArtifact(root, segmentation);
  const canonical = await readJson(join(root, segmentation.path));
  const segment = canonical.segments?.find(({ id }) => id === input.segmentId);
  if (!segment || segment.status !== 'locked') throw new Error('locked canonical segment is required');

  const assetManifestPath = `assets/${input.segmentId}-asset-manifest.json`;
  let assetManifest = null;
  let assetManifestEvidence = null;
  try {
    const candidate = await readJson(join(root, assetManifestPath));
    const currentBinding = candidate?.status === 'locked' && candidate.segmentId === input.segmentId
      && candidate.sourceArtifactIds?.segmentation === segmentation.id;
    const verifiedFramesManifest = currentBinding && candidate.inputMode === 'frames2video';
    if (verifiedFramesManifest) await verifyFramesManifestSource(root, state, candidate, segmentation);
    const currentManifest = verifiedFramesManifest || await verifyContractAssetManifestSegmentation(root, state, candidate, segmentation, input.segmentId);
    if (currentManifest) {
      assetManifestEvidence = await verifyAssetManifestEvidence(root, state, candidate, assetManifestPath);
      assetManifest = candidate;
    }
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error;
  }
  const reviewedInputIds = assetManifest
    ? assetManifest.items.map(item => item.id)
    : (segment.projectAssetIds ?? []);
  const firstFrameSelection = assertFirstFrameStateSelection(segment);
  if (firstFrameSelection && (!assetManifest || assetManifest.firstFrameState?.assetId !== firstFrameSelection.assetId
    || assetManifest.firstFrameState?.assetSha256 !== firstFrameSelection.sha256)) {
    throw new Error('first-frame segment contract requires exact reviewed single-image manifest');
  }
  const manifestCharacterIds = new Set((assetManifest?.items ?? [])
    .filter(item => item.supplementalRole !== 'pov_wardrobe_only')
    .map(item => item.characterId).filter(Boolean));
  const manifestSceneIds = new Set((assetManifest?.items ?? [])
    .map(item => item.sceneId).filter(Boolean));
  if (segment.sceneId) manifestSceneIds.add(segment.sceneId);
  const currentAuthority = currentArtifactsOf(state.artifacts, artifact => artifact.status === 'locked'
    && REALISM_AUTHORITY_ARTIFACT_TYPES.has(artifact.type));
  let requiredMasterCharacterIds = new Set();
  let requiredVoiceCharacterIds = new Set();
  let sourceFactArtifact = null;
  if (strictRealismContracts) {
    const storyPlans = currentArtifactsOf(state.artifacts, artifact => artifact.type === 'story_plan' && artifact.status === 'locked');
    if (storyPlans.length !== 1) throw new Error('realism contracts v2 require exactly one current locked Story Plan before a segment contract');
    await verifyLockedArtifact(root, storyPlans[0]);
    const storyPlan = await readJson(join(root, storyPlans[0].path));
    if (assetManifest?.nonMediaAxisAuthorityResolution) {
      const axisContext = { ...state, verifiedStoryPlanId: storyPlans[0].id,
        verifiedStoryPlanPayloadSha256: storyPlans[0].sha256, verifiedStoryPlanPayload: storyPlan };
      await verifyGeometryAxisResolution(root, axisContext, segment);
      if (!isDeepStrictEqual(verifiedGeometryAxisResolution(axisContext, segment), assetManifest.nonMediaAxisAuthorityResolution)) {
        throw new Error('non-media axis manifest resolution is stale or inconsistent with current locked authority');
      }
    }
    const allCharacters = (storyPlan.characters ?? []).map(character => character.characterId);
    const allShots = storyPlan.shotPlanning?.mode === 'shotlist' ? (storyPlan.shotPlanning.shots ?? []) : [];
    const segmentShots = storyPlan.shotPlanning?.mode === 'shotlist'
      ? allShots.filter(shot => shot.segmentId === input.segmentId)
      : [{ characterIds: allCharacters, visibleSpeakerIds: [] }];
    const segmentCharacters = new Set(segmentShots.flatMap(shot => shot.visibleCharacterIds ?? shot.characterIds ?? []));
    for (const characterId of segmentCharacters) manifestCharacterIds.add(characterId);
    const authorityReference = ['faithful_remake', 'source_modification'].includes(
      storyPlan.creativeDecision?.referenceWorkflow?.referenceIntent
    );
    if (authorityReference) {
      sourceFactArtifact = await assertSourceAuthorityExecutionUnits(root, state, segment, executionControl, executionUnits);
    }
    requiredMasterCharacterIds = new Set([...segmentCharacters].filter(characterId => authorityReference
      || allShots.filter(shot => (shot.visibleCharacterIds ?? shot.characterIds ?? []).includes(characterId)).length > 1));
    // A native-audio-only surface does not accept a voice identity reference.
    // Require one only when the selected strategy can actually bind it.
    const audioNeedsVoiceIdentity = audioExecutionPlan?.strategy === 'reference_guided';
    if (audioNeedsVoiceIdentity) {
      requiredVoiceCharacterIds = new Set(segmentShots.flatMap(shot => shot.visibleSpeakerIds ?? []));
    }
  }
  let authorityArtifacts;
  if (input.authorityArtifactIds !== undefined) {
    if (!Array.isArray(input.authorityArtifactIds) || new Set(input.authorityArtifactIds).size !== input.authorityArtifactIds.length) {
      throw new TypeError('authorityArtifactIds must be an array of unique artifact IDs');
    }
    const byId = new Map(currentAuthority.map(artifact => [artifact.id, artifact]));
    authorityArtifacts = input.authorityArtifactIds.map(id => {
      text(id, 'authorityArtifactIds entry');
      const artifact = byId.get(id);
      if (!artifact) throw new Error(`authorityArtifactIds must reference current locked realism authority: ${id}`);
      return artifact;
    });
  } else {
    authorityArtifacts = currentAuthority.filter(artifact => {
      if (artifact.type === 'handoff_reconciliation') return artifact.segmentId === input.segmentId;
      if (artifact.type === 'scene_geometry') return manifestSceneIds.has(artifact.sceneId);
      if (artifact.type === 'character_story_state') {
        return artifact.scopeKey === input.segmentId || manifestCharacterIds.has(artifact.characterId);
      }
      return manifestCharacterIds.has(artifact.characterId);
    });
  }
  for (const characterId of requiredMasterCharacterIds) {
    const matches = authorityArtifacts.filter(artifact => artifact.type === 'character_acting_master' && artifact.characterId === characterId);
    if (matches.length !== 1) throw new Error(`realism contracts v2 require one current locked Master Profile for reusable or replicated character ${characterId}`);
  }
  if (assetManifest?.nonMediaAxisAuthorityResolution && !strictRealismContracts) {
    throw new Error('non-media axis resolution requires realism contracts v2');
  }
  assertGeometryAxisContractBinding(assetManifest?.nonMediaAxisAuthorityResolution, authorityArtifacts);
  for (const characterId of requiredVoiceCharacterIds) {
    const matches = authorityArtifacts.filter(artifact => artifact.type === 'voice_identity' && artifact.characterId === characterId);
    if (matches.length !== 1) throw new Error(`realism contracts v2 require one current locked Voice Identity for visible speaker ${characterId}`);
  }
  const requiresHandoffReconciliation = strictRealismContracts
    && segment.previousSegmentId
    && !['canonical_open', 'editorial_cut'].includes(segment.continuityStrategy);
  if (requiresHandoffReconciliation && !authorityArtifacts.some(artifact => artifact.type === 'handoff_reconciliation')) {
    throw new Error(`realism contracts v2 require a locked PASS handoff reconciliation for ${input.segmentId}`);
  }
  const inputIds = [...new Set([
    ...reviewedInputIds,
    ...authorityArtifacts.map(item => item.id),
    ...(sourceFactArtifact ? [sourceFactArtifact.id] : []),
    input.rubricId
  ])];
  const lockedInputs = [];
  let rubric;
  for (const id of inputIds) {
    const artifact = state.artifacts.find(item => item.id === id);
    if (!artifact || artifact.status !== 'locked') throw new Error(`locked input is required: ${id}`);
    const inspected = await verifyLockedArtifact(root, artifact);
    lockedInputs.push({ id: artifact.id, type: artifact.type, revision: artifact.revision, sha256: inspected.sha256 });
    if (id === input.rubricId) {
      if (artifact.type !== 'quality_rubric') throw new Error('rubricId must reference a quality_rubric');
      rubric = assertQualityRubric(await readJson(join(root, artifact.path)));
      if (rubric.id !== artifact.id) {
        throw new Error(`quality rubric payload id ${rubric.id} must match artifact id ${artifact.id}`);
      }
      if (strictVideoGovernance && rubric.version < 2) {
        throw new Error('workflow v2 video projects require quality rubric version 2 with observable evidence anchors');
      }
    }
  }
  for (const id of reviewedInputIds) text(input.assetResponsibilities[id], `assetResponsibilities.${id}`);
  const requiredBindingCandidates = [
    ...(assetManifest?.items ?? state.artifacts.filter(artifact => reviewedInputIds.includes(artifact.id))),
    ...authorityArtifacts
  ];
  const derivedRequiredBindings = deriveRequiredBindingsFromAssets(requiredBindingCandidates, { segmentId: input.segmentId });
  if (input.requiredBindings !== undefined) {
    const supplied = structuredClone(assertRequiredBindings(input.requiredBindings));
    const normalize = contract => contract.entries
      .map(entry => JSON.stringify(entry))
      .sort();
    if (JSON.stringify(normalize(supplied)) !== JSON.stringify(normalize(derivedRequiredBindings))) {
      throw new Error('caller requiredBindings must exactly match the complete server-derived binding set');
    }
  }
  const requiredBindings = derivedRequiredBindings;
  // `currentArtifactsOf` returns a deliberately reduced view that omits
  // superseded predecessors.  `assertRequiredBindingsSatisfied` resolves its
  // own current view, so passing that reduction makes a valid successor point
  // at a predecessor that is no longer present.  Preserve full lineage here.
  assertRequiredBindingsSatisfied(requiredBindings, state.artifacts);

  const contract = {
    id: input.id,
    segmentId: input.segmentId,
    revision: input.revision,
    ...(supersedesArtifactId ? { supersedesArtifactId } : {}),
    status: 'awaiting_review',
    segmentation: {
      id: segmentation.id,
      revision: segmentation.revision,
      sha256: segmentation.sha256
    },
    narrativeTask: segment.narrativeTask,
    immutableConstraints: [...input.immutableConstraints],
    expectedStartState: segment.startState,
    expectedEndState: segment.endState,
    actionNodes: [...(segment.actionNodes ?? [])],
    ...(executionUnits ? { executionUnits } : {}),
    segmentAssetRequirements: assetManifest
      ? [...new Set(assetManifest.items.map(item => item.type))]
      : [...(segment.segmentAssetRequirements ?? [])],
    assetResponsibilities: structuredClone(input.assetResponsibilities),
    ...(assetManifest?.firstFrameState ? { inputMode: 'singleImage2video', firstFrameState: structuredClone(assetManifest.firstFrameState) } : {}),
    ...(assetManifest?.supplementalMediaBindings ? { supplementalMediaBindings: structuredClone(assetManifest.supplementalMediaBindings) } : {}),
    lockedInputs,
    requiredBindings,
    ...(audioExecutionPlan ? { audioExecutionPlan } : {}),
    ...(assetManifest ? {
      assetManifest: {
        id: assetManifest.id,
        path: assetManifestPath,
        sha256: assetManifestEvidence.manifestSha256,
        lockedByReviewId: assetManifestEvidence.reviewId
      }
    } : {}),
    rubric: { id: rubric.id, version: rubric.version, threshold: rubric.threshold, sha256: lockedInputs.find(({ id }) => id === rubric.id).sha256 },
    ...(executionControl ? { executionControl } : {}),
    allowedStrategies: [...new Set(input.allowedStrategies)],
    attemptPolicy: structuredClone(input.attemptPolicy),
    completionEvidence: [...input.completionEvidence]
  };
  const path = `segments/${input.segmentId}-contract-v${input.revision}.json`;
  return withProjectLock(root, async () => {
    await recoverJsonTransactions(root);
    const current = assertProjectState(await readJson(join(root, 'project-state.json')));
    if (current.artifacts.some(artifact => artifact.id === input.id || artifact.path === path)) {
      throw new Error(`segment contract already exists: ${input.id}`);
    }
    const currentArtifacts = currentArtifactsOf(current.artifacts);
    const currentById = new Map(currentArtifacts.map(artifact => [artifact.id, artifact]));
    const currentSegmentation = currentById.get(segmentation.id);
    if (!currentSegmentation || currentSegmentation.type !== 'segmentation'
      || currentSegmentation.status !== 'locked'
      || currentSegmentation.revision !== segmentation.revision
      || currentSegmentation.sha256 !== segmentation.sha256) {
      throw new Error('locked segmentation changed before contract publication');
    }
    await verifyLockedArtifact(root, currentSegmentation);
    for (const lockedInput of lockedInputs) {
      const artifact = currentById.get(lockedInput.id);
      if (!artifact || (await verifyLockedArtifact(root, artifact)).sha256 !== lockedInput.sha256) {
        throw new Error(`locked input changed before contract publication: ${lockedInput.id}`);
      }
      if (artifact.status !== 'locked' || artifact.revision !== lockedInput.revision) {
        throw new Error(`locked input changed before contract publication: ${lockedInput.id}`);
      }
    }
    const currentAuthorityArtifacts = authorityArtifacts.map(artifact => {
      const currentArtifact = currentById.get(artifact.id);
      if (!currentArtifact || currentArtifact.status !== 'locked'
        || currentArtifact.revision !== artifact.revision
        || currentArtifact.sha256 !== artifact.sha256) {
        throw new Error(`realism authority changed before contract publication: ${artifact.id}`);
      }
      return currentArtifact;
    });
    const currentRequiredBindingCandidates = [
      // Same candidate order as the initial derivation: binding derivation keeps
      // the first asset per character scope, so a different order would report
      // a false binding change whenever a character has several locked views.
      ...(assetManifest?.items ?? current.artifacts.filter(artifact => reviewedInputIds.includes(artifact.id))
        .map(artifact => currentById.get(artifact.id)).filter(Boolean)),
      ...currentAuthorityArtifacts
    ];
    const currentRequiredBindings = deriveRequiredBindingsFromAssets(currentRequiredBindingCandidates, { segmentId: input.segmentId });
    const normalizedBindingEntries = bindingContract => bindingContract.entries
      .map(entry => JSON.stringify(entry))
      .sort();
    if (JSON.stringify(normalizedBindingEntries(currentRequiredBindings))
      !== JSON.stringify(normalizedBindingEntries(contract.requiredBindings))) {
      throw new Error('required bindings changed before contract publication');
    }
    // Keep the full state for the same reason as the pre-publication check:
    // binding verification owns the current-artifact resolution step.
    assertRequiredBindingsSatisfied(currentRequiredBindings, current.artifacts);
    const sha256 = createHash('sha256').update(`${JSON.stringify(contract, null, 2)}\n`).digest('hex');
    const artifact = {
      id: input.id, type: 'segment_contract', segmentId: input.segmentId,
      revision: input.revision, status: 'awaiting_review', path, sha256,
      ...(supersedesArtifactId ? { supersedesArtifactId } : {})
    };
    current.artifacts.push(artifact);
    current.updatedAt = new Date().toISOString();
    assertProjectState(current);
    await commitJsonTransaction(root, `segment-contract-${input.id}`, [
      { path: join(root, path), value: contract },
      { path: join(root, 'project-state.json'), value: current }
    ]);
    return artifact;
  });
}
