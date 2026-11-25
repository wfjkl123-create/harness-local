import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { extname, join, resolve } from 'node:path';
import { readJson } from '../storage/json-store.js';

const VIDEO_EXTENSIONS = new Set(['.mp4', '.mov']);
const OUTPUT_DIRS = ['outputs', 'delivery'];

function codePattern(productCode) {
  if (typeof productCode !== 'string' || !/^[0-9A-Za-z-]{2,40}$/.test(productCode)) {
    throw new TypeError('productCode must be 2-40 letters, digits or hyphens');
  }
  // Token match: "8095" hits "product-8095" and "8095藏红花" but not a SHA such as "a8095b".
  return new RegExp(`(?<![0-9A-Za-z])${productCode}(?![0-9A-Za-z])`, 'i');
}

async function optionalJson(path) {
  try { return await readJson(path); } catch { return null; }
}

async function countVideoFiles(directory, depth = 3) {
  let entries;
  try { entries = await readdir(directory, { withFileTypes: true }); } catch { return 0; }
  let count = 0;
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    if (entry.isDirectory() && depth > 0) count += await countVideoFiles(join(directory, entry.name), depth - 1);
    else if (entry.isFile() && VIDEO_EXTENSIONS.has(extname(entry.name).toLowerCase())) count += 1;
  }
  return count;
}

function latestLocked(artifacts, type) {
  return artifacts.filter(item => item.type === type && item.status === 'locked')
    .sort((left, right) => (right.revision ?? 0) - (left.revision ?? 0))[0]?.id ?? null;
}

function stageLabel(summary) {
  if (summary.finalEditLocked) return '已锁定成片';
  if (summary.lockedVideoSegments > 0) return '已有锁定视频片段';
  if (summary.latestLockedStoryPlan) return '剧本与分镜已锁定';
  if (summary.latestLockedCreativeBrief) return '创意已锁定';
  return '前期规划中';
}

/**
 * Read-only lookup of earlier projects for a product code and/or an exact
 * reference video. It never writes to any project; unreadable projects are
 * reported rather than silently dropped.
 */
export async function findProjectHistory(projectsRoot, { productCode, referenceSha256 } = {}) {
  projectsRoot = resolve(projectsRoot);
  if (!productCode && !referenceSha256) throw new TypeError('productCode or referenceSha256 is required');
  if (referenceSha256 !== undefined && !/^[a-f0-9]{64}$/.test(referenceSha256)) throw new TypeError('referenceSha256 must be a lowercase SHA-256');
  const pattern = productCode ? codePattern(productCode) : null;
  const projects = [];
  const unreadable = [];

  for (const entry of await readdir(projectsRoot, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
    const root = join(projectsRoot, entry.name);
    const state = await optionalJson(join(root, 'project-state.json'));
    if (!state || !Array.isArray(state.artifacts)) {
      if (pattern?.test(entry.name)) unreadable.push({ directory: entry.name, reason: 'project-state.json missing or unreadable' });
      continue;
    }
    const intake = await optionalJson(join(root, 'brief', 'director-intake-v1.json'));
    const requestText = typeof intake?.requestText === 'string' ? intake.requestText : null;
    const matchedOn = [];
    if (pattern) {
      if (pattern.test(entry.name) || pattern.test(state.projectId ?? '')) matchedOn.push('project_name');
      if (requestText && pattern.test(requestText)) matchedOn.push('request_text');
      if (state.artifacts.some(item => [item.id, item.path, item.productId].some(value => typeof value === 'string' && pattern.test(value)))) {
        matchedOn.push('artifact');
      }
    }
    if (referenceSha256 && state.artifacts.some(item => item.type === 'reference_video'
      && (item.sha256 === referenceSha256 || item.sourceInputSha256 === referenceSha256))) {
      matchedOn.push('same_reference_video');
    }
    if (matchedOn.length === 0) continue;

    const artifacts = state.artifacts;
    const summary = {
      directory: entry.name,
      projectId: state.projectId ?? null,
      matchedOn,
      phase: state.phase ?? null,
      updatedAt: state.updatedAt ?? null,
      requestText: requestText ? requestText.slice(0, 160) : null,
      latestLockedCreativeBrief: latestLocked(artifacts, 'creative_brief'),
      latestLockedStoryPlan: latestLocked(artifacts, 'story_plan'),
      lockedVideoSegments: artifacts.filter(item => item.type === 'video_segment' && item.status === 'locked').length,
      finalEditLocked: artifacts.some(item => item.type === 'final_edit' && item.status === 'locked'),
      videoFilesInOutputs: (await Promise.all(OUTPUT_DIRS.map(dir => countVideoFiles(join(root, dir))))).reduce((sum, n) => sum + n, 0)
    };
    summary.stage = stageLabel(summary);
    projects.push(summary);
  }

  projects.sort((left, right) => String(right.updatedAt ?? '').localeCompare(String(left.updatedAt ?? '')));
  return { productCode: productCode ?? null, referenceSha256: referenceSha256 ?? null, total: projects.length, projects, unreadable };
}

export async function sha256OfFile(path) {
  return createHash('sha256').update(await readFile(path)).digest('hex');
}
