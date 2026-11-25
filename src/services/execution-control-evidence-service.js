import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { assertExecutionControlContract } from '../domain/execution-control-contract.js';
import { sha256Text } from '../storage/checksum.js';
import { readJson } from '../storage/json-store.js';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { isAbsolute, relative, resolve, sep } from 'node:path';

function hashEvidence(value) {
  return sha256Text(`${JSON.stringify(value)}\n`);
}

function stableEvidence(run, fingerprint) {
  const evidence = {
    kind: 'execution_control_readback',
    runId: run.id,
    nodeKey: run.nodeKey,
    parameter: 'multi_shots',
    value: true,
    fingerprintSha256: fingerprint.sha256,
    checkedAt: run.verification.checkedAt
  };
  return { ...evidence, sha256: hashEvidence(evidence) };
}

export async function requireExecutionControlEvidence(root, fingerprint, expected = null) {
  if (fingerprint.executionControlContract === undefined) {
    const evidence = {
      kind: 'legacy_execution_control_not_required',
      strategy: 'legacy_unversioned',
      fingerprintSha256: fingerprint.sha256
    };
    return { ...evidence, sha256: hashEvidence(evidence) };
  }
  const control = assertExecutionControlContract(fingerprint.executionControlContract);
  if (control.executionUnitStrategy === 'user_authorized_reference_multi_shot') {
    if (fingerprint.generationContract?.request?.multi_shots !== undefined) {
      throw new Error('user-authorized reference multi-shot must not send a multi_shots parameter');
    }
    const auth = control.userAuthorization;
    const path = resolve(root, auth.artifactPath);
    const rel = relative(resolve(root), path);
    if (rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)) throw new Error('userAuthorization.artifactPath must stay inside the project');
    const actual = createHash('sha256').update(await readFile(path)).digest('hex');
    if (actual !== auth.sha256) throw new Error('user multi-shot authorization file changed after it was bound');
    const evidence = {
      kind: 'user_authorized_reference_multi_shot',
      authorizationSha256: auth.sha256,
      segmentId: auth.segmentId,
      controlRoute: auth.controlRoute,
      fingerprintSha256: fingerprint.sha256
    };
    const result = { ...evidence, sha256: hashEvidence(evidence) };
    if (expected && expected.sha256 !== result.sha256) throw new Error('user multi-shot authorization evidence changed after paid approval');
    return result;
  }
  if (control.executionUnitStrategy !== 'platform_multi_shot') {
    const evidence = {
      kind: 'execution_control_not_required',
      strategy: control.executionUnitStrategy,
      fingerprintSha256: fingerprint.sha256
    };
    return { ...evidence, sha256: hashEvidence(evidence) };
  }
  const generation = fingerprint.generationContract;
  if (generation?.provider !== 'libtv' || generation.request?.multi_shots !== true) {
    throw new Error('platform multi-shot control requires a LibTV request with multi_shots=true');
  }
  if (control.platformCapability.profileId !== fingerprint.videoModelProfileId
    && fingerprint.videoModelProfileId !== undefined) {
    throw new Error('platform multi-shot capability profile does not match the compiled video model profile');
  }
  const entries = await readdir(join(root, 'runs'), { withFileTypes: true })
    .catch(error => error.code === 'ENOENT' ? [] : Promise.reject(error));
  const candidates = [];
  for (const entry of entries) {
    if (!entry.isFile() || entry.name.startsWith('._') || !entry.name.endsWith('.json')) continue;
    const run = await readJson(join(root, 'runs', entry.name)).catch(() => null);
    if (run?.kind !== 'libtv_canvas_preparation'
      || run.status !== 'READY_FOR_USER_CANVAS_GENERATION'
      || run.fingerprint?.sha256 !== fingerprint.sha256
      || run.projectUuid !== generation.projectUuid
      || run.nodeName !== generation.nodeName
      || typeof run.nodeKey !== 'string'
      || run.verification?.snapshot?.settings?.multi_shots !== true) continue;
    candidates.push(run);
  }
  candidates.sort((left, right) => String(right.verification?.checkedAt ?? '').localeCompare(String(left.verification?.checkedAt ?? '')));
  if (candidates.length === 0) {
    throw new Error('platform multi-shot is unverified: prepare the exact LibTV node and read back multi_shots=true before paid approval');
  }
  const evidence = stableEvidence(candidates[0], fingerprint);
  if (expected && (expected.sha256 !== evidence.sha256 || expected.runId !== evidence.runId || expected.nodeKey !== evidence.nodeKey)) {
    throw new Error('execution control readback evidence changed after paid approval');
  }
  return evidence;
}
