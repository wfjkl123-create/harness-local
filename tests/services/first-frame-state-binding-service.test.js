import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sha256File } from '../../src/storage/checksum.js';
import { writeJsonAtomic } from '../../src/storage/json-store.js';
import { storyPlanSegmentationFingerprint } from '../../src/domain/story-plan.js';
import { bindFirstFrameStateManifest, verifyFirstFrameStateManifest, verifyFramesManifestSource } from '../../src/services/first-frame-state-binding-service.js';

test('paired first-frame verification rejects an invalid contract even when legacy frame fields are absent', async () => {
  await assert.rejects(verifyFirstFrameStateManifest('/unused', { reviewPolicyVersion: 3, artifacts: [] }, {
    pairedFirstFrameInputContract: { document: { kind: 'paired_first_frame_input_contract' } }
  }), /paired first-frame manifest/);
});

async function fixture() {
  const root = await mkdtemp(join(tmpdir(), 'first-frame-state-'));
  for (const dir of ['assets', 'reviews', 'planning', 'segments', 'prompts']) await mkdir(join(root, dir));
  const project = { artifacts: [] };
  async function artifact(id, type, value, extra = {}) {
    const path = `assets/${id}.json`;
    await writeJsonAtomic(join(root, path), value);
    const a = { id, type, path, revision: 1, status: 'locked', sha256: await sha256File(join(root, path)), lockedByReviewId: `review-${id}`, ...extra };
    await writeJsonAtomic(join(root, `reviews/${a.lockedByReviewId}.json`), { artifactId: id, artifactSha256: a.sha256, actor: 'human', decision: 'approved' });
    project.artifacts.push(a);
    if (extra.assetType && type !== 'asset_visual_audit') {
      a.visualAuditId = `audit-${id}`;
      const audit = { assetId: id,
        assetType: a.assetType, assetRevision: 1, assetSha256: a.sha256, decision: 'PASS', inspectionMode: 'multimodal_pixels',
        inspectorContextMode: 'clean_zero_context', inspectorTaskId: 'independent', blockerCount: 0, observedIdentityCount: 1 };
      await artifact(a.visualAuditId, 'asset_visual_audit', audit, audit);
    }
    return a;
  }
  const lead = await artifact('lead', 'project_asset', 'lead pixels', { assetType: 'character_identity_single_view', characterId: 'lead', visualContractVersion: 1 });
  const scene = await artifact('scene', 'project_asset', 'scene pixels', { assetType: 'scene_multiview' });
  const frame = await artifact('frame', 'segment_asset', 'frame pixels', { assetType: 'camera_blocking', mediaKind: 'image', segmentId: 'segment-001' });
  const inputs = [lead, scene].map(a => ({ artifactId: a.id, sha256: a.sha256, path: a.path }));
  const request = { id: 'request-frame', assetId: 'frame', segmentId: 'segment-001', profileId: 'first_frame_state_v1', operation: 'create',
    outputSpec: { count: 1 }, lint: { decision: 'PASS' }, inputBindings: inputs, requestFingerprint: 'request-fingerprint' };
  await writeJsonAtomic(join(root, 'planning/plan.json'), { requests: [request] });
  await writeFile(join(root, 'prompts/create.txt'), 'independently defined static first-frame prompt');
  const promptSha = await sha256File(join(root, 'prompts/create.txt'));
  const planSha = await sha256File(join(root, 'planning/plan.json'));
  await writeJsonAtomic(join(root, 'planning/execution.json'), [{ id: 'frame', path: 'prompts/create.txt', promptSha256: promptSha,
    requestFingerprint: request.requestFingerprint, refs: inputs.map(i => join(root, i.path)) }]);
  await writeJsonAtomic(join(root, 'planning/history.json'), { records: [{ id: 'frame', operation: 'create', outputPath: frame.path,
    outputSha256: frame.sha256, planPath: 'planning/plan.json', planSha256: planSha, promptPath: 'prompts/create.txt', promptSha256: promptSha,
    compiledRequestFingerprint: request.requestFingerprint, inputBindings: inputs }] });
  const provenance = { requestId: request.id };
  for (const [prefix, path] of [['plan', 'planning/plan.json'], ['executionManifest', 'planning/execution.json'], ['executionHistory', 'planning/history.json']]) {
    provenance[`${prefix}Path`] = path; provenance[`${prefix}Sha256`] = await sha256File(join(root, path));
  }
  const segment = { id: 'segment-001', status: 'locked', firstFrameAssetId: frame.id, firstFrameAssetSha256: frame.sha256, firstFrameProvenance: provenance };
  const storyPayload = { id: 'story', shotPlanning: { mode: 'shotlist', shots: [{ segmentId: segment.id, shotId: 'SH01', visibleCharacterIds: ['lead'] }] } };
  const story = await artifact('story', 'story_plan', storyPayload);
  const segmentation = await artifact('segmentation', 'segmentation', { segments: [segment],
    storyPlanBinding: { storyPlanId: story.id, storyPlanSemanticSha256: storyPlanSegmentationFingerprint(storyPayload) } });
  const manifest = { segmentId: segment.id, sourceArtifactIds: { segmentation: segmentation.id, shotlist: story.id },
    items: [lead, scene].map(a => ({ id: a.id, sha256: a.sha256, type: a.assetType, required: true, mediaKind: 'image' })) };
  await writeJsonAtomic(join(root, 'project-state.json'), project);
  return { root, project, segment, manifest, frame, lead, artifact };
}

test('approved canonical-derived state yields exactly one model image; sources remain review evidence', async () => {
  const f = await fixture();
  const bound = await bindFirstFrameStateManifest(f.root, f.project, f.segment, f.manifest);
  assert.equal(bound.inputMode, 'singleImage2video');
  assert.deepEqual(bound.items.filter(i => i.excludeFromGeneration !== true).map(i => i.id), ['frame']);
  assert.equal(bound.items.filter(i => i.excludeFromGeneration).length, 2);
  assert.equal(bound.firstFrameState.canonicalInputs.length, 2);
  await verifyFirstFrameStateManifest(f.root, f.project, bound);
  bound.items[0].excludeFromGeneration = false;
  await assert.rejects(verifyFirstFrameStateManifest(f.root, f.project, bound), /media or provenance binding changed/);
});

for (const [name, mutate, pattern] of [
  ['missing provenance', f => { delete f.segment.firstFrameProvenance; }, /provenance/],
  ['wrong SHA', f => { f.frame.sha256 = 'a'.repeat(64); }, /exact canonical-derived/],
  ['wrong segment', f => { f.frame.segmentId = 'segment-002'; }, /exact canonical-derived/],
  ['raw tail frame', f => { f.frame.type = 'video_segment'; }, /never a raw tail frame/],
  ['changed canonical SHA', f => { f.lead.sha256 = 'b'.repeat(64); }, /exact locked canonical/]
]) test(`first-frame rejects ${name}`, async () => {
  const f = await fixture(); mutate(f);
  await assert.rejects(bindFirstFrameStateManifest(f.root, f.project, f.segment, f.manifest), pattern);
});

test('first-frame rejects a system-approved frame', async () => {
  const f = await fixture();
  await writeJsonAtomic(join(f.root, `reviews/${f.frame.lockedByReviewId}.json`), { artifactId: f.frame.id, artifactSha256: f.frame.sha256,
    actor: 'system', machineReviewed: true, decision: 'approved' });
  await assert.rejects(bindFirstFrameStateManifest(f.root, f.project, f.segment, f.manifest), /exact human approval/);
});

test('historical first-frame manifests cannot execute after segmentation changes; revision may verify their original evidence', async () => {
  const f = await fixture();
  const bound = await bindFirstFrameStateManifest(f.root, f.project, f.segment, f.manifest);
  const old = f.project.artifacts.find(a => a.id === 'segmentation');
  const next = { ...old, id: 'segmentation-next', revision: 2 };
  f.project.artifacts.push(next);
  await assert.rejects(verifyFirstFrameStateManifest(f.root, f.project, bound), /current segmentation/);
  await verifyFirstFrameStateManifest(f.root, f.project, bound, { allowHistorical: true });
});

test('canonical source omitted from the initial manifest is restored as human-reviewed provenance only', async () => {
  const f = await fixture();
  f.manifest.items.splice(0, 1);
  const bound = await bindFirstFrameStateManifest(f.root, f.project, f.segment, f.manifest);
  const source = bound.items.find(i => i.id === f.lead.id);
  assert.equal(source.excludeFromGeneration, true);
  assert.equal(source.required, false);
  assert.equal(source.sha256, f.lead.sha256);
  await verifyFirstFrameStateManifest(f.root, f.project, bound);
});

test('legacy manifest is returned unchanged without explicit first-frame selection', async () => {
  const manifest = { items: [{ required: true }] };
  assert.equal(await bindFirstFrameStateManifest('/unused', {}, {}, manifest), manifest);
});

test('sole-frame provenance omits only an unregistered empty legacy axis placeholder', async () => {
  const f = await fixture();
  const placeholder = { id: 'segment-001-dialogue_axis_board', type: 'dialogue_axis_board',
    scope: 'segment', status: 'awaiting_review', required: true };
  f.manifest.items.push(placeholder);
  const bound = await bindFirstFrameStateManifest(f.root, f.project, f.segment, f.manifest);
  assert.equal(bound.items.some(i => i.id === placeholder.id), false);
  assert.deepEqual(bound.items.filter(i => !i.excludeFromGeneration).map(i => i.id), ['frame']);
  await verifyFirstFrameStateManifest(f.root, f.project, bound);

  f.project.artifacts.push({ id: placeholder.id, type: 'segment_asset', status: 'draft' });
  const registered = await bindFirstFrameStateManifest(f.root, f.project, f.segment, f.manifest);
  assert.equal(registered.items.find(i => i.id === placeholder.id).status, 'awaiting_review');
  f.project.artifacts.pop();
  placeholder.path = 'assets/unverified.png';
  const materialized = await bindFirstFrameStateManifest(f.root, f.project, f.segment, f.manifest);
  assert.equal(materialized.items.some(i => i.id === placeholder.id), true);
});


test('historical bridge verifies the original locked story only during revision', async () => {
  const f = await fixture();
  const bound = await bindFirstFrameStateManifest(f.root, f.project, f.segment, f.manifest);
  f.project.artifacts.push({ ...f.project.artifacts.find(a => a.id === 'story'), id: 'story-next', revision: 2 });
  await assert.rejects(verifyFirstFrameStateManifest(f.root, f.project, bound), /current Story Plan/);
  await verifyFirstFrameStateManifest(f.root, f.project, bound, { allowHistorical: true });
  const segmentation = f.project.artifacts.find(a => a.id === 'segmentation');
  const contents = JSON.parse(await (await import('node:fs/promises')).readFile(join(f.root, segmentation.path), 'utf8'));
  contents.storyPlanBinding.storyPlanSemanticSha256 = 'f'.repeat(64);
  await writeJsonAtomic(join(f.root, segmentation.path), contents);
  await assert.rejects(verifyFirstFrameStateManifest(f.root, f.project, bound, { allowHistorical: true }), /checksum changed/);
});

test('two-frame verifier rejects legacy single-frame provenance instead of crossing bridges', async () => {
  const f = await fixture();
  const bound = await bindFirstFrameStateManifest(f.root, f.project, f.segment, f.manifest);
  bound.inputMode = 'frames2video';
  await assert.rejects(verifyFirstFrameStateManifest(f.root, f.project, bound), /must not contain firstFrameState/);
  delete bound.firstFrameState;
  await assert.rejects(verifyFirstFrameStateManifest(f.root, f.project, bound), /exactly two first\/last/);
});


test('official manifest bridge maps locked endpoint successors and keeps canon as evidence only', async () => {
  const f = await fixture();
  const last = await f.artifact('last-state', 'segment_asset', 'different end pixels', { assetType: 'camera_blocking', mediaKind: 'image', segmentId: 'segment-001' });
  const story = f.project.artifacts.find(asset => asset.id === 'story');
  for (const asset of [f.frame, last]) Object.assign(asset, { storyPlanId: story.id, storyPlanSha256: story.sha256 });
  // Neither endpoint survived generic type-based selection; the exact bridge must append both.
  f.manifest.items.push({ id: 'segment-001-camera_blocking', type: 'camera_blocking',
    status: 'awaiting_review', scope: 'segment', segmentId: 'segment-001' });
  const segment = { id: 'segment-001', frameControlCandidate: { mode: 'frames2video', plannedMediaCount: 2,
    mediaOrder: ['first_frame', 'last_frame'], firstFrameAssetId: 'old-start', lastFrameAssetId: 'old-end' } };
  const bound = await bindFirstFrameStateManifest(f.root, f.project, segment, f.manifest,
    { resolvedAssetSuccessorMap: { 'old-start': f.frame.id, 'old-end': last.id } });
  assert.equal(bound.inputMode, 'frames2video');
  assert.equal(bound.items.some(item => item.id === 'segment-001-camera_blocking'), false);
  assert.deepEqual(bound.items.filter(item => !item.excludeFromGeneration).map(item => item.id), [f.frame.id, last.id]);
  assert.equal(bound.frameControlContract.lastFrameSha256, last.sha256);
  await verifyFirstFrameStateManifest(f.root, f.project, bound);
  await writeJsonAtomic(join(f.root, `reviews/${last.lockedByReviewId}.json`), { artifactId: last.id,
    artifactSha256: last.sha256, actor: 'system', machineReviewed: true, decision: 'approved' });
  await assert.rejects(verifyFirstFrameStateManifest(f.root, f.project, bound), /exact human approval/);
});


test('explicit human axis evidence appends without runtime transfer and rejects cross-story or system approval', async () => {
  const f = await fixture();
  const story = f.project.artifacts.find(asset => asset.id === 'story');
  const last = await f.artifact('last-state', 'segment_asset', 'last pixels', { assetType: 'camera_blocking', mediaKind: 'image', segmentId: f.segment.id });
  const axis = await f.artifact('axis-state', 'segment_asset', 'axis pixels', { assetType: 'dialogue_axis_board', mediaKind: 'image', segmentId: f.segment.id,
    storyPlanId: story.id, storyPlanSha256: story.sha256 });
  for (const asset of [f.frame, last]) Object.assign(asset, { storyPlanId: story.id, storyPlanSha256: story.sha256 });
  f.manifest.items.push({ id: 'segment-001-dialogue_axis_board', type: 'dialogue_axis_board', status: 'awaiting_review' });
  const segment = { id: f.segment.id, frameControlCandidate: { mode: 'frames2video', plannedMediaCount: 2,
    mediaOrder: ['first_frame', 'last_frame'], firstFrameAssetId: f.frame.id, lastFrameAssetId: last.id } };
  const bind = () => bindFirstFrameStateManifest(f.root, f.project, segment, f.manifest, { axisEvidenceAssetId: axis.id });
  delete axis.visualAuditId; // Official reverse-linked exact audit exists without editing the locked asset descriptor.
  const bound = await bind();
  assert.equal(bound.items.find(item => item.id === axis.id).visualAuditId, 'audit-axis-state');
  assert.deepEqual(bound.items.filter(item => !item.excludeFromGeneration).map(item => item.id), [f.frame.id, last.id]);
  const item = bound.items.find(item => item.id === axis.id);
  assert.equal(item.requiredEvidence, true);
  assert.equal(item.excludeFromGeneration, true);
  assert.equal(bound.items.some(item => item.id === 'segment-001-dialogue_axis_board'), false);
  await verifyFirstFrameStateManifest(f.root, f.project, bound);
  item.excludeFromGeneration = false;
  await assert.rejects(verifyFirstFrameStateManifest(f.root, f.project, bound), /exactly two|non-runtime scope/);
  axis.storyPlanSha256 = 'f'.repeat(64);
  await assert.rejects(bind(), /exact current story-bound/);
  axis.storyPlanSha256 = story.sha256;
  await writeJsonAtomic(join(f.root, `reviews/${axis.lockedByReviewId}.json`), { artifactId: axis.id,
    artifactSha256: axis.sha256, actor: 'system', machineReviewed: true, decision: 'approved' });
  await assert.rejects(bind(), /exact human approval/);
});


test('reviewed frames source checks reject segmentation/story mismatch and unaudited endpoint', async () => {
  const f = await fixture();
  const story = f.project.artifacts.find(asset => asset.id === 'story');
  const last = await f.artifact('last-state', 'segment_asset', 'last pixels', { assetType: 'camera_blocking', mediaKind: 'image', segmentId: f.segment.id });
  for (const asset of [f.frame, last]) Object.assign(asset, { storyPlanId: story.id, storyPlanSha256: story.sha256 });
  const segment = { id: f.segment.id, frameControlCandidate: { mode: 'frames2video', plannedMediaCount: 2,
    mediaOrder: ['first_frame', 'last_frame'], firstFrameAssetId: f.frame.id, lastFrameAssetId: last.id } };
  const storyPayload = JSON.parse(await (await import('node:fs/promises')).readFile(join(f.root, story.path), 'utf8'));
  const segmentation = await f.artifact('frames-segmentation', 'segmentation', { segments: [segment],
    storyPlanBinding: { storyPlanId: story.id, storyPlanSemanticSha256: storyPlanSegmentationFingerprint(storyPayload) } }, { revision: 2 });
  f.manifest.sourceArtifactIds.segmentation = segmentation.id;
  const bound = await bindFirstFrameStateManifest(f.root, f.project, segment, f.manifest);
  await verifyFramesManifestSource(f.root, f.project, bound, segmentation);
  bound.sourceArtifactIds.segmentation = 'different-segmentation';
  await assert.rejects(verifyFramesManifestSource(f.root, f.project, bound, segmentation), /exact current segmentation/);
  bound.sourceArtifactIds.segmentation = segmentation.id;
  last.storyPlanSha256 = 'f'.repeat(64);
  await assert.rejects(verifyFramesManifestSource(f.root, f.project, bound, segmentation), /Story Plan checksum/);
  last.storyPlanSha256 = story.sha256;
  f.project.artifacts = f.project.artifacts.filter(asset => asset.id !== last.visualAuditId);
  await assert.rejects(verifyFramesManifestSource(f.root, f.project, bound, segmentation), /requires a locked asset_visual_audit/);
});

// Real history retains camera_blocking create profile and a rejected full-detail source;
// the independently human-approved alias adopts exactly those bytes for medium scope.
async function reuseFixture() {
  const f = await fixture();
  const { createHash } = await import('node:crypto');
  const { readJson } = await import('../../src/storage/json-store.js');
  // Locked binary pixels, not a filename claiming an image.
  f.frame.path = 'assets/frame.png';
  await writeFile(join(f.root, f.frame.path), Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2n5sAAAAASUVORK5CYII=', 'base64'));
  f.frame.sha256 = await sha256File(join(f.root, f.frame.path));
  async function refresh(a, value) {
    await writeJsonAtomic(join(f.root, a.path), value);
    a.sha256 = await sha256File(join(f.root, a.path));
    await writeJsonAtomic(join(f.root, `reviews/${a.lockedByReviewId}.json`), {
      artifactId: a.id, artifactSha256: a.sha256, actor: 'human', decision: 'approved' });
  }
  const product = await f.artifact('product', 'project_asset', 'product pixels', { assetType: 'product_reference' });
  const shoulder = await f.artifact('shoulder', 'project_asset', 'shoulder pixels', { assetType: 'product_reference' });
  const inputs = [f.lead, f.project.artifacts.find(a => a.id === 'scene'), product, shoulder]
    .map(a => ({ artifactId: a.id, path: a.path, sha256: a.sha256,
      ...(a.id === f.lead.id ? { primaryRole: 'only inner face identity', transfer: ['only inner face identity'],
        ignore: ['clothing wardrobe and portrait background'] } : {}) }));
  const scopePath = 'planning/scope.json';
  await writeJsonAtomic(join(f.root, scopePath), { kind: 'user_shot_acceptance_scope_confirmation', shotId: 'SH01',
    answer: 'medium only', productSpecificationUnchanged: true, deferredToShoulderCloseup: ['hook and seven loops'] });
  const alias = await f.artifact('frame-medium', 'segment_asset', 'frame pixels', {
    path: f.frame.path, assetType: 'camera_blocking', mediaKind: 'image', segmentId: f.segment.id,
    reuseSourceAssetId: f.frame.id, unchangedPixels: true, acceptanceScopeEvidencePath: scopePath });
  await writeFile(join(f.root, f.frame.path), Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2n5sAAAAASUVORK5CYII=', 'base64'));
  alias.sha256 = f.frame.sha256;
  await writeJsonAtomic(join(f.root, `reviews/${alias.lockedByReviewId}.json`), {
    artifactId: alias.id, artifactSha256: alias.sha256, actor: 'human', decision: 'approved' });
  const audit = f.project.artifacts.find(a => a.id === alias.visualAuditId);
  const auditPayload = await readJson(join(f.root, audit.path));
  audit.assetSha256 = alias.sha256; auditPayload.assetSha256 = alias.sha256;
  auditPayload.scope = { shotId: 'SH01', evidencePath: scopePath, userAnswer: 'medium only', mediumShotOnly: true,
    unchangedPixels: true, reuseSourceAssetId: f.frame.id, deferred: ['hook and seven loops'] };
  await refresh(audit, auditPayload);
  const prompt = 'actual historically executed camera-blocking prompt';
  const promptSha256 = createHash('sha256').update(prompt).digest('hex');
  const request = { id: 'request-frame', atomicAssetId: f.frame.id, profileId: 'camera_blocking_v1',
    segmentId: f.segment.id, operation: 'create', count: 1, outputSpec: { frameCount: 1 }, lint: { decision: 'PASS' },
    requestFingerprint: 'exact-create-request', promptSha256, prompt, inputBindings: inputs };
  Object.assign(f.frame, { status: 'draft', requestFingerprint: request.requestFingerprint, promptSha256,
    canonicalSourceIds: inputs.map(i => i.artifactId) });
  const failedSourceAudit = f.project.artifacts.find(a => a.id === f.frame.visualAuditId);
  const failedPayload = await readJson(join(f.root, failedSourceAudit.path));
  failedPayload.decision = 'FAIL'; failedPayload.blockerCount = 1;
  Object.assign(failedSourceAudit, { decision: 'FAIL', blockerCount: 1 });
  await refresh(failedSourceAudit, failedPayload);
  const creationStory = f.project.artifacts.find(a => a.id === 'story');
  const capability = await f.artifact('capability', 'capability_manifest', { story: creationStory.id }, {
    storyPlanId: creationStory.id, storyPlanSha256: creationStory.sha256 });
  await writeJsonAtomic(join(f.root, 'planning/plan.json'), { requests: [request],
    capabilityBinding: { id: capability.id, storyPlanId: creationStory.id, storyPlanSha256: creationStory.sha256 } });
  const receipt = { kind: 'actual_builtin_image_tool_receipt', tool: 'image_gen.imagegen',
    requestFingerprint: request.requestFingerprint, promptSha256, actualPrompt: prompt,
    actualReferencedImagePaths: inputs.map(i => join(f.root, i.path)), outputPath: f.frame.path,
    outputSha256: f.frame.sha256, userAccepted: false };
  await writeJsonAtomic(join(f.root, 'planning/receipt.json'), receipt);
  const story = f.project.artifacts.find(a => a.id === 'story');
  const reuse = { kind: 'reviewed_static_frame_reuse', version: 1, profileId: 'reviewed_static_reuse_v1',
    assetId: alias.id, assetSha256: alias.sha256, sourceAssetId: f.frame.id, sourceAssetSha256: f.frame.sha256,
    storyPlanId: story.id, storyPlanSha256: story.sha256, sourceProfileId: request.profileId,
    initialVisibleStateOnly: true, unverifiedProductMicrostructure: true,
    scopeEvidencePath: scopePath, scopeEvidenceSha256: await sha256File(join(f.root, scopePath)),
    canonicalInputRoles: { lead: 'identity', scene: 'scene', product: 'product_appearance', shoulder: 'product_structure' } };
  await writeJsonAtomic(join(f.root, 'planning/reuse.json'), reuse);
  const provenance = { profileId: 'reviewed_static_reuse_v1', requestId: request.id };
  for (const [prefix, path] of [['plan', 'planning/plan.json'], ['toolReceipt', 'planning/receipt.json'], ['reviewedStaticReuse', 'planning/reuse.json']]) {
    provenance[`${prefix}Path`] = path; provenance[`${prefix}Sha256`] = await sha256File(join(f.root, path));
  }
  Object.assign(f.segment, { firstFrameAssetId: alias.id, firstFrameAssetSha256: alias.sha256, firstFrameProvenance: provenance });
  const segmentation = f.project.artifacts.find(a => a.id === 'segmentation');
  const segmentationPayload = await readJson(join(f.root, segmentation.path));
  segmentationPayload.segments = [f.segment];
  await refresh(segmentation, segmentationPayload);
  async function rewrite(prefix, value) {
    const path = provenance[`${prefix}Path`];
    await writeJsonAtomic(join(f.root, path), value);
    provenance[`${prefix}Sha256`] = await sha256File(join(f.root, path));
    await refresh(segmentation, segmentationPayload);
  }
  return { ...f, alias, product, shoulder, receipt, reuse, request, rewrite };
}

test('explicit reviewed static adoption preserves original profile and failed source; runtime is alias only', async () => {
  const f = await reuseFixture();
  const bound = await bindFirstFrameStateManifest(f.root, f.project, f.segment, f.manifest);
  assert.deepEqual(bound.items.filter(i => !i.excludeFromGeneration).map(i => i.id), [f.alias.id]);
  assert.equal(bound.firstFrameState.profileId, 'reviewed_static_reuse_v1');
  assert.equal(bound.firstFrameState.unverifiedProductMicrostructure, true);
  assert.equal(f.frame.status, 'draft');
  assert.equal(f.request.profileId, 'camera_blocking_v1');
  assert.equal(f.receipt.userAccepted, false);
  await verifyFirstFrameStateManifest(f.root, f.project, bound);
});

for (const [name, mutate, pattern] of [
  ['raw tail source', async f => { f.frame.provenance = 'raw_tail_frame'; }, /never raw video/],
  ['failed-video source', async f => { f.frame.sourceVideoId = 'failed-run'; }, /never raw video/],
  ['changed source SHA', async f => { f.frame.sha256 = 'a'.repeat(64); }, /same-byte/],
  ['scope overclaim', async f => { f.reuse.unverifiedProductMicrostructure = false; await f.rewrite('reviewedStaticReuse', f.reuse); }, /same-byte/],
  ['wrong current story', async f => { f.reuse.storyPlanSha256 = 'a'.repeat(64); await f.rewrite('reviewedStaticReuse', f.reuse); }, /current story/],
  ['receipt prompt differs', async f => { f.receipt.actualPrompt += ' invented'; await f.rewrite('toolReceipt', f.receipt); }, /tool receipt provenance/],
  ['receipt image order differs', async f => { f.receipt.actualReferencedImagePaths.reverse(); await f.rewrite('toolReceipt', f.receipt); }, /complete actual canonical/],
  ['receipt output differs', async f => { f.receipt.outputSha256 = 'a'.repeat(64); await f.rewrite('toolReceipt', f.receipt); }, /tool receipt provenance/],
  ['missing product structure', async f => { delete f.reuse.canonicalInputRoles.shoulder; await f.rewrite('reviewedStaticReuse', f.reuse); }, /complete actual canonical/],
  ['unreviewed product', async f => { f.product.status = 'draft'; }, /must be locked/],
  ['unapproved alias', async f => { f.alias.status = 'awaiting_review'; }, /must be locked/],
  ['system-approved alias', async f => { await writeJsonAtomic(join(f.root, `reviews/${f.alias.lockedByReviewId}.json`), {
    artifactId: f.alias.id, artifactSha256: f.alias.sha256, actor: 'system', machineReviewed: true, decision: 'approved' }); }, /exact human approval/]
]) test(`reviewed static adoption rejects ${name}`, async () => {
  const f = await reuseFixture(); await mutate(f);
  await assert.rejects(bindFirstFrameStateManifest(f.root, f.project, f.segment, f.manifest), pattern);
});


test('reviewed static adoption infers only omitted mediaKind from locked actual PNG bytes', async () => {
  const f = await reuseFixture();
  delete f.alias.mediaKind; delete f.frame.mediaKind;
  const bound = await bindFirstFrameStateManifest(f.root, f.project, f.segment, f.manifest);
  assert.equal(bound.items.find(i => i.id === f.alias.id).mediaKind, 'image');
  await verifyFirstFrameStateManifest(f.root, f.project, bound);
});

test('reviewed static adoption refuses explicit video metadata even on an image', async () => {
  const f = await reuseFixture(); f.alias.mediaKind = 'video';
  await assert.rejects(bindFirstFrameStateManifest(f.root, f.project, f.segment, f.manifest), /never a raw tail/);
});

test('reviewed static adoption refuses fake image bytes despite consistent human file checksum', async () => {
  const f = await reuseFixture();
  await writeFile(join(f.root, f.alias.path), 'not an image');
  const sha = await sha256File(join(f.root, f.alias.path));
  f.alias.sha256 = sha; f.frame.sha256 = sha; f.segment.firstFrameAssetSha256 = sha;
  f.reuse.assetSha256 = sha; f.reuse.sourceAssetSha256 = sha;
  await f.rewrite('reviewedStaticReuse', f.reuse);
  await writeJsonAtomic(join(f.root, `reviews/${f.alias.lockedByReviewId}.json`), {
    artifactId: f.alias.id, artifactSha256: sha, actor: 'human', decision: 'approved' });
  const audit = f.project.artifacts.find(a => a.id === f.alias.visualAuditId); audit.assetSha256 = sha;
  await assert.rejects(bindFirstFrameStateManifest(f.root, f.project, f.segment, f.manifest), /actual PNG\/JPEG/);
});


test('reviewed static reuse accepts formally supported front-face-closeup profile without relabeling its audit', async () => {
  const f = await reuseFixture();
  f.lead.assetType = 'character_front_face_closeup_v1';
  const { readJson } = await import('../../src/storage/json-store.js');
  const audit = f.project.artifacts.find(a => a.id === f.lead.visualAuditId);
  const payload = await readJson(join(f.root, audit.path));
  payload.assetType = f.lead.assetType; audit.assetType = f.lead.assetType;
  await writeJsonAtomic(join(f.root, audit.path), payload);
  audit.sha256 = await sha256File(join(f.root, audit.path));
  await writeJsonAtomic(join(f.root, `reviews/${audit.lockedByReviewId}.json`), {
    artifactId: audit.id, artifactSha256: audit.sha256, actor: 'human', decision: 'approved' });
  const bound = await bindFirstFrameStateManifest(f.root, f.project, f.segment, f.manifest);
  assert.deepEqual(bound.items.filter(i => !i.excludeFromGeneration).map(i => i.id), [f.alias.id]);
  assert.equal(f.lead.assetType, 'character_front_face_closeup_v1');
  await verifyFirstFrameStateManifest(f.root, f.project, bound);
});

test('reviewed static reuse refuses expanding canonical inner-face inputs to wardrobe authority', async () => {
  const f = await reuseFixture(); f.request.inputBindings[0].transfer.push('hair and wardrobe');
  const { readJson } = await import('../../src/storage/json-store.js');
  const plan = await readJson(join(f.root, f.segment.firstFrameProvenance.planPath));
  plan.requests = [f.request]; await f.rewrite('plan', plan);
  await assert.rejects(bindFirstFrameStateManifest(f.root, f.project, f.segment, f.manifest), /inner face only/);
});
