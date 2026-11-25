import test from 'node:test';
import assert from 'node:assert/strict';
import { terminalProviderObservation } from '../../src/commands/generate-video-cli.js';

test('terminal observation is a strict allowlist, never raw payload or billing inference', () => {
  const start = Date.now();
  const r = terminalProviderObservation({ taskId: 'task-001', status: 'SUCCESS',
    prompt: 'private-prompt', apiKey: 'secret', outputs: [{ url: 'https://private-output' }],
    actualCost: 99, refund: 99, queueStart: 1, queueEnd: 2, nested: { token: 'secret' }
  }, 'task-001');
  assert.equal(r.reportedTaskId, 'task-001');
  assert.equal(r.reportedStatusField, 'status');
  assert.ok(Date.parse(r.observedAt) >= start && Date.parse(r.observedAt) <= Date.now());
  assert.equal(r.timeBasis, 'local_response_observation');
  assert.equal(r.actualDebitVerified, false);
  assert.equal(r.refundVerified, false);
  assert.equal(r.providerQueueIntervalVerified, false);
  assert.deepEqual(Object.keys(r).sort(), ['schemaVersion','provider','observedAt','timeBasis','taskId','taskIdBasis',
    'reportedStatus','reportedStatusField','providerQueueIntervalVerified','actualDebitVerified','refundVerified',
    'reportedTaskId','reportedTaskIdField'].sort());
  assert.doesNotMatch(JSON.stringify(r), /private|secret|actualCost|queueStart|queueEnd/);
});

test('taskStatus is labeled accurately; unmatching reported ID is never bound', () => {
  const r = terminalProviderObservation({ taskStatus: 'SUCCESS' }, 'task-001');
  assert.equal(r.reportedStatusField, 'taskStatus');
  assert.equal(r.taskIdBasis, 'persisted_query_task_id');
  assert.equal(r.reportedTaskId, undefined);
  assert.doesNotMatch(JSON.stringify(r), /foreign-task|secret/);
  assert.equal(terminalProviderObservation({ taskStatus: 'SUCCESS', taskId: 'foreign-task' }, 'task-001'), null);
  assert.equal(terminalProviderObservation({ status: 'SUCCESS', taskId: 'task-001', task_id: 'foreign-task' }, 'task-001'), null);
});

test('missing, malformed or nonterminal status does not invent terminal evidence', () => {
  for (const v of [null, {}, { status: 'RUNNING' }, { status: { value: 'SUCCESS' } }, { status: 'private-prompt' }]) {
    assert.equal(terminalProviderObservation(v, 'task-001'), null);
  }
  assert.equal(terminalProviderObservation({status:'SUCCESS'}, 'https://secret'), null);
});

test('unreadable optional telemetry returns no observation instead of throwing', () => {
  const hostile = Object.defineProperty({}, 'status', {get() {throw new Error('telemetry unavailable');}});
  assert.equal(terminalProviderObservation(hostile, 'task-001'), null);
});
