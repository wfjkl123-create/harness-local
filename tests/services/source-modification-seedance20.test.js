import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile, copyFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildLibTvVideoPlan, verifyPreparedLibTvNode } from '../../src/services/libtv-video-generation-service.js';
import {
  compileSourceModificationExecution, inspectSourceModificationExecutionPackage,
  SOURCE_MODIFICATION_DEFAULT_MODEL, sourceModificationPackageModel
} from '../../src/services/source-modification-execution-service.js';
import { buildSourceModificationCanvasBatch } from '../../src/services/source-modification-canvas-batch-service.js';
import { runCompileSourceModification } from '../../src/commands/compile-source-modification.js';
import { sha256Text } from '../../src/storage/checksum.js';

const repositoryRoot = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const sourceProject = resolve(repositoryRoot, 'tests/fixtures/project-snapshots/mom-bra-first34-koc-remake-001');
const projectUuid = '1a3e7c6005284919bca812296f7c22b7';
const unitId = 'segment-002-unit-001-mask-v1';
const nodeName = 'mom-bra-s002-001-sd20';

// Reuse the real reviewed prompt, source facts and segment contract; replace
// large media with small placeholder bytes locked under synthetic reviews.
async function fixture(mutateUnit = unit => unit) {
  const root = await mkdtemp(join(tmpdir(), 'source-mod-sd20-'));
  const sourceState = JSON.parse(await readFile(join(sourceProject, 'project-state.json'), 'utf8'));
  const unit = JSON.parse(await readFile(join(sourceProject, `planning/execution-units/${unitId}.json`), 'utf8'));
  const artifacts = [];
  const lock = async (artifact, sha256) => {
    const reviewId = `review-fixture-${artifacts.length}`;
    artifacts.push({ ...artifact, sha256, status: 'locked', lockedByReviewId: reviewId });
    await writeFile(join(root, 'reviews', `${reviewId}.json`), JSON.stringify({ id: reviewId, actor: 'human', decision: 'approved', artifactId: artifact.id, artifactSha256: sha256 }));
  };
  const place = async (relativePath, bytes) => {
    await mkdir(dirname(join(root, relativePath)), { recursive: true });
    await writeFile(join(root, relativePath), bytes);
    return sha256Text(bytes);
  };
  await mkdir(join(root, 'reviews'), { recursive: true });
  for (const ref of [unit.sourceFactAnalysis, unit.segmentContract]) {
    const artifact = sourceState.artifacts.find(item => item.id === ref.id);
    await mkdir(dirname(join(root, artifact.path)), { recursive: true });
    await copyFile(join(sourceProject, artifact.path), join(root, artifact.path));
    await lock(artifact, artifact.sha256);
  }
  const authority = sourceState.artifacts.find(item => item.id === unit.sourceVideo.derivedFromArtifactId);
  await lock(authority, await place(authority.path, 'placeholder source authority'));
  unit.sourceVideo.sha256 = await place(unit.sourceVideo.path, 'placeholder control video');
  await lock({ id: unit.sourceVideo.id, type: 'execution_media', path: unit.sourceVideo.path }, unit.sourceVideo.sha256);
  for (const image of unit.images) {
    image.sha256 = await place(image.path, `placeholder ${image.id}`);
    await lock({ id: image.id, type: 'reference_image', path: image.path }, image.sha256);
  }
  const promptText = await readFile(join(sourceProject, unit.prompt.path), 'utf8');
  unit.prompt.sha256 = await place(unit.prompt.path, promptText);
  delete unit.model;
  unit.generationContract = { modeType: 'mixed2video', ratio: 'adaptive', duration: 4, resolution: '480p', enableSound: true, paidGenerationSubmitted: false };
  const finalUnit = mutateUnit(unit);
  await writeFile(join(root, 'project-state.json'), JSON.stringify({ projectId: unit.projectId, artifacts }));
  const unitPath = join(root, 'planning', 'execution-unit.json');
  await mkdir(dirname(unitPath), { recursive: true });
  await writeFile(unitPath, JSON.stringify(finalUnit));
  return { root, unit: finalUnit, unitPath, artifacts };
}

async function compileAndLock(f) {
  const compiled = await runCompileSourceModification(['--project', f.root, '--input', f.unitPath]);
  const packageSha = sha256Text(await readFile(join(f.root, compiled.packagePath), 'utf8'));
  const reviewId = 'review-fixture-package';
  f.artifacts.push({ id: `source-modification-package-${unitId}`, type: 'execution_package', executionUnitId: unitId,
    path: compiled.packagePath, sha256: packageSha, status: 'locked', lockedByReviewId: reviewId });
  await writeFile(join(f.root, 'reviews', `${reviewId}.json`), JSON.stringify({ id: reviewId, actor: 'human', decision: 'approved', artifactId: `source-modification-package-${unitId}`, artifactSha256: packageSha }));
  await writeFile(join(f.root, 'project-state.json'), JSON.stringify({ projectId: f.unit.projectId, artifacts: f.artifacts }));
  return compiled;
}

test('a unit without an explicit model compiles to Seedance 2.0 VIP mixed2video source editing', async () => {
  const f = await fixture();
  await compileAndLock(f);
  assert.equal(SOURCE_MODIFICATION_DEFAULT_MODEL, 'Seedance 2.0 VIP');
  assert.equal(await sourceModificationPackageModel(f.root, unitId), 'Seedance 2.0 VIP');
  const inspected = await inspectSourceModificationExecutionPackage(f.root, unitId, { libtvProjectUuid: projectUuid, nodeName });
  assert.deepEqual(inspected.fingerprint.generationContract, {
    provider: 'libtv', transport: 'official_cli', projectUuid, nodeName, model: 'Seedance 2.0 VIP', modeType: 'mixed2video',
    request: { ratio: 'adaptive', duration: 4, resolution: '480p', enableSound: true, count: 1, searchEnabled: 0, autoCompliance: true }
  });
  assert.equal(inspected.input.duration, 4);
  assert.equal(inspected.input.videoInputs.length, 1, 'the source clip is bound as the reference video');
  assert.equal(inspected.input.audioInputs.length, 0);

  // Since 2026-11-17 an unnamed canvas model is the project default (Wan 3.0 Prime),
  // so a package compiled for Seedance 2.0 VIP must name that model explicitly.
  await assert.rejects(
    buildLibTvVideoPlan(f.root, unitId, { projectUuid, nodeName, sourceNamespace: 'canvas-sd20test', inspect: (...args) => inspectSourceModificationExecutionPackage(...args) }),
    /compiled for Seedance 2\.0 VIP; requested Wan 3\.0 Prime/
  );
  const plan = await buildLibTvVideoPlan(f.root, unitId, {
    projectUuid, nodeName, model: 'Seedance 2.0 VIP', sourceNamespace: 'canvas-sd20test',
    inspect: (...args) => inspectSourceModificationExecutionPackage(...args)
  });
  assert.equal(plan.model, 'Seedance 2.0 VIP');
  assert.equal(plan.modeType, 'mixed2video');
  for (const setting of ['model=Seedance 2.0 VIP', 'modeType=mixed2video', 'ratio=adaptive', 'duration=4', 'resolution=480p', 'enableSound=on', 'autoCompliance=1']) {
    assert.ok(plan.createCommand.includes(setting), setting);
  }
  assert.equal(plan.createCommand.includes('duration_auto=0'), false);
  assert.equal(plan.createCommand.includes('--run'), false);
  assert.deepEqual(plan.mediaUploads.map(item => item.type), ['image', 'image', 'video']);
  assert.equal(plan.requiresPaidApproval, true);

  const batch = await buildSourceModificationCanvasBatch(f.root, { projectUuid, unitIds: [unitId], nodeNames: { [unitId]: nodeName } });
  assert.equal(batch.model, 'Seedance 2.0 VIP');
  const create = batch.nodes[0].plan.createCommand;
  for (const setting of ['model=Seedance 2.0 VIP', 'modeType=mixed2video', 'ratio=adaptive', 'duration=4', 'resolution=480p', 'enableSound=on']) {
    assert.ok(create.includes(setting), setting);
  }
  assert.equal(create.includes('--run'), false);

  // A faithful canvas readback of the 2.0 node passes; a 2.5 videoEdit2video
  // or 720p readback is drift, not an acceptable substitute.
  const node = batch.nodes[0].plan;
  const params = { model: 'star-video2', modeType: 'mixed2video', prompt: node.canvasPrompt, count: 1,
    settings: { ratio: 'adaptive', duration: 4, resolution: '480p', enableSound: 'on' },
    mixedList: node.mediaUploads.map(item => ({ nodeId: `${item.name}-id`, label: item.name, mediaType: item.type })) };
  const verify = () => verifyPreparedLibTvNode({ root: f.root, commands: [], plan: node, nodeKey: 'node',
    runner: async () => ({ code: 0, stdout: JSON.stringify({ nodeKey: 'node', data: { params } }) }) });
  assert.deepEqual((await verify()).diffs, []);
  params.modeType = 'videoEdit2video';
  assert.ok((await verify()).diffs.some(item => item.startsWith('modeType：')));
  params.modeType = 'mixed2video'; params.settings.resolution = '720p';
  assert.ok((await verify()).diffs.some(item => item.startsWith('resolution：')));
});

test('a compiled 2.0 package cannot be silently switched to Seedance 2.5 at canvas time', async () => {
  const f = await fixture();
  await compileAndLock(f);
  await assert.rejects(
    inspectSourceModificationExecutionPackage(f.root, unitId, { libtvProjectUuid: projectUuid, nodeName, model: 'Seedance 2.5' }),
    /compiled for Seedance 2\.0 VIP; requested Seedance 2\.5/
  );
  await assert.rejects(
    buildSourceModificationCanvasBatch(f.root, { projectUuid, unitIds: [unitId], nodeNames: { [unitId]: nodeName }, model: 'Seedance 2.5' }),
    /compiled for Seedance 2\.0 VIP/
  );
});

test('Seedance 2.5 videoEdit2video stays available only by explicit unit choice', async () => {
  const f = await fixture(unit => ({ ...unit, model: 'Seedance 2.5',
    generationContract: { modeType: 'videoEdit2video', ratio_auto: 'adaptive', duration_auto: 0, resolution: '480p', enableSound: true, paidGenerationSubmitted: false } }));
  await compileAndLock(f);
  const inspected = await inspectSourceModificationExecutionPackage(f.root, unitId, { libtvProjectUuid: projectUuid, nodeName });
  assert.equal(inspected.fingerprint.generationContract.model, 'Seedance 2.5');
  assert.equal(inspected.fingerprint.generationContract.modeType, 'videoEdit2video');
  const plan = await buildLibTvVideoPlan(f.root, unitId, {
    projectUuid, nodeName, model: 'Seedance 2.5', sourceNamespace: 'canvas-sd25test',
    inspect: (...args) => inspectSourceModificationExecutionPackage(...args)
  });
  assert.equal(plan.modeType, 'videoEdit2video');
  assert.ok(plan.createCommand.includes('duration_auto=0'));
  await assert.rejects(
    buildLibTvVideoPlan(f.root, unitId, { projectUuid, nodeName, sourceNamespace: 'canvas-sd25test', inspect: (...args) => inspectSourceModificationExecutionPackage(...args) }),
    /compiled for Seedance 2\.5; requested Wan 3\.0 Prime/
  );
});

test('the existing locked 2.5 project packages keep their 2.5 route and refuse a 2.0 request', async () => {
  const realUnit = 'segment-002-unit-001-mask-v1';
  const inspected = await inspectSourceModificationExecutionPackage(sourceProject, realUnit, { libtvProjectUuid: projectUuid, nodeName });
  assert.equal(inspected.fingerprint.generationContract.modeType, 'videoEdit2video');
  await assert.rejects(
    inspectSourceModificationExecutionPackage(sourceProject, realUnit, { libtvProjectUuid: projectUuid, nodeName, model: 'Seedance 2.0 VIP' }),
    /compiled for Seedance 2\.5/
  );
});

test('2.0 source modification rejects videoEdit2video, non-integer or out-of-range durations, and fixed ratios', async () => {
  const reject = async (mutate, pattern) => {
    const f = await fixture(mutate);
    await assert.rejects(compileSourceModificationExecution(f.root, f.unit), pattern);
  };
  await reject(unit => ({ ...unit, generationContract: { ...unit.generationContract, modeType: 'videoEdit2video' } }), /Seedance 2\.0 VIP source modification must use mixed2video/);
  await reject(unit => ({ ...unit, generationContract: { ...unit.generationContract, duration: 16 } }), /integer 4-15s/);
  await reject(unit => ({ ...unit, generationContract: { ...unit.generationContract, duration: 3 } }), /integer 4-15s/);
  await reject(unit => ({ ...unit, generationContract: { ...unit.generationContract, duration: 4.5 } }), /integer 4-15s/);
  await reject(unit => ({ ...unit, generationContract: { ...unit.generationContract, ratio: '9:16' } }), /adaptive ratio/);
  await reject(unit => ({ ...unit, generationContract: { ...unit.generationContract, resolution: '720p' } }), /480p/);
  await reject(unit => ({ ...unit, generationContract: { ...unit.generationContract, enableSound: false } }), /generated sound enabled/);
  await reject(unit => ({ ...unit, model: 'Seedance 2.0 Fast VIP' }), /supports Seedance 2\.0 VIP or Seedance 2\.5 only/);
  // A 16s transport core cannot fit one 2.0 unit and must be split.
  await reject(unit => ({ ...unit, generationContract: { ...unit.generationContract, duration: 15 },
    outputCore: { sourceFrameStartInclusive: 0, sourceFrameEndExclusive: 480, transportFrameStartInclusive: 0, transportFrameEndExclusive: 480 } }), /split longer sources/);
});
