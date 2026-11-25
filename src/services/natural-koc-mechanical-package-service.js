import { assertSharedExecutionSettings } from './shared-execution-requirements-service.js';
import { createHash } from 'node:crypto';
import { mkdir, readFile } from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';
import { assertProjectState } from '../domain/project-state.js';
import { sha256File, sha256Text } from '../storage/checksum.js';
import { readJson, writeJsonAtomic } from '../storage/json-store.js';
import { writeTextAtomic } from '../storage/text-store.js';
import { inspectArtifactFile, verifyLockedArtifact } from './artifact-file-service.js';
import { registerArtifact } from './intake-service.js';
import { autoLockArtifact } from './review-service.js';
import { compileSeedanceMediaBoundPrompt } from './seedance-media-binding-service.js';
import { requireCleanSeedanceExecutionPrompt } from './seedance-prompt-lint-service.js';
import { mechanicalAssetPromptInternals } from './mechanical-asset-prompt-service.js';

const PACKAGE_KIND = 'mechanical_asset_prompt_package_v2';
const MANIFEST_KIND = 'natural_koc_face_replacement_manifest_v1';
const SHA256 = /^[a-f0-9]{64}$/;
// Seedance-only route: verified only on the named Seedance models, so it does not
// follow VIDEO_DEFAULT_MODEL (config/defaults.js); switching needs its own verification.
const LIBTV_GENERATION_MODELS = new Set(['Seedance 2.0 VIP', 'Seedance 2.0 Mini']);

function requiredText(value, label) {
  if (typeof value !== 'string' || value.trim() === '') throw new TypeError(`${label} must be a non-empty string`);
  return value.trim();
}

function requiredSha(value, label) {
  if (!SHA256.test(value ?? '')) throw new TypeError(`${label} must be a lowercase SHA-256`);
  return value;
}

function finite(value, label, { min = 0, max = Number.MAX_SAFE_INTEGER } = {}) {
  if (!Number.isFinite(value) || value < min || value > max) throw new TypeError(`${label} must be a finite number from ${min} to ${max}`);
  return value;
}

function safeRelative(value, label) {
  if (typeof value !== 'string' || value.trim() === '' || value.split(/[\\/]+/u).includes('..')) {
    throw new TypeError(`${label} must be a safe project-relative path`);
  }
  return value.split(sep).join('/');
}

function inside(root, path, label) {
  const relativePath = safeRelative(path, label);
  const absolute = resolve(root, relativePath);
  if (absolute !== root && !absolute.startsWith(`${root}${sep}`)) throw new Error(`${label} escapes project root`);
  return { absolute, relativePath };
}

function jsonFingerprint(value) {
  return createHash('sha256').update(`${JSON.stringify(value, null, 2)}\n`).digest('hex');
}

function rounded(value) {
  return Number(value.toFixed(6));
}

async function currentInputs(root, state, manifest) {
  const source = state.artifacts.find(item => item.id === manifest.sourceVideo?.id
    && item.type === 'reference_video' && item.status === 'locked');
  if (!source || source.sha256 !== manifest.sourceVideo?.sha256) {
    throw new Error('natural KOC manifest source video must match the exact locked source authority');
  }
  const identity = state.artifacts.find(item => item.id === manifest.identityReference?.id
    && item.type === 'project_asset' && item.assetType === 'character_identity_single_view' && item.status === 'locked');
  if (!identity || identity.sha256 !== manifest.identityReference?.sha256) {
    throw new Error('natural KOC manifest identity reference must match the exact locked face asset');
  }
  await Promise.all([
    verifyLockedArtifact(root, source),
    verifyLockedArtifact(root, identity)
  ]);
  // The artifact verifier intentionally resolves its return path to an
  // absolute filesystem location.  Packages must retain the locked
  // project-relative artifact path, both for portable storage and for the
  // LibTV uploader's later artifact-file verification.
  return { source: { ...source, path: source.path }, identity: { ...identity, path: identity.path } };
}

async function verifyControl(root, value, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError(`${label} must be an object`);
  const id = requiredText(value.id, `${label}.id`);
  const path = inside(root, value.path, `${label}.path`);
  const sha256 = requiredSha(value.sha256, `${label}.sha256`);
  const durationSec = finite(value.durationSec, `${label}.durationSec`, { min: 0.001, max: 15 });
  const actualSha256 = await sha256File(path.absolute);
  if (actualSha256 !== sha256) throw new Error(`${label} checksum changed`);
  return { id, path: path.relativePath, sha256, durationSec: rounded(durationSec) };
}

function identityDescription(value) {
  if (typeof value !== 'string' || value.trim() === '') throw new TypeError('faceIdentityDescription must be a non-empty string');
  if (value.length > 2000) throw new TypeError('faceIdentityDescription exceeds the safe limit');
  return value.trim().replace(/\s+/gu, ' ');
}

function generationContract({ model, enableSound, projectId, scopeId, executionRequirementOverrides } = {}) {
  const resolvedModel = model ?? 'Seedance 2.0 VIP';
  if (!LIBTV_GENERATION_MODELS.has(resolvedModel)) {
    throw new TypeError(`unsupported natural KOC LibTV model: ${resolvedModel}`);
  }
  const requirements = assertSharedExecutionSettings({ enableSound }, { projectId, scopeId, executionRequirementOverrides });
  const resolvedEnableSound = requirements.generatedAudio ? 'on' : 'off';
  if (resolvedEnableSound !== 'on' && resolvedEnableSound !== 'off') {
    throw new TypeError('enableSound must be "on" or "off"');
  }
  return { model: resolvedModel, enableSound: resolvedEnableSound, requirements };
}

function validateManifest(raw, inputs) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new TypeError('natural KOC manifest must be an object');
  if (raw.schemaVersion !== 1 || raw.kind !== MANIFEST_KIND) throw new Error('invalid natural KOC manifest kind or schemaVersion');
  if (raw.projectId !== inputs.projectId) throw new Error('natural KOC manifest projectId does not match project state');
  requiredSha(raw.sourceInventoryAudit?.auditSha256, 'sourceInventoryAudit.auditSha256');
  if (raw.sourceInventoryAudit?.status !== 'PASS'
    || raw.sourceInventoryAudit?.sourceVideoSha256 !== inputs.source.sha256
    || raw.sourceInventoryAudit?.allArollRangesAccountedFor !== true
    || raw.sourceInventoryAudit?.brollRangesExcluded !== true) {
    throw new Error('natural KOC manifest requires a PASS source inventory that binds the current source and excludes B-roll');
  }
  if (!Array.isArray(raw.segments) || raw.segments.length === 0) throw new Error('natural KOC manifest needs one or more A-roll segments');
  const ids = new Set();
  let previousEnd = -1;
  for (const [index, segment] of raw.segments.entries()) {
    const id = requiredText(segment?.id, `segments[${index}].id`);
    if (!/^segment-\d{3}$/u.test(id) || ids.has(id)) throw new Error(`natural KOC segment identifier is invalid or duplicated: ${id}`);
    ids.add(id);
    const startSec = finite(segment?.sourceRange?.startSec, `${id}.sourceRange.startSec`);
    const endSec = finite(segment?.sourceRange?.endSec, `${id}.sourceRange.endSec`);
    const coreDurationSec = endSec - startSec;
    if (coreDurationSec <= 0 || coreDurationSec > 15.000001 || startSec < previousEnd - 0.001) {
      throw new Error(`${id} must be source-ordered, positive, and at most 15 seconds`);
    }
    if (segment.contentClass !== 'aroll' || segment.containsBroll !== false || segment.continuousTakeComplete !== true) {
      throw new Error(`${id} must be a complete natural A-roll take with B-roll excluded`);
    }
    if (Number.isInteger(segment.visiblePresenterCopies) && segment.visiblePresenterCopies < 1) {
      throw new Error(`${id}.visiblePresenterCopies must be positive when supplied`);
    }
    previousEnd = endSec;
  }
  return raw;
}

function segmentAddendum(segment, runtime, coreDurationSec, identityId) {
  const lines = [
    `画面必须从 @素材[${runtime.id}] 的第一帧开始，开头前 ${coreDurationSec.toFixed(3)} 秒完整对应其中同一段连续口播的时间顺序、头姿、身体动作、服装、场景、字幕和说话节奏。`
  ];
  if (runtime.durationSec > coreDurationSec + 0.001) {
    lines.push(`@素材[${runtime.id}] 在这段连续口播之后保留的画面只用于稳定开头的时间顺序，不能前移、插入或改变开头前 ${coreDurationSec.toFixed(3)} 秒的任何可见事实。`);
  }
  if (segment.visiblePresenterCopies === 2) {
    lines.push(`画面左、右同时出现的是同一位主讲女性的两个可见头部；两张完整脸都必须一致采用 @素材[${identityId}] 的同一新身份，不得遗漏任意一侧、保留旧脸或把两张身份融合。两侧各自的头姿、口型、表情节奏和身体画面仍严格服从 @素材[${runtime.id}] 的对应位置。`);
  }
  lines.push('说话时，嘴唇、面颊和下颌随原有语音自然开合；眉毛只在语义触发后轻微上挑或回落，眼睑可在句间停顿或重新聚焦时完整自然闭合再睁开。鼻翼仅随呼吸、轻微吸气或语义重音出现极细微生理起伏，不做夸张耸鼻、重复抽动或固定频率的表情循环。');
  return lines.join('\n');
}

async function writeExactText(path, text) {
  try {
    const existing = await readFile(path, 'utf8');
    if (existing !== text) throw new Error(`refusing to overwrite a different prompt candidate: ${path}`);
    return;
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error;
  }
  await writeTextAtomic(path, text);
}

async function writeExactJson(path, value) {
  const text = `${JSON.stringify(value, null, 2)}\n`;
  try {
    const existing = await readFile(path, 'utf8');
    if (existing !== text) throw new Error(`refusing to overwrite a different package candidate: ${path}`);
    return;
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error;
  }
  await writeJsonAtomic(path, value);
}

/**
 * Builds one mechanical package from pre-cut, head-only-anonymized natural
 * A-roll takes. The package deliberately retains B-roll outside the generated
 * list. Sound is completed inside generation from the runtime control clip; no
 * post-generation audio mux is recorded (user rule 2026-11-11).
 */
export async function prepareNaturalKocMechanicalPackage(root, {
  manifestPath,
  faceIdentityDescription,
  model,
  enableSound,
  executionRequirementOverrides
} = {}) {
  root = resolve(root);
  const manifestFile = inside(root, manifestPath, 'manifestPath');
  const raw = await readJson(manifestFile.absolute);
  const state = assertProjectState(await readJson(join(root, 'project-state.json')));
  const manifest = validateManifest(raw, { projectId: state.projectId, source: { sha256: raw.sourceVideo?.sha256 } });
  const inputs = await currentInputs(root, state, manifest);
  validateManifest(manifest, { projectId: state.projectId, source: inputs.source });
  const description = identityDescription(faceIdentityDescription ?? manifest.faceIdentityDescription);
  const generation = generationContract({ model, enableSound, projectId: state.projectId, scopeId: state.projectId, executionRequirementOverrides });
  const manifestSha256 = await sha256File(manifestFile.absolute);
  const preparedSegments = [];
  for (const sourceSegment of manifest.segments) {
    const core = await verifyControl(root, sourceSegment.coreControl, `${sourceSegment.id}.coreControl`);
    const runtime = await verifyControl(root, sourceSegment.runtimeControl, `${sourceSegment.id}.runtimeControl`);
    const startSec = Number(sourceSegment.sourceRange.startSec);
    const endSec = Number(sourceSegment.sourceRange.endSec);
    const coreDurationSec = rounded(endSec - startSec);
    if (Math.abs(core.durationSec - coreDurationSec) > (1 / 30) + 0.001) {
      throw new Error(`${sourceSegment.id} core control duration does not match its locked source range`);
    }
    if (runtime.durationSec <= 1.8) throw new Error(`${sourceSegment.id} runtime control must be strictly longer than 1.8 seconds for Seedance 2.0`);
    const coreStartSec = finite(sourceSegment.runtimeControl.coreStartSec ?? 0, `${sourceSegment.id}.runtimeControl.coreStartSec`);
    if (coreStartSec + coreDurationSec > runtime.durationSec + 0.001) {
      throw new Error(`${sourceSegment.id} runtime control does not contain the full locked core A-roll`);
    }
    requiredSha(sourceSegment.maskAudit?.auditSha256, `${sourceSegment.id}.maskAudit.auditSha256`);
    if (sourceSegment.maskAudit?.status !== 'PASS'
      || sourceSegment.maskAudit?.coverage !== 'full_head_above_neck'
      || sourceSegment.maskAudit?.outsideHeadPreserved !== true) {
      throw new Error(`${sourceSegment.id} lacks a PASS head-only mask audit`);
    }
    const generationDuration = Math.max(4, Math.ceil(coreDurationSec));
    const addendum = segmentAddendum(sourceSegment, runtime, coreDurationSec, inputs.identity.id);
    const sourceBody = `${mechanicalAssetPromptInternals.sourcePrompt({
      clipId: runtime.id,
      replacementAssets: [{ id: inputs.identity.id, assetType: 'character_identity_single_view' }],
      durationSec: generationDuration,
      faceIdentityDescription: description,
      sourceFaceIdentityScrubbed: true,
      sourceProductIdentityScrubbed: false,
      faceReplacementScope: 'all_visible_people',
      segmentPromptAddendum: addendum
    })}\n`;
    const compiled = compileSeedanceMediaBoundPrompt(sourceBody, {
      imageInputs: [{ id: inputs.identity.id, path: inputs.identity.path, sha256: inputs.identity.sha256 }],
      videoInputs: [{ id: runtime.id, path: runtime.path, sha256: runtime.sha256 }],
      audioInputs: [],
      responsibilityMap: {
        [inputs.identity.id]: {
          controls: ['replacement whole-face identity, facial geometry, facial skin detail'],
          mustNotControl: ['source time order', 'head pose', 'body', 'wardrobe', 'product', 'background', 'camera', 'captions', 'reference-image beret, hair, clothing, background and static pose']
        },
        [runtime.id]: {
          controls: ['source time order', 'head pose', 'speech rhythm', 'lipsync clock', 'body', 'wardrobe', 'product', 'background', 'camera', 'captions'],
          mustNotControl: ['old face identity', 'old facial geometry', 'old facial feature detail', 'replacement identity', 'new narration', 'audio retiming']
        }
      }
    });
    requireCleanSeedanceExecutionPrompt(compiled.text, {
      bindings: compiled.bindings,
      narrativePerformance: { sourceControlledPerformance: true }
    });
    preparedSegments.push({
      id: sourceSegment.id,
      sourceRange: { startSec, endSec, editorialDuration: coreDurationSec },
      continuousTakeId: requiredText(sourceSegment.continuousTakeId, `${sourceSegment.id}.continuousTakeId`),
      visiblePresenterCopies: sourceSegment.visiblePresenterCopies ?? 1,
      core,
      runtime,
      coreStartSec: rounded(coreStartSec),
      maskAudit: structuredClone(sourceSegment.maskAudit),
      generationDuration,
      sourceBody,
      compiled
    });
  }
  const packageFingerprint = jsonFingerprint({
    kind: PACKAGE_KIND,
    manifestSha256,
    sharedExecutionRequirements: generation.requirements,
    source: { id: inputs.source.id, sha256: inputs.source.sha256 },
    identity: { id: inputs.identity.id, sha256: inputs.identity.sha256 },
    faceIdentityDescription: description,
    segments: preparedSegments.map(segment => ({
      id: segment.id,
      sourceRange: segment.sourceRange,
      core: { id: segment.core.id, sha256: segment.core.sha256 },
      runtime: { id: segment.runtime.id, sha256: segment.runtime.sha256 },
      coreStartSec: segment.coreStartSec,
      generationDuration: segment.generationDuration,
      generationSettings: {
        model: generation.model,
        modeType: 'mixed2video',
        ratio: '9:16',
        resolution: generation.requirements.resolution,
        enableSound: generation.enableSound,
        count: 1,
        search_enabled: 0
      },
      executionPromptSha256: sha256Text(segment.compiled.text)
    })),
    audioStrategy: generation.enableSound === 'on'
      ? 'source_video_audio_generation_v1'
      : 'generation_audio_disabled_by_user_v1'
  });
  const existing = state.artifacts.find(item => item.type === 'execution_package'
    && item.executionClass === 'mechanical_asset_prompt'
    && item.packageFingerprint === packageFingerprint
    && item.status === 'locked');
  if (existing) {
    await verifyLockedArtifact(root, existing);
    return { artifact: existing, package: await readJson(join(root, existing.path)), reused: true };
  }
  const packageRoot = `mechanical/${packageFingerprint.slice(0, 16)}`;
  await mkdir(join(root, packageRoot, 'prompts'), { recursive: true });
  const segments = [];
  for (const segment of preparedSegments) {
    const sourcePromptPath = `${packageRoot}/prompts/${segment.id}.source.txt`;
    const executionPromptPath = `${packageRoot}/prompts/${segment.id}.execution.txt`;
    await writeExactText(join(root, sourcePromptPath), segment.sourceBody);
    await writeExactText(join(root, executionPromptPath), segment.compiled.text);
    segments.push({
      id: segment.id,
      startSec: segment.sourceRange.startSec,
      endSec: segment.sourceRange.endSec,
      durationSec: segment.sourceRange.editorialDuration,
      sourceVideoId: inputs.source.id,
      sourceVideoSha256: inputs.source.sha256,
      continuousTakeId: segment.continuousTakeId,
      sourceRange: segment.sourceRange,
      clip: { id: segment.runtime.id, path: segment.runtime.path, sha256: segment.runtime.sha256, verifiedDurationSec: segment.runtime.durationSec, hasAudio: true },
      coreControl: { id: segment.core.id, path: segment.core.path, sha256: segment.core.sha256, verifiedDurationSec: segment.core.durationSec },
      runtimeControl: { id: segment.runtime.id, path: segment.runtime.path, sha256: segment.runtime.sha256, verifiedDurationSec: segment.runtime.durationSec, coreStartSec: segment.coreStartSec },
      maskAudit: segment.maskAudit,
      visiblePresenterCopies: segment.visiblePresenterCopies,
      sourcePrompt: { path: sourcePromptPath, sha256: sha256Text(segment.sourceBody) },
      executionPrompt: { path: executionPromptPath, sha256: sha256Text(segment.compiled.text) },
      sourceBodySha256: sha256Text(segment.sourceBody),
      compiledBodySha256: sha256Text(segment.compiled.text),
      mediaTokenMappingManifest: segment.compiled.mediaTokenMappingManifest,
      mediaBindingContractVersion: segment.compiled.contractVersion,
      mediaBindings: segment.compiled.bindings,
      generationSettings: {
        model: generation.model, modeType: 'mixed2video', ratio: '9:16', resolution: generation.requirements.resolution,
        duration: segment.generationDuration, enableSound: generation.enableSound, count: 1, search_enabled: 0
      }
    });
  }
  const packageValue = {
    schemaVersion: 1,
    kind: PACKAGE_KIND,
    status: 'READY_FOR_LIBTV_CANVAS_PREPARATION',
    sharedExecutionRequirements: generation.requirements,
    executionRequirementOverrides: generation.requirements.executionRequirementOverrides,
    executionClass: 'mechanical_asset_prompt',
    promptMethod: 'seedance2-prompt/natural_koc_face_identity_replacement_v1',
    skillsApplied: ['seedance2-prompt', 'koc-remake-orchestrator', 'hypit'],
    manifest: { path: manifestFile.relativePath, sha256: manifestSha256 },
    sourceVideo: { id: inputs.source.id, path: inputs.source.path, sha256: inputs.source.sha256 },
    sourceInventoryAudit: structuredClone(manifest.sourceInventoryAudit),
    replacementAsset: { id: inputs.identity.id, assetType: inputs.identity.assetType, path: inputs.identity.path, sha256: inputs.identity.sha256 },
    replacementAssets: [{ id: inputs.identity.id, assetType: inputs.identity.assetType, path: inputs.identity.path, sha256: inputs.identity.sha256 }],
    faceIdentityDescription: description,
    faceIdentityDescriptionRole: 'image-grounded-readable-feature-anchor_not_an_independent_identity_source',
    sourceFaceIdentityScrubbed: true,
    faceReplacementScope: 'all_visible_people',
    segmentDurationSec: 15,
    effectiveDurationSec: rounded(segments.reduce((sum, segment) => sum + segment.durationSec, 0)),
    segmentCount: segments.length,
    segments,
    reviewSurface: 'libtv_canvas',
    assistantMaySubmitPaidGeneration: false,
    packageFingerprint
  };
  const packagePath = `${packageRoot}/mechanical-package.json`;
  await writeExactJson(join(root, packagePath), packageValue);
  const revision = 1 + Math.max(0, ...state.artifacts
    .filter(item => item.type === 'execution_package' && item.executionClass === 'mechanical_asset_prompt')
    .map(item => item.revision));
  const artifact = await registerArtifact(root, {
    id: `natural-koc-face-package-${packageFingerprint.slice(0, 16)}`,
    type: 'execution_package', revision, status: 'draft', path: packagePath,
    executionClass: 'mechanical_asset_prompt', packageFingerprint,
    sourceVideoId: inputs.source.id, sourceVideoSha256: inputs.source.sha256,
    sourceVideoIds: [inputs.source.id], sourceVideoShas256: [inputs.source.sha256],
    replacementAssetIds: [inputs.identity.id], replacementAssetShas256: [inputs.identity.sha256],
    replacementAssetTypes: [inputs.identity.assetType], segmentCount: segments.length
  });
  await autoLockArtifact(root, artifact.id,
    'auto-locked: natural A-roll boundaries, exact control checksums, head-only mask audits, media binding compilation, and prompt lint all passed');
  const refreshed = assertProjectState(await readJson(join(root, 'project-state.json')));
  return { artifact: refreshed.artifacts.find(item => item.id === artifact.id), package: packageValue, reused: false };
}

export const naturalKocMechanicalPackageInternals = Object.freeze({
  MANIFEST_KIND,
  segmentAddendum,
  validateManifest
});
