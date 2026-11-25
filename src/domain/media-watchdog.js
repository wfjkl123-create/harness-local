export const DEFAULT_WATCHDOG_THRESHOLDS = Object.freeze({ warn: 180_000, inspect: 300_000, stalled: 600_000 });

const TERMINAL = new Set(['COMPLETE', 'COMPLETED', 'SUCCESS', 'SUCCEEDED', 'GENERATED', 'FAILED', 'CANCELLED', 'CANCELED', 'INTERRUPTED', 'IDLE']);
const WAITING = new Set(['WAITING_USER', 'WAITING_APPROVAL', 'PLANNED', 'READY', 'DRAFT']);

export function watchdogThresholds(value = {}) {
  const result = { ...DEFAULT_WATCHDOG_THRESHOLDS, ...value };
  if (!['warn', 'inspect', 'stalled'].every(k => Number.isSafeInteger(result[k]) && result[k] > 0)
    || result.warn >= result.inspect || result.inspect >= result.stalled) throw new Error('watchdog thresholds must be positive and increasing');
  return result;
}

// Evidence classifications, never proof of failure and never a generation retry policy.
export function assessMediaWatchdog(subject, nowMs, thresholds = DEFAULT_WATCHDOG_THRESHOLDS) {
  const status = String(subject.status ?? '').toUpperCase();
  if (TERMINAL.has(status) || WAITING.has(status)) return { level: 'quiet', reason: status.toLowerCase(), action: 'none' };
  if (status === 'PENDING' && !subject.taskId) return { level: 'quiet', reason: 'pending', action: 'none' };
  if (['UNKNOWN', 'UNCERTAIN'].includes(status) && !subject.taskId) {
    return { level: 'attention', reason: 'submission_uncertain', action: 'reconcile_original_submission_do_not_retry' };
  }
  const progress = Date.parse(subject.lastObservedAt ?? subject.lastProgressAt ?? subject.updatedAt ?? '');
  if (!Number.isFinite(progress)) return { level: 'attention', reason: 'missing_progress_evidence', action: 'inspect_evidence' };
  if (progress > nowMs + 300_000) return { level: 'attention', reason: 'future_progress_timestamp', action: 'inspect_evidence' };
  const ageMs = Math.max(0, nowMs - progress);
  if (status === 'SUBMITTING' && !subject.taskId) {
    return ageMs < thresholds.warn
      ? { level: 'quiet', ageMs, reason: 'submission_in_flight', action: 'none' }
      : { level: 'attention', ageMs, reason: 'submission_uncertain', action: 'reconcile_original_submission_do_not_retry' };
  }
  const level = ageMs >= thresholds.stalled ? 'stalled' : ageMs >= thresholds.inspect ? 'inspect' : ageMs >= thresholds.warn ? 'warn' : 'quiet';
  const platform = Boolean(subject.taskId);
  return {
    level, ageMs,
    reason: level === 'quiet' ? (platform ? 'platform_observed' : 'recent_progress') : (platform ? 'platform_observation_stale' : subject.stage === 'tool_wait' ? 'tool_observation_stale' : 'model_observation_stale'),
    action: level === 'quiet' ? 'none' : platform ? 'query_original_task_do_not_retry' : 'inspect_request_and_checkpoint'
  };
}

// Prefixes contain only enough to identify structural envelope fields. Image strings are
// skipped by the streaming reader; their bytes are never parsed, retained or persisted.
export function rolloutEnvelope(prefix, complete = true, tail = prefix) {
  if (!complete) return null;
  const root = /^\s*\{\s*"timestamp"\s*:\s*"([0-9TZ:.+\-]+)"\s*,(?:\s*"ordinal"\s*:\s*\d+\s*,)?\s*"type"\s*:\s*"([a-z_]+)"\s*,\s*"payload"\s*:\s*\{/.exec(prefix);
  if (!root || !Number.isFinite(Date.parse(root[1]))) return null;
  const body = prefix.slice(root[0].length);
  const type = /^\s*"type"\s*:\s*"([a-z_]+)"/.exec(body)?.[1];
  // Only examine the header before content/arguments/output/summary. Quoted user text
  // cannot impersonate a role or phase in the envelope.
  const header = body.split(/"(?:content|arguments|input|output|summary|text|message)"\s*:/, 1)[0];
  return { timestamp: root[1], type: root[2], payloadType: type,
    role: /"role"\s*:\s*"(assistant|user|developer|system|tool)"/.exec(header)?.[1],
    phase: /"phase"\s*:\s*"(final_answer|commentary|final)"/.exec(header)?.[1]
      // Real response records put phase after content. A bounded suffix may only
      // match the final property directly followed by payload/root closure. It
      // cannot match JSON-escaped content or a content-array nested property.
      ?? /(?:^|,)\s*"phase"\s*:\s*"(final_answer|commentary|final)"\s*\}\s*\}\s*$/.exec(tail)?.[1] };
}

export function advanceRolloutObservation(previous, envelope) {
  if (!envelope) return previous;
  const { timestamp, type, payloadType, role, phase } = envelope;
  if (type === 'event_msg' && ['task_complete', 'task_completed', 'turn_aborted', 'turn_interrupted'].includes(payloadType)) {
    return { ...previous, status: 'IDLE', updatedAt: timestamp, lastProgressAt: timestamp, stage: 'idle' };
  }
  if (type === 'event_msg' && payloadType === 'task_started') {
    return { ...previous, status: 'RUNNING', updatedAt: timestamp, lastProgressAt: timestamp, stage: 'model_wait' };
  }
  if (type !== 'response_item') return previous;
  if (payloadType === 'message' && role === 'assistant' && ['final_answer', 'final'].includes(phase)) {
    return { ...previous, status: 'WAITING_USER', updatedAt: timestamp, lastProgressAt: timestamp, stage: 'waiting_user' };
  }
  if (payloadType === 'message' && role === 'user') return previous;
  if (previous.status !== 'RUNNING') return previous;
  if (['reasoning', 'message', 'custom_tool_call', 'function_call', 'custom_tool_call_output', 'function_call_output'].includes(payloadType)) {
    return { ...previous, updatedAt: timestamp, lastProgressAt: timestamp,
      stage: ['custom_tool_call', 'function_call'].includes(payloadType) ? 'tool_wait' : 'model_wait' };
  }
  return previous;
}
