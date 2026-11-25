import { isAbsolute, relative, resolve, join, sep, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { lstat, mkdir, realpath } from 'node:fs/promises';
import { option } from './args.js';
import { readJson, writeJsonAtomic } from '../storage/json-store.js';
import { buildImagePromptPlan } from '../services/image-profile-router-service.js';
import { verifyArtifactFile, verifyLockedArtifact, inspectArtifactFile } from '../services/artifact-file-service.js';
import { loadVerifiedCapabilityManifest } from '../services/director-route-service.js';
import { requireMatchingAssetVisualAudit } from '../domain/asset-visual-audit.js';
import { canonicalAssetType } from '../services/asset-service.js';
import { currentArtifactsOf } from '../domain/current-artifact.js';

function outside(root, candidate) {
  const value = relative(root, candidate);
  return value === '..' || value.startsWith(`..${sep}`) || isAbsolute(value);
}

function inside(root, value, label) {
  const path = resolve(root, value);
  if (outside(root, path)) throw new Error(`${label} must stay inside project root`);
  return path;
}

async function projectJson(root, value, label) {
  if (isAbsolute(value)) throw new Error(`${label} must be project-relative`);
  const inspected = await inspectArtifactFile(root, value);
  return readJson(inspected.path);
}

async function safeOutput(root, path) {
  const relativeDirectory = relative(root, dirname(path));
  if (outside(root, dirname(path))) throw new Error('image prompt plan output directory escapes project root');
  let current = root;
  for (const part of relativeDirectory.split(sep).filter(Boolean)) {
    current = join(current, part);
    try {
      if ((await lstat(current)).isSymbolicLink()) throw new Error('image prompt plan output directory must not contain symlinks');
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      await mkdir(current);
    }
  }
  const [actualRoot, actualParent] = await Promise.all([realpath(root), realpath(dirname(path))]);
  if (outside(actualRoot, actualParent)) throw new Error('image prompt plan output directory escapes project root');
  try {
    if ((await lstat(path)).isSymbolicLink()) throw new Error('image prompt plan output must not be a symlink');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}

export function planningSatisfiedAssetTypes(state) {
  if (!state) return [];
  const planningState = { ...state, artifacts: currentArtifactsOf(state.artifacts ?? []).filter(item => !item.invalidatedByScopeRevisionId) };
  return [...new Set(planningState.artifacts
    .filter(item => ['project_asset', 'segment_asset'].includes(item.type))
    .filter(item => {
      if (item.status === 'locked') return true;
      if (!['draft', 'rework', 'awaiting_review'].includes(item.status)) return false;
      // Image planning must not invent an image task for a prepared audio
      // reference. Audio has no pixel-audit contract; its exact file still
      // remains pending for the normal Gate 3 human review and lock.
      if (item.mediaKind === 'audio') return true;
      try {
        requireMatchingAssetVisualAudit(planningState, item);
        return true;
      } catch {
        return false;
      }
    })
    // The explicit front-face director profile and its canonical single-view
    // manifest responsibility are both satisfied by the same audited pixels.
    // Neither responsibility implies a multi-view character board.
    // An accepted three-panel sheet also supplies frontal identity. Preserve
    // its real coverage type; this alias is only for non-generating planning.
    .flatMap(item => item.assetType === 'character_reference_three_panel'
      ? [item.assetType, 'character_identity_single_view']
      : item.assetType === 'character_front_face_closeup_v1'
      ? [item.assetType, canonicalAssetType(item.assetType)]
      : [canonicalAssetType(item.assetType)]))];
}

export function validateRemainingAssetLifecycle(plan, state) {
  const pending = plan?.remainingAssetLifecycle?.existingAssetsPendingGate3Lock ?? [];
  if (pending.length === 0) return;
  if (!state) throw new Error('remaining asset lifecycle requires project state');
  for (const expected of pending) {
    const artifact = (state.artifacts ?? []).find(item => item.id === expected.assetId);
    if (!artifact) throw new Error(`remaining asset lifecycle references unknown artifact ${expected.assetId}`);
    if (artifact.assetType !== expected.assetType || artifact.sha256 !== expected.sha256) {
      throw new Error(`remaining asset lifecycle does not match artifact ${expected.assetId}`);
    }
    if (artifact.status === 'locked') {
      throw new Error(`remaining asset lifecycle incorrectly marks locked artifact ${expected.assetId} as pending Gate 3 lock`);
    }
  }
}

export async function verifyShotAssetPlanningBindings(root, input, state, manifest) {
  if (input.shotAssetNeeds === undefined) return [];
  if (!input.shotAssetNeeds || typeof input.shotAssetNeeds !== 'object' || Array.isArray(input.shotAssetNeeds)
    || !Array.isArray(input.shotAssetNeeds.requirements)) throw new TypeError('shotAssetNeeds requires an object and requirements array');
  if (input.shotAssetNeeds.requirements.some(need => !need || typeof need !== 'object' || Array.isArray(need))) {
    throw new TypeError('shotAssetNeeds requirements must be objects');
  }
  if (!state || !manifest) throw new Error('shot-derived asset planning requires a verified project route');
  const current = currentArtifactsOf(state.artifacts ?? []).filter(item => !item.invalidatedByScopeRevisionId);
  const story = current.find(item => item.id === manifest.storyPlanId && item.type === 'story_plan' && item.status === 'locked');
  if (!story || story.sha256 !== manifest.storyPlanSha256) throw new Error('shot asset story binding is not current and locked');
  await verifyLockedArtifact(root, story);
  const reused = [];
  for (const need of input.shotAssetNeeds.requirements ?? []) {
    if (need.disposition !== 'reuse') continue;
    const asset = current.find(item => item.id === need.assetId && ['project_asset', 'segment_asset'].includes(item.type) && item.status === 'locked');
    if (!asset || asset.sha256 !== need.sha256) throw new Error(`reused shot asset ${need.assetId} is not current locked exact-SHA`);
    await verifyLockedArtifact(root, asset);
    reused.push(asset);
  }
  return reused;
}

export async function runImagePromptPlan(args) {
  const root = resolve(option(args, 'project'));
  const inputValue = option(args, 'input');
  const input = await projectJson(root, inputValue, 'image prompt plan input');
  const requestedProfile = option(args, 'model-profile', { required: false });
  const modelProfile = requestedProfile
    ? await projectJson(root, requestedProfile, 'model profile')
    : await readJson(fileURLToPath(new URL('../../knowledge/image-profiles/model-profiles/codex-image-gen-generic-v1.json', import.meta.url)));
  const state = await readJson(join(root, 'project-state.json')).catch(error => error.code === 'ENOENT' ? null : Promise.reject(error));
  const routed = state ? await loadVerifiedCapabilityManifest(root, state) : null;
  // Prompt planning is non-generating. A draft asset may satisfy the planning
  // route when an exact-SHA clean-zero-context visual audit is already locked;
  // the asset itself still remains pending for the normal Gate 3 human review.
  const satisfiedAssetTypes = planningSatisfiedAssetTypes(state);
  const reusableAssets = await verifyShotAssetPlanningBindings(root, input, state, routed?.manifest ?? null);
  const verifiedMasterAssets = [];
  const currentMasterState = state ? { ...state, artifacts: currentArtifactsOf(state.artifacts ?? []).filter(a => !a.invalidatedByScopeRevisionId) } : null;
  for (const masterId of new Set((input.seriesExpansion ?? []).map(group => group.masterAssetId))) {
    const asset = currentMasterState?.artifacts.find(a => a.id === masterId);
    if (asset && (asset.mediaKind !== 'image' || !['draft', 'awaiting_review', 'rework', 'locked'].includes(asset.status))) throw new Error('series master must be a current image asset');
    if (!asset) continue;
    const audit = requireMatchingAssetVisualAudit(currentMasterState, asset);
    await verifyArtifactFile(root, asset);
    await verifyLockedArtifact(root, audit);
    if (asset.humanVisualExceptionId) {
      const exception = currentMasterState.artifacts.find(a => a.id === asset.humanVisualExceptionId);
      await verifyLockedArtifact(root, exception);
    }
    verifiedMasterAssets.push({ id: asset.id, path: asset.path, sha256: asset.sha256 });
  }
  const plan = buildImagePromptPlan(input, modelProfile, {
    verifiedMasterAssets,
    capabilityManifest: routed?.manifest ?? null,
    satisfiedAssetTypes,
    reusableAssets
  });
  validateRemainingAssetLifecycle(plan, state);
  const requestedOutput = option(args, 'out', { required: false });
  const outputPath = inside(root, requestedOutput ?? join('runs', 'image-prompt-plans', `${plan.id}.json`), 'image prompt plan output');
  await safeOutput(root, outputPath);
  const existing = await readJson(outputPath).catch(error => {
    if (error.code === 'ENOENT') return null;
    throw error;
  });
  if (existing && existing.planFingerprint !== plan.planFingerprint) throw new Error(`image prompt plan ${plan.id} already exists with a different fingerprint`);
  if (!existing) await writeJsonAtomic(outputPath, plan);
  return { ...plan, path: relative(root, outputPath).split(sep).join('/') };
}
