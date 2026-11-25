import { lstat, mkdir, open, realpath, stat } from 'node:fs/promises';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { constants } from 'node:fs';
import { sha256File, sha256Text } from '../storage/checksum.js';
import { writeJsonAtomic } from '../storage/json-store.js';
import { withProjectLock } from '../storage/project-lock.js';
import { assertImageContextId, assertImageContextManifest, assertImageContextTransition, imageContextByteBudget, imageContextFingerprint,
  safeImageContextText, IMAGE_CONTEXT_MAX_JSON_BYTES, IMAGE_CONTEXT_MAX_HANDOFF_BYTES } from '../domain/image-context.js';

const directory = 'work/image-context';
const date = options => new Date(options.now?.() ?? Date.now()).toISOString();

// Reject symlinks on every existing component, including links that point back
// inside the project. This keeps subsequent exclusive/atomic writes predictable.
async function scopedPath(projectRoot, path, { createParents = false } = {}) {
  const root = await realpath(resolve(projectRoot));
  if (typeof path !== 'string' || !path || isAbsolute(path) || path.includes('\\') || path.split('/').some(part => !part || part === '.' || part === '..')) throw new Error('image context path must stay inside project root');
  const target = resolve(root, path);
  const rel = relative(root, target);
  if (!rel || rel.startsWith(`..${sep}`) || rel === '..' || isAbsolute(rel)) throw new Error('image context path escapes project root');
  let current = root;
  const parts = rel.split(sep);
  for (let index = 0; index < parts.length; index++) {
    current = join(current, parts[index]);
    let info;
    try { info = await lstat(current); }
    catch (error) {
      if (error.code !== 'ENOENT') throw error;
      if (index < parts.length - 1 && createParents) {
        await mkdir(current).catch(error => { if (error.code !== 'EEXIST') throw error; });
        info = await lstat(current);
      } else if (index < parts.length - 1) throw error;
      else continue;
    }
    if (info?.isSymbolicLink() || (index < parts.length - 1 && !info?.isDirectory())) throw new Error('image context paths cannot traverse symlinks or non-directories');
  }
  return target;
}

async function readBounded(projectRoot, path, maxBytes) {
  const target = await scopedPath(projectRoot, path);
  const handle = await open(target, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  try {
    const info = await handle.stat();
    if (!info.isFile() || info.size > maxBytes) throw new Error('image context text file exceeds size limit');
    const text = await handle.readFile('utf8');
    if (Buffer.byteLength(text) > maxBytes) throw new Error('image context text file grew beyond size limit');
    return text;
  } finally { await handle.close(); }
}

function recordPath(id) { return `${directory}/${assertImageContextId(id)}.json`; }
async function readRecord(root, id) {
  const record = JSON.parse(await readBounded(root, recordPath(id), IMAGE_CONTEXT_MAX_JSON_BYTES));
  if (record.id !== id || record.kind !== 'image' || record.schemaVersion !== 1 || !record.manifest || record.fingerprint !== imageContextFingerprint(record.manifest)) throw new Error('image context record integrity mismatch');
  assertImageContextManifest(record.manifest);
  if (record.autoRetry !== false || record.maxSubmissions !== 1 || ![0, 1].includes(record.submitCount)) throw new Error('image context submission policy mismatch');
  return record;
}

async function verifyInputs(root, manifest) {
  const prompt = await readBounded(root, manifest.promptPath, 32 * 1024);
  safeImageContextText(prompt, 'prompt', 32 * 1024);
  if (sha256Text(prompt) !== manifest.promptSha256) throw new Error('image context prompt SHA changed');
  for (const input of manifest.inputBindings) {
    const target = await scopedPath(root, input.path);
    const info = await stat(target);
    if (!info.isFile() || info.size !== input.bytes || await sha256File(target) !== input.sha256) throw new Error(`image input SHA or size changed: ${input.id}`);
  }
}

export async function prepareImageContext(root, input, options = {}) {
  assertImageContextManifest(input);
  const prompt = await readBounded(root, input.promptPath, 32 * 1024);
  safeImageContextText(prompt, 'prompt', 32 * 1024);
  const inputBindings = [];
  for (const binding of input.inputBindings) {
    const path = await scopedPath(root, binding.path);
    const info = await stat(path);
    if (!info.isFile() || await sha256File(path) !== binding.sha256) throw new Error(`image input SHA mismatch: ${binding.id}`);
    inputBindings.push({ id: binding.id, path: binding.path, sha256: binding.sha256, role: binding.role, bytes: info.size });
  }
  const manifest = { schemaVersion: 1, id: input.id, purpose: input.purpose, promptPath: input.promptPath, model: input.model,
    parameters: input.parameters ?? {}, inputBindings, promptSha256: sha256Text(prompt), promptBytes: Buffer.byteLength(prompt), maxSubmissions: 1, autoRetry: false };
  if (input.contextPolicy) manifest.contextPolicy = { transport: 'libtv-node-references', mainThreadImageBytes: 0 };
  const fingerprint = imageContextFingerprint(manifest);
  const budget = imageContextByteBudget(manifest, options.budget);
  if (budget.level === 'exceeded') throw new Error(`image context selected inputs exceed byte budget (${budget.estimatedRequestBytes} > ${budget.maxBytes}); this is a local policy, not a platform limit`);
  return withProjectLock(root, async () => {
    try {
      const existing = await readRecord(root, input.id);
      if (existing.fingerprint !== fingerprint) throw new Error('image context id already exists with another fingerprint; do not reset or replace consumed jobs');
      return existing;
    } catch (error) { if (error.code !== 'ENOENT') throw error; }
    const now = date(options);
    const record = { schemaVersion: 1, kind: 'image', id: input.id, status: 'PLANNED', stage: 'prepared', fingerprint, manifest, budget,
      maxSubmissions: 1, autoRetry: false, submitCount: 0, createdAt: now, updatedAt: now, lastProgressAt: now, output: null, review: null };
    await writeJsonAtomic(await scopedPath(root, recordPath(input.id), { createParents: true }), record);
    return record;
  });
}

export async function inspectImageContext(root, id, { verify = true } = {}) {
  const record = await readRecord(root, id);
  if (verify) await verifyInputs(root, record.manifest);
  return record;
}

export async function claimImageContext(root, id, { fingerprint, ...options } = {}) {
  return withProjectLock(root, async () => {
    const record = await readRecord(root, id);
    if (record.fingerprint !== fingerprint) throw new Error('image context fingerprint mismatch');
    if (record.status !== 'PLANNED' || record.submitCount !== 0 || record.taskId) throw new Error('image context submission already consumed or uncertain; inspect the original task and never retry automatically');
    await verifyInputs(root, record.manifest);
    const now = date(options);
    const next = { ...record, status: 'SUBMITTING', stage: 'submission_claimed', submitCount: 1, updatedAt: now, lastProgressAt: now };
    await writeJsonAtomic(await scopedPath(root, recordPath(id)), next);
    return next;
  });
}

export async function recordImageContextResult(root, id, update, options = {}) {
  return withProjectLock(root, async () => {
    const record = await readRecord(root, id);
    if (record.fingerprint !== update.fingerprint) throw new Error('image context fingerprint mismatch');
    if (record.submitCount !== 1) throw new Error('image context must be claimed before recording execution');
    assertImageContextTransition(record.status, update.status);
    for (const key of ['taskId', 'nodeId', 'threadId', 'stage', 'nextStep']) if (update[key] !== undefined) safeImageContextText(update[key], key, key === 'nextStep' ? 2048 : 160);
    if (record.taskId && update.taskId && record.taskId !== update.taskId) throw new Error('original taskId cannot be replaced');
    if (record.nodeId && update.nodeId && record.nodeId !== update.nodeId) throw new Error('original nodeId cannot be replaced');
    if (record.threadId && update.threadId && record.threadId !== update.threadId) throw new Error('original threadId cannot be replaced');
    let output = record.output;
    if (update.output !== undefined) {
      if (!update.output || typeof update.output.path !== 'string') throw new Error('output requires a project-relative path');
      const target = await scopedPath(root, update.output.path);
      const info = await stat(target);
      if (!info.isFile()) throw new Error('output must be a regular file');
      const sha256 = await sha256File(target);
      if (update.output.sha256 !== sha256) throw new Error('output SHA mismatch');
      output = { path: update.output.path, sha256, bytes: info.size };
      if (record.output && JSON.stringify(output) !== JSON.stringify(record.output)) throw new Error('recorded output cannot be replaced');
    }
    let review = record.review;
    if (update.review !== undefined) {
      if (!output || !update.review || update.review.sha256 !== output.sha256 || !['PASS', 'FAIL', 'PENDING'].includes(update.review.status)) throw new Error('review must bind the exact output SHA');
      safeImageContextText(update.review.summary, 'review summary', 2048);
      review = { status: update.review.status, sha256: output.sha256, summary: update.review.summary, formalLockGranted: false };
    }
    if (['GENERATED', 'SUCCEEDED'].includes(update.status) && !output) throw new Error('successful execution requires an actual output file and SHA');
    const next = { ...record, status: update.status, output, review };
    for (const key of ['taskId', 'nodeId', 'threadId', 'stage', 'nextStep']) if (update[key] !== undefined) next[key] = update[key];
    const progressed = JSON.stringify(next) !== JSON.stringify(record);
    // Observation is separate from progress: the adapter may record a genuine
    // platform readback with an unchanged RUNNING state. A process heartbeat
    // alone must never populate this field.
    if (update.lastObservedAt !== undefined) {
      const observed = Date.parse(update.lastObservedAt);
      if (typeof update.lastObservedAt !== 'string' || !Number.isFinite(observed) || observed > (options.now?.() ?? Date.now()) + 60000
        || (record.lastObservedAt && observed < Date.parse(record.lastObservedAt)) || !(next.taskId || next.nodeId)) throw new Error('lastObservedAt requires a monotonic platform observation bound to a task or node');
      next.lastObservedAt = new Date(observed).toISOString();
    }
    if (JSON.stringify(next) === JSON.stringify(record)) return record;
    const now = date(options);
    next.updatedAt = now;
    if (progressed) next.lastProgressAt = now;
    await writeJsonAtomic(await scopedPath(root, recordPath(id)), next);
    return next;
  });
}

export async function buildImageContextHandoff(root, id) {
  const record = await readRecord(root, id);
  const lines = [`# Image task ${record.id}`, `Purpose: ${record.manifest.purpose}`, `Status: ${record.status}; submissions: ${record.submitCount}/1; automatic retry: false`,
    `Model: ${record.manifest.model}`, `Fingerprint: ${record.fingerprint}`, `Prompt: ${record.manifest.promptPath} (SHA256 ${record.manifest.promptSha256})`,
    `Task: ${record.taskId ?? 'not recorded'}; node: ${record.nodeId ?? 'not recorded'}`, 'Inputs (load only for this task):',
    ...record.manifest.inputBindings.map(input => `- ${input.id}: ${input.path}; SHA256 ${input.sha256}; role: ${input.role}`),
    `Output: ${record.output ? `${record.output.path}; SHA256 ${record.output.sha256}` : 'not recorded'}`,
    `Review: ${record.review ? `${record.review.status}; ${record.review.summary}` : 'not reviewed'}; formal asset lock not granted by this record`,
    `Next: ${record.nextStep ?? (['SUBMITTING', 'UNKNOWN', 'RUNNING'].includes(record.status) ? 'Read the original platform task; do not resubmit.' : 'Resume from the saved project requirements and applicable review state.')}`];
  const text = `${lines.join('\n')}\n`;
  if (Buffer.byteLength(text) > IMAGE_CONTEXT_MAX_HANDOFF_BYTES) throw new Error('image context handoff exceeds 8 KiB; shorten input roles or review summary');
  return { id, path: recordPath(id), bytes: Buffer.byteLength(text), text, containsImagePayload: false };
}
