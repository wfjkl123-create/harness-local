// Pure rules for the thin production path ("film"): what a LibTV video node
// package is, its fingerprint, and which step may happen next for a segment.
// No I/O here.  Authorization is recorded, never inferred: a segment may be
// submitted once per approval, only with the exact fingerprint the user saw.

import { createHash } from 'node:crypto';

export const FILM_KINDS = Object.freeze({
  A: '原片三换（原片动作和声音不变，只换人物、背景、产品）',
  B: '模仿剧情（照参考片的分镜和节奏，演自己的剧情）',
  C: '模板卡点（借创意模板，换上自己的产品）',
  D: '全新原创'
});

export const SEGMENT_STATUS = Object.freeze({
  shown: '已展示生成包，等授权',
  approved: '已授权，可提交一次',
  submitting: '正在提交',
  submit_unknown: '提交结果不明：先去画布核实，再 reconcile，禁止重提',
  submitted: '已提交，生成中',
  generation_failed: '平台生成失败（不自动重试）',
  ready_to_fetch: '已生成，待下载',
  generated: '已下载，待审片',
  accepted: '用户已采用',
  rejected: '用户已退回'
});

const SEGMENT_KEY = /^[A-Za-z0-9][A-Za-z0-9_-]{0,31}$/;

export function assertSegmentKey(key) {
  if (typeof key !== 'string' || !SEGMENT_KEY.test(key)) throw new Error(`segment key must be 1–32 letters, digits, - or _ (got ${JSON.stringify(key)})`);
  return key;
}

function media(list) {
  return (Array.isArray(list) ? list : []).map(item => ({
    nodeId: item?.nodeId ?? null,
    label: item?.label ?? '',
    url: item?.url ?? null,
    ...(Number.isFinite(item?.width) ? { width: item.width, height: item.height } : {}),
    ...(Number.isFinite(item?.durationSec) ? { durationSec: item.durationSec } : {})
  }));
}

/** The parts of a `libtv node <id>` readback that decide what gets generated (plus status). */
export function nodePackage(readback) {
  const data = readback?.data ?? readback;
  const params = data?.params;
  if (!data || typeof data !== 'object' || !params || typeof params !== 'object') throw new TypeError('readback must be the JSON printed by `libtv node <id>`');
  if (data.type && data.type !== 'video') throw new Error(`node is a ${data.type} node, not a video node`);
  const settings = params.settings ?? {};
  const urls = Array.isArray(data.url) ? data.url : (data.url ? [data.url] : []);
  return {
    nodeKey: readback?.nodeKey ?? null,
    name: data.name ?? '',
    model: params.model ?? null,
    modeType: params.modeType ?? null,
    count: params.count ?? null,
    prompt: String(params.prompt ?? ''),
    images: media(params.imageList),
    videos: media(params.videoList),
    audios: media(params.audioList),
    settings: {
      ratio: settings.ratio ?? params.ratio ?? null,
      resolution: settings.resolution ?? null,
      duration: settings.duration ?? null,
      enableSound: settings.enableSound ?? null,
      extendPrompt: settings.extendPrompt ?? null
    },
    taskInfo: data.taskInfo ? { taskId: data.taskInfo.taskId ?? null, status: data.taskInfo.status ?? null, progressPercent: data.taskInfo.progressPercent ?? null } : null,
    outputs: urls.filter(u => typeof u === 'string' && u)
  };
}

function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') return `{${Object.keys(value).sort().map(k => `${JSON.stringify(k)}:${canonical(value[k])}`).join(',')}}`;
  return JSON.stringify(value ?? null);
}

// The LibTV canvas rewrites some model names between spellings that differ only
// in letter case (seen 2026-11-25: "MAGI-2" <-> "magi-2" while the canvas page was
// open), which voided the user's approval although nothing the model sees changed.
// Case variants of these names hash as the spelling listed here, so fingerprints
// already recorded with that spelling stay valid. Unknown names hash unchanged,
// and different names (e.g. "Wan 3.0" vs "Wan 3.0 Prime") still differ.
const CANONICAL_MODEL_NAMES = Object.freeze([
  'MAGI-2', 'Wan 3.0 Prime', 'Wan 3.0', 'Seedance 2.5', 'Seedance 2.5 Flash',
  'Seedance 2.0', 'Seedance 2.0 VIP', 'Seedance 2.0 Fast VIP', 'Seedance 2.0 Mini', 'Kling O3'
]);
const MODEL_BY_LOWER = new Map(CANONICAL_MODEL_NAMES.map(name => [name.toLowerCase(), name]));

export function canonicalModelName(model) {
  if (typeof model !== 'string') return model;
  return MODEL_BY_LOWER.get(model.trim().toLowerCase()) ?? model;
}

/** Anything the model would see differently changes the fingerprint; labels and task status do not. */
export function packageFingerprint(pkg) {
  const strip = list => list.map(({ nodeId, url }) => ({ nodeId, url }));
  const input = { model: canonicalModelName(pkg.model), modeType: pkg.modeType, count: pkg.count, prompt: pkg.prompt, images: strip(pkg.images), videos: strip(pkg.videos), audios: strip(pkg.audios), settings: pkg.settings };
  return createHash('sha256').update(canonical(input)).digest('hex');
}

export function batchFingerprint(fingerprints) {
  return createHash('sha256').update(fingerprints.join('|')).digest('hex');
}

/** Which segments an "all" approval covers: every segment currently shown, in ledger order. */
export function batchCandidates(ledger) {
  return ledger.order.map(key => ledger.segments[key]).filter(seg => seg.status === 'shown');
}

export function approvalProblem(seg, fingerprint, kind) {
  if (!seg) return '没有这一段';
  if (seg.status === 'submit_unknown') return '上一次提交结果不明，先 reconcile，不能新授权';
  if (seg.status !== 'shown') return `这一段现在是「${SEGMENT_STATUS[seg.status] ?? seg.status}」，要先 film show 展示当前生成包`;
  if (!seg.preflight?.pass) return '平台体检有 BLOCK，先改节点再 show';
  if (fingerprint !== seg.fingerprint) return `指纹不是刚展示的那一版（当前 ${seg.fingerprint.slice(0, 12)}）`;
  if (seg.review?.fingerprint !== seg.fingerprint) return '这一版提示词还没做对抗式审查（P15 第四节第 1 条）：先 film review 记下审查结论';
  if (seg.review.verdict !== 'pass') return '对抗式审查没通过：改提示词后重新 film show、film review';
  return durationProblem(seg, kind);
}

/** Every paid take is at least 10 s; patch takes (S1fix) and 原片三换 segments (1–3 shots each) at least 4 s (quick-intake 默认设置“长度”). Unknown durations are left to the preflight. */
export function durationProblem(seg, kind) {
  if (seg?.duration === undefined || seg?.duration === null) return null;
  const min = minSecondsFor(seg.key, kind);
  if (Number(seg.duration) >= min) return null;
  return `这一段只有 ${seg.duration} 秒：${isPatchSegment(seg.key) ? '补段' : '每次生成'}不短于 ${min} 秒${min === MIN_PATCH_SECONDS ? '' : '（只修几秒的补段请把段名写成 S1fix 这样，可以短到 4 秒）'}`;
}

const IN_FLIGHT = new Set(['submitting', 'submit_unknown', 'submitted', 'ready_to_fetch']);
/**
 * Whole-film approval submits in story order, one result checked before the next is sent
 * (docs/rules/batch-authorization.md “每出一段先检查，再提交下一段”).  A failed or rejected earlier
 * segment stops the rest until the user decides.  Returns null when this segment may go.
 * Replications (A/B/C) are exempt: the user ordered them submitted in parallel (2026-12-22,
 * docs/rules/working-preferences.md), so only original stories (D) queue.
 */
export function batchOrderProblem(ledger, seg) {
  if (seg?.approval?.scope !== 'batch' || ['A', 'B', 'C'].includes(ledger.filmKind)) return null;
  for (const key of ledger.order) {
    if (key === seg.key) return null;
    const prev = ledger.segments[key];
    if (prev?.approval?.scope !== 'batch') continue;
    if (prev.status === 'approved') return `整条授权按故事顺序提交：先提交 ${key}`;
    if (IN_FLIGHT.has(prev.status)) return `${key} 还没出片：等它出片并检查过，再提交下一段`;
    if (prev.status === 'generation_failed') return `${key} 生成失败：整条授权停在这里，剩下的段等用户决定`;
    if (prev.status === 'rejected') return `${key} 不合格：整条授权停在这里，剩下的段等用户决定`;
    if (prev.status === 'generated' && !(ledger.checks ?? []).some(c => c.outputs?.[key] === prev.output)) return `${key} 出片后还没检查：先 film check 对照原片和验收卡，再提交下一段`;
  }
  return null;
}

/** Paid submissions this film has used or is holding an approval for. */
export function submissionsUsed(ledger) {
  let used = 0;
  for (const key of ledger.order) {
    const seg = ledger.segments[key];
    used += (seg.history ?? []).filter(h => h.taskId).length;
    if (seg.taskId || ['approved', 'submitting', 'submit_unknown'].includes(seg.status)) used += 1;
  }
  // Submissions made outside LibTV (小云雀) for this film count against the same cap.
  return used + (ledger.externalSubmissions ?? []).filter(x => !x.voided).length; // voided = confirmed never submitted
}

/** Paid takes one segment has had, on LibTV and outside it. */
export function segmentTakes(ledger, key) {
  const seg = ledger.segments?.[key];
  const libtv = (seg?.history ?? []).filter(h => h.taskId).length + (seg?.taskId ? 1 : 0);
  return libtv + (ledger.externalSubmissions ?? []).filter(x => x.segment === key && !x.voided).length;
}

/**
 * One approval for the whole film on 小云雀 (user 2026-12-24 “一条片批准一次”; docs/rules/batch-authorization.md):
 * either the autopilot opened after that date, or an approval given after every package was shown.
 * Each segment gets its shown package once, plus one redo with a stated reason.  Null when allowed.
 */
export function filmWideProblem(ledger, key, { fingerprint, reason } = {}) {
  const wide = ledger.autopilot?.coversXyq ? null : ledger.externalApproval;
  if (!ledger.autopilot?.coversXyq && !wide) return '这条片还没有整条授权：把每一段的提交包都给用户看过，再用 --approve-film "<用户原话>" 记一次';
  if (wide && !wide.items[key]) return `整条授权里没有 ${key}：这一段要单独给用户看`;
  const takes = segmentTakes(ledger, key);
  if (takes >= 2) return `${key} 已经返修过一次：先空着，接着做下一段，全部做完后一起给用户看`;
  if (takes === 1) return typeof reason === 'string' && reason.trim() ? null : `${key} 已经提交过一次：返修要用 --rework "<哪里不合格>" 写清原因`;
  if (wide && wide.items[key] !== fingerprint) return `${key} 的提交包和用户看过的不一样（提示词、素材或时长变了）：重新给用户看`;
  return null;
}

/** A run the one automatic redo may answer: judged unacceptable, or the platform failed or blocked it (user 2026-12-22). */
const needsRedo = run => run.verdict?.accepted === false || run.status === 'generation_failed';

/**
 * A redo the assistant may approve on its own, inside the budget the user set
 * with `film budget` (docs/rules/batch-authorization.md, 试跑返修额度).
 * Returns null when allowed, otherwise the reason it is not.
 */
export function reworkProblem(ledger, seg, reason) {
  const budget = ledger.reworkBudget;
  if (!budget) return '这条片没有设返修额度（film budget）：返修要用户单独授权';
  if (typeof reason !== 'string' || !reason.trim()) return '--reason 要写清这一段自查哪里不合格';
  const runs = (seg?.history ?? []).filter(h => h.taskId);
  if (!runs.length) return '这一段还没生成过，不是返修：用正常授权';
  if (!needsRedo(runs.at(-1))) return '上一版还没判为不合格（film verdict --reject），也不是生成失败，不能返修';
  if (runs.length > 1) return '这一段已经返修过一次：先空着，接着做下一段，全部做完后一起给用户看';
  const used = submissionsUsed(ledger);
  if (used >= budget.maxSubmissions) return `返修额度用完：这条片最多提交 ${budget.maxSubmissions} 次，已用 ${used} 次`;
  return null;
}

/** Shortest clip worth generating (user 2026-11-25: “以后所有视频最短都不要低于 10 秒钟”). */
export const MIN_GENERATION_SECONDS = 10;
/**
 * Patch takes that only fix a few seconds may be shorter (user 2026-11-29: “补段可以短于10秒”),
 * down to the platform minimum the preflight already enforces.  A patch is a segment whose
 * name says so (S1fix, S2-patch, …), the naming every splice so far has used.
 */
export const MIN_PATCH_SECONDS = 4;
export const isPatchSegment = key => /fix|patch|补/i.test(String(key ?? ''));
/** A 类原片三换一段只放 1–3 个镜头，段长跟镜头走，只守 4 秒下限（用户 2026-12-24 点头“默认用原片糊脸加短段”）。 */
export const minSecondsFor = (key, kind) => (kind === 'A' || isPatchSegment(key) ? MIN_PATCH_SECONDS : MIN_GENERATION_SECONDS);

/**
 * Simple replication on full autonomy (docs/rules/batch-authorization.md, 简单复刻全权): the user
 * authorized the whole film once at intake, with a submission cap.  The assistant approves each
 * reviewed package itself: first runs while the cap lasts, one redo per segment after a self-check
 * rejection.  Everything else (second failure, cap reached, changes beyond one segment) goes back
 * to the user.  Returns null when allowed, otherwise the reason.
 */
export function autopilotProblem(ledger, seg, reason) {
  const auto = ledger.autopilot;
  if (!auto) return '这条片没有开简单复刻全权（film autopilot）：要用户授权';
  const shown = approvalProblem(seg, seg?.fingerprint, ledger.filmKind);
  if (shown) return shown;
  if (seg.duration === undefined || seg.duration === null) return `这一段的时长读不出来：全权模式要确认不短于 ${minSecondsFor(seg.key, ledger.filmKind)} 秒`;
  const used = submissionsUsed(ledger);
  if (used >= auto.maxSubmissions) return `全权额度用完：这条片最多提交 ${auto.maxSubmissions} 次，已用 ${used} 次，这一段先空着，全部做完后一起给用户看`;
  const runs = (seg.history ?? []).filter(h => h.taskId);
  if (segmentTakes(ledger, seg.key) >= 2) return '这一段已经返修过一次：先空着，接着做下一段，全部做完后一起给用户看';
  if (!runs.length) return null;
  if (typeof reason !== 'string' || !reason.trim()) return '返修要用 --reason 写清自查哪里不合格';
  if (!needsRedo(runs.at(-1))) return '上一版还没判为不合格（film verdict --reject --self-check），也不是生成失败，不能返修';
  if (runs.length > 1) return '这一段已经返修过一次：先空着，接着做下一段，全部做完后一起给用户看';
  return null;
}

/**
 * Checked again right before the paid call, against a fresh readback.
 * Returns { ok, reason, existingTask }.
 */
/** Task ids this segment already recorded (a node re-run for a redo still shows its previous task). */
export function knownTaskIds(seg) {
  return [seg?.taskId, ...(seg?.history ?? []).map(h => h.taskId)].filter(Boolean);
}

export function submitGate(seg, current) {
  if (!seg) return { ok: false, reason: '没有这一段' };
  if (seg.status !== 'approved' || !seg.approval || seg.approval.consumed) return { ok: false, reason: `这一段现在是「${SEGMENT_STATUS[seg.status] ?? seg.status}」，没有未使用的授权` };
  if (current.taskInfo?.taskId && !knownTaskIds(seg).includes(current.taskInfo.taskId)) return { ok: false, existingTask: current.taskInfo.taskId, reason: `节点上已有任务 ${current.taskInfo.taskId}：只续跑（film fetch），不再提交` };
  if (current.fingerprint !== seg.approval.fingerprint) return { ok: false, reason: '节点内容和授权时不一样（提示词、素材或参数变了）：重新 film show 并取得新授权' };
  if (!current.preflight.pass) return { ok: false, reason: '平台体检有 BLOCK' };
  return { ok: true };
}

/** LibTV task status: 2 = finished, 3 = failed; anything else is still running. */
export function taskOutcome(taskInfo, outputs = []) {
  if (!taskInfo?.taskId) return 'none';
  if (taskInfo.status === 3) return 'failed';
  if (taskInfo.status === 2) return outputs.length ? 'done' : 'done_without_output';
  return 'running';
}

export function statusTable(ledger) {
  const rows = ['| 段 | 节点 | 状态 | 指纹 | 任务号 | 成片 | 用户结论 |', '|---|---|---|---|---|---|---|'];
  for (const key of ledger.order) {
    const s = ledger.segments[key];
    rows.push(`| ${key} | ${s.node ?? '—'} | ${SEGMENT_STATUS[s.status] ?? s.status} | ${s.fingerprint ? s.fingerprint.slice(0, 12) : '—'} | ${s.taskId ?? '—'} | ${s.output ?? '—'} | ${s.verdict ? `${s.verdict.accepted ? '采用' : '退回'}：${s.verdict.statement}` : '—'} |`);
  }
  return rows.join('\n');
}
