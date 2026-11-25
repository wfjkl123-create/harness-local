import { createHash } from 'node:crypto';

export const IMAGE_CONTEXT_MAX_JSON_BYTES = 64 * 1024;
export const IMAGE_CONTEXT_MAX_HANDOFF_BYTES = 8 * 1024;
export const IMAGE_CONTEXT_STATUSES = ['PLANNED', 'SUBMITTING', 'RUNNING', 'GENERATED', 'SUCCEEDED', 'FAILED', 'UNKNOWN'];
const object = value => value && typeof value === 'object' && !Array.isArray(value);
const sha = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);

export function safeImageContextText(value, name, max = 4096) {
  if (typeof value !== 'string' || !value.trim() || Buffer.byteLength(value) > max || /data\s*:|base64|[A-Za-z0-9+/]{256,}={0,2}/i.test(value)) {
    throw new Error(`${name} must be bounded plain text without inline image data`);
  }
  return value;
}

export function assertImageContextId(id) {
  if (typeof id !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/.test(id)) throw new Error('invalid image context id');
  return id;
}

function assertRelativePath(value, name) {
  safeImageContextText(value, name, 1024);
  if (value.startsWith('/') || value.includes('\\') || value.split('/').some(part => !part || part === '..' || part === '.')) throw new Error(`${name} must be a project-relative path`);
}

export function assertImageContextManifest(value) {
  if (!object(value) || value.schemaVersion !== 1) throw new Error('invalid image context manifest');
  assertImageContextId(value.id);
  safeImageContextText(value.purpose, 'purpose', 1024);
  safeImageContextText(value.model, 'model', 160);
  assertRelativePath(value.promptPath, 'promptPath');
  if (value.maxSubmissions !== 1 || value.autoRetry !== false) throw new Error('image context requires one submission and no automatic retry');
  if (!Array.isArray(value.inputBindings) || value.inputBindings.length > 16) throw new Error('inputBindings must contain at most 16 images');
  const ids = new Set();
  for (const binding of value.inputBindings) {
    if (!object(binding)) throw new Error('invalid image input binding');
    assertImageContextId(binding.id);
    if (ids.has(binding.id)) throw new Error('duplicate image input binding');
    ids.add(binding.id);
    assertRelativePath(binding.path, 'input path');
    safeImageContextText(binding.role, 'input role', 512);
    if (!sha(binding.sha256)) throw new Error('input SHA256 is required');
  }
  if (value.parameters !== undefined && !object(value.parameters)) throw new Error('parameters must be an object');
  if (value.contextPolicy !== undefined && (!object(value.contextPolicy) || value.contextPolicy.transport !== 'libtv-node-references' || value.contextPolicy.mainThreadImageBytes !== 0)) {
    throw new Error('contextPolicy must declare LibTV node references with zero main-thread image bytes');
  }
  const serialized = JSON.stringify(value);
  if (Buffer.byteLength(serialized) > IMAGE_CONTEXT_MAX_JSON_BYTES || /data\s*:|base64|[A-Za-z0-9+/]{256,}={0,2}/i.test(serialized)) throw new Error('manifest must be bounded and contain no inline image data');
  return value;
}

export function imageContextFingerprint(manifest) {
  const canonical = value => Array.isArray(value) ? value.map(canonical) : object(value)
    ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])])) : value;
  return createHash('sha256').update(JSON.stringify(canonical(manifest))).digest('hex');
}

export function imageContextByteBudget(manifest, { warningBytes = 8 * 1024 * 1024, maxBytes = 12 * 1024 * 1024 } = {}) {
  if (!Number.isSafeInteger(warningBytes) || warningBytes <= 0 || !Number.isSafeInteger(maxBytes) || maxBytes < warningBytes) throw new Error('invalid image context byte budget');
  const inputBase64Bytes = manifest.inputBindings.reduce((sum, input) => {
    if (!Number.isSafeInteger(input.bytes) || input.bytes < 0) throw new Error('invalid input byte size');
    return sum + Math.ceil(input.bytes / 3) * 4 + 64;
  }, 0);
  const nodeReferencesOnly = manifest.contextPolicy?.transport === 'libtv-node-references' && manifest.contextPolicy.mainThreadImageBytes === 0;
  const mainThreadImageBytes = nodeReferencesOnly ? 0 : inputBase64Bytes;
  const estimatedRequestBytes = mainThreadImageBytes + (manifest.promptBytes ?? 0) + Buffer.byteLength(JSON.stringify(manifest));
  return { estimatedRequestBytes, inputBase64Bytes, sourceImageBytes: manifest.inputBindings.reduce((sum, input) => sum + input.bytes, 0), mainThreadImageBytes, warningBytes, maxBytes,
    level: estimatedRequestBytes > maxBytes ? 'exceeded' : estimatedRequestBytes > warningBytes ? 'warning' : 'within',
    scope: nodeReferencesOnly ? 'libtv_node_references_main_thread_metadata_only' : 'selected_inputs_only_conservative_inline_estimate',
    enforcementBoundary: nodeReferencesOnly ? 'caller must upload/bind through the LibTV CLI without inlining source images into the main model history' : 'current selected inline inputs only', platformLimitClaimed: false };
}

export function assertImageContextTransition(current, next) {
  const allowed = { SUBMITTING: ['SUBMITTING', 'RUNNING', 'GENERATED', 'SUCCEEDED', 'FAILED', 'UNKNOWN'], RUNNING: ['RUNNING', 'GENERATED', 'SUCCEEDED', 'FAILED', 'UNKNOWN'], UNKNOWN: ['RUNNING', 'GENERATED', 'SUCCEEDED', 'FAILED', 'UNKNOWN'], GENERATED: ['GENERATED', 'SUCCEEDED'], SUCCEEDED: ['SUCCEEDED'], FAILED: ['FAILED'] };
  if (!IMAGE_CONTEXT_STATUSES.includes(next) || !allowed[current]?.includes(next)) throw new Error(`invalid image context transition ${current} -> ${next}`);
}
