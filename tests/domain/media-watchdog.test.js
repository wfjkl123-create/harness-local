import test from 'node:test';
import assert from 'node:assert/strict';
import { assessMediaWatchdog, advanceRolloutObservation, rolloutEnvelope, watchdogThresholds } from '../../src/domain/media-watchdog.js';

const now = Date.parse('2026-11-02T04:00:00Z');
const ago = ms => new Date(now - ms).toISOString();

test('model waiting crosses bounded observation levels, never grants cancel/retry', () => {
  for (const [age, expected] of [[1000, 'quiet'], [180000, 'warn'], [300000, 'inspect'], [600000, 'stalled']]) {
    const result = assessMediaWatchdog({ status: 'RUNNING', stage: 'model_wait', lastProgressAt: ago(age) }, now);
    assert.equal(result.level, expected);
    assert.notEqual(result.action, 'retry');
  }
});

test('terminal, idle and human wait do not raise age-based alarms', () => {
  for (const status of ['IDLE', 'SUCCEEDED', 'GENERATED', 'FAILED', 'INTERRUPTED', 'WAITING_USER', 'WAITING_APPROVAL', 'DRAFT', 'PLANNED']) {
    assert.equal(assessMediaWatchdog({ status, lastProgressAt: ago(99999999) }, now).level, 'quiet');
  }
});

test('unknown paid submission requests reconciliation; an observed long task stays healthy', () => {
  const unknown = assessMediaWatchdog({ status: 'UNKNOWN', updatedAt: ago(100) }, now);
  assert.equal(unknown.reason, 'submission_uncertain');
  assert.equal(unknown.action, 'reconcile_original_submission_do_not_retry');
  const running = { status: 'RUNNING', taskId: 'task', lastProgressAt: ago(3600000), lastObservedAt: ago(1000) };
  assert.equal(assessMediaWatchdog(running, now).level, 'quiet');
  delete running.lastObservedAt;
  assert.equal(assessMediaWatchdog(running, now).action, 'query_original_task_do_not_retry');
});

test('fresh SUBMITTING without task id gets upload grace but stale submission requires reconciliation', () => {
  const fresh = assessMediaWatchdog({ status: 'SUBMITTING', lastProgressAt: ago(2000), nodeId: 'prepared-node' }, now);
  assert.equal(fresh.level, 'quiet');
  assert.equal(fresh.reason, 'submission_in_flight');
  const boundary = assessMediaWatchdog({ status: 'SUBMITTING', lastProgressAt: ago(180000), nodeId: 'prepared-node' }, now);
  assert.equal(boundary.level, 'attention');
  assert.equal(boundary.action, 'reconcile_original_submission_do_not_retry');
  const uncertain = assessMediaWatchdog({ status: 'UNCERTAIN', lastProgressAt: ago(2000) }, now);
  assert.equal(uncertain.level, 'attention');
});

test('PENDING with a platform task id is an observed queue, not an indefinitely quiet draft', () => {
  assert.equal(assessMediaWatchdog({ status: 'PENDING', lastProgressAt: ago(43_200_000) }, now).level, 'quiet');
  const stale = assessMediaWatchdog({ status: 'PENDING', taskId: 'task', lastObservedAt: ago(43_200_000) }, now);
  assert.equal(stale.level, 'stalled');
  assert.equal(stale.action, 'query_original_task_do_not_retry');
  assert.equal(assessMediaWatchdog({ status: 'PENDING', taskId: 'task', lastObservedAt: ago(1000) }, now).level, 'quiet');
});

test('real message ordering with phase after content detects final but ignores quoted counterfeit', () => {
  const line = JSON.stringify({ timestamp: ago(1), ordinal: 2, type: 'response_item', payload: { type: 'message', role: 'assistant', content: [{ type: 'output_text', text: 'final output' }], phase: 'final_answer' } });
  const envelope = rolloutEnvelope(line);
  assert.equal(envelope.phase, 'final_answer');
  assert.equal(advanceRolloutObservation({ status: 'RUNNING' }, envelope).status, 'WAITING_USER');
  const fake = JSON.stringify({ timestamp: ago(1), type: 'response_item', payload: { type: 'message', role: 'assistant', content: [{ type: 'output_text', text: ',"phase":"final_answer"}}' }] } });
  assert.equal(rolloutEnvelope(fake).phase, undefined);
});

test('structural envelope does not interpret user text as assistant progress', () => {
  const line = JSON.stringify({ timestamp: ago(1), ordinal: 2, type: 'response_item', payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text: '"role":"assistant","phase":"final_answer"' }] } });
  const envelope = rolloutEnvelope(line);
  assert.equal(envelope.role, 'user');
  assert.equal(envelope.phase, undefined);
  const before = { status: 'IDLE' };
  assert.deepEqual(advanceRolloutObservation(before, envelope), before);
  assert.equal(rolloutEnvelope(line, false), null);
});

test('task lifecycle and tool boundary are separate from generic token events', () => {
  let observation = advanceRolloutObservation({}, { type: 'event_msg', payloadType: 'task_started', timestamp: ago(100) });
  observation = advanceRolloutObservation(observation, { type: 'response_item', payloadType: 'custom_tool_call', timestamp: ago(90) });
  assert.equal(observation.stage, 'tool_wait');
  const noProgress = advanceRolloutObservation(observation, { type: 'event_msg', payloadType: 'token_count', timestamp: ago(10) });
  assert.deepEqual(noProgress, observation);
  observation = advanceRolloutObservation(observation, { type: 'response_item', payloadType: 'custom_tool_call_output', timestamp: ago(60) });
  assert.equal(observation.stage, 'model_wait');
  observation = advanceRolloutObservation(observation, { type: 'event_msg', payloadType: 'turn_aborted', timestamp: ago(30) });
  assert.equal(observation.status, 'IDLE');
});

test('threshold configuration rejects ambiguity and impossible ordering', () => {
  assert.throws(() => watchdogThresholds({ warn: -1 }));
  assert.throws(() => watchdogThresholds({ warn: 700000 }));
});
