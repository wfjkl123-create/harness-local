import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { isAbsolute, join, resolve, sep } from 'node:path';
import { inspectArtifactFile, verifyLockedArtifact } from './artifact-file-service.js';
import { assertSeedanceSourcePromptReferences, compileSeedanceMediaBoundPrompt } from './seedance-media-binding-service.js';
import { requireCleanSeedanceExecutionPrompt } from './seedance-prompt-lint-service.js';
import { sha256Text } from '../storage/checksum.js';
import { readJson } from '../storage/json-store.js';
import { assertExecutionControlContract } from '../domain/execution-control-contract.js';

const SHA256 = /^[a-f0-9]{64}$/;
const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
// LibTV live schema (2026-10-26): Seedance 2.0 VIP (star-video2) has no
// videoEdit2video mode, so a 2.0 source edit binds the source clip as a
// mixed2video reference video (4-15s). Seedance 2.5 keeps videoEdit2video as
// an explicit, more expensive upgrade; it is never selected by default.
// Seedance-only route: verified only on the named Seedance models, so it does not
// follow VIDEO_DEFAULT_MODEL (config/defaults.js); switching needs its own verification.
export const SOURCE_MODIFICATION_DEFAULT_MODEL = 'Seedance 2.0 VIP';
const SOURCE_MODIFICATION_MODE_TYPES = Object.freeze({ 'Seedance 2.0 VIP': 'mixed2video', 'Seedance 2.5': 'videoEdit2video' });
const MIXED_DURATION_SEC = Object.freeze({ min: 4, max: 15 });
const TRANSPORT_FPS = 30;

export function sourceModificationModeType(model) {
  const modeType = SOURCE_MODIFICATION_MODE_TYPES[model];
  if (!modeType) throw new Error(`source modification supports ${Object.keys(SOURCE_MODIFICATION_MODE_TYPES).join(' or ')} only`);
  return modeType;
}

// The generated clip must cover the whole transport output core; LibTV 2.0
// accepts integer durations only.
function assertMixedDuration(duration, core) {
  const minimum = Math.max(MIXED_DURATION_SEC.min, Math.ceil(core.transportFrameEndExclusive / TRANSPORT_FPS));
  if (!Number.isInteger(duration) || duration < minimum || duration > MIXED_DURATION_SEC.max) {
    throw new Error(`Seedance 2.0 VIP source modification duration must be an integer ${minimum}-${MIXED_DURATION_SEC.max}s covering the output core; split longer sources into separate units`);
  }
  return duration;
}

function text(value, field) {
  if (typeof value !== 'string' || value.trim() === '') throw new TypeError(`${field} must be a non-empty string`);
  return value.trim();
}

function sha(value, field) {
  if (!SHA256.test(text(value, field))) throw new TypeError(`${field} must be a lowercase SHA-256`);
  return value;
}

function projectPath(value, field) {
  value = text(value, field);
  if (isAbsolute(value) || value.split(/[\\/]+/).includes('..')) throw new TypeError(`${field} must be project-relative`);
  return value.split(sep).join('/');
}

function asset(value, field) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError(`${field} must be an object`);
  return {
    id: text(value.id ?? value.assetId, `${field}.id`),
    path: projectPath(value.path, `${field}.path`),
    sha256: sha(value.sha256, `${field}.sha256`)
  };
}

function optionalCanvasNodeName(value, field) {
  if (value === undefined) return undefined;
  const result = text(value, field);
  if (!/^[A-Za-z0-9._-]+$/.test(result)) throw new TypeError(`${field} must use safe LibTV node-name characters`);
  return result;
}

function canvasPreparationPolicy(value) {
  if (value === undefined) return { uploadAuthorized: false };
  if (!value || typeof value !== 'object' || Array.isArray(value) || typeof value.uploadAuthorized !== 'boolean') {
    throw new TypeError('canvasPreparation.uploadAuthorized must be a boolean when canvasPreparation is supplied');
  }
  return { uploadAuthorized: value.uploadAuthorized };
}

function responsibilityMap(value, ids) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError('mediaResponsibilities must be an object');
  const result = {};
  for (const id of ids) {
    const entry = value[id];
    if (!entry || !Array.isArray(entry.controls) || entry.controls.length === 0
      || !Array.isArray(entry.mustNotControl) || entry.mustNotControl.length === 0) {
      throw new Error(`mediaResponsibilities.${id} requires controls and mustNotControl`);
    }
    result[id] = {
      controls: entry.controls.map((item, index) => text(item, `mediaResponsibilities.${id}.controls[${index}]`)),
      mustNotControl: entry.mustNotControl.map((item, index) => text(item, `mediaResponsibilities.${id}.mustNotControl[${index}]`))
    };
  }
  const extras = Object.keys(value).filter(id => !ids.includes(id));
  if (extras.length > 0) throw new Error(`mediaResponsibilities includes unselected inputs: ${extras.join(', ')}`);
  return result;
}

function selectedSourceIds(sourceText) {
  return [...new Set([...sourceText.matchAll(/@素材\[([^\]]+)\]/gu)].map(match => match[1]))].sort();
}

function numericFrame(value, field) {
  if (!Number.isInteger(value) || value < 0) throw new TypeError(`${field} must be a non-negative integer frame index`);
  return value;
}

export function hasVisibleProductFact(statement) {
  // Source facts are written in natural language. A statement such as
  // “未见手持内衣” records the absence of an exposed product; matching the
  // noun alone would wrongly force a product replacement into a face-only row.
  const productTerms = /(杯体|肩带|下围|网纱|手持内衣|穿着内衣)/u;
  const negatedProduct = /(?:未见|未显示|未露出|未发现|没有|无)\s*(?:可见的?)?(?:手持|穿着)?(?:内衣|文胸|胸罩|杯体|肩带|下围|网纱)/u;
  return String(statement ?? '')
    .split(/[，；。]/u)
    .some(clause => productTerms.test(clause) && !negatedProduct.test(clause));
}

function outputCore(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError('outputCore must be an object');
  const result = {
    sourceFrameStartInclusive: numericFrame(value.sourceFrameStartInclusive, 'outputCore.sourceFrameStartInclusive'),
    sourceFrameEndExclusive: numericFrame(value.sourceFrameEndExclusive, 'outputCore.sourceFrameEndExclusive'),
    transportFrameStartInclusive: numericFrame(value.transportFrameStartInclusive, 'outputCore.transportFrameStartInclusive'),
    transportFrameEndExclusive: numericFrame(value.transportFrameEndExclusive, 'outputCore.transportFrameEndExclusive')
  };
  if (result.sourceFrameEndExclusive <= result.sourceFrameStartInclusive
    || result.transportFrameEndExclusive <= result.transportFrameStartInclusive) {
    throw new Error('outputCore frame ranges must be ascending');
  }
  if (result.sourceFrameEndExclusive - result.sourceFrameStartInclusive
    !== result.transportFrameEndExclusive - result.transportFrameStartInclusive) {
    throw new Error('outputCore source and transport ranges must contain the same frame count');
  }
  return result;
}

function assertUnit(value, projectId) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError('source modification execution unit must be an object');
  if (value.schemaVersion !== 1 || value.projectId !== projectId) throw new Error('source modification unit schemaVersion or projectId is invalid');
  if (!SAFE_ID.test(value.id ?? '') || !SAFE_ID.test(value.segmentId ?? '') || !/^SF\d{3}$/.test(value.sourceFactRowId ?? '')) {
    throw new Error('source modification unit identifiers are invalid');
  }
  const model = value.model ?? SOURCE_MODIFICATION_DEFAULT_MODEL;
  const modeType = sourceModificationModeType(model);
  if (value.operation !== 'source_modification') throw new Error('source modification execution unit must use operation source_modification');
  const core = outputCore(value.outputCore);
  const generation = value.generationContract;
  if (!generation || generation.modeType !== modeType || generation.resolution !== '480p'
    || generation.enableSound !== true || generation.paidGenerationSubmitted !== false) {
    throw new Error(`${model} source modification must use ${modeType}, 480p, and generated sound enabled before generation`);
  }
  if (modeType === 'videoEdit2video' && (generation.ratio_auto !== 'adaptive' || generation.duration_auto !== 0)) {
    throw new Error('Seedance 2.5 videoEdit2video source modification must use adaptive ratio and auto duration');
  }
  if (modeType === 'mixed2video') {
    if (generation.ratio !== 'adaptive') throw new Error('Seedance 2.0 VIP source modification must keep the adaptive ratio of the source video');
    assertMixedDuration(generation.duration, core);
  }
  const sourceVideo = {
    ...asset(value.sourceVideo, 'sourceVideo'),
    derivedFromArtifactId: text(value.sourceVideo?.derivedFromArtifactId, 'sourceVideo.derivedFromArtifactId'),
    ...(optionalCanvasNodeName(value.sourceVideo?.canvasNodeName, 'sourceVideo.canvasNodeName')
      ? { canvasNodeName: optionalCanvasNodeName(value.sourceVideo?.canvasNodeName, 'sourceVideo.canvasNodeName') }
      : {})
  };
  const images = value.images?.map((item, index) => ({ ...asset(item, `images[${index}]`), role: text(item.role, `images[${index}].role`) }));
  if (!Array.isArray(images) || images.length < 1 || images.length > 2) throw new Error('source modification accepts one face image and an optional product image');
  const targets = value.targets;
  if (!targets || typeof targets.face !== 'boolean' || typeof targets.product !== 'boolean'
    || (targets.face !== true && targets.product !== true)) {
    throw new Error('source modification targets must explicitly declare face and product, with at least one visible target');
  }
  const roles = images.map(item => item.role);
  const expectedRoles = [
    ...(targets.face ? ['identity'] : []),
    ...(targets.product ? ['product'] : [])
  ];
  if (new Set(roles).size !== roles.length || JSON.stringify(roles) !== JSON.stringify(expectedRoles)) {
    throw new Error('image roles must bind identity and product exactly where the source fact exposes each visible target');
  }
  const ids = [...images.map(item => item.id), sourceVideo.id];
  if (new Set(ids).size !== ids.length) throw new Error('source modification unit contains duplicate runtime media ids');
  const prompt = value.prompt;
  if (!prompt || typeof prompt !== 'object') throw new TypeError('prompt must be an object');
  const sourceFactAnalysis = value.sourceFactAnalysis;
  if (!sourceFactAnalysis || typeof sourceFactAnalysis !== 'object') throw new TypeError('sourceFactAnalysis must be an object');
  const segmentContract = value.segmentContract;
  if (!segmentContract || typeof segmentContract !== 'object') throw new TypeError('segmentContract must be an object');
  const audioPlan = value.audioPlan;
  if (!audioPlan || typeof audioPlan !== 'object') throw new TypeError('audioPlan must be an object');
  if (audioPlan.strategy !== 'native_generate' || audioPlan.runtimeUpload !== false || audioPlan.generateAudio !== true || audioPlan.enableSound !== true) {
    throw new Error('source modification audio plan must keep generated sound enabled without a runtime audio upload');
  }
  return {
    ...value,
    model,
    prompt: { path: projectPath(prompt.path, 'prompt.path'), sha256: sha(prompt.sha256, 'prompt.sha256') },
    sourceVideo,
    images,
    targets,
    sourceFactAnalysis: { id: text(sourceFactAnalysis.id, 'sourceFactAnalysis.id'), sha256: sha(sourceFactAnalysis.sha256, 'sourceFactAnalysis.sha256') },
    segmentContract: { id: text(segmentContract.id, 'segmentContract.id'), sha256: sha(segmentContract.sha256, 'segmentContract.sha256') },
    canvasPreparation: canvasPreparationPolicy(value.canvasPreparation),
    audioPlan: structuredClone(audioPlan),
    outputCore: core,
    mediaResponsibilities: responsibilityMap(value.mediaResponsibilities, ids),
    executionControlContract: assertExecutionControlContract(value.executionControlContract)
  };
}

async function lockedArtifact(root, state, descriptor, label) {
  const artifact = state.artifacts?.find(item => item.id === descriptor.id);
  if (!artifact || artifact.status !== 'locked' || artifact.sha256 !== descriptor.sha256) throw new Error(`${label} must match one locked project artifact`);
  await verifyLockedArtifact(root, artifact);
  return artifact;
}

async function lockedInput(root, state, descriptor, label) {
  const artifact = await lockedArtifact(root, state, descriptor, label);
  if (artifact.path !== descriptor.path) throw new Error(`${label} path differs from its locked project artifact`);
  const file = await inspectArtifactFile(root, descriptor.path);
  if (file.sha256 !== descriptor.sha256) throw new Error(`${label} bytes differ from its locked project artifact`);
  return { ...descriptor, status: 'locked', absolutePath: file.path };
}

async function verifyUnitAuthority(root, state, unit) {
  const [sourceFacts, segmentContract] = await Promise.all([
    lockedArtifact(root, state, unit.sourceFactAnalysis, 'source fact analysis'),
    lockedArtifact(root, state, unit.segmentContract, 'segment contract')
  ]);
  const [facts, contract] = await Promise.all([readJson(join(root, sourceFacts.path)), readJson(join(root, segmentContract.path))]);
  const row = facts.timeline?.find(item => item.rowId === unit.sourceFactRowId);
  const planned = contract.executionUnits?.find(item => item.id === unit.id && item.sourceFactRowId === unit.sourceFactRowId);
  if (!row || !planned) throw new Error('source modification unit must map to one current source-fact row and one locked execution unit');
  const sourceAuthority = state.artifacts?.find(artifact => artifact.id === unit.sourceVideo.derivedFromArtifactId);
  if (!sourceAuthority || sourceAuthority.status !== 'locked') throw new Error('source video authority must remain a locked artifact');
  await verifyLockedArtifact(root, sourceAuthority);
  if (planned.generationShotCount !== 1 || planned.sourceFrameStartInclusive !== unit.outputCore.sourceFrameStartInclusive
    || planned.sourceFrameEndExclusive !== unit.outputCore.sourceFrameEndExclusive) {
    throw new Error('source modification output core differs from the locked single-shot execution unit');
  }
  // A product target is a visible source fact, not an inference from an
  // instruction such as "do not replace hidden underwear". Only concrete
  // exposed-bra structure in the observation opens a product image binding.
  const expectedProduct = row.observedFacts?.some(item => hasVisibleProductFact(item.statement)) === true;
  if (unit.targets.product !== expectedProduct) throw new Error('source modification product target differs from the current source-fact row');
  const expectedFace = row.observedFacts?.some(item => /(原脸|未遮挡.*脸|正脸|侧脸)/u.test(item.statement ?? '')) === true;
  if (unit.targets.face !== expectedFace) throw new Error('source modification face target differs from the current source-fact row');
  const audio = contract.audioExecutionPlan;
  if (!audio || audio.strategy !== unit.audioPlan.strategy || audio.strategy !== 'native_generate'
    || audio.generateAudio !== true || audio.enableSound !== true || audio.remux?.required !== false) {
    throw new Error('source modification audio plan differs from the locked segment contract');
  }
  return { row, contract };
}

export async function compileSourceModificationExecution(root, rawUnit) {
  root = resolve(root);
  const state = await readJson(join(root, 'project-state.json'));
  const unit = assertUnit(rawUnit, state.projectId);
  const promptFile = await inspectArtifactFile(root, unit.prompt.path);
  if (promptFile.sha256 !== unit.prompt.sha256) throw new Error('source modification prompt checksum changed');
  const sourcePrompt = await readFile(promptFile.path, 'utf8');
  assertSeedanceSourcePromptReferences(sourcePrompt);
  await verifyUnitAuthority(root, state, unit);
  const [sourceVideo, ...images] = await Promise.all([
    lockedInput(root, state, unit.sourceVideo, 'source video'),
    ...unit.images.map((item, index) => lockedInput(root, state, item, `image input ${index + 1}`))
  ]);
  const sourceIds = [...images.map(item => item.id), sourceVideo.id].sort();
  if (JSON.stringify(selectedSourceIds(sourcePrompt)) !== JSON.stringify(sourceIds)) {
    throw new Error('source prompt media references must exactly equal its runtime inputs');
  }
  const base = {
    executionUnitId: unit.id,
    projectId: unit.projectId,
    segmentId: unit.segmentId,
    sourceFactRowId: unit.sourceFactRowId,
    model: unit.model,
    modeType: sourceModificationModeType(unit.model),
    ...(unit.generationContract.modeType === 'mixed2video' ? { duration: unit.generationContract.duration } : {}),
    operation: 'source_modification',
    ratio: 'adaptive',
    resolution: '480p',
    generateAudio: true,
    enableSound: true,
    sourcePromptPath: unit.prompt.path,
    imageInputs: images.map(({ absolutePath: _absolutePath, role, ...item }) => item),
    videoInputs: [{ ...sourceVideo, derivedFromArtifactId: unit.sourceVideo.derivedFromArtifactId }],
    audioInputs: [],
    responsibilityMap: unit.mediaResponsibilities,
    executionControlContract: structuredClone(unit.executionControlContract)
  };
  const bound = compileSeedanceMediaBoundPrompt(sourcePrompt, base);
  requireCleanSeedanceExecutionPrompt(bound.text, { bindings: bound.bindings, narrativePerformance: { sourceControlledPerformance: true } });
  return {
    schemaVersion: 1,
    kind: 'source_modification_execution_package',
    status: 'compiled',
    compiledFrom: {
      executionUnitPath: null,
      executionUnitId: unit.id,
      prompt: { path: unit.prompt.path, sha256: promptFile.sha256 },
      sourceFactAnalysis: unit.sourceFactAnalysis,
      segmentContract: unit.segmentContract
    },
    ...base,
    targets: structuredClone(unit.targets),
    outputCore: structuredClone(unit.outputCore),
    audioPlan: structuredClone(unit.audioPlan),
    mediaBindingContractVersion: bound.contractVersion,
    mediaBindings: bound.bindings,
    executionPrompt: bound.text,
    executionPromptSha256: sha256Text(bound.text),
    canvasPreparation: {
      userAuthorizedScope: unit.canvasPreparation.uploadAuthorized
        ? 'upload reviewed video and selected images, create and read back the node only'
        : 'no current segment-specific upload authorization; local package only',
      paidGenerationSubmitted: false,
      userActionAfterReadback: unit.canvasPreparation.uploadAuthorized
        ? 'user reviews the exact LibTV node and clicks Generate themselves if desired'
        : 'obtain current segment-specific upload authorization before any LibTV media upload or node creation'
    },
    submissionBlockers: ['this package may prepare and read back a canvas node but must not submit paid generation']
  };
}

function fingerprintHash(value) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

function assertPackage(value, unitId) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || value.kind !== 'source_modification_execution_package') {
    throw new TypeError('source modification execution package is invalid');
  }
  const modeType = sourceModificationModeType(value.model);
  // Packages locked before the 2.0 route existed carry no modeType; they are 2.5-only.
  if (value.executionUnitId !== unitId || value.operation !== 'source_modification'
    || (value.modeType ?? (value.model === 'Seedance 2.5' ? 'videoEdit2video' : undefined)) !== modeType
    || value.ratio !== 'adaptive' || value.resolution !== '480p' || value.generateAudio !== true || value.enableSound !== true) {
    throw new Error(`source modification package left the locked ${value.model} ${modeType} 480p/audio-enabled surface`);
  }
  if (modeType === 'mixed2video') assertMixedDuration(value.duration, outputCore(value.outputCore));
  if (!Array.isArray(value.imageInputs) || value.imageInputs.length < 1 || value.imageInputs.length > 2
    || !Array.isArray(value.videoInputs) || value.videoInputs.length !== 1 || !Array.isArray(value.audioInputs) || value.audioInputs.length !== 0) {
    throw new Error('source modification package requires one video, one or two images, and no runtime audio');
  }
  if (!Array.isArray(value.mediaBindings) || value.mediaBindings.length !== value.imageInputs.length + 1
    || typeof value.executionPromptPath !== 'string' || !SHA256.test(value.executionPromptSha256 ?? '')) {
    throw new Error('source modification package lacks a complete exact prompt binding');
  }
  outputCore(value.outputCore);
  assertExecutionControlContract(value.executionControlContract);
  return value;
}

function sourceModificationPackagePath(unitId) {
  if (!SAFE_ID.test(unitId ?? '')) throw new Error('source modification canvas supports safe unit IDs only');
  return `prompts/${unitId}/source-modification-package.json`;
}

// Unverified convenience read used only to pick the default model for a CLI
// call; inspectSourceModificationExecutionPackage re-verifies the lock.
export async function sourceModificationPackageModel(root, unitId) {
  return (await readJson(join(resolve(root), sourceModificationPackagePath(unitId)))).model;
}

export async function inspectSourceModificationExecutionPackage(root, unitId, { libtvProjectUuid, nodeName, model } = {}) {
  root = resolve(root);
  const packagePath = sourceModificationPackagePath(unitId);
  const packageFile = await inspectArtifactFile(root, packagePath);
  const state = await readJson(join(root, 'project-state.json'));
  const packageArtifact = state.artifacts?.filter(item => item.type === 'execution_package' && item.path === packagePath && item.sha256 === packageFile.sha256) ?? [];
  if (packageArtifact.length !== 1 || packageArtifact[0].status !== 'locked') throw new Error('source modification package must be exactly one locked execution_package artifact');
  await verifyLockedArtifact(root, packageArtifact[0]);
  const value = assertPackage(JSON.parse(await readFile(packageFile.path, 'utf8')), unitId);
  // The model is fixed when the package is compiled and reviewed; a canvas
  // request may not silently swap it (2.0 and 2.5 use different mode types).
  if (model !== undefined && model !== value.model) {
    throw new Error(`source modification package ${unitId} was compiled for ${value.model}; requested ${model}. Recompile the unit to change models`);
  }
  const mixed = value.modeType === 'mixed2video';
  const [sourcePrompt, executionPrompt] = await Promise.all([
    inspectArtifactFile(root, value.compiledFrom?.prompt?.path),
    inspectArtifactFile(root, value.executionPromptPath)
  ]);
  if (sourcePrompt.sha256 !== value.compiledFrom?.prompt?.sha256 || executionPrompt.sha256 !== value.executionPromptSha256) {
    throw new Error('source modification prompt provenance checksum changed');
  }
  const [sourceText, executionText] = await Promise.all([readFile(sourcePrompt.path, 'utf8'), readFile(executionPrompt.path, 'utf8')]);
  assertSeedanceSourcePromptReferences(sourceText);
  requireCleanSeedanceExecutionPrompt(executionText, { bindings: value.mediaBindings, narrativePerformance: { sourceControlledPerformance: true } });
  const [video] = await Promise.all(value.videoInputs.map(item => lockedInput(root, state, item, 'runtime video')));
  const images = await Promise.all(value.imageInputs.map((item, index) => lockedInput(root, state, item, `runtime image ${index + 1}`)));
  await verifyUnitAuthority(root, state, {
    ...value,
    id: value.executionUnitId,
    sourceFactAnalysis: value.compiledFrom?.sourceFactAnalysis,
    segmentContract: value.compiledFrom?.segmentContract,
    sourceVideo: value.videoInputs[0],
    images: value.imageInputs.map((item, index) => ({
      ...item,
      role: value.targets.face && index === 0 ? 'identity' : 'product'
    })),
    prompt: value.compiledFrom.prompt,
    mediaResponsibilities: value.responsibilityMap
  });
  const contract = mixed ? {
    provider: 'libtv', transport: 'official_cli', projectUuid: libtvProjectUuid, nodeName,
    model: value.model, modeType: 'mixed2video',
    request: { ratio: 'adaptive', duration: value.duration, resolution: '480p', enableSound: true, count: 1, searchEnabled: 0, autoCompliance: true }
  } : {
    provider: 'libtv', transport: 'official_cli', projectUuid: libtvProjectUuid, nodeName,
    model: value.model, modeType: 'videoEdit2video',
    request: { ratio_auto: 'adaptive', duration_auto: 0, resolution: '480p', enableSound: true, count: 1, searchEnabled: 0, autoCompliance: true }
  };
  const fingerprint = {
    executionUnitId: unitId,
    generationContract: contract,
    executionControlContract: structuredClone(value.executionControlContract),
    packagePath,
    packageSha256: packageFile.sha256,
    sourcePromptPath: value.compiledFrom.prompt.path,
    sourcePromptSha256: sourcePrompt.sha256,
    executionPromptPath: value.executionPromptPath,
    executionPromptSha256: value.executionPromptSha256,
    targets: structuredClone(value.targets),
    outputCore: structuredClone(value.outputCore),
    inputMedia: {
      images: images.map(({ id, path, sha256 }) => ({ id, path, sha256 })),
      videos: [{ id: video.id, path: video.path, sha256: video.sha256 }],
      audio: []
    },
    preservedAudio: structuredClone(value.audioPlan)
  };
  fingerprint.sha256 = fingerprintHash(fingerprint);
  return {
    value,
    fingerprint,
    input: {
      prompt: executionText.trim(),
      duration: mixed ? value.duration : (value.outputCore.transportFrameEndExclusive - value.outputCore.transportFrameStartInclusive) / TRANSPORT_FPS,
      ratio: 'adaptive', resolution: '480p', generateAudio: true, enableSound: true,
      imageInputs: images.map(item => item.absolutePath), videoInputs: [video.absolutePath], audioInputs: []
    },
    plan: {
      executionUnitId: unitId, executor: 'libtv', mutatesLibTv: false, requiresPaidApproval: true,
      resolution: '480p', generationContract: contract, outputCore: structuredClone(value.outputCore)
    }
  };
}
