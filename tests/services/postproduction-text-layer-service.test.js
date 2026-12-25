import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { verifyPostproductionTextLayer } from '../../src/services/postproduction-text-layer-service.js';
import { registerArtifact } from '../../src/services/intake-service.js';
import { runAssetVisualAudit } from '../../src/commands/asset-visual-audit.js';
import { REQUIRED_VISUAL_CHECKS } from '../../src/domain/asset-visual-audit.js';

const sha = b => createHash('sha256').update(b).digest('hex');
test('registered native SVG defaults to excluded media and verifies real nodes against locked scene copy', async t => {
  const root = await mkdtemp(join(tmpdir(), 'post-text-')); t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, 'reviews'));
  const copy = '不要再穿内裤了，太落后了';
  const story = { script: { scenes: [{ sceneId: 'scene-1', dialogue: [{ text: copy }] }] },
    shotPlanning: { shots: [{ sceneId: 'scene-1', segmentId: 'segment-001' }] } };
  await writeFile(join(root, 'story.json'), JSON.stringify(story));
  const storySha = sha(await readFile(join(root, 'story.json')));
  const bound = { id: 'story', type: 'story_plan', revision: 1, path: 'story.json', sha256: storySha, status: 'locked', lockedByReviewId: 'story-review' };
  await writeFile(join(root, 'reviews/story-review.json'), JSON.stringify({ actor: 'human', decision: 'approved', artifactId: 'story', artifactSha256: storySha }));
  const state = { projectId: 'post-text-test', phase: 'assets', activeSegmentId: null, blockedReason: null, artifacts: [bound], updatedAt: new Date().toISOString() };
  await writeFile(join(root, 'project-state.json'), JSON.stringify(state));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 300"><rect width="900" height="300" fill="#af2227"/><g fill="white" font-size="72"><text x="450" y="150">${copy}</text></g></svg>`;
  await writeFile(join(root, 'layer.svg'), svg);
  const descriptor = { id: 'layer', type: 'project_asset', status: 'draft', revision: 1, path: 'layer.svg', sha256: sha(Buffer.from(svg)),
    assetType: 'postproduction_text_layer_v1', mediaKind: 'svg',
    postproductionText: { kind: 'editable_static_svg_text_v1', exactCopy: copy, readingOrder: [0], storyPlanId: 'story', storyPlanSha256: storySha,
      segmentId: 'segment-001', geometry: { viewBox: [0, 0, 900, 300], textNodes: [{ x: 450, y: 150, fontSize: 72 }] } } };
  assert.equal((await verifyPostproductionTextLayer(root, state, descriptor)).dynamicCompositingApproved, false);
  const mismatched = structuredClone(descriptor); mismatched.postproductionText.exactCopy = '不要再买染发剂了，太落后了';
  await assert.rejects(registerArtifact(root, mismatched), /locked scene dialogue/);
  const registered = await registerArtifact(root, descriptor);
  assert.equal(registered.generationInputAllowed, false);
  const audit = { id: 'layer-audit', kind: 'asset_visual_audit', assetId: registered.id, assetType: descriptor.assetType,
    assetRevision: 1, assetSha256: registered.sha256, mediaKind: 'svg', postproductionText: descriptor.postproductionText,
    decision: 'PASS', inspectionMode: 'multimodal_pixels', inspectorContextMode: 'clean_zero_context', inspectorTaskId: 'independent-static-qa',
    observedIdentityCount: 0, blockerCount: 0, reviewedAt: new Date().toISOString(),
    checks: REQUIRED_VISUAL_CHECKS.postproduction_text_layer_v1.map(id => ({ id, result: 'PASS', evidence: 'static-only fixture' })) };
  await writeFile(join(root, 'audit.json'), JSON.stringify(audit));
  const result = await runAssetVisualAudit(['--project', root, '--input', join(root, 'audit.json')]);
  assert.equal(result.artifact.postproductionTextVerified, true);
  assert.equal(result.artifact.generationInputAllowed, false);
  await writeFile(join(root, 'layer.svg'), svg.replace('内裤', '染发剂'));
  await assert.rejects(verifyPostproductionTextLayer(root, state, descriptor), /checksum changed/);
});
