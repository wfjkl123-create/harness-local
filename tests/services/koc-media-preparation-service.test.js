import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { sha256File } from '../../src/storage/checksum.js';
import { compileKocSourceLedger } from '../../src/services/koc-source-ledger-service.js';
import { buildKocMediaPreparationPlan, executeKocMediaPreparation } from '../../src/services/koc-media-preparation-service.js';

async function fixture() {
  const root = await mkdtemp(join(tmpdir(), 'koc-media-'));
  await mkdir(join(root, 'assets'), { recursive: true });
  await mkdir(join(root, 'scripts'), { recursive: true });
  const source = join(root, 'assets', 'source.mp4');
  const identity = join(root, 'assets', 'identity.png');
  const model = join(root, 'assets', 'yunet.onnx');
  await Promise.all([
    writeFile(source, 'source-video'), writeFile(identity, 'identity-image'), writeFile(model, 'model'),
    writeFile(join(root, 'scripts', 'derive-multiface-full-head-scrub-v1.py'), '# test')
  ]);
  const sourceSha = await sha256File(source);
  const identitySha = await sha256File(identity);
  const ledger = compileKocSourceLedger({
    projectId: 'KOC-MEDIA-1', sourceVideo: { id: 'source', sha256: sourceSha, durationSec: 10 },
    timeline: [{ id: 'R1', startSec: 0, endSec: 10, shotClass: 'aroll_speaking_lead', spokenLine: '完整口播', continuousTakeId: 'T1' }]
  });
  return {
    root,
    input: {
      schemaVersion: 1, kind: 'koc_media_preparation_job', projectId: 'KOC-MEDIA-1',
      sourceVideo: { path: 'assets/source.mp4', sha256: sourceSha },
      identityReference: { id: 'identity', path: 'assets/identity.png', sha256: identitySha },
      detectorModelPath: 'assets/yunet.onnx', outputDirectory: 'work/koc-media',
      firstFramePolicy: 'none', ledger
    }
  };
}

test('plans one local head-anonymization lane per audited A-roll package', async () => {
  const { root, input } = await fixture();
  const plan = await buildKocMediaPreparationPlan(root, input, {
    runner: async executable => executable === 'ffprobe'
      ? { stdout: JSON.stringify({ streams: [{ avg_frame_rate: '30/1' }] }), stderr: '' }
      : assert.fail(`unexpected executable ${executable}`)
  });
  assert.equal(plan.lanes.length, 1);
  assert.equal(plan.lanes[0].frameCount, 300);
  assert.match(plan.lanes[0].scrubCommand.join(' '), /0:300:1/);
  assert.ok(!plan.lanes[0].cutCommand.includes('-shortest'));
  assert.equal(plan.concurrency, 1);
});

test('accepts a complete 0/1 face-count contract for occluded A-roll frames', async () => {
  const { root, input } = await fixture();
  input.faceCountContracts = { AR001: '0:120:0,120:300:1' };
  const plan = await buildKocMediaPreparationPlan(root, input, {
    runner: async executable => executable === 'ffprobe'
      ? { stdout: JSON.stringify({ streams: [{ avg_frame_rate: '30/1' }] }), stderr: '' }
      : assert.fail(`unexpected executable ${executable}`)
  });
  assert.equal(plan.lanes[0].expectedFaceCounts, '0:120:0,120:300:1');
  assert.match(plan.lanes[0].scrubCommand.join(' '), /0:120:0,120:300:1/);
});

test('passes bounded detector-region constraints to the scrubber', async () => {
  const { root, input } = await fixture();
  input.headDetector = { maxFaceTopFraction: 0.4, maxFaceLeftFraction: 0.7 };
  const plan = await buildKocMediaPreparationPlan(root, input, {
    runner: async executable => executable === 'ffprobe'
      ? { stdout: JSON.stringify({ streams: [{ avg_frame_rate: '30/1' }] }), stderr: '' }
      : assert.fail(`unexpected executable ${executable}`)
  });
  assert.match(plan.lanes[0].scrubCommand.join(' '), /--max-face-top-fraction 0.4/);
  assert.match(plan.lanes[0].scrubCommand.join(' '), /--max-face-left-fraction 0.7/);
});

test('binds a source-local Vision geometry provider when a job requests tracked head controls', async () => {
  const { root, input } = await fixture();
  await writeFile(join(root, 'scripts', 'detect-face-landmarks.swift'), '// test');
  input.headScrub = { geometryMode: 'macos_vision_largest_face_track' };
  const plan = await buildKocMediaPreparationPlan(root, input, {
    runner: async executable => executable === 'ffprobe'
      ? { stdout: JSON.stringify({ streams: [{ avg_frame_rate: '30/1' }] }), stderr: '' }
      : assert.fail(`unexpected executable ${executable}`)
  });
  assert.equal(plan.geometryMode, 'macos_vision_largest_face_track');
  assert.match(plan.lanes[0].scrubCommand.join(' '), /--geometry-mode macos_vision_largest_face_track/);
  assert.match(plan.lanes[0].scrubCommand.join(' '), /--vision-landmarks .*AR001-vision-face-geometry\.json/);
});

test('binds a separately audited non-target-face contract without expanding the target identity scope', async () => {
  const { root, input } = await fixture();
  input.nonTargetFaceCountContracts = { AR001: '0:240:0,240:300:1' };
  const plan = await buildKocMediaPreparationPlan(root, input, {
    runner: async executable => executable === 'ffprobe'
      ? { stdout: JSON.stringify({ streams: [{ avg_frame_rate: '30/1' }] }), stderr: '' }
      : assert.fail(`unexpected executable ${executable}`)
  });
  assert.equal(plan.lanes[0].preservedNonTargetFaceCounts, '0:240:0,240:300:1');
  assert.match(plan.lanes[0].scrubCommand.join(' '), /--preserved-non-target-counts 0:240:0,240:300:1/);
});

test('binds a source-evidenced non-target ellipse only inside the declared non-target window', async () => {
  const { root, input } = await fixture();
  input.nonTargetFaceCountContracts = { AR001: '0:240:0,240:300:1' };
  input.protectedNonTargetRegions = { AR001: [{
    shape: 'ellipse', startFrame: 240, endFrameExclusive: 300,
    center: [900, 700], radii: [90, 180], evidence: 'source frames 240-299 contain one non-target face'
  }] };
  const plan = await buildKocMediaPreparationPlan(root, input, {
    runner: async executable => executable === 'ffprobe'
      ? { stdout: JSON.stringify({ streams: [{ avg_frame_rate: '30/1' }] }), stderr: '' }
      : assert.fail(`unexpected executable ${executable}`)
  });
  assert.equal(plan.lanes[0].manualProtectedNonTargetRegions.length, 1);
  assert.match(plan.lanes[0].scrubCommand.join(' '), /--protected-non-target-regions-json/);
});

test('binds a source-evidenced burned-subtitle glyph band without retaining a rectangular head region', async () => {
  const { root, input } = await fixture();
  input.protectedSourceRetentionRegions = { AR001: [{
    kind: 'burned_subtitle', shape: 'yellow_glyph_band', startFrame: 0, endFrameExclusive: 300,
    bounds: [120, 720, 300, 100], evidence: 'source frames 0-299 contain this yellow burned subtitle band'
  }] };
  const plan = await buildKocMediaPreparationPlan(root, input, {
    runner: async executable => executable === 'ffprobe'
      ? { stdout: JSON.stringify({ streams: [{ avg_frame_rate: '30/1' }] }), stderr: '' }
      : assert.fail(`unexpected executable ${executable}`)
  });
  assert.equal(plan.lanes[0].manualSourceRetentionRegions.length, 1);
  assert.match(plan.lanes[0].scrubCommand.join(' '), /--protected-source-retention-regions-json/);
});

test('binds a bounded no-face terminal head-exit mask to a later clean source frame', async () => {
  const { root, input } = await fixture();
  input.faceCountContracts = { AR001: '0:290:1,290:300:0' };
  input.terminalHeadExitRegions = { AR001: [{
    kind: 'terminal_head_exit', shape: 'source_difference_mask',
    startFrame: 290, endFrameExclusive: 299, referenceFrame: 299,
    fillMode: 'reference_background',
    bounds: [0, 220, 1080, 1250],
    evidence: 'source frames 290-298 contain only the old head exit; frame 299 is clean background'
  }] };
  const plan = await buildKocMediaPreparationPlan(root, input, {
    runner: async executable => executable === 'ffprobe'
      ? { stdout: JSON.stringify({ streams: [{ avg_frame_rate: '30/1' }] }), stderr: '' }
      : assert.fail(`unexpected executable ${executable}`)
  });
  assert.equal(plan.lanes[0].terminalExitHeadRegions.length, 1);
  assert.equal(plan.lanes[0].terminalExitHeadRegions[0].fillMode, 'reference_background');
  assert.match(plan.lanes[0].scrubCommand.join(' '), /--terminal-head-exit-regions-json/);
  assert.match(plan.lanes[0].scrubCommand.join(' '), /source_difference_mask/);
});

test('allows a job to strengthen mosaic weight without changing the default', async () => {
  const { root, input } = await fixture();
  input.headScrub = { mosaicWeight: 1 };
  const custom = await buildKocMediaPreparationPlan(root, input, {
    runner: async executable => executable === 'ffprobe'
      ? { stdout: JSON.stringify({ streams: [{ avg_frame_rate: '30/1' }] }), stderr: '' }
      : assert.fail(`unexpected executable ${executable}`)
  });
  assert.match(custom.lanes[0].scrubCommand.join(' '), /--mosaic-weight 1/);

  delete input.headScrub;
  const defaultPlan = await buildKocMediaPreparationPlan(root, input, {
    runner: async executable => executable === 'ffprobe'
      ? { stdout: JSON.stringify({ streams: [{ avg_frame_rate: '30/1' }] }), stderr: '' }
      : assert.fail(`unexpected executable ${executable}`)
  });
  assert.match(defaultPlan.lanes[0].scrubCommand.join(' '), /--mosaic-weight 0.96/);
});

test('executes local lanes and emits a KOC plan input without paid generation', async () => {
  const { root, input } = await fixture();
  const runner = async (executable, args) => {
    if (executable === 'ffprobe') return { stdout: JSON.stringify({ streams: [{ avg_frame_rate: '30/1' }] }), stderr: '' };
    if (executable === 'ffmpeg') {
      await writeFile(args.at(-1), 'source-clip');
      return { stdout: '', stderr: '' };
    }
    if (executable === 'python3') {
      const output = args[3];
      const stats = args[4];
      await writeFile(output, 'control-video');
      await writeFile(stats, JSON.stringify({
        output: { frameCount: 300, audioStreams: 1, durationSec: 10 }, detectedFaceCounts: Array(300).fill(1),
        residualFaceCounts: Array(300).fill(0),
        mask: { maskProfile: 'standard', concealmentMode: 'mosaic_blur' },
        maskAudit: { geometryStatus: 'PASS', residualFaceDetectionStatus: 'PASS' },
        audioIntegrity: { status: 'PASS', sourceSha256: '8'.repeat(64), outputSha256: '8'.repeat(64) }
      }));
      return { stdout: '', stderr: '' };
    }
    return assert.fail(`unexpected executable ${executable}`);
  };
  const result = await executeKocMediaPreparation(root, input, { runner });
  assert.equal(result.status, 'PREPARED');
  assert.equal(result.preparedSegments, 1);
  assert.equal(result.paidGenerationTriggered, false);
  assert.equal(result.output.arollSegments[0].maskAudit.status, 'PASS');
  assert.equal(result.output.arollSegments[0].sourceAudioMode, 'embedded_original_track');

  const resumed = await executeKocMediaPreparation(root, input, {
    runner: async executable => {
      if (executable === 'ffprobe') return { stdout: JSON.stringify({ streams: [{ avg_frame_rate: '30/1' }] }), stderr: '' };
      assert.fail(`a complete verified lane must resume without rerunning ${executable}`);
    }
  });
  assert.equal(resumed.status, 'PREPARED');
  assert.equal(resumed.preparedSegments, 1);
});
