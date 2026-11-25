import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { readJson, writeJsonAtomic } from '../storage/json-store.js';
import { assertProjectState } from '../domain/project-state.js';
import { assertStoryPlan } from '../domain/story-plan.js';
import { assertCapabilityManifest, compileDirectorCapabilityManifest, resolveApprovedIdentityCoverage, DIRECTOR_ROUTE_VERSION } from '../domain/director-capability.js';
import { verifyArtifactFile, verifyLockedArtifact } from './artifact-file-service.js';
import { registerArtifact } from './intake-service.js';
import { autoLockArtifact } from './review-service.js';
import { withProjectLock } from '../storage/project-lock.js';
import { loadCanonicalSegments } from '../commands/assets.js';
import { loadExecutionClipRouting } from './execution-clip-routing-service.js';

function latestLockedStoryPlan(state, requestedId) {
  const candidates = state.artifacts
    .filter(item => item.type === 'story_plan'
      && item.status === 'locked'
      && typeof item.invalidatedByScopeRevisionId !== 'string'
      && (!requestedId || item.id === requestedId))
    .sort((left, right) => right.revision - left.revision || right.id.localeCompare(left.id));
  if (candidates.length === 0) throw new Error(`a locked story_plan is required${requestedId ? `: ${requestedId}` : ''}`);
  if (candidates.length > 1 && candidates[0].revision === candidates[1].revision) throw new Error(`multiple locked story_plan artifacts have revision ${candidates[0].revision}`);
  return candidates[0];
}

function durationOfCanonicalSegment(segment) {
  if (Number.isFinite(segment?.duration)) return Number(segment.duration);
  if (Array.isArray(segment?.timeRange) && segment.timeRange.length === 2
    && Number.isFinite(segment.timeRange[0]) && Number.isFinite(segment.timeRange[1])) {
    return Number(segment.timeRange[1]) - Number(segment.timeRange[0]);
  }
  return null;
}

// An explicitly reviewed static-frame route may preserve a longer raw take
// while keeping the locked Story Plan's editorial target. This changes no
// clock or trim point: both durations must independently match the capability.
function reviewedStaticDurationContract(segment) {
  if (segment?.firstFrameProvenance?.profileId !== 'reviewed_static_reuse_v1'
    || segment.editorialDuration === undefined) return null;
  const generation = durationOfCanonicalSegment(segment);
  const editorial = segment.editorialDuration;
  if (!Number.isFinite(generation) || generation <= 0 || !Number.isFinite(editorial)
    || editorial <= 0 || editorial > generation) {
    throw new Error('reviewed static route requires valid positive editorial duration no longer than raw generation duration');
  }
  return { generation, editorial };
}

function remapSegmentKeyedRecord(value, identityMap) {
  return Object.fromEntries(Object.entries(value ?? {}).map(([segmentId, entry]) => [identityMap.get(segmentId) ?? segmentId, entry]));
}

// The story plan and the locked segmentation are independently reviewed contracts.
// A legacy-friendly story plan can use editorial unit IDs (for example u01), while
// the generation plan uses canonical segment IDs. We may bridge only when the two
// locked contracts prove an exact, ordered, duration-preserving one-to-one mapping.
// Any partial or ambiguous mapping remains a hard error rather than silently moving
// work across segments.
export function reconcileCapabilityManifestSegmentIds(manifest, canonicalSegments) {
  // Some workflow-v2 projects intentionally defer the canonical segmentation
  // artifact until segment execution. With no canonical contract to compare,
  // preserve the exact reviewed story-plan IDs instead of inventing a map.
  if (canonicalSegments.length === 0) return { manifest, segmentIdentityMap: null };
  const routedSegmentIds = [...new Set(manifest.shots.map(shot => shot.segmentId))];
  const canonicalIds = canonicalSegments.map(segment => segment?.id);
  if (routedSegmentIds.every(segmentId => canonicalIds.includes(segmentId))) {
    const guidance = manifest.executability?.generationGuidance;
    if (!Array.isArray(guidance) || guidance.length !== routedSegmentIds.length) {
      throw new Error('capability manifest and locked segmentation require one exact duration record per named segment');
    }
    for (const canonical of canonicalSegments) {
      const reviewed = reviewedStaticDurationContract(canonical);
      const expectedDuration = reviewed?.editorial ?? durationOfCanonicalSegment(canonical);
      const entry = guidance.find(item => item?.segmentId === canonical.id);
      if (expectedDuration === null || !entry
        || reviewed && (entry.finalEditDurationSec !== reviewed.editorial || entry.generationDurationSec !== reviewed.generation)
        || Math.abs(entry.finalEditDurationSec - expectedDuration) > 0.001
        || entry.generationDurationSec + 0.001 < expectedDuration) {
        throw new Error(`capability manifest and locked segmentation disagree for ${canonical?.id ?? 'unknown'}; create a reviewed segmentation replacement instead of silently reusing the named segment`);
      }
    }
    return { manifest, segmentIdentityMap: null };
  }
  if (routedSegmentIds.some(segmentId => canonicalIds.includes(segmentId))) {
    throw new Error('capability manifest mixes canonical and non-canonical segment identities; create a reviewed reconciliation instead of guessing a map');
  }
  const guidance = manifest.executability?.generationGuidance;
  if (!Array.isArray(guidance) || routedSegmentIds.length !== canonicalSegments.length || guidance.length !== routedSegmentIds.length) {
    throw new Error('capability manifest and locked segmentation cannot be reconciled one-to-one; create a reviewed story-plan replacement');
  }
  const identityMap = new Map();
  for (let index = 0; index < routedSegmentIds.length; index += 1) {
    const routedId = routedSegmentIds[index];
    const canonical = canonicalSegments[index];
    const reviewed = reviewedStaticDurationContract(canonical);
    const canonicalDuration = reviewed?.editorial ?? durationOfCanonicalSegment(canonical);
    const guidanceEntry = guidance[index];
    if (!canonical?.id || canonicalDuration === null || guidanceEntry?.segmentId !== routedId
      || reviewed && (guidanceEntry.finalEditDurationSec !== reviewed.editorial || guidanceEntry.generationDurationSec !== reviewed.generation)
      || guidanceEntry.finalEditDurationSec !== canonicalDuration
      || guidanceEntry.generationDurationSec + 0.001 < canonicalDuration) {
      throw new Error('capability manifest and locked segmentation differ in order or duration; create a reviewed story-plan replacement');
    }
    identityMap.set(routedId, canonical.id);
  }
  const remapped = assertCapabilityManifest({
    ...manifest,
    shots: manifest.shots.map(shot => ({ ...shot, segmentId: identityMap.get(shot.segmentId) })),
    requiredAssetsBySegment: remapSegmentKeyedRecord(manifest.requiredAssetsBySegment, identityMap),
    requiredArtifactsBySegment: remapSegmentKeyedRecord(manifest.requiredArtifactsBySegment, identityMap),
    executability: {
      ...manifest.executability,
      generationGuidance: guidance.map(entry => ({ ...entry, segmentId: identityMap.get(entry.segmentId) }))
    }
  }, { allowLegacyMissingProjectRequiredAssets: true });
  return {
    manifest: remapped,
    segmentIdentityMap: Object.fromEntries(identityMap)
  };
}

export function currentCapabilityForStory(state, storyArtifact) {
  const candidates = state.artifacts.filter(item => item.type === 'capability_manifest'
    && item.storyPlanId === storyArtifact.id && item.storyPlanSha256 === storyArtifact.sha256
    && item.routeVersion === DIRECTOR_ROUTE_VERSION
    && typeof item.invalidatedByScopeRevisionId !== 'string');
  const current = candidates.filter(item => !(item.status !== 'locked' && candidates.some(parent =>
    parent.status === 'locked' && parent.id === item.supersedesArtifactId))
    && !candidates.some(successor => successor.status === 'locked' && successor.supersedesArtifactId === item.id));
  if (current.length > 1) throw new Error('multiple current capability manifests for the locked story plan');
  return current[0];
}

async function validateCapabilityActivation(root, state, capabilityManifestId, requestedStoryId) {
  const story = latestLockedStoryPlan(state);
  if (requestedStoryId && requestedStoryId !== story.id) throw new Error('capability activation requires the current locked story plan');
  const storyFile = await verifyLockedArtifact(root, story);
  const plan = assertStoryPlan(await readJson(storyFile.path));
  const seen = new Set();
  let id = capabilityManifestId;
  let target;
  let origin;
  while (id) {
    if (seen.has(id)) throw new Error('capability activation supersedes chain contains a cycle');
    seen.add(id);
    const artifact = state.artifacts.find(item => item.id === id && item.type === 'capability_manifest');
    if (!artifact || artifact.status !== 'locked') throw new Error('capability activation requires a continuous locked supersedes chain');
    if (typeof artifact.invalidatedByScopeRevisionId === 'string') throw new Error('capability activation cannot use an invalidated manifest');
    if (artifact.storyPlanId !== story.id || artifact.storyPlanSha256 !== story.sha256 || artifact.routeVersion !== DIRECTOR_ROUTE_VERSION) {
      throw new Error('capability activation chain must match the current locked story ID/SHA and route version');
    }
    const file = await verifyLockedArtifact(root, artifact);
    const manifest = await readJson(file.path);
    if (manifest.id !== artifact.id || manifest.storyPlanId !== story.id || manifest.storyPlanSha256 !== story.sha256
      || (artifact.supersedesArtifactId ?? null) !== (manifest.supersedesArtifactId ?? null)) {
      throw new Error('capability activation supersedes chain descriptor and file disagree');
    }
    if (!target) {
      // The final target must pass today's complete schema/segment checks.
      // Superseded historical nodes retain their exact review/hash evidence;
      // their old schema failure cannot prevent a correctly reviewed repair.
      const inspected = await loadVerifiedCapabilityManifest(root, { ...state, verifiedCapabilityManifestId: id });
      const proof = resolveApprovedIdentityCoverage(plan, { storyPlanSha256: story.sha256 });
      if ((proof || inspected.manifest.identityCoverageResolution)
        && !isDeepStrictEqual(inspected.manifest.identityCoverageResolution, proof)) {
        throw new Error('capability activation identity coverage source must equal the actual locked story scope');
      }
      target = artifact;
    }
    origin = { artifact, manifest };
    id = artifact.supersedesArtifactId;
  }
  if (!target) throw new Error('capability activation requires a locked target');
  const expected = compileDirectorCapabilityManifest(plan, { storyPlanId: story.id, storyPlanSha256: story.sha256 });
  // A derived route must terminate at the actual deterministic compiler output,
  // rather than at an unrelated capability bearing the right story metadata.
  const persisted = structuredClone(origin.manifest);
  delete persisted.createdAt;
  delete expected.createdAt;
  // The explicit approved single-view wording resolver may have been added
  // after this immutable root was compiled. Allow only that exact normalization.
  if (!persisted.identityCoverageResolution && expected.identityCoverageResolution) {
    const mapAssets = values => values.map(type => type === 'character_board' ? expected.identityCoverageResolution.resolvedAssetType : type);
    persisted.projectRequiredAssets = mapAssets(persisted.projectRequiredAssets);
    persisted.shots = persisted.shots.map(shot => ({ ...shot, requiredAssets: mapAssets(shot.requiredAssets),
      capabilities: expected.identityCoverageResolution.resolvedAssetType === 'character_front_face_closeup_v1'
        ? shot.capabilities.map(capability => ({ ...capability, requiredAssets: mapAssets(capability.requiredAssets) }))
        : shot.capabilities }));
    persisted.requiredAssetsBySegment = Object.fromEntries(Object.entries(persisted.requiredAssetsBySegment)
      .map(([segmentId, assets]) => [segmentId, mapAssets(assets)]));
    persisted.identityCoverageResolution = structuredClone(expected.identityCoverageResolution);
  }
  // Older compiler output expanded a reviewed cuts-only scene-reference
  // route into an extra generated storyboard. Normalize only that redundant
  // requirement; the remaining complete source manifest must still equal
  // today's deterministic compiler output byte-for-byte in meaning.
  if (plan.videoExecutionBoundary?.executionControlStrategy === 'user_authorized_reference_multi_shot'
    && expected.shots.every(shot => !shot.capabilities.some(capability => capability.id === 'storyboard-control-v1'))) {
    persisted.shots = persisted.shots.map(shot => ({
      ...shot,
      capabilities: shot.capabilities.filter(capability => capability.id !== 'storyboard-control-v1'),
      requiredAssets: shot.requiredAssets.filter(type => type !== 'storyboard')
    }));
    persisted.requiredAssetsBySegment = Object.fromEntries(Object.entries(persisted.requiredAssetsBySegment)
      .map(([segmentId, assets]) => [segmentId, assets.filter(type => type !== 'storyboard')]));
  }
  if (!isDeepStrictEqual(persisted, expected)) throw new Error('capability activation chain must originate from the compiled story capability');
  return target;
}

export async function activateLockedCapabilityManifest(root, capabilityManifestId, requestedStoryId) {
  const state = assertProjectState(await readJson(join(root, 'project-state.json')));
  await validateCapabilityActivation(root, state, capabilityManifestId, requestedStoryId);
  return withProjectLock(root, async () => {
    const statePath = join(root, 'project-state.json');
    const current = assertProjectState(await readJson(statePath));
    const artifact = await validateCapabilityActivation(root, current, capabilityManifestId, requestedStoryId);
    current.verifiedCapabilityManifestId = artifact.id;
    current.directorRoutingVersion = 1;
    current.updatedAt = new Date().toISOString();
    await writeJsonAtomic(statePath, assertProjectState(current));
    return { artifact, activated: true };
  });
}

export async function routeLockedStoryPlan(root, requestedId, { executionClipPlanPath, capabilityManifestId } = {}) {
  if (capabilityManifestId) {
    if (executionClipPlanPath) throw new Error('capability activation cannot be combined with execution clip routing');
    return activateLockedCapabilityManifest(root, capabilityManifestId, requestedId);
  }
  let state = assertProjectState(await readJson(join(root, 'project-state.json')));
  const storyArtifact = latestLockedStoryPlan(state, requestedId);
  const inspected = await verifyLockedArtifact(root, storyArtifact);
  const plan = assertStoryPlan(await readJson(inspected.path));
  if (plan.schemaVersion !== 2) {
    const error = new Error(`locked story plan ${storyArtifact.id} uses schemaVersion ${plan.schemaVersion}; create a schemaVersion 2 replacement and review it at the existing Gate 2 before director routing`);
    error.code = 'DIRECTOR_ROUTE_STORY_PLAN_V2_REQUIRED';
    throw error;
  }
  const executionRouting = executionClipPlanPath
    ? await loadExecutionClipRouting(root, executionClipPlanPath, plan, {storyPlanId:storyArtifact.id,storyPlanSha256:inspected.sha256}) : null;
  const compiledManifest = compileDirectorCapabilityManifest(plan, {
    storyPlanId: storyArtifact.id,
    storyPlanSha256: inspected.sha256,
    ...(executionRouting ? {executionClipPlan:executionRouting.plan} : {})
  });
  if (compiledManifest.identityCoverageResolution?.version === 2) {
    compiledManifest.id += '-frontal-age-face-v1';
  }
  if (executionRouting) {
    compiledManifest.id += `-clips-${executionRouting.binding.sha256.slice(0,12)}`;
    compiledManifest.executionClipPlanBinding = executionRouting.binding;
  }
  const manifest = assertCapabilityManifest(compiledManifest);
  const existing = state.artifacts.find(a=>a.id===manifest.id && a.type==='capability_manifest');
  if (existing?.status === 'locked') {
    const existingFile = await verifyLockedArtifact(root, existing);
    assertCapabilityManifest(await readJson(existingFile.path), { allowLegacyMissingProjectRequiredAssets: true });
    if (state.verifiedCapabilityManifestId !== existing.id || state.directorRoutingVersion !== 1) {
      await withProjectLock(root, async () => {
        const statePath = join(root, 'project-state.json');
        const current = assertProjectState(await readJson(statePath));
        current.verifiedCapabilityManifestId = existing.id;
        current.directorRoutingVersion = 1;
        current.updatedAt = new Date().toISOString();
        assertProjectState(current);
        await writeJsonAtomic(statePath, current);
      });
    }
    return { artifact: existing, reused: true };
  }
  if (existing && !['draft', 'rework'].includes(existing.status)) throw new Error(`existing capability manifest ${existing.id} is ${existing.status}; resolve it before rerouting`);

  const predecessor = state.artifacts
    .filter(item => item.type === 'capability_manifest'
      && item.storyPlanId === storyArtifact.id
      && item.storyPlanSha256 === inspected.sha256
      && item.status === 'locked'
      && item.id !== manifest.id
      && typeof item.invalidatedByScopeRevisionId !== 'string')
    .sort((left, right) => right.revision - left.revision || right.id.localeCompare(left.id))[0] ?? null;
  if (predecessor && (manifest.id.endsWith('-source-reuse-v1') || manifest.id.endsWith('-frontal-age-face-v1')
    || manifest.id.endsWith('-text-axis-v1'))) manifest.supersedesArtifactId = predecessor.id;
  const relativePath = `planning/capability-manifests/${manifest.id}.json`;
  if (existing) {
    const existingFile = await verifyArtifactFile(root, existing);
    const existingManifest = assertCapabilityManifest(await readJson(existingFile.path), { allowLegacyMissingProjectRequiredAssets: true });
    if (existingManifest.id !== manifest.id
      || existingManifest.storyPlanId !== storyArtifact.id
      || existingManifest.storyPlanSha256 !== inspected.sha256) {
      throw new Error(`existing capability manifest ${existing.id} does not match the exact locked story plan`);
    }
  } else {
    await writeJsonAtomic(join(root, relativePath), manifest);
  }
  const artifact = existing ?? await registerArtifact(root, {
    id: manifest.id,
    type: 'capability_manifest',
    revision: predecessor ? predecessor.revision + 1 : storyArtifact.revision,
    status: 'draft',
    path: relativePath,
    storyPlanId: storyArtifact.id,
    storyPlanSha256: inspected.sha256,
    routeVersion: manifest.routeVersion,
    routePrecision: manifest.routePrecision,
    storyPlanSchemaVersion: manifest.storyPlanSchemaVersion,
    segmentIds: Object.keys(manifest.requiredAssetsBySegment),
    projectRequiredAssets: structuredClone(manifest.projectRequiredAssets),
    ...(manifest.identityCoverageResolution ? { identityCoverageResolution: structuredClone(manifest.identityCoverageResolution) } : {}),
    requiredAssetsBySegment: structuredClone(manifest.requiredAssetsBySegment),
    requiredArtifactsBySegment: structuredClone(manifest.requiredArtifactsBySegment),
    ...(executionRouting ? {executionClipPlanBinding:executionRouting.binding} : {}),
    ...(predecessor ? { supersedesArtifactId: predecessor.id } : {})
  });
  await autoLockArtifact(root, artifact.id, 'auto-locked: deterministic director capability route compiled from the exact locked story plan');

  await withProjectLock(root, async () => {
    const statePath = join(root, 'project-state.json');
    const current = assertProjectState(await readJson(statePath));
    const locked = current.artifacts.find(item => item.id === artifact.id && item.type === 'capability_manifest' && item.status === 'locked');
    if (!locked) throw new Error('capability manifest was not locked after routing');
    const currentStory = current.artifacts.find(item => item.id === storyArtifact.id
      && item.status === 'locked'
      && typeof item.invalidatedByScopeRevisionId !== 'string');
    if (!currentStory || currentStory.sha256 !== inspected.sha256) throw new Error('story plan changed before capability route activation');
    current.verifiedCapabilityManifestId = locked.id;
    current.directorRoutingVersion = 1;
    current.updatedAt = new Date().toISOString();
    assertProjectState(current);
    await writeJsonAtomic(statePath, current);
    state = current;
  });
  return { artifact: state.artifacts.find(item => item.id === artifact.id), reused: false, manifest };
}

export async function loadVerifiedCapabilityManifest(root, state, { segmentId } = {}) {
  if (!state.verifiedCapabilityManifestId) return null;
  const artifact = state.artifacts.find(item => item.id === state.verifiedCapabilityManifestId && item.type === 'capability_manifest');
  if (!artifact || artifact.status !== 'locked') throw new Error('verified capability manifest must reference a locked artifact');
  if (typeof artifact.invalidatedByScopeRevisionId === 'string') {
    throw new Error(`verified capability manifest ${artifact.id} was invalidated by ${artifact.invalidatedByScopeRevisionId}`);
  }
  const inspected = await verifyLockedArtifact(root, artifact);
  const persistedManifest = assertCapabilityManifest(await readJson(inspected.path), { allowLegacyMissingProjectRequiredAssets: true });
  if (persistedManifest.executionClipPlanBinding) {
    const bound = persistedManifest.executionClipPlanBinding;
    const story = state.artifacts.find(a=>a.id===persistedManifest.storyPlanId && a.status==='locked');
    if (!story) throw new Error('execution clip routing story is no longer locked');
    const storyFile = await verifyLockedArtifact(root,story);
    const routed = await loadExecutionClipRouting(root,bound.path,await readJson(storyFile.path),{storyPlanId:story.id,storyPlanSha256:storyFile.sha256});
    if (JSON.stringify(routed.binding)!==JSON.stringify(bound) || JSON.stringify(artifact.executionClipPlanBinding)!==JSON.stringify(bound)) {
      throw new Error('execution clip routing input binding changed');
    }
  }
  const canonicalSegments = await loadCanonicalSegments(root, state, { requireLockedSegmentation: false });
  const { manifest, segmentIdentityMap } = reconcileCapabilityManifestSegmentIds(persistedManifest, canonicalSegments);
  if (manifest.shots.some(shot => shot.legacyInference !== false)) {
    throw new Error('verified capability manifest contains legacy inference; replace its story plan with schemaVersion 2 before continuing');
  }
  if (manifest.id !== artifact.id || manifest.storyPlanId !== artifact.storyPlanId || manifest.storyPlanSha256 !== artifact.storyPlanSha256) {
    throw new Error('capability manifest identity does not match its artifact descriptor');
  }
  if (artifact.routePrecision !== 'explicit_v2' || artifact.storyPlanSchemaVersion !== 2) {
    throw new Error('verified capability artifact descriptor does not prove explicit schemaVersion 2 routing');
  }
  if (segmentId && !manifest.shots.some(shot => shot.segmentId === segmentId)) throw new Error(`capability manifest has no routed shot for ${segmentId}`);
  return { artifact, manifest, sha256: inspected.sha256, segmentIdentityMap };
}
