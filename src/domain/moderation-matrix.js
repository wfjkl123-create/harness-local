// H5: observed moderation outcomes per platform/model/route/content class.
// Observations only — never converted into rules automatically.

export const STAGES = Object.freeze(['input', 'output']);
export const RESULTS = Object.freeze(['pass', 'blocked', 'failed_unexplained']);
const KEY = /^[A-Za-z0-9][A-Za-z0-9._:+-]{0,119}$/;

export function validateObservation(o) {
  const errors = [];
  for (const f of ['id', 'platform', 'model', 'route', 'contentClass']) if (!KEY.test(o?.[f] ?? '')) errors.push(`${f} must be a short key`);
  if (!STAGES.includes(o?.stage)) errors.push(`stage must be one of ${STAGES.join('/')}`);
  if (!RESULTS.includes(o?.result)) errors.push(`result must be one of ${RESULTS.join('/')}`);
  if (typeof o?.note !== 'string' || !o.note.trim()) errors.push('note is required (what exactly was in the input/output)');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(o?.date ?? '')) errors.push('date must be YYYY-MM-DD');
  if (!Number.isInteger(o?.attempts) || o.attempts < 1) errors.push('attempts must be a positive integer');
  if (!Array.isArray(o?.evidence) || !o.evidence.length) errors.push('evidence must list repository-relative files with sha256');
  else for (const e of o.evidence) if (typeof e?.path !== 'string' || !/^[a-f0-9]{64}$/.test(e?.sha256 ?? '')) errors.push('evidence items need path and sha256');
  return errors;
}

/** Aggregate per contentClass × platform/model/route, newest first. */
export function summarize(observations, { contentClass, platform } = {}) {
  const rows = new Map();
  for (const o of observations) {
    if (contentClass && o.contentClass !== contentClass) continue;
    if (platform && o.platform !== platform) continue;
    const key = `${o.contentClass}|${o.platform}|${o.model}|${o.route}|${o.stage}`;
    const row = rows.get(key) ?? { contentClass: o.contentClass, platform: o.platform, model: o.model, route: o.route, stage: o.stage, pass: 0, blocked: 0, failed_unexplained: 0, lastSeen: o.date, notes: [] };
    row[o.result] += o.attempts;
    if (o.date > row.lastSeen) row.lastSeen = o.date;
    row.notes.push(`${o.date} ${o.result}×${o.attempts}: ${o.note}`);
    rows.set(key, row);
  }
  return [...rows.values()].map(r => ({ ...r, status: 'observation_only' })).sort((a, b) => b.lastSeen.localeCompare(a.lastSeen));
}
