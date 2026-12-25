import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, symlink, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { initializeProject } from '../../src/services/project-service.js';
import { writeJsonAtomic } from '../../src/storage/json-store.js';
import { readOperationSpec, checkOperationSpec } from '../../src/services/operation-spec-service.js';
import { getResumeContext } from '../../src/services/resume-context-service.js';
import { runCheckOperationSpec } from '../../src/commands/check-operation-spec.js';
import { fullWindowTimeMapping } from '../../src/domain/generation-window-trim.js';

import { NO_SYMLINK } from '../helpers/platform.js';
const spec = () => ({ schemaVersion: 1, projectId: 'SPEC', revision: 2, mode: 'production', purpose: 'quality only',
  source: { path: 'brief/confirmed-decision.md', reason: 'user confirmed quality edit' },
  allowedChanges: ['image_quality', 'color'], invariants: ['identity', 'product_structure'],
  parameters: { resolution: '480p', ratio: '9:16' }, references: [] });
const proposal = () => ({ specRevision: 2, changeCategory: 'correction', changes: ['image_quality'],
  parameters: { resolution: '480p', ratio: '9:16' }, boundReferenceIds: [] });
const codes = result => result.issues.map(issue => issue.code);

test('scoped generation references require only the current unit while forbidding wrong-unit bindings',()=>{
  const s=spec();s.references=['one','two'].map((id,i)=>({id,purpose:'approved frame',forbiddenTransfer:[],bindingStatus:'recorded',sha256:String(i+1).repeat(64),appliesToSegmentIds:[id]}));
  const p={...proposal(),boundReferenceIds:['one'],fingerprint:{segmentId:'one',inputMedia:{images:[{id:'one',sha256:'1'.repeat(64)}],videos:[],audio:[]}}};
  assert.equal(checkOperationSpec(s,p).status,'consistent');
  assert(codes(checkOperationSpec(s,{...p,boundReferenceIds:['two'],fingerprint:{...p.fingerprint,inputMedia:{images:[{id:'two',sha256:'2'.repeat(64)}],videos:[],audio:[]}}})).includes('reference_outside_segment_scope'));
  assert(codes(checkOperationSpec(s,{...p,fingerprint:{inputMedia:p.fingerprint.inputMedia}})).includes('reference_scope_segment_missing'));
  assert.throws(()=>checkOperationSpec({...s,references:[{...s.references[0],appliesToSegmentIds:[]}]},p),/segment scope/);
});

test('analysis-only image/audio evidence verifies files, rejects byte aliases in all buckets and enforces sound',async()=>{
  const {assertLibTvOperationSpec}=await import('../../src/services/operation-spec-service.js');const root=await fixture();const bytes='original authority evidence';await writeFile(join(root,'brief/authority.png'),bytes);const digest=createHash('sha256').update(bytes).digest('hex');
  const s=spec();s.parameters={...s.parameters,model:'star-video2.5-draft',enableSound:true,generateAudio:true};s.references=[{id:'authority',purpose:'analysis only',forbiddenTransfer:['source appearance as runtime input'],bindingStatus:'recorded',executionRole:'analysis_only_evidence',generationInputAllowed:false,mediaKind:'image',path:'brief/authority.png',sha256:digest},{id:'frame-one',purpose:'target',forbiddenTransfer:[],bindingStatus:'recorded',appliesToSegmentIds:['one'],sha256:'1'.repeat(64)},{id:'frame-two',purpose:'target',forbiddenTransfer:[],bindingStatus:'recorded',appliesToSegmentIds:['two'],sha256:'2'.repeat(64)}];await writeJsonAtomic(join(root,'brief/operation-spec.json'),s);
  const audioBytes='original analysis audio';await writeFile(join(root,'brief/audio.wav'),audioBytes);const audioSha=createHash('sha256').update(audioBytes).digest('hex');s.references.push({id:'analysis-audio',purpose:'analysis only',forbiddenTransfer:['old speech'],bindingStatus:'recorded',executionRole:'analysis_only_evidence',generationInputAllowed:false,mediaKind:'audio',path:'brief/audio.wav',sha256:audioSha});await writeJsonAtomic(join(root,'brief/operation-spec.json'),s);
  const request={input:{resolution:'480p',ratio:'9:16',duration:4,generateAudio:true},fingerprint:{segmentId:'one',generationContract:{request:{enableSound:true}},inputMedia:{images:[{id:'frame-one',sha256:'1'.repeat(64)}],videos:[],audio:[]}}};
  assert.equal((await assertLibTvOperationSpec(root,request,'star-video2.5-draft')).status,'consistent');
  for(const bucket of ['images','videos','audio'])for(const sha256 of [digest,audioSha]){const x=structuredClone(request);x.fingerprint.inputMedia[bucket].push({id:'alias',sha256});await assert.rejects(assertLibTvOperationSpec(root,x,'star-video2.5-draft'),/forbidden_input_asset_authority/);}
  const wrong=structuredClone(request);wrong.fingerprint.inputMedia.images=[{id:'frame-two',sha256:'2'.repeat(64)}];await assert.rejects(assertLibTvOperationSpec(root,wrong,'star-video2.5-draft'),/reference_outside_segment_scope/);
  const partial=structuredClone(request);delete partial.fingerprint.inputMedia.audio;await assert.rejects(assertLibTvOperationSpec(root,partial,'star-video2.5-draft'),/reference_binding_not_recorded/);
  const muted=structuredClone(request);muted.input.generateAudio=false;muted.fingerprint.generationContract.request.enableSound=false;await assert.rejects(assertLibTvOperationSpec(root,muted,'star-video2.5-draft'),/parameter_drift/);
  await writeFile(join(root,'brief/authority.png'),'changed');await assert.rejects(assertLibTvOperationSpec(root,request,'star-video2.5-draft'),/file SHA changed/);
});
async function fixture() {
  const root = await mkdtemp(join(tmpdir(), 'operation-spec-'));
  await initializeProject(root, { projectId: 'SPEC', workflowVersion: 1 });
  return root;
}

async function unitCoverageFixture() {
  const root = await fixture();
  const state = JSON.parse(await readFile(join(root, 'project-state.json')));
  const segments = [0, 1, 2].map(i => ({ id: `segment-00${i + 1}`, status: 'locked', lockedByReviewId: 'segment-review',
    duration: 3, timeRange: [3 * i, 3 * i + 3], generationCoverage: {
      durationSec: 4, retainedSourceDurationSec: 3, sourceClockPreserved: true, finalEditTrimLocalSec: [0, 3] } }));
  const bytes = JSON.stringify({ segments });
  const segmentation = { id: 'unit-segmentation', type: 'segmentation', revision: 1, status: 'locked',
    path: 'brief/units.json', sha256: createHash('sha256').update(bytes).digest('hex'), lockedByReviewId: 'unit-review' };
  await writeFile(join(root, segmentation.path), bytes);
  await writeJsonAtomic(join(root, 'reviews/unit-review.json'), { actor: 'human', decision: 'approved',
    artifactId: segmentation.id, artifactSha256: segmentation.sha256 });
  state.artifacts.push(segmentation);
  await writeJsonAtomic(join(root, 'project-state.json'), state);
  const s = spec(); s.parameters = { resolution: '480p', aspectRatio: '9:16', durationSec: 9 };
  s.executionUnits = { authority: 'locked_segmentation_generation_coverage', segmentationId: segmentation.id,
    segmentationSha256: segmentation.sha256, finalDurationParameter: 'durationSec' };
  await writeJsonAtomic(join(root, 'brief/operation-spec.json'), s);
  const inspected = { input: { resolution: '480p', ratio: '9:16', duration: 4 },
    fingerprint: { segmentId: 'segment-001', inputMedia: { images: [], videos: [], audios: [] } } };
  return { root, state, s, segmentation, inspected };
}

test('LibTV final duration and aspectRatio aliases use explicit locked unit coverage without relaxing final specifications', async () => {
  const { assertLibTvOperationSpec } = await import('../../src/services/operation-spec-service.js');
  const { root, s, inspected } = await unitCoverageFixture();
  const result = await assertLibTvOperationSpec(root, inspected, 'Seedance 2.0');
  assert.equal(result.executionUnitDurationSec, 4);
  assert.equal(result.finalDurationSec, 9);
  assert.ok(result.checkedParameters.includes('aspectRatio'));
  assert.ok(result.checkedParameters.includes('durationSec'));
  await assert.rejects(assertLibTvOperationSpec(root, { ...inspected, input: { ...inspected.input, duration: 9 } }, 'Seedance 2.0'), /execution_unit_duration_drift/);
  await assert.rejects(assertLibTvOperationSpec(root, { ...inspected, fingerprint: { ...inspected.fingerprint,
    generationContract: { request: { ratio: '16:9', duration: 4 } } } }, 'Seedance 2.0'), /parameter_drift/);
  await assert.rejects(assertLibTvOperationSpec(root, { ...inspected, fingerprint: { ...inspected.fingerprint, segmentId: 'unknown' } }, 'Seedance 2.0'), /does not include/);
  const wrong = structuredClone(s); wrong.parameters.durationSec = 10;
  await writeJsonAtomic(join(root, 'brief/operation-spec.json'), wrong);
  await assert.rejects(assertLibTvOperationSpec(root, inspected, 'Seedance 2.0'), /final duration/);
  wrong.parameters.durationSec = 9; wrong.executionUnits.segmentationSha256 = 'f'.repeat(64);
  await writeJsonAtomic(join(root, 'brief/operation-spec.json'), wrong);
  await assert.rejects(assertLibTvOperationSpec(root, inspected, 'Seedance 2.0'), /exact locked segmentation SHA/);
  delete wrong.executionUnits;
  await writeJsonAtomic(join(root, 'brief/operation-spec.json'), wrong);
  await assert.rejects(assertLibTvOperationSpec(root, inspected, 'Seedance 2.0'), /parameter_drift/);
});

test('complete 4-second retiming binds 20/19/21 source frames and exact fingerprint, preserving final two seconds', async () => {
  const { assertLibTvOperationSpec } = await import('../../src/services/operation-spec-service.js');
  const { root, state, s, segmentation, inspected } = await unitCoverageFixture();
  const segments = [[0, 20], [20, 39], [39, 60]].map(([start, end], i) => ({
    id: `segment-00${i + 1}`, status: 'locked', lockedByReviewId: 'segment-review',
    duration: end / 30 - start / 30, timeRange: [start / 30, end / 30],
    startState: { sourceStartFrame: start, sourceStartSec: start / 30 },
    endState: { sourceEndFrameExclusive: end, sourceEndSec: end / 30 },
    generationCoverage: { mappingKind: 'full_window_retime', durationSec: 4, generatedWindowSec: [0, 4],
      sourceFrameRange: [start, end], sourceFps: 30, outputFrameCount: end - start,
      samplingRule: 'durationSec*i/outputFrameCount', requiresActionCorrespondence: true }
  }));
  const bytes = JSON.stringify({ segments });
  segmentation.sha256 = createHash('sha256').update(bytes).digest('hex');
  s.parameters.durationSec = 2; s.executionUnits.segmentationSha256 = segmentation.sha256;
  await writeFile(join(root, segmentation.path), bytes);
  await writeJsonAtomic(join(root, 'reviews/unit-review.json'), { actor: 'human', decision: 'approved',
    artifactId: segmentation.id, artifactSha256: segmentation.sha256 });
  await writeJsonAtomic(join(root, 'project-state.json'), state);
  await writeJsonAtomic(join(root, 'brief/operation-spec.json'), s);
  for (const segment of segments) {
    const fingerprint = { ...inspected.fingerprint, segmentId: segment.id,
      postprocessTimeMapping: fullWindowTimeMapping(segment, 4, segment.duration) };
    const request = { ...inspected, fingerprint };
    const result = await assertLibTvOperationSpec(root, request, 'star-video2-fast');
    assert.equal(result.executionUnitDurationSec, 4);
    assert.equal(result.finalDurationSec, 2);
    await assert.rejects(assertLibTvOperationSpec(root, { ...request, fingerprint: { ...fingerprint,
      postprocessTimeMapping: { ...fingerprint.postprocessTimeMapping, generatedWindowSec: [0, segment.duration] }
    } }, 'star-video2-fast'), /differs from execution fingerprint/);
    await assert.rejects(assertLibTvOperationSpec(root, { ...request, fingerprint: { ...fingerprint,
      postprocessTimeMapping: undefined } }, 'star-video2-fast'), /differs from execution fingerprint/);
  }
});

test('analysis and local reuse verifies exact current source and forbids every model input alias', async () => {
  const { assertLibTvOperationSpec } = await import('../../src/services/operation-spec-service.js');
  const root = await fixture();
  const state = JSON.parse(await readFile(join(root, 'project-state.json')));
  const bytes = 'analysis-only source';
  const source = { id: 'source', type: 'reference_video', revision: 1, status: 'locked', path: 'brief/source.mp4',
    sha256: createHash('sha256').update(bytes).digest('hex'), lockedByReviewId: 'source-review' };
  state.artifacts.push(source);
  await writeFile(join(root, source.path), bytes);
  await writeJsonAtomic(join(root, 'reviews/source-review.json'), { actor: 'human', decision: 'approved',
    artifactId: source.id, artifactSha256: source.sha256 });
  const s = spec(); s.references = [{ id: source.id, sha256: source.sha256, purpose: 'analysis, depth derivation and local source reuse',
    forbiddenTransfer: ['source RGB'], bindingStatus: 'recorded', executionRole: 'analysis_and_local_reuse', generationInputAllowed: false }];
  await writeJsonAtomic(join(root, 'project-state.json'), state);
  await writeJsonAtomic(join(root, 'brief/operation-spec.json'), s);
  const request = { input: { resolution: '480p', ratio: '9:16' }, fingerprint: { segmentId: 'segment-001',
    inputMedia: { images: [], videos: [], audio: [] } } };
  assert.equal((await assertLibTvOperationSpec(root, request, 'star-video2-fast')).status, 'consistent');
  for (const bucket of ['images', 'videos', 'audio', 'unexpected']) {
    for (const id of [source.id, 'same-byte-alias']) {
      const bad = structuredClone(request);
      bad.fingerprint.inputMedia[bucket] = [{ id, sha256: source.sha256 }];
      await assert.rejects(assertLibTvOperationSpec(root, bad, 'star-video2-fast'), /forbidden_analysis_source_input/);
    }
  }
  const incomplete = structuredClone(request); delete incomplete.fingerprint.inputMedia.audio;
  await assert.rejects(assertLibTvOperationSpec(root, incomplete, 'star-video2-fast'), /reference_binding_not_recorded/);
  for (const change of ['wrong SHA', 'historical', 'invalid type', 'draft', 'invalidated']) {
    const altered = structuredClone(state);
    if (change === 'wrong SHA') altered.artifacts[0].sha256 = 'f'.repeat(64);
    if (change === 'historical') altered.artifacts.push({ ...source, id: 'source-successor', revision: 2, supersedesArtifactId: source.id });
    if (change === 'invalid type') altered.artifacts[0].type = 'project_asset';
    if (change === 'draft') altered.artifacts[0].status = 'draft';
    if (change === 'invalidated') altered.artifacts[0].invalidatedByScopeRevisionId = 'revision-2';
    await writeJsonAtomic(join(root, 'project-state.json'), altered);
    await assert.rejects(assertLibTvOperationSpec(root, request, 'star-video2-fast'), /reference_binding_not_recorded/, change);
  }
  await writeJsonAtomic(join(root, 'project-state.json'), state);
  await writeFile(join(root, source.path), 'changed bytes');
  await assert.rejects(assertLibTvOperationSpec(root, request, 'star-video2-fast'), /checksum|changed|sha256/i);
  const noFlag = structuredClone(s); delete noFlag.references[0].generationInputAllowed;
  await writeJsonAtomic(join(root, 'brief/operation-spec.json'), noFlag);
  await assert.rejects(assertLibTvOperationSpec(root, request, 'star-video2-fast'), /generationInputAllowed false/);
});

test('explicit reviewed depth derivatives require exact source/segment provenance and exclude local-only media', async () => {
  const { assertLibTvOperationSpec } = await import('../../src/services/operation-spec-service.js');
  const { root, state, s, segmentation, inspected } = await unitCoverageFixture();
  const digest = text => createHash('sha256').update(text).digest('hex');
  const source = { id: 'depth-source', type: 'reference_video', revision: 1, status: 'locked',
    path: 'brief/depth-source.mp4', sha256: digest('source'), lockedByReviewId: 'depth-source-review' };
  const depth = { id: 'depth-input', type: 'segment_asset', assetType: 'depth_video_reference', mediaKind: 'video',
    segmentId: 'segment-001', revision: 1, status: 'locked', path: 'brief/depth.mp4', sha256: digest('depth'),
    lockedByReviewId: 'depth-review', sourceVideoId: source.id, sourceVideoSha256: source.sha256,
    segmentationId: segmentation.id, segmentationSha256: segmentation.sha256 };
  const audit = { id: 'depth-pixel-audit', type: 'asset_visual_audit', status: 'locked', assetId: depth.id,
    assetType: depth.assetType, assetRevision: 1, assetSha256: depth.sha256, decision: 'PASS',
    inspectionMode: 'multimodal_pixels', inspectorContextMode: 'clean_zero_context', inspectorTaskId: 'independent-depth',
    observedIdentityCount: 0, blockerCount: 0 };
  for (const [asset, bytes] of [[source, 'source'], [depth, 'depth']]) {
    await writeFile(join(root, asset.path), bytes);
    await writeJsonAtomic(join(root, `reviews/${asset.lockedByReviewId}.json`), { actor: 'human', decision: 'approved',
      artifactId: asset.id, artifactSha256: asset.sha256 });
  }
  const excluded = ['source-audio', 'svg-text', 'method-cloth'].map(id => ({ id, generationInputAllowed: false }));
  state.artifacts.push(source, depth, audit, ...excluded);
  await writeJsonAtomic(join(root, 'project-state.json'), state);
  s.references = [{ id: source.id, sha256: source.sha256, purpose: 'source provenance only', forbiddenTransfer: ['source wording'],
    bindingStatus: 'recorded', executionRole: 'approved_derivative_input', generationInputAllowed: false,
    requiredDerivativeAssetIdsBySegment: { 'segment-001': [depth.id] } }];
  await writeJsonAtomic(join(root, 'brief/operation-spec.json'), s);
  inspected.fingerprint.inputMedia.videos = [{ id: depth.id, sha256: depth.sha256 }];
  assert.equal((await assertLibTvOperationSpec(root, inspected, 'Seedance 2.0')).status, 'consistent');
  for (const id of [...excluded.map(a => a.id), source.id]) {
    const bad = structuredClone(inspected); bad.fingerprint.inputMedia.audios.push({ id });
    await assert.rejects(assertLibTvOperationSpec(root, bad, 'Seedance 2.0'), /forbidden_input_asset_authority/);
  }
  const stale = structuredClone(state); stale.artifacts.find(a => a.id === depth.id).segmentationSha256 = 'e'.repeat(64);
  await writeJsonAtomic(join(root, 'project-state.json'), stale);
  await assert.rejects(assertLibTvOperationSpec(root, inspected, 'Seedance 2.0'), /reference_binding_not_recorded/);
  const failed = structuredClone(state); failed.artifacts.find(a => a.id === audit.id).decision = 'FAIL';
  await writeJsonAtomic(join(root, 'project-state.json'), failed);
  await assert.rejects(assertLibTvOperationSpec(root, inspected, 'Seedance 2.0'), /asset_visual_audit|FAIL|PASS/);
});

test('explicit derivative and local-compositing roles require exact human evidence and unchanged source bytes', async () => {
  const { assertLibTvOperationSpec } = await import('../../src/services/operation-spec-service.js');
  const root = await fixture();
  const state = JSON.parse(await readFile(join(root, 'project-state.json')));
  const digest = text => createHash('sha256').update(text).digest('hex');
  const source = { id: 'source', type: 'reference_video', revision: 1, status: 'locked', path: 'brief/source.mp4', sha256: digest('source'), lockedByReviewId: 'r-source' };
  const clip = { id: 'clip', type: 'project_asset', assetType: 'source_video_reference', mediaKind: 'video', appliesToSegmentIds: ['segment-001'], revision: 1, status: 'locked', path: 'brief/clip.mp4', sha256: digest('clip'), lockedByReviewId: 'r-clip', origin: { sourceId: source.id, sourceSha256: source.sha256 } };
  const product = { id: 'product', type: 'project_asset', assetType: 'product_reference', mediaKind: 'image', revision: 1, status: 'locked', path: 'brief/product.png', sha256: digest('product'), lockedByReviewId: 'r-product' };
  for (const a of [source, clip, product]) {
    await writeFile(join(root, a.path), a.id);
    await writeJsonAtomic(join(root, `reviews/${a.lockedByReviewId}.json`), { actor: 'human', decision: 'approved', artifactId: a.id, artifactSha256: a.sha256 });
  }
  state.artifacts.push(source, clip, product);
  await writeJsonAtomic(join(root, 'project-state.json'), state);
  const s = spec();
  s.references = [{ id: source.id, sha256: source.sha256, purpose: 'source', forbiddenTransfer: ['old words'], bindingStatus: 'recorded', executionRole: 'approved_derivative_input', requiredDerivativeAssetIdsBySegment: { 'segment-001': [clip.id] } }, { id: 'user-product', sha256: product.sha256, purpose: 'local product', forbiddenTransfer: ['identity'], bindingStatus: 'recorded', executionRole: 'local_postproduction', lockedArtifactId: product.id }];
  await writeJsonAtomic(join(root, 'brief/operation-spec.json'), s);
  const inspected = { input: { resolution: '480p', ratio: '9:16' }, fingerprint: { segmentId: 'segment-001', inputMedia: { videos: [{ id: clip.id, sha256: clip.sha256 }] } } };
  assert.equal((await assertLibTvOperationSpec(root, inspected, 'Wan 3.0')).status, 'consistent');
  await assert.rejects(assertLibTvOperationSpec(root, { ...inspected, fingerprint: { ...inspected.fingerprint, inputMedia: { videos: [] } } }, 'Wan 3.0'), /reference_binding_not_recorded/);
  await assert.rejects(assertLibTvOperationSpec(root, { ...inspected, fingerprint: { ...inspected.fingerprint, segmentId: 'segment-002' } }, 'Wan 3.0'), /reference_binding_not_recorded/);
  await assert.rejects(assertLibTvOperationSpec(root, { ...inspected, fingerprint: { ...inspected.fingerprint, inputMedia: { videos: [{ id: source.id, sha256: source.sha256 }] } } }, 'Wan 3.0'), /reference_binding_not_recorded/);
  await writeJsonAtomic(join(root, 'reviews/r-clip.json'), { actor: 'system', autoLocked: true, decision: 'approved', artifactId: clip.id, artifactSha256: clip.sha256, submittedArtifactSha256: clip.sha256 });
  await assert.rejects(assertLibTvOperationSpec(root, inspected, 'Wan 3.0'), /artifact review checksum binding does not match for clip/);
  await writeJsonAtomic(join(root, 'reviews/r-clip.json'), { actor: 'human', decision: 'approved', artifactId: clip.id, artifactSha256: clip.sha256 });
  await writeFile(join(root, source.path), 'changed source');
  await assert.rejects(assertLibTvOperationSpec(root, inspected, 'Wan 3.0'), /checksum|changed|sha256/i);
});

test('project 480P cannot silently become 720P, even during exploration', () => {
  for (const changeCategory of ['correction', 'preference_exploration']) {
    const result = checkOperationSpec(spec(), { ...proposal(), changeCategory, parameters: { resolution: '720p', ratio: '9:16' } });
    assert.ok(codes(result).includes('parameter_drift'));
  }
});
test('quality-only edit cannot change identity; recolor cannot change product structure', () => {
  for (const changes of [['image_quality', 'identity'], ['color', 'product_structure']]) {
    assert.ok(codes(checkOperationSpec(spec(), { ...proposal(), changes })).includes('change_outside_scope'));
  }
});
test('unbound real strap reference cannot be claimed bound by putting its ID in a proposal', () => {
  const s = spec(); s.references = [{ id: 'real-strap', purpose: 'strap structure', forbiddenTransfer: ['identity'], bindingStatus: 'unbound' }];
  const result = checkOperationSpec(s, { ...proposal(), boundReferenceIds: ['real-strap'] });
  assert.ok(codes(result).includes('reference_binding_not_recorded'));
  s.references[0].bindingStatus = 'recorded';
  const consistent = checkOperationSpec(s, { ...proposal(), boundReferenceIds: ['real-strap'] });
  assert.equal(consistent.status, 'consistent');
  assert.equal(consistent.actualBindingVerified, false);
});
test('authorized preference exploration is not inferred to be an execution error', () => {
  const s = spec(); s.mode = 'exploration';
  const result = checkOperationSpec(s, { ...proposal(), changeCategory: 'preference_exploration', changes: ['color'] });
  assert.equal(result.status, 'consistent');
  assert.equal(result.executionErrorInferred, false);
});
test('clear small task does not require a sample, new paid approval, or final acceptance claim', () => {
  const result = checkOperationSpec(spec(), proposal());
  assert.equal(result.status, 'consistent');
  assert.equal(result.sampleRequiredByThisCheck, false);
  assert.equal(result.paidSubmissionAuthorized, false);
  assert.equal(result.finalAcceptanceVerified, false);
  assert.ok(codes(checkOperationSpec(spec(), { ...proposal(), claimedComplete: true })).includes('completion_requires_actual_acceptance_evidence'));
});
test('multi-dialogue resume uses latest sole spec and rejects stale revision', async () => {
  const root = await fixture();
  await writeJsonAtomic(join(root, 'brief/operation-spec.json'), spec());
  const before = await readFile(join(root, 'project-state.json'));
  let context = await getResumeContext(root);
  assert.equal(context.operationSpec.spec.revision, 2);
  const newer = spec(); newer.revision = 3; newer.parameters.resolution = '720p';
  await writeJsonAtomic(join(root, 'brief/operation-spec.json'), newer);
  context = await getResumeContext(root);
  assert.equal(context.operationSpec.spec.revision, 3);
  assert.equal(context.operationSpec.spec.parameters.resolution, '720p');
  assert.ok(codes(checkOperationSpec(newer, proposal())).includes('stale_spec_revision'));
  assert.deepEqual(await readFile(join(root, 'project-state.json')), before);
});
test('legacy missing spec does not acquire global 480P or a new gate', async () => {
  const root = await fixture();
  const result = await readOperationSpec(root, 'SPEC');
  assert.equal(result.status, 'not_recorded');
  assert.equal(result.defaultParametersApplied, false);
  const s = spec(); s.parameters = {};
  assert.equal(checkOperationSpec(s, { ...proposal(), parameters: {} }).status, 'consistent');
});
test('wrong project, overlapping change scope and outside symlink are rejected', { skip: NO_SYMLINK }, async () => {
  const root = await fixture();
  await writeJsonAtomic(join(root, 'brief/operation-spec.json'), { ...spec(), projectId: 'OTHER' });
  await assert.rejects(readOperationSpec(root, 'SPEC'), /invalid operation spec/);
  assert.throws(() => checkOperationSpec({ ...spec(), allowedChanges: ['identity'] }, proposal()), /invalid operation spec/);
  const { unlink } = await import('node:fs/promises');
  await unlink(join(root, 'brief/operation-spec.json'));
  const outside = await fixture();
  await writeJsonAtomic(join(outside, 'spec.json'), spec());
  await symlink(join(outside, 'spec.json'), join(root, 'brief/operation-spec.json'));
  await assert.rejects(readOperationSpec(root, 'SPEC'), /escape project root/);
});
test('CLI consistency command fails on mismatches and does not mutate spec', async () => {
  const root = await fixture();
  await writeJsonAtomic(join(root, 'brief/operation-spec.json'), spec());
  const before = await readFile(join(root, 'brief/operation-spec.json'));
  await writeJsonAtomic(join(root, 'brief/proposal.json'), proposal());
  const args = ['--project', root, '--proposal', 'brief/proposal.json'];
  assert.equal((await runCheckOperationSpec(args)).status, 'consistent');
  await writeJsonAtomic(join(root, 'brief/proposal.json'), { ...proposal(), specRevision: 1 });
  await assert.rejects(runCheckOperationSpec(args), /stale_spec_revision/);
  assert.deepEqual(await readFile(join(root, 'brief/operation-spec.json')), before);
});

test('real LibTV preparation rejects recorded-spec drift before invoking a platform runner', async () => {
  const { prepareLibTvVideoCanvas } = await import('../../src/services/libtv-video-generation-service.js');
  const root = await fixture();
  await writeJsonAtomic(join(root, 'brief/operation-spec.json'), spec());
  let remoteCalls = 0;
  await assert.rejects(prepareLibTvVideoCanvas(root, { segmentId: 'segment-001', projectUuid: 'a'.repeat(32) }, {
    inspect: async () => ({ input: { resolution: '720p', ratio: '9:16', duration: 10 }, fingerprint: { inputMedia: {} } }),
    runner: async () => { remoteCalls += 1; throw new Error('must not call remote platform'); }
  }), /parameter_drift/);
  assert.equal(remoteCalls, 0);
});
test('LibTV execution guard preserves missing-spec legacy behavior and checks exact reference IDs/SHA', async () => {
  const { assertLibTvOperationSpec } = await import('../../src/services/operation-spec-service.js');
  const root = await fixture();
  assert.equal((await assertLibTvOperationSpec(root, {}, 'Seedance 2.0 VIP')).enforced, false);
  const s = spec(); s.references = [{ id: 'strap', purpose: 'strap', forbiddenTransfer: ['identity'], bindingStatus: 'recorded', sha256: 'a'.repeat(64) }];
  await writeJsonAtomic(join(root, 'brief/operation-spec.json'), s);
  const current = { input: { resolution: '480p', ratio: '9:16' }, fingerprint: { inputMedia: { images: [{ id: 'strap', sha256: 'a'.repeat(64) }] } } };
  assert.equal((await assertLibTvOperationSpec(root, current, 'Seedance 2.0 VIP')).enforced, true);
  current.fingerprint.inputMedia.images[0].sha256 = 'b'.repeat(64);
  await assert.rejects(assertLibTvOperationSpec(root, current, 'Seedance 2.0 VIP'), /reference_sha_mismatch/);
  current.fingerprint.inputMedia.images = [];
  await assert.rejects(assertLibTvOperationSpec(root, current, 'Seedance 2.0 VIP'), /reference_binding_not_recorded/);
});

test('LibTV guard checks the ratio actually selected from the exact execution contract', async () => {
  const { assertLibTvOperationSpec } = await import('../../src/services/operation-spec-service.js');
  const root = await fixture();
  await writeJsonAtomic(join(root, 'brief/operation-spec.json'), spec());
  await assert.rejects(assertLibTvOperationSpec(root, {
    input: { resolution: '480p', ratio: '9:16' },
    fingerprint: { generationContract: { request: { ratio: '16:9' } } }
  }, 'Seedance 2.0 VIP'), /parameter_drift/);
});


test('explicit no-video exact-first-frame constraints enforce actual proposal and LibTV input fingerprints', async () => {
  const { assertLibTvOperationSpec } = await import('../../src/services/operation-spec-service.js');
  const root = await fixture();
  const s = spec();
  s.inputConstraints = { forbiddenMediaKinds: ['video'], requiredImageIdsBySegment: {
    'segment-001': ['clean-host'], 'segment-002': ['clean-host'], 'segment-003': ['clean-host'] } };
  await writeJsonAtomic(join(root, 'brief/operation-spec.json'), s);
  for (const segmentId of Object.keys(s.inputConstraints.requiredImageIdsBySegment)) {
    const fingerprint = { segmentId, inputMedia: { images: [{ id: 'clean-host' }], videos: [], audios: [{ id: 'cadence' }] } };
    assert.equal(checkOperationSpec(s, { ...proposal(), fingerprint }).status, 'consistent');
    assert.equal((await assertLibTvOperationSpec(root, { input: proposal().parameters, fingerprint }, 'Wan 3.0')).status, 'consistent');
    const bad = [
      { ...fingerprint, inputMedia: { ...fingerprint.inputMedia, videos: [{ id: 'fallback-video' }] } },
      { ...fingerprint, inputMedia: { ...fingerprint.inputMedia, images: [{ id: 'wrong-host' }] } },
      { ...fingerprint, inputMedia: { ...fingerprint.inputMedia, images: [] } },
      { ...fingerprint, inputMedia: { ...fingerprint.inputMedia, images: [{ id: 'clean-host' }, { id: 'extra-image' }] } }
    ];
    for (const changed of bad) {
      assert.equal(checkOperationSpec(s, { ...proposal(), fingerprint: changed }).status, 'blocked');
      await assert.rejects(assertLibTvOperationSpec(root, { input: proposal().parameters, fingerprint: changed }, 'Wan 3.0'), /forbidden_input_media_kind|required_image_ids_mismatch/);
    }
  }
  assert.ok(codes(checkOperationSpec(s, proposal())).includes('input_media_evidence_missing'));
  assert.equal(checkOperationSpec(spec(), proposal()).status, 'consistent');
});


test('per-segment prohibition blocks first clip video while preserving conditional later video scope', () => {
 const s=spec();s.inputConstraints={forbiddenMediaKinds:['audio'],forbiddenMediaKindsBySegment:{'segment-001':['video']}};
 const fp=segmentId=>({segmentId,inputMedia:{images:[{id:'clean'}],videos:[{id:'accepted-new-generated-reference'}],audios:[]}});
 assert.ok(codes(checkOperationSpec(s,{...proposal(),fingerprint:fp('segment-001')})).includes('forbidden_input_media_kind'));
 assert.equal(checkOperationSpec(s,{...proposal(),fingerprint:fp('segment-002')}).status,'consistent');
 assert.ok(codes(checkOperationSpec(s,{...proposal(),fingerprint:{...fp('segment-002'),inputMedia:{...fp('segment-002').inputMedia,audios:[{id:'old-source-audio'}]}}})).includes('forbidden_input_media_kind'));
});


test('explicit held segments and rejected source asset IDs cannot become fallback references', () => {
 const s=spec();s.inputConstraints={heldSegmentIds:['segment-002'],forbiddenAssetIds:['old-source-video']};
 const fingerprint={segmentId:'segment-002',inputMedia:{videos:[{id:'old-source-video'}]}};
 const result=codes(checkOperationSpec(s,{...proposal(),fingerprint}));
 assert.ok(result.includes('segment_input_preparation_held'));assert.ok(result.includes('forbidden_input_asset'));
 assert.equal(checkOperationSpec(s,{...proposal(),fingerprint:{segmentId:'segment-001',inputMedia:{images:[{id:'clean-frame'}]}}}).status,'consistent');
});

 test('analysis-only provenance never requires uploading its RGB and rejects byte aliases', () => {
  const s = spec(); s.references = [{id:'source',purpose:'analysis',forbiddenTransfer:['identity'],bindingStatus:'recorded',executionRole:'analysis_and_local_reuse',generationInputAllowed:false,sha256:'a'.repeat(64)}];
  assert.equal(checkOperationSpec(s, proposal()).status, 'consistent');
  assert.ok(codes(checkOperationSpec(s, {...proposal(),boundReferenceIds:['source']})).includes('forbidden_analysis_source_input'));
  assert.ok(codes(checkOperationSpec(s, {...proposal(),fingerprint:{inputMedia:{images:[{id:'alias',sha256:'a'.repeat(64)}]}}})).includes('forbidden_analysis_source_input'));
  const generation = spec(); generation.references = [{id:'product',purpose:'identity',forbiddenTransfer:[],bindingStatus:'recorded'}];
  assert.ok(codes(checkOperationSpec(generation, proposal())).includes('reference_binding_not_recorded'));
 });

async function editorialCoverageFixture() {
  const f = await unitCoverageFixture();
  f.state.routeDecision = { referenceRoleStatus: 'inspiration', executionClass: 'creative_production' };
  f.segments = [
    { id: 'segment-001', status: 'locked', lockedByReviewId: 'segment-review', duration: 2, timeRange: [0, 2], generationCoverage: { durationSec: 4, editInSec: 0, editOutSec: 2 } },
    { id: 'segment-002', status: 'locked', lockedByReviewId: 'segment-review', duration: 7, timeRange: [2, 9], generationCoverage: { durationSec: 8, editInSec: 0, editOutSec: 7 } }
  ];
  Object.assign(f.s.executionUnits, { mappingKind: 'editorial_target', trimStatus: 'pending_generated_review', finalDurationStatus: 'editorial_estimate' });
  f.save = async () => {
    const bytes = JSON.stringify({ segments: f.segments });
    f.segmentation.sha256 = createHash('sha256').update(bytes).digest('hex');
    f.s.executionUnits.segmentationSha256 = f.segmentation.sha256;
    await writeFile(join(f.root, f.segmentation.path), bytes);
    await writeJsonAtomic(join(f.root, 'reviews/unit-review.json'), { actor: 'human', decision: 'approved', artifactId: f.segmentation.id, artifactSha256: f.segmentation.sha256 });
    await writeJsonAtomic(join(f.root, 'project-state.json'), f.state);
    await writeJsonAtomic(join(f.root, 'brief/operation-spec.json'), f.s);
  };
  await f.save(); return f;
}

test('original editorial targets bind exact 4/8 generation coverage and report pending final duration', async () => {
  const { assertLibTvOperationSpec } = await import('../../src/services/operation-spec-service.js');
  const f = await editorialCoverageFixture();
  for (const segment of f.segments) {
    const inspected = structuredClone(f.inspected); inspected.input.duration = segment.generationCoverage.durationSec;
    inspected.fingerprint.segmentId = segment.id;
    const result = await assertLibTvOperationSpec(f.root, inspected, 'Seedance 2.0 VIP');
    assert.equal(result.executionUnitDurationSec, segment.generationCoverage.durationSec);
    assert.equal(result.finalDurationSec, 9);
    assert.equal(result.finalDurationStatus, 'editorial_estimate');
    assert.equal(result.trimStatus, 'pending_generated_review');
    inspected.input.duration++;
    await assert.rejects(assertLibTvOperationSpec(f.root, inspected, 'Seedance 2.0 VIP'), /execution_unit_duration_drift/);
  }
});

for (const [label, alter, error] of [
  ['source authority route', f => { f.state.routeDecision.referenceRoleStatus = 'authority'; }, /original creation/],
  ['missing original route', f => { delete f.state.routeDecision; }, /original creation/],
  ['source-clock claim', f => { f.segments[0].generationCoverage.sourceClockPreserved = true; }, /final trim must remain pending/],
  ['retime claim', f => { f.segments[0].generationCoverage.mappingKind = 'full_window_retime'; }, /final trim must remain pending/],
  ['finalized trim', f => { f.segments[0].generationCoverage.finalEditTrimLocalSec = [0,2]; }, /final trim must remain pending/],
  ['finalized duration', f => { f.s.executionUnits.finalDurationStatus = 'confirmed'; }, /editorial target/],
  ['missing pending trim', f => { delete f.s.executionUnits.trimStatus; }, /editorial target/],
  ['discontinuous editorial clock', f => { f.segments[1].timeRange = [3,10]; }, /invalid source-clock/],
  ['too short generation', f => { f.segments[1].generationCoverage.durationSec = 4; }, /invalid source-clock/],
  ['zero generation length', f => { f.segments[0].generationCoverage.durationSec = 0; }, /invalid source-clock/],
  ['negative generation length', f => { f.segments[0].generationCoverage.durationSec = -1; }, /invalid source-clock/],
  ['non-numeric generation length', f => { f.segments[0].generationCoverage.durationSec = '15'; }, /invalid source-clock/],
  ['non-finite generation length', f => { f.segments[0].generationCoverage.durationSec = Infinity; }, /invalid source-clock/],
  ['missing generation length', f => { delete f.segments[0].generationCoverage.durationSec; }, /invalid source-clock/],
  ['wrong edit target', f => { f.segments[0].generationCoverage.editOutSec = 1; }, /final trim must remain pending/],
  ['duplicate unit ID', f => { f.segments[1].id = f.segments[0].id; }, /invalid source-clock/],
  ['retime fingerprint', f => { f.inspected.fingerprint.postprocessTimeMapping = {}; }, /original creation/]
]) test(`editorial target rejects ${label}`, async () => {
  const { assertLibTvOperationSpec } = await import('../../src/services/operation-spec-service.js');
  const f = await editorialCoverageFixture(); alter(f); await f.save();
  await assert.rejects(assertLibTvOperationSpec(f.root, f.inspected, 'Seedance 2.0 VIP'), error);
});

test('editorial target refuses stale segmentation SHA even with otherwise valid units', async () => {
  const { assertLibTvOperationSpec } = await import('../../src/services/operation-spec-service.js');
  const f = await editorialCoverageFixture();
  f.s.executionUnits.segmentationSha256 = 'f'.repeat(64);
  await writeJsonAtomic(join(f.root, 'brief/operation-spec.json'), f.s);
  await assert.rejects(assertLibTvOperationSpec(f.root, f.inspected, 'Seedance 2.0 VIP'), /exact locked segmentation SHA/);
});


test('original three-node editorial plan accepts exact 15/15/10 durations without source-clock claims', async () => {
  const { assertLibTvOperationSpec } = await import('../../src/services/operation-spec-service.js');
  const f = await editorialCoverageFixture();
  let cursor = 0;
  f.segments = [15, 15, 10].map((duration, index) => {
    const start = cursor; cursor += duration;
    return { id: `segment-00${index + 1}`, status: 'locked', lockedByReviewId: 'segment-review',
      duration, timeRange: [start, cursor], generationCoverage: { durationSec: duration, editInSec: 0, editOutSec: duration } };
  });
  f.s.parameters.durationSec = 40;
  await f.save();
  for (const segment of f.segments) {
    const inspected = structuredClone(f.inspected);
    inspected.input.duration = segment.duration;
    inspected.fingerprint.segmentId = segment.id;
    const result = await assertLibTvOperationSpec(f.root, inspected, 'Seedance 2.0 VIP');
    assert.equal(result.executionUnitDurationSec, segment.duration);
    assert.equal(result.finalDurationSec, 40);
    assert.equal(result.trimStatus, 'pending_generated_review');
    assert.equal(result.finalDurationStatus, 'editorial_estimate');
    inspected.input.duration--;
    await assert.rejects(assertLibTvOperationSpec(f.root, inspected, 'Seedance 2.0 VIP'), /execution_unit_duration_drift/);
  }
  f.s.parameters.durationSec = 39;
  await f.save();
  await assert.rejects(assertLibTvOperationSpec(f.root, f.inspected, 'Seedance 2.0 VIP'), /final duration does not match/);
});

test('editorial coverage permits a finite six-second unit without introducing another model whitelist', async () => {
  const { assertLibTvOperationSpec } = await import('../../src/services/operation-spec-service.js');
  const f = await editorialCoverageFixture();
  f.segments[0].generationCoverage.durationSec = 6;
  f.inspected.input.duration = 6;
  await f.save();
  assert.equal((await assertLibTvOperationSpec(f.root, f.inspected, 'Seedance 2.0 VIP')).executionUnitDurationSec, 6);
});
