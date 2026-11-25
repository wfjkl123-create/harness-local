import { postGenerationAudioForbidden } from '../domain/audio-execution-plan.js';
import { loadTwoAgeInputContract } from '../services/two-age-input-contract-service.js';
import { loadMultiStateInputContract } from '../services/multi-state-character-input-contract-service.js';
import { loadPairedFirstFrameInputContract, compilePairedFirstFrameManifest } from '../services/paired-first-frame-input-contract-service.js';
import { verifySourceSegmentAssetReuse } from '../services/source-segment-asset-reuse-service.js';
import { verifyGeometryAxisResolution } from '../services/geometry-axis-resolution-service.js';
import { loadVerifiedStoryBoundSegments, hasVerifiedStorySegmentOrder } from '../services/verified-segment-order-service.js';
import { appendPovWardrobeBindings } from '../services/pov-wardrobe-binding-service.js';
import { bindFirstFrameStateManifest } from '../services/first-frame-state-binding-service.js';
import { verifySourceDerivative, sourceDerivativeManifestItem } from '../services/source-derivative-service.js';
import { readdir } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { readJson } from '../storage/json-store.js';
import { compileAssetManifest, requiresObservedHandoff, isIdentityStoryStateImage } from '../services/asset-service.js';
import { currentArtifactsOf } from '../domain/current-artifact.js';
import { assertArtifact } from '../domain/artifact.js';
import { option } from './args.js';
import { inspectArtifactFile, verifyLockedArtifact } from '../services/artifact-file-service.js';
import { verifyObservedHandoffEvidence } from '../services/handoff-evidence-service.js';
import { runProcess } from '../adapters/process-runner.js';
import { loadExecutionClipRouting } from '../services/execution-clip-routing-service.js';

function canonicalSegmentOrder(segments) {
  if (hasVerifiedStorySegmentOrder(segments)) return [...segments];
  return [...segments].sort((left, right) => String(left.id).localeCompare(String(right.id)));
}

function positiveDuration(segment) {
  return Number.isFinite(segment?.duration) && segment.duration > 0 ? Number(segment.duration) : null;
}

function isCurrentArtifact(artifact) {
  return typeof artifact?.invalidatedByScopeRevisionId !== 'string';
}

export async function resolveIdentityStoryStateBindings(root, project, story, segment) {
  const roleIds = new Set((story?.shotPlanning?.shots ?? []).filter(shot => shot.segmentId === segment.id)
    .flatMap(shot => shot.visibleCharacterIds ?? shot.characterIds ?? []));
  const storyIds = new Set((story?.characters ?? []).map(character => character.id ?? character.characterId));
  const current = currentArtifactsOf(project.artifacts ?? []);
  const sources = current.filter(a => isIdentityStoryStateImage(a) && segment.projectAssetIds?.includes(a.id));
  const bindings = {};
  for (const source of sources) {
    if (roleIds.has(source.characterId)) continue;
    await verifyLockedArtifact(root, source);
    const matches = [];
    for (const master of current.filter(a => a.type === 'character_acting_master' && a.status === 'locked' && roleIds.has(a.characterId) && storyIds.has(a.characterId))) {
      await verifyLockedArtifact(root, master);
      const payload = await readJson(join(root, master.path));
      if (payload.id !== master.id || payload.characterId !== master.characterId) throw new Error('identity acting master payload does not match registered identity');
      const exactSources = (payload.sourceBindings ?? []).filter(b => b.id === source.id && b.revision === source.revision && b.sha256 === source.sha256);
      if (exactSources.length === 1) matches.push(master);
    }
    if (matches.length !== 1) throw new Error(`identity ${source.id} requires exactly one current acting master with exact source ID, revision and SHA`);
    const master = matches[0];
    bindings[source.id] = { characterId: master.characterId, sourceCharacterId: source.characterId,
      sourceArtifactId: source.id, sourceArtifactRevision: source.revision, sourceArtifactSha256: source.sha256,
      masterArtifactId: master.id, masterArtifactRevision: master.revision, masterArtifactSha256: master.sha256 };
  }
  return bindings;
}

const SHA256_RE = /^[a-f0-9]{64}$/;
const REQUIRED_MODEL_EXCLUSION_TERMS = [
  'readable text', 'subtitles', 'labels', 'arrows', 'red guide lines',
  'logos', 'watermarks', 'marketing claims'
];
const REQUIRED_POST_PRODUCTION_TERMS = [
  'After a B-roll candidate passes Gate 5',
  'trimmed to the locked source window',
  'deterministic post-production layers',
  'Do not copy source pixels',
  'not a claim-approval surface'
];
// Sound is completed at generation (user rule 2026-11-11): the overlay map must
// keep each segment's generated audio and may not ask for an original-audio remux.
const REQUIRED_FINAL_AUDIO_TERMS = [
  'keep generated audio'
];
const FORBIDDEN_FINAL_AUDIO_PATTERN = /discard(?:s|ing)? generated audio|remux|original AAC|replace (?:the )?audio|换回原声|回填|替换音轨/iu;
const REQUIRED_CONTROLLER_EXCLUSIONS = [
  'any source text pixels', 'logo or brand pixels', 'marketing-claim wording'
];

function requirePhraseSet(value, phrases, label) {
  if (typeof value !== 'string' || !phrases.every(phrase => value.includes(phrase))) {
    throw new Error(`${label} is missing a required semantic exclusion`);
  }
}

function requireSourceBinding(value, label) {
  if (!value || typeof value !== 'object'
    || typeof value.artifactId !== 'string' || value.artifactId.trim() === ''
    || !Number.isInteger(value.artifactRevision) || value.artifactRevision < 1
    || !SHA256_RE.test(value.artifactSha256 ?? '')) {
    throw new Error(`${label} requires an artifact ID, revision, and SHA-256`);
  }
}

function sameBinding(actual, expected) {
  return actual?.artifactId === expected?.artifactId
    && actual?.artifactRevision === expected?.artifactRevision
    && actual?.artifactSha256 === expected?.artifactSha256;
}

function artifactBinding(artifact) {
  return {
    artifactId: artifact.id,
    artifactRevision: artifact.revision,
    artifactSha256: artifact.sha256
  };
}

function approximatelyEqual(left, right, tolerance = 0.00001) {
  return Number.isFinite(left) && Number.isFinite(right) && Math.abs(left - right) <= tolerance;
}

function latestCurrentLockedArtifact(project, type, label) {
  const candidates = (project.artifacts ?? [])
    .filter(artifact => artifact.type === type && artifact.status === 'locked' && isCurrentArtifact(artifact))
    .sort((left, right) => right.revision - left.revision || left.id.localeCompare(right.id));
  if (candidates.length === 0) throw new Error(`a locked ${label} is required for source-timed graphic verification`);
  if (candidates.length > 1 && candidates[0].revision === candidates[1].revision) {
    throw new Error(`multiple locked ${label} artifacts have revision ${candidates[0].revision}`);
  }
  return candidates[0];
}

async function sourceVideoFrameRate(root, sourceVideo) {
  const inspected = await verifyLockedArtifact(root, sourceVideo);
  const result = await runProcess('ffprobe', [
    '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=avg_frame_rate', '-of', 'json', inspected.path
  ], { cwd: root, shell: false });
  if (result.code !== 0) throw new Error(`ffprobe failed for source-timed graphic source video: ${result.stderr ?? ''}`.trim());
  let parsed;
  try { parsed = JSON.parse(result.stdout); } catch { throw new Error('ffprobe returned invalid frame rate JSON for source-timed graphic source video'); }
  const [numerator, denominator] = String(parsed.streams?.[0]?.avg_frame_rate ?? '0/0').split('/').map(Number);
  const fps = numerator / denominator;
  if (!Number.isFinite(fps) || fps <= 0) throw new Error('source-timed graphic source video has no valid frame rate');
  return fps;
}

async function resolveControllerFrameAlignmentAudit(root) {
  const reviewsRoot = join(root, 'reviews');
  const entries = await readdir(reviewsRoot);
  const matches = [];
  for (const entry of entries.filter(name => name.endsWith('.json') && !name.startsWith('._'))) {
    const path = `reviews/${entry}`;
    let document;
    try { document = await readJson(join(root, path)); } catch { continue; }
    if (document?.kind !== 'controller_frame_alignment_audit') continue;
    const inspected = await inspectArtifactFile(root, path);
    matches.push({
      id: document.id,
      path,
      sha256: inspected.sha256,
      document
    });
  }
  if (matches.length !== 1) {
    throw new Error(`exactly one controller frame-alignment audit is required; found ${matches.length}`);
  }
  const audit = matches[0];
  if (audit.document.schemaVersion !== 1 || audit.document.decision !== 'PASS'
    || audit.document.audioCheck !== 'PASS_NO_AUDIO_STREAMS_ON_ALL_FOUR_CONTROLLERS'
    || audit.document.controllerMaster?.frameRate !== '30/1'
    || !Array.isArray(audit.document.results) || audit.document.results.length !== 4) {
    throw new Error('controller frame-alignment audit lacks a complete PASS contract');
  }
  return audit;
}

// Resolve the exact current artifacts once, rather than trusting that an
// otherwise well-shaped map was authored for the current source revision.
// The source frame interval is derived from the verified source rate and the
// canonical source-time interval, so a stale 15-frame/6.966667 cut cannot be
// smuggled back in as a valid-looking map entry.
export async function resolveSourceTimedGraphicOverlayExpectedBindings(root, project, segment) {
  const sourceFacts = latestCurrentLockedArtifact(project, 'source_fact_analysis', 'source fact analysis');
  const verifiedStoryPlan = project.verifiedStoryPlanId
    ? (project.artifacts ?? []).find(artifact => artifact.id === project.verifiedStoryPlanId
      && artifact.type === 'story_plan' && artifact.status === 'locked' && isCurrentArtifact(artifact))
    : null;
  const verifiedSegmentation = project.verifiedSegmentationId
    ? (project.artifacts ?? []).find(artifact => artifact.id === project.verifiedSegmentationId
      && artifact.type === 'segmentation' && artifact.status === 'locked' && isCurrentArtifact(artifact))
    : null;
  const storyPlan = verifiedStoryPlan ?? latestCurrentLockedArtifact(project, 'story_plan', 'story plan');
  const segmentation = verifiedSegmentation ?? latestCurrentLockedArtifact(project, 'segmentation', 'segmentation');
  if (!storyPlan) throw new Error('a verified locked story plan is required for source-timed graphic verification');
  if (!segmentation) throw new Error('a verified locked segmentation is required for source-timed graphic verification');
  const sourceVideo = (project.artifacts ?? []).find(artifact => artifact.id === sourceFacts.sourceVideoId
    && artifact.type === 'reference_video' && artifact.status === 'locked' && isCurrentArtifact(artifact));
  if (!sourceVideo || sourceVideo.revision !== sourceFacts.sourceVideoRevision
    || sourceVideo.sha256 !== sourceFacts.sourceVideoSha256) {
    throw new Error('locked source fact analysis does not bind an exact current source video');
  }
  await Promise.all([
    verifyLockedArtifact(root, sourceFacts),
    verifyLockedArtifact(root, storyPlan),
    verifyLockedArtifact(root, segmentation)
  ]);
  const sourceFactDocument = await readJson(join(root, sourceFacts.path));
  const sourceWindow = [segment?.startState?.sourceTimeSec, segment?.endState?.sourceTimeSec];
  if (!sourceWindow.every(Number.isFinite) || sourceWindow[0] >= sourceWindow[1]) {
    throw new Error(`canonical ${segment?.id ?? 'segment'} lacks a valid source-time window`);
  }
  return {
    sourceVideo: artifactBinding(sourceVideo),
    sourceFacts: artifactBinding(sourceFacts),
    storyPlan: artifactBinding(storyPlan),
    segmentation: artifactBinding(segmentation),
    sourceFactTimeline: structuredClone(sourceFactDocument.timeline ?? []),
    sourceWindow,
    sourceFrameRate: await sourceVideoFrameRate(root, sourceVideo),
    controllerFrameAlignmentAudit: await resolveControllerFrameAlignmentAudit(root)
  };
}

// This responsibility map is intentionally non-media, but it is still a
// generation safety input.  A path/SHA check alone would not prove that the
// map actually blocks source labels, masks and claims from becoming generated
// pixels.  Validate the semantic contract here and return the normalized
// evidence so the Seedance compiler can carry its model-facing exclusion into
// the exact execution prompt.
export async function verifySourceTimedGraphicOverlayMaps(root, manifest, segmentId, expectedBindings = null) {
  const verified = [];
  for (const item of manifest.items ?? []) {
    const overlayMap = item.sourceTimedGraphicOverlayMap;
    if (!overlayMap) continue;
    if (item.type !== 'director_view_proxy' || item.mediaKind !== 'video'
      || !/source-relative composition/i.test(item.responsibility ?? '')
      || !Array.isArray(item.mustNotControl)
      || !['readable text', 'gray face masks', 'source audio', 'final audio'].every(value => item.mustNotControl.includes(value))) {
      throw new Error(`source-timed graphic overlay map must bind an anonymous B-roll controller: ${item.id}`);
    }
    if (overlayMap.entrySegmentId !== segmentId) {
      throw new Error(`source-timed graphic overlay map belongs to ${overlayMap.entrySegmentId}, not ${segmentId}`);
    }
    if (typeof overlayMap.id !== 'string' || overlayMap.id.trim() === ''
      || typeof overlayMap.path !== 'string' || overlayMap.path.trim() === ''
      || !SHA256_RE.test(overlayMap.sha256 ?? '')) {
      throw new Error(`source-timed graphic overlay map metadata is incomplete for ${item.id}`);
    }
    const inspected = await inspectArtifactFile(root, overlayMap.path);
    if (inspected.sha256 !== overlayMap.sha256) {
      throw new Error(`source-timed graphic overlay map SHA does not match ${item.id}`);
    }
    const map = await readJson(inspected.path);
    if (map?.schemaVersion !== 1 || map.kind !== 'source_timed_post_graphics_responsibility_map'
      || map.id !== overlayMap.id) {
      throw new Error(`source-timed graphic overlay map has an unsupported schema for ${item.id}`);
    }
    requireSourceBinding(map.sourceVideo, 'source-timed graphic overlay map sourceVideo');
    requireSourceBinding(map.sourceFacts, 'source-timed graphic overlay map sourceFacts');
    requireSourceBinding(map.storyPlan, 'source-timed graphic overlay map storyPlan');
    requireSourceBinding(map.segmentation, 'source-timed graphic overlay map segmentation');
    requirePhraseSet(map.modelExclusionRule, REQUIRED_MODEL_EXCLUSION_TERMS, 'source-timed graphic overlay modelExclusionRule');
    requirePhraseSet(map.postProductionRule, REQUIRED_POST_PRODUCTION_TERMS, 'source-timed graphic overlay postProductionRule');
    if (typeof map.finalAudioRule === 'string' && FORBIDDEN_FINAL_AUDIO_PATTERN.test(map.finalAudioRule)) {
      throw postGenerationAudioForbidden(`source-timed graphic overlay finalAudioRule for ${item.id} restores or replaces audio after generation`);
    }
    requirePhraseSet(map.finalAudioRule, REQUIRED_FINAL_AUDIO_TERMS, 'source-timed graphic overlay finalAudioRule');
    const entry = (map.entries ?? []).find(candidate => candidate.segmentId === segmentId);
    if (!entry || !Array.isArray(entry.sourceWindowSec) || entry.sourceWindowSec.length !== 2
      || !entry.sourceWindowSec.every(Number.isFinite)
      || entry.sourceWindowSec[0] >= entry.sourceWindowSec[1]
      || !Array.isArray(entry.sourceFramesInclusive) || entry.sourceFramesInclusive.length !== 2
      || !entry.sourceFramesInclusive.every(Number.isInteger)
      || entry.sourceFramesInclusive[0] > entry.sourceFramesInclusive[1]
      || !Array.isArray(entry.graphicsToRebuildAfterGeneration) || entry.graphicsToRebuildAfterGeneration.length === 0
      || typeof entry.geometryAuthority !== 'string' || entry.geometryAuthority.trim() === ''
      || !Array.isArray(entry.mustNotCarryFromController)
      || !REQUIRED_CONTROLLER_EXCLUSIONS.every(value => entry.mustNotCarryFromController.includes(value))) {
      throw new Error(`source-timed graphic overlay map does not contain a complete B-roll entry for ${segmentId}`);
    }
    if (expectedBindings) {
      for (const [label, actual, expected] of [
        ['sourceVideo', map.sourceVideo, expectedBindings.sourceVideo],
        ['sourceFacts', map.sourceFacts, expectedBindings.sourceFacts],
        ['storyPlan', map.storyPlan, expectedBindings.storyPlan],
        ['segmentation', map.segmentation, expectedBindings.segmentation]
      ]) {
        if (!sameBinding(actual, expected)) {
          throw new Error(`source-timed graphic overlay map ${label} does not match the current locked artifact`);
        }
      }
      const factRow = expectedBindings.sourceFactTimeline.find(candidate => candidate?.rowId === entry.sourceRowId);
      if (!factRow
        || !approximatelyEqual(entry.sourceWindowSec[0], factRow.startSec)
        || !approximatelyEqual(entry.sourceWindowSec[1], factRow.endSec)
        || !approximatelyEqual(entry.sourceWindowSec[0], expectedBindings.sourceWindow[0])
        || !approximatelyEqual(entry.sourceWindowSec[1], expectedBindings.sourceWindow[1])) {
        throw new Error(`source-timed graphic overlay map window does not match ${segmentId}'s locked source fact and segmentation window`);
      }
      const expectedFrames = [
        Math.round(expectedBindings.sourceWindow[0] * expectedBindings.sourceFrameRate),
        Math.round(expectedBindings.sourceWindow[1] * expectedBindings.sourceFrameRate) - 1
      ];
      if (entry.sourceFramesInclusive[0] !== expectedFrames[0] || entry.sourceFramesInclusive[1] !== expectedFrames[1]) {
        throw new Error(`source-timed graphic overlay map frame range does not match ${segmentId}'s locked source window`);
      }
      const alignmentAudit = expectedBindings.controllerFrameAlignmentAudit;
      if (alignmentAudit) {
        const alignment = alignmentAudit.document.results.find(candidate => candidate?.segmentId === segmentId
          && candidate?.sourceRowId === entry.sourceRowId);
        const expectedFrameCount = entry.sourceFramesInclusive[1] - entry.sourceFramesInclusive[0] + 1;
        if (!alignment
          || alignment.pixelHashComparison !== 'PASS_IDENTICAL'
          || alignment.controllerPath !== item.path
          || alignment.controllerSha256 !== item.sha256
          || alignment.masterFramesInclusive?.[0] !== entry.sourceFramesInclusive[0]
          || alignment.masterFramesInclusive?.[1] !== entry.sourceFramesInclusive[1]
          || alignment.expectedFrameCount !== expectedFrameCount
          || alignment.decodedFrameCount !== expectedFrameCount
          || !SHA256_RE.test(alignment.orderedPixelHashFileSha256 ?? '')) {
          throw new Error(`controller frame-alignment audit does not prove ${item.id} for ${segmentId}`);
        }
      }
    }
    verified.push({
      controllerAssetId: item.id,
      controllerAssetSha256: item.sha256,
      mapId: map.id,
      mapPath: overlayMap.path,
      mapSha256: overlayMap.sha256,
      entry: structuredClone(entry),
      modelExclusionRule: map.modelExclusionRule,
      postProductionRule: map.postProductionRule,
      finalAudioRule: map.finalAudioRule,
      ...(expectedBindings?.controllerFrameAlignmentAudit ? {
        controllerFrameAlignmentAudit: {
          id: expectedBindings.controllerFrameAlignmentAudit.id,
          path: expectedBindings.controllerFrameAlignmentAudit.path,
          sha256: expectedBindings.controllerFrameAlignmentAudit.sha256,
          orderedPixelHashFileSha256: expectedBindings.controllerFrameAlignmentAudit.document.results
            .find(candidate => candidate?.segmentId === segmentId && candidate?.sourceRowId === entry.sourceRowId)
            ?.orderedPixelHashFileSha256
        }
      } : {})
    });
  }
  return verified;
}

// A reviewed story plan may use editorial unit IDs (A1, B1, …) while the
// locked generation segmentation uses canonical IDs (segment-001, …).  The
// director route service already reconciles those IDs for prompt compilation;
// asset compilation must use the same conservative bridge instead of silently
// dropping all asset requirements.  Mapping is allowed only for a complete,
// ordered, final-edit-duration-identical one-to-one correspondence.  A
// platform generation container may legitimately be longer than the final
// source interval (for example, a 2.2s source window in a 4s minimum-duration
// generation unit), but it must never be shorter.
async function resolveCapabilityRequirements(root, project, segments) {
  if (!project.verifiedCapabilityManifestId) return null;
  const artifact = (project.artifacts ?? []).find(item => item.id === project.verifiedCapabilityManifestId
    && item.type === 'capability_manifest'
    && item.status === 'locked'
    && typeof item.invalidatedByScopeRevisionId !== 'string');
  if (!artifact) throw new Error('verified capability manifest is missing or unlocked');
  await verifyLockedArtifact(root, artifact);
  const manifest = await readJson(join(root, artifact.path));
  const routedIds = [...new Set((manifest.shots ?? []).map(shot => shot?.segmentId).filter(Boolean))];
  const canonical = canonicalSegmentOrder(segments);
  const canonicalIds = new Set(canonical.map(item => item.id));
  const requirements = manifest.requiredAssetsBySegment ?? {};
  const artifacts = manifest.requiredArtifactsBySegment ?? {};
  const derivativeSelections = manifest.sourceDerivativeArtifactIdsBySegment ?? {};
  if (routedIds.every(id => canonicalIds.has(id))) {
    return { assetsBySegment: requirements, artifactsBySegment: artifacts, sourceDerivativeArtifactIdsBySegment: derivativeSelections, identityMap: null };
  }
  if (routedIds.some(id => canonicalIds.has(id))) {
    throw new Error('capability manifest mixes canonical and editorial segment IDs; create a reviewed reconciliation instead of guessing');
  }
  const guidance = manifest.executability?.generationGuidance;
  if (!Array.isArray(guidance) || routedIds.length === 0 || routedIds.length !== canonical.length || guidance.length !== routedIds.length) {
    throw new Error('capability manifest and locked segmentation cannot be reconciled one-to-one for asset requirements');
  }
  const assetsBySegment = {};
  const artifactsBySegment = {};
  const identityMap = {};
  const sourceDerivativeArtifactIdsBySegment = {};
  for (let index = 0; index < routedIds.length; index += 1) {
    const sourceId = routedIds[index];
    const target = canonical[index];
    const guidanceEntry = guidance[index];
    const duration = positiveDuration(target);
    if (!duration || guidanceEntry?.segmentId !== sourceId
      || guidanceEntry.finalEditDurationSec !== duration
      || !Number.isFinite(guidanceEntry.generationDurationSec)
      || guidanceEntry.generationDurationSec + 0.001 < duration) {
      throw new Error('capability manifest and locked segmentation disagree in order or duration; do not remap asset requirements');
    }
    identityMap[sourceId] = target.id;
    assetsBySegment[target.id] = structuredClone(requirements[sourceId] ?? []);
    artifactsBySegment[target.id] = structuredClone(artifacts[sourceId] ?? []);
    if (Object.hasOwn(derivativeSelections, sourceId)) sourceDerivativeArtifactIdsBySegment[target.id] = derivativeSelections[sourceId];
  }
  return { assetsBySegment, artifactsBySegment, identityMap, sourceDerivativeArtifactIdsBySegment };
}

// Selection comes only from the verified locked capability document. An
// explicit empty list means no raw source derivatives (e.g. depth-only route).
// Legacy routes retain their prior behavior; unknown or stale IDs fail closed.
export function selectSourceDerivatives(project, segmentId, selections = {}) {
  const currentIds = new Set(currentArtifactsOf(project.artifacts ?? []).map(a => a.id));
  // Keep established media ordering; currentArtifactsOf sorts its result.
  const eligible = (project.artifacts ?? []).filter(a => currentIds.has(a.id) && a.sourceDerivation
    && a.segmentId === segmentId && a.status === 'locked' && isCurrentArtifact(a));
  if (!Object.hasOwn(selections, segmentId)) return eligible;
  const ids = selections[segmentId];
  if (!Array.isArray(ids) || ids.some(id => typeof id !== 'string') || new Set(ids).size !== ids.length) {
    throw new Error('source derivative selection must be a unique array of artifact IDs');
  }
  return ids.map(id => {
    const matches = eligible.filter(a => a.id === id);
    if (matches.length !== 1) throw new Error(`source derivative selection is not a unique current locked input: ${id}`);
    return matches[0];
  });
}

// Caller must first verifySourceDerivative against the current approved story.
// Replace only the compiler's unbound requirement placeholder, never reviewed
// media or a similarly named item of another kind/scope.
export function mergeVerifiedTimingAudioDerivative(manifest, artifact, segmentId) {
  if (artifact.assetType !== 'timing_audio_reference' || artifact.mediaKind !== 'audio'
    || artifact.segmentId !== segmentId || artifact.status !== 'locked') {
    throw new Error('verified timing audio must match the canonical segment and audio profile');
  }
  if (manifest.items.some(item => item.id === artifact.id)) throw new Error('duplicate source derivative input');
  const placeholderId = `${segmentId}-timing_audio_reference`;
  const placeholders = manifest.items.filter(item => item.id === placeholderId);
  if (placeholders.length > 1) throw new Error('ambiguous timing audio requirement placeholder');
  const placeholder = placeholders[0];
  if (placeholder && (placeholder.type !== 'timing_audio_reference' || placeholder.segmentId !== segmentId
    || placeholder.scope !== 'segment' || placeholder.status !== 'awaiting_review'
    || placeholder.sha256 !== undefined || placeholder.lockedByReviewId !== undefined)) {
    throw new Error('cannot replace a bound or mismatched timing audio requirement placeholder');
  }
  if (manifest.items.some(item => item !== placeholder && item.type === 'timing_audio_reference')) {
    throw new Error('duplicate timing audio input');
  }
  const verifiedItem = sourceDerivativeManifestItem(artifact);
  if (placeholder) manifest.items[manifest.items.indexOf(placeholder)] = verifiedItem;
  else manifest.items.push(verifiedItem);
}

async function resolveAssetSuccessorLedger(root, project, storyPlan) {
  const candidates = (project.artifacts ?? [])
    .filter(artifact => artifact.type === 'segment_contract' && artifact.status === 'locked' && isCurrentArtifact(artifact))
    .sort((left, right) => right.revision - left.revision || left.id.localeCompare(right.id));
  const matches = [];
  for (const artifact of candidates) {
    await verifyLockedArtifact(root, artifact);
    const document = await readJson(resolve(root, artifact.path));
    if (document?.kind !== 'asset_successor_resolution_ledger') continue;
    if (document.sourceStoryPlanId !== storyPlan.id || document.sourceStoryPlanSha256 !== storyPlan.sha256) continue;
    matches.push({ artifact, document });
  }
  if (matches.length === 0) return null;
  const topRevision = matches[0].artifact.revision;
  const latest = matches.filter(({ artifact }) => artifact.revision === topRevision);
  if (latest.length !== 1) throw new Error(`multiple locked asset successor ledgers have revision ${topRevision}`);

  const resolved = {};
  const targets = new Set();
  for (const mapping of latest[0].document.mappings ?? []) {
    if (mapping?.scopeChange !== false || mapping?.resolution !== 'use_successor_only') {
      throw new Error('asset successor ledger contains a scope-changing or non-final mapping');
    }
    if (typeof mapping.fromAssetId !== 'string' || typeof mapping.toAssetId !== 'string' || typeof mapping.assetType !== 'string') {
      throw new Error('asset successor ledger contains an incomplete mapping');
    }
    if (resolved[mapping.fromAssetId]) throw new Error(`asset successor ledger repeats source ${mapping.fromAssetId}`);
    if (targets.has(mapping.toAssetId)) throw new Error(`asset successor ledger repeats target ${mapping.toAssetId}`);
    const target = (project.artifacts ?? []).find(artifact => artifact.id === mapping.toAssetId && isCurrentArtifact(artifact));
    if (!target || target.status !== 'locked' || !['project_asset', 'segment_asset'].includes(target.type)) {
      throw new Error(`asset successor ledger target ${mapping.toAssetId} is missing, unlocked, or not an asset`);
    }
    resolved[mapping.fromAssetId] = mapping.toAssetId;
    targets.add(mapping.toAssetId);
  }
  return resolved;
}

export async function loadCanonicalSegments(root, project, { requireLockedSegmentation = false } = {}) {
  // v2 execution units are derived from a human-locked story and a locked
  // deterministic manifest, never from editable loose segment files.
  const routed = project.artifacts?.find(a => a.id === project.verifiedCapabilityManifestId && a.type === 'capability_manifest' && a.status === 'locked' && isCurrentArtifact(a));
  if (routed?.executionClipPlanBinding) {
    await verifyLockedArtifact(root, routed);
    const manifest = await readJson(resolve(root,routed.path));
    const story = project.artifacts.find(a => a.id === routed.storyPlanId && a.type === 'story_plan' && a.status === 'locked' && isCurrentArtifact(a));
    if (!story || story.sha256 !== routed.storyPlanSha256 || JSON.stringify(manifest.executionClipPlanBinding) !== JSON.stringify(routed.executionClipPlanBinding)) throw new Error('execution units require exact locked story and manifest bindings');
    const storyFile = await verifyLockedArtifact(root,story);
    const execution = await loadExecutionClipRouting(root,routed.executionClipPlanBinding.path,await readJson(storyFile.path),{storyPlanId:story.id,storyPlanSha256:storyFile.sha256});
    if (JSON.stringify(execution.binding) !== JSON.stringify(routed.executionClipPlanBinding)) throw new Error('execution clip routing input binding changed');
    if (execution.plan.version === 2) return execution.assessment.executionSegments;
  }
  const lockedSegmentations = (project.artifacts ?? [])
    .filter(artifact => artifact.type === 'segmentation' && artifact.status === 'locked' && isCurrentArtifact(artifact))
    .map(assertArtifact)
    .sort((left, right) => right.revision - left.revision || left.id.localeCompare(right.id));
  if (lockedSegmentations.length > 0) {
    if (lockedSegmentations.length > 1 && lockedSegmentations[0].revision === lockedSegmentations[1].revision) {
      throw new Error(`multiple locked segmentation artifacts have revision ${lockedSegmentations[0].revision}`);
    }
    await verifyLockedArtifact(root, lockedSegmentations[0]);
    const persisted = await readJson(resolve(root, lockedSegmentations[0].path));
    const segments = Array.isArray(persisted) ? persisted : persisted?.segments;
    if (!Array.isArray(segments)) throw new Error('locked segmentation artifact must contain a segments array');
    if (segments.some((segment, index) => segment.id !== `segment-${String(index + 1).padStart(3, '0')}`)) {
      return loadVerifiedStoryBoundSegments(root, project, lockedSegmentations[0]);
    }
    return segments;
  }

  if (requireLockedSegmentation) throw new Error('a locked segmentation artifact is required');

  // Loose segment files from a superseded scope are historical evidence, not
  // the current workflow-v2 segmentation. A new reviewed story may defer its
  // canonical segmentation; do not silently reconcile it against old files.
  if ((project.workflowVersion ?? 1) >= 2 && (project.artifacts ?? []).some(
    artifact => artifact.type === 'segmentation' && artifact.invalidatedByScopeRevisionId
  )) return [];

  const segmentDirectory = join(root, 'segments');
  const entries = await readdir(segmentDirectory);
  const segmentFiles = entries.filter((entry) => entry.endsWith('.json') && !entry.startsWith('._'));
  return Promise.all(segmentFiles.map((entry) => readJson(join(segmentDirectory, entry))));
}

export async function compileProjectAssetManifest(root, segmentId, options = {}) {
  root = resolve(root);
  const project = await readJson(join(root, 'project-state.json'));
  let verifiedStoryPlanId = null;
  let verifiedStoryPlan = null;
  let verifiedStoryPlanPayload = null;
  if ((project.workflowVersion ?? 1) >= 2) {
    const plans = (project.artifacts ?? [])
      .filter(artifact => artifact.type === 'story_plan' && artifact.status === 'locked' && isCurrentArtifact(artifact))
      .sort((left, right) => right.revision - left.revision || left.id.localeCompare(right.id));
    if (plans.length === 0) throw new Error('workflowVersion 2 requires a locked human-reviewed story_plan before asset compilation');
    if (plans.length > 1 && plans[0].revision === plans[1].revision) throw new Error(`multiple locked story_plan artifacts have revision ${plans[0].revision}`);
    await verifyLockedArtifact(root, plans[0]);
    verifiedStoryPlanId = plans[0].id;
    verifiedStoryPlan = plans[0];
    verifiedStoryPlanPayload = await readJson(join(root, plans[0].path));
  }
  const segments = await loadCanonicalSegments(root, project);
  // A paired cast board is not two single-character boards. Resolve the
  // separately verified, story-bound input contract before legacy capability
  // expansion can demand assets outside the approved three-image scope.
  if (verifiedStoryPlan) {
    const paired = await loadPairedFirstFrameInputContract(root, project, verifiedStoryPlan, segmentId);
    if (paired) {
      const segment = segments.find(value => value.id === segmentId);
      if (!segment) throw new Error(`segment not found: ${segmentId}`);
      return compilePairedFirstFrameManifest({ ...project,
        verifiedStoryPlanId: verifiedStoryPlan.id,
        verifiedStoryPlanPayloadSha256: verifiedStoryPlan.sha256,
        verifiedStoryPlanPayload
      }, verifiedStoryPlan, segment, paired);
    }
  }
  const resolvedCapabilityRequirements = await resolveCapabilityRequirements(root, project, segments);
  const resolvedAssetSuccessorMap = verifiedStoryPlan
    ? await resolveAssetSuccessorLedger(root, project, verifiedStoryPlan)
    : null;
  const verifiedSegmentation = (project.artifacts ?? [])
    .filter(artifact => artifact.type === 'segmentation' && artifact.status === 'locked' && isCurrentArtifact(artifact))
    .sort((left, right) => right.revision - left.revision || left.id.localeCompare(right.id))[0] ?? null;
  const segment = segments.find(({ id }) => id === segmentId);
  if (!segment) throw new Error(`segment not found: ${segmentId}`);
  const verifiedIdentityStoryStateBindings = await resolveIdentityStoryStateBindings(root, project, verifiedStoryPlanPayload, segment);
  const audioContract = (project.artifacts ?? [])
    .filter(artifact => artifact.type === 'segment_contract' && artifact.segmentId === segmentId
      && artifact.status === 'locked' && isCurrentArtifact(artifact))
    .sort((left, right) => right.revision - left.revision)[0];
  let audioReferenceArtifactId = null;
  if (audioContract) {
    await verifyLockedArtifact(root, audioContract);
    const plan = (await readJson(join(root, audioContract.path))).audioExecutionPlan;
    if (plan?.strategy === 'reference_guided') {
      audioReferenceArtifactId = plan.approvedSourceAudio?.artifactId ?? null;
      if (!audioReferenceArtifactId) throw new Error('reference_guided segment contract lacks approved audio artifact');
    }
  }
  const verifiedObservedHandoffIds = [];
  const segmentIndex = segments.indexOf(segment);
  if (requiresObservedHandoff(segment, segmentIndex)) {
    const previousId = segment.previousSegmentId;
    const matches = (project.artifacts ?? []).filter(artifact => artifact.type === 'handoff'
      && artifact.segmentId === previousId && artifact.status === 'locked' && artifact.observed === true
      && isCurrentArtifact(artifact));
    if (matches.length !== 1) throw new Error(`a unique locked observed handoff for ${previousId} is required`);
    const evidence = await verifyObservedHandoffEvidence(root, matches[0]);
    verifiedObservedHandoffIds.push(evidence.artifactId);
  }
  const compilationProject = {
    ...project,
    segments,
    verifiedObservedHandoffIds,
    verifiedStoryPlanId,
    verifiedStoryPlanPayload,
    verifiedIdentityStoryStateBindings,
    verifiedTwoAgeInputContract: verifiedStoryPlan ? await loadTwoAgeInputContract(root, project, verifiedStoryPlan, segmentId) : null,
    verifiedMultiStateInputContract: verifiedStoryPlan ? await loadMultiStateInputContract(root, project, verifiedStoryPlan, segmentId) : null,
    verifiedStoryPlanPayloadSha256: verifiedStoryPlan?.sha256 ?? null,
    verifiedSegmentationId: verifiedSegmentation?.id ?? null,
    verifiedSegmentationRevision: verifiedSegmentation?.revision ?? null,
    verifiedSegmentationSha256: verifiedSegmentation?.sha256 ?? null,
    ...(audioReferenceArtifactId ? { audioReferenceArtifactIdBySegment: { [segmentId]: audioReferenceArtifactId } } : {}),
    ...(resolvedAssetSuccessorMap ? { resolvedAssetSuccessorMap } : {}),
    ...(resolvedCapabilityRequirements ? {
      resolvedCapabilityRequirementsBySegment: resolvedCapabilityRequirements.assetsBySegment,
      resolvedCapabilityArtifactsBySegment: resolvedCapabilityRequirements.artifactsBySegment,
      capabilitySegmentIdentityMap: resolvedCapabilityRequirements.identityMap
    } : {})
  };
  await verifySourceSegmentAssetReuse(root, compilationProject, verifiedStoryPlan, verifiedStoryPlanPayload);
  await verifyGeometryAxisResolution(root, compilationProject, segment);
  const manifest = compileAssetManifest(compilationProject, segment);
  // Explicit deterministic source references inherit the exact approved source window,
  // not the image approval gate or the legacy inner-face-only proxy role.
  let derivativeSelections = resolvedCapabilityRequirements?.sourceDerivativeArtifactIdsBySegment;
  // The old local-final-mux route (story requiring source_audio_candidate) is
  // forbidden: sound is completed at generation (user rule 2026-11-11).
  if (verifiedStoryPlanPayload?.assetPlan?.some(a => a.assetType === 'source_audio_candidate' && a.decision === 'required')) {
    throw postGenerationAudioForbidden('locked story plan requires a source_audio_candidate local final mux');
  }
  const derivatives = selectSourceDerivatives(project, segmentId, derivativeSelections);
  const kinds = new Set();
  for (const artifact of derivatives) {
    if (kinds.has(artifact.mediaKind)) throw new Error('multiple current source derivatives for the same segment/media kind');
    kinds.add(artifact.mediaKind);
    await verifySourceDerivative(root, project, artifact);
    const existingIndex = manifest.items.findIndex(item => item.id === artifact.id);
    if (artifact.assetType === 'timing_audio_reference') {
      mergeVerifiedTimingAudioDerivative(manifest, artifact, segmentId);
    } else {
      if (existingIndex >= 0) throw new Error('duplicate source derivative input');
      manifest.items.push(sourceDerivativeManifestItem(artifact));
    }
  }
  const requiresAnonymousBrollControl = (segment.segmentAssetRequirements ?? [])
    .some(value => typeof value === 'string' && /^anonymous-broll-control-br00[1-4]$/.test(value));
  const hasOverlayMap = (manifest.items ?? []).some(item => item.sourceTimedGraphicOverlayMap);
  const expectedOverlayBindings = requiresAnonymousBrollControl || hasOverlayMap
    ? await resolveSourceTimedGraphicOverlayExpectedBindings(root, project, segment)
    : null;
  await verifySourceTimedGraphicOverlayMaps(root, manifest, segmentId, expectedOverlayBindings);
  const supplemental = audioContract && !segment.firstFrameAssetId ? (await readJson(join(root, audioContract.path))).supplementalMediaBindings ?? [] : [];
  const reviewedManifest = await appendPovWardrobeBindings(root, project, manifest, supplemental);
  return bindFirstFrameStateManifest(root, project, segment, reviewedManifest, { resolvedAssetSuccessorMap, axisEvidenceAssetId: options.axisEvidenceAssetId });
}

export async function runAssets(args) {
  return compileProjectAssetManifest(resolve(option(args, 'project')), option(args, 'segment'));
}
