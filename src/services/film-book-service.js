// 片子账本：只读各项目 film/log.jsonl、提交前读回和 work/hf，汇总每条片的生成次数、秒数、失败、返修和用时。
// 不联网、不改项目。LibTV CLI 不给每次扣的积分，所以以“生成秒数”为成本口径；给了单价表才折算积分（估算）。
import { existsSync } from 'node:fs';
import { mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { probeVideo } from '../adapters/ffmpeg-media.js';

const FIX_NAME = /(fix|补)/i;
const round = (n, d = 1) => Number(n.toFixed(d));

// 项目可能是目录联接（Windows junction 在 readdir 里不算 directory），所以按 stat 判断。
export async function listProjectDirs(projectsRoot) {
  const names = [];
  for (const name of await readdir(projectsRoot)) {
    if (await stat(join(projectsRoot, name)).then(s => s.isDirectory(), () => false)) names.push(name);
  }
  return names.sort();
}

// 从日志还原每一次提交。outcome：ok 出片 / failed 平台判失败 / not_created 没建任务 / pending 有任务号没结果 / unknown 没任务号也没核实
export function attemptsFromLog(events) {
  const attempts = [];
  const latest = segment => attempts.findLast(a => a.segment === segment);
  for (const e of events) {
    if (e.event === 'submit_start') {
      const prior = latest(e.segment);
      // 没核实就不许重提，所以又能提交时，上一次没任务号的必是确认过没建成。
      if (prior?.outcome === 'unknown') prior.outcome = 'not_created';
      attempts.push({ segment: e.segment, at: e.at, taskId: null, outcome: 'unknown', finishedAt: null });
      continue;
    }
    if (e.event === 'adopt') {
      attempts.push({ segment: e.segment, at: e.at, taskId: e.taskId ?? null, adopted: true, finishedAt: e.at, outcome: e.status === 'generation_failed' ? 'failed' : 'ok' });
      continue;
    }
    const a = latest(e.segment);
    if (!a) continue;
    if (e.event === 'submit_end' && e.taskId) Object.assign(a, { taskId: e.taskId, outcome: e.status === 'generation_failed' ? 'failed' : e.status === 'ready_to_fetch' ? 'ok' : 'pending', finishedAt: e.status === 'submitted' ? null : e.at });
    else if (e.event === 'reconcile') {
      if (e.notCreated) a.outcome = 'not_created';
      else if (e.taskId) Object.assign(a, { taskId: e.taskId, outcome: a.outcome === 'unknown' ? 'pending' : a.outcome });
    } else if (e.event === 'fetch' || e.event === 'fetch-manual') {
      if (e.outcome === 'failed') Object.assign(a, { outcome: 'failed', finishedAt: e.at });
      else if (e.event === 'fetch-manual' || e.status === 'generated') {
        if (a.outcome !== 'ok') a.finishedAt = e.at;
        Object.assign(a, { outcome: 'ok', taskId: a.taskId ?? e.taskId ?? null });
      }
    }
  }
  return attempts;
}

async function readJsonOr(file, fallback) {
  try { return JSON.parse(await readFile(file, 'utf8')); } catch { return fallback; }
}

// 每次提交前都存了 <段>-presubmit-<毫秒>.json，用它取这次实际提交的模型、时长、清晰度。
async function outputSeconds(dir, probe, only) {
  if (!existsSync(dir)) return null;
  const file = (await readdir(dir)).find(n => /\.(mp4|mov|webm)$/i.test(n) && (!only || n === only));
  const d = file ? await Promise.resolve().then(() => probe(join(dir, file))).then(v => Number(v.duration), () => NaN) : NaN;
  return Number.isFinite(d) && d > 0 ? round(d) : null;
}

async function attachParams(root, attempts, ledger, probe) {
  const dir = join(root, 'film/readbacks');
  const files = existsSync(dir) ? (await readdir(dir)).map(name => ({ name, m: name.match(/^(.+)-presubmit-(\d+)\.json$/) })).filter(f => f.m).map(f => ({ name: f.name, segment: f.m[1], ms: Number(f.m[2]) })) : [];
  for (const a of attempts) {
    const ms = Date.parse(a.at);
    const hit = a.adopted ? null : files.filter(f => f.segment === a.segment && f.ms <= ms + 2000 && f.ms >= ms - 120000).sort((x, y) => y.ms - x.ms)[0];
    const params = hit ? (await readJsonOr(join(dir, hit.name), {}))?.data?.params ?? {} : {};
    const current = ledger.segments?.[a.segment];
    const same = current && a.taskId && current.taskId === a.taskId ? current : null;
    const seconds = Number(params.settings?.duration ?? params.duration ?? same?.duration);
    // 编辑模式的时长参数是 0（跟输入一样长），要量实际下载的成片。
    a.seconds = Number.isFinite(seconds) && seconds > 0 ? seconds : a.taskId && a.outcome === 'ok' ? await outputSeconds(join(root, 'film/outputs', `${a.segment}-${a.taskId}`), probe) : null;
    a.model = params.model ?? same?.model ?? '未知模型';
    a.resolution = params.settings?.resolution ?? params.resolution ?? null;
    a.platform = 'LibTV';
  }
}

// Higgsfield 小段：work/hf/get-*.json 是任务读回；只有 .job 没有读回的，也算一次（秒数未知）。
export async function higgsfieldAttempts(root, probe = probeVideo) {
  const dir = join(root, 'work/hf');
  if (!existsSync(dir)) return [];
  const names = await readdir(dir);
  const byId = new Map();
  for (const name of names.filter(n => /^get-.+\.json$/.test(n))) {
    const raw = await readJsonOr(join(dir, name), null);
    const j = Array.isArray(raw) ? raw[0] : raw;
    if (!j?.id) continue;
    const outcome = j.status === 'completed' ? 'ok' : ['nsfw', 'failed', 'canceled', 'cancelled'].includes(j.status) ? 'failed' : 'pending';
    byId.set(j.id, { segment: `HF:${name.replace(/^get-|\.json$/g, '')}`, at: j.created_at ?? null, finishedAt: null, taskId: j.id, outcome, seconds: Number(j.params?.duration) || null, model: j.job_type ?? 'higgsfield', resolution: j.params?.resolution ?? null, platform: 'Higgsfield' });
  }
  const planFile = join(root, 'work/hf-plan.md');
  const plan = existsSync(planFile) ? await readFile(planFile, 'utf8') : '';
  const slices = existsSync(join(dir, 'slices.txt')) ? Object.fromEntries((await readFile(join(dir, 'slices.txt'), 'utf8')).split('\n').map(l => l.trim().split(/\s+/)).filter(c => c.length >= 4).map(c => [c[0], Number(c[3])])) : {};
  // 计划表的列数不固定：第一列片名，某一列是任务号，它后面一列是结果。
  const rows = [];
  for (const line of plan.split('\n').filter(l => l.startsWith('|'))) {
    const cells = line.split('|').slice(1, -1).map(c => c.trim());
    const at = cells.findIndex(c => /^[0-9a-f]{8}-[0-9a-f-]{27}$/.test(c));
    if (at > 0) rows.push({ name: cells[0], id: cells[at], status: cells[at + 1] ?? '' });
  }
  for (const name of names.filter(n => n.endsWith('.job'))) rows.push({ name: name.slice(0, -4), id: (await readFile(join(dir, name), 'utf8')).trim(), status: '' });
  for (const r of rows) {
    if (!r.id || byId.has(r.id)) continue;
    const measured = await outputSeconds(join(dir, 'out'), probe, `${r.name}.mp4`);
    const outcome = /^(nsfw|failed|cancel)/.test(r.status) ? 'failed' : /^completed/.test(r.status) || measured !== null ? 'ok' : 'pending';
    byId.set(r.id, { segment: `HF:${r.name}`, at: null, finishedAt: null, taskId: r.id, outcome, seconds: slices[r.name] || (measured === null ? null : Math.round(measured)), model: 'happy_wan', resolution: null, platform: 'Higgsfield' });
  }
  return [...byId.values()];
}

const modelKey = a => a.platform === 'Higgsfield' ? `Higgsfield ${a.model}` : [a.model, a.resolution?.toUpperCase()].filter(Boolean).join(' ');
const sumSeconds = list => round(list.reduce((s, a) => s + (a.seconds ?? 0), 0));

// 片长：film shots 登记过的原片窗口总跨度（A/C 类照原片时间轴做，成片约等于它）。没有就不猜。
export function sourceSeconds(events, ledger = {}) {
  const spans = [...events.filter(e => e.event === 'shots').map(e => e.windows), ledger.shotMap?.windows].filter(Boolean).flatMap(w => Object.values(w));
  if (!spans.length) return null;
  const length = Math.max(...spans.map(w => w.end)) - Math.min(...spans.map(w => w.start));
  return Number.isFinite(length) && length > 0 ? round(length) : null;
}

function rowFor({ project, ledger, events, attempts, prices }) {
  const ok = attempts.filter(a => a.outcome === 'ok');
  const failed = attempts.filter(a => a.outcome === 'failed');
  const libtv = attempts.filter(a => a.platform === 'LibTV' && a.outcome !== 'not_created');
  // 补段：名字带 fix/补，或在拼接记录里被拼进别的段；整个“返修-”项目都是返修。
  const splices = events.filter(e => e.event === 'splice').map(e => ({ host: e.segment, parts: [...String(e.plan ?? '').matchAll(/([^,:\s]+):\d/g)].map(m => m[1]) }));
  // 换了段名、但做的是前面某段已经提交过的同一截原片（八成以上重叠），也是重做。
  const windows = Object.assign({}, ...events.filter(e => e.event === 'shots').map(e => e.windows ?? {}), ledger.shotMap?.windows ?? {});
  const order = [...new Set(libtv.map(a => a.segment))];
  const redoOf = {};
  order.forEach((s, i) => {
    const w = windows[s];
    if (!w || !(w.end > w.start)) return;
    const earlier = order.slice(0, i).filter(t => windows[t] && Math.min(w.end, windows[t].end) - Math.max(w.start, windows[t].start) >= 0.8 * (w.end - w.start));
    if (earlier.length) redoOf[s] = earlier;
  });
  const delivered = s => ok.some(a => a.segment === s);
  const patches = new Set(splices.flatMap(x => x.parts.filter(p => p !== x.host)));
  const isPatch = s => FIX_NAME.test(s) || patches.has(s) || Boolean(redoOf[s]?.some(delivered));
  const patched = s => splices.some(x => x.host === s && x.parts.some(p => p !== s)) || libtv.some(a => FIX_NAME.test(a.segment) && a.segment.split(FIX_NAME)[0].replace(/[-_]$/, '') === s);
  const wholeRework = project.startsWith('返修');
  const baseSegments = wholeRework ? [] : [...new Set(libtv.map(a => a.segment))].filter(s => !isPatch(s));
  const seen = new Set();
  const rework = ok.filter(a => {
    if (wholeRework) return true;
    if (a.platform === 'Higgsfield') return false;
    if (isPatch(a.segment) || seen.has(a.segment)) return true;
    seen.add(a.segment); return false;
  });
  const firstPass = baseSegments.filter(s => {
    const mine = libtv.filter(a => a.segment === s);
    return mine.length === 1 && mine[0].outcome === 'ok' && !patched(s) && !redoOf[s] && !Object.values(redoOf).some(list => list.includes(s));
  });
  const filmSeconds = sourceSeconds(events, ledger);
  const spent = sumSeconds(ok);
  const unknownSeconds = ok.filter(a => a.seconds === null).length;
  const starts = attempts.map(a => a.at).filter(Boolean).map(Date.parse);
  const timed = ok.every(a => a.at);
  const ends = ok.map(a => a.finishedAt ?? a.at).filter(Boolean).map(Date.parse);
  const priced = prices ? ok.map(a => ({ a, p: prices[modelKey(a)] })) : [];
  const rejects = events.filter(e => e.event === 'verdict' && e.accepted === false);
  return {
    project, kind: ledger.filmKind ?? null, batch: project.match(/-(\d{4})(?:-\d+)?-/)?.[1] ?? null,
    startedAt: starts.length ? new Date(Math.min(...starts)).toISOString() : null,
    filmSeconds, attempts: attempts.filter(a => a.outcome !== 'not_created').length, ok: ok.length, failed: failed.length,
    open: attempts.filter(a => ['pending', 'unknown'].includes(a.outcome)).length,
    generatedSeconds: spent, unknownSeconds, backupSeconds: sumSeconds(ok.filter(a => a.platform === 'Higgsfield')), failedSeconds: sumSeconds(failed),
    reworkAttempts: rework.length, reworkSeconds: sumSeconds(rework),
    ratio: filmSeconds && spent && !unknownSeconds && !wholeRework ? round(spent / filmSeconds, 2) : null,
    segments: baseSegments.length, firstPassSegments: firstPass.length,
    userRejects: rejects.filter(e => e.by !== 'self_check').length, selfRejects: rejects.filter(e => e.by === 'self_check').length,
    hours: timed && starts.length && ends.length ? round((Math.max(...ends) - Math.min(...starts)) / 3600000) : null,
    credits: prices ? round(priced.reduce((s, { a, p }) => s + (p ?? 0) * (a.seconds ?? 0), 0)) : null,
    unpriced: prices ? priced.filter(x => x.p === undefined || x.a.seconds === null).length : null
  };
}

export function summarize(rows, attempts) {
  const add = key => rows.reduce((s, r) => s + (r[key] ?? 0), 0);
  const withLength = rows.filter(r => r.ratio !== null);
  const length = withLength.reduce((s, r) => s + r.filmSeconds, 0);
  const group = (list, keyOf) => {
    const out = {};
    for (const a of list) (out[keyOf(a)] ??= []).push(a);
    return out;
  };
  const byModel = Object.entries(group(attempts.filter(a => ['ok', 'failed'].includes(a.outcome)), modelKey)).map(([model, list]) => {
    const ok = list.filter(a => a.outcome === 'ok');
    return { model, attempts: list.length, failed: list.length - ok.length, failRate: round((list.length - ok.length) / list.length, 2), seconds: sumSeconds(ok) };
  }).sort((a, b) => b.attempts - a.attempts);
  const byBatch = Object.entries(group(rows.filter(r => r.batch), r => r.batch)).map(([batch, list]) => {
    const l = list.filter(r => r.ratio !== null);
    const len = l.reduce((s, r) => s + r.filmSeconds, 0);
    const segs = list.reduce((s, r) => s + r.segments, 0);
    return {
      batch, films: list.length, attempts: list.reduce((s, r) => s + r.attempts, 0), failed: list.reduce((s, r) => s + r.failed, 0),
      generatedSeconds: round(list.reduce((s, r) => s + r.generatedSeconds, 0)), ratio: len ? round(l.reduce((s, r) => s + r.generatedSeconds, 0) / len, 2) : null,
      firstPassRate: segs ? round(list.reduce((s, r) => s + r.firstPassSegments, 0) / segs, 2) : null
    };
  }).sort((a, b) => a.batch.localeCompare(b.batch));
  const segments = add('segments');
  return {
    films: rows.length, attempts: add('attempts'), ok: add('ok'), failed: add('failed'), open: add('open'),
    generatedSeconds: round(add('generatedSeconds')), unknownSeconds: add('unknownSeconds'), backupSeconds: round(add('backupSeconds')), reworkSeconds: round(add('reworkSeconds')),
    ratio: length ? round(withLength.reduce((s, r) => s + r.generatedSeconds, 0) / length, 2) : null, ratioFilms: withLength.length,
    firstPassRate: segments ? round(add('firstPassSegments') / segments, 2) : null, segments,
    userRejects: add('userRejects'), selfRejects: add('selfRejects'),
    credits: rows.some(r => r.credits !== null) ? round(add('credits')) : null, unpriced: add('unpriced'),
    byModel, byBatch
  };
}

const pct = n => n === null ? '—' : `${Math.round(n * 100)}%`;
const show = n => n === null || n === undefined ? '—' : String(n);
const table = (head, body) => [`| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`, ...body.map(r => `| ${r.map(x => String(x).replaceAll('|', '／')).join(' | ')} |`)].join('\n');

export function renderBook({ rows, summary, since, skipped = [] }) {
  const priced = summary.credits !== null;
  const worst = rows.filter(r => r.ratio !== null).sort((a, b) => b.ratio - a.ratio).slice(0, 8);
  return `# 片子账本

由 \`node src/cli.js film book\` 自动生成，不要手改；重跑会覆盖。${since ? `只含 ${since} 起首次提交的片。` : ''}

## 总览

- ${summary.films} 条片，视频提交 ${summary.attempts} 次：出片 ${summary.ok}、平台判失败 ${summary.failed}${summary.open ? `、还没有结果 ${summary.open}` : ''}。
- 出片共 ${summary.generatedSeconds} 秒，其中返修和补段 ${summary.reworkSeconds} 秒${summary.generatedSeconds ? `（${pct(summary.reworkSeconds / summary.generatedSeconds)}）` : ''}。${summary.unknownSeconds ? `另有 ${summary.unknownSeconds} 次查不到时长，没算进秒数，这些片也不算下面的比值。` : ''}${summary.backupSeconds ? `出片里 ${summary.backupSeconds} 秒走的是 Higgsfield 备用路线。` : ''}
- **每做 1 秒片子，平均生成 ${show(summary.ratio)} 秒**（${summary.ratioFilms} 条原片时长和生成秒数都齐的片）。
- **一次过的段：${pct(summary.firstPassRate)}**（共 ${summary.segments} 段；只提交一次、没失败、没补段）。
- 记下的打回：用户 ${summary.userRejects} 次，自查 ${summary.selfRejects} 次。${priced ? `\n- 估算积分 ${summary.credits}（按单价表 × 出片秒数${summary.unpriced ? `，有 ${summary.unpriced} 次没单价或没时长，没算` : ''}）。` : ''}

## 按模型

${table(['模型', '提交', '失败', '失败率', '出片秒数'], summary.byModel.map(m => [m.model, m.attempts, m.failed, pct(m.failRate), m.seconds]))}

## 按批次

${table(['批次', '片数', '提交', '失败', '出片秒数', '每秒片子生成几秒', '一次过的段'], summary.byBatch.map(b => [b.batch, b.films, b.attempts, b.failed, b.generatedSeconds, show(b.ratio), pct(b.firstPassRate)]))}

## 最费的片

${table(['片', '片长秒', '生成秒', '每秒片子生成几秒', '失败', '返修次数'], worst.map(r => [r.project, r.filmSeconds, r.generatedSeconds, r.ratio, r.failed, r.reworkAttempts]))}

## 每条片

${table(['片', '首次提交', '片长秒', '提交', '失败', '生成秒', '返修秒', '每秒片子生成几秒', '一次过的段', '打回（用户/自查）', '首次提交到最后出片（小时）', ...(priced ? ['估算积分'] : [])], rows.map(r => [r.project, r.startedAt ? r.startedAt.slice(0, 10) : '—', show(r.filmSeconds), r.attempts, r.failed, r.generatedSeconds, r.reworkSeconds, show(r.ratio), `${r.firstPassSegments}/${r.segments}`, `${r.userRejects}/${r.selfRejects}`, show(r.hours), ...(priced ? [show(r.credits)] : [])]))}

## 怎么看、哪些不准

- 生成秒数只算出了片的；平台判失败的单列，没算进去（按失败返还积分看，以平台流水为准）。
- LibTV 命令行不给每次扣的积分，所以用秒数比。不同模型、清晰度每秒价钱不同，秒数不能直接当钱。
- 返修指同一段再次出片，或名字带 fix/补、拼进别的段，或和前面某段做同一截原片。没登记镜头地图的片（多是原创）换名字重做认不出来，所以返修偏少、一次过偏高；Higgsfield 小段多是被拦后换路，不算返修。
- “一次过”不等于用户满意，只说明没再提交过。
- 片长用原片时长，没登记镜头地图的片（多是原创）没有这一项。
- 图片、超分、在画布上手动生成又没登记的，不在账里。Higgsfield 只算 \`work/hf/\` 里有记录的。
- 打回次数只算记进账本的，口头打回没登记的会漏。
- 有 Higgsfield 任务缺时间的片不算小时数。小时数含等待和过夜，不是干活时间。${skipped.length ? `\n- ${skipped.length} 个项目有账本但没提交过视频${since ? '，或不在时间范围内' : ''}，没列。` : ''}
`;
}

export function renderCsv(rows) {
  const keys = ['project', 'kind', 'batch', 'startedAt', 'filmSeconds', 'attempts', 'ok', 'failed', 'open', 'generatedSeconds', 'unknownSeconds', 'backupSeconds', 'failedSeconds', 'reworkAttempts', 'reworkSeconds', 'ratio', 'segments', 'firstPassSegments', 'userRejects', 'selfRejects', 'hours', 'credits'];
  const cell = v => v === null || v === undefined ? '' : /[",\n]/.test(String(v)) ? `"${String(v).replaceAll('"', '""')}"` : String(v);
  return '\ufeff' + [keys.join(','), ...rows.map(r => keys.map(k => cell(r[k])).join(','))].join('\r\n') + '\r\n';
}

export async function filmBook(projectsRoot, { since, out, pricesFile, probe = probeVideo } = {}) {
  if (since !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(since)) throw new Error('--since 要写成 2026-12-01 这样');
  let prices = null;
  if (pricesFile) {
    prices = JSON.parse(await readFile(pricesFile, 'utf8'));
    for (const [k, v] of Object.entries(prices)) if (typeof v !== 'number' || v < 0) throw new Error(`单价表 ${k} 要是每秒积分的数字`);
  }
  const rows = [], all = [], skipped = [], badLines = [];
  for (const name of await listProjectDirs(projectsRoot)) {
    const root = join(projectsRoot, name);
    if (!existsSync(join(root, 'film/ledger.json'))) continue;
    const ledger = await readJsonOr(join(root, 'film/ledger.json'), {});
    const logFile = join(root, 'film/log.jsonl');
    const events = [];
    if (existsSync(logFile)) for (const line of (await readFile(logFile, 'utf8')).split('\n').filter(Boolean)) {
      try { events.push(JSON.parse(line)); } catch { badLines.push(name); }
    }
    const libtv = attemptsFromLog(events);
    await attachParams(root, libtv, ledger, probe);
    const attempts = [...libtv, ...await higgsfieldAttempts(root, probe)];
    const row = rowFor({ project: name, ledger, events, attempts, prices });
    if (!row.attempts || (since && (!row.startedAt || row.startedAt.slice(0, 10) < since))) { skipped.push(name); continue; }
    rows.push(row); all.push(...attempts);
  }
  rows.sort((a, b) => (a.startedAt ?? '').localeCompare(b.startedAt ?? ''));
  const summary = summarize(rows, all);
  const md = out ?? join(projectsRoot, '_片子账本.md');
  const csv = join(dirname(md), `${basename(md).replace(/\.md$/, '')}.csv`);
  await mkdir(dirname(md), { recursive: true });
  await writeFile(md, renderBook({ rows, summary, since, skipped }));
  await writeFile(csv, renderCsv(rows));
  return { kind: 'film_book', report: md, csv, summary, skipped: skipped.length, badLines: [...new Set(badLines)] };
}
