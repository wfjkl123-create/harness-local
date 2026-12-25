import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { buildSourceFactAnalysis } from '../../src/domain/source-fact-analysis.js';
import { currentArtifactsOf } from '../../src/domain/current-artifact.js';
import { repairLegacySourceFactLineage } from '../../src/services/legacy-source-fact-lineage-repair-service.js';
import { readJson, writeJsonAtomic } from '../../src/storage/json-store.js';
import { sha256File } from '../../src/storage/checksum.js';

const sourceSha = 'a'.repeat(64);

function typedAnalysis() {
  return buildSourceFactAnalysis({
    projectId: 'LINEAGE-1',
    referenceVideo: { artifactId: 'source-video', artifactRevision: 1, artifactSha256: sourceSha },
    durationSec: 2,
    samplingStrategy: {
      version: 'adaptive-source-sampling-v1',
      normal: { mode: 'uniform_low_frequency', targetFps: 1 },
      strongAction: { mode: 'dense_action_sampling', targetFps: 4 }
    },
    timeline: [{
      rowId: 'row-001', startSec: 0, endSec: 2, samplingClass: 'normal', samplingReason: 'steady source evidence', targetFps: 1,
      sampleTimesSec: [0, 1], observedFacts: [{ statement: '人物位于画面中央', modality: 'visual', evidenceTimesSec: [0] }], interpretation: [], uncertainties: []
    }]
  }, { revision: 1, createdAt: '2026-09-07T00:00:00.000Z' });
}

async function lockedReview(root, artifactId, artifactSha256, id) {
  await writeJsonAtomic(join(root, 'reviews', `${id}.json`), {
    id, artifactId, decision: 'approved', note: 'machine validated', correction: null,
    createdAt: '2026-09-07T00:00:00.000Z', actor: 'system', autoLocked: true,
    artifactSha256, submittedArtifactSha256: artifactSha256
  });
}

async function fixture() {
  const root = await mkdtemp(join(tmpdir(), 'legacy-source-fact-lineage-'));
  const typed = typedAnalysis();
  const typedPath = 'planning/source-facts/source-facts-v1.json';
  const legacyPath = 'planning/legacy-source-facts.json';
  await writeJsonAtomic(join(root, typedPath), typed);
  await writeJsonAtomic(join(root, legacyPath), {
    schemaVersion: 1,
    id: 'legacy-source-facts',
    kind: 'source_fact_analysis',
    sourceAuthority: { artifactId: 'source-video', sha256: sourceSha, range: [0, 2] }
  });
  const typedSha = await sha256File(join(root, typedPath));
  const legacySha = await sha256File(join(root, legacyPath));
  await lockedReview(root, typed.id, typedSha, 'typed-review');
  await lockedReview(root, 'legacy-source-facts', legacySha, 'legacy-review');
  await writeJsonAtomic(join(root, 'project-state.json'), {
    projectId: 'LINEAGE-1', workflowVersion: 2, phase: 'story_plan_review', activeSegmentId: null, blockedReason: null,
    updatedAt: '2026-09-07T00:00:00.000Z', artifacts: [
      { id: 'legacy-source-facts', type: 'source_fact_analysis', revision: 1, status: 'locked', path: legacyPath, sha256: legacySha, lockedByReviewId: 'legacy-review' },
      { id: typed.id, type: 'source_fact_analysis', revision: 1, status: 'locked', path: typedPath, sha256: typedSha, lockedByReviewId: 'typed-review' }
    ]
  });
  return { root, typed };
}

test('retires a matching retired source-fact envelope behind its typed successor with evidence', async () => {
  const { root, typed } = await fixture();
  const result = await repairLegacySourceFactLineage(root, {
    successorArtifactId: typed.id,
    legacyArtifactId: 'legacy-source-facts',
    note: 'replace a retired source fact envelope with the typed analysis'
  });
  assert.equal(result.currentSourceFactArtifactId, typed.id);
  const state = await readJson(join(root, 'project-state.json'));
  const successor = state.artifacts.find(item => item.id === typed.id);
  assert.equal(successor.supersedesArtifactId, 'legacy-source-facts');
  assert.deepEqual(
    currentArtifactsOf(state.artifacts, item => item.type === 'source_fact_analysis' && item.status === 'locked').map(item => item.id),
    [typed.id]
  );
  const evidence = await readJson(join(root, result.evidencePath));
  assert.equal(evidence.typedSuccessor.id, typed.id);
  assert.equal(evidence.afterCurrentArtifactIds[0], typed.id);
});

test('refuses to retire a legacy source fact whose authority does not exactly match the typed successor', async () => {
  const { root, typed } = await fixture();
  const legacyPath = join(root, 'planning', 'legacy-source-facts.json');
  const legacy = await readJson(legacyPath);
  legacy.sourceAuthority.range = [0, 1];
  await writeJsonAtomic(legacyPath, legacy);
  const state = await readJson(join(root, 'project-state.json'));
  const legacyArtifact = state.artifacts.find(item => item.id === 'legacy-source-facts');
  legacyArtifact.sha256 = await sha256File(legacyPath);
  await lockedReview(root, legacyArtifact.id, legacyArtifact.sha256, 'legacy-review');
  await writeJsonAtomic(join(root, 'project-state.json'), state);
  await assert.rejects(
    repairLegacySourceFactLineage(root, {
      successorArtifactId: typed.id,
      legacyArtifactId: 'legacy-source-facts',
      note: 'must not merge mismatched source authority'
    }),
    /does not exactly match/
  );
});
