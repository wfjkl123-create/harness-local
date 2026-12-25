import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { verifyAssetManifestEvidence } from '../../src/services/asset-manifest-evidence-service.js';
import { sha256File } from '../../src/storage/checksum.js';
import { writeJsonAtomic } from '../../src/storage/json-store.js';

test('a paired manifest marker cannot bypass strong contract verification with a valid human manifest receipt', async () => {
  const root = await mkdtemp(join(tmpdir(), 'paired-manifest-forged-contract-'));
  await mkdir(join(root, 'assets'), { recursive: true });
  await mkdir(join(root, 'reviews'), { recursive: true });
  const path = 'assets/segment-001-asset-manifest.json';
  const manifest = {
    id: 'segment-001-asset-manifest', segmentId: 'segment-001', status: 'locked',
    lockedByReviewId: 'review-manifest', inputMode: 'singleImage2video', items: [],
    pairedFirstFrameInputContract: { document: { kind: 'paired_first_frame_input_contract' } }
  };
  await writeJsonAtomic(join(root, path), manifest);
  await writeJsonAtomic(join(root, 'reviews/review-manifest.json'), {
    id: 'review-manifest', artifactKind: 'asset_manifest', artifactId: manifest.id,
    segmentId: manifest.segmentId, actor: 'human', decision: 'approved',
    manifestSha256: await sha256File(join(root, path))
  });
  await assert.rejects(verifyAssetManifestEvidence(root, { reviewPolicyVersion: 3, artifacts: [] }, manifest, path),
    /paired first-frame manifest/);
});

test('manifest evidence accepts a source-visible character artifact for the canonical single-view item', async () => {
  const root = await mkdtemp(join(tmpdir(), 'asset-manifest-source-visible-'));
  await mkdir(join(root, 'assets/project'), { recursive: true });
  await mkdir(join(root, 'reviews'), { recursive: true });
  const assetPath = 'assets/project/character-lead-source-visible-v1.png';
  await writeFile(join(root, assetPath), 'source-visible-character-pixels');
  const assetSha256 = await sha256File(join(root, assetPath));
  const asset = {
    id: 'character-lead-source-visible-v1', type: 'project_asset',
    assetType: 'character_identity_source_visible_v1', revision: 1, status: 'locked',
    path: assetPath, sha256: assetSha256, lockedByReviewId: 'review-source-visible'
  };
  await writeJsonAtomic(join(root, 'reviews/review-source-visible.json'), {
    id: 'review-source-visible', artifactId: asset.id, actor: 'human', decision: 'approved',
    artifactSha256: assetSha256
  });
  const manifestPath = 'assets/segment-001-asset-manifest.json';
  const manifest = {
    id: 'segment-001-asset-manifest', segmentId: 'segment-001', status: 'locked',
    lockedByReviewId: 'review-manifest-source-visible',
    items: [{
      id: asset.id, type: 'character_identity_single_view', scope: 'project', status: 'locked',
      revision: 1, path: asset.path, sha256: asset.sha256, lockedByReviewId: asset.lockedByReviewId
    }]
  };
  await writeJsonAtomic(join(root, manifestPath), manifest);
  const manifestSha256 = await sha256File(join(root, manifestPath));
  await writeJsonAtomic(join(root, 'reviews/review-manifest-source-visible.json'), {
    id: 'review-manifest-source-visible', artifactKind: 'asset_manifest', artifactId: manifest.id,
    segmentId: manifest.segmentId, actor: 'human', decision: 'approved', manifestSha256
  });

  const evidence = await verifyAssetManifestEvidence(root, { artifacts: [asset] }, manifest, manifestPath);
  assert.equal(evidence.manifestSha256, manifestSha256);
  assert.equal(evidence.reviewId, 'review-manifest-source-visible');
});

test('manifest evidence accepts only an exact checkpoint_assets bridge to pre-approved inputs', async () => {
  const root = await mkdtemp(join(tmpdir(), 'asset-manifest-checkpoint-assets-'));
  await mkdir(join(root, 'assets/project'), { recursive: true });
  await mkdir(join(root, 'reviews'), { recursive: true });
  const assetPath = 'assets/project/face.png';
  await writeFile(join(root, assetPath), 'face-card-pixels');
  const assetSha256 = await sha256File(join(root, assetPath));
  const asset = {
    id: 'face-v1', type: 'project_asset', assetType: 'character_identity_single_view', revision: 1,
    status: 'locked', path: assetPath, sha256: assetSha256, lockedByReviewId: 'review-face'
  };
  await writeJsonAtomic(join(root, 'reviews/review-face.json'), {
    id: 'review-face', artifactId: asset.id, actor: 'human', decision: 'approved', artifactSha256: assetSha256
  });
  const manifestPath = 'assets/segment-003-asset-manifest.json';
  const manifest = {
    id: 'segment-003-asset-manifest', segmentId: 'segment-003', status: 'locked', lockedByReviewId: 'review-manifest-bridge',
    items: [{
      id: asset.id, type: 'character_identity_single_view', scope: 'project', status: 'locked', revision: 1,
      path: asset.path, sha256: asset.sha256, lockedByReviewId: asset.lockedByReviewId
    }]
  };
  await writeJsonAtomic(join(root, manifestPath), manifest);
  const manifestSha256 = await sha256File(join(root, manifestPath));
  await writeJsonAtomic(join(root, 'reviews/review-manifest-bridge.json'), {
    id: 'review-manifest-bridge', artifactKind: 'asset_manifest', artifactId: manifest.id, segmentId: manifest.segmentId,
    actor: 'system', machineReviewed: true, delegatedByCheckpoint: 'checkpoint_assets', sourceAssetReviewIds: ['review-face'],
    decision: 'approved', manifestSha256
  });

  const evidence = await verifyAssetManifestEvidence(root, { artifacts: [asset] }, manifest, manifestPath);
  assert.equal(evidence.reviewId, 'review-manifest-bridge');

  await writeJsonAtomic(join(root, 'reviews/review-manifest-bridge.json'), {
    id: 'review-manifest-bridge', artifactKind: 'asset_manifest', artifactId: manifest.id, segmentId: manifest.segmentId,
    actor: 'system', machineReviewed: true, delegatedByCheckpoint: 'checkpoint_assets', sourceAssetReviewIds: ['wrong-review'],
    decision: 'approved', manifestSha256
  });
  await assert.rejects(
    verifyAssetManifestEvidence(root, { artifacts: [asset] }, manifest, manifestPath),
    /asset manifest human review checksum binding does not match/
  );
});

test('identity story-state evidence requires actual image bytes and exact human checksum approval', async () => {
  const root = await mkdtemp(join(tmpdir(), 'asset-manifest-story-image-'));
  await mkdir(join(root, 'assets'), { recursive: true });
  await mkdir(join(root, 'reviews'), { recursive: true });
  const path = 'assets/identity.png';
  await writeFile(join(root, path), Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64'));
  const sha256 = await sha256File(join(root, path));
  const asset = {
    id: 'selected-state', type: 'character_story_state', status: 'locked', revision: 1,
    mediaKind: 'image', characterId: 'lead', purpose: 'identity whiteT stripedbag photographicstyle only',
    path, sha256, lockedByReviewId: 'review-state'
  };
  const sourceReview = { id: 'review-state', artifactId: asset.id, actor: 'human', decision: 'approved', artifactSha256: sha256 };
  await writeJsonAtomic(join(root, 'reviews/review-state.json'), sourceReview);
  const manifest = {
    id: 'manifest', segmentId: 'segment-001', lockedByReviewId: 'review-manifest', items: [{
      ...asset, scope: 'project', type: 'character_identity_single_view', sourceArtifactType: asset.type
    }]
  };
  const manifestPath = 'assets/manifest.json';
  await writeJsonAtomic(join(root, manifestPath), manifest);
  await writeJsonAtomic(join(root, 'reviews/review-manifest.json'), {
    id: 'review-manifest', artifactKind: 'asset_manifest', artifactId: manifest.id,
    segmentId: manifest.segmentId, actor: 'human', decision: 'approved',
    manifestSha256: await sha256File(join(root, manifestPath))
  });
  const state = { artifacts: [asset] };
  await verifyAssetManifestEvidence(root, state, manifest, manifestPath);
  for (const patch of [{ actor: 'system', autoLocked: true }, { artifactSha256: 'b'.repeat(64) }, { artifactId: 'another' }]) {
    await writeJsonAtomic(join(root, 'reviews/review-state.json'), { ...sourceReview, ...patch });
    await assert.rejects(verifyAssetManifestEvidence(root, state, manifest, manifestPath), /review checksum binding/);
  }
  await writeJsonAtomic(join(root, 'reviews/review-state.json'), sourceReview);
  await assert.rejects(verifyAssetManifestEvidence(root, { artifacts: [{ ...asset, type: 'project_asset', assetType: 'character_identity_single_view' }] }, manifest, manifestPath), /exactly one project-state artifact/);
  await assert.rejects(verifyAssetManifestEvidence(root, { artifacts: [{ ...asset, path: 'assets/state.json' }] }, manifest, manifestPath), /exactly one project-state artifact/);
  await writeFile(join(root, path), '{"identity":"JSON authority is not pixels"}');
  await assert.rejects(verifyAssetManifestEvidence(root, state, manifest, manifestPath), /review checksum binding/);
  const jsonSha = await sha256File(join(root, path));
  const jsonAsset = { ...asset, sha256: jsonSha };
  const jsonManifest = { ...manifest, items: [{ ...manifest.items[0], sha256: jsonSha }] };
  await writeJsonAtomic(join(root, 'reviews/review-state.json'), { ...sourceReview, artifactSha256: jsonSha });
  await assert.rejects(verifyAssetManifestEvidence(root, { artifacts: [jsonAsset] }, jsonManifest, manifestPath), /review checksum binding/);
});

async function wardrobeExceptionFixture() {
  const root = await mkdtemp(join(tmpdir(), 'wardrobe-exception-evidence-'));
  const state = { projectId: 'wardrobe-exception-test', workflowVersion: 2, phase: 'assets', activeSegmentId: null, blockedReason: null, artifacts: [], updatedAt: new Date().toISOString() };
  const add = async (id, type, path, payload, fields = {}, actor = 'human') => {
    await writeJsonAtomic(join(root, path), payload);
    const a = { id, type, revision: 1, status: 'locked', path, sha256: await sha256File(join(root, path)), lockedByReviewId: `review-${id}`, ...fields };
    state.artifacts.push(a);
    await writeJsonAtomic(join(root, `reviews/review-${id}.json`), { actor, decision: 'approved', machineReviewed: actor === 'system', artifactId: id, artifactSha256: a.sha256 });
    return a;
  };
  const story = await add('wardrobe-story', 'story_plan', 'planning/story.json', { id: 'wardrobe-story' });
  await add('segmentation', 'segmentation', 'planning/segments.json', { segments: [{ id: 'segment-001', duration: 12, status: 'locked', lockedByReviewId: 'review-segmentation', previousSegmentId: null, nextSegmentId: null, projectAssetIds: ['side'], segmentAssetRequirements: [], continuityStrategy: 'canonical_open' }] });
  const side = await add('side', 'project_asset', 'assets/side.json', { testPixelFixture: true }, { assetType: 'character_identity_single_view', characterId: 'woman', visualContractVersion: 1, mediaKind: 'image', visualAuditId: 'audit-side', humanVisualExceptionId: 'exception-side' });
  const auditBody = { assetId: side.id, assetRevision: 1, assetSha256: side.sha256, decision: 'FAIL', blockerCount: 1, checks: [{ id: 'front_full_body', result: 'FAIL' }] };
  const audit = await add('audit-side', 'asset_visual_audit', 'audits/side.json', auditBody, { ...auditBody, assetType: side.assetType, inspectionMode: 'multimodal_pixels', inspectorContextMode: 'clean_zero_context', inspectorTaskId: 'fixture-fresh-auditor', observedIdentityCount: 1, failedCheckIds: ['front_full_body'] }, 'system');
  const exceptionBody = { assetId: side.id, assetRevision: 1, assetSha256: side.sha256, visualAuditId: audit.id, acceptedFailedCheckIds: ['front_full_body'], authorityScope: 'wardrobe_hair_only' };
  const exception = await add('exception-side', 'human_visual_exception', 'exceptions/side.json', exceptionBody, exceptionBody);
  await writeJsonAtomic(join(root, 'project-state.json'), state);
  return { root, state, side, audit, exception, story };
}

test('actual compile/materialize/evidence accepts only the exact human-approved wardrobe/hair runtime authority', async () => {
  const { compileProjectAssetManifest } = await import('../../src/commands/assets.js');
  const { materializeApprovedAssetManifest } = await import('../../src/services/asset-manifest-materialization-service.js');
  const { root, state, side, audit, exception } = await wardrobeExceptionFixture();
  const compiled = await compileProjectAssetManifest(root, 'segment-001');
  assert.equal(compiled.items[0].type, 'wardrobe_board');
  const { manifest } = await materializeApprovedAssetManifest(root, 'segment-001');
  const path = 'assets/segment-001-asset-manifest.json';
  await verifyAssetManifestEvidence(root, state, manifest, path);
  assert.equal(side.assetType, 'character_identity_single_view');
  const manifestReviewPath = join(root, `reviews/${manifest.lockedByReviewId}.json`);
  const baseReview = JSON.parse(await (await import('node:fs/promises')).readFile(manifestReviewPath, 'utf8'));
  for (const label of ['missing exception', 'stale exception SHA', 'scope removed', 'source type', 'binding ID', 'binding SHA', 'binding review', 'face authority', 'body authority', 'extra failed audit', 'exception payload scope', 'nonhuman exception']) {
    const project = structuredClone(state), candidate = structuredClone(manifest);
    const item = candidate.items[0], ex = project.artifacts.find(a => a.id === exception.id), au = project.artifacts.find(a => a.id === audit.id);
    if (label === 'missing exception') project.artifacts = project.artifacts.filter(a => a.id !== exception.id);
    if (label === 'stale exception SHA') ex.assetSha256 = 'c'.repeat(64);
    if (label === 'scope removed') delete item.authorityScope;
    if (label === 'source type') item.sourceAssetType = 'character_board';
    if (label === 'binding ID') item.humanVisualExceptionBinding.id = 'other';
    if (label === 'binding SHA') item.humanVisualExceptionBinding.sha256 = 'c'.repeat(64);
    if (label === 'binding review') item.humanVisualExceptionBinding.lockedByReviewId = 'other-review';
    if (label === 'face authority') item.mustNotControl = item.mustNotControl.filter(x => x !== 'face');
    if (label === 'body authority') item.mustNotControl = item.mustNotControl.filter(x => x !== 'body proportions');
    if (label === 'extra failed audit') { au.failedCheckIds.push('single_identity'); au.blockerCount = 2; }
    if (label === 'exception payload scope') { ex.authorityScope = 'identity'; }
    if (label === 'nonhuman exception') await writeJsonAtomic(join(root, `reviews/${exception.lockedByReviewId}.json`), { actor: 'system', machineReviewed: true, decision: 'approved', artifactId: exception.id, artifactSha256: exception.sha256 });
    await writeJsonAtomic(join(root, path), candidate);
    await writeJsonAtomic(manifestReviewPath, { ...baseReview, manifestSha256: await sha256File(join(root, path)) });
    await assert.rejects(() => verifyAssetManifestEvidence(root, project, candidate, path), /wardrobe|stale or does not match|exact front_full_body/, label);
    if (label === 'nonhuman exception') await writeJsonAtomic(join(root, `reviews/${exception.lockedByReviewId}.json`), { actor: 'human', decision: 'approved', artifactId: exception.id, artifactSha256: exception.sha256 });
  }
});

test('body-state persisted evidence requires exact PASS audit, unchanged character and local-only role', async () => {
  const { compileAssetManifest } = await import('../../src/services/asset-service.js');
  const root = await mkdtemp(join(tmpdir(), 'asset-body-state-'));
  await mkdir(join(root, 'assets'), { recursive: true }); await mkdir(join(root, 'reviews'), { recursive: true });
  async function media(id, type, extra = {}) {
    const path = `assets/${id}.png`; await writeFile(join(root, path), id);
    const a = { id, type: 'project_asset', assetType: type, revision: 1, status: 'locked', path, sha256: await sha256File(join(root, path)), lockedByReviewId: `review-${id}`, ...extra };
    await writeJsonAtomic(join(root, `reviews/${a.lockedByReviewId}.json`), { id: a.lockedByReviewId, artifactId: id, actor: 'human', decision: 'approved', artifactSha256: a.sha256 });
    return a;
  }
  const identity = await media('canonical', 'character_identity_single_view', { characterId: 'woman', visualContractVersion: 1, visualAuditId: 'identity-audit' });
  const body = await media('body', 'character_body_state_single_view', { characterId: 'woman', mediaKind: 'image', visualContractVersion: 1, visualAuditId: 'body-audit' });
  const artifacts = [identity, body, { id: 'script', type: 'script', path: 'script.json', revision: 1, status: 'locked', lockedByReviewId: 'script-review' }, { id: 'shots', type: 'shotlist', path: 'shots.json', revision: 1, status: 'locked', lockedByReviewId: 'shots-review' }];
  for (const a of [identity, body]) {
    const p = { id: a.visualAuditId, assetId: a.id, assetType: a.assetType, assetRevision: 1, assetSha256: a.sha256, decision: 'PASS', inspectionMode: 'multimodal_pixels', inspectorContextMode: 'clean_zero_context', inspectorTaskId: `fresh-${a.id}`, observedIdentityCount: 1, blockerCount: 0 };
    const path = `reviews/${p.id}.json`; await writeJsonAtomic(join(root, path), p);
    const audit = { ...p, type: 'asset_visual_audit', revision: 1, status: 'locked', path, sha256: await sha256File(join(root, path)), lockedByReviewId: `review-${p.id}` };
    await writeJsonAtomic(join(root, `reviews/${audit.lockedByReviewId}.json`), { id: audit.lockedByReviewId, artifactId: audit.id, actor: 'system', autoLocked: true, decision: 'approved', artifactSha256: audit.sha256 });
    artifacts.push(audit);
  }
  const segment = { id: 'segment-001', status: 'locked', lockedByReviewId: 'segment-review', previousSegmentId: null, nextSegmentId: null, projectAssetIds: [identity.id, body.id], segmentAssetRequirements: [] };
  const project = { artifacts, segments: [segment] };
  const manifest = { ...compileAssetManifest(project, segment), status: 'locked', lockedByReviewId: 'review-manifest' };
  const path = 'assets/manifest.json'; await writeJsonAtomic(join(root, path), manifest);
  await writeJsonAtomic(join(root, 'reviews/review-manifest.json'), { id: 'review-manifest', artifactKind: 'asset_manifest', artifactId: manifest.id, segmentId: segment.id, actor: 'human', decision: 'approved', manifestSha256: await sha256File(join(root, path)) });
  await verifyAssetManifestEvidence(root, project, manifest, path);
  const wrongAudit = structuredClone(manifest); wrongAudit.items.find(i => i.id === body.id).visualAuditId = identity.visualAuditId;
  await assert.rejects(verifyAssetManifestEvidence(root, project, wrongAudit, path), /body-state manifest exact visual audit binding/);
  const wrongCharacter = structuredClone(manifest); wrongCharacter.items.find(i => i.id === body.id).characterId = 'another';
  await assert.rejects(verifyAssetManifestEvidence(root, project, wrongCharacter, path), /independent canonical identity/);
  const stale = structuredClone(project); stale.artifacts.find(a => a.id === body.visualAuditId).assetSha256 = 'f'.repeat(64);
  await assert.rejects(verifyAssetManifestEvidence(root, stale, manifest, path), /stale or does not match/);
});
