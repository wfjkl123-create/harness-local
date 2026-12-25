import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { deflateSync } from 'node:zlib';
import { createPairedFirstFrameInputContract, loadPairedFirstFrameInputContract, compilePairedFirstFrameManifest } from '../../src/services/paired-first-frame-input-contract-service.js';
import { registerArtifact } from '../../src/services/intake-service.js';
import { compileSeedancePackage } from '../../src/services/seedance-package-service.js';
import { storyPlanSegmentationFingerprint } from '../../src/domain/story-plan.js';

const hash = (bytes, algorithm = 'sha256') => createHash(algorithm).update(bytes).digest('hex');
function chunk(name, data) {
  const type = Buffer.from(name), payload = Buffer.concat([type, data]);
  let crc = 0xffffffff;
  for (const byte of payload) { crc ^= byte; for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0); }
  const len = Buffer.alloc(4), tail = Buffer.alloc(4); len.writeUInt32BE(data.length); tail.writeUInt32BE((crc ^ 0xffffffff) >>> 0);
  return Buffer.concat([len, payload, tail]);
}
function fixturePng(color) {
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(1, 0); ihdr.writeUInt32BE(1, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]), chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(Buffer.from([0, color, 0, 0, 255]))), chunk('IEND', Buffer.alloc(0))]);
}

// All image/audit/task records below are synthetic, isolated local fixtures.
// They exercise binding verification only and never claim a real visual PASS.
async function fixture(t, mutateSegmentation = value => value) {
  const root = await mkdtemp(join(tmpdir(), 'paired-segmentation-scope-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const artifacts = [];
  async function json(path, value) { await mkdir(join(root, path, '..'), { recursive: true }); await writeFile(join(root, path), JSON.stringify(value, null, 2) + '\n'); }
  async function locked(id, type, path, value, extra = {}) {
    if (Buffer.isBuffer(value)) { await mkdir(join(root, path, '..'), { recursive: true }); await writeFile(join(root, path), value); }
    else await json(path, value);
    const artifact = { id, type, revision: 1, status: 'locked', path, sha256: hash(await readFile(join(root, path))),
      lockedByReviewId: `review-${id}`, ...extra };
    await json(`reviews/${artifact.lockedByReviewId}.json`, { id: artifact.lockedByReviewId, actor: 'human', decision: 'approved', artifactId: id, artifactSha256: artifact.sha256 });
    artifacts.push(artifact); return artifact;
  }
  const brief = { id: 'brief', lockedConstraints: ['首帧+文本；原视频和截帧仅用于分析，不进入生成'] };
  const story = { id: 'story', schemaVersion: 2, creativeBriefId: 'brief', characters: [{ characterId: 'mother' }, { characterId: 'daughter' }],
    videoSegments: [{ segmentId: 'segment-001', startSec: 0, endSec: 14, sceneIds: ['bedroom'], continuityStrategy: 'canonical_open' }],
    shotPlanning: { mode: 'shotlist', shots: [{ shotId: 'S1', segmentId: 'segment-001', sceneId: 'bedroom', characterIds: ['mother', 'daughter'] }] },
    assetPlan: [{ assetType: 'character_board', decision: 'required', reason: '一张双人人物图' },
      { assetType: 'product_reference', decision: 'required', reason: '商品图' }, { assetType: 'first_frame_state', decision: 'required', reason: '首帧为唯一图像生成输入' }],
    finalExecutionDecision: { assetScopeBasis: '仅三张：双人人物图、商品图和首帧' } };
  await locked('brief', 'creative_brief', 'planning/brief.json', brief);
  await locked('story', 'story_plan', 'planning/story.json', story);
  const segmentation = { storyPlanBinding: { storyPlanId: 'story', storyPlanSemanticSha256: storyPlanSegmentationFingerprint(story) },
    segments: [{ id: 'segment-001', duration: 14, status: 'locked', lockedByReviewId: 'review-segment',
      startState: { sourceStartSec: 0 }, endState: { sourceEndSec: 14 }, timeRange: [0, 14], sceneIds: ['bedroom'],
      continuityStrategy: 'canonical_open', previousSegmentId: null, nextSegmentId: null }] };
  mutateSegmentation(segmentation);
  await locked('segmentation', 'segmentation', 'segments/locked.json', segmentation);
  const product = await locked('product', 'project_asset', 'assets/product.png', fixturePng(10), { mediaKind: 'image', assetType: 'product_reference', visualAuditId: 'audit-product' });
  const cast = await locked('cast', 'project_asset', 'assets/cast.png', fixturePng(90), { mediaKind: 'image', assetType: 'cast_overview', visualAuditId: 'audit-cast',
    sourceGeneration: { provider: 'LibTV official CLI', model: 'Seedream 5.0 Pro', projectUuid: 'canvas', nodeKey: 'cast-node', taskId: 'cast-task' } });
  const frame = await locked('frame', 'segment_asset', 'assets/frame.png', fixturePng(180), { mediaKind: 'image', assetType: 'paired_opening_frame_v1', segmentId: 'segment-001', visualAuditId: 'audit-frame',
    sourceBindings: [cast, product].map(a => ({ id: a.id, revision: a.revision, sha256: a.sha256 })),
    sourceGeneration: { provider: 'LibTV official CLI', model: 'Seedream 5.0 Pro', projectUuid: 'canvas', nodeKey: 'frame-node', taskId: 'frame-task' } });
  for (const [asset, count, role] of [[product, 0, 'product'], [cast, 2, 'cast'], [frame, 2, 'firstFrame']]) {
    const checkIds = role === 'firstFrame' ? ['asset_role_fidelity', 'identity_wardrobe_match', 'product_visible_fidelity', 'opening_action_readiness', 'eyeline_and_composition', 'no_text_watermark'] : ['asset_role_fidelity'];
    const audit = { id: asset.visualAuditId, kind: 'asset_visual_audit', assetId: asset.id, assetType: asset.assetType, assetRevision: 1, assetSha256: asset.sha256,
      decision: 'PASS', inspectionMode: 'multimodal_pixels', inspectorContextMode: 'clean_zero_context', inspectorTaskId: `isolated-fixture-${role}`,
      observedIdentityCount: count, blockerCount: 0, reviewedAt: '2026-10-20T00:00:00Z', checks: checkIds.map(id => ({ id, result: 'PASS', evidence: 'Synthetic local binding fixture only.' })) };
    await locked(audit.id, 'asset_visual_audit', `reviews/${audit.id}.json`, audit, { ...audit, revision: 1, status: 'locked', path: `reviews/${audit.id}.json`,
      checkIds, failedCheckIds: [] });
  }
  async function upload(asset, nodeKey, path) {
    const bytes = await readFile(join(root, asset.path)), url = `https://example.invalid/${asset.id}.png`;
    await json(path, { nodeKey, data: { url: [url], resourceMeta: { items: [{ hashSha1: hash(bytes, 'sha1'), mimeType: 'image/png', byteSize: bytes.length }] } } });
    return { nodeId: nodeKey, url };
  }
  const productUploadPath = 'runs/product-upload.json', castUploadPath = 'runs/cast-upload.json';
  const productUpload = await upload(product, 'product-node', productUploadPath), castUpload = await upload(cast, 'cast-node', castUploadPath);
  async function creation(asset, sources, uploads) {
    const requestPath = `runs/${asset.id}-request.json`, completionPath = `runs/${asset.id}-completion.json`, receiptPath = `runs/${asset.id}-receipt.json`;
    const prompt = `synthetic ${asset.id} fixture`, requestFingerprint = hash(prompt), outputUrl = `https://example.invalid/generated-${asset.id}.png`;
    const ratio = asset === frame ? '9:16' : '3:2';
    asset.sourceGeneration.requestFingerprint = requestFingerprint;
    const request = { prompt, promptSha256: hash(prompt), requestFingerprint, model: 'Seedream 5.0 Pro', modelKey: 'doubao-seedream-5-0-pro', executionSurface: 'official libtv CLI',
      count: 1, autoRetry: false, lint: { decision: 'PASS' }, outputSpec: { aspectRatio: ratio, quality: '2K', count: 1 },
      inputBindings: sources.map((s, i) => ({ tag: `Image${i + 1}`, artifactId: s.id, path: s.path, sha256: s.sha256 })) };
    await json(requestPath, request);
    await json(completionPath, { nodeKey: asset.sourceGeneration.nodeKey, data: { url: [outputUrl], params: { prompt, model: 'doubao-seedream-5-0-pro', settings: { quality: '2K', ratio },
      modeType: 'image2image', count: 1, imageList: uploads, imageListOrder: uploads.map(u => u.nodeId), videoList: [], audioList: [] },
      taskInfo: { taskId: asset.sourceGeneration.taskId, status: 2, loading: false } } });
    await json(receiptPath, { nodeKey: asset.sourceGeneration.nodeKey, taskId: asset.sourceGeneration.taskId, requestFingerprint, model: 'Seedream 5.0 Pro',
      output: { path: asset.path, sha256: asset.sha256, url: outputUrl } });
    return { requestPath, completionPath, receiptPath };
  }
  const castEvidence = await creation(cast, [product], [productUpload]), frameEvidence = await creation(frame, [cast, product], [castUpload, productUpload]);
  await json('project-state.json', { projectId: 'paired-scope-isolated', workflowVersion: 2, reviewPolicyVersion: 3,
    phase: 'asset_planning', activeSegmentId: null, blockedReason: null, updatedAt: '2026-10-20T00:00:00Z', artifacts });
  return { root, options: { id: 'paired-fixture', segmentId: 'segment-001', castAssetId: 'cast', productAssetId: 'product', firstFrameAssetId: 'frame',
    evidence: { productUploadPath, castUploadPath, cast: castEvidence, firstFrame: frameEvidence }, apply: false } };
}

test('paired scope accepts an isolated current story-bound segmentation as positive control', async t => {
  const { root, options } = await fixture(t);
  const result = await createPairedFirstFrameInputContract(root, options);
  assert.equal(result.status, 'DRY_RUN');
});

test('paired scope rejects a same-story segmentation with a stale semantic fingerprint', async t => {
  const { root, options } = await fixture(t, segmentation => { segmentation.storyPlanBinding.storyPlanSemanticSha256 = '0'.repeat(64); });
  await assert.rejects(createPairedFirstFrameInputContract(root, options), /paired first-frame canonical segment and story scope differ/);
});

test('paired scope rejects source windows that drift from the approved first14 seconds', async t => {
  const { root, options } = await fixture(t, segmentation => {
    segmentation.segments[0].startState.sourceStartSec = 100; segmentation.segments[0].endState.sourceEndSec = 114; segmentation.segments[0].timeRange = [100, 114];
  });
  await assert.rejects(createPairedFirstFrameInputContract(root, options), /segmentation|source|boundar|scope/i);
});

test('paired contract creation resumes an identical registered draft after interruption', async t => {
  const { root, options } = await fixture(t);
  const draft = await createPairedFirstFrameInputContract(root, options);
  const path = `planning/input-contracts/${options.id}.json`;
  await mkdir(join(root, 'planning/input-contracts'), { recursive: true });
  await writeFile(join(root, path), JSON.stringify(draft.contract, null, 2) + '\n');
  await registerArtifact(root, { id: options.id, type: 'asset_input_contract', segmentId: options.segmentId,
    revision: 1, status: 'draft', path, contractKind: 'paired_first_frame_input_contract' });
  const resumed = await createPairedFirstFrameInputContract(root, { ...options, apply: true });
  assert.ok(['CREATED', 'ALREADY_CREATED', 'RECOVERED'].includes(resumed.status));
  const state = JSON.parse(await readFile(join(root, 'project-state.json')));
  assert.equal(state.artifacts.find(a => a.id === options.id).status, 'locked');
});

test('paired creation provenance rejects completed model or setting drift from the exact image request', async t => {
  for (const mutate of [
    completion => { completion.data.params.model = 'another-image-model'; },
    completion => { completion.data.params.settings.quality = '1K'; },
    completion => { completion.data.params.settings.ratio = '16:9'; }
  ]) {
    const { root, options } = await fixture(t);
    const path = join(root, options.evidence.firstFrame.completionPath);
    const completion = JSON.parse(await readFile(path)); mutate(completion);
    await writeFile(path, JSON.stringify(completion, null, 2) + '\n');
    await assert.rejects(createPairedFirstFrameInputContract(root, options), /creation|model|setting|request|provenance/i);
  }
});

test('an exact root-verified paired contract compiles only its opening image as runtime media', async t => {
  const { root, options } = await fixture(t);
  await createPairedFirstFrameInputContract(root, { ...options, apply: true });
  const state = JSON.parse(await readFile(join(root, 'project-state.json')));
  const story = state.artifacts.find(a => a.id === 'story');
  const payload = JSON.parse(await readFile(join(root, story.path)));
  const segment = JSON.parse(await readFile(join(root, 'segments/locked.json'))).segments[0];
  const contract = await loadPairedFirstFrameInputContract(root, state, story, segment.id);
  const context = { ...state, verifiedStoryPlanId: story.id, verifiedStoryPlanPayload: payload,
    verifiedStoryPlanPayloadSha256: story.sha256 };
  const manifest = { ...compilePairedFirstFrameManifest(context, story, segment, contract),
    status: 'locked', lockedByReviewId: 'review-isolated-manifest' };
  await mkdir(join(root, 'prompts'), { recursive: true });
  const narrationText = JSON.stringify({ id: 'narration', shots: [] });
  await writeFile(join(root, 'prompts/narration.json'), narrationText);
  const narration = { id: 'narration', type: 'shot_narration', revision: 1, segmentId: segment.id,
    status: 'locked', lockedByReviewId: 'review-narration', path: 'prompts/narration.json' };
  const result = await compileSeedancePackage({ root, ...context, segments: [segment], assetManifest: manifest,
    artifacts: [...state.artifacts, narration], prompt: { id: 'prompt', type: 'seedance_prompt', revision: 1,
      segmentId: segment.id, status: 'locked', lockedByReviewId: 'review-prompt', path: 'prompts/video.txt',
      narrationSourceId: narration.id, narrationSha256: hash(narrationText) } }, segment.id);
  assert.equal(result.inputMode, 'singleImage2video');
  assert.deepEqual(result.imageInputs.map(i => i.id), ['frame']);
  assert.deepEqual(result.videoInputs, []); assert.deepEqual(result.audioInputs, []);
  assert.ok(result.excludedInputs.some(i => i.id === 'cast'));
  assert.ok(result.excludedInputs.some(i => i.id === 'product'));
  assert.equal(result.resolution, '480p'); assert.equal(result.generateAudio, true);
  assert.equal(result.duration, 14);
});
