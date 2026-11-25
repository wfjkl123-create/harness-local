import { assertCleanContextPromptAuditModel } from '../adapters/opencodex-audit-adapter.js';
import { assertExternalAuditCreditsExecutionPolicy, assertExternalAuditExecutionPolicy } from './external-audit-execution-policy.js';

const SHA256 = /^[a-f0-9]{64}$/;

function text(value, field) {
  if (typeof value !== 'string' || value.trim() === '') throw new TypeError(`${field} must be a non-empty string`);
  return value;
}

function sha(value, field) {
  if (!SHA256.test(value ?? '')) throw new TypeError(`${field} must be a lowercase SHA-256`);
  return value;
}

function budget(value) {
  if (!value || !['USD', 'CREDITS'].includes(value.unit)) throw new TypeError('budget.unit must be USD or CREDITS');
  for (const key of ['perCallLimit', 'totalLimit']) {
    if (!Number.isFinite(value[key]) || value[key] <= 0) throw new TypeError(`budget.${key} must be positive`);
  }
  if (value.perCallLimit > value.totalLimit) throw new Error('per-call limit cannot exceed total limit');
  return value;
}

function permissions(value) {
  if (value?.readOnly !== true) throw new Error('third-party prompt audit must be read-only');
  for (const field of ['automaticRetries', 'imageGeneration', 'videoGeneration', 'externalMessages']) {
    if (value[field] !== false) throw new Error(`permissions.${field} must be false`);
  }
  return value;
}

function fileBinding(value, field) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError(`${field} must be an object`);
  text(value.path, `${field}.path`);
  sha(value.sha256, `${field}.sha256`);
  return value;
}

export function assertThirdPartyPromptAuditApproval(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError('third-party prompt audit approval must be an object');
  text(value.id, 'id');
  if (value.kind !== 'third_party_prompt_audit_approval_v1') throw new TypeError('kind must be third_party_prompt_audit_approval_v1');
  if (value.actor !== 'human' || value.decision !== 'approved') throw new Error('third-party prompt audit requires explicit human approval');
  text(value.projectId, 'projectId');
  text(value.segmentId, 'segmentId');
  assertCleanContextPromptAuditModel(value.model);
  if (value.maxCalls !== 1) throw new Error('third-party prompt audit approval must authorize exactly one call');
  const approvedBudget = budget(value.budget);
  if (approvedBudget.unit === 'USD') assertExternalAuditExecutionPolicy(value.executionPolicy, approvedBudget.perCallLimit);
  else assertExternalAuditCreditsExecutionPolicy(value.executionPolicy, approvedBudget.perCallLimit);
  permissions(value.permissions);
  if (!value.binding || typeof value.binding !== 'object' || Array.isArray(value.binding)) throw new TypeError('binding must be an object');
  fileBinding(value.binding.brief, 'binding.brief');
  fileBinding(value.binding.prompt, 'binding.prompt');
  fileBinding(value.binding.package, 'binding.package');
  sha(value.binding.mediaBindingSha256, 'binding.mediaBindingSha256');
  text(value.approvedAt, 'approvedAt');
  if (Number.isNaN(Date.parse(value.approvedAt))) throw new TypeError('approvedAt must be a date-time');
  return value;
}

export function assertThirdPartyPromptAudit(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError('third-party prompt audit must be an object');
  if (value.kind !== 'third_party_prompt_audit_v1') throw new TypeError('kind must be third_party_prompt_audit_v1');
  for (const field of ['id', 'projectId', 'segmentId', 'provider', 'model', 'sessionId', 'runId', 'briefPath', 'reportPath', 'reviewedAt']) text(value[field], field);
  if (!Number.isInteger(value.revision) || value.revision < 1) throw new TypeError('revision must be a positive integer');
  if (!['PASS', 'FAIL'].includes(value.decision)) throw new TypeError('decision must be PASS or FAIL');
  if (value.cleanZeroContext !== true || value.contextMode !== 'isolated_prompt_bundle') throw new Error('third-party prompt audit must use an isolated clean context');
  for (const field of ['briefSha256', 'reportSha256', 'promptSha256', 'packageSha256', 'mediaBindingSha256']) sha(value[field], field);
  if (Number.isNaN(Date.parse(value.reviewedAt))) throw new TypeError('reviewedAt must be a date-time');
  return value;
}
