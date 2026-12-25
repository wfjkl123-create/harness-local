import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { compileSeedance25Standard30Execution } from '../../src/services/seedance25-standard30-execution-service.js';

const repositoryRoot = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const projectRoot = resolve(repositoryRoot, 'tests/fixtures/project-snapshots/seven-level-buckle-depth-remake-001');
const unitPath = resolve(projectRoot, 'planning/execution-units/seedance25-standard30-030-060-v1.json');
const verifiedUnitPath = resolve(projectRoot, 'planning/execution-units/seedance25-standard30-030-060-v2.json');
const speakerTurnFixedUnitPath = resolve(projectRoot, 'planning/execution-units/seedance25-standard30-030-060-v3.json');

async function candidate() {
  return JSON.parse(await readFile(unitPath, 'utf8'));
}

async function verifiedCandidate() {
  return JSON.parse(await readFile(verifiedUnitPath, 'utf8'));
}

async function speakerTurnFixedCandidate() {
  return JSON.parse(await readFile(speakerTurnFixedUnitPath, 'utf8'));
}

test('compiles the clean verified source 30–60 unit without reusing legacy segment-005', async () => {
  const result = await compileSeedance25Standard30Execution(projectRoot, await verifiedCandidate());
  assert.equal(result.kind, 'seedance25_standard30_execution_package');
  assert.equal(result.duration, 30);
  assert.equal(result.editorialDuration, 30);
  assert.equal(result.ratio, '16:9');
  assert.equal(result.resolution, '480p');
  assert.equal(result.generateAudio, true);
  assert.deepEqual(result.imageInputs.map(item => item.id).length, 9);
  assert.deepEqual(result.videoInputs.map(item => item.id), ['depth-reference-030-060-v1']);
  assert.deepEqual(result.audioInputs.map(item => item.id), ['music-aug19-30-60-v1']);
  assert.equal(result.mediaBindings.length, 11);
  assert.match(result.executionPrompt, /@图1只负责/u);
  assert.match(result.executionPrompt, /@视频1全片只负责/u);
  assert.match(result.executionPrompt, /@音频1全片只作为/u);
  assert.doesNotMatch(result.executionPrompt, /@图1=|@视频1=|@音频1=|【参考素材｜本次实际上传】/u);
  assert.equal(result.status, 'draft_pending_package_registration');
  assert.equal(result.submissionBlockers.some(item => /Gate 3 lock/.test(item)), false);
  assert.equal(result.canvasPreparationAllowed, false);
  assert.equal(result.paidGenerationSubmitted, false);
});

test('rejects the legacy v1 prompt containing platform metadata instead of weakening execution lint', async () => {
  await assert.rejects(compileSeedance25Standard30Execution(projectRoot, await candidate()), /PLATFORM_NAME_IN_EXECUTION_PROMPT/);
});

test('rejects a legacy 60–75 segment identifier in the 30–60 source coverage', async () => {
  const raw = await candidate();
  raw.sourceCoverage.canonicalSourceSegments[1].segmentId = 'segment-005';
  await assert.rejects(
    () => compileSeedance25Standard30Execution(projectRoot, raw),
    /segmentId must be segment-004/
  );
});

test('uses an exact passing dual-source report for the current prompt before package registration', async () => {
  const result = await compileSeedance25Standard30Execution(projectRoot, await verifiedCandidate());
  assert.equal(result.status, 'draft_pending_package_registration');
  assert.deepEqual(result.compiledFrom.dualSourceVerification, {
    path: 'reviews/seedance25-standard30-030-060-v2/dual-source-v2.json',
    sha256: '9e0b80aa94d697164b3320a6734bad89224482a9c919319a68babcaf305a1beb'
  });
  assert.equal(result.submissionBlockers.some(item => /dual-source/.test(item)), false);
  assert.equal(result.canvasPreparationAllowed, false);
  assert.equal(result.paidGenerationSubmitted, false);
});

test('rejects a dual-source report that does not bind the current prompt', async () => {
  const raw = await verifiedCandidate();
  raw.prompt.dualSourceVerification = 'reviews/seedance25-standard30-030-060-v1/dual-source-v1.json';
  await assert.rejects(
    () => compileSeedance25Standard30Execution(projectRoot, raw),
    /dual-source verification must pass and bind the exact current prompt path and SHA/
  );
});

test('compiles the v3 Chinese turn-taking correction without changing the locked 30-second media contract', async () => {
  const result = await compileSeedance25Standard30Execution(projectRoot, await speakerTurnFixedCandidate());
  assert.equal(result.status, 'draft_pending_package_registration');
  assert.match(result.executionPrompt, /任一时刻只允许一名指定说话人开口/u);
  assert.doesNotMatch(result.executionPrompt, /本段只让一个人开口/u);
  assert.deepEqual(result.imageInputs.map(item => item.id).length, 9);
  assert.deepEqual(result.videoInputs.map(item => item.id), ['depth-reference-030-060-v1']);
  assert.deepEqual(result.audioInputs.map(item => item.id), ['music-aug19-30-60-v1']);
});

test('realism v2 standard30 refuses units without a locked audio strategy and canonical Prompt source', async () => {
  const root = await mkdtemp(join(tmpdir(), 'standard30-v2-'));
  try {
    const state = JSON.parse(await readFile(resolve(projectRoot, 'project-state.json'), 'utf8'));
    state.realismContractsVersion = 2;
    state.realismContractsWriteMode = 'enabled';
    await writeFile(join(root, 'project-state.json'), `${JSON.stringify(state, null, 2)}\n`);
    const raw = await candidate();
    await assert.rejects(
      () => compileSeedance25Standard30Execution(root, raw),
      /require audioExecutionPlan/
    );
    raw.audioExecutionPlan = {
      kind: 'audio_execution_plan_v1', version: 1, strategy: 'native_generate',
      generateAudio: true, enableSound: true, syncAuthority: 'current_director_ir',
      promptPolicy: { allowedAudibleFacts: ['current approved dialogue'], prohibitedClaims: ['source audio is preserved'] },
      remux: { required: false, mode: 'none', verifyElementaryStreamSha: false },
      rationale: 'current surface is allowed to generate this unit audio'
    };
    raw.mediaBinding.audioCount = 0;
    await assert.rejects(
      () => compileSeedance25Standard30Execution(root, raw),
      /current locked Seedance prompt artifact/
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
