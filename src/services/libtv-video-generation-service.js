import { assertSharedExecutionSettings } from './shared-execution-requirements-service.js';
import { assertLibTvOperationSpec } from './operation-spec-service.js';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, stat } from 'node:fs/promises';
import { isDeepStrictEqual } from 'node:util';
import { redact } from '../config/env.js';
import { VIDEO_DEFAULT_MODEL } from '../config/defaults.js';
import { isWanLibTvModel, normalizeLibTvVideoModel, WAN_LIBTV_REFERENCE_LIMITS } from '../domain/video-model-profile.js';
import { extname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { runProcess } from '../adapters/process-runner.js';
import { assertBatchGenerationApproval } from '../domain/batch-generation.js';
import { assertExternalAuditAttestation } from '../domain/external-audit-attestation.js';
import { checkSceneAuthority } from './scene-authority-check.js';
import { sha256File } from '../storage/checksum.js';
import { readJson, writeJsonAtomic } from '../storage/json-store.js';
import { withProjectLock } from '../storage/project-lock.js';
import { commitJsonTransaction, recoverJsonTransactions } from '../storage/transaction-journal.js';
import { inspectVideoPackage, assertWanFirstOnlyVoiceContract } from './video-generation-service.js';
import { verifyGptFallbackApprovalBindings } from './gpt-fallback-generation-service.js';
import { assertGenerationFailureGate } from './generation-failure-service.js';
import { auditProjectReadiness } from './project-readiness-audit-service.js';
import { requireExecutionControlEvidence } from './execution-control-evidence-service.js';
import { prepareExecutionLedgerAppend } from './execution-ledger-service.js';
import { attachThirdPartyPromptAuditToFingerprint } from './third-party-prompt-audit-service.js';
import { createExecutionTrace, appendExecutionSpan, completeExecutionTrace } from '../domain/execution-trace.js';
import { recordAuthoritativeExecutionObservation } from './authoritative-trace-observation-service.js';
import { isExactTerminalComplianceTask, verifyLibTvTerminalRetryGrant, terminalRetryClaimWrites } from './libtv-terminal-retry-service.js';
import { additionalAttemptClaimWrites } from './libtv-additional-attempt-service.js';
import { assertExecutionControlContract } from '../domain/execution-control-contract.js';
import { inspectLibTvReferenceRegistration, classifyLibTvSubmissionFailure } from '../domain/libtv-reference-registration.js';

const PROJECT_UUID = /^[a-f0-9]{32}$/;
const SAFE_NAME = /^[A-Za-z0-9._-]+$/;
// Official CLI 1.2.0 returns typed, ten-character node keys as well as legacy UUIDs.
const VIDEO_NODE_KEY = /^(?:[a-f0-9-]{36}|v-[A-Za-z0-9]{10})$/i;

function projectArgs(projectUuid) {
  if (!PROJECT_UUID.test(projectUuid ?? '')) throw new Error('LibTV project UUID must be 32 lowercase hexadecimal characters');
  return ['-p', projectUuid];
}

function sourceName(segmentId, kind, index, namespace) {
  if (namespace?.startsWith('canvas-')) {
    const code = { image: 'i', video: 'v', audio: 'a' }[kind] ?? kind.slice(0, 1);
    return `${code}${index + 1}-${namespace.slice('canvas-'.length, 'canvas-'.length + 10)}`;
  }
  const base = `${segmentId}-${kind}-${String(index + 1).padStart(2, '0')}`;
  return namespace ? `${base}-${namespace}` : base;
}

const MEDIA_TAG = Object.freeze({ image: '图', video: '视频', audio: '音频' });

// LibTV 音频素材合规合同。证据来源：2026-08-24 OEING 前 12 秒复刻实测——m4a
// 音频上传后被画布合规审核拒绝（审核不通过），重导出为 mp3 后通过；Seedance 2.0
// 全能参考官方合同要求音频仅 mp3/wav、参考视频与音频合计 ≤15 秒、每个视频/音频
// 单段必须严格大于 1.8 秒，音频体积 ≤15MB。上传前在本机预检，
// 把"画布审核不通过"前移成准备阶段的明确失败，避免用户到画布才发现。
const LIBTV_AUDIO_CONTRACT = Object.freeze({
  extensions: Object.freeze(['.mp3', '.wav']),
  maxBytes: 15 * 1024 * 1024
});
const SEEDANCE20_REFERENCE_DURATION_CONTRACT = Object.freeze({
  minItemDurationExclusiveSec: 1.8,
  maxCombinedDurationSec: 15
});

// Seedance 2.5 官方手册（双源核验基线）：多模态参考视频/音频单段约 2–30 秒、
// 每类最多 10 段、每类合计约 30 秒；live schema mixed2videoConfig 读回
// videoMax=10 / imageMax=30 / audioMax=10（2026-09-02 star-video2.5）。
// 2.0 的"视频+音频合计 ≤15s"硬合同不适用于 2.5，否则 15s 以内的口播包
// 会因 视频+音频 双份计时被误拦。
const SEEDANCE25_REFERENCE_DURATION_CONTRACT = Object.freeze({
  minItemDurationExclusiveSec: 1.8,
  maxItemDurationSec: 30,
  maxPerTypeCombinedDurationSec: 30
});

async function probeMediaDurationSec(probeRunner, path, root) {
  const result = await probeRunner('ffprobe', [
    '-v', 'error', '-show_entries', 'format=duration', '-of', 'json', path
  ], { cwd: root, shell: false });
  if (result.code !== 0) throw new Error(`ffprobe could not inspect upload media duration: ${path}`);
  let parsed;
  try { parsed = JSON.parse(result.stdout); } catch { throw new Error(`ffprobe returned invalid JSON for upload media: ${path}`); }
  const duration = Number(parsed?.format?.duration);
  if (!Number.isFinite(duration) || duration <= 0) throw new Error(`ffprobe must return a finite positive duration for ${path}`);
  return duration;
}

async function stageLibTvCompatibleAudio(plan, { runner = runProcess, root }) {
  const derivations = [...(plan.transportDerivations ?? [])];
  for (const upload of plan.mediaUploads ?? []) {
    if (upload.type !== 'audio') continue;
    if (extname(upload.path ?? '').toLowerCase() !== '.wav') continue;
    const probe = await runner('ffprobe', [
      '-v', 'error', '-select_streams', 'a:0',
      '-show_entries', 'stream=codec_name,sample_rate,channels', '-of', 'json', upload.path
    ], { cwd: root, shell: false });
    if (probe.code !== 0) throw new Error(`ffprobe could not inspect LibTV audio compatibility: ${upload.path}`);
    let stream;
    try { stream = JSON.parse(probe.stdout)?.streams?.[0]; } catch { throw new Error(`ffprobe returned invalid audio stream JSON: ${upload.path}`); }
    // Test doubles and older ffprobe wrappers may only return format duration.
    // Keep their established path unchanged; the live runner returns a stream.
    if (!stream?.codec_name || !Number.isFinite(Number(stream.sample_rate)) || !Number.isFinite(Number(stream.channels))) continue;
    if (stream.codec_name === 'pcm_s16le' && Number(stream.sample_rate) === 48000 && Number(stream.channels) === 1) continue;
    const sourceSha256 = await sha256File(upload.path);
    const stagingDir = join(root, 'outputs', 'libtv-staging', sourceSha256.slice(0, 16));
    await mkdir(stagingDir, { recursive: true });
    const stagedPath = join(stagingDir, `${upload.name}.48k-mono.wav`);
    const converted = await runner('ffmpeg', [
      '-y', '-i', upload.path, '-map_metadata', '-1', '-ac', '1', '-ar', '48000', '-c:a', 'pcm_s16le', stagedPath
    ], { cwd: root, shell: false });
    if (converted.code !== 0) throw new Error(`ffmpeg could not create LibTV-compatible audio: ${converted.stderr ?? upload.path}`);
    const stagedSha256 = await sha256File(stagedPath);
    const command = plan.uploadCommands.find(args => args[1] === upload.name);
    const resourceIndex = command?.indexOf('--resource') ?? -1;
    if (resourceIndex < 0) throw new Error(`LibTV upload command is missing --resource for ${upload.name}`);
    command[resourceIndex + 1] = stagedPath;
    derivations.push({
      name: upload.name,
      sourcePath: upload.path,
      sourceSha256,
      stagedPath,
      stagedSha256,
      transform: 'ffmpeg -map_metadata -1 -ac 1 -ar 48000 -c:a pcm_s16le',
      preserves: ['dialogue words', 'speaker timbre', 'speed', 'pitch', 'pauses', 'relative timing'],
      transportOnly: true
    });
    upload.path = stagedPath;
  }
  plan.transportDerivations = derivations;
  return plan;
}

export async function restorePreparedLibTvAudio(plan, preparation, root) {
  const derivations = preparation.transportDerivations ?? [];
  if (preparation.reusedMediaBindings) {
    if (!isDeepStrictEqual(preparation.fingerprint?.inputMedia, plan.fingerprint?.inputMedia)
      || preparation.reusedMediaBindings.length !== plan.mediaUploads.length) throw new Error('prepared reused media authority mismatch');
    const names = new Set();
    for (const upload of plan.mediaUploads) {
      const key = upload.type === 'audio' ? 'audio' : `${upload.type}s`;
      const source = plan.fingerprint.inputMedia[key]?.[upload.index];
      const matches = preparation.reusedMediaBindings.filter(x => x.type === upload.type && x.index === upload.index);
      if (matches.length !== 1 || !source || matches[0].sourceId !== source.id || matches[0].sourceSha256 !== source.sha256
        || resolve(root,source.path) !== resolve(upload.path) || await sha256File(upload.path) !== source.sha256
        || !SAFE_NAME.test(matches[0].name) || names.has(matches[0].name)) throw new Error('prepared reused media SHA/name mismatch');
      names.add(matches[0].name);
      plan.canvasPrompt = plan.canvasPrompt.split(`{{Node "${upload.name}"}}`).join(`{{Node "${matches[0].name}"}}`);
      upload.name = matches[0].name;
    }
    plan.reusedMediaBindings = structuredClone(preparation.reusedMediaBindings);
  }
  for (const upload of plan.mediaUploads ?? []) {
    if (upload.type !== 'audio') continue;
    const source = (plan.fingerprint?.inputMedia?.audio ?? []).filter(item => resolve(root, item.path) === resolve(upload.path));
    if (source.length !== 1 || await sha256File(upload.path) !== source[0].sha256) {
      throw new Error(`prepared audio approved source SHA mismatch: ${upload.name}`);
    }
    const matches = derivations.filter(item => item.name === upload.name);
    if (matches.length > 1) throw new Error(`ambiguous prepared audio derivation: ${upload.name}`);
    if (!matches.length) continue;
    const derivation = matches[0];
    const inside = path => { const rel = relative(resolve(root), resolve(path)); return rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel); };
    if (!inside(derivation.sourcePath) || !inside(derivation.stagedPath)
      || resolve(derivation.sourcePath) !== resolve(upload.path)
      || derivation.sourceSha256 !== source[0].sha256 || derivation.transportOnly !== true
      || derivation.transform !== 'ffmpeg -map_metadata -1 -ac 1 -ar 48000 -c:a pcm_s16le'
      || await sha256File(derivation.stagedPath) !== derivation.stagedSha256) {
      throw new Error(`prepared audio transport derivation mismatch: ${upload.name}`);
    }
    upload.path = derivation.stagedPath;
    // The source remains checked above; the downstream byte check uses the
    // exact previously uploaded transport bytes, never the unconverted input.
    upload.sourceMediaSha256 = derivation.stagedSha256;
  }
  plan.transportDerivations = derivations;
}

export function canonicalLibTvPromptTransport(text) {
  // Rich-text serialization inserts one ASCII space beside UUID mentions.
  // Do not normalize newlines, repeated spaces, aliases, or ordinary prose.
  return text.trimEnd().replace(/ ?(\{\{Node [a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\}\}) ?/gi, '$1');
}

function projectRelativePath(root, recordedPath, label) {
  if (typeof recordedPath !== 'string' || recordedPath.trim() === '') throw new Error(`${label} path is required`);
  if (isAbsolute(recordedPath)) throw new Error(`${label} path must stay inside the project root`);
  const path = resolve(root, recordedPath);
  const relativePath = relative(root, path);
  if (relativePath === '..' || relativePath.startsWith(`..${sep}`) || isAbsolute(relativePath)) {
    throw new Error(`${label} path must stay inside the project root`);
  }
  return path;
}

function assertTransportContext(value, upload, root) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`LibTV transport context for ${upload.name} must be an object`);
  if (value.kind !== 'anonymous_broll_transport_context_v1') throw new Error(`LibTV transport context for ${upload.name} has an unsupported kind`);
  if (value.coreVideoId !== upload.sourceMediaId || value.coreVideoSha256 !== upload.sourceMediaSha256) {
    throw new Error(`LibTV transport context for ${upload.name} no longer binds the reviewed core controller`);
  }
  for (const field of ['corePath', 'expandedPath', 'masterPath']) projectRelativePath(root, value[field], `LibTV transport context ${field}`);
  for (const field of ['coreVideoSha256', 'expandedSha256', 'masterSha256']) {
    if (!/^[a-f0-9]{64}$/.test(value[field] ?? '')) throw new Error(`LibTV transport context ${field} must be a SHA-256`);
  }
  for (const field of ['expandedWindowSec', 'coreSourceWindowSec', 'coreRelativeWindowSec']) {
    if (!Array.isArray(value[field]) || value[field].length !== 2 || !value[field].every(Number.isFinite) || value[field][0] < 0 || value[field][1] <= value[field][0]) {
      throw new Error(`LibTV transport context ${field} must be an ascending numeric range`);
    }
  }
  if (value.expandedWindowSec[1] - value.expandedWindowSec[0] <= SEEDANCE20_REFERENCE_DURATION_CONTRACT.minItemDurationExclusiveSec) {
    throw new Error(`LibTV transport context for ${upload.name} must exceed the 1.8s reference minimum`);
  }
  if (value.coreRelativeWindowSec[1] > value.expandedWindowSec[1] - value.expandedWindowSec[0]) {
    throw new Error(`LibTV transport context for ${upload.name} core window exceeds its expanded media`);
  }
  return value;
}

// Short B-roll replacement windows are editorial trims, not valid Seedance 2.0
// upload lengths.  The only compliant bridge is a real, anonymized source
// context containing the exact locked core frames.  This function never pads,
// freezes, slows, or alters the reviewed controller; it substitutes the
// checksum-bound context file only at LibTV upload time and leaves a complete
// transport derivation in the preparation record.
export async function stageLibTvTransportControlContexts(plan, { root }) {
  const derivations = [...(plan.transportDerivations ?? [])];
  for (const upload of plan.mediaUploads ?? []) {
    if (upload.type !== 'video' || !upload.transportContext) continue;
    const context = assertTransportContext(upload.transportContext, upload, root);
    const corePath = projectRelativePath(root, context.corePath, 'LibTV transport core');
    const expandedPath = projectRelativePath(root, context.expandedPath, 'LibTV transport expanded media');
    const masterPath = projectRelativePath(root, context.masterPath, 'LibTV transport master');
    if (resolve(upload.path) !== corePath) throw new Error(`LibTV transport context for ${upload.name} does not match the planned core path`);
    if (await sha256File(corePath) !== context.coreVideoSha256 || await sha256File(masterPath) !== context.masterSha256) {
      throw new Error(`LibTV transport context source checksum changed for ${upload.name}`);
    }
    if (await sha256File(expandedPath) !== context.expandedSha256) throw new Error(`LibTV transport context expanded checksum changed for ${upload.name}`);
    const command = plan.uploadCommands.find(args => args[0] === 'upload' && args[1] === upload.name);
    const resourceIndex = command?.indexOf('--resource') ?? -1;
    if (resourceIndex < 0) throw new Error(`LibTV transport context upload command is missing --resource for ${upload.name}`);
    command[resourceIndex + 1] = expandedPath;
    upload.path = expandedPath;
    derivations.push({
      kind: context.kind,
      name: upload.name,
      coreVideoId: context.coreVideoId,
      corePath: context.corePath,
      coreVideoSha256: context.coreVideoSha256,
      expandedPath: context.expandedPath,
      expandedSha256: context.expandedSha256,
      masterPath: context.masterPath,
      masterSha256: context.masterSha256,
      expandedWindowSec: [...context.expandedWindowSec],
      coreSourceWindowSec: [...context.coreSourceWindowSec],
      coreRelativeWindowSec: [...context.coreRelativeWindowSec],
      preserves: ['locked core decoded pixels', 'core frame order', 'source-relative core timing', 'anonymized-only input'],
      excludes: ['surrounding context semantics', 'surrounding context pixels', 'surrounding context identity', 'final visual output', 'final audio'],
      transportOnly: true
    });
  }
  plan.transportDerivations = derivations;
  return plan;
}

// A 项：上传素材预检。Seedance 2.0 对所有参考视频/音频执行时长硬合同：
// 每段 >1.8s 且两类素材总时长 ≤15s；音频另验 mp3/wav 与 ≤15MB。图片无时长合同。
// 上传素材列表来自编译包的锁定输入，
// SHA 已在 inspectVideoPackage 阶段核验，这里只补 LibTV 平台的受理合同。
// Every caller passes the plan's model; the unnamed fallback keeps the strictest
// (Seedance 2.0) duration contract rather than loosening checks.
export async function assertLibTvUploadMediaContract(mediaUploads, { probeRunner = runProcess, root = process.cwd(), model = 'Seedance 2.0 VIP' } = {}) {
  const violations = [];
  let combinedReferenceDurationSec = 0;
  const seedance25 = ['Seedance 2.5', 'star-video2.5-draft'].includes(model);
  const wanModel = isWanLibTvModel(model) ? normalizeLibTvVideoModel(model) : null;
  const wan3 = wanModel !== null;
  if (wan3) {
    const limits = WAN_LIBTV_REFERENCE_LIMITS[wanModel];
    const counts = { image: 0, video: 0, audio: 0 };
    for (const upload of mediaUploads ?? []) {
      if (!Object.hasOwn(counts, upload.type)) throw new Error(`${wanModel} upload media type is unsupported`);
      counts[upload.type]++;
    }
    if (counts.image > limits.image || counts.video > limits.video || counts.audio > limits.audio || Object.values(counts).reduce((a, b) => a + b, 0) > limits.total) throw new Error(`${wanModel} upload references exceed verified slots`);
  }
  let combinedVideoSec = 0;
  let combinedAudioSec = 0;
  for (const upload of mediaUploads ?? []) {
    if (!['video', 'audio'].includes(upload.type)) continue;
    if (upload.type === 'audio') {
      const extension = extname(upload.path ?? '').toLowerCase();
      if (!LIBTV_AUDIO_CONTRACT.extensions.includes(extension)) {
        violations.push(`音频「${upload.name}」格式 ${extension || '(无扩展名)'} 不在 LibTV 受理范围（仅 ${LIBTV_AUDIO_CONTRACT.extensions.join('/')}）；m4a 会被画布合规审核拒绝，请先转码为 mp3 或 wav`);
        continue;
      }
      const info = await stat(upload.path);
      if (info.size > LIBTV_AUDIO_CONTRACT.maxBytes) {
        violations.push(`音频「${upload.name}」体积 ${(info.size / 1024 / 1024).toFixed(1)}MB 超过 LibTV 上限 15MB`);
      }
    }
    const duration = await probeMediaDurationSec(probeRunner, upload.path, root);
    combinedReferenceDurationSec += duration;
    if (upload.type === 'video') combinedVideoSec += duration;
    if (upload.type === 'audio') combinedAudioSec += duration;
    if (!wan3 && duration <= SEEDANCE20_REFERENCE_DURATION_CONTRACT.minItemDurationExclusiveSec) {
      violations.push(`${upload.type === 'audio' ? '音频' : '视频'}「${upload.name}」时长 ${duration.toFixed(3)}s；Seedance 2.0 要求每段严格大于 1.8s，最小替换窗口不得直接当作上传参考素材`);
    }
    if (seedance25 && duration > SEEDANCE25_REFERENCE_DURATION_CONTRACT.maxItemDurationSec) {
      violations.push(`${upload.type === 'audio' ? '音频' : '视频'}「${upload.name}」时长 ${duration.toFixed(3)}s 超过 Seedance 2.5 单段约 30s 上限`);
    }
  }
  if (seedance25) {
    if (combinedVideoSec > SEEDANCE25_REFERENCE_DURATION_CONTRACT.maxPerTypeCombinedDurationSec) {
      violations.push(`参考视频合计 ${combinedVideoSec.toFixed(3)}s 超过 Seedance 2.5 每类约 30s 上限`);
    }
    if (combinedAudioSec > SEEDANCE25_REFERENCE_DURATION_CONTRACT.maxPerTypeCombinedDurationSec) {
      violations.push(`参考音频合计 ${combinedAudioSec.toFixed(3)}s 超过 Seedance 2.5 每类约 30s 上限`);
    }
  } else if (!wan3 && combinedReferenceDurationSec > SEEDANCE20_REFERENCE_DURATION_CONTRACT.maxCombinedDurationSec) {
    violations.push(`参考视频与音频总时长 ${combinedReferenceDurationSec.toFixed(3)}s 超过 Seedance 2.0 上限 15s`);
  }
  if (violations.length > 0) {
    throw Object.assign(new Error(`LibTV 上传素材预检未通过：${violations.join('；')}`), { uploadContractViolations: violations });
  }
  return true;
}

function bindPromptToLibTvNodes(prompt, sources) {
  let bound = prompt;
  for (const source of sources) {
    const tag = `@${MEDIA_TAG[source.type]}${source.index + 1}`;
    const pattern = new RegExp(`${tag.replace('@', '@\\s*')}(?![0-9])`, 'gu');
    if (!pattern.test(bound)) {
      throw new Error(`LibTV prompt does not reference connected media ${tag}; refuse a plain-text-only media connection`);
    }
    pattern.lastIndex = 0;
    bound = bound.replace(pattern, `{{Node "${source.name}"}}`);
  }
  if (/@(?:图|视频|音频)\s*[1-9][0-9]*/u.test(bound)) {
    throw new Error('LibTV prompt still contains unresolved positional media text after node binding');
  }
  return bound;
}

function assertLibTvFingerprint(fingerprint, { projectUuid, nodeName, model }) {
  const contract = fingerprint?.generationContract;
  if (contract?.provider !== 'libtv' || contract.transport !== 'official_cli' || !['Seedance 2.0', 'Seedance 2.0 Fast VIP', 'Seedance 2.0 VIP', 'Seedance 2.0 Mini', 'Seedance 2.5', 'star-video2.5-draft', 'Kling O3', 'Wan 3.0', 'Wan 3.0 Prime'].includes(contract.model)) {
    throw new Error('LibTV operation requires a LibTV official-CLI fingerprint with a supported model');
  }
  if (model !== undefined && contract.model !== model) throw new Error('LibTV fingerprint model does not match the requested exact model');
  if (contract.model === 'star-video2.5-draft' && contract.request?.resolution !== '480p') throw new Error('star-video2.5-draft requires the verified 480p resolution');
  if (contract.projectUuid !== projectUuid || contract.nodeName !== nodeName) {
    throw new Error('LibTV fingerprint canvas or node name does not match the requested operation');
  }
}

// Read project identity independently of the supplied plan/fingerprint so an
// exception for another project's identically named segment cannot transfer.
async function sharedContextForProject(root, scopeId, executionRequirementOverrides) {
  if (!executionRequirementOverrides || Object.keys(executionRequirementOverrides).length === 0) return { scopeId };
  const state = await readJson(join(root, 'project-state.json'));
  return { projectId: state.projectId, scopeId, executionRequirementOverrides };
}

export async function buildLibTvVideoPlan(root, segmentId, { projectUuid, nodeName = `${segmentId}-seedance-video`, outputRoot, model = VIDEO_DEFAULT_MODEL, sourceNamespace, inspect = inspectVideoPackage } = {}) {
  if (!SAFE_NAME.test(segmentId) || !SAFE_NAME.test(nodeName) || (sourceNamespace && !SAFE_NAME.test(sourceNamespace))) throw new Error('segment and LibTV node names must use safe identifiers');
  model = normalizeLibTvVideoModel(model);
  const project = projectArgs(projectUuid);
  const inspected = await inspect(root, segmentId, {
    executor: 'libtv', libtvProjectUuid: projectUuid, nodeName, model
  });
  assertLibTvFingerprint(inspected.fingerprint, { projectUuid, nodeName, model });
  if (model === 'star-video2.5-draft' && inspected.input.resolution !== '480p') throw new Error('star-video2.5-draft requires 480p execution');
  const sharedContext = await sharedContextForProject(root, segmentId, inspected.fingerprint?.generationContract?.executionRequirements?.executionRequirementOverrides);
  const sharedExecutionRequirements = assertSharedExecutionSettings(inspected.input, sharedContext);
  assertSharedExecutionSettings(inspected.fingerprint.generationContract.request, sharedContext);
  const uploads = [];
  const transportContexts = new Map((inspected.value?.libtvTransportContexts ?? []).map(context => [context.coreVideoId, context]));
  const add = (paths, type) => paths.map((path, index) => {
    const name = sourceName(segmentId, type, index, sourceNamespace);
    const sourceMedia = inspected.fingerprint?.inputMedia?.[`${type}s`]?.[index] ?? null;
    const transportContext = type === 'video' && sourceMedia ? transportContexts.get(sourceMedia.id) ?? null : null;
    uploads.push({
      name, type, index, path,
      ...(sourceMedia ? { sourceMediaId: sourceMedia.id, sourceMediaSha256: sourceMedia.sha256 } : {}),
      ...(transportContext ? { transportContext: structuredClone(transportContext) } : {}),
      args: ['upload', name, ...project, '-t', type, '--resource', path]
    });
    return name;
  });
  const requestedModeType = inspected.fingerprint?.generationContract?.modeType;
  if (requestedModeType !== undefined && !['text2video', 'mixed2video', 'videoEdit2video', 'singleImage2video', 'frames2video'].includes(requestedModeType)) throw new Error('unsupported LibTV generation modeType; refusing silent mixed-reference fallback');
  // A static first frame has different control semantics from a mixed reference.
  const modeType = ['videoEdit2video', 'singleImage2video', 'frames2video'].includes(requestedModeType) ? requestedModeType : ((inspected.input.imageInputs.length + inspected.input.videoInputs.length + inspected.input.audioInputs.length) === 0
    ? 'text2video'
    : 'mixed2video');
  if (modeType === 'singleImage2video' && (inspected.input.imageInputs.length !== 1 || inspected.input.videoInputs.length !== 0 || inspected.input.audioInputs.length !== 0)) {
    throw new Error('singleImage2video canvas plans require exactly one image and no video or audio references');
  }
  const wanFirstOnly = modeType === 'frames2video' && inspected.fingerprint?.generationContract?.frameControlContract?.mode === 'first_only';
  if (wanFirstOnly) {
    assertWanFirstOnlyVoiceContract(model, inspected.fingerprint.generationContract.frameControlContract, inspected.fingerprint.inputMedia);
    if (inspected.input.imageInputs.length !== 1 || inspected.input.audioInputs.length !== 1 || inspected.input.videoInputs.length) throw new Error('Wan first_only runtime media count differs');
  }
  if (modeType === 'frames2video' && !wanFirstOnly && (inspected.input.imageInputs.length !== 2 || inspected.input.videoInputs.length || inspected.input.audioInputs.length)) {
    throw new Error('frames2video canvas plans require exactly two ordered images and no video or audio references');
  }
  const isVideoEdit = modeType === 'videoEdit2video';
  if (isVideoEdit) {
    // Live schema 2026-10-26: only 2.5 exposes videoEdit2video. A 2.0 source
    // edit is a mixed2video plan with the source clip as a reference video.
    if (model !== 'Seedance 2.5') throw new Error('videoEdit2video canvas plans require Seedance 2.5; Seedance 2.0 source edits use mixed2video with the source as a reference video');
    if (inspected.input.videoInputs.length !== 1 || inspected.input.audioInputs.length !== 0) {
      throw new Error('Seedance 2.5 videoEdit2video accepts exactly one video and no runtime audio inputs; keep timing audio as local evidence, not a canvas binding');
    }
    if (inspected.input.imageInputs.length > 30) throw new Error('Seedance 2.5 videoEdit2video accepts at most 30 image inputs');
  }
  // Kling O3 mixed2video does not accept audio inputs (audio2video: [0,0]).
  const skipAudio = model === 'Kling O3' || isVideoEdit;
  const upstream = [
    ...add(inspected.input.imageInputs, 'image'),
    ...add(inspected.input.videoInputs, 'video'),
    ...(skipAudio ? [] : add(inspected.input.audioInputs, 'audio'))
  ];
  const canvasPrompt = bindPromptToLibTvNodes(inspected.input.prompt, uploads);
  // The generic historical "Seedance 2.0" schema has no autoCompliance field,
  // but the actually creatable current 2.0 VIP route does expose it.  Bind the
  // setting only to models whose current LibTV schema advertises it.
  const request = inspected.fingerprint.generationContract.request ?? {};
  if (isWanLibTvModel(model)) {
    const control = inspected.fingerprint.executionControlContract;
    if ((control?.generatedUnitShotCount ?? 1) !== 1) {
      assertExecutionControlContract(control);
      if (!['prompt_multi_shot', 'user_authorized_reference_multi_shot'].includes(control.executionUnitStrategy)) {
        throw new Error(`${model} prompt-directed cuts require a multi-shot strategy without an unsupported platform parameter`);
      }
    }
    if (inspected.fingerprint.generationContract.model !== model || (requestedModeType !== 'mixed2video' && !wanFirstOnly)) throw new Error(`${model} canvas requires exact mixed2video or contracted first_only frames fingerprint`);
    if (!Number.isInteger(request.duration) || request.duration < 2 || request.duration > 30 || request.resolution !== inspected.input.resolution.toUpperCase() || request.extendPrompt !== 0
      || ['multi_shots', 'searchEnabled', 'search_enabled', 'autoCompliance'].some(key => Object.hasOwn(request, key))) throw new Error(`${model} canvas request contains unsupported or unbound settings`);
  }
  // Wan 3.0 / Wan 3.0 Prime: platform default is 720P with prompt expansion on,
  // so the reviewed 480P and extendPrompt=0 are always written explicitly.
  const modelSettings = isWanLibTvModel(model)
    ? ['-s', `resolution=${request.resolution}`, '-s', 'extendPrompt=0']
    : model === 'Kling O3'
    ? ['-s', 'quality=high']
    : ['-s', `resolution=${inspected.input.resolution}`, '-s', 'search_enabled=0',
      ...(['Seedance 2.5', 'star-video2.5-draft', 'Seedance 2.0 Fast VIP', 'Seedance 2.0 VIP', 'Seedance 2.0 Mini'].includes(model) ? ['-s', 'autoCompliance=1'] : [])];
  const modeSettings = isVideoEdit
    ? ['-s', `ratio_auto=${request.ratio_auto}`, '-s', `duration_auto=${request.duration_auto}`]
    : ['-s', `ratio=${request.ratio ?? inspected.input.ratio}`, '-s', `duration=${request.duration ?? inspected.input.duration}`];
  if (isVideoEdit && (request.ratio_auto === undefined || request.duration_auto === undefined)) {
    throw new Error('videoEdit2video fingerprint requires ratio_auto and duration_auto readback settings');
  }
  const createArgs = [
    'node', ...project, 'create', nodeName, '-t', 'video',
    '-s', `model=${model === 'star-video2.5-draft' ? 'Seedance 2.5（样片模式）' : model}`, '-s', `modeType=${modeType}`, '-s', 'count=1',
    ...modeSettings, '-s', `enableSound=${sharedExecutionRequirements.generatedAudio ? 'on' : 'off'}`,
    ...(request.multi_shots === true ? ['-s', 'multi_shots=on'] : []),
    ...modelSettings,
    '--prompt', canvasPrompt
  ];
  for (const name of upstream) createArgs.push('--left', name);
  const destination = outputRoot ?? join(root, 'outputs', '.libtv-video-runs', `plan-${randomUUID()}`, segmentId);
  return {
    kind: 'libtv_video_plan', segmentId, projectUuid, nodeName, model, modeType, sourceNamespace: sourceNamespace ?? null,
    promptBindingMode: 'libtv_node_placeholders', canvasPrompt,
    mediaUploads: uploads.map(({ name, type, index, path, sourceMediaId, sourceMediaSha256, transportContext }) => ({
      name, type, index, path,
      ...(sourceMediaId ? { sourceMediaId, sourceMediaSha256 } : {}),
      ...(transportContext ? { transportContext } : {})
    })),
    fingerprint: inspected.fingerprint, mutatesLibTv: false, requiresPaidApproval: true,
    uploadCommands: uploads.map(item => item.args), createCommand: createArgs,
    runCommand: ['node', ...project, nodeName, '--run'],
    downloadCommand: ['download', ...project, '--node', nodeName, '--out', destination],
    outputDirectory: destination,
    relativeOutputDirectory: relative(root, destination).split(sep).join('/')
  };
}

export async function prepareLibTvVideoCanvas(root, input, options = {}) {
  const inspect = options.inspect ?? inspectVideoPackage;
  const runner = options.runner ?? runProcess;
  // Unnamed model = project default (config/defaults.js). Packages compiled for
  // another model (e.g. Seedance-only routes) must name it explicitly.
  const model = normalizeLibTvVideoModel(input.model ?? VIDEO_DEFAULT_MODEL);
  const nodeName = input.nodeName ?? `${input.segmentId}-seedance-video`;
  const preflightStartedAt = new Date().toISOString();
  let preflightStatus = 'failed';
  let current, plan;
  try {
    current = await inspect(root, input.segmentId, {
      executor: 'libtv', libtvProjectUuid: input.projectUuid, nodeName, model,
      allowMachineReviewedSimpleRemake: options.allowMachineReviewedSimpleRemake === true
    });
    const operationSpecCheck = await assertLibTvOperationSpec(root, current, model);
    // Some specialized packages pass a purpose-built inspector into this
    // preparation route.  Reassert the global prompt-audit gate here so that a
    // specialized inspector cannot bypass the same exact-prompt requirement.
    await attachThirdPartyPromptAuditToFingerprint(root, input.segmentId, current.fingerprint);
    plan = await buildLibTvVideoPlan(root, input.segmentId, {
      projectUuid: input.projectUuid,
      nodeName,
      model,
      // Canvas preparation must never resolve an earlier run's same-named media
      // nodes.  The execution fingerprint is stable, so its prefix gives this
      // prepared canvas a deterministic, collision-resistant media namespace without
      // altering the reviewed prompt or generation contract.
      sourceNamespace: `canvas-${current.fingerprint.sha256.slice(0, 12)}`,
      inspect: async () => current
    });
    plan.operationSpecCheck = operationSpecCheck;
    preflightStatus = 'succeeded';
  } finally {
    // Only the local inspection/audit/compilation window is authoritative.
    // Uploads, remote execution, queueing and downloads are outside this span.
    const endedAt = new Date().toISOString();
    try {
      const state = await readJson(join(root, 'project-state.json'));
      const id = `libtv-canvas-preflight-${randomUUID()}`;
      const spanId = `${id}-local`;
      let trace = createExecutionTrace({ id, projectId: state.projectId, startedAt: preflightStartedAt,
        metadata: {
          operation: 'libtv_canvas_local_preflight',
          authoritativeObservation: {
            schemaVersion: 1, basis: 'declared_spans', spanIds: [spanId],
            scope: 'segment', stage: 'prompt', segmentId: input.segmentId, fields: ['machineExecutionMs']
          }
        }
      });
      trace = appendExecutionSpan(trace, {
        id: `${id}-project`, kind: 'project', name: 'LibTV canvas preflight observation',
        startedAt: preflightStartedAt, endedAt, status: preflightStatus, activeComputeMs: 0
      });
      trace = appendExecutionSpan(trace, {
        id: spanId, kind: 'task', name: 'LibTV canvas local inspection and plan compilation',
        parentSpanId: `${id}-project`,
        startedAt: preflightStartedAt, endedAt, status: preflightStatus,
        activeComputeMs: Date.parse(endedAt) - Date.parse(preflightStartedAt),
        attributes: { coverage: 'local_preflight_only', excludesRemoteCalls: true }
      });
      await recordAuthoritativeExecutionObservation(root,
        completeExecutionTrace(trace, { endedAt, status: preflightStatus }), {
          recordExecutionTrace: options.recordExecutionTrace,
          deriveExecutionObservation: options.deriveExecutionObservation
        });
    } catch {
      // Best-effort telemetry must preserve the original result or failure.
    }
  }
  await stageLibTvTransportControlContexts(plan, { root });
  await stageLibTvCompatibleAudio(plan, { runner, root });
  // C 项：场景权威一致性检查。把提示词场景词、声明控制场景的素材、素材标识里的
  // 场景线索并列记录；冲突只产生黄色警告，不阻断准备（词表检测有盲区，不能臆断）。
  const sceneCheck = checkSceneAuthority({ prompt: current.input.prompt, media: sceneCheckMedia(current) });
  const runId = options.runId ?? `libtv-canvas-prep-${randomUUID()}`;
  const runPath = join(root, 'runs', `${encodeURIComponent(runId)}.json`);
  const commands = [];
  const startedAt = new Date().toISOString();
  await writeJsonAtomic(runPath, {
    id: runId,
    kind: 'libtv_canvas_preparation',
    status: 'PREPARING',
    segmentId: input.segmentId,
    projectUuid: input.projectUuid,
    nodeName,
    model,
    fingerprint: current.fingerprint,
    transportDerivations: plan.transportDerivations,
    commands,
    sceneCheck,
    nodeKey: null,
    taskId: null,
    paidGenerationTriggered: false,
    createdAt: startedAt,
    updatedAt: startedAt
  });
  try {
    // A 项：上传素材预检在上传与建节点之前执行，格式/时长/体积不合规直接失败，
    // 不让不合规素材进入画布后才被平台合规审核拒绝。失败会记录进下方 catch。
    await assertLibTvUploadMediaContract(plan.mediaUploads, { probeRunner: options.probeRunner ?? runProcess, root, model });
    await invokePlanUploadsWithRecovery(runner, plan, root, commands, { retryDelaysMs: options.retryDelaysMs });
    const created = await invokeJson(runner, plan.createCommand, root, commands);
    const nodeKey = deepField(created, ['nodeKey', 'newNodeKey']);
    if (typeof nodeKey !== 'string' || nodeKey.trim() === '') throw new Error('LibTV canvas preparation returned no nodeKey');
    // B 项：节点创建后立刻把画布真实状态完整读回，与本次计划逐项比对。
    const verification = await verifyPreparedLibTvNode({ runner, root, commands, plan, nodeKey, requireMediaBytes: Boolean(input.reuseMediaFromPreparationRunId) });
    if (verification.diffs.length > 0) {
      throw Object.assign(
        new Error(`LibTV 画布节点写后读回校验失败：${verification.diffs.join('；')}`),
        { verificationDiffs: verification.diffs }
      );
    }
    const completedAt = new Date().toISOString();
    const run = {
      ...(await readJson(runPath)),
      status: 'READY_FOR_USER_CANVAS_GENERATION',
      nodeKey,
      commands,
      verification: { checkedAt: completedAt, diffs: [], snapshot: verification.snapshot,
        referenceRegistration: verification.referenceRegistration },
      paidGenerationTriggered: false,
      completedAt,
      updatedAt: completedAt
    };
    await writeJsonAtomic(runPath, run);
    return {
      ...plan,
      mutatesLibTv: true,
      requiresUserCanvasGeneration: true,
      paidGenerationTriggered: false,
      run
    };
  } catch (error) {
    const failedAt = new Date().toISOString();
    await writeJsonAtomic(runPath, {
      ...(await readJson(runPath)),
      status: 'CANVAS_PREPARATION_FAILED',
      commands,
      errorMessage: error.message,
      verificationDiffs: error.verificationDiffs ?? null,
      uploadContractViolations: error.uploadContractViolations ?? null,
      paidGenerationTriggered: false,
      updatedAt: failedAt
    });
    throw error;
  }
}

// Read back an already-created canvas node without uploading media, changing
// node settings, or invoking --run.  This is used when a platform-normalized
// field name (for example ratio_auto -> ratio) requires a verification repair;
// the original failed preparation record remains immutable evidence.
export async function verifyLibTvVideoCanvas(root, input, options = {}) {
  const inspect = options.inspect ?? inspectVideoPackage;
  const runner = options.runner ?? runProcess;
  // Unnamed model = project default (config/defaults.js). Packages compiled for
  // another model (e.g. Seedance-only routes) must name it explicitly.
  const model = normalizeLibTvVideoModel(input.model ?? VIDEO_DEFAULT_MODEL);
  const nodeName = input.nodeName ?? `${input.segmentId}-seedance-video`;
  const nodeKey = input.nodeKey;
  if (typeof nodeKey !== 'string' || nodeKey.trim() === '') throw new Error('LibTV canvas nodeKey is required for readback verification');
  const current = await inspect(root, input.segmentId, {
    executor: 'libtv', libtvProjectUuid: input.projectUuid, nodeName, model,
    allowMachineReviewedSimpleRemake: options.allowMachineReviewedSimpleRemake === true
  });
  const plan = await buildLibTvVideoPlan(root, input.segmentId, {
    projectUuid: input.projectUuid,
    nodeName,
    model,
    sourceNamespace: `canvas-${current.fingerprint.sha256.slice(0, 12)}`,
    inspect: async () => current
  });
  if (input.reuseMediaFromPreparationRunId) {
    if (!SAFE_NAME.test(input.reuseMediaFromPreparationRunId)) throw new Error('invalid reused media preparation ID');
    const previous = await readJson(join(root,'runs',`${encodeURIComponent(input.reuseMediaFromPreparationRunId)}.json`));
    if (previous.id !== input.reuseMediaFromPreparationRunId || !isExactNodeReadyRun(previous,model)
      || previous.status !== 'READY_FOR_USER_CANVAS_GENERATION' || previous.segmentId !== input.segmentId
      || previous.projectUuid !== input.projectUuid || previous.nodeKey !== nodeKey || previous.model !== model
      || !isDeepStrictEqual(previous.fingerprint?.inputMedia,current.fingerprint.inputMedia)) throw new Error('reused preparation target/media authority mismatch');
    const reusedMediaBindings = plan.mediaUploads.map(upload => {
      const key = upload.type === 'audio' ? 'audio' : `${upload.type}s`;
      const source = current.fingerprint.inputMedia[key][upload.index];
      const name = previous.reusedMediaBindings?.find(x=>x.type===upload.type && x.index===upload.index)?.name
        ?? sourceName(input.segmentId,upload.type,upload.index,`canvas-${previous.fingerprint.sha256.slice(0,12)}`);
      const matches = previous.verification?.snapshot?.mixedList?.filter(x=>x.label===name && x.mediaType===upload.type) ?? [];
      if (matches.length !== 1) throw new Error('reused media absent from verified preparation snapshot');
      return {name,type:upload.type,index:upload.index,sourceId:source.id,sourceSha256:source.sha256};
    });
    await restorePreparedLibTvAudio(plan,{fingerprint:current.fingerprint,reusedMediaBindings,transportDerivations:previous.transportDerivations},root);
  }
  const commands = [];
  const runId = options.runId ?? `libtv-canvas-readback-${randomUUID()}`;
  const runPath = join(root, 'runs', `${encodeURIComponent(runId)}.json`);
  const startedAt = new Date().toISOString();
  await writeJsonAtomic(runPath, {
    id: runId,
    kind: 'libtv_canvas_readback_verification',
    reusedMediaBindings: plan.reusedMediaBindings,
    transportDerivations: plan.transportDerivations,
    reusedMediaFromPreparationRunId: input.reuseMediaFromPreparationRunId ?? null,
    status: 'VERIFYING',
    segmentId: input.segmentId,
    projectUuid: input.projectUuid,
    nodeName,
    nodeKey,
    model,
    fingerprint: current.fingerprint,
    commands,
    paidGenerationTriggered: false,
    createdAt: startedAt,
    updatedAt: startedAt
  });
  try {
    const verification = await verifyPreparedLibTvNode({ runner, root, commands, plan, nodeKey, requireMediaBytes: Boolean(input.reuseMediaFromPreparationRunId) });
    const completedAt = new Date().toISOString();
    const status = verification.diffs.length === 0 ? 'READY_FOR_USER_CANVAS_GENERATION' : 'CANVAS_READBACK_FAILED';
    const run = {
      ...(await readJson(runPath)),
      status,
      commands,
      verification: { checkedAt: completedAt, diffs: verification.diffs, snapshot: verification.snapshot,
        referenceRegistration: verification.referenceRegistration },
      paidGenerationTriggered: false,
      completedAt,
      updatedAt: completedAt
    };
    await writeJsonAtomic(runPath, run);
    if (verification.diffs.length > 0) {
      throw Object.assign(new Error(`LibTV 画布节点读回校验失败：${verification.diffs.join('；')}`), { verificationDiffs: verification.diffs });
    }
    return { ...plan, mutatesLibTv: false, requiresUserCanvasGeneration: true, paidGenerationTriggered: false, run };
  } catch (error) {
    const failedAt = new Date().toISOString();
    const existing = await readJson(runPath);
    if (existing.status === 'VERIFYING') {
      await writeJsonAtomic(runPath, {
        ...existing,
        status: 'CANVAS_READBACK_FAILED',
        commands,
        verificationDiffs: error.verificationDiffs ?? null,
        paidGenerationTriggered: false,
        updatedAt: failedAt
      });
    }
    throw error;
  }
}

function sceneCheckMedia(current) {
  const inputMedia = current.fingerprint?.inputMedia ?? {};
  const responsibilityMap = current.value?.responsibilityMap ?? {};
  const items = [];
  for (const [kind, list] of [['image', inputMedia.images], ['video', inputMedia.videos], ['audio', inputMedia.audio]]) {
    for (const item of list ?? []) {
      items.push({ id: item.id, kind, path: item.path, controls: responsibilityMap[item.id]?.controls ?? [] });
    }
  }
  return items;
}

function deepField(value, names) {
  if (!value || typeof value !== 'object') return undefined;
  for (const name of names) if (value[name] !== undefined) return value[name];
  for (const child of Object.values(value)) {
    const found = deepField(child, names);
    if (found !== undefined) return found;
  }
}

// B 项：写后全量读回校验。
//
// 背景事故（2026-08-24 OEING 前 12 秒复刻，手工 CLI 操作实测）：
// 1. 一次 --prompt 写入导致节点 model 被静默重置为 "Seedance 2.0 VIP"、分辨率被重置为 480p；
// 2. --left-add/--left-rm 换边后 data.params.mixedList 残留旧媒体节点；
// 3. 提示词里的 {{Node "名称"}} 在画布侧被改写成 {{Node <nodeId>}}，只按写入文本比对会误报。
// 因此节点创建之后必须立刻把画布侧真实状态完整读回，与本次计划逐项比对；
// 任何一项不一致都视为准备失败，不得把一个"看起来建好"的节点留给用户点击生成。

function nodeParamValue(params, key) {
  return params?.settings?.[key] ?? params?.advancedSettings?.[key] ?? params?.[key];
}

function resolveCanvasPromptPlaceholders(canvasPrompt, mixedList) {
  let resolved = canvasPrompt;
  for (const source of mixedList ?? []) {
    if (typeof source?.label === 'string' && typeof source?.nodeId === 'string') {
      resolved = resolved.split(`{{Node "${source.label}"}}`).join(`{{Node ${source.nodeId}}}`);
    }
  }
  return resolved;
}

// The official schema maps these exact persisted keys to their display names.
// Keep other variants distinct; an alias must not hide a real model change.
export function libTvReadbackModelName(value) {
  if (value === 'star-video2') return 'Seedance 2.0 VIP';
  if (value === 'star-video2.5') return 'Seedance 2.5';
  return value;
}

function nodeSnapshot(node, mixedList = null) {
  const params = node?.data?.params ?? {};
  return {
    model: libTvReadbackModelName(params.model) ?? null,
    modeType: params.modeType ?? null,
    imageListOrder: params.imageListOrder ?? null,
    settings: {
      ratio: nodeParamValue(params, 'ratio') ?? null,
      // LibTV persists mode-specific ratio_auto/duration_auto through their
      // original UI fields ratio/duration.  Keep the semantic aliases in the
      // snapshot while accepting either shape on current readback.
      ratio_auto: nodeParamValue(params, 'ratio_auto') ?? nodeParamValue(params, 'ratio') ?? null,
      resolution: nodeParamValue(params, 'resolution') ?? null,
      duration: nodeParamValue(params, 'duration') ?? null,
      duration_auto: nodeParamValue(params, 'duration_auto') ?? nodeParamValue(params, 'duration') ?? null,
      enableSound: nodeParamValue(params, 'enableSound') ?? null,
      count: params.count ?? null,
      extendPrompt: nodeParamValue(params, 'extendPrompt') ?? null,
      multi_shots: ['on', true, 1, '1'].includes(nodeParamValue(params, 'multi_shots'))
    },
    mixedList: (mixedList ?? (Array.isArray(params.mixedList) ? params.mixedList : [])).map(item => ({
      label: item?.label ?? null, mediaType: item?.mediaType ?? null, nodeId: item?.nodeId ?? null
    }))
  };
}

// LibTV 的当前节点读回格式不一致：视频/音频会保留 label，而图片只出现在
// imageList 中且没有 label。不能因此把真实四项绑定误判成空画布；同时也不能只按
// 数量放行。缺少 mixedList 时，逐个读取本次上传的资源节点，先核对名称与类型，再
// 用画布返回的 nodeId 精确比对各输入列表。
async function readCanvasMediaBindings({ runner, root, commands, plan, params }) {
  const direct = Array.isArray(params.mixedList) ? params.mixedList : [];
  if (direct.length > 0) return direct;
  const expected = plan.mediaUploads ?? [];
  const resourceByName = new Map();
  for (const upload of expected) {
    const listKey = { image: 'imageList', video: 'videoList', audio: 'audioList' }[upload.type];
    const labeled = (params[listKey] ?? []).filter(item => item?.label === upload.name);
    if (labeled.length > 1 || (labeled.length === 1 && typeof labeled[0].nodeId !== 'string')) {
      throw new Error(`LibTV ambiguous typed resource binding for ${upload.name}`);
    }
    const exactId = labeled[0]?.nodeId;
    const resource = await invokeJson(runner, ['node', exactId ?? upload.name, '-p', plan.projectUuid], root, commands);
    if (resource?.data?.name !== upload.name || resource?.data?.type !== upload.type || typeof resource?.nodeKey !== 'string') {
      throw new Error(`LibTV uploaded resource readback mismatch for ${upload.name}`);
    }
    if (exactId && resource.nodeKey !== exactId) throw new Error(`LibTV exact resource identity mismatch for ${upload.name}`);
    resourceByName.set(upload.name, resource.nodeKey);
  }
  const lists = {
    image: Array.isArray(params.imageList) ? params.imageList : [],
    video: Array.isArray(params.videoList) ? params.videoList : [],
    audio: Array.isArray(params.audioList) ? params.audioList : []
  };
  return expected.map(upload => ({
    label: upload.name,
    mediaType: upload.type,
    nodeId: resourceByName.get(upload.name),
    present: lists[upload.type].some(item => item?.nodeId === resourceByName.get(upload.name))
  }));
}

// The official CLI prefers a non-empty mixedList over typed lists when it
// builds Seedance references. Do not let a UI autosave drop a certified assetId
// and silently turn that same reference back into a raw HTTPS image/video.
// Empty/absent mixedList deliberately retains the CLI's safe typed fallback.
export function libTvCertifiedMixedReferenceDiffs(params, model) {
  if (!(model === 'star-video2.5-draft' || /^Seedance\b/.test(model ?? '')) || !Array.isArray(params?.mixedList) || params.mixedList.length === 0) return [];
  const diffs = [];
  for (const [field, mediaType] of [['imageList', 'image'], ['videoList', 'video'], ['audioList', 'audio']]) {
    for (const typed of Array.isArray(params[field]) ? params[field] : []) {
      if (typeof typed?.assetId !== 'string' || !typed.assetId.trim()) continue;
      const matches = params.mixedList.filter(item => item?.nodeId === typed.nodeId);
      if (matches.length !== 1 || matches[0]?.assetId !== typed.assetId || matches[0]?.mediaType !== mediaType) {
        diffs.push(`certified mixedList assetId drift: ${mediaType} ${typed.nodeId ?? '(missing nodeId)'} must retain typed assetId ${typed.assetId}`);
      }
    }
  }
  return diffs;
}

export async function verifyPreparedLibTvNode({ runner, root, commands, plan, nodeKey, requireUnsubmitted = false, requireMediaBytes = false, terminalComplianceException = null }) {
  const sharedContext = await sharedContextForProject(root, plan.segmentId, plan.fingerprint?.generationContract?.executionRequirements?.executionRequirementOverrides);
  assertSharedExecutionSettings(plan.fingerprint?.generationContract?.request ?? {}, sharedContext);
  const node = await invokeJson(runner, ['node', nodeKey, '-p', plan.projectUuid], root, commands);
  const diffs = [];
  const params = node?.data?.params ?? {};
  const request = plan.fingerprint?.generationContract?.request ?? {};
  try {
    assertSharedExecutionSettings({ enableSound: nodeParamValue(params, 'enableSound'), resolution: nodeParamValue(params, 'resolution') }, { ...sharedContext, requireExplicit: true });
  } catch (error) { diffs.push(error.message); }
  diffs.push(...libTvCertifiedMixedReferenceDiffs(params, plan.model));
  if (requireUnsubmitted) {
    const hasTask = value => value && typeof value === 'object' && Object.entries(value).some(([key, child]) =>
      (['taskId', 'task_id'].includes(key) && child !== null && child !== undefined && child !== '') || hasTask(child));
    if (hasTask(node) && !isExactTerminalComplianceTask(node, terminalComplianceException)) diffs.push('prepared node already has a task; refusing another paid submission');
    const started = value => value && typeof value === 'object' && Object.entries(value).some(([key, child]) =>
      (key === 'loading' && [true, 1, '1', 'true'].includes(child))
      || (['status', 'taskStatus', 'task_status', 'recognizeStatus', 'recognize_status'].includes(key)
        && [1, '1', 'QUEUED', 'QUEUE', 'PENDING', 'RUNNING', 'PROCESSING', 'GENERATING', 'RECOGNIZING', 'SUBMITTED'].includes(typeof child === 'string' ? child.toUpperCase() : child))
      || started(child));
    if (started(node)) diffs.push('prepared node is already loading, queued or running');
    const urls = node?.data?.url;
    if (urls && (!Array.isArray(urls) || urls.length > 0)) diffs.push('prepared node already has output URLs');
  }
  if (node?.nodeKey !== nodeKey) diffs.push(`nodeKey：读回 ${node?.nodeKey ?? '(缺失)'} ≠ 创建返回 ${nodeKey}`);
  const readbackModel = params.model === 'Seedance 2.5（样片模式）' ? 'star-video2.5-draft' : libTvReadbackModelName(params.model);
  if (readbackModel !== plan.model) diffs.push(`model：画布 ${params.model ?? '(缺失)'} ≠ 计划 ${plan.model}（写入可能触发了模型/设置重置）`);
  if (params.modeType !== plan.modeType) diffs.push(`modeType：画布 ${params.modeType ?? '(缺失)'} ≠ 计划 ${plan.modeType}`);
  if (plan.modeType === 'videoEdit2video') {
    const canvasRatioAuto = nodeParamValue(params, 'ratio_auto') ?? nodeParamValue(params, 'ratio');
    const canvasDurationAuto = nodeParamValue(params, 'duration_auto') ?? nodeParamValue(params, 'duration');
    if (canvasRatioAuto !== request.ratio_auto) {
      diffs.push(`ratio_auto：画布 ${canvasRatioAuto ?? '(缺失)'} ≠ 计划 ${request.ratio_auto}`);
    }
    if (Number(canvasDurationAuto) !== Number(request.duration_auto)) {
      diffs.push(`duration_auto：画布 ${canvasDurationAuto ?? '(缺失)'} ≠ 计划 ${request.duration_auto}`);
    }
  } else {
    if (nodeParamValue(params, 'ratio') !== request.ratio) diffs.push(`ratio：画布 ${nodeParamValue(params, 'ratio') ?? '(缺失)'} ≠ 计划 ${request.ratio}`);
    if (Number(nodeParamValue(params, 'duration')) !== Number(request.duration)) diffs.push(`duration：画布 ${nodeParamValue(params, 'duration') ?? '(缺失)'} ≠ 计划 ${request.duration}`);
  }
  if (request.resolution !== undefined && nodeParamValue(params, 'resolution') !== request.resolution) {
    diffs.push(`resolution：画布 ${nodeParamValue(params, 'resolution') ?? '(缺失)'} ≠ 计划 ${request.resolution}`);
  }
  const expansionReadbacks = [params?.settings?.extendPrompt, params?.advancedSettings?.extendPrompt, params?.extendPrompt].filter(value => value !== undefined);
  if (isWanLibTvModel(plan.model) && (request.extendPrompt !== 0 || expansionReadbacks.length === 0
    || expansionReadbacks.some(value => ![0, '0', false].includes(value)))) {
    diffs.push(`extendPrompt：${plan.model} 必须读回关闭状态，与完整提示词指纹一致`);
  }
  const expectedSound = request.enableSound === false || request.generateAudio === false ? 'off' : 'on';
  if (nodeParamValue(params, 'enableSound') !== expectedSound) diffs.push(`enableSound：画布 ${nodeParamValue(params, 'enableSound') ?? '(缺失)'} ≠ 计划 ${expectedSound}`);
  if (Number(params.count) !== Number(request.count ?? 1)) diffs.push(`count：画布 ${params.count ?? '(缺失)'} ≠ 计划 ${request.count ?? 1}`);
  if (request.multi_shots === true && !['on', true, 1, '1'].includes(nodeParamValue(params, 'multi_shots'))) {
    diffs.push('multi_shots：画布未读回已启用状态，不得把多镜提示词冒充多镜控制');
  }
  const mixed = await readCanvasMediaBindings({ runner, root, commands, plan, params });
  const expectedUploads = plan.mediaUploads ?? [];
  if (mixed.length !== expectedUploads.length) diffs.push(`mixedList：画布 ${mixed.length} 条 ≠ 计划上传 ${expectedUploads.length} 条（可能有残留或丢失的媒体绑定）`);
  for (const upload of expectedUploads) {
    const matches = mixed.filter(item => item?.label === upload.name);
    if (matches.length !== 1) diffs.push(`mixedList：计划素材 ${upload.name} 在画布出现 ${matches.length} 次`);
    else if (matches[0]?.mediaType !== upload.type || matches[0]?.present === false) diffs.push(`mixedList：${upload.name} 未以正确类型绑定到画布`);
    if ((requireUnsubmitted || requireMediaBytes) && matches.length === 1) {
      const resource = await invokeJson(runner, ['node', matches[0].nodeId, '-p', plan.projectUuid], root, commands);
      const urls = resource?.data?.url;
      const localSha1 = createHash('sha1').update(await readFile(upload.path)).digest('hex');
      if (resource?.nodeKey !== matches[0].nodeId || resource?.data?.name !== upload.name
        || resource?.data?.type !== upload.type || !Array.isArray(urls) || urls.length !== 1
        || typeof urls[0] !== 'string' || !urls[0].split('/').at(-1).startsWith(`${localSha1}.`)) {
        diffs.push(`prepared media bytes/identity drift: ${upload.name}`);
      }
      if (upload.sourceMediaSha256 && await sha256File(upload.path) !== upload.sourceMediaSha256) {
        diffs.push(`prepared local source SHA changed: ${upload.name}`);
      }
    }
  }
  const wanFirstOnly = plan.modeType === 'frames2video' && plan.fingerprint?.generationContract?.frameControlContract?.mode === 'first_only';
  if (wanFirstOnly) {
    assertWanFirstOnlyVoiceContract(plan.model, plan.fingerprint.generationContract.frameControlContract, plan.fingerprint.inputMedia);
    const images = expectedUploads.filter(item => item.type === 'image');
    const audios = expectedUploads.filter(item => item.type === 'audio');
    const imageId = mixed.find(item => item.label === images[0]?.name)?.nodeId;
    const audioId = mixed.find(item => item.label === audios[0]?.name)?.nodeId;
    if (expectedUploads.length !== 2 || images.length !== 1 || audios.length !== 1 || !imageId || !audioId || imageId === audioId
      || JSON.stringify(params.imageListOrder) !== JSON.stringify([imageId])
      || JSON.stringify(params.audioListOrder) !== JSON.stringify([audioId])
      || params.imageList?.length !== 1 || params.imageList[0].nodeId !== imageId
      || params.audioList?.length !== 1 || params.audioList[0].nodeId !== audioId || (params.videoList ?? []).length) {
      diffs.push('Wan first_only: exact one first-frame image and one voice audio binding/order required');
    }
  }
  if (plan.modeType === 'frames2video' && !wanFirstOnly) {
    const orderedIds = expectedUploads.map(upload => mixed.find(item => item.label === upload.name)?.nodeId);
    const imageIds = (params.imageList ?? []).map(item => item.nodeId);
    if (expectedUploads.length !== 2 || expectedUploads.some(item => item.type !== 'image')
      || orderedIds.some(id => typeof id !== 'string') || new Set(orderedIds).size !== 2
      || !Array.isArray(params.imageListOrder)
      || JSON.stringify(params.imageListOrder) !== JSON.stringify(orderedIds)
      || imageIds.length !== 2 || imageIds.some(id => !orderedIds.includes(id))
      || (params.videoList ?? []).length || (params.audioList ?? []).length) {
      diffs.push('frames2video: exact first/last imageListOrder and two image-only bindings required');
    }
  }
  const resolvedPrompt = resolveCanvasPromptPlaceholders(plan.canvasPrompt, mixed);
  // LibTV normalizes the final line break when it persists a prompt.  Treat
  // only trailing whitespace as transport normalization; do not relax any
  // meaningful prompt text or media-placeholder comparison.
  const samePrompt = typeof params.prompt === 'string'
    && [plan.canvasPrompt, resolvedPrompt].some(expected => canonicalLibTvPromptTransport(params.prompt) === canonicalLibTvPromptTransport(expected));
  if (!samePrompt) {
    diffs.push('prompt：画布提示词与计划绑定文本不一致（可能存在未解析占位符或写入被重置）');
  }
  return { diffs, snapshot: nodeSnapshot(node, mixed),
    referenceRegistration: inspectLibTvReferenceRegistration(params, plan.model) };
}

const LIBTV_NETWORK_RETRY_DELAYS_MS = Object.freeze([1000, 2500]);
const LIBTV_NODE_WRITE_FLAGS = new Set([
  'create', 'delete', '--run', '-r', '--prompt', '--name', '--set', '-s',
  '--update', '-u', '--left', '--left-add', '--left-rm', '--attachment',
  '--link', '--x', '-x', '--y', '-y'
]);

function isNetworkCliFailure(result) {
  return classifyLibTvSubmissionFailure(`${result.stderr ?? ''}\n${result.stdout ?? ''}`).category.includes('NETWORK_FAILURE');
}

function isRetryableLibTvRead(args) {
  return (args[0] === 'model' && args[1] === 'search')
    || (args[0] === 'node' && !args.some(value => LIBTV_NODE_WRITE_FLAGS.has(value)));
}

function retryDelays(value) {
  const delays = value ?? LIBTV_NETWORK_RETRY_DELAYS_MS;
  if (!Array.isArray(delays) || delays.length > 2
    || delays.some(delay => !Number.isFinite(delay) || delay < 0 || delay > 30000)) {
    throw new Error('LibTV network retry delays must contain at most two bounded delays');
  }
  return delays;
}

function networkRetryDelay(delays, attempt) {
  return new Promise(resolveDelay => setTimeout(resolveDelay, delays[attempt - 1]));
}

async function invokeJson(runner, args, root, commands, { retryDelaysMs } = {}) {
  const delays = retryDelays(retryDelaysMs);
  const retryNetwork = isRetryableLibTvRead(args);
  for (let attempt = 1; ; attempt++) {
    const result = await runner('libtv', args, { cwd: root, shell: false });
    const diagnostics = result.code === 0 ? null : safeCliFailureDiagnostics(result, args[0]);
    commands.push({ executable: 'libtv', args: [...args], exitCode: result.code,
      ...(diagnostics ? { failureClassification: diagnostics.failureClassification.category } : {}) });
    if (result.code === 0) {
      try { return JSON.parse(result.stdout); } catch { throw new Error(`LibTV ${args[0]} returned invalid JSON`); }
    }
    const networkFailure = isNetworkCliFailure(result);
    if (retryNetwork && networkFailure && attempt <= delays.length) {
      commands.at(-1).retryDelayMs = delays[attempt - 1];
      await networkRetryDelay(delays, attempt);
      continue;
    }
    throw Object.assign(
      new Error(`LibTV ${args[0]} failed with exit code ${Number.isInteger(result.code) ? result.code : 'unknown'}`),
      { cliFailureDiagnostics: diagnostics, networkFailure }
    );
  }
}

function exactUploadedResource(result, upload, localSha1) {
  if (result?.count === 0 || (Array.isArray(result?.matches) && result.matches.length === 0)) return null;
  if ((result?.count ?? 0) > 1 || (Array.isArray(result?.matches) && result.matches.length > 1)) {
    throw new Error(`LibTV ambiguous uploaded resource name: ${upload.name}`);
  }
  // Older test doubles and successful CLI responses may return a bare nodeKey;
  // without a data object that is not byte evidence and therefore cannot be reused.
  const resource = result?.data && typeof result.data === 'object'
    ? result : Array.isArray(result?.matches) ? result.matches[0] : null;
  if (!resource) return null;
  const urls = resource.data?.url;
  if (typeof resource.nodeKey !== 'string' || resource.data?.name !== upload.name
    || resource.data?.type !== upload.type || !Array.isArray(urls) || urls.length !== 1
    || typeof urls[0] !== 'string' || !urls[0].split('/').at(-1).startsWith(`${localSha1}.`)) {
    throw new Error(`LibTV uploaded resource bytes/identity mismatch: ${upload.name}`);
  }
  return resource;
}

async function findExactUploadedResource(runner, upload, projectUuid, root, commands, retryDelaysMs) {
  const localSha1 = createHash('sha1').update(await readFile(upload.path)).digest('hex');
  const result = await invokeJson(runner, ['node', upload.name, '-p', projectUuid], root, commands, { retryDelaysMs });
  return exactUploadedResource(result, upload, localSha1);
}

async function invokePlanUploadsWithRecovery(runner, plan, root, commands, { retryDelaysMs } = {}) {
  const delays = retryDelays(retryDelaysMs);
  for (const [index, upload] of plan.mediaUploads.entries()) {
    const args = plan.uploadCommands[index];
    if (upload.type !== 'image') {
      await invokeJson(runner, args, root, commands);
      continue;
    }
    const existing = await findExactUploadedResource(runner, upload, plan.projectUuid, root, commands, retryDelaysMs);
    if (existing) {
      commands.at(-1).recoveryDecision = 'reused_exact_name_type_and_sha1';
      continue;
    }
    for (let attempt = 1; ; attempt++) {
      try {
        await invokeJson(runner, args, root, commands);
        break;
      } catch (error) {
        if (!error.networkFailure) throw error;
        // An interrupted upload may have committed remotely before its response
        // was lost. Re-read before retrying, and never accept a name-only match.
        const recovered = await findExactUploadedResource(runner, upload, plan.projectUuid, root, commands, retryDelaysMs);
        if (recovered) {
          commands.at(-1).recoveryDecision = 'recovered_exact_name_type_and_sha1';
          break;
        }
        if (attempt > delays.length) throw error;
        commands.at(-1).retryDelayMs = delays[attempt - 1];
        await networkRetryDelay(delays, attempt);
      }
    }
  }
}

function safeCliFailureDiagnostics(result, command) {
  // Keep vendor error lines, but discard whole credential-bearing lines rather
  // than guessing where a cookie/quoted secret value ends. Never persist raw.
  const safeText = value => redact(String(value ?? '')).split(/\r?\n/).map(line =>
    /\b(?:authorization|proxy-authorization|cookie|set-cookie|api[_-]?key|access[_-]?token|refresh[_-]?token|token|password|passwd|secret|client[_-]?secret)\b|\bBearer\s|\bsk-[A-Za-z0-9_-]+|\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\./i.test(line)
      ? '[REDACTED credential-bearing line]' : line).join('\n').slice(0, 8192);
  return { kind: 'libtv_cli_failure_diagnostics_v1', command,
    exitCode: Number.isInteger(result.code) ? result.code : null,
    stdout: safeText(result.stdout), stderr: safeText(result.stderr),
    failureClassification: classifyLibTvSubmissionFailure(safeText(result.stderr)),
    stdoutBytes: Buffer.byteLength(String(result.stdout ?? '')),
    stderrBytes: Buffer.byteLength(String(result.stderr ?? '')),
    capturedAt: new Date().toISOString(), redaction: 'known secrets plus full credential-bearing lines; max8192characters per stream' };
}

// The official download command returns a local path, not necessarily JSON.
// Exit status and the subsequently verified single local file are authoritative.
async function invokeDownload(runner, args, root, commands) {
  const result = await runner('libtv', args, { cwd: root, shell: false });
  commands.push({ executable: 'libtv', args: [...args], exitCode: result.code });
  if (result.code !== 0) throw new Error(`LibTV download failed with exit code ${Number.isInteger(result.code) ? result.code : 'unknown'}`);
}

async function claim(root, input, current, runId) {
  return withProjectLock(root, async () => {
    const state = await readJson(join(root, 'project-state.json')).catch(error => error.code === 'ENOENT' ? null : Promise.reject(error));
    if (state?.videoGovernanceVersion === 2) {
      const audit = await auditProjectReadiness(root);
      const blockers = audit.findings.filter(item => item.severity === 'error');
      if (blockers.length > 0) {
        throw new Error(`strict video governance readiness BLOCKED: ${blockers.map(item => item.id).join(', ')}`);
      }
    }
    await assertGenerationFailureGate(root, current.fingerprint, { operation: 'claim', paidApprovalId: input.paidApprovalId });
    await recoverJsonTransactions(root);
    const approvalPath = join(root, 'reviews', `${encodeURIComponent(input.paidApprovalId)}.json`);
    const approval = await readJson(approvalPath);
    if ((approval.preparedNodeKey || approval.canvasPreparationRunId)
      && (approval.preparedNodeKey !== input.preparedNodeKey || approval.canvasPreparationRunId !== input.canvasPreparationRunId)) {
      throw new Error('LibTV paid approval exact-node binding changed before claim');
    }
    const approvedActor = approval.actor === 'human' || approval.actor === 'delegated_batch_policy';
    if (approval.kind !== 'paid_generation_approval' || !approvedActor || approval.decision !== 'approved'
      || approval.segmentId !== input.segmentId || approval.executor !== 'libtv') {
      throw new Error('LibTV live requires a matching approved LibTV paid approval');
    }
    assertLibTvFingerprint(approval.fingerprint, { projectUuid: input.projectUuid, nodeName: input.nodeName });
    assertLibTvFingerprint(current.fingerprint, { projectUuid: input.projectUuid, nodeName: input.nodeName });
    if (approval.fingerprint.sha256 !== current.fingerprint.sha256) throw new Error('LibTV paid approval fingerprint changed');
    await requireExecutionControlEvidence(root, current.fingerprint, approval.executionControlEvidence);
    let approvedProjectUuid;
    if (approval.actor === 'human') {
      // Single-segment compatibility path: inspectVideoPackage has already
      // required a locked PASS independent_creative_audit bound to this exact
      // prompt/package/media fingerprint. Keep the human approval one-shot.
      approvedProjectUuid = approval.libtvProjectUuid;
    } else if (approval.auditAuthorizationKind === 'human_gpt_fallback') {
      approvedProjectUuid = (await verifyGptFallbackApprovalBindings(root, approval, current.fingerprint)).libtvProjectUuid;
    } else {
      const batch = assertBatchGenerationApproval(await readJson(join(root, 'reviews', `${encodeURIComponent(approval.parentBatchApprovalId)}.json`)));
      const audit = assertExternalAuditAttestation(await readJson(join(root, 'reviews', `${encodeURIComponent(approval.externalAuditAttestationId)}.json`)));
      const auditRun = await readJson(join(root, 'runs', `${encodeURIComponent(audit.auditRunId)}.json`));
      if (batch.executor !== 'libtv' || audit.decision !== 'PASS' || audit.auditStage !== 'pre_generation'
        || audit.segmentId !== input.segmentId || audit.fingerprintSha256 !== current.fingerprint.sha256) throw new Error('LibTV paid approval lost its batch or external audit binding');
      if (auditRun.kind !== 'external_model_audit' || auditRun.status !== 'SUCCESS' || auditRun.attestationId !== audit.id
        || auditRun.sessionId !== audit.providerTaskId || auditRun.model !== audit.model) throw new Error('LibTV paid approval has no verified OpenCodex audit run');
      approvedProjectUuid = batch.libtvProjectUuid;
    }
    if (approval.libtvProjectUuid !== approvedProjectUuid || (input.projectUuid && input.projectUuid !== approvedProjectUuid)) {
      throw new Error('LibTV project UUID does not match the approved batch canvas');
    }
    if (approval.consumedByRunId) throw new Error(`paid approval already belongs to ${approval.consumedByRunId}`);
    const ownerPath = join(root, 'runs', 'libtv-video-owner.json');
    const owner = await readJson(ownerPath).catch(error => error.code === 'ENOENT' ? null : Promise.reject(error));
    if (input.additionalAttemptGrantId && (!owner || owner.status !== 'UNCERTAIN')) {
      throw new Error('informed additional-attempt grant requires its still-UNCERTAIN prior owner');
    }
    const runPath = join(root, 'runs', `${encodeURIComponent(runId)}.json`);
    await readJson(runPath).then(() => { throw new Error(`LibTV video run already exists: ${runId}`); }, error => { if (error.code !== 'ENOENT') throw error; });
    const now = new Date().toISOString();
    const terminalWrites = input.terminalRetryGrantId
      ? await terminalRetryClaimWrites(root, { input, approval, runId, now }) : [];
    const additionalWrites = owner && ['ACTIVE', 'UNCERTAIN'].includes(owner.status)
      ? await additionalAttemptClaimWrites(root, { owner, input, current, approval, runId, now }) : [];
    const run = {
      id: runId, kind: 'libtv_video', tool: 'libtv', status: 'PREPARING', segmentId: input.segmentId,
      paidApprovalId: approval.id, fingerprint: current.fingerprint, projectUuid: approvedProjectUuid,
      nodeName: input.nodeName, taskId: null, nodeKey: null,
      ...(input.preparedNodeKey ? { preparedNodeKey: input.preparedNodeKey,
        canvasPreparationRunId: input.canvasPreparationRunId } : {}),
      ...(input.additionalAttemptGrantId ? { additionalAttemptGrantId: input.additionalAttemptGrantId,
        priorUncertainRunId: owner.runId } : {}),
      ...(input.terminalRetryGrantId ? { terminalRetryGrantId: input.terminalRetryGrantId } : {}),
      commands: [], outputs: [], createdAt: now, updatedAt: now
    };
    const ledger = await prepareExecutionLedgerAppend(root, {
      type: 'generation.claimed', occurredAt: now,
      actor: { kind: 'system', id: null }, segmentId: input.segmentId,
      correlationId: run.id, causationId: approval.id,
      idempotencyKey: `generation.claimed:${approval.id}`,
      references: [
        { kind: 'generation_run', id: run.id, path: `runs/${encodeURIComponent(run.id)}.json` },
        { kind: 'paid_generation_approval', id: approval.id, path: `reviews/${encodeURIComponent(approval.id)}.json` }
      ],
      facts: {
        runId: run.id, approvalId: approval.id, fingerprintSha256: current.fingerprint.sha256,
        executor: 'libtv', projectUuid: approvedProjectUuid, nodeName: input.nodeName
      }
    });
    await commitJsonTransaction(root, `libtv-video-claim-${runId}`, [
      { path: runPath, value: run },
      { path: approvalPath, value: { ...approval, consumedByRunId: runId, consumedAt: now } },
      { path: ownerPath, value: { status: 'ACTIVE', runId, claimedAt: now } },
      ...additionalWrites,
      ...terminalWrites,
      ...ledger.writes
    ]);
    return { runPath, ownerPath, run, projectUuid: approvedProjectUuid };
  });
}

// Narrow an existing explicit human grant to its already-reviewed prepared node.
// This creates no grant, consumes none and never submits generation.
function isExactNodeReadyRun(run, model) {
  if (run.kind === 'libtv_canvas_preparation') return true;
  // A readback can establish readiness for a replacement layout node without
  // uploading or recreating its media. It must retain the official verification
  // snapshot; both callers still re-read the exact unsubmitted UUID below.
  return run.kind === 'libtv_canvas_readback_verification'
    && run.model === model
    && run.verification?.snapshot !== null
    && typeof run.verification?.snapshot === 'object'
    && !Array.isArray(run.verification.snapshot)
    && run.verification.snapshot.model === model;
}

export async function bindLibTvPaidApprovalToPreparedNode(root, input, options = {}) {
  if (!SAFE_NAME.test(input.paidApprovalId ?? '') || !SAFE_NAME.test(input.canvasPreparationRunId ?? '')
    || !VIDEO_NODE_KEY.test(input.preparedNodeKey ?? '')) throw new Error('invalid exact-node binding identifiers');
  return withProjectLock(root, async () => {
    await recoverJsonTransactions(root);
    const approvalPath = join(root, 'reviews', `${encodeURIComponent(input.paidApprovalId)}.json`);
    const approval = await readJson(approvalPath);
    if (approval.kind !== 'paid_generation_approval' || approval.actor !== 'human' || approval.decision !== 'approved'
      || approval.executor !== 'libtv' || approval.maxPaidAttempts !== 1 || approval.consumedByRunId
      || !approval.note?.includes(input.preparedNodeKey) || !approval.note?.includes(approval.fingerprint?.sha256)) {
      throw new Error('exact-node binding requires an unconsumed one-attempt human grant explicitly naming the node and fingerprint');
    }
    if ((approval.preparedNodeKey && approval.preparedNodeKey !== input.preparedNodeKey)
      || (approval.canvasPreparationRunId && approval.canvasPreparationRunId !== input.canvasPreparationRunId)) {
      throw new Error('paid approval already has a different exact-node binding');
    }
    const ready = await readJson(join(root, 'runs', `${encodeURIComponent(input.canvasPreparationRunId)}.json`));
    const projectUuid = approval.libtvProjectUuid;
    const nodeName = approval.fingerprint?.generationContract?.nodeName;
    const model = approval.fingerprint?.generationContract?.model;
    const current = await (options.inspect ?? inspectVideoPackage)(root, approval.segmentId,
      { executor: 'libtv', libtvProjectUuid: projectUuid, nodeName, model });
    if (ready.id !== input.canvasPreparationRunId || !isExactNodeReadyRun(ready, model)
      || ready.status !== 'READY_FOR_USER_CANVAS_GENERATION' || ready.paidGenerationTriggered !== false
      || ready.nodeKey !== input.preparedNodeKey || ready.segmentId !== approval.segmentId
      || ready.projectUuid !== projectUuid || ready.nodeName !== nodeName || ready.taskId || (ready.outputs ?? []).length
      || !Array.isArray(ready.verification?.diffs) || ready.verification.diffs.length
      || !isDeepStrictEqual(ready.fingerprint, current.fingerprint) || !isDeepStrictEqual(approval.fingerprint, current.fingerprint)) {
      throw new Error('exact-node binding preparation/current approved fingerprint mismatch');
    }
    const plan = await buildLibTvVideoPlan(root, approval.segmentId, { projectUuid, nodeName, model,
      sourceNamespace: `canvas-${current.fingerprint.sha256.slice(0, 12)}`, inspect: async () => current });
    await restorePreparedLibTvAudio(plan, ready, root);
    const commands = [];
    const verification = await verifyPreparedLibTvNode({ runner: options.runner ?? runProcess, root, commands, plan,
      nodeKey: input.preparedNodeKey, requireUnsubmitted: true, terminalComplianceException:
        input.terminalRetryGrantId ? await verifyLibTvTerminalRetryGrant(root, input, approval) : null });
    if (verification.diffs.length || !isDeepStrictEqual(verification.snapshot, ready.verification.snapshot)) {
      throw new Error(`exact-node binding readback changed: ${verification.diffs.join('; ') || 'snapshot drift'}`);
    }
    if (approval.preparedNodeKey && approval.canvasPreparationRunId) return approval;
    const boundAt = new Date().toISOString();
    const historyPath = join(root, 'reviews', '.node-binding-history', `${encodeURIComponent(approval.id)}-${randomUUID()}.json`);
    const bound = { ...approval, preparedNodeKey: input.preparedNodeKey,
      canvasPreparationRunId: input.canvasPreparationRunId, preparedNodeBoundAt: boundAt,
      preparedNodeBindingEvidence: { commands, snapshot: verification.snapshot,
        previousApprovalPath: relative(root, historyPath).split(sep).join('/') } };
    await commitJsonTransaction(root, `libtv-node-binding-${randomUUID()}`, [
      { path: historyPath, value: approval }, { path: approvalPath, value: bound }
    ]);
    return bound;
  });
}

export async function executeLibTvVideo(root, input, options = {}) {
  const inspect = options.inspect ?? inspectVideoPackage;
  const approval = await readJson(join(root, 'reviews', `${encodeURIComponent(input.paidApprovalId)}.json`));
  const projectUuid = input.projectUuid ?? approval.libtvProjectUuid;
  const nodeName = input.nodeName ?? approval.fingerprint?.generationContract?.nodeName ?? `${input.segmentId}-seedance-video`;
  // Historical approvals predating model-bound fingerprints were all Seedance 2.0 VIP;
  // this fallback reads old evidence and is deliberately not the new-work default.
  const model = approval.fingerprint?.generationContract?.model ?? 'Seedance 2.0 VIP';
  const current = await inspect(root, input.segmentId, {
    executor: 'libtv', libtvProjectUuid: projectUuid, nodeName, model
  });
  await assertLibTvOperationSpec(root, current, model);
  await attachThirdPartyPromptAuditToFingerprint(root, input.segmentId, current.fingerprint);
  const runId = options.runId ?? `libtv-video-${randomUUID()}`;
  const normalizedInput = { ...input, projectUuid, nodeName };
  const outputRoot = join(root, 'outputs', '.libtv-video-runs', runId, input.segmentId);
  const runner = options.runner ?? runProcess;
  const commands = [];
  const prepared = Boolean(input.preparedNodeKey || input.canvasPreparationRunId);
  if (!prepared && (approval.preparedNodeKey || approval.canvasPreparationRunId)) {
    throw new Error('node-bound paid approval requires prepared execution; cannot create a replacement node');
  }
  if (prepared && (!VIDEO_NODE_KEY.test(input.preparedNodeKey ?? '')
    || !SAFE_NAME.test(input.canvasPreparationRunId ?? ''))) {
    throw new Error('prepared execution requires an exact video node key and canvas preparation run ID');
  }
  let preparation;
  if (prepared) {
    if (approval.preparedNodeKey !== input.preparedNodeKey || approval.canvasPreparationRunId !== input.canvasPreparationRunId) {
      throw new Error('prepared execution requires the approval structured exact-node binding');
    }
    preparation = await readJson(join(root, 'runs', `${encodeURIComponent(input.canvasPreparationRunId)}.json`));
    if (preparation.id !== input.canvasPreparationRunId || !isExactNodeReadyRun(preparation, model)
      || preparation.status !== 'READY_FOR_USER_CANVAS_GENERATION' || preparation.paidGenerationTriggered !== false
      || preparation.nodeKey !== input.preparedNodeKey || preparation.segmentId !== input.segmentId
      || preparation.projectUuid !== projectUuid || preparation.nodeName !== nodeName
      || preparation.taskId || (preparation.outputs ?? []).length
      || !Array.isArray(preparation.verification?.diffs) || preparation.verification.diffs.length
      || !isDeepStrictEqual(preparation.fingerprint, current.fingerprint)
      || !isDeepStrictEqual(approval.fingerprint, current.fingerprint)) {
      throw new Error('prepared canvas run does not match current fingerprint, approval and ready node');
    }
  }
  const plan = await buildLibTvVideoPlan(root, input.segmentId, {
    projectUuid, nodeName, outputRoot, model,
    sourceNamespace: prepared ? `canvas-${current.fingerprint.sha256.slice(0, 12)}` : runId, inspect: async () => current
  });
  // Read the actual reviewed node before the one-shot approval is consumed.
  if (prepared) {
    await restorePreparedLibTvAudio(plan, preparation, root);
    const verification = await verifyPreparedLibTvNode({ runner, root, commands, plan,
      nodeKey: input.preparedNodeKey, requireUnsubmitted: true, terminalComplianceException:
        input.terminalRetryGrantId ? await verifyLibTvTerminalRetryGrant(root, input, approval) : null });
    if (verification.diffs.length || !isDeepStrictEqual(verification.snapshot, preparation.verification.snapshot)) {
      throw new Error(`prepared node changed before paid claim: ${verification.diffs.join('; ') || 'media or settings snapshot drift'}`);
    }
    // The official CLI integrates reference registration into --run; it has
    // no standalone registration command. Pending registration is diagnostic,
    // not a prerequisite that would deadlock every newly prepared reference.
    // The atomic one-shot claim below must still precede this combined call.
    // Any registration/transport failure remains UNCERTAIN with the approval
    // consumed: do not infer non-submission or automatically retry --run.
    plan.runCommand = ['node', input.preparedNodeKey, '-p', projectUuid, '--run'];
    plan.downloadCommand = ['download', '-p', projectUuid, '--node', input.preparedNodeKey, '--out', outputRoot];
  }
  // The CLI checks supportModels again before generation/create. Check the
  // same official catalogue before consuming the one-shot human approval.
  // Search may return fuzzy matches, so only an exact key/name is acceptable.
  const availability = await invokeJson(runner, ['model', 'search', '--type', 'video', model], root, commands, { retryDelaysMs: options.retryDelaysMs });
  const exactModels = Array.isArray(availability.matches) ? availability.matches.filter(entry =>
    entry && entry.supportModality === 'video' && typeof entry.modelKey === 'string' && entry.modelKey.trim()
    && (entry.modelKey.trim() === model.trim() || entry.modelName?.trim() === model.trim())) : [];
  if (availability.nodeType !== 'video' || new Set(exactModels.map(entry => entry.modelKey.trim())).size !== 1) {
    throw new Error(`LibTV exact video model availability check failed before paid claim: ${model}`);
  }
  const claimed = await claim(root, normalizedInput, current, runId);
  try {
    let nodeKey = input.preparedNodeKey;
    if (!prepared) {
    await stageLibTvTransportControlContexts(plan, { root });
    await stageLibTvCompatibleAudio(plan, { runner, root });
    await assertLibTvUploadMediaContract(plan.mediaUploads, { probeRunner: options.probeRunner ?? runProcess, root, model });
    await invokePlanUploadsWithRecovery(runner, plan, root, commands, { retryDelaysMs: options.retryDelaysMs });
    const created = await invokeJson(runner, plan.createCommand, root, commands);
    nodeKey = deepField(created, ['nodeKey', 'newNodeKey']);
    if (typeof nodeKey !== 'string' || nodeKey.trim() === '') throw new Error('LibTV video node creation returned no nodeKey');
    // 付费提交前同样执行写后读回：模型/设置/媒体绑定与计划不一致时必须先失败，
    // 不得把漂移过的节点直接 --run。
    const verification = await verifyPreparedLibTvNode({ runner, root, commands, plan, nodeKey, requireMediaBytes: Boolean(input.reuseMediaFromPreparationRunId) });
    if (verification.diffs.length > 0) {
      throw Object.assign(
        new Error(`LibTV 画布节点写后读回校验失败：${verification.diffs.join('；')}`),
        { verificationDiffs: verification.diffs }
      );
    }
    }
    await withProjectLock(root, async () => {
      const run = await readJson(claimed.runPath);
      await writeJsonAtomic(claimed.runPath, { ...run, status: 'SUBMITTING', nodeKey, commands, updatedAt: new Date().toISOString() });
    });
    const terminal = await invokeJson(runner, plan.runCommand, root, commands);
    const taskId = deepField(terminal, ['taskId', 'task_id']);
    const status = deepField(terminal, ['status']);
    if (status === 3 || status === 'FAILED') throw Object.assign(new Error('LibTV video task reached terminal failure'), { terminalFailure: true, taskId, nodeKey });
    if (!(status === 2 || status === 'SUCCESS')) throw new Error('LibTV video run did not return a confirmed success terminal status');
    if (typeof taskId !== 'string' || taskId.trim() === '') throw new Error('LibTV video success returned no taskId');
    await withProjectLock(root, async () => {
      await recoverJsonTransactions(root);
      const run = await readJson(claimed.runPath);
      const generatedAt = new Date().toISOString();
      const generated = { ...run, status: 'GENERATED', taskId, nodeKey, commands, generatedAt, updatedAt: generatedAt };
      const ledger = await prepareExecutionLedgerAppend(root, {
        type: 'generation.submitted', occurredAt: generatedAt,
        actor: { kind: 'system', id: null }, segmentId: run.segmentId,
        correlationId: run.id, causationId: run.paidApprovalId,
        idempotencyKey: `generation.submitted:${run.id}:${taskId}`,
        references: [{ kind: 'generation_run', id: run.id, path: `runs/${encodeURIComponent(run.id)}.json` }],
        facts: {
          runId: run.id, approvalId: run.paidApprovalId, taskId, nodeKey,
          fingerprintSha256: run.fingerprint.sha256, status: generated.status, executor: 'libtv'
        }
      });
      await commitJsonTransaction(root, `libtv-video-submitted-${runId}`, [
        { path: claimed.runPath, value: generated },
        ...ledger.writes
      ]);
    });
    await mkdir(outputRoot, { recursive: true });
    await invokeDownload(runner, plan.downloadCommand, root, commands);
    const files = (await readdir(outputRoot, { withFileTypes: true })).filter(entry => entry.isFile() && !entry.name.startsWith('._'));
    if (files.length !== 1) throw Object.assign(new Error('LibTV video download must produce exactly one file'), { downloadOnly: true });
    const outputPath = join(outputRoot, files[0].name);
    const output = { path: relative(root, outputPath).split(sep).join('/'), sha256: await sha256File(outputPath) };
    const completedAt = new Date().toISOString();
    const completed = { ...(await readJson(claimed.runPath)), status: 'SUCCESS', taskId, nodeKey, commands, outputs: [output], completedAt, updatedAt: completedAt };
    await withProjectLock(root, async () => {
      await recoverJsonTransactions(root);
      const ledger = await prepareExecutionLedgerAppend(root, {
        type: 'generation.succeeded', occurredAt: completedAt,
        actor: { kind: 'system', id: null }, segmentId: completed.segmentId,
        correlationId: completed.id, causationId: completed.paidApprovalId,
        idempotencyKey: `generation.succeeded:${completed.id}`,
        references: [
          { kind: 'generation_run', id: completed.id, path: `runs/${encodeURIComponent(completed.id)}.json` },
          { kind: 'generated_output', id: 'output-1', path: output.path, sha256: output.sha256 }
        ],
        facts: {
          runId: completed.id, approvalId: completed.paidApprovalId, taskId,
          fingerprintSha256: completed.fingerprint.sha256, status: completed.status,
          outputCount: 1, executor: 'libtv'
        }
      });
      await commitJsonTransaction(root, `libtv-video-success-${runId}`, [
        { path: claimed.runPath, value: completed },
        { path: claimed.ownerPath, value: { status: 'RELEASED', runId, releasedAt: completedAt } },
        ...ledger.writes
      ]);
    });
    return { ...plan, mutatesLibTv: true, run: completed };
  } catch (error) {
    await withProjectLock(root, async () => {
      await recoverJsonTransactions(root);
      const run = await readJson(claimed.runPath);
      const status = error.downloadOnly || run.status === 'GENERATED' ? 'INTERRUPTED_DOWNLOAD' : error.terminalFailure ? 'FAILED' : 'UNCERTAIN';
      const updatedAt = new Date().toISOString();
      const failed = { ...run, status, taskId: error.taskId ?? run.taskId, nodeKey: error.nodeKey ?? run.nodeKey, commands, errorMessage: error.message, updatedAt };
      if (error.cliFailureDiagnostics) {
        const diagnosticPath = join(root, 'runs', '.libtv-diagnostics', encodeURIComponent(run.id), `cli-failure-${commands.length}.json`);
        await writeJsonAtomic(diagnosticPath, { ...error.cliFailureDiagnostics, runId: run.id,
          fingerprintSha256: run.fingerprint.sha256 });
        failed.cliFailureDiagnostic = { path: relative(root, diagnosticPath).split(sep).join('/'),
          sha256: await sha256File(diagnosticPath), commandIndex: commands.length - 1 };
      }
      const eventType = status === 'FAILED' ? 'generation.failed'
        : status === 'INTERRUPTED_DOWNLOAD' ? 'generation.interrupted'
          : 'generation.submission_uncertain';
      const ledger = await prepareExecutionLedgerAppend(root, {
        type: eventType, occurredAt: updatedAt,
        actor: { kind: 'system', id: null }, segmentId: run.segmentId,
        correlationId: run.id, causationId: run.paidApprovalId,
        idempotencyKey: `${eventType}:${run.id}`,
        references: [{ kind: 'generation_run', id: run.id, path: `runs/${encodeURIComponent(run.id)}.json` }],
        facts: {
          runId: run.id, approvalId: run.paidApprovalId, status,
          taskId: failed.taskId, fingerprintSha256: run.fingerprint.sha256, executor: 'libtv'
        }
      });
      await commitJsonTransaction(root, `libtv-video-failure-${runId}`, [
        { path: claimed.runPath, value: failed },
        { path: claimed.ownerPath, value: { status: status === 'FAILED' ? 'RELEASED' : 'UNCERTAIN', runId, updatedAt } },
        ...ledger.writes
      ]);
    });
    throw error;
  }
}

export async function resumeLibTvVideoDownload(root, runId, { runner = runProcess } = {}) {
  const runPath = join(root, 'runs', `${encodeURIComponent(runId)}.json`);
  const run = await readJson(runPath);
  if (run.kind !== 'libtv_video' || run.status !== 'INTERRUPTED_DOWNLOAD' || !run.taskId || !run.nodeKey) {
    throw new Error('download resume requires a generated LibTV video with interrupted download');
  }
  const outputRoot = join(root, 'outputs', '.libtv-video-runs', run.id, run.segmentId);
  const args = ['download', '-p', run.projectUuid, '--node', run.nodeName, '--out', outputRoot, '--watermark', 'false'];
  const commands = [...(run.commands ?? [])];
  await mkdir(outputRoot, { recursive: true });
  try {
    let files = (await readdir(outputRoot, { withFileTypes: true })).filter(entry => entry.isFile() && !entry.name.startsWith('._'));
    if (files.length === 0) {
      await invokeDownload(runner, args, root, commands);
      files = (await readdir(outputRoot, { withFileTypes: true })).filter(entry => entry.isFile() && !entry.name.startsWith('._'));
    }
    if (files.length !== 1) throw new Error('LibTV resumed download must produce exactly one file');
    const outputPath = join(outputRoot, files[0].name);
    const output = { path: relative(root, outputPath).split(sep).join('/'), sha256: await sha256File(outputPath) };
    const completedAt = new Date().toISOString();
    const completed = { ...run, status: 'SUCCESS', commands, outputs: [output], completedAt, updatedAt: completedAt };
    await withProjectLock(root, async () => {
      await recoverJsonTransactions(root);
      const ledger = await prepareExecutionLedgerAppend(root, {
        type: 'generation.succeeded', occurredAt: completedAt,
        actor: { kind: 'system', id: null }, segmentId: completed.segmentId,
        correlationId: completed.id, causationId: completed.paidApprovalId,
        idempotencyKey: `generation.succeeded:${completed.id}`,
        references: [
          { kind: 'generation_run', id: completed.id, path: `runs/${encodeURIComponent(completed.id)}.json` },
          { kind: 'generated_output', id: 'output-1', path: output.path, sha256: output.sha256 }
        ],
        facts: {
          runId: completed.id, approvalId: completed.paidApprovalId, taskId: completed.taskId,
          fingerprintSha256: completed.fingerprint.sha256, status: completed.status,
          outputCount: 1, executor: 'libtv'
        }
      });
      await commitJsonTransaction(root, `libtv-video-download-resume-${runId}`, [
        { path: runPath, value: completed },
        { path: join(root, 'runs', 'libtv-video-owner.json'), value: { status: 'RELEASED', runId, releasedAt: completedAt } },
        ...ledger.writes
      ]);
    });
    return completed;
  } catch (error) {
    await withProjectLock(root, async () => {
      await writeJsonAtomic(runPath, { ...run, status: 'INTERRUPTED_DOWNLOAD', commands, errorMessage: error.message, updatedAt: new Date().toISOString() });
    });
    throw error;
  }
}
