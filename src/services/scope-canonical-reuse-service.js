import { join } from 'node:path';
import { currentArtifactsOf } from '../domain/current-artifact.js';
import { readJson } from '../storage/json-store.js';
import { inspectArtifactFile, verifyLockedArtifact } from './artifact-file-service.js';
import { requireMatchingAssetVisualAudit } from '../domain/asset-visual-audit.js';

// Carry forward unchanged human-reviewed pixels, never a new review or a stale
// story/first frame. Validation runs before the intake invalidates any artifact.
export async function validateScopeCanonicalReuse(root, state, input) {
  if (input.scopeReuse === undefined) return null;
  const reuse = input.scopeReuse;
  if (input.confirmScopeRevision !== true) throw new Error('scope canonical reuse requires explicit scope confirmation');
  if (!reuse || typeof reuse !== 'object' || !Array.isArray(reuse.artifacts) || reuse.artifacts.length === 0
    || typeof reuse.confirmedUserStatement !== 'string' || !reuse.confirmedUserStatement.trim()
    || typeof reuse.scopeMeaning !== 'string' || !reuse.scopeMeaning.trim()
    || !/^[a-f0-9]{64}$/.test(reuse.displayedPageSha256 ?? '')) throw new Error('scope canonical reuse requires exact approved scope and user evidence');
  const approvedScope = await inspectArtifactFile(root, reuse.approvedScope?.path);
  if (approvedScope.sha256 !== reuse.approvedScope.sha256) throw new Error('approved scope checksum changed');
  const displayedPage = await inspectArtifactFile(root, reuse.displayedPagePath);
  if (displayedPage.sha256 !== reuse.displayedPageSha256) throw new Error('displayed scope page checksum changed');
  const currentIds = new Set(currentArtifactsOf(state.artifacts).map(artifact => artifact.id));
  const selectedIds = new Set();
  const preservedIds = new Set();
  const records = [];
  for (const binding of reuse.artifacts) {
    if (selectedIds.has(binding.id)) throw new Error('scope canonical reuse contains duplicate assets');
    selectedIds.add(binding.id);
    const artifact = state.artifacts.find(item => item.id === binding.id);
    if (!artifact || !currentIds.has(artifact.id) || artifact.type !== 'project_asset' || artifact.mediaKind !== 'image'
      || !['first_frame_state', 'character_identity_single_view', 'character_front_face_closeup_v1', 'scene_multiview', 'product_reference', 'expression_board'].includes(artifact.assetType)
      || artifact.invalidatedByScopeRevisionId || artifact.revision !== binding.revision
      || artifact.sha256 !== binding.sha256 || artifact.lockedByReviewId !== binding.sourceReviewId
      || artifact.assetType !== binding.assetType
      || (['first_frame_state', 'character_identity_single_view', 'character_front_face_closeup_v1', 'expression_board'].includes(artifact.assetType) && artifact.characterId !== binding.characterId)
      || (artifact.assetType === 'expression_board' && (binding.reuseRole !== 'performance_amplitude_anchor' || artifact.identitySourceSha256 !== binding.identitySourceSha256))
      || binding.preservation !== 'unchanged_canonical_pixels'
      || (['character_identity_single_view', 'character_front_face_closeup_v1'].includes(artifact.assetType) && artifact.candidateOnly === true)) {
      throw new Error(`scope canonical reuse requires a current exact locked canonical asset: ${binding.id}`);
    }
    await verifyLockedArtifact(root, artifact);
    const review = await readJson(join(root, 'reviews', `${encodeURIComponent(artifact.lockedByReviewId)}.json`));
    if (review.actor !== 'human') throw new Error('scope canonical reuse requires the original human Gate 3 approval');
    requireMatchingAssetVisualAudit(state, artifact);
    const auditArtifact = state.artifacts.find(item => item.id === artifact.visualAuditId);
    if (!auditArtifact || !currentIds.has(auditArtifact.id) || auditArtifact.decision !== 'PASS' || auditArtifact.invalidatedByScopeRevisionId) throw new Error('scope canonical reuse requires a current visual audit');
    await verifyLockedArtifact(root, auditArtifact);
    preservedIds.add(artifact.id); preservedIds.add(auditArtifact.id);
    records.push({ id: artifact.id, revision: artifact.revision, sha256: artifact.sha256,
      sourceReviewId: artifact.lockedByReviewId, assetType: artifact.assetType,
      ...(artifact.characterId ? { characterId: artifact.characterId } : {}),
      ...(artifact.assetType === 'expression_board' ? { reuseRole: 'performance_amplitude_anchor', identitySourceSha256: artifact.identitySourceSha256 } : {}), visualAuditId: auditArtifact.id,
      visualAuditSha256: auditArtifact.sha256 });
  }
  for (const expression of records.filter(record => record.assetType === 'expression_board')) {
    if (!records.some(record => record.assetType === 'character_identity_single_view'
      && record.characterId === expression.characterId && record.sha256 === expression.identitySourceSha256)) {
      throw new Error('expression carryover requires its unchanged selected canonical identity');
    }
  }
  return { preservedIds: [...preservedIds].sort(), records,
    confirmedUserStatement: reuse.confirmedUserStatement, scopeMeaning: reuse.scopeMeaning,
    approvedScope: { path: reuse.approvedScope.path, sha256: approvedScope.sha256 },
    displayedPagePath: reuse.displayedPagePath, displayedPageSha256: displayedPage.sha256, policy: 'exact_unchanged_human_gate3_canonical_pixels_only' };
}
