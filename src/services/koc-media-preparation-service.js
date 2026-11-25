import { access, mkdir, readFile } from 'node:fs/promises';
import { constants } from 'node:fs';
import { spawn } from 'node:child_process';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { sha256File } from '../storage/checksum.js';
import { writeJsonAtomic } from '../storage/json-store.js';

const SHA256 = /^[a-f0-9]{64}$/;
const FIRST_FRAME_POLICIES = new Set(['none', 'all_segments', 'selected_segments']);
const HEAD_GEOMETRY_MODES = new Set(['yunet_strict', 'macos_vision_largest_face_track']);

function inside(root, path, label) {
  const actual = resolve(root, path);
  if (actual !== root && !actual.startsWith(`${root}${sep}`)) throw new Error(`${label} must stay inside the project`);
  return actual;
}

async function readable(path, label) {
  await access(path, constants.R_OK).catch(() => { throw new Error(`${label} is not readable`); });
}

function defaultRunner(executable, args, options = {}) {
  return new Promise((resolveResult, reject) => {
    const child = spawn(executable, args, { cwd: options.cwd, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', chunk => { stdout += chunk; });
    child.stderr.on('data', chunk => { stderr += chunk; });
    child.on('error', reject);
    child.on('close', code => code === 0
      ? resolveResult({ stdout, stderr })
      : reject(new Error(`${executable} failed: ${(stderr || stdout).trim()}`)));
  });
}

async function boundedMap(items, limit, worker) {
  const results = new Array(items.length);
  let cursor = 0;
  let failed = null;
  async function consume() {
    while (!failed) {
      const index = cursor;
      cursor += 1;
      if (index >= items.length) return;
      try { results[index] = await worker(items[index], index); } catch (error) { failed = error; }
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, consume));
  if (failed) throw failed;
  return results;
}

function verifyLedger(input) {
  const ledger = input.ledger;
  if (!ledger || ledger.kind !== 'koc_source_ledger' || ledger.inventoryAudit?.status !== 'PASS'
    || ledger.inventoryAudit?.fullTimelineCovered !== true
    || ledger.inventoryAudit?.allArollRangesAccountedFor !== true
    || ledger.inventoryAudit?.brollRangesExcluded !== true
    || !SHA256.test(ledger.inventoryAudit?.auditSha256 ?? '')) {
    throw new Error('media preparation requires a complete, SHA-audited KOC source ledger');
  }
  if (!Array.isArray(ledger.arollSegments) || ledger.arollSegments.length === 0) throw new Error('KOC source ledger has no A-roll packages');
  return ledger;
}

function firstFrameMap(input, ledger) {
  if (!FIRST_FRAME_POLICIES.has(input.firstFramePolicy)) throw new Error('invalid firstFramePolicy');
  const values = Array.isArray(input.firstFrames) ? input.firstFrames : [];
  const map = new Map(values.map(item => [item.segmentId, item]));
  if (map.size !== values.length) throw new Error('firstFrames contains duplicate segment IDs');
  const ids = new Set(ledger.arollSegments.map(segment => segment.id));
  for (const id of map.keys()) if (!ids.has(id)) throw new Error(`firstFrames contains unknown segment ${id}`);
  if (input.firstFramePolicy === 'none' && map.size > 0) throw new Error('firstFramePolicy none forbids first-frame assets');
  if (input.firstFramePolicy === 'all_segments' && map.size !== ids.size) throw new Error('all_segments requires one first frame per A-roll package');
  if (input.firstFramePolicy === 'selected_segments' && map.size === 0) throw new Error('selected_segments requires at least one first frame');
  return map;
}

function expectedFaceCountContract(input, segment, frameCount) {
  const override = input.faceCountContracts?.[segment.id];
  if (override === undefined) return `0:${frameCount}:${segment.expectedFaceCount}`;
  if (typeof override !== 'string' || override.trim() === '') {
    throw new Error(`${segment.id} face-count contract must be a non-empty string`);
  }
  let cursor = 0;
  for (const item of override.split(',')) {
    const match = /^(\d+):(\d+):(\d+)$/.exec(item.trim());
    if (!match) throw new Error(`${segment.id} face-count contract has an invalid item: ${item}`);
    const [, startText, endText, countText] = match;
    const start = Number(startText);
    const end = Number(endText);
    const count = Number(countText);
    if (start !== cursor || end <= start || end > frameCount || count > segment.expectedFaceCount) {
      throw new Error(`${segment.id} face-count contract must cover source frames once with 0-${segment.expectedFaceCount} faces`);
    }
    cursor = end;
  }
  if (cursor !== frameCount) throw new Error(`${segment.id} face-count contract must cover every source frame`);
  return override;
}

function nonTargetFaceCountContract(input, segment, frameCount) {
  const override = input.nonTargetFaceCountContracts?.[segment.id] ?? `0:${frameCount}:0`;
  if (typeof override !== 'string' || override.trim() === '') {
    throw new Error(`${segment.id} non-target face-count contract must be a non-empty string`);
  }
  let cursor = 0;
  for (const item of override.split(',')) {
    const match = /^(\d+):(\d+):(\d+)$/.exec(item.trim());
    if (!match) throw new Error(`${segment.id} non-target face-count contract has an invalid item: ${item}`);
    const [, startText, endText, countText] = match;
    const start = Number(startText);
    const end = Number(endText);
    const count = Number(countText);
    if (start !== cursor || end <= start || end > frameCount || count > 4) {
      throw new Error(`${segment.id} non-target face-count contract must cover source frames once with 0-4 faces`);
    }
    cursor = end;
  }
  if (cursor !== frameCount) throw new Error(`${segment.id} non-target face-count contract must cover every source frame`);
  return override;
}

function protectedNonTargetRegions(input, segment, frameCount, nonTargetFaceCounts) {
  const regions = input.protectedNonTargetRegions?.[segment.id] ?? [];
  if (!Array.isArray(regions)) throw new Error(`${segment.id} protectedNonTargetRegions must be an array`);
  return regions.map((region, index) => {
    if (!region || typeof region !== 'object' || region.shape !== 'ellipse'
      || !Number.isInteger(region.startFrame) || !Number.isInteger(region.endFrameExclusive)
      || region.startFrame < 0 || region.endFrameExclusive <= region.startFrame || region.endFrameExclusive > frameCount
      || !Array.isArray(region.center) || region.center.length !== 2 || !Array.isArray(region.radii) || region.radii.length !== 2
      || !region.center.every(Number.isFinite) || !region.radii.every(value => Number.isFinite(value) && value > 0)
      || typeof region.evidence !== 'string' || region.evidence.trim() === '') {
      throw new Error(`${segment.id} protected non-target region ${index} must be a bounded ellipse with evidence`);
    }
    const counts = nonTargetFaceCounts.split(',').flatMap(item => {
      const [, start, end, count] = /^(\d+):(\d+):(\d+)$/.exec(item.trim());
      return Array(Number(end) - Number(start)).fill(Number(count));
    });
    for (let frame = region.startFrame; frame < region.endFrameExclusive; frame += 1) {
      if (counts[frame] < 1) throw new Error(`${segment.id} protected non-target region ${index} extends outside its non-target-face contract`);
    }
    return {
      shape: 'ellipse', startFrame: region.startFrame, endFrameExclusive: region.endFrameExclusive,
      center: [...region.center], radii: [...region.radii], evidence: region.evidence.trim()
    };
  });
}

function protectedSourceRetentionRegions(input, segment, frameCount) {
  const regions = input.protectedSourceRetentionRegions?.[segment.id] ?? [];
  if (!Array.isArray(regions)) throw new Error(`${segment.id} protectedSourceRetentionRegions must be an array`);
  return regions.map((region, index) => {
    if (!region || typeof region !== 'object' || region.kind !== 'burned_subtitle' || !['yellow_glyph_band', 'light_glyph_band'].includes(region.shape)
      || !Number.isInteger(region.startFrame) || !Number.isInteger(region.endFrameExclusive)
      || region.startFrame < 0 || region.endFrameExclusive <= region.startFrame || region.endFrameExclusive > frameCount
      || !Array.isArray(region.bounds) || region.bounds.length !== 4
      || !region.bounds.every(Number.isFinite) || region.bounds[0] < 0 || region.bounds[1] < 0 || region.bounds[2] <= 0 || region.bounds[3] <= 0
      || typeof region.evidence !== 'string' || region.evidence.trim() === '') {
      throw new Error(`${segment.id} source-retention region ${index} must be a bounded burned-subtitle glyph band with evidence`);
    }
    return {
      kind: 'burned_subtitle', shape: region.shape,
      startFrame: region.startFrame, endFrameExclusive: region.endFrameExclusive,
      bounds: [...region.bounds], evidence: region.evidence.trim()
    };
  });
}

function terminalHeadExitRegions(input, segment, frameCount) {
  const regions = input.terminalHeadExitRegions?.[segment.id] ?? [];
  if (!Array.isArray(regions)) throw new Error(`${segment.id} terminalHeadExitRegions must be an array`);
  return regions.map((region, index) => {
    if (!region || typeof region !== 'object' || region.kind !== 'terminal_head_exit' || region.shape !== 'source_difference_mask'
      || !Number.isInteger(region.startFrame) || !Number.isInteger(region.endFrameExclusive) || !Number.isInteger(region.referenceFrame)
      || region.startFrame < 0 || region.endFrameExclusive <= region.startFrame || region.endFrameExclusive > frameCount
      || region.referenceFrame < region.endFrameExclusive || region.referenceFrame >= frameCount
      || (region.fillMode !== undefined && !['neutral_head', 'reference_background'].includes(region.fillMode))
      || !Array.isArray(region.bounds) || region.bounds.length !== 4
      || !region.bounds.every(Number.isFinite) || region.bounds[0] < 0 || region.bounds[1] < 0 || region.bounds[2] <= 0 || region.bounds[3] <= 0
      || typeof region.evidence !== 'string' || region.evidence.trim() === '') {
      throw new Error(`${segment.id} terminal head-exit region ${index} must be a bounded source-difference mask with evidence`);
    }
    return {
      kind: 'terminal_head_exit', shape: 'source_difference_mask',
      startFrame: region.startFrame, endFrameExclusive: region.endFrameExclusive, referenceFrame: region.referenceFrame,
      fillMode: region.fillMode ?? 'neutral_head',
      bounds: [...region.bounds], evidence: region.evidence.trim()
    };
  });
}

function headDetectorOptions(input) {
  const maxFaceTopFraction = input.headDetector?.maxFaceTopFraction ?? 1;
  const maxFaceLeftFraction = input.headDetector?.maxFaceLeftFraction ?? 1;
  if (!Number.isFinite(maxFaceTopFraction) || maxFaceTopFraction <= 0 || maxFaceTopFraction > 1
    || !Number.isFinite(maxFaceLeftFraction) || maxFaceLeftFraction <= 0 || maxFaceLeftFraction > 1) {
    throw new Error('headDetector.maxFaceTopFraction must be in (0, 1]');
  }
  return { maxFaceTopFraction, maxFaceLeftFraction };
}

function headScrubOptions(input) {
  const mosaicCellSize = input.headScrub?.mosaicCellSize ?? 24;
  const blurSigma = input.headScrub?.blurSigma ?? 56;
  const mosaicWeight = input.headScrub?.mosaicWeight ?? 0.96;
  const maskProfile = input.headScrub?.maskProfile ?? 'standard';
  const concealmentMode = input.headScrub?.concealmentMode ?? 'mosaic_blur';
  const geometryMode = input.headScrub?.geometryMode ?? 'yunet_strict';
  if (!Number.isInteger(mosaicCellSize) || mosaicCellSize < 8 || mosaicCellSize > 128) {
    throw new Error('headScrub.mosaicCellSize must be an integer between 8 and 128');
  }
  if (!Number.isFinite(blurSigma) || blurSigma < 1 || blurSigma > 256) {
    throw new Error('headScrub.blurSigma must be between 1 and 256');
  }
  if (!Number.isFinite(mosaicWeight) || mosaicWeight <= 0 || mosaicWeight > 1) {
    throw new Error('headScrub.mosaicWeight must be in (0, 1]');
  }
  if (!['standard', 'edge_expanded', 'tracked_envelope', 'whole_head_hair'].includes(maskProfile)) {
    throw new Error('headScrub.maskProfile must be standard, edge_expanded, tracked_envelope, or whole_head_hair');
  }
  if (!['mosaic_blur', 'neutral_head'].includes(concealmentMode)) {
    throw new Error('headScrub.concealmentMode must be mosaic_blur or neutral_head');
  }
  if (!HEAD_GEOMETRY_MODES.has(geometryMode)) {
    throw new Error('headScrub.geometryMode must be yunet_strict or macos_vision_largest_face_track');
  }
  return { mosaicCellSize, blurSigma, mosaicWeight, maskProfile, concealmentMode, geometryMode };
}

export async function buildKocMediaPreparationPlan(root, input, options = {}) {
  root = resolve(root);
  if (!input || input.kind !== 'koc_media_preparation_job' || input.schemaVersion !== 1) throw new Error('invalid KOC media preparation job');
  const ledger = verifyLedger(input);
  if (input.projectId !== ledger.projectId) throw new Error('media job projectId does not match source ledger');
  const sourcePath = inside(root, input.sourceVideo?.path ?? '', 'sourceVideo.path');
  const identityPath = inside(root, input.identityReference?.path ?? '', 'identityReference.path');
  const modelPath = inside(root, input.detectorModelPath ?? '', 'detectorModelPath');
  await Promise.all([readable(sourcePath, 'source video'), readable(identityPath, 'identity reference'), readable(modelPath, 'face detector model')]);
  const [sourceSha256, identitySha256] = await Promise.all([sha256File(sourcePath), sha256File(identityPath)]);
  if (sourceSha256 !== input.sourceVideo.sha256 || sourceSha256 !== ledger.sourceVideo.sha256) throw new Error('source video SHA does not match the locked ledger');
  if (identitySha256 !== input.identityReference.sha256) throw new Error('identity reference SHA mismatch');
  const frameMap = firstFrameMap(input, ledger);
  const detectorOptions = headDetectorOptions(input);
  const scrubOptions = headScrubOptions(input);
  for (const [segmentId, item] of frameMap) {
    const path = inside(root, item.path ?? '', `${segmentId} first frame`);
    await readable(path, `${segmentId} first frame`);
    if (await sha256File(path) !== item.sha256) throw new Error(`${segmentId} first-frame SHA mismatch`);
    item.absolutePath = path;
  }
  const outputDirectory = inside(root, input.outputDirectory ?? 'work/koc-media', 'outputDirectory');
  const runner = options.runner ?? defaultRunner;
  const probe = JSON.parse((await runner('ffprobe', [
    '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=avg_frame_rate', '-of', 'json', sourcePath
  ], { cwd: root })).stdout);
  const rate = String(probe.streams?.[0]?.avg_frame_rate ?? '0/0').split('/').map(Number);
  const fps = rate.length === 2 && rate[1] > 0 ? rate[0] / rate[1] : 0;
  if (!Number.isFinite(fps) || fps <= 0) throw new Error('source video has no valid frame rate');
  const scrubScript = inside(root, 'scripts/derive-multiface-full-head-scrub-v1.py', 'head scrub script');
  await readable(scrubScript, 'head scrub script');
  const visionScript = scrubOptions.geometryMode === 'macos_vision_largest_face_track'
    ? inside(root, 'scripts/detect-face-landmarks.swift', 'Vision face geometry script')
    : null;
  if (visionScript) await readable(visionScript, 'Vision face geometry script');
  const personSegmentationScript = scrubOptions.maskProfile === 'whole_head_hair'
    ? inside(root, 'scripts/detect-person-segmentation.swift', 'Vision person segmentation script')
    : null;
  if (personSegmentationScript) await readable(personSegmentationScript, 'Vision person segmentation script');
  const lanes = ledger.arollSegments.map(segment => {
    const frameCount = Math.max(1, Math.round((segment.endSec - segment.startSec) * fps));
    const expectedFaceCounts = expectedFaceCountContract(input, segment, frameCount);
    const preservedNonTargetFaceCounts = nonTargetFaceCountContract(input, segment, frameCount);
    const manualProtectedNonTargetRegions = protectedNonTargetRegions(input, segment, frameCount, preservedNonTargetFaceCounts);
    const manualSourceRetentionRegions = protectedSourceRetentionRegions(input, segment, frameCount);
    const terminalExitHeadRegions = terminalHeadExitRegions(input, segment, frameCount);
    const sourceClip = join(outputDirectory, `${segment.id}-source.mp4`);
    const controlVideo = join(outputDirectory, `${segment.id}-head-anonymized.mp4`);
    const stats = join(outputDirectory, `${segment.id}-head-anonymized-stats.json`);
    const visionLandmarks = visionScript ? join(outputDirectory, `${segment.id}-vision-face-geometry.json`) : null;
    const personMaskDirectory = personSegmentationScript ? join(outputDirectory, `${segment.id}-person-masks`) : null;
    return {
      segment,
      frameCount,
      sourceClip,
      controlVideo,
      stats,
      visionLandmarks,
      personMaskDirectory,
      geometryMode: scrubOptions.geometryMode,
      maskProfile: scrubOptions.maskProfile,
      concealmentMode: scrubOptions.concealmentMode,
      expectedFaceCounts,
      preservedNonTargetFaceCounts,
      manualProtectedNonTargetRegions,
      manualSourceRetentionRegions,
      terminalExitHeadRegions,
      firstFrame: frameMap.get(segment.id) ?? null,
      cutCommand: ['ffmpeg', '-hide_banner', '-loglevel', 'error', '-nostdin', '-n', '-i', sourcePath,
        '-ss', String(segment.startSec), '-t', String(segment.endSec - segment.startSec),
        '-frames:v', String(frameCount), '-map', '0:v:0', '-map', '0:a?', '-c:v', 'libx264', '-preset', 'medium', '-crf', '17',
        // `-shortest` can silently drop the final video frame when the re-encoded
        // AAC packet ends just before a frame boundary. The source-frame contract
        // is authoritative for KOC controls, so retain all explicitly requested
        // video frames and let the audio stream end naturally.
        '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-af', 'aresample=async=1:first_pts=0', '-movflags', '+faststart', sourceClip],
      ...(personSegmentationScript ? { personSegmentationCommand: [
        'swift', personSegmentationScript, sourceClip, personMaskDirectory, String(frameCount), String(Math.round(fps))
      ] } : {}),
      scrubCommand: ['python3', scrubScript, sourceClip, modelPath, controlVideo, stats,
        '--expected-counts', expectedFaceCounts, '--mosaic-cell-size', String(scrubOptions.mosaicCellSize),
        '--preserved-non-target-counts', preservedNonTargetFaceCounts,
        '--blur-sigma', String(scrubOptions.blurSigma), '--mosaic-weight', String(scrubOptions.mosaicWeight),
        '--mask-profile', scrubOptions.maskProfile,
        '--concealment-mode', scrubOptions.concealmentMode,
        '--geometry-mode', scrubOptions.geometryMode,
        '--max-face-top-fraction', String(detectorOptions.maxFaceTopFraction),
        '--max-face-left-fraction', String(detectorOptions.maxFaceLeftFraction),
        ...(visionScript ? ['--vision-script', visionScript, '--vision-landmarks', visionLandmarks] : []),
        ...(personMaskDirectory ? ['--person-mask-directory', personMaskDirectory] : []),
        ...(manualProtectedNonTargetRegions.length > 0
          ? ['--protected-non-target-regions-json', JSON.stringify(manualProtectedNonTargetRegions)] : []),
        ...(manualSourceRetentionRegions.length > 0
          ? ['--protected-source-retention-regions-json', JSON.stringify(manualSourceRetentionRegions)] : []),
        ...(terminalExitHeadRegions.length > 0
          ? ['--terminal-head-exit-regions-json', JSON.stringify(terminalExitHeadRegions)] : [])]
    };
  });
  return {
    schemaVersion: 1,
    kind: 'koc_media_preparation_plan',
    projectId: input.projectId,
    sourceVideo: { id: ledger.sourceVideo.id, path: sourcePath, sha256: sourceSha256, durationSec: ledger.sourceVideo.durationSec },
    identityReference: { id: input.identityReference.id, path: identityPath, sha256: identitySha256, mediaKind: 'image' },
    firstFramePolicy: input.firstFramePolicy,
    firstFrameSegmentIds: [...frameMap.keys()],
    outputDirectory,
    fps,
    geometryMode: scrubOptions.geometryMode,
    concurrency: Math.min(4, lanes.length),
    inventoryAudit: ledger.inventoryAudit,
    lanes
  };
}

async function preparedRecord(root, plan, lane) {
    const stats = JSON.parse(await readFile(lane.stats, 'utf8'));
    const expectedDuration = lane.segment.endSec - lane.segment.startSec;
    if (stats.output?.frameCount !== lane.frameCount || stats.output?.audioStreams < 1
      || Math.abs(Number(stats.output?.durationSec) - expectedDuration) > Math.max(0.05, 1 / plan.fps)
      || stats.detectedFaceCounts?.length !== lane.frameCount
      || stats.residualFaceCounts?.length !== lane.frameCount || stats.residualFaceCounts.some(count => count !== 0)
      || stats.maskAudit?.geometryStatus !== 'PASS' || stats.maskAudit?.residualFaceDetectionStatus !== 'PASS'
      || stats.audioIntegrity?.status !== 'PASS' || stats.audioIntegrity.sourceSha256 !== stats.audioIntegrity.outputSha256) {
      throw new Error(`${lane.segment.id} anonymized control failed frame/audio/detection verification`);
    }
    if (stats.mask?.maskProfile !== lane.maskProfile || stats.mask?.concealmentMode !== lane.concealmentMode) {
      throw new Error(`${lane.segment.id} anonymized control does not match the requested head-control route`);
    }
    if (lane.personMaskDirectory
      && (stats.personSegmentation?.status !== 'PASS' || stats.personSegmentation?.frameCount !== lane.frameCount)) {
      throw new Error(`${lane.segment.id} person-segmentation head/hair evidence is missing or failed`);
    }
    if (lane.geometryMode === 'macos_vision_largest_face_track'
      && (stats.geometryProvider?.mode !== lane.geometryMode || stats.geometryProvider?.sourceStatus !== 'PASS'
        || stats.geometryProvider?.residualStatus !== 'PASS')) {
      throw new Error(`${lane.segment.id} Vision geometry evidence is missing or failed`);
    }
    if (lane.manualProtectedNonTargetRegions.length > 0
      && (stats.manualNonTargetProtection?.status !== 'PASS'
        || stats.maskAudit?.maxProtectedRegionPostMaskOverlapPixels !== 0)) {
      throw new Error(`${lane.segment.id} manual non-target protection evidence is missing or failed`);
    }
    if (lane.manualSourceRetentionRegions.length > 0
      && (stats.manualSourceRetentionProtection?.status !== 'PASS'
        || stats.maskAudit?.maxSourceRetentionRegionPostMaskOverlapPixels !== 0)) {
      throw new Error(`${lane.segment.id} source-retention text protection evidence is missing or failed`);
    }
    if (lane.terminalExitHeadRegions.length > 0
      && (stats.terminalHeadExitProtection?.status !== 'PASS'
        || stats.maskAudit?.terminalHeadExitMaskFrameCount !== lane.terminalExitHeadRegions.reduce((total, region) => total + region.endFrameExclusive - region.startFrame, 0))) {
      throw new Error(`${lane.segment.id} terminal head-exit protection evidence is missing or incomplete`);
    }
    const [sourceRangeSha256, controlSha256, auditSha256] = await Promise.all([
      sha256File(lane.sourceClip), sha256File(lane.controlVideo), sha256File(lane.stats)
    ]);
    return {
      id: lane.segment.id,
      startSec: lane.segment.startSec,
      endSec: lane.segment.endSec,
      contentClass: 'aroll',
      containsBroll: false,
      continuousTakeId: lane.segment.continuousTakeId,
      continuousTakeComplete: true,
      transcript: lane.segment.transcript,
      sourceRangeSha256,
      controlVideo: { id: `${lane.segment.id}-koc-control`, path: relative(root, lane.controlVideo), sha256: controlSha256, mediaKind: 'video' },
      maskAudit: {
        status: 'PASS', coverage: 'full_head_above_neck', outsideHeadPreserved: true,
        maskProfile: lane.maskProfile, concealmentMode: lane.concealmentMode, auditSha256
      },
      sourceAudioMode: 'embedded_original_track',
      ...(lane.firstFrame ? { firstFrame: {
        id: lane.firstFrame.id, path: relative(root, lane.firstFrame.absolutePath), sha256: lane.firstFrame.sha256, mediaKind: 'image'
      } } : {})
    };
}

async function laneArtifactState(lane) {
  const available = await Promise.all([lane.sourceClip, lane.controlVideo, lane.stats].map(path =>
    access(path, constants.F_OK).then(() => true).catch(error => {
      if (error.code === 'ENOENT') return false;
      throw error;
    })
  ));
  return available.every(Boolean) ? 'complete' : available.every(value => !value) ? 'empty' : 'partial';
}

export async function executeKocMediaPreparation(root, input, options = {}) {
  const plan = await buildKocMediaPreparationPlan(root, input, options);
  const runner = options.runner ?? defaultRunner;
  await mkdir(plan.outputDirectory, { recursive: true });
  const records = await boundedMap(plan.lanes, plan.concurrency, async lane => {
    const state = await laneArtifactState(lane);
    if (state === 'complete') return preparedRecord(root, plan, lane);
    if (state === 'partial') {
      throw new Error(`${lane.segment.id} has partial preparation artifacts; preserve and move them before retrying`);
    }
    await runner(lane.cutCommand[0], lane.cutCommand.slice(1), { cwd: root });
    if (lane.personSegmentationCommand) {
      await runner(lane.personSegmentationCommand[0], lane.personSegmentationCommand.slice(1), { cwd: root });
    }
    await runner(lane.scrubCommand[0], lane.scrubCommand.slice(1), { cwd: root });
    return preparedRecord(root, plan, lane);
  });
  const output = {
    schemaVersion: 1,
    kind: 'koc_remake_plan_input',
    projectId: plan.projectId,
    sourceVideo: { id: plan.sourceVideo.id, sha256: plan.sourceVideo.sha256, mediaKind: 'video', durationSec: plan.sourceVideo.durationSec },
    sourceInventoryAudit: {
      status: 'PASS', sourceVideoSha256: plan.sourceVideo.sha256,
      allArollRangesAccountedFor: true, brollRangesExcluded: true, auditSha256: plan.inventoryAudit.auditSha256
    },
    identityReference: { id: plan.identityReference.id, sha256: plan.identityReference.sha256, mediaKind: 'image' },
    arollSegments: records,
    firstFramePolicy: plan.firstFramePolicy,
    firstFrameSegmentIds: plan.firstFrameSegmentIds
  };
  const manifestPath = join(plan.outputDirectory, 'koc-remake-plan-input.json');
  await writeJsonAtomic(manifestPath, output);
  return { status: 'PREPARED', manifestPath, output, preparedSegments: records.length, paidGenerationTriggered: false };
}
