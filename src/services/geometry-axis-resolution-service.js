import { isDeepStrictEqual } from 'node:util';
import { readJson } from '../storage/json-store.js';
import { verifyLockedArtifact } from './artifact-file-service.js';
import { currentArtifactsOf } from '../domain/current-artifact.js';
import { assertSceneGeometry } from '../domain/realism-authority.js';

const proofs = new WeakMap();
const binding = a => ({ id: a.id, revision: a.revision, sha256: a.sha256, lockedByReviewId: a.lockedByReviewId });

// This resolves an implicit media requirement to reviewed, non-media authority.
// It never supplies a pixel audit, a media input, or an explicit board waiver.
export async function verifyGeometryAxisResolution(root, project, segment) {
  proofs.delete(project);
  const story = project.verifiedStoryPlanPayload;
  const current = currentArtifactsOf(project.artifacts ?? []);
  const storyArtifact = current.find(a => a.id === project.verifiedStoryPlanId && a.type === 'story_plan' && a.status === 'locked');
  const shots = story?.shotPlanning?.mode === 'shotlist'
    ? story.shotPlanning.shots.filter(s => s.segmentId === segment.id) : [];
  if (!storyArtifact || shots.length !== 1 || (project.realismContractsVersion ?? 1) !== 2) return;
  const shot = shots[0], control = story.videoSegments?.find(s => s.segmentId === segment.id)?.executionControlContract;
  if (shot.characterIds?.length !== 2 || shot.directorIntent?.signals?.complexBlocking !== false
    || shot.directorIntent?.signals?.complexPhysicalAction !== false
    || control?.executionUnitStrategy !== 'single_take' || control.plannedShotCount !== 1
    || control.generatedUnitShotCount !== 1 || control.requiresIndependentShotControl !== false
    || shot.assetUse?.role !== 'identity_scene_and_explicit_performance' || shot.assetUse.notAnExactFirstFrame !== true
    || !story.assetPlan?.some(p => p.assetType === 'first_frame_state' && p.decision === 'skipped')
    || story.assetPlan.some(p => p.assetType === 'dialogue_axis_board' && p.decision === 'required')
    || shot.directorIntent.signals.requiredAssetTypes?.includes('dialogue_axis_board')
    || segment.segmentAssetRequirements?.includes('dialogue_axis_board')) return;
  const geometries = current.filter(a => a.type === 'scene_geometry' && a.sceneId === shot.sceneId && a.status === 'locked');
  if (geometries.length !== 1) return;
  const artifact = geometries[0];
  const geometry = assertSceneGeometry(await readJson((await verifyLockedArtifact(root, artifact)).path));
  if (geometry.id !== artifact.id || geometry.projectId !== project.projectId || geometry.sceneId !== shot.sceneId
    || geometry.applicability !== 'required') return;
  const maps = geometry.reverseShotMap.filter(m => m.shotId === shot.shotId);
  if (maps.length !== 1 || maps[0].cameraSide !== shot.shotContract || maps[0].preservedScreenDirection !== shot.blocking) return;
  const storyFile = await verifyLockedArtifact(root, storyArtifact);
  if (project.verifiedStoryPlanPayloadSha256 !== storyArtifact.sha256
    || !isDeepStrictEqual(await readJson(storyFile.path), story)) throw new Error('geometry axis story differs from exact locked source');
  const sources = [];
  for (const source of geometry.sourceBindings) {
    const a = current.find(a => a.id === source.id && a.status === 'locked' && a.revision === source.revision && a.sha256 === source.sha256);
    if (!a) throw new Error(`geometry axis source binding is stale or unlocked: ${source.id}`);
    await verifyLockedArtifact(root, a);
    sources.push(a);
  }
  const environments = sources.filter(a => a.type === 'project_asset'
    && ['scene_multiview', 'scene_multiview_v1', 'scene_overhead'].includes(a.assetType)
    && (a.sceneId === shot.sceneId || (a.sceneId === undefined && segment.sceneId === shot.sceneId
      && segment.projectAssetIds?.includes(a.id))));
  if (!sources.some(a => a.id === storyArtifact.id) || environments.length !== 1) return;
  const selected = new Set(segment.projectAssetIds ?? []);
  // Only explicit same-scene successor lineage may resolve a selected old ID.
  const env = environments[0];
  let ancestor = env;
  const seen = new Set();
  while (!selected.has(ancestor.id) && ancestor.supersedesArtifactId && !seen.has(ancestor.id)) {
    seen.add(ancestor.id);
    ancestor = project.artifacts.find(a => a.id === ancestor.supersedesArtifactId && a.type === 'project_asset'
      && a.sceneId === env.sceneId && a.assetType === env.assetType);
    if (!ancestor) return;
  }
  if (!selected.has(ancestor.id)) return;
  const evidence = { version: 1, kind: 'non_media_geometry_axis_resolution_v1', segmentId: segment.id,
    shotId: shot.shotId, resolvesImplicitRequirement: 'dialogue_axis_board',
    geometry: binding(artifact), story: binding(storyArtifact), environment: binding(env),
    responsibility: 'speaker and listener screen positions, mutual eyelines, and screen-direction axis only',
    pixelReviewClaim: false, shotGeometry: structuredClone(maps[0]) };
  proofs.set(project, { artifacts: structuredClone(project.artifacts), story: structuredClone(story),
    storyId: project.verifiedStoryPlanId, storySha256: project.verifiedStoryPlanPayloadSha256,
    segment: structuredClone(segment), evidence });
}

export function verifiedGeometryAxisResolution(project, segment) {
  const proof = proofs.get(project);
  if (!proof || !isDeepStrictEqual(project.artifacts, proof.artifacts)
    || project.verifiedStoryPlanId !== proof.storyId || project.verifiedStoryPlanPayloadSha256 !== proof.storySha256
    || !isDeepStrictEqual(project.verifiedStoryPlanPayload, proof.story)
    || !isDeepStrictEqual(segment, proof.segment)) return null;
  return structuredClone(proof.evidence);
}

export function assertGeometryAxisContractBinding(resolution, authorityArtifacts) {
  if (!resolution) return;
  const a = authorityArtifacts.find(a => a.type === 'scene_geometry' && a.id === resolution.geometry?.id);
  if (resolution.kind !== 'non_media_geometry_axis_resolution_v1' || resolution.pixelReviewClaim !== false
    || !a || a.status !== 'locked' || !isDeepStrictEqual(binding(a), resolution.geometry)) {
    throw new Error('non-media axis resolution requires its exact locked geometry in the segment contract');
  }
}
