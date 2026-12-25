import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { resolveIdentityStoryStateBindings } from '../../src/commands/assets.js';
import { verifyAssetManifestEvidence } from '../../src/services/asset-manifest-evidence-service.js';
import { sha256File } from '../../src/storage/checksum.js';
import { writeJsonAtomic } from '../../src/storage/json-store.js';

test('identity role bridge derives and rechecks exact current master source bindings', async () => {
  const root = await mkdtemp(join(tmpdir(), 'identity-master-binding-'));
  await mkdir(join(root, 'reviews'));
  await writeFile(join(root, 'identity.png'), Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64'));
  const source = { id: 'identity', type: 'character_story_state', revision: 1, status: 'locked',
    path: 'identity.png', mediaKind: 'image', purpose: 'identity whiteT bag only', characterId: 'old-role',
    sha256: await sha256File(join(root, 'identity.png')), lockedByReviewId: 'source-review' };
  await writeJsonAtomic(join(root, 'reviews/source-review.json'), { actor: 'human', decision: 'approved', artifactId: source.id, artifactSha256: source.sha256 });
  const payload = { id: 'master', characterId: 'current-role', sourceBindings: [{ id: source.id, revision: source.revision, sha256: source.sha256 }] };
  const master = { id: 'master', type: 'character_acting_master', revision: 1, status: 'locked', path: 'master.json', characterId: payload.characterId, lockedByReviewId: 'master-review' };
  async function registerMaster(document) {
    await writeJsonAtomic(join(root, master.path), document);
    master.sha256 = await sha256File(join(root, master.path));
    await writeJsonAtomic(join(root, 'reviews/master-review.json'), { actor: 'human', decision: 'approved', artifactId: master.id, artifactSha256: master.sha256 });
  }
  await registerMaster(payload);
  const project = { artifacts: [source, master] };
  const segment = { id: 'segment-001', projectAssetIds: [source.id] };
  const story = { characters: [{ id: 'current-role' }], shotPlanning: { shots: [{ segmentId: segment.id, characterIds: ['current-role'] }] } };
  const bindings = await resolveIdentityStoryStateBindings(root, project, story, segment);
  const manifest = { id: 'manifest', segmentId: segment.id, lockedByReviewId: 'manifest-review', items: [{ ...source,
    scope: 'project', type: 'character_identity_single_view', sourceArtifactType: source.type,
    characterId: 'current-role', sourceCharacterId: source.characterId, identityMasterBinding: bindings[source.id] }] };
  await writeJsonAtomic(join(root, 'manifest.json'), manifest);
  await writeJsonAtomic(join(root, 'reviews/manifest-review.json'), { artifactKind: 'asset_manifest', artifactId: manifest.id,
    actor: 'human', decision: 'approved', segmentId: segment.id, manifestSha256: await sha256File(join(root, 'manifest.json')) });
  await verifyAssetManifestEvidence(root, project, manifest, 'manifest.json');
  for (const patch of [{ sourceArtifactSha256: 'b'.repeat(64) }, { masterArtifactRevision: 2 }, { characterId: 'guess' }, { sourceCharacterId: 'wrong' }]) {
    const forged = { ...manifest, items: [{ ...manifest.items[0], identityMasterBinding: { ...bindings[source.id], ...patch } }] };
    await assert.rejects(verifyAssetManifestEvidence(root, project, forged, 'manifest.json'), /master binding/);
  }
  for (const document of [{ ...payload, sourceBindings: [] }, { ...payload, sourceBindings: [{ ...payload.sourceBindings[0], sha256: 'b'.repeat(64) }] }]) {
    await registerMaster(document);
    await assert.rejects(resolveIdentityStoryStateBindings(root, project, story, segment), /exact source ID, revision and SHA/);
    const changed = { ...manifest, items: [{ ...manifest.items[0], identityMasterBinding: { ...bindings[source.id], masterArtifactSha256: master.sha256 } }] };
    await assert.rejects(verifyAssetManifestEvidence(root, project, changed, 'manifest.json'), /exact source binding is missing/);
  }
  await registerMaster(payload);
  await assert.rejects(resolveIdentityStoryStateBindings(root, project, { ...story, characters: [] }, segment), /exact source/);
  assert.equal(source.characterId, 'old-role');
  assert.equal(source.type, 'character_story_state');
});
