import { verifySourceSegmentAssetReuse, isVerifiedSourceSegmentAssetReuse } from './source-segment-asset-reuse-service.js';
import { verifySourceDerivative, sourceDerivativeManifestItem } from './source-derivative-service.js';
import { createHash, randomUUID } from 'node:crypto';
import { readdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { appendPovWardrobeBindings } from './pov-wardrobe-binding-service.js';
import { verifyAssetManifestEvidence } from './asset-manifest-evidence-service.js';
import { compileProjectAssetManifest } from '../commands/assets.js';
import { assertLockedAssetInputs } from './asset-service.js';
import { verifyLockedArtifact } from './artifact-file-service.js';
import { readJson } from '../storage/json-store.js';
import { withProjectLock } from '../storage/project-lock.js';
import { commitJsonTransaction, recoverJsonTransactions } from '../storage/transaction-journal.js';
import { applyAssetResponsibilityBindings } from './asset-responsibility-binding-service.js';
import { verifyPairedFirstFrameManifest } from './paired-first-frame-input-contract-service.js';
import { verifyPolicy3AssetManifestInputs } from './policy3-asset-manifest-input-service.js';

const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;

function jsonSha256(value) {
  return createHash('sha256').update(`${JSON.stringify(value, null, 2)}\n`).digest('hex');
}

function itemPath(item) {
  return item.outputPath ?? item.path;
}

async function assertHumanApprovedInputs(root, project, manifest) {
  if (manifest.pairedFirstFrameInputContract) {
    // Policy 3 assets carry independent pixel audits and real system reviews.
    // The typed verifier checks that complete lineage without relabelling it
    // as human adoption or weakening the legacy input review requirement.
    if (project.reviewPolicyVersion !== 3) throw new Error('paired first-frame materialization requires review policy 3');
    await verifyPairedFirstFrameManifest(root, project, manifest);
    return;
  }
  if (await verifyPolicy3AssetManifestInputs(root, project, manifest)) return;
  const story = (project.artifacts ?? []).filter(a => a.type === 'story_plan' && a.status === 'locked' && !a.invalidatedByScopeRevisionId).sort((a,b) => b.revision-a.revision)[0];
  if (story) await verifySourceSegmentAssetReuse(root, project, story, await readJson(join(root, story.path)));
  for (const item of manifest.items) {
    if (item.sourceDerivation) {
      const a = project.artifacts.find(x => x.id === item.id);
      if (!a || JSON.stringify(sourceDerivativeManifestItem(a)) !== JSON.stringify(item)) throw new Error('source derivative manifest item mismatch');
      await verifySourceDerivative(root, project, a);
      continue;
    }
    const expectedType = item.scope === 'project' ? 'project_asset' : item.scope === 'segment' ? 'segment_asset' : null;
    const matches = (project.artifacts ?? []).filter(artifact => artifact.id === item.id && artifact.type === expectedType);
    if (matches.length !== 1) throw new Error(`asset manifest item ${item.id ?? ''} must map to exactly one project-state artifact`);
    const artifact = matches[0];
    if (artifact.status !== 'locked' || artifact.revision !== item.revision || artifact.path !== itemPath(item)
      || artifact.sha256 !== item.sha256 || artifact.lockedByReviewId !== item.lockedByReviewId
      || (expectedType === 'segment_asset' && artifact.segmentId !== manifest.segmentId && !isVerifiedSourceSegmentAssetReuse(project, artifact, manifest.segmentId))) {
      throw new Error(`asset manifest item ${item.id} does not match its locked project-state artifact`);
    }
    await verifyLockedArtifact(root, artifact);
    const review = await readJson(join(root, 'reviews', `${encodeURIComponent(item.lockedByReviewId ?? '')}.json`)).catch(() => null);
    if (!review || review.actor !== 'human' || review.decision !== 'approved'
      || review.artifactId !== item.id || review.artifactSha256 !== item.sha256) {
      throw new Error(`asset manifest item ${item.id} lacks an exact human approval`);
    }
  }
}

/**
 * Deterministically materialize an exact, locked asset manifest after Gate 3
 * has approved every input through its applicable exact review policy. This
 * does not create a human review: the system record retains every real input
 * review and can be verified only as a checkpoint_assets bridge.
 */
export async function materializeApprovedAssetManifest(root, segmentId, options = {}) {
  root = resolve(root);
  if (!SAFE_ID.test(segmentId ?? '')) throw new Error('segment ID must be a safe CLI identifier');
  const compileManifest = options.compileManifest ?? compileProjectAssetManifest;

  return withProjectLock(root, async () => {
    await recoverJsonTransactions(root);
    const manifestPath = join(root, 'assets', `${segmentId}-asset-manifest.json`);
    const existing = await readJson(manifestPath).catch(error => error.code === 'ENOENT' ? null : Promise.reject(error));
    let pendingRebind = false;
    if (existing?.status === 'awaiting_review' && !existing.lockedByReviewId) {
      const evidenceDir = join(root, 'evidence', 'asset-manifest-rebinds');
      const names = await readdir(evidenceDir).catch(error => error.code === 'ENOENT' ? [] : Promise.reject(error));
      for (const name of names.filter(name => /^asset-manifest-rebind-[A-Za-z0-9-]+\.json$/.test(name))) {
        const evidence = await readJson(join(evidenceDir, name));
        if (evidence.kind !== 'asset_manifest_rebind' || evidence.segmentId !== segmentId
          || evidence.nextManifestSha256 !== jsonSha256(existing)) continue;
        const snapshot = await readJson(join(root, evidence.previousSnapshotPath));
        if (jsonSha256(snapshot) !== evidence.previousManifestSha256
          || snapshot.lockedByReviewId !== evidence.previousManifestLockedByReviewId) {
          throw new Error('pending rebind snapshot checksum does not match');
        }
        const project = await readJson(join(root, 'project-state.json'));
        await verifyAssetManifestEvidence(root, project, snapshot, evidence.previousSnapshotPath,
          { allowHistoricalFirstFrame: true, allowHistoricalResponsibilityAuthorities: true, allowHistoricalPlanning: true });
        pendingRebind = true;
        break;
      }
    }
    if (existing && !pendingRebind && options.revise !== true) {
      if (existing.id !== `${segmentId}-asset-manifest` || existing.segmentId !== segmentId) {
        throw new Error('existing asset manifest does not belong to the requested segment');
      }
      if (existing.status === 'locked' && typeof existing.lockedByReviewId === 'string') {
        const project = await readJson(join(root, 'project-state.json'));
        if (!existing.pairedFirstFrameInputContract && await verifyPolicy3AssetManifestInputs(root, project, existing)) {
          await verifyAssetManifestEvidence(root, project, existing, `assets/${segmentId}-asset-manifest.json`);
        }
        return {
          manifest: existing,
          review: await readJson(join(root, 'reviews', `${encodeURIComponent(existing.lockedByReviewId)}.json`))
        };
      }
      throw new Error('an awaiting-review asset manifest already exists; it must be human-reviewed or rebound, not overwritten');
    }

    const project = await readJson(join(root, 'project-state.json'));
    if (options.revise === true && !existing) throw new Error('manifest revision requires an existing locked manifest');
    if (existing && !pendingRebind) await verifyAssetManifestEvidence(root, project, existing, `assets/${segmentId}-asset-manifest.json`, { allowHistoricalFirstFrame: options.revise === true, allowHistoricalResponsibilityAuthorities: options.revise === true, allowHistoricalPlanning: options.revise === true });
    const compiled = await compileManifest(root, segmentId, { axisEvidenceAssetId: options.axisEvidenceAssetId });
    const supplemental = options.supplementalBindings === undefined ? compiled : await appendPovWardrobeBindings(root, project, compiled, options.supplementalBindings);
    const manifest = options.responsibilityBindings === undefined ? supplemental : await applyAssetResponsibilityBindings(root, project, supplemental, options.responsibilityBindings);
    if (pendingRebind && jsonSha256(existing) !== jsonSha256(manifest)) {
      throw new Error('pending rebind differs from current canonical compilation');
    }
    const verifiedAuthorityChange = options.responsibilityBindings !== undefined
      && JSON.stringify(existing?.responsibilityBindings ?? null) !== JSON.stringify(manifest.responsibilityBindings ?? null);
    if (existing && !pendingRebind && JSON.stringify(existing.items) === JSON.stringify(manifest.items) && !verifiedAuthorityChange) throw new Error('manifest revision has no input change');
    if (manifest.id !== `${segmentId}-asset-manifest` || manifest.segmentId !== segmentId
      || manifest.status !== 'awaiting_review' || manifest.lockedByReviewId !== undefined) {
      throw new Error('compiled asset manifest must be the requested segment and await review');
    }
    assertLockedAssetInputs(manifest);
    await assertHumanApprovedInputs(root, project, manifest);

    const id = `review-${randomUUID()}`;
    const locked = { ...manifest, revision: (existing?.revision ?? (existing ? 1 : 0)) + 1, status: 'locked', lockedByReviewId: id };
    const review = {
      id,
      artifactId: locked.id,
      artifactKind: 'asset_manifest',
      segmentId,
      decision: 'approved',
      actor: 'system',
      machineReviewed: true,
      delegatedByCheckpoint: 'checkpoint_assets',
      sourceAssetReviewIds: [...new Set(locked.items.map(item => item.lockedByReviewId))].sort(),
      manifestSha256: jsonSha256(locked),
      createdAt: new Date().toISOString()
    };
    await commitJsonTransaction(root, `asset-manifest-materialize-${id}`, [
      ...(existing ? [{ path: join(root, 'versions', `${segmentId}-asset-manifest.${existing.lockedByReviewId}.locked.json`), value: existing }] : []),
      { path: manifestPath, value: locked },
      { path: join(root, 'reviews', `${id}.json`), value: review }
    ], options.transactionOptions);
    return { manifest: locked, review };
  });
}
