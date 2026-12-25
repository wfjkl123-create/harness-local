import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { sha256File } from '../../src/storage/checksum.js';
import { buildSourceFactAnalysis } from '../../src/domain/source-fact-analysis.js';
import { compileKocGate3Packages } from '../../src/services/koc-gate3-package-service.js';

async function fixture() {
  const root = await mkdtemp(join(tmpdir(), 'koc-gate3-package-'));
  await mkdir(join(root, 'assets'), { recursive: true });
  await mkdir(join(root, 'work'), { recursive: true });
  await mkdir(join(root, 'planning', 'source-facts'), { recursive: true });
  await mkdir(join(root, 'prompts', 'koc'), { recursive: true });
  const identityPath = join(root, 'assets', 'identity.png');
  const controlPath = join(root, 'work', 'control.mp4');
  await writeFile(identityPath, 'identity');
  await writeFile(controlPath, 'control');
  const identitySha = await sha256File(identityPath);
  const controlSha = await sha256File(controlPath);
  const sourceSha = 'a'.repeat(64);
  const sourceFact = buildSourceFactAnalysis({
    projectId: 'koc-gate3-test',
    referenceVideo: { artifactId: 'source-video', artifactRevision: 1, artifactSha256: sourceSha },
    durationSec: 5,
    samplingStrategy: {
      version: 'adaptive-source-sampling-v1',
      normal: { mode: 'uniform_low_frequency', targetFps: 1 },
      strongAction: { mode: 'dense_action_sampling', targetFps: 4 }
    },
    timeline: [{
      rowId: 'SRC-AR-001', startSec: 0, endSec: 5, samplingClass: 'normal', targetFps: 1,
      samplingReason: 'single source-controlled speaking range', sampleTimesSec: [0, 1, 2, 3, 4],
      observedFacts: [{ statement: 'A visible source host speaks.', modality: 'visual', evidenceTimesSec: [0] }],
      interpretation: ['KOC identity replacement only.'], uncertainties: []
    }]
  }, { revision: 1, createdAt: '2026-09-07T00:00:00.000Z' });
  const sourceFactPath = join(root, 'planning', 'source-facts', `${sourceFact.id}.json`);
  await writeFile(sourceFactPath, `${JSON.stringify(sourceFact, null, 2)}\n`);
  const plan = {
    schemaVersion: 1, kind: 'koc_remake_plan', projectId: 'koc-gate3-test',
    sourceVideo: { id: 'source-video', sha256: sourceSha, mediaKind: 'video', durationSec: 5 },
    identityReference: { id: 'identity-v1', sha256: identitySha, mediaKind: 'image' },
    firstFramePolicy: 'none', firstFrameSegmentIds: [], preparationBarrier: { status: 'PASS' },
    execution: { lanes: [{
      segmentId: 'AR001', sourceRange: { startSec: 0, endSec: 5 },
      mediaBindings: [
        { role: 'koc_aroll_control', id: 'AR001-koc-control', sha256: controlSha, mediaKind: 'video' },
        { role: 'character_reference', id: 'identity-v1', sha256: identitySha, mediaKind: 'image' }
      ]
    }] }
  };
  await writeFile(join(root, 'planning', 'plan.json'), `${JSON.stringify(plan, null, 2)}\n`);
  await writeFile(join(root, 'prompts', 'koc', 'AR001-source.txt'), [
    '@素材[identity-v1]只控制新脸身份。',
    '@素材[AR001-koc-control]只控制原始动作和嵌入原声。',
    '0–2秒：主角继续原有动作。2–3秒：当原有停顿出现，视线移开，手指停住。3–5秒：她选择继续，衣料反馈，最后保持原片末态。'
  ].join('\n'));
  const state = {
    projectId: 'koc-gate3-test', artifacts: [
      { id: sourceFact.id, type: 'source_fact_analysis', revision: 1, status: 'locked', path: `planning/source-facts/${sourceFact.id}.json`, sha256: await sha256File(sourceFactPath) },
      { id: 'identity-v1', type: 'project_asset', revision: 1, status: 'locked', path: 'assets/identity.png', sha256: identitySha }
    ]
  };
  await writeFile(join(root, 'project-state.json'), `${JSON.stringify(state, null, 2)}\n`);
  const input = {
    schemaVersion: 1, kind: 'koc_gate3_package_job', projectId: 'koc-gate3-test',
    planPath: 'planning/plan.json', outputDirectory: 'prompts/koc/out',
    lanes: [{ segmentId: 'AR001', sourcePromptPath: 'prompts/koc/AR001-source.txt', controlVideoPath: 'work/control.mp4' }]
  };
  return { root, input };
}

test('compiles exact no-first-frame KOC Gate 3 candidates without a canvas or paid generation', async () => {
  const { root, input } = await fixture();
  const result = await compileKocGate3Packages(root, input, {
    verifyLockedArtifact: async (projectRoot, artifact) => ({ path: join(projectRoot, artifact.path), sha256: artifact.sha256 })
  });
  assert.equal(result.status, 'PREPARED_FOR_INDEPENDENT_GATE3_REVIEW');
  assert.equal(result.assistantMaySubmitPaidGeneration, false);
  const candidatePath = join(root, result.results[0].packagePath);
  const candidate = JSON.parse(await readFile(candidatePath, 'utf8'));
  assert.equal(candidate.firstFramePolicy, 'none');
  assert.equal(candidate.input.generateAudio, true);
  assert.deepEqual(candidate.input.audioInputs, []);
  assert.match(candidate.input.prompt, /@图1/);
  assert.match(candidate.input.prompt, /@视频1/);
  assert.doesNotMatch(candidate.input.prompt, /@素材\[/);
  assert.equal(candidate.fingerprint.generationContract.status, 'PENDING_GATE4_LIVE_READBACK');
});

test('records the reviewed current Mini route when the Gate 3 job explicitly selects it', async () => {
  const { root, input } = await fixture();
  input.outputDirectory = 'prompts/koc/out-mini';
  input.generationModel = 'Seedance 2.0 Mini';
  const result = await compileKocGate3Packages(root, input, {
    verifyLockedArtifact: async (projectRoot, artifact) => ({ path: join(projectRoot, artifact.path), sha256: artifact.sha256 })
  });
  const candidate = JSON.parse(await readFile(join(root, result.results[0].packagePath), 'utf8'));
  assert.equal(candidate.fingerprint.generationContract.model, 'Seedance 2.0 Mini');
});
