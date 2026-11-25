import { readFile } from 'node:fs/promises';
import { currentArtifactsOf } from '../domain/current-artifact.js';
import { assertPostproductionTextDescriptor, verifyPostproductionSvg } from '../domain/postproduction-text-layer.js';
import { verifyArtifactFile, verifyLockedArtifact } from './artifact-file-service.js';
import { readJson } from '../storage/json-store.js';

export async function verifyPostproductionTextLayer(root, state, asset) {
  const p = assertPostproductionTextDescriptor(asset);
  const story = currentArtifactsOf(state.artifacts ?? []).find(a => a.type === 'story_plan' && a.id === p.storyPlanId
    && a.sha256 === p.storyPlanSha256 && a.status === 'locked' && !a.invalidatedByScopeRevisionId);
  if (!story) throw new Error('postproduction text requires current locked story SHA');
  const storyFile = await verifyLockedArtifact(root, story), assetFile = await verifyArtifactFile(root, asset);
  const plan = await readJson(storyFile.path);
  const scenes = new Set((plan.shotPlanning?.shots ?? []).filter(s => s.segmentId === p.segmentId).map(s => s.sceneId));
  if (!(plan.script?.scenes ?? []).some(s => scenes.has(s.sceneId) && (s.dialogue ?? []).some(line => line.text === p.exactCopy))) {
    throw new Error('postproduction exact copy is not the locked scene dialogue');
  }
  const proof = verifyPostproductionSvg(await readFile(assetFile.path, 'utf8'), p);
  return { ...proof, assetSha256: assetFile.sha256, postproductionText: structuredClone(p) };
}
