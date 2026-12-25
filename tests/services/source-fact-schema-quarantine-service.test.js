import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { initializeProject } from '../../src/services/project-service.js';
import { registerArtifact } from '../../src/services/intake-service.js';
import { autoLockArtifact } from '../../src/services/review-service.js';
import { buildSourceFactAnalysis } from '../../src/domain/source-fact-analysis.js';
import { quarantineSourceFactSchema, isQuarantinedSourceFactFile } from '../../src/services/source-fact-schema-quarantine-service.js';
import { persistSourceFactAnalysis } from '../../src/services/source-fact-analysis-service.js';

function validInput() {
  return {
    projectId: 'SOURCE-FACT-1',
    referenceVideo: {
      artifactId: 'reference-video-001',
      artifactRevision: 3,
      artifactSha256: 'a'.repeat(64)
    },
    durationSec: 4,
    samplingStrategy: {
      version: 'adaptive-source-sampling-v1',
      normal: { mode: 'uniform_low_frequency', targetFps: 1 },
      strongAction: { mode: 'dense_action_sampling', targetFps: 4 }
    },
    timeline: [
      {
        rowId: 'row-001', startSec: 0, endSec: 2, samplingClass: 'normal',
        samplingReason: '人物站立并说话，身体位移缓慢', targetFps: 1, sampleTimesSec: [0, 1],
        observedFacts: [{ statement: '人物位于画面中央', modality: 'visual', evidenceTimesSec: [0] }],
        interpretation: ['人物可能在介绍产品'], uncertainties: ['手部被遮挡']
      },
      {
        rowId: 'row-002', startSec: 2, endSec: 3, samplingClass: 'strong_action',
        samplingReason: '双手快速拉伸产品', targetFps: 4, sampleTimesSec: [2, 2.25, 2.5, 2.75],
        observedFacts: [{ statement: '双手接触产品两侧', modality: 'visual', evidenceTimesSec: [2.25] }],
        interpretation: ['可能是在展示弹性'], uncertainties: []
      },
      {
        rowId: 'row-003', startSec: 3, endSec: 4, samplingClass: 'normal',
        samplingReason: '动作完成后姿态稳定', targetFps: 1, sampleTimesSec: [3],
        observedFacts: [{ statement: '产品保持展开', modality: 'visual', evidenceTimesSec: [3] }],
        interpretation: [], uncertainties: []
      }
    ]
  };
}


async function fixture() {
  const root = await mkdtemp(join(tmpdir(), 'source-fact-quarantine-'));
  await initializeProject(root, { projectId: 'SOURCE-FACT-1' });
  await mkdir(join(root, 'planning/source-facts'), { recursive: true });
  const current = buildSourceFactAnalysis(validInput(), { revision: 3, createdAt: '2026-10-01T00:00:00Z' });
  const path = `planning/source-facts/${current.id}.json`;
  await writeFile(join(root, path), JSON.stringify(current));
  await registerArtifact(root, { id: current.id, type: 'source_fact_analysis', sourceVideoId: 'reference-video-001', revision: 3, status: 'draft', path });
  await autoLockArtifact(root, current.id, 'test canonical validated');
  const badPath = 'planning/source-facts/bad-old.json';
  await writeFile(join(root, badPath), JSON.stringify({ id: 'bad-old', kind: 'invalid' }));
  await registerArtifact(root, { id: 'bad-old', type: 'source_fact_analysis', sourceVideoId: 'reference-video-001', revision: 2, status: 'draft', path: badPath });
  return { root, current, badPath };
}

test('proven old schema failure is retained while canonical scan recovers', async () => {
  const { root, current, badPath } = await fixture();
  const before = await readFile(join(root, badPath));
  await quarantineSourceFactSchema(root, 'bad-old');
  assert.equal(await isQuarantinedSourceFactFile(root, badPath), true);
  const result = await persistSourceFactAnalysis(root, validInput(), { requireProjectBinding: false, publishArtifact: false });
  assert.equal(result.analysis.id, current.id);
  assert.deepEqual(await readFile(join(root, badPath)), before);
});

test('unknown bad file remains a hard scan failure', async () => {
  const { root } = await fixture();
  await quarantineSourceFactSchema(root, 'bad-old');
  await writeFile(join(root, 'planning/source-facts/unknown.json'), '{}');
  await assert.rejects(persistSourceFactAnalysis(root, validInput(), { requireProjectBinding: false, publishArtifact: false }), /schemaVersion/);
});

test('highest current bad candidate cannot be quarantined', async () => {
  const { root } = await fixture();
  const path = 'planning/source-facts/bad-current.json';
  await writeFile(join(root, path), '{}');
  await registerArtifact(root, { id: 'bad-current', type: 'source_fact_analysis', sourceVideoId: 'reference-video-001', revision: 4, status: 'draft', path });
  await assert.rejects(quarantineSourceFactSchema(root, 'bad-current'), /highest current/);
  await autoLockArtifact(root, 'bad-current', 'test invalid current record');
  await assert.rejects(quarantineSourceFactSchema(root, 'bad-current'), /highest current/);
  await assert.rejects(quarantineSourceFactSchema(root, 'bad-old'), /higher valid canonical/);
});

test('valid current and valid historical documents cannot be quarantined', async () => {
  const { root, current } = await fixture();
  await assert.rejects(quarantineSourceFactSchema(root, current.id), /highest current/);
  const old = buildSourceFactAnalysis(validInput(), { revision: 1, createdAt: '2026-10-01T00:00:00Z' });
  const path = `planning/source-facts/${old.id}.json`;
  await writeFile(join(root, path), JSON.stringify(old));
  await registerArtifact(root, { id: old.id, type: 'source_fact_analysis', sourceVideoId: 'reference-video-001', revision: 1, status: 'draft', path });
  await assert.rejects(quarantineSourceFactSchema(root, old.id), /valid source fact documents/);
});

test('changed quarantined bytes remain a hard failure', async () => {
  const { root, badPath } = await fixture();
  await quarantineSourceFactSchema(root, 'bad-old');
  await writeFile(join(root, badPath), '{"changed":true}');
  await assert.rejects(persistSourceFactAnalysis(root, validInput(), { requireProjectBinding: false, publishArtifact: false }), /SHA changed/);
});

test('existing quarantine remains provable after both artifacts leave the current scope', async () => {
  const { root, badPath } = await fixture();
  await quarantineSourceFactSchema(root, 'bad-old');
  const statePath = join(root, 'project-state.json');
  const state = JSON.parse(await readFile(statePath, 'utf8'));
  for (const artifact of state.artifacts.filter(a => a.type === 'source_fact_analysis')) {
    artifact.invalidatedByScopeRevisionId = 'direction-revision-2';
  }
  await writeFile(statePath, JSON.stringify(state));
  assert.equal(await isQuarantinedSourceFactFile(root, badPath), true);
  const input = validInput();
  input.timeline[0].interpretation = ['new direction facts'];
  const result = await persistSourceFactAnalysis(root, input, { requireProjectBinding: false, publishArtifact: false });
  assert.equal(result.analysis.revision, 4);
  await assert.rejects(quarantineSourceFactSchema(root, 'bad-old'), /highest current/);
  const canonical = state.artifacts.find(a => a.revision === 3);
  canonical.invalidatedByScopeRevisionId = 'different-scope';
  await writeFile(statePath, JSON.stringify(state));
  await assert.rejects(isQuarantinedSourceFactFile(root, badPath), /highest current/);
});

test('new analysis reserves registered revisions outside the index directory', async () => {
  const { root } = await fixture();
  const current = buildSourceFactAnalysis(validInput(), { revision: 5, createdAt: '2026-10-01T00:00:00Z' });
  const path = `planning/${current.id}.json`;
  await writeFile(join(root, path), JSON.stringify(current));
  await registerArtifact(root, { id: current.id, type: 'source_fact_analysis', sourceVideoId: 'reference-video-001', revision: 5, status: 'draft', path });
  await autoLockArtifact(root, current.id, 'test canonical outside index');
  await quarantineSourceFactSchema(root, 'bad-old');
  const input = validInput();
  input.timeline[0].interpretation = ['a distinct new analysis'];
  const result = await persistSourceFactAnalysis(root, input, { requireProjectBinding: false, publishArtifact: false });
  assert.equal(result.analysis.revision, 6);
});
