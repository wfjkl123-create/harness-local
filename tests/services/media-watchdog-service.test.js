import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, appendFile, readFile, readdir, symlink, rename, realpath, mkdir } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { loadMediaWatchdogConfig, scanRolloutMetadata, runMediaWatchdogOnce, watchMediaTasks, notifyMediaWatchdog } from '../../src/services/media-watchdog-service.js';

import { NO_SYMLINK } from '../helpers/platform.js';
const timestamp = '2026-11-02T04:00:00Z';
const now = () => Date.parse(timestamp);
const old = '2026-11-02T03:00:00Z';
const row = (type, payload, time = old) => `${JSON.stringify({ timestamp: time, type, payload })}\n`;

async function fixture() {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'media-watchdog-')));
  const rolloutPath = join(root, 'rollout.jsonl');
  await writeFile(rolloutPath, row('event_msg', { type: 'task_started' }));
  return { root, rolloutPath, config: { schemaVersion: 1, outputDir: join(root, 'monitor'), threads: [{ id: 'thread-1', rolloutPath }], notify: true } };
}

test('stalled request alerts once across a service restart, with no private payload', async () => {
  const { root, rolloutPath, config } = await fixture();
  await appendFile(rolloutPath, row('response_item', { type: 'custom_tool_call_output', output: 'secret-token-do-not-copy' }));
  let delivered = 0;
  const deps = { now, notify: async () => { delivered++; return { delivered: true }; } };
  const first = await runMediaWatchdogOnce(config, deps);
  const second = await runMediaWatchdogOnce(config, deps);
  assert.equal(first.newEventCount, 1);
  assert.equal(second.newEventCount, 0);
  assert.equal(delivered, 1);
  assert.equal(second.results[0].metrics.bytesRead, 0);
  for (const f of await readdir(config.outputDir)) assert.doesNotMatch(await readFile(join(config.outputDir, f), 'utf8'), /secret-token-do-not-copy/);
  assert.equal((await readFile(rolloutPath, 'utf8')).includes('secret-token-do-not-copy'), true);
  assert.equal(first.automaticPaidRetry, false);
});

test('progress recovery resets notification level and task completion stays quiet', async () => {
  const { rolloutPath, config } = await fixture();
  await runMediaWatchdogOnce(config, { now, notify: async () => {} });
  await appendFile(rolloutPath, row('response_item', { type: 'reasoning' }, timestamp));
  const recovery = await runMediaWatchdogOnce(config, { now });
  assert.equal(recovery.results[0].level, 'quiet');
  await appendFile(rolloutPath, row('event_msg', { type: 'task_complete' }, timestamp));
  const done = await runMediaWatchdogOnce(config, { now: () => now() + 86400000 });
  assert.equal(done.results[0].reason, 'idle');
  assert.equal(done.newEventCount, 0);
});

test('a previously alerted subject gets one resolved notification, never initial quiet or quiet-to-quiet notices', async () => {
  const { root, config } = await fixture();
  const path = join(root, 'recovered.json');
  config.threads = [];
  config.journals = [{ id: 'image-1', path }];
  const events = [];
  const deps = { now, notify: async event => { events.push(event); return { delivered: true }; } };
  await writeFile(path, JSON.stringify({ status: 'PLANNED', updatedAt: timestamp }));
  assert.equal((await runMediaWatchdogOnce(config, deps)).newEventCount, 0);
  await writeFile(path, JSON.stringify({ status: 'UNKNOWN', updatedAt: timestamp }));
  assert.equal((await runMediaWatchdogOnce(config, deps)).newEventCount, 1);
  await writeFile(path, JSON.stringify({ status: 'GENERATED', updatedAt: timestamp, taskId: 'existing-task' }));
  const recovered = await runMediaWatchdogOnce(config, deps);
  assert.equal(recovered.newEventCount, 1);
  assert.equal(events.length, 2);
  assert.equal(events[1].resolved, true);
  assert.equal(events[1].level, 'quiet');
  assert.equal(events[1].automaticPaidRetry, false);
  await runMediaWatchdogOnce(config, deps);
  await writeFile(path, JSON.stringify({ status: 'SUCCEEDED', updatedAt: timestamp }));
  assert.equal((await runMediaWatchdogOnce(config, deps)).newEventCount, 0);
  assert.equal(events.length, 2);
  let invocation;
  await notifyMediaWatchdog(events[1], { platform: 'darwin', run: async (...args) => { invocation = args; } });
  assert.match(invocation[1][1], /任务观察已恢复/);
  assert.doesNotMatch(invocation[1][1], /审核通过|existing-task/);
});

test('multimegabyte image line is scanned with bounded prefix memory and partial line is not committed', async () => {
  const { rolloutPath } = await fixture();
  const giant = row('response_item', { type: 'custom_tool_call_output', output: [{ type: 'input_image', image_url: `data:image/png;base64,${'A'.repeat(8 * 1024 * 1024)}` }] });
  await appendFile(rolloutPath, giant.slice(0, -1));
  const partial = await scanRolloutMetadata(rolloutPath);
  assert.equal(partial.metrics.partialLine, true);
  assert.equal(partial.metrics.lines, 1);
  assert.ok(partial.metrics.maxPrefixBytes <= 2048);
  await appendFile(rolloutPath, '\n');
  const complete = await scanRolloutMetadata(rolloutPath, partial.cursor, partial.observation);
  assert.equal(complete.metrics.lines, 1);
  assert.equal(complete.observation.stage, 'model_wait');
  assert.ok(complete.metrics.maxPrefixBytes <= 2048);
  assert.ok(JSON.stringify(complete).length < 1500);
});

test('rollout replacement resets cursor and restores new lifecycle', async () => {
  const { root, rolloutPath } = await fixture();
  const first = await scanRolloutMetadata(rolloutPath);
  await rename(rolloutPath, join(root, 'old.jsonl'));
  await writeFile(rolloutPath, row('event_msg', { type: 'task_complete' }, timestamp));
  const second = await scanRolloutMetadata(rolloutPath, first.cursor, first.observation);
  assert.equal(second.observation.status, 'IDLE');
});

test('large assistant final keeps bounded tail and completes without task_complete event', async () => {
  const { rolloutPath } = await fixture();
  await appendFile(rolloutPath, row('response_item', { type: 'message', role: 'assistant', content: [{ type: 'output_text', text: 'x'.repeat(2 * 1024 * 1024) }], phase: 'final_answer' }));
  const result = await scanRolloutMetadata(rolloutPath);
  assert.equal(result.observation.status, 'WAITING_USER');
  assert.ok(result.metrics.maxTailBytes <= 2048);
  assert.ok(result.metrics.maxPrefixBytes <= 2048);
});

test('fresh original platform observation suppresses long synchronous tool wait; stale query does not', async () => {
  const { root, rolloutPath, config } = await fixture();
  await appendFile(rolloutPath, row('response_item', { type: 'custom_tool_call' }));
  const path = join(root, 'task.json');
  config.journals = [{ id: 'image-1', path }];
  const task = { schemaVersion: 1, id: 'image-1', threadId: 'thread-1', status: 'RUNNING', taskId: 'do-not-log-task-identifier', lastProgressAt: old, lastObservedAt: timestamp };
  await writeFile(path, JSON.stringify(task));
  const healthy = await runMediaWatchdogOnce(config, { now, notify: async () => {} });
  assert.equal(healthy.newEventCount, 0);
  assert.equal(healthy.results[0].reason, 'waiting_on_observed_platform_task');
  delete task.lastObservedAt;
  await writeFile(path, JSON.stringify(task));
  const stale = await runMediaWatchdogOnce(config, { now, notify: async () => {} });
  assert.equal(stale.results.find(s => s.id === 'image-1').action, 'query_original_task_do_not_retry');
  task.status = 'PENDING';
  await writeFile(path, JSON.stringify(task));
  const queuedStale = await runMediaWatchdogOnce(config, { now, notify: async () => {} });
  assert.equal(queuedStale.results.find(s => s.id === 'image-1').level, 'stalled');
  assert.equal(queuedStale.results.find(s => s.id === 'thread-1').level, 'stalled');
  assert.doesNotMatch(await readFile(join(config.outputDir, 'watchdog-state.json'), 'utf8'), /do-not-log-task-identifier/);
});

test('uncertain submit does not call any platform operation and remains deduplicated', async () => {
  const { root, config } = await fixture();
  config.threads = [];
  const path = join(root, 'unknown.json');
  config.journals = [{ id: 'unknown', path }];
  await writeFile(path, JSON.stringify({ status: 'UNKNOWN', updatedAt: timestamp, prompt: 'private-prompt' }));
  let notices = 0;
  const snapshot = await runMediaWatchdogOnce(config, { now, notify: async () => { notices++; } });
  assert.equal(snapshot.results[0].action, 'reconcile_original_submission_do_not_retry');
  assert.equal(snapshot.automaticCancel, false);
  await runMediaWatchdogOnce(config, { now, notify: async () => { notices++; } });
  assert.equal(notices, 1);
});

test('fresh CLI submitting journal stays quiet, stale submitting alerts once without treating node id as task', async () => {
  const { root, config } = await fixture();
  config.threads = [];
  const path = join(root, 'submitting.json');
  config.journals = [{ id: 'submit', path }];
  await writeFile(path, JSON.stringify({ status: 'SUBMITTING', lastProgressAt: timestamp, nodeId: 'not-a-task-id' }));
  let notices = 0;
  const deps = { now, notify: async () => { notices++; } };
  assert.equal((await runMediaWatchdogOnce(config, deps)).newEventCount, 0);
  const staleDeps = { ...deps, now: () => now() + 180000 };
  const snapshot = await runMediaWatchdogOnce(config, staleDeps);
  assert.equal(snapshot.results[0].reason, 'submission_uncertain');
  assert.equal(snapshot.results[0].action, 'reconcile_original_submission_do_not_retry');
  await runMediaWatchdogOnce(config, staleDeps);
  assert.equal(notices, 1);
});

test('symlink sources fail closed, output symlinks and traversal cannot be written', { skip: NO_SYMLINK }, async () => {
  const { root, rolloutPath, config } = await fixture();
  const alias = join(root, 'alias.jsonl');
  await symlink(rolloutPath, alias);
  await assert.rejects(() => scanRolloutMetadata(alias), /symbolic/);
  const outputAlias = join(root, 'output-alias');
  await symlink(root, outputAlias);
  await assert.rejects(() => runMediaWatchdogOnce({ ...config, outputDir: outputAlias }, { now }), /symbolic/);
  await assert.rejects(() => runMediaWatchdogOnce({ ...config, outputDir: `${root}/../escape` }, { now }), /traversal/);
});

test('watch loop exits on abort and releases only its own lease', async () => {
  const { config } = await fixture();
  const controller = new AbortController();
  await watchMediaTasks({ ...config, notify: false }, { now, signal: controller.signal, onSnapshot: () => controller.abort() });
  assert.equal((await readdir(config.outputDir)).includes('watchdog.lock'), false);
});

test('concurrent processes recovering one stale lease elect only one active watcher', async () => {
  const { config } = await fixture();
  config.notify = false;
  config.intervalMs = 100;
  await mkdir(config.outputDir);
  await writeFile(join(config.outputDir, 'watchdog.lock'), JSON.stringify({ pid: 2147483647, token: 'stale' }));
  const moduleUrl = new URL('../../src/services/media-watchdog-service.js', import.meta.url).href;
  // Graceful stop arrives on stdin as well as SIGTERM: Windows cannot deliver SIGTERM to a
  // handler (kill() terminates at once), so a SIGTERM-only stop would skip lock cleanup there.
  const source = `import {watchMediaTasks} from ${JSON.stringify(moduleUrl)};
    const controller=new AbortController();process.on('SIGTERM',()=>controller.abort());
    process.stdin.once('data',()=>controller.abort());
    let sent=false;try {await watchMediaTasks(${JSON.stringify(config)},{signal:controller.signal,onSnapshot(){if(!sent){sent=true;console.log('WINNER')}}});process.exit(0)}
    catch {console.log('BUSY');process.exit(1)}`;
  const children = Array.from({ length: 6 }, () => spawn(process.execPath, ['--input-type=module', '-e', source], { stdio: ['pipe', 'pipe', 'pipe'] }));
  for (const child of children) child.stdin.on('error', () => {});
  let winners = 0;
  const results = children.map(child => new Promise(resolveExit => {
    let text = '';
    child.stdout.on('data', chunk => { text += chunk; if (text.includes('WINNER') && !child.wasWinner) { child.wasWinner = true; winners++; } });
    child.on('exit', code => resolveExit({ code, text }));
  }));
  // Test-owned processes only; wait until a winner reports (process start-up is
  // much slower on Windows than on macOS), then give the losers time to contend.
  const deadline = Date.now() + 10_000;
  while (winners === 0 && Date.now() < deadline) await new Promise(resolveWait => setTimeout(resolveWait, 25));
  await new Promise(resolveWait => setTimeout(resolveWait, 350));
  for (const child of children) if (child.exitCode === null) child.stdin.end('stop\n');
  const stopTimer = setTimeout(() => { for (const child of children) if (child.exitCode === null) child.kill('SIGTERM'); }, 10_000);
  await Promise.all(results);
  clearTimeout(stopTimer);
  assert.equal(winners, 1);
  assert.equal((await readdir(config.outputDir)).includes('watchdog.lock'), false);
  assert.equal((await readdir(config.outputDir)).includes('watchdog-acquire.lock'), false);
});

test('configuration limits journal bytes, invalid ids and unsafe paths', async () => {
  const { root, config } = await fixture();
  const path = join(root, 'config.json');
  await writeFile(path, JSON.stringify(config));
  assert.equal((await loadMediaWatchdogConfig(path)).intervalMs, 15000);
  await writeFile(path, JSON.stringify({ ...config, journals: [{ id: '../bad', path }] }));
  await assert.rejects(() => loadMediaWatchdogConfig(path), /subject id/);
});

test('explicit image-context directory automatically discovers later tasks and skips sidecars, symlinks and AppleDouble', { skip: NO_SYMLINK }, async () => {
  const { root, rolloutPath, config } = await fixture();
  const directory = join(root, 'project', 'work', 'image-context');
  await mkdir(directory, { recursive: true });
  config.journalDirectories = [{ id: 'project-images', path: directory }];
  await appendFile(rolloutPath, row('response_item', { type: 'custom_tool_call' }));
  await writeFile(join(directory, 'one.json'), JSON.stringify({ kind: 'image', schemaVersion: 1, id: 'one', status: 'GENERATED', taskId: 'private-task', threadId: 'thread-1', lastObservedAt: timestamp }));
  await writeFile(join(directory, 'one-upload.json'), JSON.stringify({ kind: 'upload_receipt', secret: 'private-sidecar' }));
  await writeFile(join(directory, 'timing.json'), JSON.stringify({ durationMs: 1 }));
  await writeFile(join(directory, '._hidden.json'), 'not valid JSON');
  await writeFile(join(directory, 'huge.json'), 'x'.repeat(65536));
  await symlink(join(directory, 'one.json'), join(directory, 'alias.json'));
  await mkdir(join(directory, 'nested'));
  const first = await runMediaWatchdogOnce(config, { now, notify: async () => {} });
  assert.equal(first.results.find(r => r.id === 'project-images.one').level, 'quiet');
  assert.equal(first.results.find(r => r.id === 'project-images').metrics.discoveredTasks, 1);
  assert.equal(first.results.find(r => r.id === 'project-images').metrics.oversizedEntries, 1);
  await writeFile(join(directory, 'two.json'), JSON.stringify({ kind: 'image', schemaVersion: 1, id: 'two', status: 'RUNNING', taskId: 'private-task-two', threadId: 'thread-1', lastObservedAt: timestamp }));
  const later = await runMediaWatchdogOnce(config, { now, notify: async () => {} });
  assert.equal(later.results.find(r => r.id === 'project-images.two').level, 'quiet');
  assert.equal(later.results.find(r => r.id === 'thread-1').reason, 'waiting_on_observed_platform_task');
  assert.equal(later.results.find(r => r.id === 'project-images').metrics.discoveredTasks, 2);
  assert.doesNotMatch(JSON.stringify(later), /private-task|private-sidecar/);
});

test('directory source rejects broad roots, bad task ids and more than 100 real tasks visibly', async () => {
  const { root, config } = await fixture();
  const configPath = join(root, 'config.json');
  await writeFile(configPath, JSON.stringify({ ...config, journalDirectories: [{ id: 'broad', path: root }] }));
  await assert.rejects(() => loadMediaWatchdogConfig(configPath), /work\/image-context/);
  const directory = join(root, 'work', 'image-context');
  await mkdir(directory, { recursive: true });
  config.threads = [];
  config.journalDirectories = [{ id: 'images', path: directory }];
  await writeFile(join(directory, 'bad.json'), JSON.stringify({ kind: 'image', schemaVersion: 1, id: '../bad', status: 'PLANNED' }));
  const invalid = await runMediaWatchdogOnce(config, { now, notify: async () => {} });
  assert.equal(invalid.results[0].reason, 'source_unreadable');
  await writeFile(join(directory, 'bad.json'), JSON.stringify({ kind: 'timing', schemaVersion: 1 }));
  for (let i = 0; i < 101; i++) await writeFile(join(directory, `task-${i}.json`), JSON.stringify({ kind: 'image', schemaVersion: 1, id: `task-${i}`, status: 'PLANNED' }));
  const overLimit = await runMediaWatchdogOnce(config, { now, notify: async () => {} });
  assert.equal(overLimit.results.length, 1);
  assert.equal(overLimit.results[0].level, 'attention');
  assert.equal(overLimit.results[0].reason, 'source_unreadable');
});

test('desktop notifier uses static argv text with no shell or untrusted payload', async () => {
  let call;
  await notifyMediaWatchdog({ reason: 'model_observation_stale', subjectId: '$(secret)' }, { platform: 'darwin', run: async (...args) => { call = args; } });
  assert.equal(call[0], '/usr/bin/osascript');
  assert.doesNotMatch(JSON.stringify(call), /secret/);
  assert.equal(call[2].timeout, 10000);
});
