import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { cp, mkdtemp, mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { compileSeedancePackage, declaredResponsibilities } from '../../src/services/seedance-package-service.js';
import { latestLockedProjectArtifact, runCompileSeedance } from '../../src/commands/compile-seedance.js';
import { loadCanonicalSegments } from '../../src/commands/assets.js';
import { createVideoResolutionContract } from '../../src/domain/video-model-profile.js';

import { NO_SYMLINK } from '../helpers/platform.js';
const mediaRoot = await mkdtemp(join(tmpdir(), 'seedance-media-'));
await mkdir(join(mediaRoot, 'assets'));

function mediaFixture(id) {
  const contents = `locked fixture media for ${id}\n`;
  const path = `assets/${id}.png`;
  writeFileSync(join(mediaRoot, path), contents);
  return { contents, path, sha256: createHash('sha256').update(contents).digest('hex') };
}

// 讲戏门 fixture：一份 locked 讲戏本文件 + 其 SHA，供 seedance_prompt 绑定。
const narrationContents = JSON.stringify({
  id: 'narration-001', segmentId: 'segment-001', sourceSegmentId: 'segment-001', revision: 1, status: 'locked',
  shots: [{
    shotId: 'shot-002', physicalActions: ['她揉了揉太阳穴，抬手把碗放到桌上'],
    cameraMove: '缓慢推近', lightSources: ['左前方暖光'], emotionThroughAction: '嘴角牵起一个疲惫的半笑'
  }]
}, null, 2) + '\n';
const narrationSha256 = createHash('sha256').update(narrationContents).digest('hex');
await mkdir(join(mediaRoot, 'prompts'), { recursive: true });
await writeFile(join(mediaRoot, 'prompts', 'segment-001-narration.json'), narrationContents);

const segment = {
  id: 'segment-001',
  duration: 12,
  status: 'locked',
  lockedByReviewId: 'review-segment-001',
  shotIds: ['shot-002'],
  projectAssetIds: ['character-001'],
  segmentAssetRequirements: ['camera_blocking', 'storyboard']
};

function executionOverride(requirement, value, projectId = 'project-test') { return { [requirement]: { requirement, value, projectId, scopeId: 'segment-001', sourceReference: 'test:explicit-current-user-request', requestText: `Use ${requirement}=${value} for this node.` } }; }

test('static dialogue axis cannot acquire reaction timing authority', () => {
  const map = declaredResponsibilities([{ id: 'axis', type: 'dialogue_axis_board',
    responsibility: 'static speaker and listener positions and eyelines only',
    mustNotControl: ['reaction order', 'identity', 'wardrobe'] }]);
  assert.deepEqual(map.axis.controls, ['speaker_listener_positions', 'eyelines', 'screen_direction_axis']);
  assert.ok(map.axis.mustNotControl.includes('reaction order'));
});

test('native source face crop controls only identity and visible hair while generic identity retains its body contract', () => {
  const face = { id: 'native-face', type: 'character_identity_single_view',
    sourceAssetType: 'character_identity_source_face_crop_v1', characterId: 'native-person',
    responsibility: 'exact source-visible face and hair only',
    identityScope: 'source_visible_only', mustNotControl: ['wardrobe', 'body proportions', 'unresolved skin texture', 'unseen hair styling or hair detail'] };
  const generic = { id: 'generic-identity', type: 'character_identity_single_view', characterId: 'generic-person', responsibility: 'generic full body identity', mustNotControl: ['scene'] };
  const map = declaredResponsibilities([face, generic]);
  assert.deepEqual(map[face.id].controls, ['identity', 'source_visible_hair']);
  for (const field of ['wardrobe', 'body_shape', 'body_proportion']) assert.equal(map[face.id].controls.includes(field), false);
  assert.ok(map[face.id].mustNotControl.includes('unseen hair styling or hair detail'));
  assert.deepEqual(map[generic.id].controls, ['identity', 'body_shape', 'body_proportion', 'wardrobe']);
});

test('generated face/hair authority projects only its two controls while ordinary front-face defaults stay unchanged', () => {
  const generated = { id: 'approved-hd-face', type: 'character_identity_single_view',
    sourceAssetType: 'character_front_face_closeup_v1', characterId: 'hd-person',
    responsibilityRole: 'generated_source_visible_face_hair_identity',
    responsibility: 'approved reconstructed face and hair silhouette only',
    mustNotControl: ['wardrobe', 'body shape', 'body proportions', 'scene', 'audio', 'unresolved skin texture as source fact'] };
  const ordinary = { ...generated, id: 'ordinary-front-face', characterId: 'ordinary-person' };
  delete ordinary.responsibilityRole;
  const map = declaredResponsibilities([generated, ordinary]);
  assert.deepEqual(map[generated.id].controls, ['identity', 'source_visible_hair']);
  assert.deepEqual(map[ordinary.id].controls, ['identity', 'body_shape', 'body_proportion', 'wardrobe']);
  assert.deepEqual(map[generated.id].mustNotControl, generated.mustNotControl);
});

test('execution package rejects a generated face/hair role that has no verified authority bindings', async () => {
  const input = project();
  Object.assign(input.assetManifest.items[0], { type: 'character_identity_single_view',
    sourceAssetType: 'character_front_face_closeup_v1', responsibilityRole: 'generated_source_visible_face_hair_identity' });
  await assert.rejects(compileSeedancePackage(input, 'segment-001'), /generated face\/hair role requires mandatory authority bindings/);
  input.assetManifest.responsibilityBindings = { kind: 'asset_responsibility_bindings_v1', segmentId: 'segment-001', bindings: [], authorityBindings: [] };
  await assert.rejects(compileSeedancePackage(input, 'segment-001'), /explicit exact authority binding/);
});

test('postproduction SVG and analysis-only source audio never enter runtime media slots', async () => {
  const input = project();
  const native = mediaFixture('native-post-svg');
  input.assetManifest.items.push({ id: 'native-post-svg', type: 'story_prop', sourceAssetType: 'postproduction_text_layer_v1',
    mediaKind: 'svg', scope: 'project', lockedByReviewId: 'review-native-post-svg', status: 'locked', revision: 1, path: native.path, sha256: native.sha256,
    generationInputAllowed: false, excludeFromGeneration: true, required: true,
    responsibility: 'editable postproduction text only', mustNotControl: ['model media', 'cloth geometry', 'motion'] });
  const audio = mediaFixture('analysis-only-audio');
  input.assetManifest.items.push({ id: 'analysis-only-audio', type: 'timing_audio_reference', mediaKind: 'audio',
    scope: 'segment', segmentId: 'segment-001', lockedByReviewId: 'review-analysis-only-audio', scope: 'segment', segmentId: 'segment-001', lockedByReviewId: 'analysis-audio-review', status: 'locked', revision: 1, path: audio.path, sha256: audio.sha256, generationInputAllowed: false, excludeFromGeneration: true,
    responsibility: 'source speech timing analysis only', mustNotControl: ['dialogue wording', 'final audio'] });
  const result = await compileSeedancePackage(input, 'segment-001');
  assert.equal(result.imageInputs.some(i => i.id === 'native-post-svg'), false);
  assert.equal(result.audioInputs.some(i => i.id === 'analysis-only-audio'), false);
  assert.ok(result.excludedInputs.some(i => i.id === 'native-post-svg'));
  input.assetManifest.items.find(i => i.id === 'native-post-svg').generationInputAllowed = true;
  input.assetManifest.items.find(i => i.id === 'native-post-svg').excludeFromGeneration = false;
  await assert.rejects(compileSeedancePackage(input, 'segment-001'), /unsupported media kind/);
});

test('single-image first-frame packages retain canonical evidence without adding model media', async () => {
  const input = project();
  const frame = input.assetManifest.items.find(i => i.type === 'camera_blocking');
  input.assetManifest.inputMode = 'singleImage2video';
  input.assetManifest.firstFrameState = { assetId: frame.id, assetSha256: frame.sha256 };
  for (const entry of input.assetManifest.items) if (entry !== frame) {
    entry.required = false; entry.excludeFromGeneration = true;
  }
  const result = await compileSeedancePackage(input, 'segment-001');
  assert.deepEqual(result.imageInputs.map(i => i.id), [frame.id]);
  assert.equal(result.inputMode, 'singleImage2video');
  assert.equal(result.generateAudio, true);
  assert.deepEqual(result.responsibilityMap[frame.id].controls,
    ['first_frame_state', 'identity', 'wardrobe', 'scene_structure', 'props', 'lighting', 'camera_framing', 'initial_pose']);
  assert.equal(result.responsibilityMap[frame.id].controls.includes('camera_path'), false);
  assert.equal(result.responsibilityMap[frame.id].controls.includes('character_paths'), false);
  assert.ok(result.responsibilityMap[frame.id].mustNotControl.includes('future_motion'));
  input.assetManifest.items[0].excludeFromGeneration = false;
  await assert.rejects(compileSeedancePackage(input, 'segment-001'), /requires only the exact approved first-frame/);
});

test('single-image first-frame package rejects substituted image SHA and extra reference audio', async () => {
  const input = project();
  const frame = input.assetManifest.items.find(i => i.type === 'camera_blocking');
  input.assetManifest.inputMode = 'singleImage2video';
  input.assetManifest.firstFrameState = { assetId: frame.id, assetSha256: 'a'.repeat(64) };
  for (const entry of input.assetManifest.items) if (entry !== frame) {
    entry.required = false; entry.excludeFromGeneration = true;
  }
  await assert.rejects(compileSeedancePackage(input, 'segment-001'), /requires only the exact approved first-frame/);
  input.assetManifest.firstFrameState.assetSha256 = frame.sha256;
  input.assetManifest.items.push(item('audio-first-frame', 'dialogue_audio_reference', 'segment', { mediaKind: 'audio' }));
  await assert.rejects(compileSeedancePackage(input, 'segment-001'), /requires only the exact approved first-frame/);
});

test('ordinary camera blocking retains motion-path responsibilities without first-frame state opt-in', async () => {
  const result = await compileSeedancePackage(project(), 'segment-001');
  assert.deepEqual(result.responsibilityMap['camera-001'].controls, ['camera_path', 'character_paths']);
  assert.equal(result.responsibilityMap['camera-001'].mustNotControl.includes('future_motion'), false);
});

test('chooses the locked current project artifact when a legacy predecessor is explicitly superseded', () => {
  const legacy = {
    id: 'legacy-source-facts', type: 'source_fact_analysis', revision: 1,
    status: 'locked', path: 'planning/legacy-source-facts.json', lockedByReviewId: 'legacy-review'
  };
  const successor = {
    id: 'typed-source-facts', type: 'source_fact_analysis', revision: 1,
    status: 'locked', path: 'planning/typed-source-facts.json', lockedByReviewId: 'typed-review',
    supersedesArtifactId: legacy.id
  };
  assert.equal(latestLockedProjectArtifact({ artifacts: [legacy, successor] }, 'source_fact_analysis', 'source fact analysis').id, successor.id);
});

const item = (id, type, scope, extra = {}) => {
  const media = mediaFixture(id);
  return {
    id,
    type,
    scope,
    segmentId: scope === 'segment' ? 'segment-001' : undefined,
    status: 'locked',
    revision: 1,
    lockedByReviewId: `review-${id}`,
    sha256: media.sha256,
    path: media.path,
    responsibility: type === 'storyboard' ? 'framing and action path' : `${type} responsibility`,
    mustNotControl: ['unrelated domains'],
    ...(type === 'character_board' ? {
      characterId: 'character-a', visualContractVersion: 1, visualAuditId: 'visual-audit-character-001'
    } : {}),
    ...extra
  };
};

function project(overrides = {}) {
  return {
    root: mediaRoot,
    projectId: 'project-test',
    segments: [segment],
    artifacts: [{
      id: 'narration-001', type: 'shot_narration', segmentId: 'segment-001', revision: 1,
      status: 'locked', lockedByReviewId: 'review-narration-001', path: 'prompts/segment-001-narration.json'
    }],
    assetManifest: {
      id: 'segment-001-assets',
      segmentId: 'segment-001',
      status: 'locked',
      lockedByReviewId: 'review-segment-001-assets',
      items: [
        item('character-001', 'character_board', 'project'),
        item('scene-001', 'scene_multiview', 'project'),
        item('product-001', 'product_reference', 'project'),
        item('camera-001', 'camera_blocking', 'segment'),
        item('storyboard-001', 'storyboard', 'segment')
      ]
    },
    prompt: {
      id: 'prompt-001', type: 'seedance_prompt', segmentId: 'segment-001',
      revision: 1, status: 'locked', lockedByReviewId: 'review-prompt-001', path: 'prompts/segment-001.txt',
      narrationSourceId: 'narration-001', narrationSha256
    },
    ...overrides
  };
}

test('compiles locked current-segment inputs with isolated reference responsibilities', async () => {
  const applicableHardRules = [{
    id: 'rule-hard', status: 'hard', verificationReviewId: 'review-rule-hard', evidence: ['run-001']
  }];
  const result = await compileSeedancePackage(project({ rules: [{ id: 'ignored', status: 'hard' }] }), 'segment-001', { applicableHardRules });
  assert.equal(result.promptPath, 'prompts/segment-001.txt');
  assert.equal(result.duration, 12);
  assert.equal(result.ratio, '9:16');
  assert.equal(result.resolution, '480p');
  assert.equal(result.generateAudio, true);
  assert.deepEqual(result.imageInputs.map(({ id }) => id), ['character-001', 'scene-001', 'product-001', 'camera-001', 'storyboard-001']);
  assert.equal(new Set(result.imageInputs.map(({ sha256 }) => sha256)).size, result.imageInputs.length);
  assert.ok(result.imageInputs.every(({ reason }) => typeof reason === 'string' && reason.length > 0));
  assert.deepEqual(result.responsibilityMap['character-001'].controls, ['identity', 'wardrobe']);
  assert.deepEqual(result.responsibilityMap['product-001'].controls, [
    'product_structure', 'product_color', 'product_material', 'product_surface'
  ]);
  assert.deepEqual(result.responsibilityMap['storyboard-001'].controls, ['framing', 'action_nodes']);
  assert.deepEqual(result.responsibilityMap.text.controls, [
    'time', 'causality', 'camera', 'physics', 'sound', 'end_state', 'negative_constraints'
  ]);
  assert.deepEqual(result.hardRuleIds, ['rule-hard']);
});

test('keeps generated audio as the legacy default but allows an explicit execution-plan override', async () => {
  assert.equal((await compileSeedancePackage(project(), 'segment-001')).generateAudio, true);
  assert.equal((await compileSeedancePackage(project(), 'segment-001', { generateAudio: false, executionRequirementOverrides: executionOverride('generatedAudio', false) })).generateAudio, false);
});

test('blocks video uploads by default and only allows them with an explicit opt-in', async () => {
  const sourceVideo = item('source-video-001', 'reference_video', 'segment', {
    mediaKind: 'video',
    responsibility: 'camera path and action timing'
  });
  const withVideo = project({
    assetManifest: {
      ...project().assetManifest,
      items: [...project().assetManifest.items, sourceVideo]
    }
  });
  await assert.rejects(
    () => compileSeedancePackage(withVideo, 'segment-001'),
    /video inputs are disabled by default.*source-video-001/
  );
  const optedIn = await compileSeedancePackage(withVideo, 'segment-001', { allowVideoInputs: true });
  assert.deepEqual(optedIn.videoInputs.map(({ id }) => id), ['source-video-001']);
});

test('supports legacy 480p/720p and requires a verified model profile for 1080p/4k', async () => {
  const result = await compileSeedancePackage(project(), 'segment-001', { resolution: '480p' });
  assert.equal(result.resolution, '480p');
  await assert.rejects(
    compileSeedancePackage(project(), 'segment-001', { resolution: '1080p' }),
    /requires a verified video resolution contract/
  );
  const resolutionContract = createVideoResolutionContract({
    profileId: 'seedance-2-vip-libtv-v1', requestedResolution: '1080p'
  });
  const highResolution = await compileSeedancePackage(project(), 'segment-001', { resolutionContract, executionRequirementOverrides: executionOverride('resolution', resolutionContract.resolution) });
  assert.equal(highResolution.resolution, '1080p');
  assert.equal(highResolution.videoModelProfileId, 'seedance-2-vip-libtv-v1');
});

test('routes dialogue audio references into Seedance audio slots with bounded responsibilities', async () => {
  const input = project();
  input.assetManifest.items.push(item('dialogue-audio-001', 'dialogue_audio_reference', 'segment', {
    mediaKind: 'audio', responsibility: 'speaker order, vocal tone, pauses, cadence, and mouth-timing clock only; written prompt text supplies dialogue words'
  }));
  const result = await compileSeedancePackage(input, 'segment-001');
  assert.deepEqual(result.audioInputs.map(({ id }) => id), ['dialogue-audio-001']);
  assert.deepEqual(result.responsibilityMap['dialogue-audio-001'].controls, [
    'dialogue_timing', 'voice_tone', 'speaker_timing'
  ]);
});

test('routes non-dialogue timing audio without granting dialogue or visual control', async () => {
  const input = project();
  input.assetManifest.items.push(item('timing-audio-001', 'timing_audio_reference', 'segment', {
    mediaKind: 'audio', responsibility: 'new AI timing performance for dialogue entry timing, cadence, pauses, stress, speaker handoff, action clock, and trim window only'
  }));
  const result = await compileSeedancePackage(input, 'segment-001');
  assert.deepEqual(result.audioInputs.map(({ id }) => id), ['timing-audio-001']);
  assert.deepEqual(result.responsibilityMap['timing-audio-001'].controls, [
    'dialogue_timing', 'cadence', 'pauses', 'stress', 'speaker_timing', 'action_clock', 'trim_window'
  ]);
});

test('speaker-timbre-only audio preserves two role mappings without borrowing old dialogue clocks', async () => {
  const input = project();
  for (const characterId of ['woman-a', 'husband-offscreen']) input.assetManifest.items.push(item(`timbre-${characterId}`, 'dialogue_audio_reference', 'segment', {
    mediaKind: 'audio', characterId, authorityScope: 'speaker_timbre_only', responsibility: 'candidate-approved role timbre and accent only'
  }));
  const result = await compileSeedancePackage(input, 'segment-001');
  assert.equal(result.audioInputs.length, 2);
  for (const characterId of ['woman-a', 'husband-offscreen']) {
    const role = result.responsibilityMap[`timbre-${characterId}`];
    assert.deepEqual(role.controls, ['voice_timbre', 'accent']);
    assert.equal(role.characterId, characterId);
    assert.equal(role.authorityScope, 'speaker_timbre_only');
    for (const denied of ['dialogue wording', 'reference dialogue words', 'dialogue_timing', 'speaker_timing', 'action_clock', 'action_timing', 'dialogue_lipsync_clock']) assert.ok(role.mustNotControl.includes(denied));
  }
});

test('speaker-timbre-only rejects unreviewed bytes, missing roles, wrong media and wrong asset types', () => {
  const audio = item('timbre-gate', 'dialogue_audio_reference', 'segment', { mediaKind: 'audio', characterId: 'woman-a', authorityScope: 'speaker_timbre_only' });
  for (const mutation of [{status:'draft'}, {characterId:''}, {characterId:'woman a'}, {characterId:123}, {characterId:undefined}, {mediaKind:'image'}, {type:'timing_audio_reference'}, {sha256:'wrong'}, {lockedByReviewId:''}, {revision:0}]) {
    assert.throws(() => declaredResponsibilities([{...audio,...mutation}]), /speaker_timbre_only.*requires a locked audio reference/);
  }
});

test('speaker-timbre-only does not make unlocked manifest audio usable', async () => {
  const input = project();
  input.assetManifest.items.push(item('unapproved-timbre', 'dialogue_audio_reference', 'segment', {mediaKind:'audio',characterId:'woman-a',authorityScope:'speaker_timbre_only',status:'draft'}));
  await assert.rejects(() => compileSeedancePackage(input, 'segment-001'), /not locked/);
});

test('keeps an explicit mineral-SFX timing reference out of dialogue controls', async () => {
  const input = project();
  input.assetManifest.items.push(item('timing-sfx-001', 'timing_audio_reference', 'segment', {
    mediaKind: 'audio', responsibility: 'abstract mineral-SFX onset windows and action clock only',
    mustNotControl: ['dialogue wording', 'voice identity', 'music', 'visual identity']
  }));
  const result = await compileSeedancePackage(input, 'segment-001');
  assert.deepEqual(result.responsibilityMap['timing-sfx-001'].controls, ['action_clock', 'trim_window']);
  assert.ok(!result.responsibilityMap['timing-sfx-001'].controls.includes('dialogue_timing'));
  assert.ok(!result.responsibilityMap['timing-sfx-001'].controls.includes('speaker_timing'));
});

test('a source audio candidate (retired final-mux audio) is rejected instead of routed', async () => {
  const input = project();
  input.assetManifest.items.push(item('source-audio-a1-001', 'source_audio_candidate', 'segment', {
    mediaKind: 'audio', responsibility: 'exact approved source waveform, original dialogue, timbre, cadence, ambience, action clock, and final-mux candidate'
  }));
  await assert.rejects(compileSeedancePackage(input, 'segment-001'), /该策略已被用户禁止/);
});

test('an explicit wardrobe board takes wardrobe control from the character board', async () => {
  const input = project();
  input.assetManifest.items.push(item('wardrobe-001', 'wardrobe_board', 'project'));
  const result = await compileSeedancePackage(input, 'segment-001');
  assert.deepEqual(result.responsibilityMap['character-001'].controls, ['identity']);
  assert.deepEqual(result.responsibilityMap['wardrobe-001'].controls, ['wardrobe']);
});

test('a mother wardrobe board does not remove the daughter board wardrobe authority', async () => {
  const input = project();
  input.assetManifest.items.find(value => value.id === 'character-001').characterId = 'mother';
  input.assetManifest.items.push(
    item('daughter-001', 'character_board', 'project', { characterId: 'daughter' }),
    item('mother-wardrobe-001', 'wardrobe_board', 'project', { characterId: 'mother' })
  );
  const result = await compileSeedancePackage(input, 'segment-001');
  assert.deepEqual(result.responsibilityMap['character-001'].controls, ['identity']);
  assert.deepEqual(result.responsibilityMap['daughter-001'].controls, ['identity', 'wardrobe']);
  assert.deepEqual(result.responsibilityMap['mother-wardrobe-001'].controls, ['wardrobe']);
});

test('a character board without a characterId is rejected before responsibility assignment', async () => {
  const input = project();
  delete input.assetManifest.items.find(value => value.id === 'character-001').characterId;
  input.assetManifest.items.push(item('mother-wardrobe-001', 'wardrobe_board', 'project', { characterId: 'mother' }));
  await assert.rejects(() => compileSeedancePackage(input, 'segment-001'), /requires exactly one characterId/);
});

test('narration gate: prompt without a bound shot_narration is rejected', async () => {
  const unbound = project();
  delete unbound.prompt.narrationSourceId;
  delete unbound.prompt.narrationSha256;
  await assert.rejects(() => compileSeedancePackage(unbound, 'segment-001'), /must bind a locked shot_narration/);
});

test('narration gate: stale binding (narration changed after approval) is rejected', async () => {
  const stale = project();
  stale.prompt.narrationSha256 = 'f'.repeat(64);
  await assert.rejects(() => compileSeedancePackage(stale, 'segment-001'), /stale|changed since the prompt/);
});

test('narration gate: an unlocked shot_narration cannot be a prompt source', async () => {
  const unlocked = project();
  unlocked.artifacts = unlocked.artifacts.map(a => a.id === 'narration-001' ? { ...a, status: 'awaiting_review' } : a);
  await assert.rejects(() => compileSeedancePackage(unlocked, 'segment-001'), /must be locked by human review/);
});

test('rejects unlocked assets and a missing current-segment camera-blocking asset', async () => {
  const unlocked = project();
  unlocked.assetManifest.items[0].status = 'awaiting_review';
  await assert.rejects(() => compileSeedancePackage(unlocked, 'segment-001'), /character-001.*not locked/);

  const missing = project();
  missing.assetManifest.items = missing.assetManifest.items.filter(({ type }) => type !== 'camera_blocking');
  await assert.rejects(() => compileSeedancePackage(missing, 'segment-001'), /required current-segment asset.*camera_blocking/);

  const foreign = project();
  foreign.assetManifest.items.push(item('foreign-expression', 'expression_board', 'segment', {
    segmentId: 'segment-002', required: false
  }));
  await assert.rejects(() => compileSeedancePackage(foreign, 'segment-001'), /segment asset.*does not belong to segment-001/);
});

test('uses the exact checksum-reviewed asset manifest instead of stale predecessor IDs and superseded blocking requirements', async () => {
  const input = project({
    verifiedAssetManifestEvidence: {
      id: 'segment-001-assets',
      sha256: 'f'.repeat(64),
      reviewId: 'review-segment-001-assets'
    }
  });
  input.segments = [{
    ...segment,
    projectAssetIds: ['character-predecessor-v1'],
    segmentAssetRequirements: ['initial_blocking', 'camera_blocking', 'storyboard']
  }];
  const result = await compileSeedancePackage(input, 'segment-001');
  assert.equal(result.imageInputs.some(({ id }) => id === 'character-001'), true);
  assert.equal(result.imageInputs.some(({ id }) => id === 'character-predecessor-v1'), false);
});

test('requires review and checksum evidence on the manifest and every locked media source', async () => {
  const manifestWithoutReview = project();
  delete manifestWithoutReview.assetManifest.lockedByReviewId;
  await assert.rejects(() => compileSeedancePackage(manifestWithoutReview, 'segment-001'), /manifest.*lockedByReviewId/);

  const sourceWithoutReview = project();
  delete sourceWithoutReview.assetManifest.items[0].lockedByReviewId;
  await assert.rejects(() => compileSeedancePackage(sourceWithoutReview, 'segment-001'), /lockedByReviewId/);

  const sourceWithoutChecksum = project();
  delete sourceWithoutChecksum.assetManifest.items[0].sha256;
  await assert.rejects(() => compileSeedancePackage(sourceWithoutChecksum, 'segment-001'), /sha256/);
});

test('verifies selected media exists under the project root and matches its recorded checksum', async () => {
  const missing = project();
  missing.assetManifest.items[0].path = 'assets/missing.png';
  await assert.rejects(() => compileSeedancePackage(missing, 'segment-001'), /character-001.*readable regular file/);

  const tamperedRoot = await mkdtemp(join(tmpdir(), 'seedance-tampered-'));
  await mkdir(join(tamperedRoot, 'assets'));
  for (const media of project().assetManifest.items) await writeFile(join(tamperedRoot, media.path), 'tampered media\n');
  await mkdir(join(tamperedRoot, 'prompts'), { recursive: true });
  await writeFile(join(tamperedRoot, 'prompts', 'segment-001-narration.json'), narrationContents);
  await assert.rejects(() => compileSeedancePackage(project({ root: tamperedRoot }), 'segment-001'), /checksum mismatch/);

  const traversal = project();
  traversal.assetManifest.items[0].path = '../outside.png';
  await assert.rejects(() => compileSeedancePackage(traversal, 'segment-001'), /must stay inside project root/);
});

test('rejects a selected media symlink that escapes the project root', { skip: NO_SYMLINK }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'seedance-symlink-'));
  const outside = join(await mkdtemp(join(tmpdir(), 'seedance-outside-')), 'outside.png');
  await mkdir(join(root, 'assets'));
  await writeFile(outside, mediaFixture('character-001').contents);
  await symlink(outside, join(root, 'assets', 'character-001.png'));
  await mkdir(join(root, 'prompts'), { recursive: true });
  await writeFile(join(root, 'prompts', 'segment-001-narration.json'), narrationContents);
  await assert.rejects(() => compileSeedancePackage(project({ root }), 'segment-001'), /symlink.*escapes project root/);
});

test('accepts only explicitly supplied applicable hard rules with verification evidence', async () => {
  assert.deepEqual((await compileSeedancePackage(project({ rules: [{ id: 'ignored', status: 'hard' }] }), 'segment-001')).hardRuleIds, []);
  await assert.rejects(() => compileSeedancePackage(project(), 'segment-001', {
    applicableHardRules: [{ id: 'candidate', status: 'candidate', verificationReviewId: 'review-1', evidence: ['run-1'] }]
  }), /applicable rule.*hard/);
  await assert.rejects(() => compileSeedancePackage(project(), 'segment-001', {
    applicableHardRules: [{ id: 'unverified', status: 'hard', evidence: [] }]
  }), /verification evidence/);
});

test('allows distinct character identity owners and rejects duplicate character IDs', async () => {
  const ensemble = project();
  ensemble.assetManifest.items.push(item('character-002', 'character_board', 'project', { characterId: 'character-b', visualAuditId: 'visual-audit-character-002' }));
  const compiled = await compileSeedancePackage(ensemble, 'segment-001');
  assert.ok(compiled.imageInputs.some(({ id }) => id === 'character-002'));

  const duplicate = project();
  duplicate.assetManifest.items.push(item('character-002', 'character_board', 'project', { characterId: 'character-a', visualAuditId: 'visual-audit-character-002' }));
  await assert.rejects(() => compileSeedancePackage(duplicate, 'segment-001'), /each character must use exactly one independent character_board/);

  const polluted = project();
  polluted.assetManifest.items.find(({ type }) => type === 'storyboard').responsibility = 'framing and identity';
  await assert.rejects(() => compileSeedancePackage(polluted, 'segment-001'), /storyboard.*identity/);
});

test('allows distinct product references to own their own structures', async () => {
  const input = project();
  input.assetManifest.items.push(item('product-002', 'product_reference', 'project'));
  const result = await compileSeedancePackage(input, 'segment-001');
  assert.ok(result.imageInputs.some(({ id }) => id === 'product-002'));
});

test('rejects duplicate bytes registered under multiple selected media roles', async () => {
  const input = project();
  const storyboard = input.assetManifest.items.find(({ id }) => id === 'storyboard-001');
  input.assetManifest.items.push(item('duplicate-story-prop', 'story_prop', 'project', {
    path: storyboard.path,
    sha256: storyboard.sha256,
    responsibility: 'duplicate bytes pretending to be a separate prop role'
  }));
  await assert.rejects(
    () => compileSeedancePackage(input, 'segment-001'),
    /duplicate selected media bytes.*one canonical asset/
  );
});

test('keeps contract-forbidden gate evidence out of generation inputs and responsibilities', async () => {
  const input = project();
  const product = input.assetManifest.items.find(({ id }) => id === 'product-001');
  product.required = false;
  product.excludeFromGeneration = true;
  const result = await compileSeedancePackage(input, 'segment-001');
  assert.ok(!result.imageInputs.some(({ id }) => id === 'product-001'));
  assert.equal(result.responsibilityMap['product-001'], undefined);
  assert.deepEqual(result.excludedInputs, [{
    id: 'product-001',
    reason: 'excluded: locked gate evidence that the current segment contract forbids from controlling generated pixels'
  }]);
});

test('rejects unlocked segments, prompts for another segment, and durations over 15 seconds', async () => {
  await assert.rejects(() => compileSeedancePackage(project({ segments: [{ ...segment, status: 'awaiting_review' }] }), 'segment-001'), /segment.*locked/);
  await assert.rejects(() => compileSeedancePackage(project({ prompt: { ...project().prompt, segmentId: 'segment-002' } }), 'segment-001'), /locked Seedance prompt.*segment-001/);
  await assert.rejects(() => compileSeedancePackage(project({ segments: [{ ...segment, duration: 15.1 }] }), 'segment-001'), /duration.*15/);
});

test('selects optional inputs by current-shot relevance and reports every exclusion', async () => {
  const input = project();
  input.assetManifest.items.push(
    item('expression-relevant', 'expression_board', 'segment', { required: false, shotIds: ['shot-002'] }),
    item('wardrobe-irrelevant', 'wardrobe_board', 'segment', { required: false, shotIds: ['shot-999'] })
  );
  const result = await compileSeedancePackage(input, 'segment-001', { imageSlots: 6 });
  assert.ok(result.imageInputs.some(({ id }) => id === 'expression-relevant'));
  assert.deepEqual(result.excludedInputs, [{
    id: 'wardrobe-irrelevant',
    reason: 'excluded: lower relevance after all 6 image slots were filled'
  }]);
});

test('slot selection is semantic and invariant to manifest permutation', async () => {
  const input = project();
  input.assetManifest.items.push(
    item('z-optional', 'expression_board', 'segment', { required: false, shotIds: ['shot-002'] }),
    item('a-optional', 'color_board', 'segment', { required: false, shotIds: ['shot-002'] })
  );
  const first = await compileSeedancePackage(input, 'segment-001', { imageSlots: 6 });
  input.assetManifest.items.reverse();
  const second = await compileSeedancePackage(input, 'segment-001', { imageSlots: 6 });
  assert.deepEqual(first.imageInputs.map(({ id }) => id), second.imageInputs.map(({ id }) => id));
  assert.deepEqual(first.excludedInputs, second.excludedInputs);
  assert.ok(first.imageInputs.some(({ id }) => id === 'a-optional'));
  assert.ok(first.excludedInputs.some(({ id }) => id === 'z-optional'));
});

test('fails instead of silently dropping required assets when media slots are exhausted', async () => {
  const input = project();
  for (let index = 0; index < 7; index += 1) {
    input.assetManifest.items.push(item(`prop-${index}`, 'story_prop', 'project', {
      responsibility: `prop ${index} appearance`
    }));
  }
  await assert.rejects(() => compileSeedancePackage(input, 'segment-001'), /required image inputs exceed 9 slots/);
});

test('uses the verified Seedance 2.5 media limits instead of the Seedance 2.0 nine-image limit', async () => {
  const input = project();
  for (let index = 0; index < 7; index += 1) {
    input.assetManifest.items.push(item(`seedance25-prop-${index}`, 'story_prop', 'project', {
      responsibility: `seedance 2.5 prop ${index} appearance`
    }));
  }
  const resolutionContract = createVideoResolutionContract({
    profileId: 'seedance-2-5-libtv-v1',
    requestedResolution: '1080p'
  });
  const result = await compileSeedancePackage(input, 'segment-001', { resolutionContract, executionRequirementOverrides: executionOverride('resolution', resolutionContract.resolution) });
  assert.equal(result.imageInputs.length, 12);
  assert.equal(result.videoModel, 'Seedance 2.5');
  assert.equal(result.resolution, '1080p');
});

test('supports deterministic identity pair boards for Seedance 2.0 slot compression', async () => {
  const input = project();
  const pair = (number, left, right) => item(`identity-pair-${number}`, 'identity_pair_board', 'segment', {
    responsibility: `two mapped identities ${left} and ${right} only`,
    mustNotControl: ['scene', 'story action', 'camera', 'product appearance', 'reference-board layout'],
    mediaKind: 'image', required: true,
    sourceAssetIds: [left, right],
    identitySlotBindings: [
      { side: 'left', identityAssetId: left },
      { side: 'right', identityAssetId: right }
    ],
    compositionMethod: 'deterministic_center_crop_and_horizontal_stack_no_generation'
  });
  input.assetManifest.items = [
    ...input.assetManifest.items.filter(asset => asset.type !== 'character_board'),
    pair('001', 'mother-01', 'mother-02'),
    pair('002', 'mother-03', 'mother-04'),
    pair('003', 'mother-05', 'mother-06'),
    pair('004', 'mother-07', 'mother-08')
  ];
  input.verifiedAssetManifestEvidence = {
    id: input.assetManifest.id,
    sha256: 'a'.repeat(64),
    reviewId: input.assetManifest.lockedByReviewId
  };
  const result = await compileSeedancePackage(input, 'segment-001', { allowVideoInputs: true });
  assert.equal(result.imageInputs.filter(asset => asset.id.startsWith('identity-pair-')).length, 4);
  assert.deepEqual(result.responsibilityMap['identity-pair-001'].controls, ['identity', 'body_shape', 'body_proportion', 'wardrobe']);
  assert.ok(result.responsibilityMap['identity-pair-001'].mustNotControl.includes('reference-board layout'));
  input.assetManifest.items.find(asset => asset.id === 'identity-pair-004').sourceAssetIds[0] = 'mother-01';
  input.assetManifest.items.find(asset => asset.id === 'identity-pair-004').identitySlotBindings[0].identityAssetId = 'mother-01';
  await assert.rejects(
    () => compileSeedancePackage(input, 'segment-001', { allowVideoInputs: true }),
    /responsibility conflict: identity for mother-01/
  );
});

test('schema publishes the package boundary and fixture CLI performs a network-free dry run', async (t) => {
  const schema = JSON.parse(await readFile(new URL('../../schemas/seedance-package.schema.json', import.meta.url)));
  assert.deepEqual(schema.required, [
    'sourcePromptPath', 'promptPath', 'duration', 'ratio', 'resolution', 'generateAudio', 'videoModelProfileId', 'videoExecutor',
    'videoModel', 'sourceResolutionBaseline', 'imageInputs', 'videoInputs', 'audioInputs',
    'mediaBindingContractVersion', 'mediaBindings', 'responsibilityMap', 'excludedInputs', 'hardRuleIds', 'governanceBindings'
  ]);
  assert.deepEqual(schema.properties.ratio, { const: '9:16' });
  assert.equal(schema.properties.duration.maximum, 15);
  assert.equal(schema.properties.imageInputs.maxItems, 30);
  assert.equal(schema.properties.videoInputs.maxItems, 10);
  assert.equal(schema.properties.audioInputs.maxItems, 10);
  assert.deepEqual(schema.$defs.inputs.items.required, ['id', 'path', 'sha256', 'status', 'reason']);
  assert.deepEqual(schema.properties.excludedInputs.items.required, ['id', 'reason']);
  assert.deepEqual(schema.properties.responsibilityMap.additionalProperties.required, ['controls', 'mustNotControl']);

  const fixtureRoot = await mkdtemp(join(tmpdir(), 'seedance-cli-fixture-'));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  await cp(new URL('../fixtures/project-ready/', import.meta.url), fixtureRoot, { recursive: true });
  const result = await runCompileSeedance([
    '--project', fixtureRoot, '--segment', 'segment-001',
    '--rule-context', 'tests/fixtures/context-segment-001.json'
  ]);
  assert.equal(result.summary.ratio, '9:16');
  assert.equal(result.summary.duration, 12);
  assert.equal(result.summary.imageInputCount, 5);
  assert.equal(result.summary.hardRuleCount, 1);
  const packageJson = JSON.parse(await readFile(result.path, 'utf8'));
  assert.equal(packageJson.sourcePromptPath, 'prompts/segment-001.txt');
  assert.equal(packageJson.promptPath, 'prompts/segment-001/execution-prompt.txt');
  assert.equal(packageJson.mediaBindings.length, 5);
  // No --video-model: the compiler binds the project default (VIDEO_DEFAULT_MODEL).
  assert.equal(packageJson.videoModelProfileId, 'wan-3-prime-libtv-v1');
  assert.equal(packageJson.videoExecutor, 'libtv');
  assert.equal(packageJson.videoModel, 'Wan 3.0 Prime');
  assert.equal(packageJson.generateAudio, true);
  assert.equal(packageJson.sourceResolutionBaseline, null);
  const executionPrompt = await readFile(join(fixtureRoot, packageJson.promptPath), 'utf8');
  assert.match(executionPrompt, /@图5 controls only the shot sequence/u);
  assert.doesNotMatch(executionPrompt, /@图1=segment-001-storyboard|【参考素材｜本次实际上传】/u);
  assert.equal(packageJson.governanceBindings.segmentContract.status, 'locked');
  assert.equal(packageJson.governanceBindings.shotNarration.id, 'narration-segment-001');
  assert.equal(packageJson.governanceBindings.seedancePrompt.status, 'locked');
  assert.equal(packageJson.governanceBindings.assetManifest.status, 'locked');
  const persisted = JSON.parse(await readFile(result.path, 'utf8'));
  assert.ok(persisted.imageInputs.every(({ status }) => status === 'locked'));
  assert.deepEqual(persisted.hardRuleIds, ['rule-verified']);

  await assert.rejects(runCompileSeedance([
    '--project', fixtureRoot, '--segment', 'segment-001', '--disable-audio'
  ]), /generated audio/);
  const overrideFile = join(fixtureRoot, 'current-execution-exceptions.json');
  await writeFile(overrideFile, JSON.stringify(executionOverride('generatedAudio', false, 'project-ready')));
  const muted = await runCompileSeedance(['--project', fixtureRoot, '--segment', 'segment-001', '--execution-requirement-overrides', overrideFile]);
  assert.equal(JSON.parse(await readFile(muted.path, 'utf8')).generateAudio, false);
});

test('compile CLI rejects stale or forged manifest evidence and locked items without real reviews', async () => {
  const fixture = new URL('../fixtures/project-ready/', import.meta.url);
  const makeCopy = async () => {
    const root = await mkdtemp(join(tmpdir(), 'seedance-manifest-evidence-'));
    await cp(fixture, root, { recursive: true });
    return root;
  };

  const staleRoot = await makeCopy();
  const stalePath = join(staleRoot, 'assets/segment-001-asset-manifest.json');
  const stale = JSON.parse(await readFile(stalePath, 'utf8'));
  stale.items[0].responsibility = 'forged responsibility after approval';
  await writeFile(stalePath, JSON.stringify(stale, null, 2));
  await assert.rejects(runCompileSeedance([
    '--project', staleRoot, '--segment', 'segment-001'
  ]), /manifest human review checksum binding/);

  const forgedRoot = await makeCopy();
  const reviewPath = join(forgedRoot, 'reviews/review-segment-001-assets.json');
  const forged = JSON.parse(await readFile(reviewPath, 'utf8'));
  await writeFile(reviewPath, JSON.stringify({ ...forged, actor: 'model' }));
  await assert.rejects(runCompileSeedance([
    '--project', forgedRoot, '--segment', 'segment-001'
  ]), /manifest human review checksum binding/);

  const missingItemReviewRoot = await makeCopy();
  await rm(join(missingItemReviewRoot, 'reviews/review-segment-001-storyboard.json'));
  await assert.rejects(runCompileSeedance([
    '--project', missingItemReviewRoot, '--segment', 'segment-001'
  ]), /artifact review checksum binding.*segment-001-storyboard/);
});

test('compile CLI rejects ambiguous highest-revision locked segmentation artifacts', async () => {
  const root = await mkdtemp(join(tmpdir(), 'seedance-segmentation-conflict-'));
  await mkdir(join(root, 'segments'), { recursive: true });
  await mkdir(join(root, 'assets'), { recursive: true });
  const segmentation = id => ({
    id, type: 'segmentation', revision: 2, status: 'locked', path: `segments/${id}.json`,
    lockedByReviewId: `review-${id}`
  });
  const prompt = {
    id: 'prompt-001', type: 'seedance_prompt', revision: 1, status: 'locked',
    path: 'prompts/segment-001.txt', lockedByReviewId: 'review-prompt', segmentId: 'segment-001'
  };
  await writeFile(join(root, 'project-state.json'), JSON.stringify({
    artifacts: [segmentation('seg-a'), segmentation('seg-b'), prompt]
  }));
  await writeFile(join(root, 'assets', 'segment-001-asset-manifest.json'), JSON.stringify(project().assetManifest));
  await assert.rejects(runCompileSeedance(['--project', root, '--segment', 'segment-001']), /multiple locked segmentation artifacts.*revision 2/);
});

test('canonical loader can require a locked segmentation artifact and ignores loose directory files when present', async () => {
  const root = await mkdtemp(join(tmpdir(), 'seedance-canonical-'));
  await mkdir(join(root, 'segments'));
  await writeFile(join(root, 'segments', 'loose.json'), JSON.stringify({ id: 'loose-segment' }));
  await assert.rejects(
    loadCanonicalSegments(root, { artifacts: [] }, { requireLockedSegmentation: true }),
    /locked segmentation artifact is required/
  );

  const approved = { segments: [segment] };
  const approvedText = JSON.stringify(approved);
  const approvedSha = createHash('sha256').update(approvedText).digest('hex');
  await mkdir(join(root, 'reviews'));
  await writeFile(join(root, 'segments', 'approved.json'), approvedText);
  const artifact = {
    id: 'segmentation-001', type: 'segmentation', revision: 1, status: 'locked',
    path: 'segments/approved.json', lockedByReviewId: 'review-segmentation-001', sha256: approvedSha
  };
  await writeFile(join(root, 'reviews', 'review-segmentation-001.json'), JSON.stringify({
    artifactId: artifact.id, actor: 'human', decision: 'approved', artifactSha256: approvedSha
  }));
  assert.deepEqual(
    await loadCanonicalSegments(root, { artifacts: [artifact] }, { requireLockedSegmentation: true }),
    [segment]
  );
});


test('POV canonical image owns wardrobe only and cannot acquire identity or body controls', async () => {
  const input = project();
  input.assetManifest.items.push(item('grandma-pov', 'character_identity_single_view', 'project', {
    characterId: 'grandma', visualContractVersion: 1, visualAuditId: 'audit-grandma',
    supplementalRole: 'pov_wardrobe_only', required: true,
    responsibility: 'POV edge clothing only',
    mustNotControl: ['identity', 'face', 'body proportions', 'background', 'pose']
  }));
  const result = await compileSeedancePackage(input, 'segment-001');
  assert.deepEqual(result.responsibilityMap['grandma-pov'].controls, ['wardrobe']);
  assert.ok(result.responsibilityMap['grandma-pov'].mustNotControl.includes('identity'));
});

test('explicit approved reference roles isolate opening state, canonical structure and non-dialogue rhythm', async () => {
  const input = project();
  input.segments = [{ ...segment, projectAssetIds: ['wear-opening-role', 'product-role'], segmentAssetRequirements: ['timing_audio_reference'] }];
  input.assetManifest.items = [
    item('wear-opening-role', 'character_product_state', 'project', { sourceAssetType: 'product_wearing_reference', responsibilityRole: 'wearing_opening_canonical' }),
    item('product-role', 'product_reference', 'project', { responsibilityRole: 'product_structure_without_color', mustNotControl: ['original reference color'] }),
    item('audio-role', 'timing_audio_reference', 'segment', { mediaKind: 'audio', responsibilityRole: 'non_dialogue_action_timing' })
  ];
  const result = await compileSeedancePackage(input, 'segment-001');
  const roles = result.responsibilityMap;
  assert.ok(roles['wear-opening-role'].controls.includes('wardrobe'));
  assert.ok(roles['wear-opening-role'].controls.includes('scene_structure'));
  assert.ok(roles['wear-opening-role'].controls.includes('camera_framing'));
  assert.ok(!roles['wear-opening-role'].controls.includes('product_structure'));
  assert.deepEqual(roles['product-role'].controls, ['product_structure', 'product_material', 'product_surface']);
  assert.deepEqual(roles['audio-role'].controls, ['action_clock', 'trim_window']);
});


test('depth body motion role compiles exact video binding without camera or appearance authority',async()=>{
 const depth=item('depth-body-only','depth_video_reference','segment',{mediaKind:'video',responsibilityRole:'depth_body_motion_only',responsibility:'body motion and relative depth only',mustNotControl:['camera path','camera framing','subject scale','identity','wardrobe','product structure','product color']});
 const input=project();input.assetManifest.items.push(depth);const compiled=await compileSeedancePackage(input,'segment-001',{allowVideoInputs:true});
 assert.deepEqual(compiled.videoInputs.map(x=>x.id),[depth.id]);assert.equal(compiled.videoInputs[0].sha256,depth.sha256);
 assert.deepEqual(compiled.responsibilityMap[depth.id].controls,['body_motion','relative_body_depth','pose','action_timing']);
 for(const control of ['camera_path','camera_framing','subject_scale','identity','wardrobe','product_structure','product_color'])assert.equal(compiled.responsibilityMap[depth.id].controls.includes(control),false);
 const {compileSeedanceMediaBoundPrompt}=await import('../../src/services/seedance-media-binding-service.js');const bound=compileSeedanceMediaBoundPrompt(`Use @素材[${depth.id}] for body motion only.`,compiled);
 assert.ok(bound.bindings.some(x=>x.id===depth.id&&x.sha256===depth.sha256&&x.controls.includes('body_motion')));
});

test('static timing reference cannot acquire motion or camera-path authority', async () => {
  const input = project();
  input.assetManifest.items.push(item('static-six-scene-timing', 'reference_video', 'project', {
    mediaKind: 'video', responsibilityRole: 'timing_reference_cuts_only',
    responsibility: 'approved static scene order and cuts only',
    mustNotControl: ['target human motion', 'static poses as final motion', 'voice']
  }));
  const result = await compileSeedancePackage(input, 'segment-001', { allowVideoInputs: true });
  assert.deepEqual(result.responsibilityMap['static-six-scene-timing'].controls,
    ['scene_order', 'shot_transitions', 'shot_composition', 'product_color']);
  assert.ok(result.responsibilityMap['static-six-scene-timing'].mustNotControl.includes('target human motion'));
  assert.equal(result.videoInputs.length, 1);
});

test('ordinary motion references retain their existing authority', async () => {
  const input = project();
  input.assetManifest.items.push(item('ordinary-motion-reference', 'reference_video', 'project', { mediaKind: 'video' }));
  const result = await compileSeedancePackage(input, 'segment-001', { allowVideoInputs: true });
  assert.deepEqual(result.responsibilityMap['ordinary-motion-reference'].controls,
    ['camera_path', 'action_timing', 'blocking']);
});

test('locked static timing-video fallback uses cuts-only semantics instead of original motion', async () => {
  const input = project();
  const media = mediaFixture('locked-static-fallback');
  const ref = { id: 'locked-static-fallback', type: 'reference_video', assetType: 'timing_reference_control',
    revision: 2, status: 'locked', lockedByReviewId: 'review-locked-static-fallback',
    path: media.path, sha256: media.sha256 };
  await mkdir(join(mediaRoot, 'reviews'), { recursive: true });
  await writeFile(join(mediaRoot, 'reviews', `${ref.lockedByReviewId}.json`), JSON.stringify({
    id: ref.lockedByReviewId, artifactId: ref.id, actor: 'human', decision: 'approved', artifactSha256: media.sha256
  }));
  input.artifacts.push(ref);
  const result = await compileSeedancePackage(input, 'segment-001', { includeReferenceVideo: true, allowVideoInputs: true });
  assert.deepEqual(result.responsibilityMap[ref.id].controls,
    ['scene_order', 'shot_transitions', 'shot_composition', 'product_color']);
  assert.ok(result.responsibilityMap[ref.id].mustNotControl.includes('static poses as final motion'));
  assert.deepEqual(result.videoInputs.map(v => v.id), [ref.id]);
});

test('explicit reference ID overrides a higher-revision historical video', async () => {
  const input = project();
  input.segments = [{ ...segment, requiredReferenceVideoIds: ['required-static-cuts'] }];
  await mkdir(join(mediaRoot, 'reviews'), { recursive: true });
  for (const [id, revision, assetType] of [['required-static-cuts', 1, 'timing_reference_control'], ['unwanted-history', 20, undefined]]) {
    const media = mediaFixture(id);
    input.artifacts.push({ id, type: 'reference_video', revision, assetType, status: 'locked', path: media.path, sha256: media.sha256, lockedByReviewId: `review-${id}` });
    await writeFile(join(mediaRoot, 'reviews', `review-${id}.json`), JSON.stringify({ id: `review-${id}`, actor: 'human', decision: 'approved', artifactId: id, artifactSha256: media.sha256 }));
  }
  const result = await compileSeedancePackage(input, 'segment-001', { includeReferenceVideo: true, allowVideoInputs: true });
  assert.deepEqual(result.videoInputs.map(i => i.id), ['required-static-cuts']);
  input.segments[0].requiredReferenceVideoIds = ['not-locked'];
  await assert.rejects(() => compileSeedancePackage(input, 'segment-001', { includeReferenceVideo: true, allowVideoInputs: true }), /locked reference video/);
});

for (const strategy of ['external_remux', 'preserve_source_audio_exact']) {
  test(`compiler rejects the user-forbidden ${strategy} strategy`, async () => {
    const input = project();
    const audio = item(`source-audio-${strategy}`, 'dialogue_audio_reference', 'segment', { mediaKind: 'audio' });
    input.assetManifest.items.push(audio);
    const audioExecutionPlan = { strategy, generateAudio: true, enableSound: true,
      approvedSourceAudio: { artifactId: audio.id, sha256: audio.sha256 } };
    await assert.rejects(compileSeedancePackage(input, 'segment-001', { audioExecutionPlan, generateAudio: true }), /该策略已被用户禁止/);
  });
}

test('compiler reference-guided and independent dialogue timing audio still occupy actualslots', async () => {
  const input = project();
  const audio = item('guided-original', 'dialogue_audio_reference', 'segment', { mediaKind: 'audio' });
  const timing = item('independent-speech-clock', 'dialogue_audio_reference', 'segment', { mediaKind: 'audio' });
  input.assetManifest.items.push(audio, timing);
  const guided = await compileSeedancePackage(input, 'segment-001', { audioExecutionPlan: {
    strategy: 'reference_guided', generateAudio: true, enableSound: true,
    approvedSourceAudio: { artifactId: audio.id, sha256: audio.sha256 }
  } });
  assert.deepEqual(new Set(guided.audioInputs.map(a => a.id)), new Set([audio.id, timing.id]));
});

test('compiler honors generic sourceartifact no-upload even ifmanifest losttheflag', async () => {
  const input = project();
  const audio = item('local-source-flag', 'timing_audio_reference', 'segment', { mediaKind: 'audio' });
  input.assetManifest.items.push(audio);
  input.artifacts.push({ id: audio.id, generationInputAllowed: false });
  const result = await compileSeedancePackage(input, 'segment-001');
  assert.equal(result.audioInputs.length, 0);
  assert.equal(result.excludedInputs[0].id, audio.id);
});

test('source-repaired opening semantic role cannot be inferred or stamped without mandatory authorities',async()=>{
 const input=project();const frame=item('unbound-repaired-frame','character_product_state','segment',{mediaKind:'image',responsibilityRole:'source_repaired_opening_canonical'});
 input.assetManifest.items.push(frame);
 await assert.rejects(compileSeedancePackage(input,'segment-001'),/mandatory authority bindings/);
});

test('canonical prompt selection excludes higher compiled execution and invalidated outputs',async()=>{
 const {lockedPrompt}=await import('../../src/commands/compile-seedance.js');
 const original=project().prompt;
 const result=lockedPrompt({artifacts:[original,{...original,id:'compiled-output',revision:20,promptStage:'compiled_execution'},{...original,id:'invalidated-original',revision:21,invalidatedByScopeRevisionId:'scope2'}]},'segment-001');
 assert.equal(result.id,original.id);
 assert.equal(lockedPrompt({artifacts:[{...original,promptStage:'compiled_execution'}]},'segment-001'),undefined);
});


test('preserves checksum-bound first-last mode and presentation order without extra runtime media', async () => {
  const input = project();
  const first = input.assetManifest.items.find(item => item.type === 'storyboard');
  const last = input.assetManifest.items.find(item => item.type === 'camera_blocking');
  input.assetManifest.inputMode = 'frames2video';
  input.assetManifest.frameControlContract = {
    firstFrameAssetId: first.id, firstFrameSha256: first.sha256,
    lastFrameAssetId: last.id, lastFrameSha256: last.sha256
  };
  for (const entry of input.assetManifest.items) if (![first, last].includes(entry)) { entry.excludeFromGeneration = true; entry.required = false; }
  const result = await compileSeedancePackage(input, 'segment-001');
  assert.equal(result.inputMode, 'frames2video');
  assert.deepEqual(result.frameControlContract, input.assetManifest.frameControlContract);
  assert.deepEqual(result.imageInputs.map(item => item.id), [first.id, last.id]);
  assert.equal(result.duration, 12);
  assert.equal(result.resolution, '480p');
  assert.equal(result.generateAudio, true);
  input.assetManifest.frameControlContract.firstFrameSha256 = 'a'.repeat(64);
  await assert.rejects(compileSeedancePackage(input, 'segment-001'), /exact first\/last asset IDs/);
  input.assetManifest.frameControlContract.firstFrameSha256 = first.sha256;
  input.assetManifest.items[0].excludeFromGeneration = false;
  await assert.rejects(compileSeedancePackage(input, 'segment-001'), /exactly two image-only/);
  input.assetManifest.items[0].excludeFromGeneration = true;
  input.assetManifest.items.push(item('unexpected-audio', 'dialogue_audio_reference', 'segment', { mediaKind: 'audio' }));
  await assert.rejects(compileSeedancePackage(input, 'segment-001'), /exactly two image-only/);
});

test('first-frame responsibility stays bounded even when selected as approved opening', async () => {
  const { declaredResponsibilities } = await import('../../src/services/seedance-package-service.js');
  const frame = { id: 'host-opening', type: 'first_frame_state', sha256: 'a'.repeat(64), characterId: 'host', responsibility: 'visible identity and scene only', mustNotControl: ['dialogue'] };
  const map = declaredResponsibilities([frame], { assetId: frame.id, assetSha256: frame.sha256 });
  assert.deepEqual(map['host-opening'].controls, ['first_frame_state', 'identity', 'wardrobe', 'scene_structure', 'lighting', 'camera_framing', 'initial_pose']);
  assert.ok(!map['host-opening'].controls.includes('body_proportion'));
  assert.ok(!map['host-opening'].controls.includes('props'));
});

test('approved clean host opening plus timing audio compiles as exactly one image and no video', async () => {
  const input = project();
  const opening = item('clean-host-first-frame', 'first_frame_state', 'project', { mediaKind: 'image',
    characterId: 'source-host', visualContractVersion: 1, visualAuditId: 'opening-pixel-audit' });
  const timing = item('approved-cadence', 'timing_audio_reference', 'project', { mediaKind: 'audio' });
  input.segments = [{ ...segment, projectAssetIds: [opening.id, timing.id], segmentAssetRequirements: [] }];
  input.assetManifest.items = [opening, timing];
  const result = await compileSeedancePackage(input, 'segment-001');
  assert.deepEqual(result.imageInputs.map(x => x.id), [opening.id]);
  assert.deepEqual(result.audioInputs.map(x => x.id), [timing.id]);
  assert.equal(result.videoInputs.length, 0);
  assert.equal(result.generateAudio, true);
  assert.ok(result.responsibilityMap[opening.id].controls.includes('camera_framing'));
  assert.ok(!result.responsibilityMap[opening.id].controls.includes('body_proportion'));
});


test('explicit native prosody-only scope narrows timing reference map and actual media bindings without weakening legacy timing', async () => {
  const { buildSeedanceMediaBindings } = await import('../../src/services/seedance-media-binding-service.js');
  const input = project();
  const timing = item('tone-only-audio', 'timing_audio_reference', 'project', { mediaKind: 'audio', responsibility: 'dialogue cadence and pauses', responsibilityRole: 'non_dialogue_action_timing' });
  input.assetManifest.items.push(timing);
  const audioExecutionPlan = { kind: 'audio_execution_plan_v1', version: 1, strategy: 'native_generate', generateAudio: true, enableSound: true, referenceInputUse: 'prosody_only', syncAuthority: 'current_dialogue_text', rationale: 'source audio supplies prosody only', promptPolicy: { allowedAudibleFacts: [], prohibitedClaims: [] }, remux: { required: false } };
  const result = await compileSeedancePackage(input, 'segment-001', { audioExecutionPlan });
  assert.deepEqual(result.responsibilityMap[timing.id].controls, ['cadence', 'pauses', 'stress']);
  for (const forbidden of ['action_clock', 'trim_window', 'precise dialogue clock', 'final speaker timbre', 'speaker identity', 'dialogue wording']) assert.ok(result.responsibilityMap[timing.id].mustNotControl.includes(forbidden));
  const bindings = buildSeedanceMediaBindings(result);
  const binding = bindings.find(b => b.id === timing.id);
  assert.deepEqual(binding.controls, result.responsibilityMap[timing.id].controls);
  assert.deepEqual(binding.mustNotControl, result.responsibilityMap[timing.id].mustNotControl);
  delete timing.responsibilityRole;
  const legacy = await compileSeedancePackage(input, 'segment-001');
  assert.ok(legacy.responsibilityMap[timing.id].controls.includes('dialogue_timing'));
  assert.ok(legacy.responsibilityMap[timing.id].controls.includes('action_clock'));
});

test('story-bound age pair compiles temporal identity ownership with exactly three image inputs', async () => {
  const { bindStoryIdentityAgeCoverage } = await import('../../src/services/asset-service.js');
  const old = item('age-old', 'character_identity_single_view', 'project', {
    mediaKind: 'image', characterId: 'same-woman', visualContractVersion: 1, visualAuditId: 'audit-old' });
  const young = item('age-young', 'character_identity_single_view', 'project', {
    mediaKind: 'image', characterId: 'same-woman', visualContractVersion: 1, visualAuditId: 'audit-young' });
  const product = item('age-product', 'product_reference', 'project', { mediaKind: 'image' });
  const opening = { ...old, id: 'age-opening', type: 'first_frame_state', required: false };
  const story = { id: 'age-story', type: 'story_plan', status: 'locked', revision: 1, sha256: 'd'.repeat(64) };
  const payload = { id: story.id, assetPlan: [
    { assetType: 'character_front_face_closeup_v1', decision: 'required', artifactIds: [old.id, young.id] },
    { assetType: 'product_reference', decision: 'required', artifactIds: [product.id] },
    { assetType: 'first_frame_state', decision: 'required', artifactIds: [opening.id], reusedFromAssetId: old.id }
  ], finalExecutionDecision: { inputStrategy: 'minimum_inputs_experimental', plannedImageInputArtifactIds: [old.id, young.id, product.id],
    firstFrameReuse: { artifactId: opening.id, reusedFromArtifactId: old.id, duplicateMediaUploadRequired: false } } };
  const sources = [old, young, product, opening].map(i => ({ ...i, type: 'project_asset',
    assetType: [old.id, young.id].includes(i.id) ? 'character_front_face_closeup_v1' : i.type }));
  const manifest = bindStoryIdentityAgeCoverage({ verifiedStoryPlanId: story.id,
    verifiedStoryPlanPayloadSha256: story.sha256, artifacts: sources }, story, payload, {
    id: 'age-assets', segmentId: 'segment-001', status: 'locked', lockedByReviewId: 'review-age-assets',
    sourceArtifactIds: { script: story.id, shotlist: story.id }, items: [old, young, product, opening] });
  const input = project({ assetManifest: manifest, segments: [{ ...segment, projectAssetIds: [old.id, young.id, product.id], segmentAssetRequirements: [] }] });
  const result = await compileSeedancePackage(input, 'segment-001');
  assert.equal(result.imageInputs.length, 3);
  assert.equal(result.imageInputs.some(i => i.id === opening.id), false);
  assert.equal(result.responsibilityMap[old.id].ageStage, 'aged');
  assert.equal(result.responsibilityMap[young.id].ageStage, 'young');
  assert.equal(result.responsibilityMap[young.id].characterId, 'same-woman');
  assert.deepEqual(result.responsibilityMap[old.id].controls, ['identity', 'source_visible_hair']);
  for (const ref of [old, young]) {
    assert.ok(!result.responsibilityMap[ref.id].controls.includes('source_visible_neckline'));
    assert.ok(result.responsibilityMap[ref.id].mustNotControl.includes('neckline'));
    assert.ok(result.responsibilityMap[ref.id].mustNotControl.includes('wardrobe'));
  }
  const ordinary = structuredClone(input);
  delete ordinary.assetManifest.identityAgeCoverage;
  await assert.rejects(() => compileSeedancePackage(ordinary, 'segment-001'), /exactly one independent/);
  const tampered = structuredClone(input);
  tampered.assetManifest.items.find(i => i.id === young.id).sha256 = 'e'.repeat(64);
  await assert.rejects(() => compileSeedancePackage(tampered, 'segment-001'), /SHA changed/);
  assert.throws(() => declaredResponsibilities([old, young]), /responsibility conflict/);
  assert.throws(() => declaredResponsibilities([{ ...old, sha256: 'e'.repeat(64) }, young], null, null, manifest), /binding changed/);
});


test('three-panel character reference compiles with identity and visible wardrobe only', async () => {
  const input = project();
  const asset = input.assetManifest.items.find(x => x.type === 'character_board');
  asset.type = 'character_reference_three_panel';
  asset.responsibility = 'one character identity from the headshot and visible front/back wardrobe only; three-panel reference, not four-view coverage';
  asset.mustNotControl = ['scene', 'story action', 'camera', 'product appearance', 'color grade', 'reference-board layout', 'unseen body or wardrobe details'];
  const result = await compileSeedancePackage(input, 'segment-001');
  assert.ok(result.imageInputs.some(x => x.id === asset.id));
  assert.deepEqual(result.responsibilityMap[asset.id].controls, ['identity', 'wardrobe']);
  assert.ok(result.responsibilityMap[asset.id].mustNotControl.includes('unseen body or wardrobe details'));
  assert.equal(asset.type, 'character_reference_three_panel');
  const duplicate = {...asset, id:'duplicate-three-panel'};
  input.assetManifest.items.push(duplicate);
  await assert.rejects(() => compileSeedancePackage(input, 'segment-001'), /each character must use exactly one independent character_board/);
});

test('narrow wardrobe detail declarations cannot displace the sole global wardrobe owner', () => {
  const identity = item('main-owner', 'character_identity_single_view', 'project', { characterId: 'woman' });
  const side = item('side-detail', 'wardrobe_board', 'project', { characterId: 'woman', authorityScope: 'wardrobe_hair_only' });
  const back = item('back-detail', 'wardrobe_board', 'project', { characterId: 'woman', authorityScope: 'wardrobe_hair_only' });
  const map = declaredResponsibilities([identity, side, back]);
  assert.deepEqual(Object.keys(map).filter(id => map[id].controls.includes('wardrobe')), [identity.id]);
  for (const a of [side, back]) {
    assert.deepEqual(map[a.id].controls, ['wardrobe_detail_reference', 'hairstyle_detail_reference']);
    for (const role of ['identity', 'face', 'body shape', 'body proportions', 'story action', 'scene', 'camera', 'product appearance']) assert.ok(map[a.id].mustNotControl.includes(role));
  }
  assert.throws(() => declaredResponsibilities([identity, { ...side, authorityScope: undefined }]), /responsibility conflict: wardrobe/);
});

test('package detail references require real current exception and manifest evidence, not a scope label', async t => {
  const { writeJsonAtomic } = await import('../../src/storage/json-store.js');
  const { sha256File } = await import('../../src/storage/checksum.js');
  const { wardrobeHairManifestAuthority } = await import('../../src/services/asset-service.js');
  const root = await mkdtemp(join(tmpdir(), 'package-narrow-wardrobe-'));t.after(() => rm(root,{recursive:true,force:true}));
  const input = project({root});const state={artifacts:[]};
  await cp(mediaRoot, root, {recursive:true});
  const reviewAsset = async (a,actor='human') => {
    state.artifacts.push(a);
    await writeJsonAtomic(join(root,`reviews/${a.lockedByReviewId}.json`),{actor,decision:'approved',machineReviewed:actor==='system',artifactId:a.id,artifactSha256:a.sha256});
  };
  for(const i of input.assetManifest.items) await reviewAsset({id:i.id,type:i.scope==='project'?'project_asset':'segment_asset',assetType:i.type,status:'locked',revision:i.revision,path:i.path,sha256:i.sha256,lockedByReviewId:i.lockedByReviewId,...(i.scope==='segment'?{segmentId:'segment-001'}:{})});
  const exceptions=[];
  for(const id of ['side-narrow','back-narrow']){
    const a={id,type:'project_asset',assetType:'character_identity_single_view',mediaKind:'image',characterId:'character-a',visualContractVersion:1,revision:1,status:'locked',path:`assets/${id}.png`,lockedByReviewId:`review-${id}`,visualAuditId:`audit-${id}`,humanVisualExceptionId:`exception-${id}`};
    await writeFile(join(root,a.path),id);a.sha256=await sha256File(join(root,a.path));await reviewAsset(a);
    const payload={assetId:id,assetRevision:1,assetSha256:a.sha256,decision:'FAIL',blockerCount:1,checks:[{id:'front_full_body',result:'FAIL'}]};
    const audit={id:a.visualAuditId,type:'asset_visual_audit',assetType:a.assetType,...payload,failedCheckIds:['front_full_body'],observedIdentityCount:1,inspectionMode:'multimodal_pixels',inspectorContextMode:'clean_zero_context',inspectorTaskId:'test-fresh-auditor',revision:1,status:'locked',path:`audits/${id}.json`,lockedByReviewId:`review-audit-${id}`};
    await writeJsonAtomic(join(root,audit.path),payload);audit.sha256=await sha256File(join(root,audit.path));await reviewAsset(audit,'system');
    const ep={assetId:id,assetRevision:1,assetSha256:a.sha256,visualAuditId:audit.id,acceptedFailedCheckIds:['front_full_body'],authorityScope:'wardrobe_hair_only'};
    const ex={id:a.humanVisualExceptionId,type:'human_visual_exception',...ep,revision:1,status:'locked',path:`exceptions/${id}.json`,lockedByReviewId:`review-exception-${id}`};
    await writeJsonAtomic(join(root,ex.path),ep);ex.sha256=await sha256File(join(root,ex.path));await reviewAsset(ex);exceptions.push(ex);
    const authority=wardrobeHairManifestAuthority(a,ex);
    input.assetManifest.items.push({id:a.id,status:'locked',scope:'project',revision:1,path:a.path,sha256:a.sha256,lockedByReviewId:a.lockedByReviewId,mediaKind:'image',characterId:a.characterId,visualAuditId:audit.id,...authority});
  }
  const manifestPath=`assets/segment-001-asset-manifest.json`;await writeJsonAtomic(join(root,manifestPath),input.assetManifest);
  await writeJsonAtomic(join(root,`reviews/${input.assetManifest.lockedByReviewId}.json`),{id:input.assetManifest.lockedByReviewId,artifactKind:'asset_manifest',artifactId:input.assetManifest.id,segmentId:'segment-001',actor:'human',decision:'approved',manifestSha256:await sha256File(join(root,manifestPath))});
  await writeJsonAtomic(join(root,'project-state.json'),state);
  const result=await compileSeedancePackage(input,'segment-001');
  assert.deepEqual(Object.keys(result.responsibilityMap).filter(id=>result.responsibilityMap[id].controls.includes('wardrobe')),['character-001']);
  for(const id of ['side-narrow','back-narrow'])assert.deepEqual(result.responsibilityMap[id].controls,['wardrobe_detail_reference','hairstyle_detail_reference']);
  await assert.rejects(()=>compileSeedancePackage({...input,root:undefined},'segment-001'),/project root/);
  for(const label of ['missing exception','unapproved scope','stale exception']){
    const altered=structuredClone(state);const ex=altered.artifacts.find(a=>a.id===exceptions[0].id);
    if(label==='missing exception')altered.artifacts=altered.artifacts.filter(a=>a.id!==ex.id);
    if(label==='unapproved scope')delete ex.authorityScope;
    if(label==='stale exception')ex.assetSha256='e'.repeat(64);
    await writeJsonAtomic(join(root,'project-state.json'),altered);
    await assert.rejects(()=>compileSeedancePackage(input,'segment-001'),/wardrobe|stale or does not match/,label);
  }
});

test('local body-state reference controls only body state and local garment opening', () => {
  const body = { id: 'local-belly', type: 'character_body_state_single_view', characterId: 'woman', responsibility: 'local geometry only', mustNotControl: ['identity', 'whole-body shape', 'face', 'pose', 'camera'] };
  const map = declaredResponsibilities([body]);
  assert.deepEqual(map[body.id].controls, ['body_state', 'local_garment_opening']);
  for (const forbidden of ['identity', 'body_shape', 'body_proportion', 'wardrobe']) assert.ok(!map[body.id].controls.includes(forbidden));
});

test('a local body-state compiles only with real current locked PASS audit and manifest evidence', async t => {
  const { writeJsonAtomic } = await import('../../src/storage/json-store.js');
  const { sha256File } = await import('../../src/storage/checksum.js');
  const root = await mkdtemp(join(tmpdir(), 'package-body-state-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const input = project({ root });
  const body = item('local-body-reviewed', 'character_body_state_single_view', 'project', {
    characterId: 'character-a', mediaKind: 'image', visualContractVersion: 1, visualAuditId: 'body-audit',
    responsibility: 'approved local body-state geometry and its local garment opening only; independent canonical identity owns all other appearance and proportions',
    mustNotControl: ['identity', 'face', 'hair', 'skin tone', 'non-local body proportions', 'whole-body shape', 'wardrobe identity', 'pose', 'expression', 'scene', 'camera', 'lighting', 'product appearance', 'story timing']
  });
  input.assetManifest.items.push(body);
  await cp(mediaRoot, root, { recursive: true });
  const state = { artifacts: [] };
  for (const i of input.assetManifest.items) {
    const a = { ...i, type: i.scope === 'project' ? 'project_asset' : 'segment_asset', assetType: i.type,
      ...(i.scope === 'segment' ? { segmentId: 'segment-001' } : {}) };
    state.artifacts.push(a);
    await writeJsonAtomic(join(root, `reviews/${a.lockedByReviewId}.json`), {
      actor: 'human', decision: 'approved', artifactId: a.id, artifactSha256: a.sha256
    });
  }
  const payload = { id: body.visualAuditId, assetId: body.id, assetType: body.type,
    assetRevision: body.revision, assetSha256: body.sha256, decision: 'PASS',
    inspectionMode: 'multimodal_pixels', inspectorContextMode: 'clean_zero_context',
    inspectorTaskId: 'fresh-body-auditor', observedIdentityCount: 1, blockerCount: 0 };
  const audit = { ...payload, type: 'asset_visual_audit', revision: 1, status: 'locked',
    path: 'audits/body-audit.json', lockedByReviewId: 'review-body-audit' };
  await writeJsonAtomic(join(root, audit.path), payload);
  audit.sha256 = await sha256File(join(root, audit.path));
  state.artifacts.push(audit);
  await writeJsonAtomic(join(root, `reviews/${audit.lockedByReviewId}.json`), {
    actor: 'system', autoLocked: true, decision: 'approved', artifactId: audit.id, artifactSha256: audit.sha256
  });
  const manifestPath = 'assets/segment-001-asset-manifest.json';
  await writeJsonAtomic(join(root, manifestPath), input.assetManifest);
  await writeJsonAtomic(join(root, `reviews/${input.assetManifest.lockedByReviewId}.json`), {
    id: input.assetManifest.lockedByReviewId, artifactKind: 'asset_manifest', artifactId: input.assetManifest.id,
    segmentId: 'segment-001', actor: 'human', decision: 'approved', manifestSha256: await sha256File(join(root, manifestPath))
  });
  await writeJsonAtomic(join(root, 'project-state.json'), state);
  const result = await compileSeedancePackage(input, 'segment-001');
  const ids = result.imageInputs.map(i => i.id);
  assert.ok(ids.indexOf('character-001') < ids.indexOf(body.id));
  assert.deepEqual(result.responsibilityMap[body.id].controls, ['body_state', 'local_garment_opening']);
  await assert.rejects(() => compileSeedancePackage({ ...input, root: undefined }, 'segment-001'), /project root/);
  const noIdentity = structuredClone(input);
  noIdentity.assetManifest.items = noIdentity.assetManifest.items.filter(i => i.type !== 'character_board');
  await assert.rejects(() => compileSeedancePackage(noIdentity, 'segment-001'), /independent canonical identity/);
  for (const label of ['audit label only', 'stale audit SHA', 'audit not PASS']) {
    const altered = structuredClone(state);
    const candidate = altered.artifacts.find(a => a.id === audit.id);
    if (label === 'audit label only') altered.artifacts = altered.artifacts.filter(a => a.id !== audit.id);
    if (label === 'stale audit SHA') candidate.assetSha256 = 'e'.repeat(64);
    if (label === 'audit not PASS') candidate.decision = 'FAIL';
    await writeJsonAtomic(join(root, 'project-state.json'), altered);
    await assert.rejects(() => compileSeedancePackage(input, 'segment-001'), /locked asset_visual_audit PASS|stale or does not match/, label);
  }
  await writeJsonAtomic(join(root, 'project-state.json'), state);
  await writeJsonAtomic(join(root, audit.path), { ...payload, decision: 'FAIL' });
  await assert.rejects(() => compileSeedancePackage(input, 'segment-001'), /checksum|changed/, 'audit file bytes changed');
  await writeJsonAtomic(join(root, audit.path), payload);
  await rm(join(root, `reviews/${audit.lockedByReviewId}.json`));
  await assert.rejects(() => compileSeedancePackage(input, 'segment-001'), /ENOENT|review/, 'missing locked audit approval');
});

test('identity-material execution package carries only appearance roles and preserves exclusions', async () => {
  const input = project();
  const asset = input.assetManifest.items.find(x => x.type === 'character_board');
  const { IDENTITY_MATERIAL_PROFILE, IDENTITY_MATERIAL_RESPONSIBILITY, IDENTITY_MATERIAL_FORBIDDEN, IDENTITY_MATERIAL_CONTROLS } = await import('../../src/domain/character-identity-material-board.js');
  asset.type = IDENTITY_MATERIAL_PROFILE;
  asset.mediaKind = 'image';
  asset.responsibility = IDENTITY_MATERIAL_RESPONSIBILITY;
  asset.mustNotControl = [...IDENTITY_MATERIAL_FORBIDDEN];
  const result = await compileSeedancePackage(input, 'segment-001');
  assert(result.imageInputs.some(i => i.id === asset.id));
  assert.deepEqual(result.responsibilityMap[asset.id].controls, [...IDENTITY_MATERIAL_CONTROLS]);
  for (const role of IDENTITY_MATERIAL_FORBIDDEN) assert(result.responsibilityMap[asset.id].mustNotControl.includes(role));
  asset.mustNotControl = asset.mustNotControl.filter(role => role !== 'body proportions');
  await assert.rejects(() => compileSeedancePackage(input, 'segment-001'), /appearance-only authority/);
});

function narrowCharacterManifest() {
  const face = item('narrow-face', 'character_identity_single_view', 'project', {
    characterId: 'woman', sourceAssetType: 'character_front_face_closeup_v1', mediaKind: 'image', visualContractVersion: 1, visualAuditId: 'face-audit',
    responsibility: 'facial identity and hair only; independent body reference owns wardrobe and body proportions',
    mustNotControl: ['wardrobe', 'body proportions', 'pose', 'expression timing', 'background', 'scene', 'camera', 'lighting', 'story action', 'product appearance'] });
  const front = item('narrow-front', 'character_front_wardrobe_no_head_v1', 'project', {
    sourceAssetType: 'character_front_wardrobe_no_head_v1', characterId: 'woman', mediaKind: 'image', visualContractVersion: 1, visualAuditId: 'front-audit',
    responsibility: 'approved visible body proportions, chest and abdominal contour, and wardrobe only; independent identity reference owns face and hair',
    mustNotControl: ['identity', 'face', 'hair', 'pose', 'expression', 'scene', 'camera', 'lighting', 'story timing', 'product appearance'] });
  const back = item('narrow-back', 'character_full_body_back_v1', 'project', {
    sourceAssetType: 'character_full_body_back_v1', characterId: 'woman', mediaKind: 'image', visualContractVersion: 1, visualAuditId: 'back-audit',
    responsibility: 'same character rear wardrobe construction and rear hair silhouette only',
    mustNotControl: ['identity', 'face', 'body proportions', 'front wardrobe', 'pose', 'expression', 'scene', 'camera', 'lighting', 'story timing', 'product appearance'] });
  return { sourceArtifactIds: { script: 'story', shotlist: 'story' }, items: [face, front, back] };
}

test('native narrow character references project disjoint face, body and rear detail controls', () => {
  const manifest = narrowCharacterManifest();
  const map = declaredResponsibilities(manifest.items, null, null, manifest);
  assert.deepEqual(map['narrow-face'].controls, ['identity', 'hair']);
  assert.deepEqual(map['narrow-front'].controls, ['body_shape', 'body_proportion', 'wardrobe']);
  assert.deepEqual(map['narrow-back'].controls, ['rear_wardrobe_detail_reference', 'rear_hairstyle_detail_reference']);
  assert.deepEqual(map['narrow-front'].mustNotControl, manifest.items[1].mustNotControl);
  assert.deepEqual(map['narrow-back'].mustNotControl, manifest.items[2].mustNotControl);
});

test('native narrow reference projection rejects missing full manifest and forged authority', () => {
  const manifest = narrowCharacterManifest();
  assert.throws(() => declaredResponsibilities(manifest.items), /complete approved manifest/);
  for (const mutate of [m => { m.items[1].responsibility = 'identity'; },
    m => { m.items[2].mustNotControl = []; }, m => { m.items[0].mustNotControl = []; },
    m => { m.items[1].visualAuditId = null; }]) {
    const changed = structuredClone(manifest); mutate(changed);
    assert.throws(() => declaredResponsibilities(changed.items, null, null, changed), /narrow character profile/);
  }
  const selected = structuredClone(manifest.items); selected[1].sha256 = 'f'.repeat(64);
  assert.throws(() => declaredResponsibilities(selected, null, null, manifest), /exact approved manifest input/);
});

test('native narrow references cannot compile without real approved manifest evidence', async () => {
  const input = project();
  input.assetManifest.items.push(...narrowCharacterManifest().items);
  input.assetManifest.sourceArtifactIds = { script: 'story', shotlist: 'story' };
  await assert.rejects(compileSeedancePackage(input, 'segment-001'), /ENOENT.*project-state\.json/);
});
