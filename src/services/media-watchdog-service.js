import { createReadStream, constants } from 'node:fs';
import { mkdir, lstat, open, rename, unlink, readdir } from 'node:fs/promises';
import { resolve, join, parse, sep, isAbsolute } from 'node:path';
import { randomUUID, createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { assessMediaWatchdog, watchdogThresholds, rolloutEnvelope, advanceRolloutObservation } from '../domain/media-watchdog.js';

const execute = promisify(execFile);
const PREFIX_BYTES = 2048;
const MAX_CONFIG_BYTES = 64 * 1024;

async function safePath(path, { createDirectory = false } = {}) {
  if (typeof path !== 'string' || !isAbsolute(path) || path.split(/[\\/]/).includes('..')) throw new Error('watchdog paths must be absolute without traversal');
  const target = resolve(path);
  let current = parse(target).root;
  for (const part of target.slice(current.length).split(sep).filter(Boolean)) {
    current = join(current, part);
    try { if ((await lstat(current)).isSymbolicLink()) throw new Error('watchdog rejects symbolic links'); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
  if (createDirectory) await mkdir(target, { recursive: true, mode: 0o700 });
  return target;
}

async function readSmallJson(path, optional = false) {
  await safePath(path);
  let handle;
  try {
    handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
    const stat = await handle.stat();
    if (!stat.isFile() || stat.size > MAX_CONFIG_BYTES) throw new Error('watchdog JSON exceeds size limit or is not a file');
    const buffer = Buffer.alloc(MAX_CONFIG_BYTES + 1);
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
    if (bytesRead > MAX_CONFIG_BYTES) throw new Error('watchdog JSON exceeds size limit');
    return JSON.parse(buffer.subarray(0, bytesRead).toString('utf8'));
  } catch (error) { if (optional && error.code === 'ENOENT') return null; throw error; }
  finally { await handle?.close(); }
}

async function writeAtomic(path, value) {
  await safePath(path);
  const temporary = `${path}.${process.pid}.${randomUUID()}.tmp`;
  const handle = await open(temporary, 'wx', 0o600);
  try { await handle.writeFile(`${JSON.stringify(value, null, 2)}\n`); await handle.sync(); }
  finally { await handle.close(); }
  await rename(temporary, path);
}

function validateId(id) {
  if (typeof id !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}$/.test(id)) throw new Error('invalid watchdog subject id');
  return id;
}

export async function loadMediaWatchdogConfig(path) {
  const config = await readSmallJson(path);
  if (config.schemaVersion !== 1) throw new Error('unsupported watchdog configuration');
  await safePath(config.outputDir);
  const ids = new Set();
  for (const item of [...(config.threads ?? []), ...(config.journals ?? []), ...(config.journalDirectories ?? [])]) {
    validateId(item.id);
    if (ids.has(item.id)) throw new Error('duplicate watchdog subject id');
    ids.add(item.id);
    await safePath(item.rolloutPath ?? item.path);
  }
  for (const directory of config.journalDirectories ?? []) await safeJournalDirectory(directory.path);
  config.thresholdsMs = watchdogThresholds(config.thresholdsMs);
  config.intervalMs ??= 15_000;
  if (!Number.isSafeInteger(config.intervalMs) || config.intervalMs < 100 || config.intervalMs > 3_600_000) throw new Error('invalid watchdog interval');
  return config;
}

async function safeJournalDirectory(path) {
  const safe = await safePath(path);
  // Explicitly opt in one project's image-context journal directory, never a
  // filesystem root, user home, arbitrary project or recursive history scan.
  if (!safe.endsWith(`${sep}work${sep}image-context`)) throw new Error('journal directory must be a project work/image-context directory');
  if (!(await lstat(safe)).isDirectory()) throw new Error('journal directory must exist');
  return safe;
}

function journalTaskInput(id, task, fallbackThreadId) {
  const observation = Object.fromEntries(['status', 'stage', 'updatedAt', 'lastProgressAt', 'lastObservedAt'].filter(k => typeof task[k] === 'string').map(k => [k, task[k]]));
  // Presence only; task identifiers are not copied to notifications/state.
  observation.taskId = Boolean(task.taskId);
  return { id, observation, threadId: typeof task.threadId === 'string' ? task.threadId : fallbackThreadId };
}

async function discoverImageJournals(directory) {
  const path = await safeJournalDirectory(directory.path);
  const found = [], seen = new Set();
  let skippedEntries = 0, oversizedEntries = 0;
  const entries = await readdir(path, { withFileTypes: true });
  for (const entry of entries.sort((a,b) => a.name.localeCompare(b.name))) {
    if (entry.name.startsWith('._') || !entry.name.endsWith('.json') || entry.isSymbolicLink() || !entry.isFile()) { skippedEntries++; continue; }
    const candidate = join(path, entry.name);
    const info = await lstat(candidate);
    if (!info.isFile() || info.isSymbolicLink()) { skippedEntries++; continue; }
    if (info.size >= MAX_CONFIG_BYTES) { oversizedEntries++; continue; }
    const record = await readSmallJson(candidate);
    if (record?.kind !== 'image' || record.schemaVersion !== 1) { skippedEntries++; continue; }
    const recordId = validateId(record.id);
    if (seen.has(recordId)) throw new Error('duplicate directory task id');
    seen.add(recordId);
    if (seen.size > 100) throw new Error('journal directory task limit exceeded');
    found.push(journalTaskInput(`${directory.id}.${recordId}`, record));
  }
  return { found, metrics: { discoveredTasks: found.length, skippedEntries, oversizedEntries } };
}

export async function scanRolloutMetadata(path, cursor = {}, observation = { status: 'IDLE' }) {
  await safePath(path);
  const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
  const stat = await handle.stat();
  if (!stat.isFile()) { await handle.close(); throw new Error('rollout must be a regular file'); }
  const identity = `${stat.dev}:${stat.ino}`;
  const reset = cursor.identity !== identity || cursor.offset > stat.size;
  const start = reset ? 0 : cursor.offset ?? 0;
  let current = reset ? { status: 'IDLE' } : observation;
  let offset = start, committedOffset = start, prefix = Buffer.alloc(0), tail = Buffer.alloc(0), lines = 0, maxPrefixBytes = 0, maxTailBytes = 0;
  try {
    if (stat.size > start) {
      const stream = createReadStream(path, { fd: handle.fd, autoClose: false, start, end: stat.size - 1, highWaterMark: 64 * 1024 });
      for await (const chunk of stream) {
        let index = 0;
        while (index < chunk.length) {
          const newline = chunk.indexOf(10, index);
          const end = newline === -1 ? chunk.length : newline;
          if (prefix.length < PREFIX_BYTES) prefix = Buffer.concat([prefix, chunk.subarray(index, Math.min(end, index + PREFIX_BYTES - prefix.length))]);
          if (end > index) tail = Buffer.from(Buffer.concat([tail, chunk.subarray(index, end)]).subarray(-PREFIX_BYTES));
          maxPrefixBytes = Math.max(maxPrefixBytes, prefix.length);
          maxTailBytes = Math.max(maxTailBytes, tail.length);
          offset += end - index + (newline === -1 ? 0 : 1);
          if (newline !== -1) {
            current = advanceRolloutObservation(current, rolloutEnvelope(prefix.toString('utf8'), true, tail.toString('utf8')));
            committedOffset = offset; lines++; prefix = Buffer.alloc(0); tail = Buffer.alloc(0);
          }
          index = newline === -1 ? chunk.length : newline + 1;
        }
      }
    }
  } finally { await handle.close(); }
  return { observation: current, cursor: { identity, offset: committedOffset }, metrics: { bytesRead: stat.size - start, lines, maxPrefixBytes, maxTailBytes, partialLine: offset !== committedOffset } };
}

export async function notifyMediaWatchdog(event, { platform = process.platform, run = execute } = {}) {
  if (platform !== 'darwin') return { delivered: false, reason: 'desktop_notification_unavailable' };
  const title = 'Harness 任务监测';
  const body = event.resolved === true
    ? '任务观察已恢复，原任务记录已更新；没有重提生成任务。'
    : event.reason === 'submission_uncertain' ? '提交状态不明：请核实原任务。系统不会自动重提。' : '任务长时间没有新的可观察进展；检查点已保留，系统不会自动付费重试。';
  // Static message, argv transport, no shell or embedded external text.
  await run('/usr/bin/osascript', ['-e', `display notification ${JSON.stringify(body)} with title ${JSON.stringify(title)}`], { timeout: 10_000, maxBuffer: 2048 });
  return { delivered: true };
}

export async function runMediaWatchdogOnce(config, { now = () => Date.now(), notify = notifyMediaWatchdog } = {}) {
  const outputDir = await safePath(config.outputDir, { createDirectory: true });
  const statePath = join(outputDir, 'watchdog-state.json');
  const state = await readSmallJson(statePath, true) ?? { schemaVersion: 1, kind: 'media_watchdog_state', subjects: {} };
  if (state.kind !== 'media_watchdog_state' || state.schemaVersion !== 1) throw new Error('unexpected watchdog state file');
  const thresholds = watchdogThresholds(config.thresholdsMs);
  const timestamp = new Date(now()).toISOString();
  const results = [], notifications = [];
  const inputs = [];
  for (const thread of config.threads ?? []) {
    const id = validateId(thread.id), old = state.subjects[id] ?? {};
    try {
      const scan = await scanRolloutMetadata(thread.rolloutPath, old.cursor, old.observation);
      inputs.push({ id, observation: scan.observation, cursor: scan.cursor, metrics: scan.metrics, thread: true });
    } catch { inputs.push({ id, observation: { status: 'UNKNOWN' }, sourceError: true }); }
  }
  for (const journal of config.journals ?? []) {
    validateId(journal.id);
    try {
      const record = await readSmallJson(journal.path);
      const tasks = Array.isArray(record.tasks) ? record.tasks : [record];
      if (tasks.length > 100) throw new Error('too many journal tasks');
      for (const task of tasks) {
        const id = tasks.length === 1 ? journal.id : `${journal.id}.${validateId(task.id)}`;
        inputs.push(journalTaskInput(id, task, record.threadId));
      }
    } catch { inputs.push({ id: journal.id, observation: { status: 'UNKNOWN' }, sourceError: true }); }
  }
  for (const directory of config.journalDirectories ?? []) {
    validateId(directory.id);
    try {
      const { found, metrics } = await discoverImageJournals(directory);
      inputs.push({ id: directory.id, observation: { status: 'IDLE' }, metrics }, ...found);
    } catch { inputs.push({ id: directory.id, observation: { status: 'UNKNOWN' }, sourceError: true }); }
  }
  const subjectIds = new Set();
  for (const item of inputs) {
    if (subjectIds.has(item.id)) throw new Error('duplicate discovered watchdog subject id');
    subjectIds.add(item.id);
  }
  for (const item of inputs) {
    const prior = state.subjects[item.id] ?? {};
    const platformActivity = item.thread && item.observation.stage === 'tool_wait'
      ? inputs.find(other => other.threadId === item.id && other.observation.taskId
        && ['RUNNING', 'QUEUED', 'PENDING', 'SUBMITTING'].includes(other.observation.status)
        && assessMediaWatchdog(other.observation, now(), thresholds).level === 'quiet') : null;
    const assessment = item.sourceError ? { level: 'attention', reason: 'source_unreadable', action: 'inspect_evidence' }
      : platformActivity ? { level: 'quiet', reason: 'waiting_on_observed_platform_task', action: 'none' }
      : assessMediaWatchdog(item.observation, now(), thresholds);
    const signal = `${assessment.level}:${assessment.reason}`;
    const changed = prior.signal !== signal;
    const resolved = changed && assessment.level === 'quiet' && typeof prior.signal === 'string' && !prior.signal.startsWith('quiet:');
    state.subjects[item.id] = { observation: item.observation, ...(item.cursor ? { cursor: item.cursor } : {}), signal, assessedAt: timestamp };
    results.push({ id: item.id, ...assessment, changed, ...(item.metrics ? { metrics: item.metrics } : {}) });
    if (changed && (assessment.level !== 'quiet' || resolved)) {
      const event = { schemaVersion: 1, kind: 'media_watchdog_event', subjectId: item.id, timestamp, ...assessment, ...(resolved ? { resolved: true } : {}), automaticPaidRetry: false, automaticCancel: false };
      const eventId = createHash('sha256').update(`${item.id}:${signal}:${prior.assessedAt ?? 'initial'}`).digest('hex').slice(0,24);
      const eventPath = join(outputDir, `event-${eventId}.json`);
      await writeAtomic(eventPath, event);
      notifications.push(event);
    }
  }
  state.updatedAt = timestamp;
  await writeAtomic(statePath, state);
  // Commit deduplication before desktop notification. A process crash cannot cause
  // repeated notification storms; the event file remains the durable alert.
  const delivered = [];
  for (const event of notifications) {
    if (config.notify === true) {
      try { delivered.push(await notify(event)); }
      catch { delivered.push({ delivered: false, reason: 'notification_failed_event_retained' }); }
    }
  }
  return { schemaVersion: 1, kind: 'media_watchdog_snapshot', timestamp, results, newEventCount: notifications.length, notifications: delivered, automaticPaidRetry: false, automaticCancel: false };
}

export async function watchMediaTasks(config, { signal, onSnapshot = () => {}, ...dependencies } = {}) {
  const outputDir = await safePath(config.outputDir, { createDirectory: true });
  const lockPath = join(outputDir, 'watchdog.lock');
  const token = randomUUID();
  // All initial acquisition AND stale recovery serialize through the same wx
  // guard. A contender can never unlink the live lease another contender just
  // published. A crash leaving this tiny critical-section guard fails closed;
  // the guard itself is deliberately never auto-reclaimed without evidence.
  const guardPath = join(outputDir, 'watchdog-acquire.lock');
  const guard = await open(guardPath, 'wx', 0o600);
  let lease;
  try {
    await guard.writeFile(JSON.stringify({ pid: process.pid, token })); await guard.close();
    try { lease = await open(lockPath, 'wx', 0o600); }
    catch (error) {
      if (error.code !== 'EEXIST') throw error;
      const old = await readSmallJson(lockPath);
      if (!Number.isSafeInteger(old.pid) || old.pid <= 0) throw new Error('watchdog lease requires inspection');
      try { process.kill(old.pid, 0); throw new Error('watchdog already running'); }
      catch (probe) { if (probe.code !== 'ESRCH') throw probe; }
      await unlink(lockPath);
      lease = await open(lockPath, 'wx', 0o600);
    }
    await lease.writeFile(JSON.stringify({ pid: process.pid, token })); await lease.close();
  } finally {
    await guard.close().catch(() => {});
    const current = await readSmallJson(guardPath, true);
    if (current?.token === token) await unlink(guardPath);
  }
  try {
    while (!signal?.aborted) {
      const snapshot = await runMediaWatchdogOnce(config, dependencies);
      onSnapshot(snapshot);
      if (signal?.aborted) break;
      await new Promise(resolveWait => {
        const timer = setTimeout(done, config.intervalMs ?? 15_000);
        function done() { clearTimeout(timer); signal?.removeEventListener('abort', done); resolveWait(); }
        signal?.addEventListener('abort', done, { once: true });
      });
    }
  } finally {
    const current = await readSmallJson(lockPath, true);
    if (current?.token === token) await unlink(lockPath);
  }
}
