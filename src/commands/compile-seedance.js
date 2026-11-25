import { excludeOffscreenStillInputs } from '../services/generation-input-policy-service.js';
import { resolveSharedExecutionRequirements } from '../services/shared-execution-requirements-service.js';
import { carryVerifiedSourceSegmentAssetReuse } from '../services/source-segment-asset-reuse-service.js';
import { join, resolve } from 'node:path';
import { readFile } from 'node:fs/promises';
import { option } from './args.js';
import { readJson, writeJsonAtomic } from '../storage/json-store.js';
import { compileSeedancePackage } from '../services/seedance-package-service.js';
import { assertArtifact } from '../domain/artifact.js';
import { currentArtifactsOf } from '../domain/current-artifact.js';
import {
  loadCanonicalSegments,
  resolveSourceTimedGraphicOverlayExpectedBindings,
  verifySourceTimedGraphicOverlayMaps
} from './assets.js';
import { applicableRules } from '../services/rule-service.js';
import { verifyLockedArtifact } from '../services/artifact-file-service.js';
import { verifyAssetManifestEvidence } from '../services/asset-manifest-evidence-service.js';
import {
  assertPromptExcludesEmotionPerformanceCapsule,
  renderEmotionPerformanceCapsules
} from '../domain/emotion-performance.js';
import { loadVerifiedCapabilityManifest } from '../services/director-route-service.js';
import {
  assertNarrationMatchesCapabilityManifest,
  assertSpatialContract,
  assertScenePhotography,
  assertPromptExcludesDirectorCapsuleMetadata,
  renderDirectorCapabilityCapsules,
  renderNarrationTimedContinuityEvidence
} from '../domain/director-narration.js';
import {
  requireCleanSeedanceExecutionPrompt,
  hasSingleSpeakerSequenceCoverage,
  hasSimpleDialogueSequenceCoverage,
  requireSeedanceNarrativePerformancePrompt
} from '../services/seedance-prompt-lint-service.js';
import { compileSeedanceMediaBoundPrompt, verifySeedanceMediaTokenMapping } from '../services/seedance-media-binding-service.js';
import { writeTextAtomic } from '../storage/text-store.js';
import { sha256File, sha256Text } from '../storage/checksum.js';
import { resolveProjectVideoResolution } from '../services/video-resolution-service.js';
import { assertExecutionControlContract } from '../domain/execution-control-contract.js';
import { realismContractsVersionOf, assertRequiredBindingsSatisfied } from '../domain/realism-contracts.js';
import { verifyCanonicalPromptSourceForCompilation } from '../services/canonical-prompt-source-service.js';
import { assertAudioExecutionPlan } from '../domain/audio-execution-plan.js';
import { generationWindowTrim, fullWindowTimeMapping } from '../domain/generation-window-trim.js';

export function lockedPrompt(project, segmentId) {
  const prompts = (project.artifacts ?? [])
    .filter(artifact => artifact.type === 'seedance_prompt' && artifact.segmentId === segmentId && artifact.status === 'locked'
      && artifact.promptStage !== 'compiled_execution' && !artifact.invalidatedByScopeRevisionId)
    .map(assertArtifact)
    .sort((left, right) => right.revision - left.revision || left.id.localeCompare(right.id));
  if (prompts.length > 1 && prompts[0].revision === prompts[1].revision) {
    throw new Error(`multiple locked Seedance prompts for ${segmentId} have revision ${prompts[0].revision}`);
  }
  return prompts[0];
}

function latestLockedArtifact(project, type, segmentId, label) {
  const candidates = (project.artifacts ?? [])
    .filter(artifact => artifact.type === type && artifact.segmentId === segmentId && artifact.status === 'locked')
    .map(assertArtifact)
    .sort((left, right) => right.revision - left.revision || left.id.localeCompare(right.id));
  if (candidates.length === 0) throw new Error(`a locked ${label} for ${segmentId} is required`);
  if (candidates.length > 1 && candidates[0].revision === candidates[1].revision) {
    throw new Error(`multiple locked ${label} artifacts have revision ${candidates[0].revision}`);
  }
  return candidates[0];
}

export function latestLockedProjectArtifact(project, type, label) {
  const candidates = currentArtifactsOf(project.artifacts ?? [], artifact => artifact.type === type && artifact.status === 'locked')
    .map(assertArtifact)
    .sort((left, right) => right.revision - left.revision || left.id.localeCompare(right.id));
  if (candidates.length === 0) return null;
  if (candidates.length > 1 && candidates[0].revision === candidates[1].revision) {
    throw new Error(`multiple locked ${label} artifacts have revision ${candidates[0].revision}`);
  }
  return candidates[0];
}

function binding(artifact) {
  return {
    id: artifact.id,
    revision: artifact.revision,
    status: artifact.status,
    sha256: artifact.sha256,
    lockedByReviewId: artifact.lockedByReviewId
  };
}

function applyExactSourceAudioAuthority(compiled, segmentContractPayload) {
  const constraints = segmentContractPayload?.immutableConstraints ?? [];
  const exactAudioConstraint = constraints.find(value => typeof value === 'string'
    && value.includes('唯一声音') && value.includes('不改词') && value.includes('不变速')
    && value.includes('不变调') && value.includes('不重配'));
  if (!exactAudioConstraint) return;
  for (const audio of compiled.audioInputs ?? []) {
    const declared = segmentContractPayload?.assetResponsibilities?.[audio.id];
    if (typeof declared !== 'string' || !declared.includes('原音频内容')) continue;
    compiled.responsibilityMap[audio.id] = {
      controls: ['source_audio_waveform', 'dialogue_words', 'original_speaker_timbre', 'dialogue_timing', 'cadence', 'pauses', 'stress', 'dialogue_lipsync_clock', 'action_clock', 'trim_window'],
      mustNotControl: ['visual_identity', 'wardrobe', 'product_appearance', 'scene', 'camera', 'framing']
    };
    compiled.responsibilityMap.text = {
      ...compiled.responsibilityMap.text,
      controls: compiled.responsibilityMap.text.controls.filter(control => control !== 'sound'),
      mustNotControl: [...new Set([...(compiled.responsibilityMap.text.mustNotControl ?? []), 'locked source audio content, timbre, speed, pitch, pauses and timing'])]
    };
  }
}

function numericRange(value, field) {
  if (!Array.isArray(value) || value.length !== 2 || !value.every(Number.isFinite) || value[0] < 0 || value[1] <= value[0]) {
    throw new Error(`${field} must be an ascending numeric range`);
  }
  return value;
}

async function loadLibTvTransportContexts(root, compiled, overlayMaps) {
  const selectedVideos = new Map((compiled.videoInputs ?? []).map(item => [item.id, item]));
  if (selectedVideos.size === 0) return { contexts: [], registry: null };
  const registryPath = 'planning/libtv-transport-control-context-v1.json';
  const registry = await readJson(join(root, registryPath)).catch(error => error.code === 'ENOENT' ? null : Promise.reject(error));
  if (!registry) return { contexts: [], registry: null };
  if (registry.kind !== 'libtv_transport_control_context_registry_v1' || !Array.isArray(registry.contexts)) {
    throw new Error('LibTV transport context registry has an invalid schema');
  }
  const contexts = [];
  const seen = new Set();
  for (const context of registry.contexts) {
    if (!selectedVideos.has(context?.coreVideoId)) continue;
    if (seen.has(context.coreVideoId)) throw new Error(`LibTV transport context has a duplicate core controller: ${context.coreVideoId}`);
    seen.add(context.coreVideoId);
    const video = selectedVideos.get(context.coreVideoId);
    const map = overlayMaps.find(item => item.controllerAssetId === context.coreVideoId);
    if (!map) throw new Error(`LibTV transport context must bind a source-map controller: ${context.coreVideoId}`);
    if (context.kind !== 'anonymous_broll_transport_context_v1' || context.transportOnly !== true
      || context.corePath !== video.path || context.coreVideoSha256 !== video.sha256) {
      throw new Error(`LibTV transport context does not exactly bind the compiled controller: ${context.coreVideoId}`);
    }
    for (const field of ['coreVideoSha256', 'expandedSha256', 'masterSha256']) {
      if (!/^[a-f0-9]{64}$/.test(context[field] ?? '')) throw new Error(`LibTV transport context ${field} must be a SHA-256`);
    }
    for (const field of ['corePath', 'expandedPath', 'masterPath']) {
      if (typeof context[field] !== 'string' || context[field].startsWith('/') || context[field].includes('..')) {
        throw new Error(`LibTV transport context ${field} must remain inside the project`);
      }
    }
    const expanded = await sha256File(join(root, context.expandedPath));
    const master = await sha256File(join(root, context.masterPath));
    if (expanded !== context.expandedSha256 || master !== context.masterSha256) {
      throw new Error(`LibTV transport context file checksum changed for ${context.coreVideoId}`);
    }
    numericRange(context.expandedWindowSec, `LibTV transport context ${context.coreVideoId}.expandedWindowSec`);
    numericRange(context.coreSourceWindowSec, `LibTV transport context ${context.coreVideoId}.coreSourceWindowSec`);
    numericRange(context.coreRelativeWindowSec, `LibTV transport context ${context.coreVideoId}.coreRelativeWindowSec`);
    if (context.expandedWindowSec[1] - context.expandedWindowSec[0] <= 1.8
      || context.coreRelativeWindowSec[1] > context.expandedWindowSec[1] - context.expandedWindowSec[0]
      || context.coreSourceWindowSec[0] !== map.entry.sourceWindowSec[0]
      || context.coreSourceWindowSec[1] !== map.entry.sourceWindowSec[1]) {
      throw new Error(`LibTV transport context has an invalid core/expanded timing contract for ${context.coreVideoId}`);
    }
    contexts.push(structuredClone(context));
  }
  return {
    contexts: contexts.sort((left, right) => left.coreVideoId.localeCompare(right.coreVideoId)),
    registry: { path: registryPath, sha256: await sha256File(join(root, registryPath)) }
  };
}

function requiredAnonymousBrollControllers(segment) {
  return (segment?.segmentAssetRequirements ?? [])
    .filter(value => typeof value === 'string' && /^anonymous-broll-control-br00[1-4]$/.test(value))
    .sort();
}

function isAnonymousBrollController(asset) {
  return asset?.type === 'segment_asset'
    && asset?.assetType === 'director_view_proxy'
    && /anonymous B-roll controller only/i.test(asset?.authorityScope ?? '');
}

function omitProductReferenceInput(manifest, promptText) {
  const products = (manifest.items ?? []).filter(item => item.type === 'product_reference' && item.status === 'locked');
  if (products.length !== 1) {
    throw new Error('--omit-product-reference-input requires exactly one locked product_reference in the reviewed manifest');
  }
  const [product] = products;
  if (promptText.includes(`@素材[${product.id}]`)) {
    throw new Error('--omit-product-reference-input requires a canonical source prompt with no product-image media token');
  }
  return {
    ...manifest,
    items: manifest.items.map(item => item.id === product.id
      ? {
          ...item,
          required: false,
          excludeFromGeneration: true,
          excludeFromGenerationReason: 'excluded: user-approved product reference remains local evidence for this generation unit'
        }
      : item)
  };
}

export function assertRequiredAnonymousBrollControllers(segment, overlayMaps, compiled) {
  const required = requiredAnonymousBrollControllers(segment);
  if (required.length === 0) return;
  if (overlayMaps.length !== required.length) {
    throw new Error(`source-modification B-roll requires exactly ${required.length} map-bound anonymous controller video input(s) for ${segment.id}`);
  }
  const selectedVideoIds = new Set((compiled.videoInputs ?? []).map(input => input.id));
  for (const requirement of required) {
    const map = overlayMaps.find(candidate => candidate.controllerAssetId === requirement
      || candidate.controllerAssetId.startsWith(`${requirement}-`));
    if (!map || !selectedVideoIds.has(map.controllerAssetId)) {
      throw new Error(`source-modification B-roll requires its locked anonymous controller video input: ${requirement}`);
    }
  }
}

export async function runCompileSeedance(args) {
  const root = resolve(option(args, 'project'));
  const segmentId = option(args, 'segment');
  const project = await readJson(join(root, 'project-state.json'));
  const outputRevisionText = option(args, 'output-revision', { required: false });
  const outputRevision = outputRevisionText === undefined ? null : Number(outputRevisionText);
  if (outputRevision !== null && (!Number.isInteger(outputRevision) || outputRevision < 1)) throw new Error('--output-revision must be a positive integer');
  const outputSuffix = outputRevision === null ? '' : `-v${outputRevision}`;
  const outputPaths = ['execution-prompt'+outputSuffix+'.txt', 'capsule-archive'+outputSuffix+'.txt', 'seedance-package'+outputSuffix+'.json'].map(name => `prompts/${segmentId}/${name}`);
  if (project.artifacts.some(a => a.status === 'locked' && outputPaths.includes(a.path))) throw new Error('compile output would overwrite a locked artifact; use --output-revision');
  const prompt = lockedPrompt(project, segmentId);
  const assetManifestPath = `assets/${segmentId}-asset-manifest.json`;
  const assetManifest = await readJson(join(root, assetManifestPath));
  const segments = await loadCanonicalSegments(root, project, { requireLockedSegmentation: true });
  await verifyLockedArtifact(root, prompt);
  const manifestEvidence = await verifyAssetManifestEvidence(root, project, assetManifest, assetManifestPath);
  const contract = latestLockedArtifact(project, 'segment_contract', segmentId, 'segment contract');
  const narration = latestLockedArtifact(project, 'shot_narration', segmentId, 'shot narration');
  const sourceFactAnalysis = latestLockedProjectArtifact(project, 'source_fact_analysis', 'source fact analysis');
  if (narration.id !== prompt.narrationSourceId || narration.sha256 !== prompt.narrationSha256) {
    throw new Error('latest locked shot narration does not match the locked prompt binding');
  }
  await verifyLockedArtifact(root, contract);
  const segmentContractPayload = await readJson(join(root, contract.path));
  await verifyLockedArtifact(root, narration);
  if (sourceFactAnalysis) await verifyLockedArtifact(root, sourceFactAnalysis);
  const narrationPayload = await readJson(join(root, narration.path));
  // Additive spatial evidence must not bypass validation on legacy projects
  // without a director route. Absence remains compatible with locked history.
  for (const shot of narrationPayload.shots ?? []) {
    if (shot.spatialContract !== undefined) assertSpatialContract(shot.spatialContract, `shot ${shot.shotId}.spatialContract`);
    if (shot.scenePhotography !== undefined) assertScenePhotography(shot.scenePhotography, `shot ${shot.shotId}.scenePhotography`);
  }
  const promptText = await readFile(join(root, prompt.path), 'utf8');
  const omitProductReference = args.includes('--omit-product-reference-input');
  let compilationAssetManifest = omitProductReference
    ? omitProductReferenceInput(assetManifest, promptText)
    : assetManifest;
  const offscreenText = option(args, 'exclude-offscreen-image-ids', { required: false });
  if (offscreenText !== undefined) compilationAssetManifest = excludeOffscreenStillInputs(compilationAssetManifest, offscreenText.split(','), { promptText, referenceRoleStatus: project.routeDecision?.referenceRoleStatus, requiredBindings: segmentContractPayload.requiredBindings });
  const realismContractsVersion = realismContractsVersionOf(project);
  const canonicalPromptSource = realismContractsVersion === 2
    ? await verifyCanonicalPromptSourceForCompilation(root, project, prompt)
    : null;
  const audioExecutionPlan = segmentContractPayload.audioExecutionPlan === undefined
    ? null
    : structuredClone(assertAudioExecutionPlan(segmentContractPayload.audioExecutionPlan));
  if (realismContractsVersion === 2) {
    assertRequiredBindingsSatisfied(segmentContractPayload.requiredBindings, project.artifacts);
    if (!audioExecutionPlan) throw new Error('realism contracts v2 require a locked segment audio execution plan');
  }
  assertPromptExcludesEmotionPerformanceCapsule(promptText);
  assertPromptExcludesDirectorCapsuleMetadata(promptText);
  const directorRoute = await loadVerifiedCapabilityManifest(root, project, { segmentId });
  if (directorRoute) {
    assertNarrationMatchesCapabilityManifest(narrationPayload, directorRoute.manifest, directorRoute.sha256);
  }
  const contextPath = option(args, 'rule-context', { required: false });
  const matchedRules = contextPath
    ? await applicableRules(root, await readJson(resolve(contextPath)))
    : [];
  const videoExecutor = option(args, 'video-executor', { required: false }) ?? 'libtv';
  const videoModel = option(args, 'video-model', { required: false });
  const includeReferenceVideo = args.includes('--include-source-video');
  const userConfirmedVideoUpload = args.includes('--user-confirmed-video-upload');
  const overridePath = option(args, 'execution-requirement-overrides', { required: false });
  const executionRequirementOverrides = overridePath ? await readJson(resolve(overridePath)) : audioExecutionPlan?.sharedExecutionRequirements?.executionRequirementOverrides;
  const sharedRequirements = resolveSharedExecutionRequirements({ projectId: project.projectId, scopeId: segmentId, executionRequirementOverrides });
  const legacyDisableAudio = args.includes('--disable-audio');
  if (audioExecutionPlan && legacyDisableAudio && audioExecutionPlan.generateAudio) {
    throw new Error('--disable-audio conflicts with the locked audio execution plan; revise the plan instead of overriding Gate 2 at compile time');
  }
  const generateAudio = audioExecutionPlan?.generateAudio ?? (legacyDisableAudio ? false : sharedRequirements.generatedAudio);
  if (includeReferenceVideo && !userConfirmedVideoUpload) {
    throw new Error('--include-source-video requires prior user confirmation; ask the user before uploading any video input');
  }
  const lockedVideoBaseline = userConfirmedVideoUpload
    ? assetManifest.items.find(item => ['director_view_proxy', 'depth_video_reference'].includes(item.type)
      && item.mediaKind === 'video' && item.status === 'locked')
    : undefined;
  // An anonymous B-roll controller supplies timing and blocking only.  Its
  // raster resolution is deliberately not output-quality authority, so it
  // must not silently upgrade a user-locked 480p generation contract.
  const controllerOnlyVideo = isAnonymousBrollController((project.artifacts ?? [])
    .find(artifact => artifact.id === lockedVideoBaseline?.id));
  const resolutionContract = await resolveProjectVideoResolution(root, project, segmentId, {
    executor: videoExecutor,
    model: videoModel,
    requestedResolution: option(args, 'resolution', { required: false }) ?? sharedRequirements.resolution,
    // A depth map is geometric guidance, not a source-pixel authority. It must
    // still be verified and packaged below, but its raster dimensions must not
    // silently raise the user's requested output resolution.
    includeReferenceVideo: includeReferenceVideo && !controllerOnlyVideo && lockedVideoBaseline?.type !== 'depth_video_reference',
    lockedVideoBaselineAssetId: !controllerOnlyVideo && lockedVideoBaseline?.type !== 'depth_video_reference'
      ? lockedVideoBaseline?.id
      : undefined
  });
  const compilationProject = {
      ...project,
      root,
      // compileSeedancePackage validates the exact prompt that will enter the
      // package.  `lockedPrompt` above intentionally selects the latest
      // segment-scoped artifact, so pass that selection through instead of
      // relying on the legacy project-level `project.prompt` field.
      prompt,
      segments,
      assetManifest: compilationAssetManifest,
      prompt,
      verifiedAssetManifestEvidence: {
        id: assetManifest.id,
        sha256: manifestEvidence.manifestSha256,
        reviewId: manifestEvidence.reviewId
      }
    };
  carryVerifiedSourceSegmentAssetReuse(project, compilationProject);
  const compiled = await compileSeedancePackage(
    compilationProject,
    segmentId,
    {
      applicableHardRules: matchedRules.filter(rule => rule.status === 'hard'),
      resolutionContract,
      includeReferenceVideo,
      allowVideoInputs: userConfirmedVideoUpload,
      audioExecutionPlan,
      promptText,
      generateAudio,
      executionRequirementOverrides
    }
  );
  const canonicalSegment = segments.find(segment => segment.id === segmentId);
  if (!canonicalSegment) throw new Error(`canonical segment not found: ${segmentId}`);
  const requiresAnonymousBrollControl = requiredAnonymousBrollControllers(canonicalSegment).length > 0;
  const hasOverlayMap = (compilationAssetManifest.items ?? []).some(item => item.sourceTimedGraphicOverlayMap);
  const expectedOverlayBindings = requiresAnonymousBrollControl || hasOverlayMap
    ? await resolveSourceTimedGraphicOverlayExpectedBindings(root, project, canonicalSegment)
    : null;
  const sourceTimedGraphicOverlayMaps = await verifySourceTimedGraphicOverlayMaps(
    root, compilationAssetManifest, segmentId, expectedOverlayBindings
  );
  assertRequiredAnonymousBrollControllers(canonicalSegment, sourceTimedGraphicOverlayMaps, compiled);
  const libtvTransport = await loadLibTvTransportContexts(root, compiled, sourceTimedGraphicOverlayMaps);
  applyExactSourceAudioAuthority(compiled, segmentContractPayload);
  const generationDurationOption = option(args, 'generation-duration', { required: false });
  if (generationDurationOption !== undefined) {
    const generationDuration = Number(generationDurationOption);
    const editorialDuration = compiled.duration;
    if (!Number.isInteger(generationDuration)
      || generationDuration < Math.ceil(editorialDuration)
      || generationDuration > 15) {
      throw new Error('--generation-duration must be an integer covering the editorial duration and no longer than 15 seconds');
    }
    compiled.duration = generationDuration;
    compiled.editorialDuration = editorialDuration;
    if (canonicalSegment.generationCoverage?.mappingKind === 'full_window_retime') {
      compiled.postprocessTimeMapping = fullWindowTimeMapping(canonicalSegment, generationDuration, editorialDuration);
      delete compiled.postprocessTrim;
    } else {
      compiled.postprocessTrim = generationWindowTrim(canonicalSegment, generationDuration, editorialDuration);
    }
  }
  if (canonicalSegment.generationCoverage?.mappingKind === 'full_window_retime' && generationDurationOption === undefined) {
    throw new Error('full_window_retime requires explicit --generation-duration');
  }
  const executionPromptPath = `prompts/${segmentId}/execution-prompt${outputSuffix}.txt`;
  // The canonical author is the only writer of model-visible prose.  Overlay
  // maps and short-upload transport windows remain checksum-bound package
  // metadata; appending them here previously leaked workflow terms such as
  // “B-roll” and “Gate 5” into the canvas prompt.
  const mediaBoundPrompt = compileSeedanceMediaBoundPrompt(promptText, compiled);
  verifySeedanceMediaTokenMapping(promptText, mediaBoundPrompt.text, mediaBoundPrompt.mediaTokenMappingManifest);
  compiled.realismContractsVersion = realismContractsVersion;
  if (audioExecutionPlan) compiled.audioExecutionPlan = audioExecutionPlan;
  compiled.sourcePromptPath = prompt.path;
  compiled.promptPath = executionPromptPath;
  compiled.sourceBodySha256 = sha256Text(promptText);
  if (sourceTimedGraphicOverlayMaps.length > 0 || libtvTransport.contexts.length > 0) {
    compiled.nonModelControlMetadata = {
      kind: 'source_timed_overlay_and_transport_metadata_v3',
      sourceTimedGraphicOverlayMaps: structuredClone(sourceTimedGraphicOverlayMaps),
      ...(libtvTransport.contexts.length > 0 ? { libtvTransportContexts: structuredClone(libtvTransport.contexts) } : {})
    };
  }
  if (libtvTransport.contexts.length > 0) compiled.libtvTransportContexts = structuredClone(libtvTransport.contexts);
  compiled.compiledBodySha256 = sha256Text(mediaBoundPrompt.text);
  compiled.executionPromptSha256 = compiled.compiledBodySha256;
  // Canvas preparation is a reversible, non-paid setup step.  The project
  // policy permits it by default; only an explicit contract prohibition may
  // turn it off.  A normal "do not submit paid generation" constraint must
  // not accidentally prevent the user from receiving their reviewable node.
  const canvasPreparationForbidden = segmentContractPayload.immutableConstraints?.some(value => typeof value === 'string'
    && /(?:不得|禁止|不可|不允许).{0,12}(?:准备|创建|上传|绑定).{0,12}(?:LibTV|立布).{0,8}画布/.test(value)) === true;
  compiled.assistantMayPrepareCanvas = !canvasPreparationForbidden;
  compiled.assistantMaySubmitPaidGeneration = false;
  compiled.mediaBindingContractVersion = mediaBoundPrompt.contractVersion;
  compiled.mediaBindings = mediaBoundPrompt.bindings;
  compiled.mediaTokenMappingManifest = mediaBoundPrompt.mediaTokenMappingManifest;
  requireCleanSeedanceExecutionPrompt(mediaBoundPrompt.text, { bindings: mediaBoundPrompt.bindings });
  const routedShots = directorRoute?.manifest.shots.filter(shot => shot.segmentId === segmentId) ?? [];
  const verifiedWanSingleSpeaker = resolutionContract.model === 'Wan 3.0'
    && segmentContractPayload.executionControl?.executionUnitStrategy === 'single_take'
    && routedShots.length === 1 && routedShots[0].characterIds?.length === 1
    && narrationPayload.shots.length === 1
    && narrationPayload.shots[0].shotId === routedShots[0].shotId
    && narrationPayload.shots[0].performancePlan?.dialoguePerformance?.every(line => line.speaker === routedShots[0].characterIds[0]);
  const verifiedSingleSpeakerSequence = Boolean(canonicalPromptSource)
    && segmentContractPayload.executionControl?.executionUnitStrategy === 'single_take'
    && hasSingleSpeakerSequenceCoverage(routedShots, narrationPayload);
  const verifiedSimpleDialogueSequence = Boolean(canonicalPromptSource)
    && segmentContractPayload.executionControl?.executionUnitStrategy === 'single_take'
    && hasSimpleDialogueSequenceCoverage(routedShots, narrationPayload);
  if (project.workflowVersion === 2) requireSeedanceNarrativePerformancePrompt(mediaBoundPrompt.text, {
    ...(realismContractsVersion === 2 && (compiled.inputMode === 'singleImage2video' || verifiedWanSingleSpeaker || verifiedSingleSpeakerSequence || verifiedSimpleDialogueSequence)
      && narrationPayload.shots.every(shot => shot.performanceMode === 'emotion_dlc') ? {
      mode: verifiedSimpleDialogueSequence ? 'verified_simple_dialogue_sequence' : verifiedSingleSpeakerSequence ? 'verified_single_speaker_sequence' : 'verified_narration_event',
      sourcePromptText: promptText,
      sourcePromptBinding: binding(prompt),
      narrationText: await readFile(join(root, narration.path), 'utf8'),
      narrationBinding: binding(narration),
      requestedDurationSeconds: compiled.duration
    } : {}),
    sourceControlledPerformance: [
      'native_source_replacement_instruction_only',
      'koc_source_bound_identity_replacement'
    ].includes(project.remakeControlSelection?.promptPolicy)
  });
  assertPromptExcludesEmotionPerformanceCapsule(mediaBoundPrompt.text);
  assertPromptExcludesDirectorCapsuleMetadata(mediaBoundPrompt.text);
  const capsuleArchiveText = [
    renderEmotionPerformanceCapsules(narrationPayload),
    directorRoute
      ? renderDirectorCapabilityCapsules(narrationPayload, directorRoute.manifest, directorRoute.sha256)
      : renderNarrationTimedContinuityEvidence(narrationPayload)
  ].filter(Boolean).join('\n\n');
  const capsuleArchivePath = `prompts/${segmentId}/capsule-archive${outputSuffix}.txt`;
  await writeTextAtomic(join(root, capsuleArchivePath), `${capsuleArchiveText}\n`);
  compiled.governanceBindings = {
    segmentContract: binding(contract),
    shotNarration: binding(narration),
    ...(sourceFactAnalysis ? { sourceFactAnalysis: binding(sourceFactAnalysis) } : {}),
    ...(directorRoute ? { capabilityManifest: binding(directorRoute.artifact) } : {}),
    ...(directorRoute?.segmentIdentityMap
      ? { segmentIdentityReconciliation: directorRoute.segmentIdentityMap }
      : {}),
    seedancePrompt: binding(prompt),
    ...(canonicalPromptSource ? { canonicalPromptSource: binding(canonicalPromptSource.artifact) } : {}),
    ...(realismContractsVersion === 2 ? { requiredBindings: structuredClone(segmentContractPayload.requiredBindings) } : {}),
    capsuleArchive: {
      path: capsuleArchivePath,
      sha256: sha256Text(`${capsuleArchiveText}\n`),
      embeddedInPrompt: false
    },
    assetManifest: {
      id: assetManifest.id,
      status: assetManifest.status,
      sha256: manifestEvidence.manifestSha256,
      lockedByReviewId: manifestEvidence.reviewId
    },
    ...(sourceTimedGraphicOverlayMaps.length > 0 ? {
      sourceTimedGraphicOverlayMaps: sourceTimedGraphicOverlayMaps.map(item => ({
        controllerAssetId: item.controllerAssetId,
        controllerAssetSha256: item.controllerAssetSha256,
        mapId: item.mapId,
        mapPath: item.mapPath,
        mapSha256: item.mapSha256,
        ...(item.controllerFrameAlignmentAudit ? { controllerFrameAlignmentAudit: item.controllerFrameAlignmentAudit } : {}),
        sourceRowId: item.entry.sourceRowId,
        sourceWindowSec: item.entry.sourceWindowSec,
        sourceFramesInclusive: item.entry.sourceFramesInclusive
      }))
    } : {})
    , ...(libtvTransport.contexts.length > 0 ? {
      libtvTransportContextRegistry: libtvTransport.registry,
      libtvTransportContexts: libtvTransport.contexts.map(context => ({
        coreVideoId: context.coreVideoId,
        coreVideoSha256: context.coreVideoSha256,
        expandedPath: context.expandedPath,
        expandedSha256: context.expandedSha256,
        coreRelativeWindowSec: context.coreRelativeWindowSec
      }))
    } : {})
  };
  if (project.videoGovernanceVersion === 2) {
    compiled.executionControlContract = structuredClone(assertExecutionControlContract(segmentContractPayload.executionControl));
  } else if (segmentContractPayload.executionControl) {
    compiled.executionControlContract = structuredClone(assertExecutionControlContract(segmentContractPayload.executionControl));
  }
  const path = join(root, 'prompts', segmentId, `seedance-package${outputSuffix}.json`);
  await writeTextAtomic(join(root, executionPromptPath), mediaBoundPrompt.text);
  await writeJsonAtomic(path, compiled);
  return {
    path,
    summary: {
      segmentId,
      duration: compiled.duration,
      editorialDuration: compiled.editorialDuration ?? compiled.duration,
      ratio: compiled.ratio,
      resolution: compiled.resolution,
      imageInputCount: compiled.imageInputs.length,
      videoInputCount: compiled.videoInputs.length,
      audioInputCount: compiled.audioInputs.length,
      mediaBindingCount: compiled.mediaBindings.length,
      excludedInputCount: compiled.excludedInputs.length,
      hardRuleCount: compiled.hardRuleIds.length,
      capabilityManifestId: directorRoute?.artifact.id ?? null
    }
  };
}
