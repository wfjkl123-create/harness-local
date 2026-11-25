import { writeFile } from 'node:fs/promises';
import { isDeepStrictEqual } from 'node:util';
import { join, resolve } from 'node:path';
import { assertProjectState } from '../domain/project-state.js';
import { readJson } from '../storage/json-store.js';
import { verifyArtifactFile, verifyLockedArtifact } from './artifact-file-service.js';
import { createStoryPlan } from './story-plan-service.js';

// Fields the publisher derives; they are recomputed, never copied or patched.
const DERIVED_FIELDS = ['directorEvents', 'kind', 'status', 'creativeBriefSha256'];
// Plan-level keys a change file may not replace. Shots go through shotChanges
// so that unchanged shots are provably carried over byte-for-byte.
const PROTECTED_PLAN_FIELDS = new Set(['id', 'schemaVersion', 'projectId', 'shotPlanning', 'targetDurationSec', 'creativeDecision', ...DERIVED_FIELDS]);
const PROTECTED_SHOT_FIELDS = new Set(['shotId']);
const PREVIEW_CHARS = 160;

function requireText(value, field) {
  if (typeof value !== 'string' || value.trim() === '') throw new TypeError(`${field} must be a non-empty string`);
}

function preview(value) {
  if (value === undefined) return '（无）';
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  return text.length > PREVIEW_CHARS ? `${text.slice(0, PREVIEW_CHARS)}…` : text;
}

// Lists only the leaves that differ, e.g. "directorIntent.whyThisShot", so the
// review page shows the actual edit rather than two identical truncated blobs.
function diffLeaves(before, after, path, output, limit = 20) {
  if (output.length >= limit || isDeepStrictEqual(before, after)) return output;
  const bothObjects = before && after && typeof before === 'object' && typeof after === 'object'
    && Array.isArray(before) === Array.isArray(after);
  if (!bothObjects) {
    output.push({ field: path, before: preview(before), after: preview(after) });
    return output;
  }
  const keys = Array.isArray(after)
    ? [...Array(Math.max(before.length, after.length)).keys()]
    : [...new Set([...Object.keys(before), ...Object.keys(after)])];
  for (const key of keys) diffLeaves(before[key], after[key], Array.isArray(after) ? `${path}[${key}]` : `${path}.${key}`, output, limit);
  return output;
}

function assertChanges(changes) {
  if (!changes || typeof changes !== 'object' || Array.isArray(changes)) throw new TypeError('changes must be an object');
  if (changes.schemaVersion !== 1) throw new TypeError('changes.schemaVersion must be 1');
  requireText(changes.id, 'changes.id');
  requireText(changes.reason, 'changes.reason');
  if (changes.id.endsWith('.changes')) throw new Error('changes.id must not end with .changes');
  const shotChanges = changes.shotChanges ?? [];
  const planChanges = changes.planChanges ?? {};
  if (!Array.isArray(shotChanges)) throw new TypeError('changes.shotChanges must be an array');
  if (!planChanges || typeof planChanges !== 'object' || Array.isArray(planChanges)) throw new TypeError('changes.planChanges must be an object');
  const seen = new Set();
  for (const [index, change] of shotChanges.entries()) {
    requireText(change?.shotId, `changes.shotChanges[${index}].shotId`);
    if (seen.has(change.shotId)) throw new Error(`shot ${change.shotId} is listed more than once`);
    seen.add(change.shotId);
    if (!change.fields || typeof change.fields !== 'object' || Array.isArray(change.fields) || Object.keys(change.fields).length === 0) {
      throw new TypeError(`changes.shotChanges[${index}].fields must be a non-empty object`);
    }
    for (const field of Object.keys(change.fields)) {
      if (PROTECTED_SHOT_FIELDS.has(field)) throw new Error(`shot field ${field} cannot be changed by a revision`);
    }
  }
  for (const field of Object.keys(planChanges)) {
    if (PROTECTED_PLAN_FIELDS.has(field)) throw new Error(`plan field ${field} cannot be changed by a revision`);
  }
  return { shotChanges, planChanges };
}

function renderMarkdown(summary) {
  const lines = [
    `# 这次改了什么：${summary.fromId} → ${summary.id}`,
    '',
    `原因：${summary.reason}`,
    '',
    `- 改动镜头：${summary.changedShots.length} 个（共 ${summary.totalShots} 个，未改 ${summary.unchangedShotIds.length} 个，逐字沿用）`,
    `- 受影响的视频段：${summary.affectedSegments.length ? summary.affectedSegments.join('、') : '无'}`,
    `- 方案层改动：${summary.changedPlanFields.length ? summary.changedPlanFields.join('、') : '无'}`,
    ''
  ];
  if (summary.planLevelMayAffectAllSegments) lines.push('> 方案层字段有改动，可能影响全部视频段，请逐段确认。', '');
  for (const shot of summary.changedShots) {
    lines.push(`## 镜头 ${shot.shotId}（${shot.segmentId ?? '未分段'}）`, '', '| 项目 | 改前 | 改后 |', '|---|---|---|');
    for (const field of shot.fields) lines.push(`| ${field.field} | ${field.before.replace(/\|/g, '\\|')} | ${field.after.replace(/\|/g, '\\|')} |`);
    lines.push('');
  }
  return `${lines.join('\n')}\n`;
}

/**
 * Publishes a new story_plan revision from an existing one plus a small change
 * file. Every unchanged shot is copied verbatim; the result goes through the
 * normal createStoryPlan validation and publication path, so review rules,
 * locks and creative-brief checks are unchanged.
 */
export async function reviseStoryPlan(root, { fromId, changes }) {
  root = resolve(root);
  requireText(fromId, 'fromId');
  const { shotChanges, planChanges } = assertChanges(changes);
  const state = assertProjectState(await readJson(join(root, 'project-state.json')));
  const base = state.artifacts.find(item => item.id === fromId && item.type === 'story_plan');
  if (!base) throw new Error(`story_plan not found: ${fromId}`);
  const file = await (base.status === 'locked' ? verifyLockedArtifact : verifyArtifactFile)(root, base);
  const previous = await readJson(file.path);
  if (!Array.isArray(previous?.shotPlanning?.shots)) throw new Error(`story plan ${fromId} has no shotPlanning.shots`);

  const input = structuredClone(previous);
  for (const field of DERIVED_FIELDS) delete input[field];
  input.id = changes.id;

  const shotsById = new Map(input.shotPlanning.shots.map(shot => [shot.shotId, shot]));
  const changedShots = [];
  for (const change of shotChanges) {
    const shot = shotsById.get(change.shotId);
    if (!shot) throw new Error(`shot not found in ${fromId}: ${change.shotId}`);
    const fields = [];
    for (const [field, value] of Object.entries(change.fields)) {
      if (isDeepStrictEqual(shot[field], value)) continue;
      diffLeaves(shot[field], value, field, fields);
      shot[field] = structuredClone(value);
    }
    if (fields.length) changedShots.push({ shotId: shot.shotId, segmentId: shot.segmentId ?? null, fields });
  }
  const changedPlanFields = [];
  for (const [field, value] of Object.entries(planChanges)) {
    if (isDeepStrictEqual(input[field], value)) continue;
    input[field] = structuredClone(value);
    changedPlanFields.push(field);
  }
  if (changedShots.length === 0 && changedPlanFields.length === 0) throw new Error('revision changes nothing; no new story plan published');

  const changedIds = new Set(changedShots.map(shot => shot.shotId));
  // Bookkeeping fields do not change what is filmed.
  const bookkeeping = new Set(['technicalRevisionBasis', 'approvalProvenance', 'basisArtifactId', 'basisReviewId']);
  const summary = {
    schemaVersion: 1,
    kind: 'story_plan_revision',
    id: changes.id,
    fromId,
    fromSha256: base.sha256,
    reason: changes.reason,
    totalShots: input.shotPlanning.shots.length,
    changedShots,
    unchangedShotIds: input.shotPlanning.shots.map(shot => shot.shotId).filter(shotId => !changedIds.has(shotId)),
    affectedSegments: [...new Set(changedShots.map(shot => shot.segmentId).filter(Boolean))].sort(),
    changedPlanFields,
    planLevelMayAffectAllSegments: changedPlanFields.some(field => !bookkeeping.has(field)),
    changeFileChars: JSON.stringify(changes).length,
    fullPlanChars: JSON.stringify(input).length
  };
  const summaryPath = `planning/story-plans/${changes.id}.changes.json`;
  const artifact = await createStoryPlan(root, input, {
    publicationWrites: () => [{ path: join(root, summaryPath), value: summary }]
  });
  const markdownPath = `planning/story-plans/${changes.id}.changes.md`;
  await writeFile(join(root, markdownPath), renderMarkdown(summary), { flag: 'wx' });
  return { artifact, summaryPath, markdownPath, summary };
}
