import { readFile, mkdir, readdir, lstat, writeFile } from 'node:fs/promises';
import { join, resolve, relative, isAbsolute } from 'node:path';
import { createHash } from 'node:crypto';
import { randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { LibTvImageContextAdapter } from '../adapters/libtv-image-context-adapter.js';
import { inspectImageContext, claimImageContext, recordImageContextResult, buildImageContextHandoff } from './image-context-service.js';
import { writeJsonAtomic } from '../storage/json-store.js';

const sha = text => createHash('sha256').update(text).digest('hex');
const exec = promisify(execFile);
const safeId = id => typeof id === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/.test(id);

async function inside(root, path, { directory = false } = {}) {
  if (isAbsolute(path) || path.includes('\\') || path.split('/').some(p => !p || p === '.' || p === '..')) throw new Error('image executor path must be project-relative');
  let current = root;
  const parts = path.split('/');
  for (let i = 0; i < parts.length; i++) {
    current = join(current, parts[i]);
    try { if ((await lstat(current)).isSymbolicLink()) throw new Error('image executor rejects symlinks'); }
    catch (error) {
      if (error.code !== 'ENOENT') throw error;
      if (i < parts.length - 1 || directory) await mkdir(current);
    }
  }
  return current;
}

function nodeKey(result) {
  const id = result?.nodeKey;
  if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,160}$/.test(id)) throw new Error('official CLI result has no unambiguous nodeKey');
  return id;
}

function hasGenerationEvidence(data) {
  return Boolean(data?.url?.length || data?.taskId || data?.task?.taskId
    || data?.taskInfo?.taskId || data?.taskInfo?.taskUuid || data?.taskInfo?.status
    || data?.taskInfo?.taskStatus || data?.taskInfo?.loading === true || data?.loading === true);
}

async function downloadedFiles(directory) {
  return (await readdir(directory, { withFileTypes: true }))
    .filter(entry => entry.isFile() && !entry.name.startsWith('._')).map(entry => entry.name);
}

export async function validateDownloadedImage(path) {
  const info = await lstat(path);
  if (!info.isFile() || info.size === 0 || info.isSymbolicLink()) throw new Error('downloaded image is empty or not a regular file');
  try { await exec('ffmpeg', ['-v', 'error', '-xerror', '-i', path, '-frames:v', '1', '-f', 'null', '-'], { timeout: 30_000, maxBuffer: 4096 }); }
  catch { throw new Error('downloaded image could not be completely decoded'); }
}

export function verifyLibTvImageNode(result, record, inputs, { allowDraftMode = false } = {}) {
  const p = result?.data?.params;
  const expected = record.manifest.parameters;
  if (result.nodeType !== 'image' || !p || sha(p.prompt ?? '') !== record.manifest.promptSha256
    || p.model !== record.manifest.model || p.count !== 1
    || p.settings?.quality !== expected.quality || p.settings?.ratio !== expected.ratio
    || (!allowDraftMode && p.modeType !== (inputs.length ? 'image2image' : 'text2image'))) throw new Error('LibTV node does not match image context fingerprint');
  if (expected.count !== 1 || record.manifest.autoRetry !== false || record.manifest.contextPolicy?.transport !== 'libtv-node-references') throw new Error('LibTV image task policy mismatch');
  if (inputs.length !== record.manifest.inputBindings.length) throw new Error('LibTV reference count mismatch');
  if (inputs.length && JSON.stringify(p.imageListOrder) !== JSON.stringify(inputs)) throw new Error('LibTV reference image order changed; Image roles would no longer match');
  return true;
}

async function verifyPlan(root, record) {
  const path = await inside(root, record.manifest.parameters.planPath);
  const plan = JSON.parse(await readFile(path, 'utf8'));
  const request = plan.requests?.find(r => r.atomicAssetId === record.id);
  if (!request || request.lint?.decision !== 'PASS' || request.count !== 1 || request.autoRetry !== false
    || sha(request.prompt) !== record.manifest.promptSha256 || request.promptSha256 !== record.manifest.promptSha256
    || !request.skillsApplied?.includes('gpt-image-2-style-library') || !request.skillsApplied.includes('seedance-characters')) throw new Error('missing matching compiled image prompt plan and lint PASS');
  const declared = request.inputBindings.map(b => [b.path, b.sha256]);
  const actual = record.manifest.inputBindings.map(b => [b.path, b.sha256]);
  if (JSON.stringify(declared) !== JSON.stringify(actual)) throw new Error('compiled image inputs do not match image context');
}

async function verifyEdges(client, prepared) {
  const graph = await client.graph({ canvasUuid: prepared.canvasUuid });
  if (!Array.isArray(graph.edges)) throw new Error('canvas edge readback missing');
  const inputs = graph.edges.filter(e => (e.target ?? e.targetNodeKey ?? e.to) === prepared.nodeId)
    .map(e => e.source ?? e.sourceNodeKey ?? e.from).sort();
  if (JSON.stringify(inputs) !== JSON.stringify([...prepared.inputs].sort())) throw new Error('LibTV input edges changed or cannot be verified');
  await Promise.all(prepared.inputs.map(async (id, index) => {
    const source = await client.inspect({ canvasUuid: prepared.canvasUuid, nodeId: id });
    if (!source.data?.url?.length || sha(JSON.stringify(source.data.url)) !== prepared.inputContentHashes?.[index]) throw new Error('LibTV reference node content changed; do not submit');
  }));
}

export async function writeImagePilotJournal(root, ids, { threadId } = {}) {
  const tasks = [];
  for (const id of ids) {
    if (!safeId(id)) throw new Error('invalid journal id');
    try {
      const record = await inspectImageContext(root, id, { verify: false });
      tasks.push(Object.fromEntries(['id', 'kind', 'status', 'stage', 'updatedAt', 'lastProgressAt', 'lastObservedAt', 'taskId', 'nodeId', 'threadId'].filter(k => record[k] !== undefined).map(k => [k, record[k]])));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      tasks.push({ id, kind: 'image', status: 'PLANNED' });
    }
  }
  const path = await inside(root, 'work/media-monitor/pilot-journal.json');
  await writeJsonAtomic(path, { schemaVersion: 1, ...(threadId ? { threadId } : {}), tasks });
}

export async function prepareLibTvImageContext(rootValue, id, { adapter, existingNodeReceipt } = {}) {
  const root = resolve(rootValue);
  const record = await inspectImageContext(root, id);
  await verifyPlan(root, record);
  if (record.status !== 'PLANNED' || record.submitCount !== 0) throw new Error('image job already claimed; inspect original task, never prepare a replacement');
  const params = record.manifest.parameters;
  if (!/^[A-Za-z0-9_-]{16,80}$/.test(params.canvasUuid ?? '') || typeof params.watermark !== 'boolean') throw new Error('explicit canvas and watermark policy required');
  const client = adapter ?? new LibTvImageContextAdapter({ cwd: root });
  const preparedPath = await inside(root, `work/image-context/${id}-libtv.json`);
  try {
    const existing = JSON.parse(await readFile(preparedPath, 'utf8'));
    if (existing.fingerprint !== record.fingerprint) throw new Error('prepared node fingerprint changed');
    verifyLibTvImageNode(await client.inspect({ canvasUuid: params.canvasUuid, nodeId: existing.nodeId }), record, existing.inputs);
    await verifyEdges(client, existing);
    return existing;
  } catch (error) { if (error.code !== 'ENOENT') throw error; }
  const inputs = [], inputContentHashes = [];
  for (const binding of record.manifest.inputBindings) {
    const receiptPath = await inside(root, `work/image-context/${id}-upload-${binding.id}.json`);
    let receipt;
    try {
      receipt = JSON.parse(await readFile(receiptPath, 'utf8'));
      if (receipt.fingerprint !== record.fingerprint || receipt.inputSha256 !== binding.sha256) throw new Error('upload receipt fingerprint changed');
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      const uploaded = await client.upload({ canvasUuid: params.canvasUuid, name: `${id}-${binding.id}`, path: join(root, binding.path) });
      const urls = uploaded.data?.url ?? (typeof uploaded.cdnUrl === 'string' ? [uploaded.cdnUrl] : []);
      if (!urls.length) throw new Error('uploaded image content receipt missing');
      receipt = { fingerprint: record.fingerprint, inputSha256: binding.sha256, nodeId: nodeKey(uploaded), contentHash: sha(JSON.stringify(urls)) };
      await writeJsonAtomic(receiptPath, receipt);
    }
    inputs.push(receipt.nodeId);
    inputContentHashes.push(receipt.contentHash);
  }
  let created = existingNodeReceipt;
  if (!created) {
    const graph = await client.graph({ canvasUuid: params.canvasUuid });
    const drafts = (graph.nodes ?? []).filter(node => node.name === id);
    if (drafts.length > 1) throw new Error('multiple candidate nodes with identical name require inspection');
    if (drafts.length === 1) {
      const draft = await client.inspect({ canvasUuid: params.canvasUuid, nodeId: drafts[0].id });
      verifyLibTvImageNode(draft, record, inputs, { allowDraftMode: true });
      if (hasGenerationEvidence(draft.data)) throw new Error('existing candidate has generation evidence; reconcile without resubmitting');
      if (draft.data.params.modeType !== (inputs.length ? 'image2image' : 'text2image')) {
        await client.bindDraft({ canvasUuid: params.canvasUuid, nodeId: drafts[0].id, inputs });
      }
      created = draft;
    } else created = await client.create({ ...params, name: id, model: record.manifest.model,
      prompt: await readFile(join(root, record.manifest.promptPath), 'utf8'), inputs });
  }
  // Mutation receipts may omit normalized fields. Verify the persisted node,
  // rather than treating a successful write receipt as an execution readback.
  const readback = await client.inspect({ canvasUuid: params.canvasUuid, nodeId: created?.nodeKey ?? id });
  verifyLibTvImageNode(readback, record, inputs);
  const prepared = { schemaVersion: 1, id, fingerprint: record.fingerprint, canvasUuid: params.canvasUuid,
    nodeId: nodeKey(readback), inputs, inputContentHashes, preparedAt: new Date().toISOString(), generationSubmitted: false };
  await writeJsonAtomic(preparedPath, prepared);
  await verifyEdges(client, prepared);
  return prepared;
}

export async function executeLibTvImageContext(rootValue, id, { adapter, threadId, journalIds = [id], allowPaidImage = false, onStage = async () => {} } = {}) {
  if (allowPaidImage !== true) throw new Error('explicit paid image execution flag required');
  const root = resolve(rootValue);
  let record = await inspectImageContext(root, id);
  await verifyPlan(root, record);
  if (record.status !== 'PLANNED' || record.submitCount !== 0 || record.taskId) throw new Error('submission consumed or uncertain: no automatic retry');
  const prepared = JSON.parse(await readFile(await inside(root, `work/image-context/${id}-libtv.json`), 'utf8'));
  if (prepared.id !== id || prepared.fingerprint !== record.fingerprint || prepared.canvasUuid !== record.manifest.parameters.canvasUuid) throw new Error('prepared image fingerprint mismatch');
  const client = adapter ?? new LibTvImageContextAdapter({ cwd: root });
  const snapshot = await client.inspect({ canvasUuid: prepared.canvasUuid, nodeId: prepared.nodeId });
  verifyLibTvImageNode(snapshot, record, prepared.inputs);
  await verifyEdges(client, prepared);
  // Refuse rerun when a user generated or otherwise populated the prepared node.
  if (hasGenerationEvidence(snapshot.data)) throw new Error('node has platform output or task evidence; reconcile it instead of submitting');
  const outputDir = await inside(root, `work/image-context/downloads/${id}`, { directory: true });
  if ((await downloadedFiles(outputDir)).length) throw new Error('image download directory is not empty; inspect existing output');
  const fingerprint = record.fingerprint;
  record = await claimImageContext(root, id, { fingerprint });
  const update = async changes => {
    record = await recordImageContextResult(root, id, { fingerprint, ...(threadId ? { threadId } : {}), ...changes });
    await writeImagePilotJournal(root, journalIds, { threadId });
    await onStage({ id, status: record.status, stage: record.stage, submitCount: record.submitCount });
  };
  await update({ status: 'SUBMITTING', nodeId: prepared.nodeId, stage: 'official_cli_submission' });
  const startedAt = Date.now();
  await writeJsonAtomic(await inside(root, `work/image-context/${id}-start.json`), { id, startedAt: new Date(startedAt).toISOString(), nodeId: prepared.nodeId });
  try {
    const result = await client.run({ canvasUuid: prepared.canvasUuid, nodeId: prepared.nodeId,
      onProgress: async observation => update({ status: 'RUNNING', taskId: observation.taskId,
        stage: `platform_${observation.state}`, lastObservedAt: observation.observedAt }) });
    // A CLI success without image content is uncertain, never an invitation to retry.
    const terminal = result.data?.url?.length ? result : await client.inspect({ canvasUuid: prepared.canvasUuid, nodeId: prepared.nodeId });
    if (!terminal.data?.url?.length) throw new Error('no generated image on original node');
    await update({ status: 'RUNNING', stage: 'platform_output_ready', nodeId: prepared.nodeId,
      ...(result.taskId ? { taskId: String(result.taskId) } : {}), lastObservedAt: new Date().toISOString() });
    await client.download({ canvasUuid: prepared.canvasUuid, nodeId: prepared.nodeId, out: outputDir, watermark: record.manifest.parameters.watermark });
    const files = await downloadedFiles(outputDir);
    const images = files.filter(name => /\.(png|jpe?g|webp)$/i.test(name));
    if (images.length !== 1 || files.length !== 1) throw new Error('download did not yield exactly one image');
    const outputPath = await inside(root, `work/image-context/downloads/${id}/${images[0]}`);
    await validateDownloadedImage(outputPath);
    const output = { path: relative(root, outputPath).split('\\').join('/'), sha256: sha(await readFile(outputPath)) };
    await update({ status: 'GENERATED', stage: 'downloaded_pending_visual_review', output,
      review: { status: 'PENDING', sha256: output.sha256, summary: 'Platform output downloaded; visual inspection has not yet passed.' },
      nextStep: 'Inspect full image and face detail. Do not regenerate automatically or register as a locked video input.' });
    const handoff = await buildImageContextHandoff(root, id);
    await writeFile(await inside(root, `work/image-context/${id}-handoff.md`), handoff.text, { flag: 'wx', mode: 0o600 });
    await writeJsonAtomic(await inside(root, `work/image-context/${id}-timing.json`), {
      id, generationAndDownloadMs: Date.now() - startedAt, submissions: 1, automaticPaidRetries: 0,
      originalInputBytes: record.budget.sourceImageBytes, mainThreadInlineInputBytes: 0,
      scope: 'official_cli_start_to_download_complete_not_full_project_duration', actualBilledCredits: null });
    return { id, status: record.status, nodeId: prepared.nodeId, output, handoffBytes: handoff.bytes, submissions: 1, automaticPaidRetries: 0 };
  } catch (error) {
    const diagnostic = String(error?.message ?? 'unknown execution interruption')
      .replace(/https?:\/\/[^\s"<>]+/g, '<URL>')
      .replace(/(?:authorization|cookie|token|secret|password)[^\r\n]*/gi, '<REDACTED_LINE>')
      .replace(/[A-Za-z0-9+/_=-]{80,}/g, '<LONG_VALUE>').slice(0, 2048);
    await writeJsonAtomic(await inside(root, `work/image-context/${id}-failure-${randomUUID()}.json`), {
      schemaVersion: 1, id, fingerprint, nodeId: prepared.nodeId, observedAt: new Date().toISOString(),
      stage: record.stage, diagnostic, automaticPaidRetry: false, originalOutputPreserved: true
    });
    if (['GENERATED', 'SUCCEEDED'].includes(record.status)) throw new Error(`image ${id} is generated; only post-generation bookkeeping needs repair, never resubmit`);
    await update({ status: 'UNKNOWN', stage: 'inspect_original_node', nextStep: 'CLI result or download uncertain. Read original canvas node; never create a replacement task.' });
    // This is a read/download of the original node, not a paid generation retry.
    try { return await reconcileLibTvImageContext(root, id, { adapter: client, threadId, journalIds }); } catch {}
    throw new Error(`image ${id} requires reconciliation of its original node; automatic retry is disabled`);
  }
}

// Recovery is deliberately a different operation with no call to adapter.run.
// It can only read the original node and download its existing single image.
export async function reconcileLibTvImageContext(rootValue, id, { adapter, threadId, journalIds = [id] } = {}) {
  const root = resolve(rootValue);
  let record = await inspectImageContext(root, id);
  if (!['UNKNOWN', 'RUNNING', 'GENERATED'].includes(record.status) || record.submitCount !== 1 || !record.nodeId) throw new Error('reconciliation requires an original claimed node');
  const client = adapter ?? new LibTvImageContextAdapter({ cwd: root });
  const canvasUuid = record.manifest.parameters.canvasUuid;
  const terminal = await client.inspect({ canvasUuid, nodeId: record.nodeId });
  if (!terminal.data?.url?.length) throw new Error('original node has no completed output; preserve state and inspect later, never resubmit');
  const originalTaskId = terminal.data.taskInfo?.taskId ?? terminal.data.taskId;
  if (record.taskId && originalTaskId && String(originalTaskId) !== record.taskId) throw new Error('platform task identity changed; manual reconciliation required');
  let outputDir = await inside(root, `work/image-context/downloads/${id}`, { directory: true });
  let files = await downloadedFiles(outputDir);
  let complete = false;
  if (files.length === 1 && /\.(png|jpe?g|webp)$/i.test(files[0])) {
    try { await validateDownloadedImage(join(outputDir, files[0])); complete = true; } catch {}
  }
  if (!complete) {
    // Preserve partial downloads, and use a fresh directory for safe recovery.
    outputDir = await inside(root, `work/image-context/downloads/${id}/recovery-${randomUUID()}`, { directory: true });
    await client.download({ canvasUuid, nodeId: record.nodeId, out: outputDir, watermark: record.manifest.parameters.watermark });
    files = await downloadedFiles(outputDir);
  }
  if (files.length !== 1 || !/\.(png|jpe?g|webp)$/i.test(files[0])) throw new Error('original output directory requires inspection');
  const absolute = await inside(root, relative(root, join(outputDir, files[0])).split('\\').join('/'));
  await validateDownloadedImage(absolute);
  const output = { path: relative(root, absolute).split('\\').join('/'), sha256: sha(await readFile(absolute)) };
  record = await recordImageContextResult(root, id, { fingerprint: record.fingerprint, status: 'GENERATED', stage: 'reconciled_original_output',
    ...(threadId ? { threadId } : {}), output, ...(originalTaskId ? { taskId: String(originalTaskId) } : {}),
    review: record.review?.sha256 === output.sha256 ? record.review
      : { status: 'PENDING', sha256: output.sha256, summary: 'Original platform output recovered without generation or paid retry; visual review pending.' },
    lastObservedAt: new Date().toISOString(), nextStep: 'Review original image; never resubmit this consumed task.' });
  await writeImagePilotJournal(root, journalIds, { threadId });
  const handoff = await buildImageContextHandoff(root, id);
  const handoffPath = await inside(root, `work/image-context/${id}-handoff.md`);
  try { await writeFile(handoffPath, handoff.text, { flag: 'wx', mode: 0o600 }); }
  catch (error) { if (error.code !== 'EEXIST') throw error; }
  const timingPath = await inside(root, `work/image-context/${id}-timing.json`);
  try { await readFile(timingPath, 'utf8'); }
  catch (error) {
    if (error.code !== 'ENOENT') throw error;
    let startedAt = null;
    try { startedAt = JSON.parse(await readFile(await inside(root, `work/image-context/${id}-start.json`), 'utf8')).startedAt; }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
    await writeJsonAtomic(timingPath, { id, executionStartedAt: startedAt, generatedRecordedAt: record.updatedAt,
      observedStartToReconciliationMs: startedAt ? Date.parse(record.updatedAt) - Date.parse(startedAt) : null,
      scope: 'original_cli_submission_through_safe_output_reconciliation_not_provider_compute_time',
      originalInputBytes: record.budget.sourceImageBytes, mainThreadInlineInputBytes: 0,
      submissions: 1, automaticPaidRetries: 0, actualBilledCredits: null });
  }
  return { id, status: record.status, output, nodeId: record.nodeId, submissions: 1, reconciliationOnly: true, automaticPaidRetries: 0 };
}
