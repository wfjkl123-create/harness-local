import { randomUUID } from 'node:crypto';
import { mkdir, lstat } from 'node:fs/promises';
import { join, resolve, dirname } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { readJson } from '../storage/json-store.js';
import { sha256File, sha256Text } from '../storage/checksum.js';
import { publishFileExclusive } from '../storage/publish-file.js';
import { withProjectLock } from '../storage/project-lock.js';
import { commitJsonTransaction, recoverJsonTransactions } from '../storage/transaction-journal.js';
import { assertProjectState } from '../domain/project-state.js';
import { currentArtifactsOf } from '../domain/current-artifact.js';
import { requireMatchingAssetVisualAudit } from '../domain/asset-visual-audit.js';
import { verifyLockedArtifact, verifyArtifactFile, inspectArtifactFile } from './artifact-file-service.js';

export const CANONICAL_TARGET_PROJECT = 'pencil-woman-aging-orbit45-20261019';
export const CANONICAL_SOURCE_PROJECT = 'pencil-woman-aging-hook-20261019';
export const canonicalBinding = a => ({ id: a.id, revision: a.revision, sha256: a.sha256, lockedByReviewId: a.lockedByReviewId });
const ensure = (value, message) => { if (!value) throw new Error(message); };
const reviewPath = a => `reviews/${encodeURIComponent(a.lockedByReviewId)}.json`;

export async function verifyHumanArtifact(root, a) {
  await verifyLockedArtifact(root, a);
  const review = await readJson(join(root, reviewPath(a)));
  ensure(review.actor === 'human' && review.decision === 'approved'
    && review.artifactId === a.id && review.artifactSha256 === a.sha256
    && (review.artifactRevision === undefined || review.artifactRevision === a.revision), 'exact human review required');
  return { ...canonicalBinding(a), reviewSha256: await sha256File(join(root, reviewPath(a))) };
}

async function sourceContext(sourceRoot, expectedSha256) {
  const project = assertProjectState(await readJson(join(sourceRoot, 'project-state.json')));
  ensure(project.projectId === CANONICAL_SOURCE_PROJECT, 'canonical source project mismatch');
  const asset = currentArtifactsOf(project.artifacts).find(a => a.id === 'identity-young-front');
  ensure(asset && asset.type === 'project_asset' && asset.assetType === 'character_front_face_closeup_v1'
    && asset.status === 'locked' && asset.mediaKind === 'image' && asset.characterId === 'woman-a'
    && !asset.canonicalReuse && asset.sha256 === expectedSha256
    && asset.generationInputAllowed !== false && asset.excludeFromGeneration !== true, 'canonical source current asset/SHA mismatch');
  const human = await verifyHumanArtifact(sourceRoot, asset);
  const audit = requireMatchingAssetVisualAudit(project, asset);
  ensure(!audit.audit && audit.decision === 'PASS'
    && currentArtifactsOf(project.artifacts).some(a => a.id === audit.id), 'canonical needs current locked pixel PASS without exception');
  await verifyLockedArtifact(sourceRoot, audit);
  const auditPayload = await readJson(join(sourceRoot, audit.path));
  ensure(['id', 'assetId', 'assetType', 'assetRevision', 'assetSha256', 'decision', 'inspectionMode',
    'inspectorContextMode', 'inspectorTaskId', 'observedIdentityCount', 'blockerCount'].every(key => auditPayload[key] === audit[key]),
  'canonical pixel audit payload differs from registered evidence');
  return { asset, sourceRoot: resolve(sourceRoot), provenance: {
    version: 1, kind: 'reviewed_canonical_source_provenance', sourceRoot: resolve(sourceRoot), sourceProjectId: project.projectId,
    asset: { ...human, path: asset.path, characterId: asset.characterId, assetType: asset.assetType },
    pixelAudit: { ...canonicalBinding(audit), reviewSha256: await sha256File(join(sourceRoot, reviewPath(audit))) }
  } };
}

// The receipt is a system statement of verified reuse, never a new human approval.
export async function verifyImportedCanonical(root, asset, receipt = null) {
  const project = assertProjectState(await readJson(join(root, 'project-state.json')));
  ensure(project.projectId === CANONICAL_TARGET_PROJECT && asset.id === 'identity-young-front'
    && asset.type === 'project_asset' && asset.assetType === 'character_front_face_closeup_v1'
    && asset.mediaKind === 'image' && asset.characterId === 'woman-a' && asset.revision === 1
    && asset.status === 'locked' && asset.path === 'references/identity-young-front.png'
    && asset.generationInputAllowed !== false && asset.excludeFromGeneration !== true, 'imported canonical descriptor changed');
  const ref = asset.canonicalReuse;
  ensure(ref?.version === 1 && ref.provenancePath === 'references/identity-young-front.provenance.json', 'missing canonical source provenance');
  const inspected = await inspectArtifactFile(root, ref.provenancePath);
  ensure(inspected.sha256 === ref.provenanceSha256, 'canonical provenance checksum changed');
  const provenance = await readJson(inspected.path);
  const context = await sourceContext(provenance.sourceRoot, asset.sha256);
  ensure(isDeepStrictEqual(context.provenance, provenance), 'canonical source provenance changed');
  ensure(asset.visualContractVersion === 1 && asset.visualAuditId === provenance.pixelAudit.id, 'canonical source pixel audit ID changed');
  await verifyArtifactFile(root, asset);
  receipt ??= await readJson(join(root, reviewPath(asset)));
  ensure(receipt.actor === 'system' && receipt.kind === 'reviewed_canonical_reuse'
    && receipt.decision === 'approved' && receipt.artifactId === asset.id
    && receipt.artifactRevision === asset.revision && receipt.artifactSha256 === asset.sha256
    && receipt.provenanceSha256 === inspected.sha256 && receipt.provenancePath === ref.provenancePath,
  'canonical system reuse receipt mismatch');
  return provenance;
}

export async function importReviewedCanonical(root, { sourceProject, sha256, apply = false }) {
  root = resolve(root); sourceProject = resolve(sourceProject);
  ensure(root !== sourceProject && /^[a-f0-9]{64}$/.test(sha256 ?? ''), 'distinct source and exact SHA required');
  const execute = async () => {
    const state = assertProjectState(await readJson(join(root, 'project-state.json')));
    ensure(state.projectId === CANONICAL_TARGET_PROJECT, 'canonical target project mismatch');
    const context = await sourceContext(sourceProject, sha256);
    const existing = state.artifacts.find(a => a.id === context.asset.id);
    if (existing) { await verifyImportedCanonical(root, existing); return { status: 'ALREADY_IMPORTED', artifact: existing }; }
    const path = 'references/identity-young-front.png';
    // This project already stages the locked canonical; existing bytes must agree.
    let destination;
    try { destination = await inspectArtifactFile(root, path); } catch (error) {
      const exists = await lstat(join(root, path)).then(() => true, e => {
        if (e.code === 'ENOENT') return false;
        throw e;
      });
      if (exists) throw error;
    }
    ensure(!destination || destination.sha256 === sha256, 'staged canonical bytes changed');
    const id = `canonical-reuse-${randomUUID()}`;
    const provenancePath = 'references/identity-young-front.provenance.json';
    const provenanceSha256 = sha256Text(`${JSON.stringify(context.provenance, null, 2)}\n`);
    const artifact = { id: context.asset.id, type: 'project_asset', revision: 1, status: 'locked', path,
      assetType: context.asset.assetType, characterId: 'woman-a', mediaKind: 'image', sha256,
      visualContractVersion: 1, visualAuditId: context.provenance.pixelAudit.id,
      lockedByReviewId: id, canonicalReuse: { version: 1, provenancePath, provenanceSha256 } };
    if (!apply) return { status: 'DRY_RUN', artifact, sourceProvenance: context.provenance };
    if (!destination) { await mkdir(dirname(join(root, path)), { recursive: true }); await publishFileExclusive(join(sourceProject, context.asset.path), join(root, path)); }
    ensure((await inspectArtifactFile(root, path)).sha256 === sha256, 'copied canonical SHA mismatch');
    // Read source evidence again after copying, before publishing its receipt.
    ensure(isDeepStrictEqual((await sourceContext(sourceProject, sha256)).provenance, context.provenance), 'source changed during canonical import');
    const next = structuredClone(state); next.artifacts.push(artifact); assertProjectState(next);
    const receipt = { id, kind: 'reviewed_canonical_reuse', actor: 'system', decision: 'approved',
      artifactId: artifact.id, artifactRevision: 1, artifactSha256: sha256, provenancePath, provenanceSha256,
      note: 'Verified reuse of existing human-reviewed canonical and pixel audit; no new human approval or generation permission.', recordedAt: new Date().toISOString() };
    await commitJsonTransaction(root, id, [
      { path: join(root, 'versions/canonical-reuse', `${id}.before.json`), value: state },
      { path: join(root, provenancePath), value: context.provenance },
      { path: join(root, `reviews/${id}.json`), value: receipt },
      { path: join(root, 'project-state.json'), value: next }
    ]);
    return { status: 'IMPORTED', artifact };
  };
  return apply ? withProjectLock(root, async () => { await recoverJsonTransactions(root); return execute(); }) : execute();
}
