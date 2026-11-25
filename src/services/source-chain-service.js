import { readFile, mkdir, stat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { readJson, writeJsonAtomic } from '../storage/json-store.js';
import { withProjectLock } from '../storage/project-lock.js';
import { probeVideo, decodeFrames, decodeAudioMono, extractFramePng, renderContactSheet } from '../adapters/ffmpeg-media.js';
import { createHiggsfieldAdapter } from '../adapters/higgsfield-adapter.js';
import { validatePlan, chunkFingerprint, submitGate, PREV_LAST_FRAME } from '../domain/chain-plan.js';
import { meanAbsDiff, unexplainedJumps, rmsEnvelope, audioAlignment, evaluateChunk } from '../domain/chain-qc.js';
import { readProbes } from './capability-probe-service.js';
import { probeCoverage } from '../domain/capability-probe.js';
import { insideProject, safeKey } from './source-chain-paths.js';
import { referenceConflicts } from '../domain/reference-conflict.js';

const safe = async fn => { try { return await fn(); } catch { return null; } };
const conflicts = (c, text) => referenceConflicts({ prompt: text ?? '', referenceActions: c.referenceActions ?? [], productRefs: c.productRefs ?? [] });

const FPS = 30;
const packageFingerprint = (plan, state) => createHash('sha256').update(plan.chunks.map(c => state[c.key].fingerprint).join('|')).digest('hex').slice(0, 16);
const dirOf = id => `chains/${safeKey(id, 'chain id')}`;

async function load(root, chainId) {
  const dir = dirOf(chainId);
  return { dir, plan: await readJson(insideProject(root, `${dir}/plan.json`)), state: await readJson(insideProject(root, `${dir}/state.json`)) };
}
const saveState = (root, dir, state) => writeJsonAtomic(insideProject(root, `${dir}/state.json`), state);
const prompts = async (root, plan) => Object.fromEntries(await Promise.all(plan.chunks.map(async c => [c.prompt, await readFile(insideProject(root, c.prompt), 'utf8').catch(() => '')])));

/** The exact flags a chunk is submitted with; cost must see the same media (reference video doubles the Wan price). */
const jobParams = (plan, chunk, ref1) => [['--duration', chunk.duration], ['--resolution', plan.resolution], ['--aspect_ratio', plan.aspectRatio],
  ...[ref1, ...chunk.refs].filter(Boolean).map(id => ['--image-references', id]),
  ['--video-references', chunk.sourceClipUpload], ['--audio-references', chunk.sourceAudioUpload]];
/** Before the previous chunk passes QC its real last frame does not exist yet; price with a same-count stand-in image. */
const costRef1 = (plan, chunk) => chunk.ref1 !== PREV_LAST_FRAME ? chunk.ref1
  : chunk.refs[0] ?? plan.chunks.map(c => c.ref1).find(r => r && r !== PREV_LAST_FRAME) ?? null;

function locate(plan, key) {
  const index = plan.chunks.findIndex(c => c.key === key);
  if (index < 0) throw new Error(`unknown chunk ${key}`);
  return index;
}

/** Register or update a chain plan. Unchanged chunks keep their state; changed ones go back to planned. */
export async function initChain(root, inputRel) {
  const plan = JSON.parse(await readFile(insideProject(root, inputRel), 'utf8'));
  const texts = await prompts(root, plan);
  const errors = validatePlan(plan, { promptTexts: texts, maxSeconds: plan.maxSeconds ?? 10 });
  if (errors.length) throw new Error(`invalid chain plan: ${errors.join('; ')}`);
  for (const c of plan.chunks) for (const f of ['sourceClip', 'sourceAudio']) await stat(insideProject(root, c[f]));
  const dir = dirOf(plan.id);
  return withProjectLock(root, async () => {
    let state = {};
    try { state = await readJson(insideProject(root, `${dir}/state.json`)); } catch (error) { if (error.code !== 'ENOENT') throw error; }
    const next = {};
    for (const c of plan.chunks) {
      const fingerprint = chunkFingerprint(plan, c, texts[c.prompt]);
      const prior = state[c.key];
      next[c.key] = prior && prior.fingerprint === fingerprint ? prior
        : { status: 'planned', fingerprint, attempts: prior?.attempts ?? [], replaced: prior ? { fingerprint: prior.fingerprint, status: prior.status } : undefined };
    }
    await mkdir(insideProject(root, dir), { recursive: true });
    await writeJsonAtomic(insideProject(root, `${dir}/plan.json`), plan);
    await saveState(root, dir, next);
    return { kind: 'source_chain', id: plan.id, chunks: plan.chunks.map(c => ({ key: c.key, duration: c.duration, fingerprint: next[c.key].fingerprint, status: next[c.key].status, warnings: conflicts(c, texts[c.prompt]) })) };
  });
}

/** Everything the user must see before authorizing: full prompt, media, params, fingerprint. */
export async function showChain(root, chainId, adapter = createHiggsfieldAdapter()) {
  const { plan, state } = await load(root, chainId);
  const texts = await prompts(root, plan);
  const probe = probeCoverage(await readProbes(root), plan);
  const costs = await Promise.all(plan.chunks.map(c => safe(() => adapter.cost({ model: plan.model, params: jobParams(plan, c, costRef1(plan, c)) }))));
  const known = costs.filter(Number.isFinite);
  return {
    kind: 'source_chain_package',
    estimatedCredits: known.length === costs.length ? known.reduce((a, b) => a + b, 0) : null, id: plan.id, packageFingerprint: packageFingerprint(plan, state), platform: plan.platform, model: plan.model, resolution: plan.resolution, aspectRatio: plan.aspectRatio, route: plan.route,
    probe,
    chunks: plan.chunks.map(c => ({
      key: c.key, source: `${c.sourceStart}–${c.sourceEnd}s`, duration: c.duration,
      ref1: c.ref1 === PREV_LAST_FRAME ? '上一段通过检查后的真实末帧' : c.ref1, refs: c.refs,
      sourceClip: c.sourceClipUpload, sourceAudio: c.sourceAudioUpload,
      fingerprint: state[c.key].fingerprint, status: state[c.key].status, estimatedCredits: costs[plan.chunks.indexOf(c)],
      warnings: conflicts(c, texts[c.prompt]), prompt: texts[c.prompt]
    }))
  };
}

/** Records the user's explicit authorization for the shown fingerprints (one submit each). */
export async function approveChain(root, chainId, { chunk, fingerprint, statement }) {
  if (typeof statement !== 'string' || !statement.trim()) throw new Error('--statement must quote the user authorization');
  const { dir, plan, state } = await load(root, chainId);
  const keys = chunk === 'all' ? plan.chunks.map(c => c.key) : [plan.chunks[locate(plan, chunk)].key];
  if (chunk === 'all' && fingerprint !== packageFingerprint(plan, state)) throw new Error(`整条授权需要 chain show 给出的 packageFingerprint（当前 ${packageFingerprint(plan, state)}）`);
  return withProjectLock(root, async () => {
    for (const key of keys) {
      const s = state[key];
      if (chunk !== 'all' && s.fingerprint !== fingerprint) throw new Error(`fingerprint mismatch for ${key}: current ${s.fingerprint}`);
      if (s.status !== 'planned') continue;
      Object.assign(s, { status: 'approved', approvedFingerprint: s.fingerprint, approval: { statement: statement.trim(), at: new Date().toISOString() } });
    }
    await saveState(root, dir, state);
    return { kind: 'source_chain_approval', id: plan.id, approved: keys.filter(k => state[k].status === 'approved') };
  });
}

export async function submitChunk(root, chainId, key, adapter = createHiggsfieldAdapter()) {
  const { dir, plan, state } = await load(root, chainId);
  const index = locate(plan, key);
  const chunk = plan.chunks[index];
  const text = await readFile(insideProject(root, chunk.prompt), 'utf8');
  const fingerprint = chunkFingerprint(plan, chunk, text);
  const probe = plan.isProbe ? { ok: true } : probeCoverage(await readProbes(root), plan);
  const gate = submitGate({ chunks: plan.chunks, index, state, fingerprint, probe });
  if (!gate.ok) return { kind: 'source_chain_submit', key, submitted: false, reason: gate.reason };
  const s = state[key];
  const estimatedCredits = await safe(() => adapter.cost({ model: plan.model, params: jobParams(plan, chunk, gate.ref1) }));
  const balanceBefore = await safe(() => adapter.balance());
  s.status = 'submitting';
  s.attempts.push({ fingerprint, ref1: gate.ref1, at: new Date().toISOString(), created: null, estimatedCredits, balanceBefore });
  await saveState(root, dir, state);
  const params = jobParams(plan, chunk, gate.ref1);
  let result;
  try { result = await adapter.createJob({ model: plan.model, prompt: text, params }); }
  catch (error) { result = { code: -1, jobId: null, message: error.message }; }
  const attempt = s.attempts.at(-1);
  if (result.jobId) { Object.assign(attempt, { created: true, jobId: result.jobId }); Object.assign(s, { status: 'submitted', jobId: result.jobId }); }
  else { s.status = 'submit_unknown'; attempt.message = result.message; }
  await saveState(root, dir, state);
  return { kind: 'source_chain_submit', key, submitted: Boolean(result.jobId), status: s.status, jobId: result.jobId, ref1: gate.ref1,
    note: result.jobId ? '' : '未拿到任务号：先在平台核实是否创建，再 chain reconcile；禁止直接重提' };
}

/** After human verification on the platform: attach the real job id, or confirm nothing was created. */
export async function reconcileChunk(root, chainId, key, { jobId, notCreated }) {
  const { dir, plan, state } = await load(root, chainId);
  const s = state[plan.chunks[locate(plan, key)].key];
  if (s.status !== 'submit_unknown') throw new Error(`chunk ${key} is ${s.status}, not submit_unknown`);
  const attempt = s.attempts.at(-1);
  if (jobId) { Object.assign(attempt, { created: true, jobId, reconciled: true }); Object.assign(s, { status: 'submitted', jobId }); }
  else if (notCreated) { Object.assign(attempt, { created: false, reconciled: true }); s.status = 'approved'; }
  else throw new Error('reconcile needs --job-id or --not-created');
  await saveState(root, dir, state);
  return { kind: 'source_chain_reconcile', key, status: s.status };
}

export async function syncChunk(root, chainId, key, adapter = createHiggsfieldAdapter()) {
  const { dir, plan, state } = await load(root, chainId);
  const s = state[plan.chunks[locate(plan, key)].key];
  if (s.status !== 'submitted') return { kind: 'source_chain_sync', key, status: s.status };
  const job = await adapter.getJob(s.jobId);
  const attempt = s.attempts.at(-1);
  if (['completed', 'failed', 'nsfw', 'canceled', 'cancelled'].includes(job.status)) {
    attempt.platformStatus = job.status;
    attempt.balanceAfter = await safe(() => adapter.balance());
    attempt.charged = job.status === 'completed' ? attempt.estimatedCredits : 0; // failed/nsfw jobs are not charged on Higgsfield
  }
  if (job.status === 'completed' && job.url) {
    const rel = `${dir}/${key}.mp4`;
    await adapter.download(job.url, insideProject(root, rel));
    Object.assign(s, { status: 'generated', output: rel, url: job.url });
  } else if (['failed', 'nsfw', 'canceled', 'cancelled'].includes(job.status)) {
    Object.assign(s, { status: 'generation_failed', failure: job.status });
  }
  await saveState(root, dir, state);
  return { kind: 'source_chain_sync', key, status: s.status, platformStatus: job.status };
}

const media = { probeVideo, decodeFrames, decodeAudioMono, extractFramePng, renderContactSheet };

export async function qcChunk(root, chainId, key, adapter = createHiggsfieldAdapter(), m = media) {
  const { dir, plan, state } = await load(root, chainId);
  const index = locate(plan, key);
  const chunk = plan.chunks[index];
  const s = state[chunk.key];
  if (!['generated', 'qc_failed'].includes(s.status)) throw new Error(`chunk ${key} is ${s.status}; nothing to check`);
  const gen = insideProject(root, s.output);
  const size = { width: 96, height: 170, fps: FPS };
  const genFrames = (await m.decodeFrames(gen, size)).frames;
  const refFrames = (await m.decodeFrames(insideProject(root, chunk.sourceClip), size)).frames;
  let seam = null;
  if (index > 0) {
    const prev = state[plan.chunks[index - 1].key];
    const prevFrames = (await m.decodeFrames(insideProject(root, prev.output), size)).frames;
    seam = meanAbsDiff(prevFrames.at(-1), genFrames[0]);
  }
  const { jumps, referenceCuts } = unexplainedJumps(genFrames, refFrames, FPS);
  const audio = audioAlignment(rmsEnvelope(await m.decodeAudioMono(gen), 16000, 10), rmsEnvelope(await m.decodeAudioMono(insideProject(root, chunk.sourceAudio)), 16000, 10));
  const info = await m.probeVideo(gen);
  const verdict = evaluateChunk({ seam, jumps, audio, generatedDuration: info.duration, expectedDuration: chunk.duration });
  const sheet = `${dir}/${key}-sheet.png`;
  await m.renderContactSheet(gen, insideProject(root, sheet), { step: 0.5, width: 160, cols: 10, count: Math.ceil(info.duration / 0.5) }).catch(() => {});
  const report = { seam, referenceCuts, jumps, audio, ...verdict, contactSheet: sheet, checkedAt: new Date().toISOString() };
  s.qc = report;
  if (verdict.pass) {
    const last = `${dir}/${key}-last.png`;
    await m.extractFramePng(gen, insideProject(root, last), -0.08);
    s.lastFrame = last;
    s.lastFrameUpload = await adapter.upload(insideProject(root, last));
    s.status = 'qc_passed';
  } else s.status = 'qc_failed';
  await saveState(root, dir, state);
  return { kind: 'source_chain_qc', key, pass: verdict.pass, failures: verdict.failures, seam, jumps, humanChecks: verdict.humanChecks, contactSheet: sheet, lastFrameUpload: s.lastFrameUpload ?? null };
}

export async function chainStatus(root, chainId) {
  const { plan, state } = await load(root, chainId);
  const attempts = plan.chunks.flatMap(c => state[c.key].attempts ?? []);
  const sum = f => attempts.reduce((a, x) => a + (Number.isFinite(x[f]) ? x[f] : 0), 0);
  return { kind: 'source_chain_status', id: plan.id,
    credits: { submittedAttempts: attempts.filter(a => a.created).length, charged: sum('charged'), pendingEstimate: attempts.filter(a => a.created && a.charged === undefined).reduce((t, a) => t + (a.estimatedCredits ?? 0), 0), uncharged: attempts.filter(a => a.charged === 0).length },
    chunks: plan.chunks.map(c => ({ key: c.key, status: state[c.key].status, fingerprint: state[c.key].fingerprint, jobId: state[c.key].jobId ?? null, qcPass: state[c.key].qc?.pass ?? null })) };
}
