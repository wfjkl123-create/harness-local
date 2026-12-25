import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createHash } from 'node:crypto';
import { verifySourceFaceCrop } from '../../src/services/source-face-crop-service.js';
import { SOURCE_FACE_CROP_PROFILE } from '../../src/domain/source-face-crop.js';
import { assertAssetVisualAudit, REQUIRED_VISUAL_CHECKS } from '../../src/domain/asset-visual-audit.js';
import { canonicalAssetType } from '../../src/services/asset-service.js';
import { registerArtifact } from '../../src/services/intake-service.js';
import { requireMatchingAssetVisualAudit } from '../../src/domain/asset-visual-audit.js';
import { runAssetVisualAudit } from '../../src/commands/asset-visual-audit.js';

const exec = promisify(execFile);
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'source-face-test-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, 'reviews'));
  await exec('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=80x80:rate=5:duration=0.6', '-c:v', 'ffv1', join(root, 'source.mkv')]);
  await writeFile(join(root, 'story.json'), JSON.stringify({
    sourceFactContract: { sourceVideoIds: ['source'] },
    shotPlanning: { mode: 'shotlist', shots: [{ segmentId: 'segment-001', startSec: 0, endSec: 0.6, visibleCharacterIds: ['person-a'] }] }
  }));
  const artifacts = [];
  for (const [id, type, path] of [['source', 'reference_video', 'source.mkv'], ['story', 'story_plan', 'story.json']]) {
    const hash = sha(await readFile(join(root, path)));
    artifacts.push({ id, type, revision: 1, path, sha256: hash, status: 'locked', lockedByReviewId: `review-${id}` });
    await writeFile(join(root, 'reviews', `review-${id}.json`), JSON.stringify({ actor: 'human', decision: 'approved', artifactId: id, artifactSha256: hash }));
  }
  const cropFilter = 'select=eq(n\\,1),format=rgb24,crop=30:32:8:10';
  await exec('ffmpeg', ['-v', 'error', '-i', join(root, 'source.mkv'), '-vf', cropFilter, '-frames:v', '1', join(root, 'crop.png')]);
  const { stdout: decoded } = await exec('ffmpeg', ['-v', 'error', '-i', join(root, 'crop.png'), '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1'], { encoding: 'buffer' });
  const asset = { id: 'face-a', type: 'project_asset', revision: 1, status: 'draft', mediaKind: 'image',
    assetType: SOURCE_FACE_CROP_PROFILE, characterId: 'person-a', visualContractVersion: 1, path: 'crop.png', sha256: sha(await readFile(join(root, 'crop.png'))),
    sourceFaceCrop: { kind: 'exact_source_face_crop_v1', referenceVideoId: 'source', referenceVideoSha256: artifacts[0].sha256,
      storyPlanId: 'story', storyPlanSha256: artifacts[1].sha256, segmentId: 'segment-001', characterId: 'person-a',
      sourceFrameIndex: 1, cropBounds: { x: 8, y: 10, width: 30, height: 32 }, decodedRgbSha256: sha(decoded) } };
  return { root, state: { artifacts }, asset };
}

test('recomputes native pixels from locked source and bounds, not a claimed receipt', async t => {
  const f = await fixture(t);
  const proof = await verifySourceFaceCrop(f.root, f.state, f.asset);
  assert.equal(proof.candidateSha256, f.asset.sha256);
  assert.equal(proof.decodedRgbSha256, f.asset.sourceFaceCrop.decodedRgbSha256);
  assert.equal(canonicalAssetType(SOURCE_FACE_CROP_PROFILE), 'character_identity_single_view');
  for (const change of [p => { p.referenceVideoSha256 = 'f'.repeat(64); }, p => { p.cropBounds.x = 12; }, p => { p.sourceFrameIndex = 3; }]) {
    const asset = structuredClone(f.asset); change(asset.sourceFaceCrop);
    await assert.rejects(verifySourceFaceCrop(f.root, f.state, asset));
  }
});

test('rejects resized or replaced crop even when candidate SHA is honestly updated', async t => {
  const f = await fixture(t);
  await exec('ffmpeg', ['-v', 'error', '-i', join(f.root, 'crop.png'), '-vf', 'scale=60:64', join(f.root, 'resized.png')]);
  const resized = { ...f.asset, path: 'resized.png', sha256: sha(await readFile(join(f.root, 'resized.png'))) };
  await assert.rejects(verifySourceFaceCrop(f.root, f.state, resized), /resized/);
  const shifted = structuredClone(f.asset); shifted.sourceFaceCrop.cropBounds.y += 2;
  await assert.rejects(verifySourceFaceCrop(f.root, f.state, shifted), /pixels do not exactly match/);
  const unapproved = structuredClone(f.state); unapproved.artifacts[0].status = 'draft';
  await assert.rejects(verifySourceFaceCrop(f.root, unapproved, f.asset), /locked source/);
  const wrongRole = structuredClone(f.asset); wrongRole.characterId = 'person-b'; wrongRole.sourceFaceCrop.characterId = 'person-b';
  await assert.rejects(verifySourceFaceCrop(f.root, f.state, wrongRole), /Shotlist role/);
});

test('source-specific audit still vetoes watermarks, clipped hair and multiple identities; generic audit stays strict', async t => {
  const f = await fixture(t);
  const proof = await verifySourceFaceCrop(f.root, f.state, f.asset);
  const audit = { id: 'audit-face-a', kind: 'asset_visual_audit', assetId: f.asset.id, assetType: SOURCE_FACE_CROP_PROFILE,
    assetRevision: 1, assetSha256: f.asset.sha256, mediaKind: 'image', characterId: 'person-a', sourceFaceCrop: f.asset.sourceFaceCrop,
    decision: 'PASS', inspectionMode: 'multimodal_pixels', inspectorContextMode: 'clean_zero_context', inspectorTaskId: 'independent-pixel-review',
    observedIdentityCount: 1, blockerCount: 0, reviewedAt: new Date().toISOString(),
    checks: REQUIRED_VISUAL_CHECKS[SOURCE_FACE_CROP_PROFILE].map(id => ({ id, result: 'PASS', evidence: 'test fixture check; not a real human identity acceptance' })) };
  const context = { state: f.state, sourceFaceCropProof: proof };
  assert.equal(assertAssetVisualAudit(audit, context).decision, 'PASS');
  assert.throws(() => assertAssetVisualAudit(audit), /recomputed native pixel provenance/);
  for (const id of ['no_extra_subject_text_watermark', 'complete_source_face_and_hair_outline']) {
    const failed = structuredClone(audit); failed.checks.find(c => c.id === id).result = 'FAIL';
    assert.throws(() => assertAssetVisualAudit(failed, context), /PASS audit requires/);
  }
  assert.throws(() => assertAssetVisualAudit({ ...audit, observedIdentityCount: 2 }, context), /exactly one/);
  const generic = { ...audit, assetType: 'character_front_face_closeup_v1', checks: audit.checks };
  assert.throws(() => assertAssetVisualAudit(generic), /required visual check is missing/);
});

test('direct artifact registration also verifies actual crop provenance; matching audit cannot survive changed bounds', async t => {
  const f = await fixture(t);
  const state = { projectId: 'source-crop-test', phase: 'assets', activeSegmentId: null, blockedReason: null,
    artifacts: f.state.artifacts, updatedAt: new Date().toISOString() };
  await writeFile(join(f.root, 'project-state.json'), JSON.stringify(state));
  const wrong = structuredClone(f.asset); wrong.sourceFaceCrop.cropBounds.x += 2;
  await assert.rejects(registerArtifact(f.root, wrong), /pixels do not exactly match/);
  const registered = await registerArtifact(f.root, f.asset);
  assert.equal(registered.sha256, f.asset.sha256);
  const inputAudit = { id: 'registered-source-audit', kind: 'asset_visual_audit', assetId: registered.id,
    assetType: SOURCE_FACE_CROP_PROFILE, assetRevision: 1, assetSha256: registered.sha256, mediaKind: 'image',
    characterId: registered.characterId, sourceFaceCrop: registered.sourceFaceCrop, decision: 'PASS',
    inspectionMode: 'multimodal_pixels', inspectorContextMode: 'clean_zero_context', inspectorTaskId: 'test-independent-pixel-review',
    observedIdentityCount: 1, blockerCount: 0, reviewedAt: new Date().toISOString(),
    checks: REQUIRED_VISUAL_CHECKS[SOURCE_FACE_CROP_PROFILE].map(id => ({ id, result: 'PASS', evidence: 'synthetic pipeline fixture only' })) };
  await writeFile(join(f.root, 'audit.json'), JSON.stringify(inputAudit));
  const registeredAudit = await runAssetVisualAudit(['--project', f.root, '--input', join(f.root, 'audit.json')]);
  assert.equal(registeredAudit.artifact.sourceFaceCropVerified, true);
  assert.deepEqual(registeredAudit.artifact.sourceFaceCrop, registered.sourceFaceCrop);
  const wrongAudit = structuredClone(inputAudit); wrongAudit.id = 'wrong-source-audit'; wrongAudit.sourceFaceCrop.cropBounds.x += 2;
  await writeFile(join(f.root, 'audit-wrong.json'), JSON.stringify(wrongAudit));
  await assert.rejects(runAssetVisualAudit(['--project', f.root, '--input', join(f.root, 'audit-wrong.json')]), /match registered asset provenance/);
  const lockedAsset = { ...registered, status: 'locked', visualAuditId: 'audit-source-crop' };
  const audit = { id: 'audit-source-crop', type: 'asset_visual_audit', status: 'locked', assetId: lockedAsset.id,
    assetType: lockedAsset.assetType, assetRevision: 1, assetSha256: lockedAsset.sha256, decision: 'PASS',
    inspectionMode: 'multimodal_pixels', inspectorContextMode: 'clean_zero_context', inspectorTaskId: 'test-independent',
    observedIdentityCount: 1, blockerCount: 0, sourceFaceCropVerified: true, sourceFaceCrop: structuredClone(lockedAsset.sourceFaceCrop) };
  const matchingState = { ...state, artifacts: [...state.artifacts, lockedAsset, audit] };
  assert.equal(requireMatchingAssetVisualAudit(matchingState, lockedAsset).id, audit.id);
  const changed = structuredClone(lockedAsset); changed.sourceFaceCrop.cropBounds.x += 1;
  assert.throws(() => requireMatchingAssetVisualAudit(matchingState, changed), /provenance binding is stale/);
  const forged = structuredClone(audit); forged.sourceFaceCropVerified = false;
  assert.throws(() => requireMatchingAssetVisualAudit({ ...matchingState, artifacts: [...state.artifacts, lockedAsset, forged] }, lockedAsset), /provenance binding is stale/);
});
