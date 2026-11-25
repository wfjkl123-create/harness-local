import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { option } from './args.js';
import { sourceInventory } from '../services/source-inventory-service.js';
import { recordProbe, checkProbe } from '../services/capability-probe-service.js';
import { recordModeration, queryModeration } from '../services/moderation-matrix-service.js';
import { audioAlign } from '../services/audio-align-service.js';
import { initChain, showChain, approveChain, submitChunk, reconcileChunk, syncChunk, qcChunk, chainStatus } from '../services/source-chain-service.js';

const flag = (args, name) => args.includes(`--${name}`);

// H1: harness source-inventory --project <dir> --source <rel.mp4> --name <key> [--transcript <rel.json>] [--max-seconds 10]
export async function runSourceInventory(args) {
  const root = resolve(option(args, 'project'));
  const max = option(args, 'max-seconds', { required: false });
  return sourceInventory(root, {
    source: option(args, 'source'), name: option(args, 'name'),
    transcript: option(args, 'transcript', { required: false }),
    maxSeconds: max ? Number(max) : 10
  });
}

// H2: harness capability-probe record --project <dir> --input <rel.json>
//     harness capability-probe check --project <dir> --platform p --model m --route r
export async function runCapabilityProbe(args) {
  const [action, ...rest] = args;
  const root = resolve(option(rest, 'project'));
  if (action === 'record') return recordProbe(root, option(rest, 'input'));
  if (action === 'check') return checkProbe(root, { platform: option(rest, 'platform'), model: option(rest, 'model'), route: option(rest, 'route') });
  throw new Error('capability-probe action must be record or check');
}

// H3: harness source-chain <init|show|approve|submit|reconcile|sync|qc|status> --project <dir> ...
export async function runSourceChain(args) {
  const [action, ...rest] = args;
  const root = resolve(option(rest, 'project'));
  if (action === 'init') return initChain(root, option(rest, 'input'));
  const chain = option(rest, 'chain');
  if (action === 'show') return showChain(root, chain);
  if (action === 'status') return chainStatus(root, chain);
  const chunk = option(rest, 'chunk');
  if (action === 'approve') return approveChain(root, chain, { chunk, fingerprint: option(rest, 'fingerprint'), statement: option(rest, 'statement') });
  if (action === 'submit') return submitChunk(root, chain, chunk);
  if (action === 'reconcile') return reconcileChunk(root, chain, chunk, { jobId: option(rest, 'job-id', { required: false }), notCreated: flag(rest, 'not-created') });
  if (action === 'sync') return syncChunk(root, chain, chunk);
  if (action === 'qc') return qcChunk(root, chain, chunk);
  throw new Error('source-chain action must be init, show, approve, submit, reconcile, sync, qc or status');
}

// H5: harness moderation-matrix record --input <harness-relative json> | query [--content-class c] [--platform p]
export async function runModerationMatrix(args) {
  const [action, ...rest] = args;
  const harnessRoot = fileURLToPath(new URL('../..', import.meta.url));
  if (action === 'record') return recordModeration(harnessRoot, option(rest, 'input'));
  if (action === 'query') return queryModeration(harnessRoot, { contentClass: option(rest, 'content-class', { required: false }), platform: option(rest, 'platform', { required: false }) });
  throw new Error('moderation-matrix action must be record or query');
}

// H7: harness audio-align --project <dir> --generated <rel> --reference <rel> [--offset <seconds into reference>]
export async function runAudioAlign(args) {
  const offset = option(args, 'offset', { required: false });
  return audioAlign(resolve(option(args, 'project')), { generated: option(args, 'generated'), reference: option(args, 'reference'), offsetSeconds: offset ? Number(offset) : 0 });
}
