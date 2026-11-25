// Pure validation and fingerprinting for chained source-modification generation
// (each chunk's first frame = previous chunk's real last frame).
import { createHash } from 'node:crypto';

export const PREV_LAST_FRAME = 'prev-last-frame';
export const CHUNK_STATES = Object.freeze(['planned', 'approved', 'submitting', 'submit_unknown', 'submitted', 'generation_failed', 'generated', 'qc_failed', 'qc_passed']);
const KEY = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const UPLOAD = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function validatePlan(plan, { promptTexts = {}, maxSeconds = 10 } = {}) {
  const errors = [];
  if (!KEY.test(plan?.id ?? '')) errors.push('plan.id must be a short key');
  for (const field of ['platform', 'model', 'route', 'resolution', 'aspectRatio']) if (typeof plan?.[field] !== 'string' || !plan[field]) errors.push(`plan.${field} is required`);
  const chunks = Array.isArray(plan?.chunks) ? plan.chunks : [];
  if (!chunks.length) errors.push('plan.chunks must not be empty');
  const keys = new Set(); const promptHashes = new Map();
  chunks.forEach((chunk, i) => {
    const where = `chunks[${i}]`;
    if (!KEY.test(chunk?.key ?? '') || keys.has(chunk.key)) errors.push(`${where}.key must be unique`); else keys.add(chunk.key);
    if (!Number.isInteger(chunk?.duration) || chunk.duration < 2 || chunk.duration > maxSeconds) errors.push(`${where}.duration must be an integer 2–${maxSeconds} seconds`);
    if (!(chunk?.sourceEnd > chunk?.sourceStart)) errors.push(`${where}.sourceStart/sourceEnd invalid`);
    else if (Math.abs(chunk.sourceEnd - chunk.sourceStart - chunk.duration) > 0.5) errors.push(`${where} source span ${(chunk.sourceEnd - chunk.sourceStart).toFixed(2)}s does not match duration ${chunk.duration}s`);
    if (i > 0 && Math.abs(chunk.sourceStart - chunks[i - 1].sourceEnd) > 0.05) errors.push(`${where}.sourceStart must continue from the previous chunk end`);
    for (const f of ['prompt', 'sourceClip', 'sourceAudio']) if (typeof chunk?.[f] !== 'string' || !chunk[f]) errors.push(`${where}.${f} (project-relative path) is required`);
    for (const f of ['sourceClipUpload', 'sourceAudioUpload']) if (!UPLOAD.test(chunk?.[f] ?? '')) errors.push(`${where}.${f} must be an upload id`);
    if (i === 0 && !UPLOAD.test(chunk?.ref1 ?? '')) errors.push(`${where}.ref1 must be an upload id (the real frame the chain starts from)`);
    if (i > 0 && chunk?.ref1 !== PREV_LAST_FRAME && !UPLOAD.test(chunk?.ref1 ?? '')) errors.push(`${where}.ref1 must be "${PREV_LAST_FRAME}" or an upload id`);
    if (!Array.isArray(chunk?.refs) || chunk.refs.length > 3 || !chunk.refs.every(r => UPLOAD.test(r))) errors.push(`${where}.refs must be 0–3 upload ids`);
    if (chunk?.productRefs !== undefined && (!Array.isArray(chunk.productRefs) || !chunk.productRefs.every(r => chunk.refs?.includes(r)))) errors.push(`${where}.productRefs must be a subset of refs`);
    if (chunk?.referenceActions !== undefined && !Array.isArray(chunk.referenceActions)) errors.push(`${where}.referenceActions must be a list (from the source inventory)`);
    const text = promptTexts[chunk?.prompt];
    if (typeof text !== 'string' || !text.trim()) errors.push(`${where}.prompt file is empty or unreadable`);
    else {
      if (!text.includes(`${chunk.duration}-second`) && !text.includes(`${chunk.duration} 秒`)) errors.push(`${where}.prompt must state its own length ("${chunk.duration}-second"): each chunk needs its own prompt, not a shared template`);
      const hash = createHash('sha256').update(text).digest('hex');
      if (promptHashes.has(hash)) errors.push(`${where}.prompt is identical to ${promptHashes.get(hash)}; write a prompt per chunk`);
      else promptHashes.set(hash, chunk.key);
    }
  });
  return errors;
}

export function chunkFingerprint(plan, chunk, promptText) {
  const core = {
    platform: plan.platform, model: plan.model, resolution: plan.resolution, aspectRatio: plan.aspectRatio,
    duration: chunk.duration, prompt: promptText, ref1: chunk.ref1, refs: chunk.refs,
    video: chunk.sourceClipUpload, audio: chunk.sourceAudioUpload
  };
  return createHash('sha256').update(JSON.stringify(core)).digest('hex').slice(0, 16);
}

/** Gate for a paid submit; returns the resolved first reference or a refusal. */
export function submitGate({ chunks, index, state, fingerprint, probe }) {
  const chunk = chunks[index];
  const s = state[chunk.key] ?? { status: 'planned', attempts: [] };
  if (s.status === 'submit_unknown') return { ok: false, reason: '上次提交没拿到任务号：先在平台核实，再用 chain reconcile 挂回任务号或确认未创建' };
  if (['submitting', 'submitted', 'generated', 'qc_passed'].includes(s.status)) return { ok: false, reason: `该段状态为 ${s.status}，不能再次提交` };
  if (s.status === 'generation_failed' || s.status === 'qc_failed') return { ok: false, reason: '该段已失败：不自动重试。改提示词/参考后重新 init，指纹变化需新授权' };
  if (s.approvedFingerprint !== fingerprint) return { ok: false, reason: `当前指纹 ${fingerprint} 未获授权（已授权：${s.approvedFingerprint ?? '无'}）` };
  if ((s.attempts ?? []).some(a => a.fingerprint === fingerprint && a.created)) return { ok: false, reason: '同一指纹已提交过一次，不重复提交' };
  if (!probe?.ok) return { ok: false, reason: probe?.reason ?? '缺少能力探针' };
  let ref1 = chunk.ref1;
  if (index > 0) {
    const prev = state[chunks[index - 1].key];
    if (prev?.status !== 'qc_passed') return { ok: false, reason: `上一段 ${chunks[index - 1].key} 未通过检查，不能接龙` };
    if (chunk.ref1 === PREV_LAST_FRAME) {
      if (!prev.lastFrameUpload) return { ok: false, reason: '上一段末帧还没上传' };
      ref1 = prev.lastFrameUpload;
    }
  }
  return { ok: true, ref1 };
}
