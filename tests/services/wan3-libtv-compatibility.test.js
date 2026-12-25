import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
import { resolveVideoModelProfile, createVideoResolutionContract } from '../../src/domain/video-model-profile.js';
import { compileSeedancePackage, declaredResponsibilities } from '../../src/services/seedance-package-service.js';
import { inspectVideoPackage } from '../../src/services/video-generation-service.js';
import { buildLibTvVideoPlan, verifyPreparedLibTvNode, assertLibTvUploadMediaContract } from '../../src/services/libtv-video-generation-service.js';
const projectUuid = 'a'.repeat(32), nodeName = 'wan-unit';
const sha = x => createHash('sha256').update(x).digest('hex');
const json = async (path, value) => writeFile(path, JSON.stringify(value));
function planFixture() {
  const request = { duration: 30, ratio: '9:16', resolution: '480P', enableSound: true, count: 1, extendPrompt: 0 };
  const fingerprint = { generationContract: { provider: 'libtv', transport: 'official_cli', projectUuid, nodeName, model: 'Wan 3.0', modeType: 'mixed2video', request } };
  const input = { prompt: '@图1 提供人物身份，固定近景口播。', duration: 30, ratio: '9:16', resolution: '480p', imageInputs: ['/fixture/identity.png'], videoInputs: [], audioInputs: [] };
  return { fingerprint, input };
}
test('Wan aliases resolve to verified 480p default despite 720p input provenance', () => {
  for (const model of ['Wan 3.0', 'Wan3.0', 'wanx3.0']) {
    const p = resolveVideoModelProfile({ model });
    assert.equal(p.model, 'Wan 3.0');
    assert.equal(createVideoResolutionContract({ profileId: p.id, sourceBaseline: { width: 720, height: 1280 } }).resolution, '480p');
  }
});
test('Wan duration validation stays profile-specific and rejects fractional/out-of-range units', async () => {
  const p = { segments: [{ id: 'unit', status: 'locked', lockedByReviewId: 'test', duration: 30 }] };
  await assert.rejects(compileSeedancePackage(p, 'unit'), /at most 15/);
  const resolutionContract = createVideoResolutionContract({ profileId: 'wan-3-libtv-v1' });
  await assert.rejects(compileSeedancePackage(p, 'unit', { resolutionContract }), /prompt/);
  for (const duration of [1, 2.5, 31]) {
    p.segments[0].duration = duration;
    await assert.rejects(compileSeedancePackage(p, 'unit', { resolutionContract }), /integer from 2 to 30/);
  }
});
test('limited visible-identity role cannot acquire unseen body controls; sourcevideo never owns identity', () => {
  const items = [
    { id: 'person', type: 'character_identity_single_view', identityScope: 'source_visible_only', responsibility: 'visible identity', mustNotControl: [] },
    { id: 'video', type: 'source_video_reference', responsibility: 'framing and timing only', mustNotControl: ['identity', 'old_product', 'watermark'] }
  ];
  const r = declaredResponsibilities(items);
  assert.deepEqual(r.person.controls, ['identity', 'wardrobe']);
  assert.deepEqual(r.video.controls, ['camera_path', 'action_timing', 'blocking', 'space_structure', 'light_direction']);
  delete items[0].identityScope;
  assert.ok(declaredResponsibilities(items).person.controls.includes('body_proportion'));
});
test('Wan plan uses explicit 480P and expansion-off, emits no Seedance settings and never runs', async () => {
  const f = planFixture();
  const plan = await buildLibTvVideoPlan('/fixture', 'unit', { projectUuid, nodeName, model: 'Wan 3.0', inspect: async () => f });
  assert.ok(plan.createCommand.includes('resolution=480P'));
  assert.ok(plan.createCommand.includes('extendPrompt=0'));
  assert.ok(plan.createCommand.includes('duration=30'));
  assert.ok(!plan.createCommand.some(x => /search_enabled|autoCompliance|multi_shots/.test(x)));
  assert.ok(!plan.createCommand.includes('--run'));
  f.fingerprint.executionControlContract = { generatedUnitShotCount: 2 };
  await assert.rejects(buildLibTvVideoPlan('/fixture', 'unit', { projectUuid, nodeName, model: 'Wan 3.0', inspect: async () => f }), /version 1 is required/);
  delete f.fingerprint.executionControlContract;
  for (const bad of [{ extendPrompt: 1 }, { multi_shots: true }, { searchEnabled: 0 }, { autoCompliance: true }, { resolution: '720P' }]) {
    const original = { ...f.fingerprint.generationContract.request };
    Object.assign(f.fingerprint.generationContract.request, bad);
    await assert.rejects(buildLibTvVideoPlan('/fixture', 'unit', { projectUuid, nodeName, model: 'Wan 3.0', inspect: async () => f }), bad.resolution ? /requires 480p/ : /unsupported or unbound/);
    f.fingerprint.generationContract.request = original;
  }
});
test('Wan readback rejects platform 720P default, enabled expansion and changed prompt', async () => {
  const f = planFixture();
  const plan = await buildLibTvVideoPlan('/fixture', 'unit', { projectUuid, nodeName, model: 'Wan 3.0', inspect: async () => f });
  const upload = plan.mediaUploads[0];
  const params = { model: 'Wan 3.0', modeType: 'mixed2video', count: 1, settings: { ratio: '9:16', duration: 30, resolution: '480P', enableSound: 'on', extendPrompt: 0 }, prompt: plan.canvasPrompt, mixedList: [{ label: upload.name, mediaType: 'image', nodeId: 'image-id' }] };
  const verify = () => verifyPreparedLibTvNode({ root: '/fixture', commands: [], nodeKey: 'node-id', plan, runner: async () => ({ code: 0, stdout: JSON.stringify({ nodeKey: 'node-id', data: { params } }) }) });
  assert.deepEqual((await verify()).diffs, []);
  params.settings.resolution = '720P';
  assert.ok((await verify()).diffs.some(d => d.includes('resolution')));
  params.settings.resolution = '480P'; params.settings.extendPrompt = 1;
  assert.ok((await verify()).diffs.some(d => d.includes('extendPrompt')));
  params.settings.extendPrompt = 0;
  params.advancedSettings = { extendPrompt: 1 };
  assert.ok((await verify()).diffs.some(d => d.includes('extendPrompt')));
  delete params.settings.extendPrompt;
  params.advancedSettings = { extendPrompt: 0 };
  assert.deepEqual((await verify()).diffs, []);
  params.advancedSettings.extendPrompt = 1;
  assert.ok((await verify()).diffs.some(d => d.includes('extendPrompt')));
  delete params.advancedSettings.extendPrompt;
  assert.ok((await verify()).diffs.some(d => d.includes('extendPrompt')));
  params.advancedSettings.extendPrompt = 0; params.prompt = 'changed';
  assert.ok((await verify()).diffs.some(d => d.includes('prompt')));
});
test('Wan references do not inherit Seedance combined 15sec limit but counts still fail closed', async () => {
  const root = await mkdtemp(join(tmpdir(), 'wan-reference-contract-'));
  const v = join(root, 'video.mp4'), a = join(root, 'audio.wav');
  await writeFile(v, 'isolated fixture'); await writeFile(a, 'isolated fixture');
  const media = [{ type: 'video', name: 'v', path: v }, { type: 'audio', name: 'a', path: a }];
  const probeRunner = async () => ({ code: 0, stdout: JSON.stringify({ format: { duration: 14.3 } }) });
  await assert.doesNotReject(assertLibTvUploadMediaContract(media, { root, model: 'Wan 3.0', probeRunner }));
  await assert.rejects(assertLibTvUploadMediaContract(media, { root, model: 'Seedance 2.0 VIP', probeRunner }), /上限 15s/);
  await assert.rejects(assertLibTvUploadMediaContract(Array.from({ length: 6 }, () => media[0]), { root, model: 'Wan 3.0', probeRunner }), /verified slots/);
  await assert.rejects(assertLibTvUploadMediaContract([...Array.from({ length: 10 }, () => ({ type: 'image' })), ...Array.from({ length: 5 }, () => media[0]), media[1]], { root, model: 'Wan 3.0', probeRunner }), /verified slots/);
});
test('Wan inspector enforces duration and exact compiled profile before audits', async () => {
  const root = await mkdtemp(join(tmpdir(), 'wan-package-contract-')); await mkdir(join(root, 'prompts/unit'), { recursive: true });
  const path = join(root, 'prompts/unit/seedance-package.json');
  const p = { duration: 30.5, ratio: '9:16', resolution: '480p', videoModelProfileId: 'wan-3-libtv-v1', promptPath: 'prompts/unit/prompt.txt', imageInputs: [], videoInputs: [], audioInputs: [] };
  await json(path, p);
  const options = { executor: 'libtv', model: 'wanx3.0', libtvProjectUuid: projectUuid, nodeName };
  await assert.rejects(inspectVideoPackage(root, 'unit', options), /integer from 2 to 30/);
  delete p.videoModelProfileId; await json(path, p);
  await assert.rejects(inspectVideoPackage(root, 'unit', options), /exact verified compiled profile/);
});
test('Wan exact fingerprint carries platform case and disabled expansion, still requires independent audit', async () => {
  const root = await mkdtemp(join(tmpdir(), 'wan-audited-package-')); await mkdir(join(root, 'prompts/unit'), { recursive: true });
  const promptPath = 'prompts/unit/prompt.txt'; await writeFile(join(root, promptPath), '一位女性面向镜头，固定近景连续说中文。');
  const packagePath = 'prompts/unit/seedance-package.json';
  const pkg = { duration: 30, ratio: '9:16', resolution: '480p', generateAudio: true, videoModelProfileId: 'wan-3-libtv-v1', promptPath, imageInputs: [], videoInputs: [], audioInputs: [], responsibilityMap: {}, mediaBindingContractVersion: 1, mediaBindings: [] };
  await json(join(root, packagePath), pkg);
  await json(join(root, 'project-state.json'), { projectId: 'isolated-wan-fixture', phase: 'prompt', activeSegmentId: 'unit', blockedReason: null, updatedAt: new Date().toISOString(), artifacts: [] });
  const options = { executor: 'libtv', model: 'wanx3.0', libtvProjectUuid: projectUuid, nodeName };
  await assert.rejects(inspectVideoPackage(root, 'unit', options), /independent.*audit/i);
  await writeFile(join(root, 'report.txt'), 'offline isolated audit fixture');
  const audit = { id: 'offline-wan-audit', kind: 'independent_creative_audit', segmentId: 'unit', revision: 1, decision: 'PASS', agentContextMode: 'clean_zero_context', agentTaskId: 'offline-fixture', sourceRange: '0-30', reportPath: 'report.txt', reportSha256: sha(await readFile(join(root, 'report.txt'))), promptSha256: sha(await readFile(join(root, promptPath))), packageSha256: sha(await readFile(join(root, packagePath))), inputMedia: { images: [], videos: [], audio: [] }, blockerCount: 0, importantCount: 0, reviewedAt: new Date().toISOString() };
  await json(join(root, 'audit.json'), audit);
  await json(join(root, 'project-state.json'), { projectId: 'isolated-wan-fixture', phase: 'prompt', activeSegmentId: 'unit', blockedReason: null, updatedAt: new Date().toISOString(), artifacts: [{ id: audit.id, type: audit.kind, segmentId: 'unit', revision: 1, status: 'locked', path: 'audit.json', lockedByReviewId: 'offline-human-fixture', sha256: sha(await readFile(join(root, 'audit.json'))) }] });
  await mkdir(join(root, 'reviews')); await json(join(root, 'reviews/offline-human-fixture.json'), { actor: 'human', decision: 'approved', artifactId: audit.id, artifactSha256: sha(await readFile(join(root, 'audit.json'))) });
  const result = await inspectVideoPackage(root, 'unit', options);
  assert.equal(result.fingerprint.generationContract.model, 'Wan 3.0');
  assert.deepEqual(result.fingerprint.generationContract.request, { duration: 30, ratio: '9:16', resolution: '480P', enableSound: true, count: 1, extendPrompt: 0 });
  assert.equal(result.fingerprint.independentCreativeAudit.id, audit.id);
  await writeFile(join(root, promptPath), '一位女性面向镜头，固定近景说不同的中文。');
  await assert.rejects(inspectVideoPackage(root, 'unit', options), /audit|SHA|checksum/i);
});

test('Wan image experiment inspector permits explicit route but still demands independent audit', async () => {
  const root = await mkdtemp(join(tmpdir(), 'wan-image-experiment-'));
  await mkdir(join(root,'prompts/unit'),{recursive:true});
  await writeFile(join(root,'image.png'),'isolated image fixture');
  await writeFile(join(root,'prompts/unit/prompt.txt'),'@图1提供人物和场景，六个颜色依次展示，动作轻微。');
  const control={version:1,plannedShotCount:6,generatedUnitShotCount:6,executionUnitStrategy:'user_authorized_reference_multi_shot',requiresIndependentShotControl:false,platformCapability:{surface:'LibTV Wan node',profileId:'wan-3-libtv-v1',parameter:'multi_shots',exposed:false,enabled:false,evidence:'offline exact schema fixture'},userAuthorization:{artifactPath:'auth.json',sha256:'a'.repeat(64),segmentId:'unit',controlRoute:'reference_images_plus_prompt_timecodes'}};
  const image={id:'image',path:'image.png',status:'locked',sha256:sha('isolated image fixture')};
  const pkg={duration:4,ratio:'9:16',resolution:'480p',generateAudio:true,videoModelProfileId:'wan-3-libtv-v1',promptPath:'prompts/unit/prompt.txt',imageInputs:[image],videoInputs:[],audioInputs:[],executionControlContract:control,mediaBindingContractVersion:1,mediaBindings:[{tag:'@图1',semanticToken:'@素材[image]',id:'image',mediaKind:'image',index:1,sha256:image.sha256,controls:['identity'],mustNotControl:['product_structure']}],responsibilityMap:{image:{controls:['identity'],mustNotControl:['product_structure']}}};
  await json(join(root,'prompts/unit/seedance-package.json'),pkg);
  await json(join(root,'project-state.json'),{projectId:'isolated-wan-fixture',phase:'prompt',activeSegmentId:'unit',blockedReason:null,updatedAt:new Date().toISOString(),artifacts:[]});
  const options={executor:'libtv',model:'Wan 3.0',libtvProjectUuid:projectUuid,nodeName};
  await assert.rejects(inspectVideoPackage(root,'unit',options),/independent.*audit/i);
  pkg.executionControlContract.executionUnitStrategy='prompt_multi_shot';
  delete pkg.executionControlContract.userAuthorization;
  await json(join(root,'prompts/unit/seedance-package.json'),pkg);
  await assert.rejects(inspectVideoPackage(root,'unit',options),/independent.*audit/i);
});

test('Wan mixed image plus voice stays mixed and readback rejects mode drift or missing voice',async()=>{
 const f=planFixture();f.input.prompt='@图1 提供人物视觉，@音频1 仅提供音色。';f.input.audioInputs=['/fixture/voice.wav'];
 const plan=await buildLibTvVideoPlan('/fixture','unit',{projectUuid,nodeName,model:'Wan 3.0',inspect:async()=>f});
 assert.equal(plan.modeType,'mixed2video');assert.ok(plan.createCommand.includes('modeType=mixed2video'));
 assert.deepEqual(plan.mediaUploads.map(x=>x.type),['image','audio']);
 const params={model:'Wan 3.0',modeType:'mixed2video',count:1,settings:{ratio:'9:16',duration:30,resolution:'480P',enableSound:'on',extendPrompt:0},prompt:plan.canvasPrompt,mixedList:plan.mediaUploads.map((x,i)=>({label:x.name,mediaType:x.type,nodeId:'media-'+i}))};
 const verify=()=>verifyPreparedLibTvNode({root:'/fixture',commands:[],nodeKey:'node-id',plan,runner:async()=>({code:0,stdout:JSON.stringify({nodeKey:'node-id',data:{params}})})});
 assert.deepEqual((await verify()).diffs,[]);
 params.modeType='frames2video';assert.ok((await verify()).diffs.some(x=>x.includes('modeType')));
 params.modeType='mixed2video';params.mixedList.pop();assert.ok((await verify()).diffs.some(x=>x.includes('mixedList')));
});
