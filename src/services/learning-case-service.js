import { mkdir, readdir, realpath } from 'node:fs/promises';
import { join, relative, isAbsolute, sep, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { readScopedJson } from './context-evidence-service.js';
import { inspectArtifactFile } from './artifact-file-service.js';
import { writeJsonAtomic } from '../storage/json-store.js';
import { withProjectLock } from '../storage/project-lock.js';
import { currentArtifactsOf } from '../domain/current-artifact.js';

const TYPES = new Set(['failure', 'accepted_result', 'scope_change', 'platform_limit', 'protection', 'disputed']);
const KEY = /^[A-Za-z0-9][A-Za-z0-9._-]{0,159}$/;
const HASH = /^[a-f0-9]{64}$/;
const SECRET = /\b(?:sk-|gh[pousr]_|xox[baprs]-|api(?:key|_key)(?:\\?_)?)[A-Za-z0-9_-]{16,}/i;
const clean = value => typeof value === 'string' && value.trim().length > 0 && value.length <= 2000 && !SECRET.test(value);

async function safeCaseDirectory(root, create = false) {
  root = await realpath(resolve(root));
  let directory = root;
  for (const part of ['runs', 'learning-cases']) {
    directory = join(directory, part);
    if (create) await mkdir(directory, { recursive: false }).catch(error => { if (error.code !== 'EEXIST') throw error; });
    let actual;
    try { actual = await realpath(directory); }
    catch (error) { if (!create && error.code === 'ENOENT') return null; throw error; }
    const rel = relative(root, actual);
    if (rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)) throw new Error('learning case directory escapes project root');
    directory = actual;
  }
  return directory;
}

function validCase(input) {
  return KEY.test(input?.id ?? '') && clean(input.id) && KEY.test(input?.topic ?? '') && clean(input.topic)
    && TYPES.has(input?.classification) && clean(input?.summary)
    && ['unreviewed', 'observed', 'disputed'].includes(input?.attribution)
    && Array.isArray(input?.evidence) && input.evidence.length > 0 && input.evidence.length <= 10
    && input.evidence.every(ref => clean(ref?.path) && !isAbsolute(ref.path) && HASH.test(ref?.sha256 ?? ''));
}

async function validateCaseEvidence(root, input, state) {
  const evidence = [];
  for (const ref of input.evidence) {
    if (!clean(ref?.path) || isAbsolute(ref.path) || !HASH.test(ref?.sha256 ?? '')) throw new Error('learning evidence requires a project path and SHA');
    const actual = await inspectArtifactFile(root, ref.path);
    if (actual.sha256 !== ref.sha256) throw new Error('learning evidence bytes changed');
    evidence.push({ path: ref.path, sha256: ref.sha256 });
  }
  if (input.classification === 'accepted_result') {
    const review = (await readScopedJson(root, evidence[0].path)).value;
    if (!KEY.test(review.id ?? '') || evidence[0].path !== `reviews/${encodeURIComponent(review.id)}.json`) throw new Error('acceptance must reference the canonical human review file');
    const artifact = currentArtifactsOf(state.artifacts ?? []).find(item => item.id === review.artifactId && !item.invalidatedByScopeRevisionId);
    if (review.actor !== 'human' || review.decision !== 'approved' || !artifact
      || artifact.status !== 'locked' || artifact.lockedByReviewId !== review.id
      || review.artifactSha256 !== artifact.sha256) throw new Error('accepted result requires the current exact human-approved artifact');
    const actual = await inspectArtifactFile(root, artifact.path);
    if (actual.sha256 !== artifact.sha256) throw new Error('accepted artifact bytes changed');
  }
  return evidence;
}

/** Store observations separately from cause hypotheses. A case never activates a rule. */
export async function recordLearningCase(root, input) {
  if (!validCase(input)) throw new Error('invalid learning case; use bounded metadata and evidence references, never raw credentials or logs');
  // Re-read state and bytes after acquiring the lock. Collection cannot race an
  // artifact revision or accept caller-provided current/approval flags.
  return withProjectLock(root, async () => {
    const state = (await readScopedJson(root, 'project-state.json', { maxBytes: 32 * 1024 * 1024 })).value;
    const evidence = await validateCaseEvidence(root, input, state);
    const event = { schemaVersion: 1, kind: 'learning_case', id: input.id, projectId: state.projectId,
      classification: input.classification, topic: input.topic, summary: input.summary.trim(),
      attribution: input.attribution, evidence, observedAt: new Date().toISOString(), ruleActivated: false,
      acceptanceScope: input.classification === 'accepted_result' ? 'this_exact_human_review_only' : 'not_acceptance' };
    const directory = await safeCaseDirectory(root, true);
    const existing = await readScopedJson(root, `runs/learning-cases/${event.id}.json`, { optional: true });
    if (existing) {
      const prior = existing.value;
      if (['projectId', 'classification', 'topic', 'summary', 'attribution', 'evidence'].some(key => JSON.stringify(prior[key]) !== JSON.stringify(event[key]))) throw new Error('learning case ID already exists with different evidence');
      if (prior.kind !== 'learning_case' || prior.schemaVersion !== 1 || !validCase(prior) || !Number.isFinite(Date.parse(prior.observedAt))) throw new Error('existing learning case is malformed');
      return { ...event, observedAt: prior.observedAt, alreadyRecorded: true };
    }
    await writeJsonAtomic(join(directory, `${event.id}.json`), event);
    return event;
  });
}

function calendarDay(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
    && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
}

export async function learningDigest(root, { since, until, topic, limit = 200 } = {}) {
  if (!Number.isInteger(limit) || limit < 1 || limit > 1000) throw new Error('learning digest limit must be 1..1000');
  for (const value of [since, until]) if (value !== undefined && !calendarDay(value)) throw new Error('learning date must be a real YYYY-MM-DD');
  if (topic !== undefined && (!KEY.test(topic) || !clean(topic))) throw new Error('learning topic must be a safe bounded key');
  if (since && until && since > until) throw new Error('learning date range is reversed');
  const state = (await readScopedJson(root, 'project-state.json', { maxBytes: 32 * 1024 * 1024 })).value;
  const directory = await safeCaseDirectory(root);
  const entries = directory ? (await readdir(directory)).filter(name => !name.startsWith('._') && name.endsWith('.json')).sort() : [];
  const items = [], issues = [], groups = new Map();
  for (const name of entries) {
    if (!KEY.test(name.slice(0, -5)) || !clean(name)) { issues.push({ code: 'invalid_case_filename' }); continue; }
    let event;
    try { event = (await readScopedJson(root, `runs/learning-cases/${name}`)).value; }
    catch { issues.push({ code: 'unreadable_case' }); continue; }
    if (event.kind !== 'learning_case' || event.schemaVersion !== 1 || !validCase(event)
      || event.projectId !== state.projectId || name !== `${event.id}.json`
      || typeof event.observedAt !== 'string' || !/^\d{4}-\d{2}-\d{2}T/.test(event.observedAt)
      || !clean(event.observedAt) || !calendarDay(event.observedAt.slice(0, 10)) || !Number.isFinite(Date.parse(event.observedAt))) { issues.push({ code: 'invalid_case' }); continue; }
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(event.observedAt)).map(p => [p.type, p.value]));
    const day = `${parts.year}-${parts.month}-${parts.day}`;
    if ((since && day < since) || (until && day > until) || (topic && event.topic !== topic)) continue;
    let valid = true;
    try { await validateCaseEvidence(root, event, state); } catch { valid = false; }
    if (!valid) issues.push({ caseId: event.id, code: 'evidence_changed_missing_or_acceptance_stale' });
    const key = `${event.topic}:${event.classification}`;
    const group = groups.get(key) ?? { topic: event.topic, classification: event.classification, count: 0, caseIds: [], verifiedAcceptanceCount: 0 };
    group.count++; group.caseIds.push(event.id);
    if (valid && event.classification === 'accepted_result') group.verifiedAcceptanceCount++;
    groups.set(key, group);
    items.push({ id: event.id, topic: event.topic, classification: event.classification,
      attribution: event.attribution, evidenceIntact: valid, observedAt: event.observedAt,
      summary: event.summary, evidence: event.evidence.map(ref => ({ path: clean(ref.path) ? ref.path : '[redacted]', sha256: HASH.test(ref.sha256 ?? '') ? ref.sha256 : null })),
      acceptanceScope: event.classification === 'accepted_result' ? 'this_exact_human_review_only' : 'not_acceptance',
      ...(event.classification === 'accepted_result' ? { currentReuseEligibility: valid ? 'current_exact_acceptance' : 'historically_recorded_acceptance_not_currently_reusable' } : {}) });
  }
  items.sort((a, b) => b.observedAt.localeCompare(a.observedAt) || a.id.localeCompare(b.id));
  return { kind: 'learning_digest', readOnly: true, timezone: 'Asia/Taipei', totalMatching: items.length,
    cases: items.slice(0, limit), truncated: items.length > limit, groups: [...groups.values()], issues,
    skillCandidates: [...groups.values()].filter(group => group.verifiedAcceptanceCount > 0)
      .map(group => ({ topic: group.topic, caseIds: items.filter(item => item.topic === group.topic && item.classification === 'accepted_result' && item.evidenceIntact).map(item => item.id), status: 'candidate_only', replayRequired: true, ruleActivated: false })),
    governance: { rawLogsRead: false, automaticRuleChanges: false, noIncidentDoesNotProveEffectiveness: true,
      localAcceptanceDoesNotProveRootClosure: true, failureIsNotAutomaticallyExecutionError: true } };
}

export async function captureLearningBestEffort(root, source, options = {}) {
  try {
    const ref = await readScopedJson(root, source.path);
    return await recordLearningCase(root, { id: `case-${createHash('sha256').update(`${source.path}:${ref.sha256}`).digest('hex').slice(0, 24)}`,
      topic: source.topic, classification: source.classification, attribution: source.attribution,
      summary: source.summary, evidence: [{ path: source.path, sha256: ref.sha256 }] });
  } catch {
    try { await options.onLearningError?.({ code: 'LEARNING_CAPTURE_FAILED' }); } catch {}
    return { status: 'not_recorded', code: 'LEARNING_CAPTURE_FAILED' };
  }
}
