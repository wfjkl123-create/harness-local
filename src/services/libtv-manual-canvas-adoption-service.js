import { randomUUID } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { readJson } from '../storage/json-store.js';
import { withProjectLock } from '../storage/project-lock.js';
import { commitJsonTransaction, recoverJsonTransactions } from '../storage/transaction-journal.js';
import { inspectArtifactFile } from './artifact-file-service.js';

// Adopts a generation the user started by hand in the LibTV web canvas on a
// node this Harness already prepared and verified.  It records provenance
// only: it never submits, retries, restores or consumes a paid approval, and it
// refuses unless official CLI readback, the prepared node snapshot, the locked
// prompt/package/media bytes and the locked human-reviewed video all agree.
const KIND = 'libtv_manual_canvas_generation_adoption_v1';
const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,191}$/;
const TASK_ID = /^\d{6,64}$/;
const NODE_KEY = /^(?:v-[A-Za-z0-9_-]{6,64}|[a-f0-9-]{36})$/i;
const SHA = /^[a-f0-9]{64}$/;
// count lives on params, not settings, in web-edited readbacks; it is checked separately.
const SETTINGS = ['ratio', 'resolution', 'duration', 'enableSound'];

function ensure(condition, message) {
  if (!condition) throw new Error(`manual canvas adoption: ${message}`);
}

function text(value, field) {
  ensure(typeof value === 'string' && value.trim() !== '', `${field} is required`);
  return value.trim();
}

async function boundJson(root, binding, field) {
  ensure(binding && typeof binding.path === 'string' && SHA.test(binding.sha256 ?? ''), `${field} must be a checksum-bound project file`);
  const file = await inspectArtifactFile(root, binding.path);
  ensure(file.sha256 === binding.sha256, `${field} SHA mismatch`);
  return { path: binding.path, sha256: file.sha256, value: await readJson(file.path) };
}

async function fileSha(root, path, field) {
  ensure(typeof path === 'string' && path !== '', `${field} path is required`);
  return (await inspectArtifactFile(root, path)).sha256;
}

// Canvas prompts reference media either by preparation label or, after the
// web editor rewrites them, by node ID.  Both are mapped back to the locked
// execution prompt's positional @图N tokens before an exact comparison.
export function normalizeCanvasPrompt(prompt, imageListOrder, labelsByNodeId = {}) {
  const position = new Map(imageListOrder.map((nodeId, index) => [nodeId, index + 1]));
  const byLabel = new Map(Object.entries(labelsByNodeId).map(([nodeId, label]) => [label, position.get(nodeId)]));
  return prompt.replace(/\{\{Node\s+"?([^"}\s]+)"?\s*\}\}[ \t]*/g, (match, ref) => {
    const index = position.get(ref) ?? byLabel.get(ref);
    ensure(Number.isInteger(index), `canvas prompt references unbound media ${ref}`);
    return `@图${index}`;
  }).replace(/\r\n/g, '\n').trim();
}

function sameSettings(snapshot, readback) {
  return SETTINGS.every(key => String(snapshot?.[key]) === String(readback?.[key]));
}

async function runFiles(root) {
  const entries = await readdir(join(root, 'runs'), { withFileTypes: true }).catch(error => error.code === 'ENOENT' ? [] : Promise.reject(error));
  const runs = [];
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith('.json') || entry.name.startsWith('._')) continue;
    runs.push({ name: entry.name, value: await readJson(join(root, 'runs', entry.name)) });
  }
  return runs;
}

export async function adoptLibTvManualCanvasGeneration(root, input, options = {}) {
  ensure(input && typeof input === 'object' && input.kind === KIND, `input kind must be ${KIND}`);
  const segmentId = text(input.segmentId, 'segmentId');
  ensure(SAFE_ID.test(segmentId), 'segmentId is unsafe');
  ensure(SAFE_ID.test(input.canvasPreparationRunId ?? ''), 'canvasPreparationRunId is unsafe');
  ensure(SAFE_ID.test(input.videoArtifactId ?? ''), 'videoArtifactId is unsafe');
  ensure(TASK_ID.test(input.taskId ?? ''), 'taskId must be the numeric platform task ID');
  const human = input.humanConfirmation;
  ensure(human?.actor === 'human' && typeof human.userStatement === 'string' && human.userStatement.trim(),
    'humanConfirmation must quote the user who started the web generation');
  const note = text(input.note, 'note');

  return withProjectLock(root, async () => {
    await recoverJsonTransactions(root);
    const state = await readJson(join(root, 'project-state.json'));
    const prep = await readJson(join(root, 'runs', `${input.canvasPreparationRunId}.json`));
    ensure(prep.id === input.canvasPreparationRunId && prep.kind === 'libtv_canvas_preparation'
      && prep.status === 'READY_FOR_USER_CANVAS_GENERATION' && prep.paidGenerationTriggered === false
      && prep.taskId === null && prep.segmentId === segmentId && NODE_KEY.test(prep.nodeKey ?? '')
      && Array.isArray(prep.verification?.diffs) && prep.verification.diffs.length === 0 && prep.verification.snapshot,
    'a verified READY canvas preparation for this segment is required');
    const fingerprint = prep.fingerprint;
    ensure(fingerprint?.segmentId === segmentId && SHA.test(fingerprint.sha256 ?? '')
      && fingerprint.generationContract?.provider === 'libtv', 'preparation fingerprint is incomplete');

    // Locked generation inputs must still be the bytes that were prepared.
    ensure(await fileSha(root, fingerprint.promptPath, 'prompt') === fingerprint.promptSha256, 'execution prompt bytes changed since preparation');
    ensure(await fileSha(root, fingerprint.packagePath, 'package') === fingerprint.packageSha256, 'package bytes changed since preparation');
    for (const item of fingerprint.inputMedia?.images ?? []) {
      ensure(await fileSha(root, item.path, `media ${item.id}`) === item.sha256, `media bytes changed for ${item.id}`);
    }

    // Official CLI readback of the same node after the user's web generation.
    const readback = await boundJson(root, input.readback, 'readback');
    const node = readback.value;
    const data = node?.data;
    const params = data?.params;
    const snapshot = prep.verification.snapshot;
    ensure(node.nodeKey === prep.nodeKey && data?.name === prep.nodeName, 'readback node differs from the prepared node');
    ensure(data.taskInfo?.taskId === input.taskId && data.taskInfo.status === 2 && data.taskInfo.loading === false,
      'readback must show the stated task in terminal success state');
    ensure(params?.model === snapshot.model && params.modeType === snapshot.modeType && params.count === 1,
      'readback model or mode differs from the prepared node');
    ensure(sameSettings(snapshot.settings, params.settings), 'readback settings differ from the prepared node');
    ensure(isDeepStrictEqual(params.imageListOrder, snapshot.imageListOrder), 'readback image order differs from the prepared node');
    const labels = Object.fromEntries((snapshot.mixedList ?? []).map(item => [item.nodeId, item.label]));
    const lockedPrompt = await readFile((await inspectArtifactFile(root, fingerprint.promptPath)).path, 'utf8');
    ensure(normalizeCanvasPrompt(params.prompt ?? '', snapshot.imageListOrder, labels) === lockedPrompt.replace(/\r\n/g, '\n').trim(),
      'readback prompt differs from the locked execution prompt');
    ensure(Array.isArray(data.url) && data.url.length === 1, 'readback must contain exactly one generated video');

    // The locked, human-reviewed video must be the platform output byte for byte.
    const video = (state.artifacts ?? []).find(item => item.id === input.videoArtifactId);
    ensure(video?.type === 'video_segment' && video.status === 'locked' && video.segmentId === segmentId
      && typeof video.lockedByReviewId === 'string' && SHA.test(video.sha256 ?? ''), 'a locked human-reviewed video_segment is required');
    ensure(await fileSha(root, video.path, 'video') === video.sha256, 'locked video bytes changed');
    const urlName = String(data.url[0]).split('?')[0].split('/').pop();
    ensure(urlName === `${video.sha256}.mp4`, 'platform output name does not match the locked video SHA');

    const runs = await runFiles(root);
    ensure(!runs.some(({ value }) => value.kind === 'libtv_video' && value.segmentId === segmentId && value.status === 'SUCCESS'),
      'this segment already has a SUCCESS generation run');
    ensure(!runs.some(({ value }) => value.kind === 'libtv_video' && value.taskId === input.taskId), 'this task is already bound to a run');
    for (const { value } of runs) {
      if (value.kind !== 'libtv_video' || (value.nodeKey ?? value.preparedNodeKey) !== prep.nodeKey) continue;
      ensure(['RECONCILED_NOT_SUBMITTED', 'CONFIRMED_NOT_SUBMITTED'].includes(value.status) && value.taskId === null,
        `CLI run ${value.id} on this node must be reconciled as not submitted before adoption`);
    }
    const owner = await readJson(join(root, 'runs', 'libtv-video-owner.json')).catch(error => error.code === 'ENOENT' ? null : Promise.reject(error));
    ensure(!owner || owner.status === 'RELEASED', 'LibTV video owner must be released before adoption');

    const now = options.now ?? new Date().toISOString();
    const id = options.id ?? `libtv-video-${randomUUID()}`;
    const run = {
      id, kind: 'libtv_video', tool: 'libtv', status: 'SUCCESS', segmentId,
      submissionChannel: 'libtv_web_canvas_manual', submittedBy: 'human', paidApprovalId: null,
      fingerprint, projectUuid: prep.projectUuid, nodeName: prep.nodeName, nodeKey: prep.nodeKey,
      preparedNodeKey: prep.nodeKey, canvasPreparationRunId: prep.id, taskId: input.taskId,
      outputs: [{ path: video.path, sha256: video.sha256, videoArtifactId: video.id }],
      commands: [], createdAt: now, updatedAt: now, completedAt: now,
      adoption: {
        kind: KIND, actor: 'human', userStatement: human.userStatement.trim(), note,
        readback: { path: readback.path, sha256: readback.sha256 },
        platformOutputName: urlName, videoLockedByReviewId: video.lockedByReviewId,
        paidApprovalConsumed: false, automaticRetryAllowed: false
      }
    };
    await commitJsonTransaction(root, `libtv-manual-adoption-${id}`, [{ path: join(root, 'runs', `${id}.json`), value: run }]);
    return run;
  });
}
