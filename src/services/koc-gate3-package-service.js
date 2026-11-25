import { access, readFile } from 'node:fs/promises';
import { constants } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, relative, resolve, sep } from 'node:path';
import { readJson, writeJsonAtomic } from '../storage/json-store.js';
import { writeTextAtomic } from '../storage/text-store.js';
import { sha256File, sha256Text } from '../storage/checksum.js';
import { currentArtifactsOf } from '../domain/current-artifact.js';
import { assertSourceFactAnalysis } from '../domain/source-fact-analysis.js';
import { verifyLockedArtifact } from './artifact-file-service.js';
import {
  assertSeedanceSourcePromptReferences,
  compileSeedanceMediaBoundPrompt,
  verifySeedanceMediaTokenMapping
} from './seedance-media-binding-service.js';
import { requireCleanSeedanceExecutionPrompt } from './seedance-prompt-lint-service.js';

const SHA256 = /^[a-f0-9]{64}$/;
// Seedance-only route: verified only on the named Seedance models, so it does not
// follow VIDEO_DEFAULT_MODEL (config/defaults.js); switching needs its own verification.
const KOC_LIBTV_MODELS = new Set(['Seedance 2.0 VIP', 'Seedance 2.0 Mini']);

function inside(root, path, label) {
  const absolute = resolve(root, path ?? '');
  if (absolute !== root && !absolute.startsWith(`${root}${sep}`)) throw new Error(`${label} must stay inside the project`);
  return absolute;
}

function requiredText(value, label) {
  if (typeof value !== 'string' || value.trim() === '') throw new TypeError(`${label} must be a non-empty string`);
  return value.trim();
}

function exactSha(value, label) {
  if (!SHA256.test(value ?? '')) throw new TypeError(`${label} must be a lowercase SHA-256`);
  return value;
}

function canonicalJsonSha(value) {
  return createHash('sha256').update(`${JSON.stringify(value, null, 2)}\n`).digest('hex');
}

async function readableFile(root, path, label) {
  const absolute = inside(root, path, label);
  await access(absolute, constants.R_OK);
  return absolute;
}

async function writeExactText(path, text) {
  try {
    const existing = await readFile(path, 'utf8');
    if (existing !== text) throw new Error(`refusing to overwrite a different existing KOC candidate file: ${path}`);
    return { path, reused: true };
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error;
  }
  await writeTextAtomic(path, text);
  return { path, reused: false };
}

async function writeExactJson(path, value) {
  const text = `${JSON.stringify(value, null, 2)}\n`;
  try {
    const existing = await readFile(path, 'utf8');
    if (existing !== text) throw new Error(`refusing to overwrite a different existing KOC candidate file: ${path}`);
    return { path, reused: true };
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error;
  }
  await writeJsonAtomic(path, value);
  return { path, reused: false };
}

function planLaneMap(plan) {
  if (plan?.kind !== 'koc_remake_plan' || plan.preparationBarrier?.status !== 'PASS') {
    throw new Error('KOC Gate 3 packages require a preparation-barrier PASS koc_remake_plan');
  }
  if (plan.firstFramePolicy !== 'none' || (plan.firstFrameSegmentIds ?? []).length !== 0) {
    throw new Error('this KOC Gate 3 compiler only accepts the locked no-first-frame route');
  }
  const lanes = plan.execution?.lanes;
  if (!Array.isArray(lanes) || lanes.length === 0) throw new Error('KOC plan has no execution lanes');
  const result = new Map();
  for (const lane of lanes) {
    requiredText(lane?.segmentId, 'KOC lane segmentId');
    if (result.has(lane.segmentId)) throw new Error(`KOC plan has duplicate lane ${lane.segmentId}`);
    const controls = (lane.mediaBindings ?? []).filter(item => item.mediaKind === 'video' && item.role === 'koc_aroll_control');
    const identities = (lane.mediaBindings ?? []).filter(item => item.mediaKind === 'image' && item.role === 'character_reference');
    if (controls.length !== 1 || identities.length !== 1) throw new Error(`${lane.segmentId} must bind exactly one control video and one identity image`);
    exactSha(controls[0].sha256, `${lane.segmentId} control SHA`);
    exactSha(identities[0].sha256, `${lane.segmentId} identity SHA`);
    const duration = Number(lane.sourceRange?.endSec) - Number(lane.sourceRange?.startSec);
    if (!Number.isFinite(duration) || duration <= 0 || duration > 15) throw new Error(`${lane.segmentId} source range must be positive and at most 15 seconds`);
    result.set(lane.segmentId, { lane, control: controls[0], identity: identities[0], editorialDuration: Number(duration.toFixed(6)) });
  }
  return result;
}

function currentLockedArtifact(state, type, label) {
  const candidates = currentArtifactsOf(state.artifacts ?? [], item => item.type === type && item.status === 'locked');
  if (candidates.length !== 1) throw new Error(`KOC Gate 3 requires exactly one current locked ${label}`);
  return candidates[0];
}

async function currentSourceFact(root, state, options) {
  const artifact = currentLockedArtifact(state, 'source_fact_analysis', 'source fact analysis');
  const inspected = await options.verifyLocked(root, artifact);
  const analysis = assertSourceFactAnalysis(await options.readJson(inspected.path));
  return { artifact, analysis, sha256: inspected.sha256 };
}

async function currentIdentity(root, state, plan, options) {
  const artifact = (state.artifacts ?? []).find(item => item.id === plan.identityReference?.id
    && item.type === 'project_asset' && item.status === 'locked');
  if (!artifact) throw new Error('KOC plan identity reference is not a locked project asset');
  if (artifact.sha256 !== plan.identityReference.sha256) throw new Error('KOC plan identity SHA does not match the locked project asset');
  const inspected = await options.verifyLocked(root, artifact);
  if (inspected.sha256 !== plan.identityReference.sha256) throw new Error('locked identity asset checksum differs from the KOC plan');
  return { id: artifact.id, path: inspected.path, sha256: inspected.sha256, mediaKind: 'image' };
}

function mediaFor(segmentId, laneState, identity, controlPath) {
  return {
    imageInputs: [{ id: identity.id, path: identity.path, sha256: identity.sha256 }],
    videoInputs: [{ id: laneState.control.id, path: controlPath, sha256: laneState.control.sha256 }],
    audioInputs: [],
    responsibilityMap: {
      [identity.id]: {
        controls: ['replacement_whole_head_identity', 'hair_identity', 'facial_feature_consistency'],
        mustNotControl: ['source_timing', 'head_pose', 'body', 'wardrobe', 'product', 'background', 'camera', 'captions', 'source_audio']
      },
      [laneState.control.id]: {
        controls: ['source_timing', 'frame_sequence', 'target_head_motion', 'body', 'wardrobe', 'product', 'background', 'camera', 'captions', 'embedded_source_audio', 'dialogue_lipsync_clock'],
        mustNotControl: ['old_face_identity', 'old_head_identity', 'old_hair_identity', 'replacement_whole_head_identity', 'new_first_frame', 'new_broll', 'new_dialogue', 'audio_retiming']
      }
    }
  };
}

function generationModel(value) {
  const model = value ?? 'Seedance 2.0 VIP';
  if (!KOC_LIBTV_MODELS.has(model)) throw new Error(`unsupported KOC LibTV generationModel: ${model}`);
  return model;
}

function expectedSourceReferences(identityId, controlId, sourcePrompt) {
  const exact = new RegExp(`@素材\\[(?:${identityId}|${controlId})\\]`, 'gu');
  const seen = new Set([...sourcePrompt.matchAll(exact)].map(match => match[0]));
  if (seen.size !== 2 || !seen.has(`@素材[${identityId}]`) || !seen.has(`@素材[${controlId}]`)) {
    throw new Error('KOC source prompt must explicitly use the exact identity and control media IDs');
  }
}

function packageValue({ plan, laneState, sourceFact, identity, controlPath, sourcePromptPath, sourcePromptSha256, executionPromptPath, executionPrompt, bindings, mapping, generationModel: model }) {
  const generationDuration = Math.ceil(laneState.editorialDuration);
  const input = {
    prompt: executionPrompt,
    duration: generationDuration,
    editorialDuration: laneState.editorialDuration,
    ratio: '9:16',
    resolution: '480p',
    generateAudio: true,
    imageInputs: [identity.path],
    videoInputs: [controlPath],
    audioInputs: []
  };
  const fingerprintPayload = {
    projectId: plan.projectId,
    segmentId: laneState.lane.segmentId,
    generationModel: model,
    sourceFact: { id: sourceFact.artifact.id, sha256: sourceFact.sha256 },
    sourceRange: laneState.lane.sourceRange,
    firstFramePolicy: plan.firstFramePolicy,
    sourcePromptSha256,
    executionPromptSha256: sha256Text(executionPrompt),
    mediaBindings: bindings,
    input
  };
  return {
    schemaVersion: 1,
    kind: 'koc_gate3_candidate_package',
    status: 'awaiting_gate3_review',
    projectId: plan.projectId,
    segmentId: laneState.lane.segmentId,
    sourceFactBinding: {
      id: sourceFact.artifact.id,
      revision: sourceFact.artifact.revision,
      sha256: sourceFact.sha256,
      sourceVideoSha256: sourceFact.analysis.referenceVideo.artifactSha256
    },
    sourceRange: { ...laneState.lane.sourceRange, editorialDuration: laneState.editorialDuration },
    firstFramePolicy: 'none',
    sourcePrompt: { path: sourcePromptPath, sha256: sourcePromptSha256 },
    executionPrompt: { path: executionPromptPath, sha256: sha256Text(executionPrompt) },
    input,
    mediaBindingContractVersion: 1,
    mediaBindings: bindings,
    mediaTokenMappingManifest: mapping,
    fingerprint: {
      sha256: canonicalJsonSha(fingerprintPayload),
      inputMedia: {
        image: [{ path: identity.path, sha256: identity.sha256 }],
        video: [{ path: controlPath, sha256: laneState.control.sha256 }],
        audio: []
      },
      generationContract: {
        status: 'PENDING_GATE4_LIVE_READBACK',
        provider: 'libtv',
        transport: 'official_cli',
        model,
        projectUuid: null,
        nodeName: null,
        request: { duration: generationDuration, ratio: '9:16', resolution: '480p', enableSound: true, count: 1 },
        postprocessTrim: { startSeconds: 0, endSeconds: laneState.editorialDuration }
      }
    },
    preflight: {
      status: 'PASS',
      checks: [
        'current_source_fact_bound',
        'plan_control_sha_matches',
        'identity_sha_matches',
        'no_first_frame_bound',
        'source_prompt_semantic_media_only',
        'compiled_media_mapping_verified',
        'zero_context_lint_pass',
        'embedded_source_audio_no_detached_track',
        '480p_and_sound_enabled_for_future_node',
        'no_paid_generation_triggered'
      ]
    },
    reviews: {
      sourceFidelity: { status: 'PENDING' },
      performanceLiveness: { status: 'PENDING' },
      deliveryCompleteness: { status: 'PENDING' }
    },
    assistantMaySubmitPaidGeneration: false,
    paidGenerationTriggered: false
  };
}

/**
 * Compile zero-context KOC candidates for Gate 3 only.  These local packages
 * have no LibTV project/node binding and cannot be used for canvas execution
 * until Gate 4 performs a fresh live-node readback.
 */
export async function compileKocGate3Packages(root, input, dependencies = {}) {
  root = resolve(root);
  if (input?.schemaVersion !== 1 || input.kind !== 'koc_gate3_package_job') throw new Error('invalid KOC Gate 3 package job');
  const options = {
    readJson: dependencies.readJson ?? readJson,
    verifyLocked: dependencies.verifyLockedArtifact ?? verifyLockedArtifact
  };
  const state = await options.readJson(join(root, 'project-state.json'));
  const planPath = await readableFile(root, requiredText(input.planPath, 'planPath'), 'planPath');
  const plan = await options.readJson(planPath);
  if (plan.projectId !== state.projectId || plan.projectId !== input.projectId) throw new Error('KOC Gate 3 package projectId does not match project state');
  const lanes = planLaneMap(plan);
  const sourceFact = await currentSourceFact(root, state, options);
  if (sourceFact.analysis.referenceVideo.artifactSha256 !== plan.sourceVideo.sha256) throw new Error('current source fact authority does not match the KOC plan source video');
  const identity = await currentIdentity(root, state, plan, options);
  if (!Array.isArray(input.lanes) || input.lanes.length !== lanes.size) throw new Error('KOC Gate 3 package job must cover every KOC lane exactly once');
  const jobLanes = new Map(input.lanes.map(item => [item?.segmentId, item]));
  if (jobLanes.size !== input.lanes.length) throw new Error('KOC Gate 3 package job has duplicate segment IDs');
  const outputDirectory = inside(root, input.outputDirectory ?? 'prompts/koc', 'outputDirectory');
  const model = generationModel(input.generationModel);
  const outputDirectoryRelative = relative(root, outputDirectory);
  const results = [];
  for (const [segmentId, laneState] of lanes) {
    const jobLane = jobLanes.get(segmentId);
    if (!jobLane) throw new Error(`KOC Gate 3 package job lacks ${segmentId}`);
    const sourcePromptPath = await readableFile(root, requiredText(jobLane.sourcePromptPath, `${segmentId}.sourcePromptPath`), `${segmentId}.sourcePromptPath`);
    const controlPath = await readableFile(root, requiredText(jobLane.controlVideoPath, `${segmentId}.controlVideoPath`), `${segmentId}.controlVideoPath`);
    if (await sha256File(controlPath) !== laneState.control.sha256) throw new Error(`${segmentId} control video SHA does not match the KOC plan`);
    const sourcePrompt = await readFile(sourcePromptPath, 'utf8');
    const sourcePromptSha256 = await sha256File(sourcePromptPath);
    assertSeedanceSourcePromptReferences(sourcePrompt);
    expectedSourceReferences(identity.id, laneState.control.id, sourcePrompt);
    const compiledInputs = mediaFor(segmentId, laneState, identity, controlPath);
    const compiled = compileSeedanceMediaBoundPrompt(sourcePrompt, compiledInputs);
    verifySeedanceMediaTokenMapping(sourcePrompt, compiled.text, compiled.mediaTokenMappingManifest);
    requireCleanSeedanceExecutionPrompt(compiled.text, {
      bindings: compiled.bindings,
      narrativePerformance: { sourceControlledPerformance: true }
    });
    const executionPromptPath = join(outputDirectory, `${segmentId}-execution-prompt.txt`);
    const packagePath = join(outputDirectory, `${segmentId}-gate3-candidate-package.json`);
    const packageItem = packageValue({
      plan,
      laneState,
      sourceFact,
      identity,
      controlPath,
      sourcePromptPath: jobLane.sourcePromptPath,
      sourcePromptSha256,
      executionPromptPath: `${outputDirectoryRelative}/${segmentId}-execution-prompt.txt`,
      executionPrompt: compiled.text,
      bindings: compiled.bindings,
      mapping: compiled.mediaTokenMappingManifest,
      generationModel: model
    });
    await writeExactText(executionPromptPath, compiled.text);
    await writeExactJson(packagePath, packageItem);
    results.push({
      segmentId,
      sourcePromptPath: jobLane.sourcePromptPath,
      executionPromptPath: `${outputDirectoryRelative}/${segmentId}-execution-prompt.txt`,
      packagePath: `${outputDirectoryRelative}/${segmentId}-gate3-candidate-package.json`,
      packageSha256: canonicalJsonSha(packageItem),
      fingerprintSha256: packageItem.fingerprint.sha256,
      editorialDuration: laneState.editorialDuration,
      generationDuration: packageItem.input.duration
    });
  }
  return {
    schemaVersion: 1,
    kind: 'koc_gate3_candidate_package_set',
    projectId: plan.projectId,
    sourceFactBinding: { id: sourceFact.artifact.id, sha256: sourceFact.sha256 },
    firstFramePolicy: 'none',
    status: 'PREPARED_FOR_INDEPENDENT_GATE3_REVIEW',
    results,
    assistantMaySubmitPaidGeneration: false,
    paidGenerationTriggered: false
  };
}
