import { assertSharedExecutionSettings } from './shared-execution-requirements-service.js';
import { createHash, randomUUID } from 'node:crypto';
import { readFile, readdir, realpath, stat } from 'node:fs/promises';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { RUNNINGHUB_CONTRACT, RUNNINGHUB_NODES } from '../adapters/runninghub-adapter.js';
import { RUNNINGHUB_DEFAULTS, VIDEO_DEFAULT_MODEL } from '../config/defaults.js';
import { sha256File } from '../storage/checksum.js';
import { verifyLockedArtifact } from './artifact-file-service.js';
import { readJson, writeJsonAtomic } from '../storage/json-store.js';
import { withProjectLock } from '../storage/project-lock.js';
import { commitJsonTransaction, recoverJsonTransactions } from '../storage/transaction-journal.js';
import { requireIndependentCreativeAudit, requireSimpleRemakeSystemReview } from './independent-creative-audit-service.js';
import { attachThirdPartyPromptAuditToFingerprint, requireThirdPartyPromptAudit } from './third-party-prompt-audit-service.js';
import { assertUniqueSelectedMediaSha } from './seedance-package-service.js';
import { isWanLibTvModel, normalizeLibTvVideoModel, videoModelProfileById, WAN_LIBTV_REFERENCE_LIMITS } from '../domain/video-model-profile.js';
import { assertSeedanceMediaBindingContract } from './seedance-media-binding-service.js';
import { requireCleanSeedanceExecutionPrompt } from './seedance-prompt-lint-service.js';
import { assertExecutionControlContract } from '../domain/execution-control-contract.js';
import { assertGenerationFailureGate } from './generation-failure-service.js';
import { auditProjectReadiness } from './project-readiness-audit-service.js';
import { requireExecutionControlEvidence } from './execution-control-evidence-service.js';
import { prepareExecutionLedgerAppend } from './execution-ledger-service.js';
import { assertPostprocessTimeMapping } from '../domain/generation-window-trim.js';

const SAFE_TASK_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,255}$/;
const LIBTV_PROJECT_UUID = /^[a-f0-9]{32}$/;
const SAFE_LIBTV_NODE_NAME = /^[A-Za-z0-9._-]+$/;

function outside(root, candidate) {
  const path = relative(root, candidate);
  return path === '..' || path.startsWith(`..${sep}`) || isAbsolute(path);
}

async function verifiedFile(root, recordedPath, label) {
  if (typeof recordedPath !== 'string' || isAbsolute(recordedPath) || outside(root, resolve(root, recordedPath))) {
    throw new Error(`${label} must stay inside project root`);
  }
  const actualRoot = await realpath(root);
  let actual;
  try {
    actual = await realpath(resolve(root, recordedPath));
    if (outside(actualRoot, actual) || !(await stat(actual)).isFile()) throw new Error('invalid');
  } catch {
    throw new Error(`${label} must be a readable project file`);
  }
  return actual;
}

function fingerprintHash(value) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

function processIsAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === 'EPERM';
  }
}

async function assertNoStrictWorkflowDrift(root) {
  const state = await readJson(join(root, 'project-state.json')).catch(error => error.code === 'ENOENT' ? null : Promise.reject(error));
  if (state?.videoGovernanceVersion !== 2) return true;
  const audit = await auditProjectReadiness(root);
  const blockers = audit.findings.filter(item => item.severity === 'error');
  if (blockers.length > 0) {
    throw new Error(`strict video governance readiness BLOCKED: ${blockers.map(item => item.id).join(', ')}; reconcile project evidence before paid generation`);
  }
  return true;
}

const LIBTV_MODELS = new Set(['Seedance 2.0', 'Seedance 2.0 Fast VIP', 'Seedance 2.0 VIP', 'Seedance 2.0 Mini', 'Seedance 2.5', 'Kling O3', 'Wan 3.0', 'Wan 3.0 Prime']);
// Packages compiled before model profiles existed were compiled for Seedance 2.0 VIP;
// keep that historical fallback instead of reinterpreting them as the new default.
const LEGACY_UNBOUND_PACKAGE_MODEL = 'Seedance 2.0 VIP';
const MEDIA_LIMITS_BY_PROFILE = Object.freeze({
  'wan-3-prime-libtv-v1': Object.freeze({ image: 10, video: 5, audio: 5 }),
  'wan-3-libtv-v1': Object.freeze({ image: 10, video: 5, audio: 5 }),
  'seedance-2-fast-libtv-v1': Object.freeze({ image: 9, video: 3, audio: 3 }),
  'seedance-2-5-libtv-v1': Object.freeze({ image: 30, video: 10, audio: 10 }),
  'seedance-2-libtv-v1': Object.freeze({ image: 9, video: 3, audio: 3 }),
  'seedance-2-vip-libtv-v1': Object.freeze({ image: 9, video: 3, audio: 3 }),
  // Current LibTV schema readback for star-video2-mini exposes up to 15 image,
  // 3 video and 3 audio inputs.  Keep its limits distinct from VIP so a Mini
  // package cannot be rejected by the generic preflight after valid compilation.
  'seedance-2-mini-libtv-v1': Object.freeze({ image: 15, video: 3, audio: 3 }),
  'kling-o3-libtv-v1': Object.freeze({ image: 9, video: 3, audio: 0 }),
  'runninghub-seedance-v1': Object.freeze({ image: 9, video: 3, audio: 3 })
});

async function inspectLibTvTransportContexts(root, value, videos) {
  if (value.libtvTransportContexts === undefined) return [];
  if (!Array.isArray(value.libtvTransportContexts)) throw new Error('LibTV transport contexts must be an array');
  const videosById = new Map(videos.map(video => [video.id, video]));
  const seen = new Set();
  const contexts = [];
  for (const context of value.libtvTransportContexts) {
    if (!context || typeof context !== 'object' || Array.isArray(context)) throw new Error('LibTV transport context must be an object');
    const core = videosById.get(context.coreVideoId);
    if (!core) throw new Error(`LibTV transport context references a non-selected core controller: ${context.coreVideoId ?? ''}`);
    if (seen.has(core.id)) throw new Error(`LibTV transport context duplicates core controller: ${core.id}`);
    seen.add(core.id);
    if (context.kind !== 'anonymous_broll_transport_context_v1' || context.transportOnly !== true
      || context.corePath !== core.relativePath || context.coreVideoSha256 !== core.sha256) {
      throw new Error(`LibTV transport context is stale for core controller: ${core.id}`);
    }
    for (const field of ['expandedPath', 'masterPath']) {
      if (typeof context[field] !== 'string' || isAbsolute(context[field]) || outside(root, resolve(root, context[field]))) {
        throw new Error(`LibTV transport context ${field} must stay inside project root`);
      }
    }
    for (const field of ['expandedSha256', 'masterSha256']) {
      if (!/^[a-f0-9]{64}$/.test(context[field] ?? '')) throw new Error(`LibTV transport context ${field} must be a persisted SHA-256`);
    }
    for (const field of ['expandedWindowSec', 'coreSourceWindowSec', 'coreRelativeWindowSec']) {
      if (!Array.isArray(context[field]) || context[field].length !== 2 || !context[field].every(Number.isFinite)
        || context[field][0] < 0 || context[field][1] <= context[field][0]) {
        throw new Error(`LibTV transport context ${field} must be an ascending numeric range`);
      }
    }
    if (context.expandedWindowSec[1] - context.expandedWindowSec[0] <= 1.8
      || context.coreRelativeWindowSec[1] > context.expandedWindowSec[1] - context.expandedWindowSec[0]) {
      throw new Error(`LibTV transport context has an invalid expanded/core duration for ${core.id}`);
    }
    const expandedPath = await verifiedFile(root, context.expandedPath, `LibTV transport expanded media ${core.id}`);
    const masterPath = await verifiedFile(root, context.masterPath, `LibTV transport master ${core.id}`);
    if (await sha256File(expandedPath) !== context.expandedSha256 || await sha256File(masterPath) !== context.masterSha256) {
      throw new Error(`LibTV transport context checksum changed for ${core.id}`);
    }
    contexts.push(structuredClone(context));
  }
  return contexts.sort((left, right) => left.coreVideoId.localeCompare(right.coreVideoId));
}

export function assertWanFirstOnlyVoiceContract(model, contract, media) {
  const hash = /^[a-f0-9]{64}$/;
  if (model !== 'Wan 3.0' || contract?.version !== 1 || contract.mode !== 'first_only'
    || contract.voiceReferenceEffectVerified !== false || contract.lastFrameAssetId !== undefined
    || contract.lastFrameSha256 !== undefined || media.images.length !== 1 || media.audio.length !== 1 || media.videos.length
    || !hash.test(contract.firstFrameSha256 ?? '') || !hash.test(contract.voiceReferenceSha256 ?? '')
    || typeof contract.firstFrameAssetId !== 'string' || !contract.firstFrameAssetId.trim()
    || typeof contract.voiceReferenceAssetId !== 'string' || !contract.voiceReferenceAssetId.trim()
    || media.images[0].id !== contract.firstFrameAssetId || media.images[0].sha256 !== contract.firstFrameSha256
    || media.audio[0].id !== contract.voiceReferenceAssetId || media.audio[0].sha256 !== contract.voiceReferenceSha256) {
    throw new Error('Wan first_only requires exact one approved image and voice audio SHA bindings, no video, and unverified voice-effect declaration');
  }
  return contract;
}

function buildGenerationContract(value, media, {
  executor = 'runninghub', libtvProjectUuid, nodeName = `${value.segmentId}-seedance-video`, model = VIDEO_DEFAULT_MODEL
} = {}) {
  const executionRequirements = assertSharedExecutionSettings(value, { projectId: value.projectId, scopeId: value.segmentId, executionRequirementOverrides: value.executionRequirementOverrides });
  const generateAudio = executionRequirements.generatedAudio;
  if (value.inputMode === 'frames2video' && executor !== 'libtv') {
    throw new Error('frames2video requires the LibTV executor; unsupported executors must not downgrade the frame mode');
  }
  if (executor === 'runninghub') {
    return {
      provider: 'runninghub',
      ...(Object.keys(executionRequirements.executionRequirementOverrides).length ? { executionRequirements } : {}),
      endpoint: RUNNINGHUB_CONTRACT.endpoint,
      requiredApiType: RUNNINGHUB_CONTRACT.requiredApiType,
      request: {
        duration: value.duration,
        ratio: value.ratio,
        resolution: value.resolution,
        generateAudio,
        realPersonMode: RUNNINGHUB_DEFAULTS.realPersonMode
      }
    };
  }
  if (executor !== 'libtv') throw new Error('video executor must be runninghub or libtv');
  if (!LIBTV_MODELS.has(model)) throw new Error(`unsupported LibTV model: ${model}`);
  if (!LIBTV_PROJECT_UUID.test(libtvProjectUuid ?? '')) {
    throw new Error('LibTV project UUID must be 32 lowercase hexadecimal characters');
  }
  if (!SAFE_LIBTV_NODE_NAME.test(nodeName ?? '')) throw new Error('LibTV node name must use a safe identifier');
  const inputCount = media.images.length + media.videos.length + media.audio.length;
  const singleFirstFrame = value.inputMode === 'singleImage2video';
  const firstLastFrames = value.inputMode === 'frames2video';
  const wanFirstOnly = firstLastFrames && value.frameControlContract?.mode === 'first_only';
  if (wanFirstOnly) assertWanFirstOnlyVoiceContract(model, value.frameControlContract, media);
  if (firstLastFrames && !wanFirstOnly) {
    const contract = value.frameControlContract;
    if (executor !== 'libtv' || media.images.length !== 2 || media.videos.length || media.audio.length
      || !contract || contract.firstFrameAssetId === contract.lastFrameAssetId
      || media.images.some((item, index) => {
        const role = index === 0 ? 'first' : 'last';
        return item.id !== contract[`${role}FrameAssetId`] || item.sha256 !== contract[`${role}FrameSha256`];
      })) throw new Error('frames2video requires exactly two ordered, checksum-bound first/last images and no video or audio');
  }
  if (singleFirstFrame && (media.images.length !== 1 || media.videos.length !== 0 || media.audio.length !== 0)) {
    throw new Error('singleImage2video requires exactly one image and no video or audio references');
  }
  const multiShot = value.executionControlContract?.executionUnitStrategy === 'platform_multi_shot';
  if (isWanLibTvModel(model) && multiShot) throw new Error(`${model} does not expose the explicit multi_shots parameter; use prompt_multi_shot for prompt-directed cuts`);
  // Wan 3.0 and Wan 3.0 Prime: platform default is 720P and prompt expansion is on,
  // so both are always sent explicitly (uppercase resolution, extendPrompt=0).
  const request = isWanLibTvModel(model)
    ? { duration: value.duration, ratio: value.ratio, resolution: value.resolution.toUpperCase(), enableSound: generateAudio, count: 1, extendPrompt: 0 }
    : model === 'Kling O3'
    ? { duration: value.duration, ratio: value.ratio, quality: 'high', enableSound: generateAudio, count: 1 }
    : {
        duration: value.duration, ratio: value.ratio, resolution: value.resolution,
        enableSound: generateAudio, count: 1, searchEnabled: 0, autoCompliance: true,
        ...(multiShot ? { multi_shots: true } : {})
      };
  return {
    provider: 'libtv',
    ...(Object.keys(executionRequirements.executionRequirementOverrides).length ? { executionRequirements } : {}),
    transport: 'official_cli',
    projectUuid: libtvProjectUuid,
    nodeName,
    model,
    ...(wanFirstOnly ? { frameControlContract: structuredClone(value.frameControlContract) } : {}),
    modeType: firstLastFrames ? 'frames2video' : (singleFirstFrame ? 'singleImage2video' : (inputCount === 0 ? 'text2video' : 'mixed2video')),
    request
  };
}

export async function inspectVideoPackage(root, segmentId, options = {}) {
  const projectRoot = await realpath(resolve(root));
  const state = await readJson(join(projectRoot, 'project-state.json')).catch(error => {
    if (error.code === 'ENOENT') return {};
    throw error;
  });
  const pattern = new RegExp(`^prompts/${segmentId}/seedance-package(?:-v\\d+)?\\.json$`);
  const artifact = (state.artifacts ?? []).filter(a => a.type === 'execution_package' && a.status === 'locked' && pattern.test(a.path ?? '')).sort((a,b) => b.revision-a.revision || b.id.localeCompare(a.id))[0];
  if (artifact) await verifyLockedArtifact(projectRoot, artifact);
  const relativePackagePath = artifact?.path ?? `prompts/${segmentId}/seedance-package.json`;
  const packagePath = await verifiedFile(projectRoot, relativePackagePath, 'Seedance package');
  const value = await readJson(packagePath);
  const executionControlContract = value.executionControlContract === undefined
    ? null
    : structuredClone(assertExecutionControlContract(value.executionControlContract));
  if (state.videoGovernanceVersion === 2 && executionControlContract === null) {
    throw new Error('strict video governance requires a checksum-bound executionControlContract before preflight');
  }
  const boundProfile = value.videoModelProfileId ? videoModelProfileById(value.videoModelProfileId) : null;
  const executor = options.executor ?? boundProfile?.executor ?? 'runninghub';
  const requestedModel = options.model ?? boundProfile?.model ?? LEGACY_UNBOUND_PACKAGE_MODEL;
  const model = normalizeLibTvVideoModel(requestedModel);
  if (isWanLibTvModel(model) && boundProfile?.model !== model) throw new Error(`${model} requires its exact verified compiled profile`);
  if (boundProfile && (executor !== boundProfile.executor || model !== boundProfile.model)) {
    throw new Error(`video executor/model differs from compiled profile ${boundProfile.id}; recompile the exact package before preflight`);
  }
  const supportedResolutions = boundProfile?.supportedResolutions ?? ['480p', '720p'];
  if (value.ratio !== '9:16' || !supportedResolutions.includes(value.resolution)) {
    throw new Error(`Seedance package must use 9:16 and a resolution supported by ${boundProfile?.id ?? 'legacy package'}: ${supportedResolutions.join(', ')}`);
  }
  if (isWanLibTvModel(model)) {
    if (!Number.isInteger(value.duration) || value.duration < 2 || value.duration > 30) throw new Error(`${model} package duration must be an integer from 2 to 30 seconds`);
  } else if (!Number.isFinite(value.duration) || value.duration <= 0 || value.duration > 15) throw new Error('Seedance package duration must be at most 15 seconds');
  for (const list of ['imageInputs', 'videoInputs', 'audioInputs']) {
    if (!Array.isArray(value[list]) || value[list].some(item => item.status !== 'locked')) throw new Error(`${list} must contain only locked inputs`);
  }
  const limits = MEDIA_LIMITS_BY_PROFILE[boundProfile?.id ?? 'runninghub-seedance-v1'];
  if (value.imageInputs.length > limits.image || value.videoInputs.length > limits.video || value.audioInputs.length > limits.audio) {
    throw new Error(`Seedance package exceeds ${boundProfile?.id ?? 'RunningHub'} media slots`);
  }
  if (isWanLibTvModel(model) && value.imageInputs.length + value.videoInputs.length + value.audioInputs.length > WAN_LIBTV_REFERENCE_LIMITS[model].total) throw new Error(`${model} mixed references exceed ${WAN_LIBTV_REFERENCE_LIMITS[model].total} total slots`);
  const promptPath = await verifiedFile(projectRoot, value.promptPath, 'Seedance prompt');
  const promptText = await readFile(promptPath, 'utf8');
  if (boundProfile || value.mediaBindingContractVersion !== undefined || value.mediaBindings !== undefined) {
    const bindings = assertSeedanceMediaBindingContract(value);
    requireCleanSeedanceExecutionPrompt(promptText, { bindings });
  } else {
    // Legacy packages remain readable, but even they may not send unresolved
    // conversational shorthand or free-form media aliases to a fresh model.
    requireCleanSeedanceExecutionPrompt(promptText);
  }
  const promptSha256 = await sha256File(promptPath);
  const inspectInputs = async (items, kind) => Promise.all(items.map(async item => {
    if (!/^[a-f0-9]{64}$/.test(item.sha256 ?? '')) throw new Error(`${kind} input ${item.id ?? ''} requires a persisted sha256`);
    const path = await verifiedFile(projectRoot, item.path, `${kind} input ${item.id ?? ''}`);
    const digest = await sha256File(path);
    if (digest !== item.sha256) throw new Error(`${kind} input checksum changed for ${item.id}`);
    return { id: item.id, path, relativePath: relative(projectRoot, path).split(sep).join('/'), sha256: digest };
  }));
  const media = {
    images: await inspectInputs(value.imageInputs, 'image'),
    videos: await inspectInputs(value.videoInputs, 'video'),
    audio: await inspectInputs(value.audioInputs, 'audio')
  };
  const libtvTransportContexts = await inspectLibTvTransportContexts(projectRoot, value, media.videos);
  assertUniqueSelectedMediaSha({ image: media.images, video: media.videos, audio: media.audio });
  const generationContract = buildGenerationContract({ ...value, segmentId, projectId: state.projectId }, media, { ...options, executor, model });
  if (executionControlContract?.executionUnitStrategy === 'platform_multi_shot'
    && generationContract.provider !== 'libtv') {
    throw new Error('platform_multi_shot requires LibTV parameter verification; prompt-directed cuts use prompt_multi_shot');
  }
  const fingerprint = {
    segmentId,
    ...(value.videoModelProfileId ? { videoModelProfileId: value.videoModelProfileId } : {}),
    generationContract,
    ...(value.postprocessTimeMapping ? { postprocessTimeMapping: assertPostprocessTimeMapping(value.postprocessTimeMapping) } : {}),
    ...(executionControlContract ? { executionControlContract } : {}),
    packagePath: relativePackagePath,
    packageSha256: await sha256File(packagePath),
    promptPath: relative(projectRoot, promptPath).split(sep).join('/'),
    promptSha256,
    inputMedia: Object.fromEntries(Object.entries(media).map(([kind, items]) => [kind, items.map(({ id, relativePath: path, sha256 }) => ({ id, path, sha256 }))])),
    ...(libtvTransportContexts.length > 0 ? { libtvTransportContexts } : {})
  };
  if (value.postprocessTimeMapping && (value.postprocessTrim !== undefined
    || value.duration !== value.postprocessTimeMapping.durationSec
    || value.editorialDuration !== value.postprocessTimeMapping.finalDurationSec)) {
    throw new Error('full-window time mapping cannot coexist with trim or mismatched package durations');
  }
  if (options.allowMachineReviewedSimpleRemake === true) {
    const sourcePromptPath = typeof value.sourcePromptPath === 'string' ? value.sourcePromptPath : null;
    if (!sourcePromptPath) throw new Error('simple remake package requires a persisted source prompt path');
    fingerprint.systemReview = await requireSimpleRemakeSystemReview(root, segmentId, sourcePromptPath);
  } else {
    fingerprint.independentCreativeAudit = await requireIndependentCreativeAudit(root, segmentId, fingerprint);
  }
  fingerprint.thirdPartyPromptAudit = await requireThirdPartyPromptAudit(root, segmentId, fingerprint);
  fingerprint.sha256 = fingerprintHash(fingerprint);
  return {
    value,
    fingerprint,
    input: {
      prompt: promptText.trim(),
      duration: value.duration, ratio: value.ratio, resolution: value.resolution,
      generateAudio: generationContract.request.generateAudio ?? generationContract.request.enableSound,
      realPersonMode: generationContract.request.realPersonMode,
      imageInputs: media.images.map(({ path }) => path),
      videoInputs: media.videos.map(({ path }) => path),
      audioInputs: media.audio.map(({ path }) => path)
    },
    plan: {
      segmentId, executor: generationContract.provider,
      ...(generationContract.provider === 'libtv' ? { mutatesLibTv: false } : { mutatesRunningHub: false }),
      requiresPaidApproval: true,
      duration: value.duration, ratio: value.ratio, resolution: value.resolution,
      generationContract,
      ...(generationContract.provider === 'libtv' ? {
        sources: Object.fromEntries(Object.entries(media).map(([kind, items]) => [kind, items.map(({ relativePath: path }) => ({ path }))]))
      } : {
        slots: {
          images: media.images.map(({ relativePath: path }, index) => ({ nodeId: RUNNINGHUB_NODES.images[index], path })),
          videos: media.videos.map(({ relativePath: path }, index) => ({ nodeId: RUNNINGHUB_NODES.videos[index], path })),
          audio: media.audio.map(({ relativePath: path }, index) => ({ nodeId: RUNNINGHUB_NODES.audio[index], path }))
        }
      })
    }
  };
}

export async function createVideoPreflight(root, segmentId, {
  id = `preflight-${randomUUID()}`, executor = 'runninghub', libtvProjectUuid, nodeName, model,
  inspect = inspectVideoPackage
} = {}) {
  await assertNoStrictWorkflowDrift(root);
  const inspected = await inspect(root, segmentId, { executor, libtvProjectUuid, nodeName, ...(model ? { model } : {}) });
  await attachThirdPartyPromptAuditToFingerprint(root, segmentId, inspected.fingerprint);
  await assertGenerationFailureGate(root, inspected.fingerprint, { operation: 'preflight' });
  const record = {
    id, kind: 'video_preflight', status: 'READY', segmentId,
    fingerprint: inspected.fingerprint, plan: inspected.plan, createdAt: new Date().toISOString()
  };
  const persisted = await withProjectLock(root, async () => {
    await recoverJsonTransactions(root);
    await assertNoStrictWorkflowDrift(root);
    await assertGenerationFailureGate(root, inspected.fingerprint, { operation: 'preflight' });
    const entries = await readdir(join(root, 'runs'), { withFileTypes: true })
      .catch(error => error.code === 'ENOENT' ? [] : Promise.reject(error));
    const existing = (await Promise.all(entries
      .filter(entry => entry.isFile() && !entry.name.startsWith('._') && entry.name.endsWith('.json'))
      .map(entry => readJson(join(root, 'runs', entry.name)).catch(() => null))))
      .filter(candidate => candidate?.kind === 'video_preflight' && candidate.status === 'READY'
        && candidate.segmentId === segmentId && candidate.fingerprint?.sha256 === inspected.fingerprint.sha256)
      .sort((left, right) => String(right.createdAt ?? '').localeCompare(String(left.createdAt ?? '')))[0];
    if (existing) {
      const ledger = await prepareExecutionLedgerAppend(root, {
        type: 'preflight.ready', occurredAt: existing.createdAt,
        actor: { kind: 'system', id: null }, segmentId,
        correlationId: existing.id, causationId: null,
        idempotencyKey: `preflight.ready:${existing.id}`,
        references: [{ kind: 'video_preflight', id: existing.id, path: `runs/${encodeURIComponent(existing.id)}.json` }],
        facts: {
          preflightId: existing.id, fingerprintSha256: existing.fingerprint.sha256,
          executor: existing.fingerprint.generationContract?.provider ?? executor
        }
      });
      if (!ledger.reused) {
        await commitJsonTransaction(root, `video-preflight-ledger-${existing.id}`, ledger.writes);
      }
      return { record: existing, reused: true };
    }
    try {
      await readJson(join(root, 'runs', `${encodeURIComponent(id)}.json`));
      throw new Error(`video preflight already exists: ${id}`);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    const recordPath = join(root, 'runs', `${encodeURIComponent(id)}.json`);
    const ledger = await prepareExecutionLedgerAppend(root, {
      type: 'preflight.ready', occurredAt: record.createdAt,
      actor: { kind: 'system', id: null }, segmentId,
      correlationId: record.id, causationId: null,
      idempotencyKey: `preflight.ready:${record.id}`,
      references: [{ kind: 'video_preflight', id: record.id, path: `runs/${encodeURIComponent(record.id)}.json` }],
      facts: {
        preflightId: record.id, fingerprintSha256: record.fingerprint.sha256,
        executor: record.fingerprint.generationContract?.provider ?? executor
      }
    });
    await commitJsonTransaction(root, `video-preflight-${record.id}`, [
      { path: recordPath, value: record },
      ...ledger.writes
    ]);
    return { record, reused: false };
  });
  return {
    ...persisted.record.plan,
    preflightId: persisted.record.id,
    fingerprint: persisted.record.fingerprint,
    reused: persisted.reused
  };
}

export async function createPaidGenerationApproval(root, input, { id = `review-${randomUUID()}`, operatorId = null, inspect = inspectVideoPackage } = {}) {
  await assertNoStrictWorkflowDrift(root);
  return withProjectLock(root, async () => {
    await recoverJsonTransactions(root);
    await assertNoStrictWorkflowDrift(root);
    const preflight = await readJson(join(root, 'runs', `${encodeURIComponent(input.preflightId)}.json`));
    if (preflight.kind !== 'video_preflight' || preflight.status !== 'READY' || preflight.segmentId !== input.segmentId) {
      throw new Error('paid approval requires a matching ready video preflight');
    }
    const runDirectory = join(root, 'runs');
    const runFiles = await readdir(runDirectory, { withFileTypes: true }).catch(error => {
      if (error.code === 'ENOENT') return [];
      throw error;
    });
    for (const entry of runFiles) {
      if (!entry.isFile() || entry.name.startsWith('._') || !entry.name.endsWith('.json')) continue;
      const run = await readJson(join(runDirectory, entry.name));
      if (run?.kind === 'runninghub_video' && run.segmentId === input.segmentId
        && run.status === 'SUBMITTING' && run.taskId === null) {
        throw new Error(`segment has an uncertain SUBMITTING run (${run.id}); reconcile it before creating another paid approval`);
      }
    }
    const contract = preflight.fingerprint.generationContract;
    const current = await inspect(root, input.segmentId, {
      executor: contract.provider === 'libtv' ? 'libtv' : 'runninghub',
      ...(contract.provider === 'libtv' ? { libtvProjectUuid: contract.projectUuid, nodeName: contract.nodeName, model: contract.model } : {})
    });
    await attachThirdPartyPromptAuditToFingerprint(root, input.segmentId, current.fingerprint);
    if (current.fingerprint.sha256 !== preflight.fingerprint.sha256) throw new Error('video preflight fingerprint changed before approval');
    await assertGenerationFailureGate(root, current.fingerprint, { operation: 'approval' });
    const executionControlEvidence = await requireExecutionControlEvidence(root, current.fingerprint);
    const approval = {
      id, kind: 'paid_generation_approval', actor: 'human', operatorId, decision: 'approved',
      segmentId: input.segmentId, preflightId: preflight.id, fingerprint: current.fingerprint,
      note: input.note, executor: contract.provider,
      ...(contract.provider === 'libtv'
        ? { libtvProjectUuid: contract.projectUuid, nodeName: contract.nodeName }
        : {}),
      maxPaidAttempts: 1,
      executionControlEvidence,
      consumedByRunId: null, consumedAt: null, createdAt: new Date().toISOString()
    };
    try {
      await readJson(join(root, 'reviews', `${encodeURIComponent(id)}.json`));
      throw new Error(`paid approval already exists: ${id}`);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    const approvalPath = join(root, 'reviews', `${encodeURIComponent(id)}.json`);
    const ledger = await prepareExecutionLedgerAppend(root, {
      type: 'paid_approval.granted', occurredAt: approval.createdAt,
      actor: { kind: 'human', id: null }, segmentId: input.segmentId,
      correlationId: approval.id, causationId: preflight.id,
      idempotencyKey: `paid_approval.granted:${approval.id}`,
      references: [
        { kind: 'paid_generation_approval', id: approval.id, path: `reviews/${encodeURIComponent(approval.id)}.json` },
        { kind: 'video_preflight', id: preflight.id, path: `runs/${encodeURIComponent(preflight.id)}.json` }
      ],
      facts: {
        approvalId: approval.id, preflightId: preflight.id,
        fingerprintSha256: approval.fingerprint.sha256, executor: approval.executor,
        maxPaidAttempts: approval.maxPaidAttempts
      }
    });
    await commitJsonTransaction(root, `paid-approval-${approval.id}`, [
      { path: approvalPath, value: approval },
      ...ledger.writes
    ]);
    return approval;
  });
}

export async function claimPaidGeneration(root, {
  segmentId, approvalId, runId = `runninghub-${randomUUID()}`, transactionOptions
}) {
  await assertNoStrictWorkflowDrift(root);
  return withProjectLock(root, async () => {
    await assertNoStrictWorkflowDrift(root);
    await recoverJsonTransactions(root);
    const claimTransactionId = `paid-claim-${approvalId}`;
    const claimJournalPath = join(root, '.transactions', `${encodeURIComponent(claimTransactionId)}.json`);
    const existingClaim = await readJson(claimJournalPath).catch(error => error.code === 'ENOENT' ? null : Promise.reject(error));
    if (existingClaim) {
      throw new Error('paid approval already has a submit owner claim; reconcile the existing run instead of claiming again');
    }
    const approvalPath = join(root, 'reviews', `${encodeURIComponent(approvalId)}.json`);
    const approval = await readJson(approvalPath);
    const approvedActor = approval.actor === 'human' || approval.actor === 'delegated_batch_policy';
    if (approval.kind !== 'paid_generation_approval' || !approvedActor || approval.decision !== 'approved' || approval.segmentId !== segmentId) {
      throw new Error('live generation requires a matching persisted paid approval');
    }
    if (approval.actor === 'delegated_batch_policy') {
      if (approval.executor !== 'runninghub') throw new Error('this RunningHub command cannot consume a LibTV batch approval');
      const batch = await readJson(join(root, 'reviews', `${encodeURIComponent(approval.parentBatchApprovalId)}.json`));
      const audit = await readJson(join(root, 'reviews', `${encodeURIComponent(approval.externalAuditAttestationId)}.json`));
      if (batch.kind !== 'batch_generation_approval' || batch.actor !== 'human' || batch.decision !== 'approved') {
        throw new Error('delegated paid approval has no valid human batch parent');
      }
      if (audit.kind !== 'external_audit_attestation' || audit.decision !== 'PASS' || audit.fingerprintSha256 !== approval.fingerprint.sha256) {
        throw new Error('delegated paid approval has no matching external audit PASS');
      }
    }
    const current = await inspectVideoPackage(root, segmentId);
    await assertGenerationFailureGate(root, current.fingerprint, { operation: 'claim', paidApprovalId: approval.id });
    await requireExecutionControlEvidence(root, current.fingerprint, approval.executionControlEvidence);
    if (current.fingerprint.sha256 !== approval.fingerprint.sha256) throw new Error('approved generation fingerprint changed');
    if (approval.consumedByRunId) {
      const existing = await readJson(join(root, 'runs', `${encodeURIComponent(approval.consumedByRunId)}.json`)).catch(() => null);
      const status = existing?.status ?? 'missing';
      throw new Error(`paid approval already has a submit owner (${status}); reconcile the existing run instead of submitting again`);
    }
    try {
      await readJson(join(root, 'runs', `${encodeURIComponent(runId)}.json`));
      throw new Error(`generation run already exists: ${runId}`);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    const ownerToken = randomUUID();
    const now = new Date().toISOString();
    const claimed = { ...approval, consumedByRunId: runId, consumedAt: new Date().toISOString() };
    const run = {
      id: runId, kind: 'runninghub_video', status: 'SUBMITTING', segmentId,
      paidApprovalId: approval.id, fingerprint: current.fingerprint, taskId: null,
      submitOwnerToken: ownerToken, submitOwnerPid: process.pid, submissionUncertain: false,
      outputs: [], createdAt: now, updatedAt: now
    };
    const ledger = await prepareExecutionLedgerAppend(root, {
      type: 'generation.claimed', occurredAt: now,
      actor: { kind: 'system', id: null }, segmentId,
      correlationId: run.id, causationId: approval.id,
      idempotencyKey: `generation.claimed:${approval.id}`,
      references: [
        { kind: 'generation_run', id: run.id, path: `runs/${encodeURIComponent(run.id)}.json` },
        { kind: 'paid_generation_approval', id: approval.id, path: `reviews/${encodeURIComponent(approval.id)}.json` }
      ],
      facts: {
        runId: run.id, approvalId: approval.id,
        fingerprintSha256: current.fingerprint.sha256, executor: approval.executor
      }
    });
    await commitJsonTransaction(root, claimTransactionId, [
      { path: join(root, 'runs', `${encodeURIComponent(runId)}.json`), value: run },
      { path: approvalPath, value: claimed },
      ...ledger.writes
    ], transactionOptions);
    return { run, inspected: current };
  });
}

export function recordSubmittedTask(root, runId, ownerToken, taskId) {
  return withProjectLock(root, async () => {
    await recoverJsonTransactions(root);
    const path = join(root, 'runs', `${encodeURIComponent(runId)}.json`);
    const run = await readJson(path);
    if (run.status !== 'SUBMITTING' || run.taskId !== null || run.submitOwnerToken !== ownerToken) {
      throw new Error('only the active submit owner may attach the first taskId');
    }
    const updated = {
      ...run, status: 'SUBMITTED', taskId, submissionUncertain: false,
      submittedAt: new Date().toISOString(), updatedAt: new Date().toISOString()
    };
    const ledger = await prepareExecutionLedgerAppend(root, {
      type: 'generation.submitted', occurredAt: updated.submittedAt,
      actor: { kind: 'system', id: null }, segmentId: run.segmentId,
      correlationId: run.id, causationId: run.paidApprovalId,
      idempotencyKey: `generation.submitted:${run.id}:${taskId}`,
      references: [{ kind: 'generation_run', id: run.id, path: `runs/${encodeURIComponent(run.id)}.json` }],
      facts: {
        runId: run.id, taskId, approvalId: run.paidApprovalId,
        fingerprintSha256: run.fingerprint.sha256, status: updated.status
      }
    });
    await commitJsonTransaction(root, `generation-submitted-${run.id}`, [
      { path, value: updated },
      ...ledger.writes
    ]);
    return updated;
  });
}

export function markSubmissionUncertain(root, runId, ownerToken, error) {
  return withProjectLock(root, async () => {
    await recoverJsonTransactions(root);
    const path = join(root, 'runs', `${encodeURIComponent(runId)}.json`);
    const run = await readJson(path);
    if (run.status !== 'SUBMITTING' || run.taskId !== null || run.submitOwnerToken !== ownerToken) return run;
    if (run.submissionUncertain) return run;
    const updated = {
      ...run, submissionUncertain: true, errorKind: error.kind ?? 'unknown',
      errorMessage: error.message, updatedAt: new Date().toISOString()
    };
    const ledger = await prepareExecutionLedgerAppend(root, {
      type: 'generation.submission_uncertain', occurredAt: updated.updatedAt,
      actor: { kind: 'system', id: null }, segmentId: run.segmentId,
      correlationId: run.id, causationId: run.paidApprovalId,
      idempotencyKey: `generation.submission_uncertain:${run.id}`,
      references: [{ kind: 'generation_run', id: run.id, path: `runs/${encodeURIComponent(run.id)}.json` }],
      facts: { runId: run.id, approvalId: run.paidApprovalId, errorKind: updated.errorKind, status: updated.status }
    });
    await commitJsonTransaction(root, `generation-submission-uncertain-${run.id}`, [
      { path, value: updated },
      ...ledger.writes
    ]);
    return updated;
  });
}

export async function reconcileVideoSubmission(root, { runId, taskId, confirmedNotSubmitted, note }) {
  const normalizedTaskId = typeof taskId === 'string' ? taskId.trim() : taskId;
  if (taskId !== undefined && (typeof taskId !== 'string' || !SAFE_TASK_ID.test(normalizedTaskId))) {
    throw new Error('taskId must be a non-empty safe token');
  }
  return withProjectLock(root, async () => {
    await recoverJsonTransactions(root);
    if (Boolean(normalizedTaskId) === Boolean(confirmedNotSubmitted)) {
      throw new Error('reconcile requires exactly one of taskId or confirmed_not_submitted');
    }
    if (typeof note !== 'string' || note.trim() === '') throw new Error('human reconcile note is required');
    const path = join(root, 'runs', `${encodeURIComponent(runId)}.json`);
    const run = await readJson(path);
    if (run.kind !== 'runninghub_video' || run.status !== 'SUBMITTING' || run.taskId !== null) {
      throw new Error('only an uncertain SUBMITTING run without taskId can be reconciled');
    }
    if (!run.submissionUncertain && processIsAlive(run.submitOwnerPid)) {
      throw new Error('submit owner is still active; stop it before human reconciliation');
    }
    const now = new Date().toISOString();
    const reconciliation = { actor: 'human', note, reconciledAt: now };
    const updated = normalizedTaskId
      ? { ...run, status: 'SUBMITTED', taskId: normalizedTaskId, submissionUncertain: false, reconciliation, submittedAt: now, updatedAt: now }
      : { ...run, status: 'CONFIRMED_NOT_SUBMITTED', submissionUncertain: false, reconciliation, updatedAt: now };
    const eventType = normalizedTaskId ? 'generation.reconciled' : 'generation.confirmed_not_submitted';
    const ledger = await prepareExecutionLedgerAppend(root, {
      type: eventType, occurredAt: now,
      actor: { kind: 'human', id: null }, segmentId: run.segmentId,
      correlationId: run.id, causationId: run.paidApprovalId,
      idempotencyKey: `${eventType}:${run.id}`,
      references: [{ kind: 'generation_run', id: run.id, path: `runs/${encodeURIComponent(run.id)}.json` }],
      facts: {
        runId: run.id, approvalId: run.paidApprovalId, status: updated.status,
        reconciliationOutcome: normalizedTaskId ? 'task_adopted' : 'confirmed_not_submitted',
        ...(normalizedTaskId ? { taskId: normalizedTaskId } : {})
      }
    });
    await commitJsonTransaction(root, `generation-reconcile-${run.id}`, [
      { path, value: updated },
      ...ledger.writes
    ]);
    return updated;
  });
}

export async function loadResumableGeneration(root, runId, segmentId) {
  const run = await readJson(join(root, 'runs', `${encodeURIComponent(runId)}.json`));
  if (run.kind !== 'runninghub_video' || run.segmentId !== segmentId
    || !['SUBMITTED', 'INTERRUPTED'].includes(run.status)
    || typeof run.taskId !== 'string' || run.taskId.trim() === '') {
    throw new Error('resume requires a non-terminal SUBMITTED or INTERRUPTED run with a persisted taskId; reconcile uncertain submissions first');
  }
  const inspected = await inspectVideoPackage(root, segmentId);
  if (run.fingerprint.sha256 !== inspected.fingerprint.sha256) throw new Error('resumable generation fingerprint changed');
  return { run, inspected };
}

export function updateGenerationRun(root, runId, patch) {
  return withProjectLock(root, async () => {
    await recoverJsonTransactions(root);
    const path = join(root, 'runs', `${encodeURIComponent(runId)}.json`);
    const run = await readJson(path);
    const updated = { ...run, ...patch, updatedAt: new Date().toISOString() };
    const eventType = {
      SUCCESS: 'generation.succeeded', FAILED: 'generation.failed', FAILED_TECHNICAL: 'generation.failed',
      INTERRUPTED: 'generation.interrupted'
    }[updated.status];
    if (!eventType) {
      await writeJsonAtomic(path, updated);
      return updated;
    }
    const references = [{ kind: 'generation_run', id: run.id, path: `runs/${encodeURIComponent(run.id)}.json` }];
    for (const [index, output] of (updated.outputs ?? []).entries()) {
      references.push({ kind: 'generated_output', id: `output-${index + 1}`, path: output.path, sha256: output.sha256 });
    }
    const ledger = await prepareExecutionLedgerAppend(root, {
      type: eventType, occurredAt: updated.updatedAt,
      actor: { kind: 'system', id: null }, segmentId: run.segmentId,
      correlationId: run.id, causationId: run.paidApprovalId,
      idempotencyKey: `${eventType}:${run.id}`,
      references,
      facts: {
        runId: run.id, approvalId: run.paidApprovalId, taskId: run.taskId,
        fingerprintSha256: run.fingerprint.sha256, status: updated.status,
        outputCount: (updated.outputs ?? []).length,
        ...(updated.errorKind ? { errorKind: updated.errorKind } : {})
      }
    });
    await commitJsonTransaction(root, `${eventType}-${run.id}`, [
      { path, value: updated },
      ...ledger.writes
    ]);
    return updated;
  });
}
