import { join } from 'node:path';
import { readJson } from '../storage/json-store.js';
import { verifyLockedArtifact } from './artifact-file-service.js';
import { canonicalAssetType } from './asset-service.js';

export const POV_WARDROBE_RESPONSIBILITY = 'POV edge clothing only: approved garment color, material, sleeve and hem; never a visible face, head or full body';
export const POV_WARDROBE_EXCLUSIONS = ['identity', 'face', 'head', 'hair', 'body proportions', 'full body', 'scene', 'background', 'camera', 'pose', 'story action', 'reference-board layout'];

export async function appendPovWardrobeBindings(root, project, manifest, bindings = []) {
  if (!Array.isArray(bindings)) throw new Error('supplemental bindings must be an array');
  if (!bindings.length) return manifest;
  const story = project.artifacts.filter(a => a.type === 'story_plan' && a.status === 'locked' && !a.invalidatedByScopeRevisionId).sort((a,b) => b.revision-a.revision)[0];
  if (!story) throw new Error('POV wardrobe binding requires a locked Story Plan');
  await verifyLockedArtifact(root, story);
  const shots = (await readJson(join(root, story.path))).shotPlanning?.shots?.filter(s => s.segmentId === manifest.segmentId) ?? [];
  if (shots.length !== 1 || !/主观|\bPOV\b|point.of.view/i.test(shots[0].shotContract ?? '')) throw new Error('wardrobe-only supplement requires exactly one locked POV shot');
  const visible = shots[0].visibleCharacterIds ?? shots[0].characterIds ?? [];
  const items = [...manifest.items];
  for (const b of bindings) {
    if (b?.role !== 'pov_wardrobe_only' || typeof b.characterId !== 'string' || visible.includes(b.characterId)) throw new Error('POV supplement must identify an off-camera wardrobe-only role');
    if (items.some(i => i.id === b.artifactId || i.characterId === b.characterId)) throw new Error('duplicate supplemental asset or character');
    const a = project.artifacts.find(a => a.id === b.artifactId && a.type === 'project_asset' && a.status === 'locked' && !a.invalidatedByScopeRevisionId);
    if (!a || a.characterId !== b.characterId || canonicalAssetType(a.assetType) !== 'character_identity_single_view' || a.candidateOnly || project.artifacts.some(x => x.status === 'locked' && !x.invalidatedByScopeRevisionId && x.supersedesArtifactId === a.id)) throw new Error('POV supplement requires the current canonical single-view character asset');
    await verifyLockedArtifact(root, a);
    items.push({ id:a.id, type:'character_identity_single_view', scope:'project', status:'locked', revision:a.revision, path:a.path, sha256:a.sha256, lockedByReviewId:a.lockedByReviewId, characterId:a.characterId, visualAuditId:a.visualAuditId, visualContractVersion:a.visualContractVersion ?? 1, supplementalRole:b.role, responsibility:POV_WARDROBE_RESPONSIBILITY, mustNotControl:[...POV_WARDROBE_EXCLUSIONS] });
  }
  return { ...manifest, items, supplementalMediaBindings: structuredClone(bindings) };
}
