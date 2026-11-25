import { readdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { assertProjectState } from '../domain/project-state.js';
import { assertSourceFactAnalysis } from '../domain/source-fact-analysis.js';
import { assertStoryPlan } from '../domain/story-plan.js';
import { assertSourceComparatorAudit, buildSourceComparatorAudit } from '../domain/source-comparator-audit.js';
import { currentArtifactOf } from '../domain/current-artifact.js';
import { readJson, writeJsonAtomic } from '../storage/json-store.js';
import { withProjectLock } from '../storage/project-lock.js';
import { inspectArtifactFile, verifyArtifactFile, verifyLockedArtifact } from './artifact-file-service.js';

async function verifySourceEvidenceFiles(root, analysis) {
  for (const row of analysis.timeline) {
    for (const fact of row.observedFacts) {
      if (!fact.evidenceSource) continue;
      const file = await inspectArtifactFile(root, fact.evidenceSource.path);
      if (file.sha256 !== fact.evidenceSource.sha256) throw new Error('source fact evidence file SHA mismatch: ' + fact.evidenceSource.path);
    }
  }
}

export function sourceComparatorAuditDirectory(root) {
  return join(resolve(root), 'planning', 'source-comparator-audits');
}

async function existingAudits(root) {
  const directory = sourceComparatorAuditDirectory(root);
  const entries = await readdir(directory, { withFileTypes: true }).catch(error => {
    if (error.code === 'ENOENT') return [];
    throw error;
  });
  return Promise.all(entries.filter(entry => entry.isFile() && entry.name.endsWith('.json') && !entry.name.startsWith('._')).sort((a, b) => a.name.localeCompare(b.name)).map(async entry => {
    const audit = assertSourceComparatorAudit(await readJson(join(directory, entry.name)));
    if (entry.name !== `${audit.id}.json`) throw new Error(`source comparator audit filename does not match id: ${entry.name}`);
    return { audit, name: entry.name };
  }));
}

function chooseArtifact(state, type, requestedId, allowedStatuses) {
  const artifact = currentArtifactOf(state.artifacts, candidate => candidate.type === type
    && allowedStatuses.includes(candidate.status)
    && (requestedId === undefined || candidate.id === requestedId));
  if (!artifact) throw new Error(`source comparator requires exactly one current ${allowedStatuses.join('/')} ${type}, found 0`);
  return artifact;
}

async function resolveInputs(root, request, options) {
  if (options.requireProjectBinding === false
    && ((request.sourceAnalysis && request.sourceAnalysisBinding) || request.sources) && request.storyPlan && request.storyPlanBinding) return request;
  const state = assertProjectState(await readJson(join(root, 'project-state.json')));
  const storyArtifact = chooseArtifact(state, 'story_plan', request.storyPlanId ?? request.storyPlanBinding?.artifactId, ['draft', 'awaiting_review']);
  const storyFile = await verifyArtifactFile(root, storyArtifact);
  const storyPlan = assertStoryPlan(await readJson(storyFile.path));
  const storyPlanBinding = { artifactId: storyArtifact.id, artifactRevision: storyArtifact.revision, artifactSha256: storyFile.sha256 };
  if (storyPlan.projectId !== state.projectId) throw new Error('story plan must belong to current project');
  if (storyPlan.sourceFactContract?.perSourceContracts) {
    if (request.sourceAnalysisId) throw new Error('multi-source audit resolves every source; do not select only one analysis');
    const sources = [];
    for (const contract of storyPlan.sourceFactContract.perSourceContracts) {
      const ref = contract.referenceVideo;
      const reference = currentArtifactOf(state.artifacts, a => a.type === 'reference_video' && a.status === 'locked' && a.id === ref.artifactId && a.revision === ref.artifactRevision && a.sha256 === ref.artifactSha256);
      if (!reference) throw new Error('multi-source audit requires exact locked reference revision/SHA for every source');
      await verifyLockedArtifact(root, reference);
      const sourceArtifact = currentArtifactOf(state.artifacts, a => a.type === 'source_fact_analysis' && a.status === 'locked' && a.sourceVideoId === ref.artifactId && a.sourceVideoRevision === ref.artifactRevision && a.sourceVideoSha256 === ref.artifactSha256);
      if (!sourceArtifact) throw new Error('multi-source audit missing locked source analysis: ' + ref.artifactId);
      const file = await verifyLockedArtifact(root, sourceArtifact);
      const sourceAnalysis = assertSourceFactAnalysis(await readJson(file.path));
      await verifySourceEvidenceFiles(root, sourceAnalysis);
      sources.push({ sourceAnalysis, sourceAnalysisBinding: { artifactId: sourceArtifact.id, artifactRevision: sourceArtifact.revision, artifactSha256: file.sha256 } });
    }
    return { sources, storyPlan, storyPlanBinding };
  }
  const sourceArtifact = chooseArtifact(state, 'source_fact_analysis', request.sourceAnalysisId ?? request.sourceAnalysisBinding?.artifactId, ['locked']);
  const sourceFile = await verifyLockedArtifact(root, sourceArtifact);
  const sourceAnalysis = assertSourceFactAnalysis(await readJson(sourceFile.path));
  await verifySourceEvidenceFiles(root, sourceAnalysis);
  if (sourceAnalysis.projectId !== state.projectId) throw new Error('source analysis must belong to current project');
  return {
    sourceAnalysis,
    storyPlan,
    sourceAnalysisBinding: { artifactId: sourceArtifact.id, artifactRevision: sourceArtifact.revision, artifactSha256: sourceFile.sha256 },
    storyPlanBinding: { artifactId: storyArtifact.id, artifactRevision: storyArtifact.revision, artifactSha256: storyFile.sha256 }
  };
}

function timestamp(now) {
  const value = now();
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) throw new TypeError('now must produce a valid date');
  return date.toISOString();
}

export async function persistSourceComparatorAudit(root, request = {}, options = {}) {
  root = resolve(root);
  const input = await resolveInputs(root, request, options);
  const candidate = buildSourceComparatorAudit(input, { createdAt: timestamp(options.now ?? (() => new Date())) });
  return withProjectLock(root, async () => {
    const existing = await existingAudits(root);
    const reusable = existing.find(item => item.audit.inputFingerprintSha256 === candidate.inputFingerprintSha256);
    if (reusable) return { audit: reusable.audit, path: `planning/source-comparator-audits/${reusable.name}`, reused: true };
    const path = `planning/source-comparator-audits/${candidate.id}.json`;
    await (options.write ?? writeJsonAtomic)(join(root, path), candidate);
    return { audit: candidate, path, reused: false };
  });
}

export async function requirePassingSourceComparatorAudit(root, storyPlanArtifact) {
  root = resolve(root);
  const storyFile = await verifyArtifactFile(root, storyPlanArtifact);
  const state = assertProjectState(await readJson(join(root, 'project-state.json')));
  const audits = await existingAudits(root);
  const actualStoryPlan = assertStoryPlan(await readJson(storyFile.path));
  const storyMatches = audits.filter(item => item.audit.storyPlanBinding.artifactId === storyPlanArtifact.id
    && item.audit.storyPlanBinding.artifactRevision === storyPlanArtifact.revision
    && item.audit.storyPlanBinding.artifactSha256 === storyFile.sha256);
  const matches = [];
  for (const item of storyMatches) {
    const expectsMultiSource = actualStoryPlan.sourceFactContract?.perSourceContracts !== undefined || actualStoryPlan.sourceFactContract?.sourceVideoIds?.length > 1;
    if (expectsMultiSource !== (item.audit.schemaVersion === 2)) continue;
    const bindings = item.audit.sourceAnalysisBindings ?? [item.audit.sourceAnalysisBinding];
    let complete = true;
    const actualSources = [];
    if (item.audit.schemaVersion === 2 && bindings.length !== actualStoryPlan.sourceFactContract?.perSourceContracts?.length) continue;
    for (const [index, binding] of bindings.entries()) {
      const sourceArtifact = currentArtifactOf(state.artifacts, artifact => artifact.type === 'source_fact_analysis' && artifact.status === 'locked' && artifact.id === binding.artifactId && artifact.revision === binding.artifactRevision && artifact.sha256 === binding.artifactSha256);
      if (!sourceArtifact) { complete = false; break; }
      const sourceFile = await verifyLockedArtifact(root, sourceArtifact);
      if (item.audit.schemaVersion === 2) {
        const source = assertSourceFactAnalysis(await readJson(sourceFile.path));
        await verifySourceEvidenceFiles(root, source);
        const ref = item.audit.sourceVideoBindings[index];
        const child = actualStoryPlan.sourceFactContract.perSourceContracts[index];
        if (JSON.stringify(ref) !== JSON.stringify(child.referenceVideo) || JSON.stringify(item.audit.sourceRanges[index]) !== JSON.stringify(child.sourceRange) || source.contentFingerprintSha256 !== item.audit.sourceContentFingerprints[index]) { complete = false; break; }
        actualSources.push({ sourceAnalysis: source, sourceAnalysisBinding: binding });
        const sourceRef = currentArtifactOf(state.artifacts, a => a.type === 'reference_video' && a.status === 'locked' && a.id === ref.artifactId && a.revision === ref.artifactRevision && a.sha256 === ref.artifactSha256);
        if (!sourceRef || JSON.stringify(source.referenceVideo) !== JSON.stringify(ref) || JSON.stringify(source.sourceRange) !== JSON.stringify(item.audit.sourceRanges[index])) { complete = false; break; }
        await verifyLockedArtifact(root, sourceRef);
      }
    }
    if (complete && item.audit.schemaVersion === 2) {
      const rebuilt = buildSourceComparatorAudit({ sources: actualSources, storyPlan: actualStoryPlan, storyPlanBinding: item.audit.storyPlanBinding }, { createdAt: item.audit.createdAt });
      complete = rebuilt.inputFingerprintSha256 === item.audit.inputFingerprintSha256 && rebuilt.decision === item.audit.decision && JSON.stringify(rebuilt.differences) === JSON.stringify(item.audit.differences);
    }
    if (complete) matches.push(item);
  }
  if (matches.length !== 1) throw new Error(`Gate 2 requires exactly one source comparator audit for the current story plan fingerprint, found ${matches.length}`);
  if (matches[0].audit.decision !== 'PASS' || matches[0].audit.gateEffect !== 'GATE_2_ELIGIBLE') {
    throw new Error(`Gate 2 blocked by source comparator audit ${matches[0].audit.id}`);
  }
  return matches[0].audit;
}
