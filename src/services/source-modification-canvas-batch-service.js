import { randomUUID } from 'node:crypto';
import { join, resolve } from 'node:path';
import { runProcess } from '../adapters/process-runner.js';
import { assertLibTvUploadMediaContract, verifyPreparedLibTvNode } from './libtv-video-generation-service.js';
import { inspectSourceModificationExecutionPackage, sourceModificationModeType } from './source-modification-execution-service.js';
import { readJson, writeJsonAtomic } from '../storage/json-store.js';

const PROJECT_UUID = /^[a-f0-9]{32}$/;
const DEFAULT_UNIT_IDS = Object.freeze([
  'segment-001-unit-001', 'segment-001-unit-002', 'segment-001-unit-003', 'segment-001-unit-004'
]);

function requireSafeNodeName(value) {
  if (!/^[A-Za-z0-9._-]+$/.test(value ?? '')) throw new Error('LibTV node name must use safe characters');
  return value;
}

function bindPrompt(prompt, imageNames, videoName) {
  let result = prompt;
  imageNames.forEach((name, index) => {
    const tag = `@图${index + 1}`;
    if (!result.includes(tag)) throw new Error(`compiled prompt does not reference ${tag}`);
    result = result.replaceAll(tag, `{{Node "${name}"}}`);
  });
  if (!result.includes('@视频1')) throw new Error('compiled prompt does not reference @视频1');
  result = result.replaceAll('@视频1', `{{Node "${videoName}"}}`);
  if (/@(?:图|视频|音频)\s*[1-9][0-9]*/u.test(result)) throw new Error('compiled prompt has an unresolved positional media reference');
  return result;
}

function uploadCommand(projectUuid, source) {
  return ['upload', source.name, '-p', projectUuid, '-t', source.type, '--resource', source.path];
}

function createCommand(projectUuid, nodeName, canvasPrompt, upstream, contract) {
  const modeSettings = contract.modeType === 'mixed2video'
    ? ['-s', `ratio=${contract.request.ratio}`, '-s', `duration=${contract.request.duration}`]
    : ['-s', 'ratio_auto=adaptive', '-s', 'duration_auto=0'];
  return [
    'node', '-p', projectUuid, 'create', nodeName, '-t', 'video',
    '-s', `model=${contract.model}`, '-s', `modeType=${contract.modeType}`, '-s', 'count=1',
    ...modeSettings, '-s', 'enableSound=on',
    '-s', 'resolution=480p', '-s', 'search_enabled=0', '-s', 'autoCompliance=1',
    '--prompt', canvasPrompt,
    ...upstream.flatMap(name => ['--left', name])
  ];
}

async function invokeJson(runner, args, root, commands) {
  const result = await runner('libtv', args, { cwd: root, shell: false });
  commands.push({ executable: 'libtv', args: [...args], exitCode: result.code });
  if (result.code !== 0) throw new Error(`LibTV ${args[0]} failed with exit code ${Number.isInteger(result.code) ? result.code : 'unknown'}`);
  try { return JSON.parse(result.stdout); } catch { throw new Error(`LibTV ${args[0]} returned invalid JSON`); }
}

/**
 * Builds a small batch of independently editable video nodes while uploading
 * each shared replacement image only once.  The legacy KOC lane has four
 * units, but a source-aligned segment may legitimately contain one to eight
 * fact rows; do not merge or discard a row merely to fit the old batch size.
 */
export async function buildSourceModificationCanvasBatch(root, { projectUuid, nodeNames, unitIds = DEFAULT_UNIT_IDS, model } = {}) {
  root = resolve(root);
  if (!PROJECT_UUID.test(projectUuid ?? '')) throw new Error('LibTV project UUID must be 32 lowercase hexadecimal characters');
  if (!nodeNames || typeof nodeNames !== 'object') throw new TypeError('nodeNames are required');
  const identity = { id: 'identity-reference-face-closeup-001', name: 's001-face', type: 'image' };
  const product = { id: 'product-reference-reviewed-001', name: 's001-product', type: 'image' };
  const inspected = [];
  if (!Array.isArray(unitIds) || unitIds.length < 1 || unitIds.length > 8 || new Set(unitIds).size !== unitIds.length) {
    throw new Error('source modification canvas needs one to eight unique execution units');
  }
  for (const unitId of unitIds) {
    const nodeName = requireSafeNodeName(nodeNames[unitId]);
    const value = await inspectSourceModificationExecutionPackage(root, unitId, { libtvProjectUuid: projectUuid, nodeName, model });
    const contract = value.fingerprint.generationContract;
    if (contract.request.enableSound !== true || value.input.generateAudio !== true
      || value.input.audioInputs.length !== 0 || value.input.resolution !== '480p'
      || contract.modeType !== sourceModificationModeType(contract.model)) {
      throw new Error(`${unitId} is not a reviewed audio-enabled 480p source modification package`);
    }
    inspected.push({ unitId, nodeName, value });
  }
  // One batch is one model: each unit keeps the model it was compiled and reviewed with.
  const batchModel = inspected[0].value.fingerprint.generationContract.model;
  const mixedModel = inspected.find(item => item.value.fingerprint.generationContract.model !== batchModel);
  if (mixedModel) throw new Error(`source modification batch mixes ${batchModel} with ${mixedModel.value.fingerprint.generationContract.model}; prepare each model separately`);
  const identityOwner = inspected.find(item => item.value.fingerprint.inputMedia.images.some(image => image.id === identity.id));
  const identityInput = identityOwner?.value.fingerprint.inputMedia.images.find(item => item.id === identity.id);
  const productOwner = inspected.find(item => item.value.fingerprint.inputMedia.images.some(image => image.id === product.id));
  const productInput = productOwner?.value.fingerprint.inputMedia.images.find(item => item.id === product.id);
  const sharedImages = [
    ...(identityInput ? [{
      ...identity,
      path: identityOwner.value.input.imageInputs[identityOwner.value.fingerprint.inputMedia.images.findIndex(image => image.id === identity.id)],
      sha256: identityInput.sha256
    }] : []),
    ...(productInput ? [{
      ...product,
      path: productOwner.value.input.imageInputs[productOwner.value.fingerprint.inputMedia.images.findIndex(image => image.id === product.id)],
      sha256: productInput.sha256
    }] : [])
  ];
  const plannedNodes = inspected.map(({ unitId, nodeName, value }) => {
    const images = value.fingerprint.inputMedia.images;
    const expectedImageIds = [
      ...(value.value.targets.face ? [identity.id] : []),
      ...(value.value.targets.product ? [product.id] : [])
    ];
    if (JSON.stringify(images.map(image => image.id)) !== JSON.stringify(expectedImageIds)) {
      throw new Error(`${unitId} has a different image order than its locked package`);
    }
    const video = value.fingerprint.inputMedia.videos[0];
    const videoName = requireSafeNodeName(value.value.videoInputs[0]?.canvasNodeName
      ?? `s001-${value.value.sourceFactRowId.slice(-3)}-control`);
    const imageNames = images.map(item => item.id === identity.id ? identity.name : product.name);
    const mediaUploads = [
      ...images.map((item, index) => ({ name: imageNames[index], type: 'image', path: value.input.imageInputs[index], sourceMediaId: item.id, sourceMediaSha256: item.sha256 })),
      { name: videoName, type: 'video', path: value.input.videoInputs[0], sourceMediaId: video.id, sourceMediaSha256: video.sha256 }
    ];
    const canvasPrompt = bindPrompt(value.input.prompt, imageNames, videoName);
    const plan = {
      projectUuid, nodeName, model: batchModel, modeType: value.fingerprint.generationContract.modeType, canvasPrompt,
      mediaUploads, fingerprint: value.fingerprint,
      createCommand: createCommand(projectUuid, nodeName, canvasPrompt, mediaUploads.map(item => item.name), value.fingerprint.generationContract)
    };
    if (plan.createCommand.includes('--run')) throw new Error('source modification batch must never include a generation command');
    return { unitId, nodeName, value, plan, videoUpload: mediaUploads.at(-1) };
  });
  const uniqueVideos = plannedNodes.map(item => item.videoUpload);
  const preflightMedia = [...sharedImages, ...uniqueVideos];
  if (new Set(preflightMedia.map(item => item.name)).size !== preflightMedia.length) {
    throw new Error('source modification canvas media names must be unique');
  }
  return {
    kind: 'source_modification_canvas_batch_v1', projectUuid, model: batchModel,
    sharedUploads: sharedImages, nodes: plannedNodes, preflightMedia,
    paidGenerationTriggered: false,
    action: `upload ${preflightMedia.length} approved sources, create ${plannedNodes.length} video nodes, and read every node back`
  };
}

export async function prepareSourceModificationCanvasBatch(root, input, options = {}) {
  root = resolve(root);
  const runner = options.runner ?? runProcess;
  // Keep the original all-or-nothing switch readable for historical runs,
  // while allowing a corrected control set to reuse only the two unchanged
  // replacement images.
  const reuseExistingImages = options.reuseExistingImages === true || options.reuseExistingSources === true;
  const reuseExistingControls = options.reuseExistingControls === true || options.reuseExistingSources === true;
  const batch = await buildSourceModificationCanvasBatch(root, input);
  const runId = options.runId ?? `source-modification-canvas-prep-${randomUUID()}`;
  const runPath = join(root, 'runs', `${encodeURIComponent(runId)}.json`);
  const commands = [];
  const startedAt = new Date().toISOString();
  await writeJsonAtomic(runPath, {
    id: runId, kind: 'source_modification_canvas_batch_preparation_v1', status: 'PREPARING',
    projectUuid: batch.projectUuid, model: batch.model, sourceCount: batch.preflightMedia.length,
    nodeNames: batch.nodes.map(item => item.nodeName), commands, paidGenerationTriggered: false,
    reusedSourceNames: [
      ...(reuseExistingImages ? batch.sharedUploads.map(item => item.name) : []),
      ...(reuseExistingControls ? batch.nodes.map(item => item.videoUpload.name) : [])
    ],
    createdAt: startedAt, updatedAt: startedAt
  });
  try {
    await assertLibTvUploadMediaContract(batch.preflightMedia, { probeRunner: options.probeRunner ?? runProcess, root, model: batch.model });
    if (!reuseExistingImages) {
      for (const source of batch.sharedUploads) await invokeJson(runner, uploadCommand(batch.projectUuid, source), root, commands);
    }
    if (!reuseExistingControls) {
      for (const node of batch.nodes) await invokeJson(runner, uploadCommand(batch.projectUuid, node.videoUpload), root, commands);
    }
    const results = [];
    for (const node of batch.nodes) {
      const created = await invokeJson(runner, node.plan.createCommand, root, commands);
      const nodeKey = created?.nodeKey ?? created?.newNodeKey;
      if (typeof nodeKey !== 'string' || nodeKey.trim() === '') throw new Error(`${node.unitId} canvas creation returned no nodeKey`);
      const verification = await verifyPreparedLibTvNode({ runner, root, commands, plan: node.plan, nodeKey });
      if (verification.diffs.length > 0) {
        throw Object.assign(new Error(`${node.unitId} LibTV node readback differs: ${verification.diffs.join('；')}`), { verificationDiffs: verification.diffs });
      }
      results.push({ executionUnitId: node.unitId, nodeName: node.nodeName, nodeKey, fingerprintSha256: node.value.fingerprint.sha256, verification: { diffs: [], snapshot: verification.snapshot } });
    }
    const completedAt = new Date().toISOString();
    const run = { ...(await readJson(runPath)), status: 'READY_FOR_USER_CANVAS_GENERATION', commands, results, paidGenerationTriggered: false, completedAt, updatedAt: completedAt };
    await writeJsonAtomic(runPath, run);
    return { ...batch, run, paidGenerationTriggered: false, requiresUserCanvasGeneration: true };
  } catch (error) {
    await writeJsonAtomic(runPath, {
      ...(await readJson(runPath)), status: 'CANVAS_PREPARATION_FAILED', commands,
      errorMessage: error.message, verificationDiffs: error.verificationDiffs ?? null,
      uploadContractViolations: error.uploadContractViolations ?? null, paidGenerationTriggered: false, updatedAt: new Date().toISOString()
    });
    throw error;
  }
}
