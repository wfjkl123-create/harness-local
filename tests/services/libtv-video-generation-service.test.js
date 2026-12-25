import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { assertLibTvUploadMediaContract, libTvCertifiedMixedReferenceDiffs, bindLibTvPaidApprovalToPreparedNode, buildLibTvVideoPlan, executeLibTvVideo, prepareLibTvVideoCanvas, resumeLibTvVideoDownload, stageLibTvTransportControlContexts, verifyPreparedLibTvNode } from '../../src/services/libtv-video-generation-service.js';
import { runReconcileLibTvRun } from '../../src/commands/reconcile-libtv-run.js';
import { readJson, writeJsonAtomic } from '../../src/storage/json-store.js';
import { initializeProject } from '../../src/services/project-service.js';
import { readExecutionEvents } from '../../src/services/execution-ledger-service.js';
import { sha256File } from '../../src/storage/checksum.js';

const projectUuid = 'a'.repeat(32);
const nodeName = 'segment-001-seedance-video';
const libtvFingerprint = (sha256 = 'a'.repeat(64)) => ({
  sha256,
  generationContract: {
    provider: 'libtv', transport: 'official_cli', projectUuid, nodeName,
    model: 'Seedance 2.0 VIP', modeType: 'mixed2video',
    request: { duration: 10, ratio: '9:16', resolution: '480p', enableSound: true, count: 1, searchEnabled: 0 }
  }
});

test('preserves explicit static-first-frame mode and rejects extra runtime references', async () => {
  const fingerprint = libtvFingerprint();
  fingerprint.generationContract.modeType = 'singleImage2video';
  const input = { prompt: '@图1 start state', duration: 12, ratio: '9:16', resolution: '480p', generateAudio: true,
    imageInputs: ['/safe/project/frame.png'], videoInputs: [], audioInputs: [] };
  const options = { model: 'Seedance 2.0 VIP', projectUuid, inspect: async () => ({ fingerprint, input }) };
  const plan = await buildLibTvVideoPlan('/safe/project', 'segment-001', options);
  assert.equal(plan.modeType, 'singleImage2video');
  assert.ok(plan.createCommand.includes('modeType=singleImage2video'));
  input.audioInputs.push('/safe/project/unapproved.wav');
  await assert.rejects(buildLibTvVideoPlan('/safe/project', 'segment-001', options), /exactly one image and no video or audio/);
});

test('blocks Seedance 2.0 reference items at or below 1.8s and combined video/audio above 15s', async () => {
  const root = await mkdtemp(join(tmpdir(), 'libtv-duration-contract-'));
  const audio = join(root, 'audio.wav');
  const video = join(root, 'video.mp4');
  await writeFile(audio, 'audio');
  await writeFile(video, 'video');
  const probe = durations => async (_command, args) => ({
    code: 0,
    stdout: JSON.stringify({ format: { duration: durations[args.at(-1)] } }),
    stderr: ''
  });
  await assert.rejects(
    assertLibTvUploadMediaContract(
      [{ name: 'too-short', type: 'audio', path: audio }],
      { root, probeRunner: probe({ [audio]: 1.8 }) }
    ),
    /严格大于 1\.8s/
  );
  await assert.rejects(
    assertLibTvUploadMediaContract(
      [{ name: 'video', type: 'video', path: video }, { name: 'audio', type: 'audio', path: audio }],
      { root, probeRunner: probe({ [video]: 10, [audio]: 5.01 }) }
    ),
    /总时长 15\.010s.*上限 15s/
  );
  await assert.doesNotReject(
    assertLibTvUploadMediaContract(
      [{ name: 'valid-audio', type: 'audio', path: audio }],
      { root, probeRunner: probe({ [audio]: 2.000045 }) }
    )
  );
});

test('builds official CLI create-without-run then exactly one separate Seedance run', async () => {
  const root = '/safe/project';
  const inspect = async () => ({
    fingerprint: libtvFingerprint(),
    input: {
      prompt: '@图1 controls identity. @视频1 controls motion. three middle-aged adults talk naturally', duration: 10, ratio: '9:16', resolution: '480p',
      imageInputs: ['/safe/project/assets/a.png'], videoInputs: ['/safe/project/assets/motion.mp4'], audioInputs: []
    }
  });
  const plan = await buildLibTvVideoPlan(root, 'segment-001', {
    model: 'Seedance 2.0 VIP', projectUuid: 'a'.repeat(32), outputRoot: '/safe/project/outputs/run-1', inspect
  });
  assert.equal(plan.model, 'Seedance 2.0 VIP');
  assert.equal(plan.fingerprint.generationContract.provider, 'libtv');
  assert.equal(plan.fingerprint.generationContract.projectUuid, projectUuid);
  assert.equal(plan.modeType, 'mixed2video');
  assert.equal(plan.createCommand.includes('--run'), false);
  assert.deepEqual(plan.runCommand, ['node', '-p', 'a'.repeat(32), 'segment-001-seedance-video', '--run']);
  assert.equal(plan.uploadCommands.length, 2);
  assert.equal(plan.createCommand.filter(value => value === '--left').length, 2);
  assert.match(plan.canvasPrompt, /\{\{Node "segment-001-image-01"\}\}/);
  assert.match(plan.canvasPrompt, /\{\{Node "segment-001-video-01"\}\}/);
  assert.doesNotMatch(plan.canvasPrompt, /@图1|@视频1/);
  assert.equal(plan.promptBindingMode, 'libtv_node_placeholders');
  assert.equal(plan.createCommand[plan.createCommand.indexOf('enableSound=on')], 'enableSound=on');
  await assert.rejects(buildLibTvVideoPlan(root, 'segment 1', { projectUuid: 'a'.repeat(32) }), /safe identifiers/);
  await assert.rejects(buildLibTvVideoPlan(root, 'segment-001', { projectUuid: 'not-a-uuid' }), /32 lowercase/);
});

test('writes and later reads back an explicit disabled-sound node plan', async () => {
  const fingerprint = libtvFingerprint('f'.repeat(64));
  const root = await mkdtemp(join(tmpdir(), 'explicit-silent-project-'));
  await writeJsonAtomic(join(root, 'project-state.json'), { projectId: 'explicit-silent-project' });
  fingerprint.generationContract.request.enableSound = false;
  fingerprint.generationContract.executionRequirements = { executionRequirementOverrides: { generatedAudio: { requirement: 'generatedAudio', value: false, projectId: 'explicit-silent-project', scopeId: 'segment-001', sourceReference: 'test:user-current-node', requestText: 'Only this continuity test should be silent.' } } };
  const plan = await buildLibTvVideoPlan(root, 'segment-001', {
    model: 'Seedance 2.0 VIP', projectUuid,
    inspect: async () => ({
      fingerprint,
      input: {
        prompt: 'silent visual continuity test', duration: 10, ratio: '9:16', resolution: '480p', generateAudio: false,
        imageInputs: [], videoInputs: [], audioInputs: []
      }
    })
  });
  assert.ok(plan.createCommand.includes('enableSound=off'));
  assert.equal(plan.createCommand.includes('enableSound=on'), false);
});

test('builds the current Seedance 2.0 Mini LibTV route with its exact model identity', async () => {
  const fingerprint = libtvFingerprint('c'.repeat(64));
  fingerprint.generationContract.model = 'Seedance 2.0 Mini';
  fingerprint.generationContract.request.resolution = '480p';
  fingerprint.generationContract.request.autoCompliance = true;
  const plan = await buildLibTvVideoPlan('/safe/project', 'segment-001', {
    projectUuid,
    model: 'Seedance 2.0 Mini',
    inspect: async () => ({
      fingerprint,
      input: {
        prompt: '@图1 identity. @视频1 composition only.', duration: 5, ratio: '9:16', resolution: '480p', generateAudio: true,
        imageInputs: ['/safe/project/face.png'], videoInputs: ['/safe/project/control.mp4'], audioInputs: []
      }
    })
  });
  assert.equal(plan.model, 'Seedance 2.0 Mini');
  assert.ok(plan.createCommand.includes('model=Seedance 2.0 Mini'));
  assert.ok(plan.createCommand.includes('resolution=480p'));
  assert.ok(plan.createCommand.includes('autoCompliance=1'));
});

test('prepares Fast as one unsubmitted 480p mixed-media node with its own model identity', async () => {
  const fingerprint = libtvFingerprint('d'.repeat(64));
  fingerprint.generationContract.model = 'Seedance 2.0 Fast VIP';
  fingerprint.generationContract.request.duration = 12;
  fingerprint.generationContract.request.resolution = '480p';
  fingerprint.generationContract.request.autoCompliance = true;
  const plan = await buildLibTvVideoPlan('/safe/project', 'segment-001', {
    projectUuid,
    model: 'Seedance 2.0 Fast VIP',
    inspect: async () => ({ fingerprint, input: {
      prompt: '@图1 product. @视频1 small motion. @音频1 timing only.',
      duration: 12, ratio: '9:16', resolution: '480p', generateAudio: true,
      imageInputs: ['/safe/project/product.png'], videoInputs: ['/safe/project/control.mp4'],
      audioInputs: ['/safe/project/timing.m4a']
    } })
  });
  assert.equal(plan.model, 'Seedance 2.0 Fast VIP');
  for (const setting of ['model=Seedance 2.0 Fast VIP', 'resolution=480p', 'duration=12', 'ratio=9:16', 'modeType=mixed2video', 'count=1', 'autoCompliance=1']) {
    assert.ok(plan.createCommand.includes(setting), setting);
  }
  assert.equal(plan.createCommand.includes('--run'), false);
  assert.equal(plan.mediaUploads.length, 3);
});

test('stages an audited short anonymous controller context only for LibTV transport', async () => {
  const root = await mkdtemp(join(tmpdir(), 'libtv-short-controller-context-'));
  const core = join(root, 'core.mp4');
  const expanded = join(root, 'expanded.mp4');
  const master = join(root, 'master.mp4');
  await Promise.all([writeFile(core, 'core'), writeFile(expanded, 'expanded'), writeFile(master, 'master')]);
  const context = {
    kind: 'anonymous_broll_transport_context_v1',
    coreVideoId: 'anonymous-broll-control-br002', coreVideoSha256: await sha256File(core), corePath: 'core.mp4',
    expandedPath: 'expanded.mp4', expandedSha256: await sha256File(expanded),
    masterPath: 'master.mp4', masterSha256: await sha256File(master),
    expandedWindowSec: [6, 7.9], coreSourceWindowSec: [6.466667, 7.366667], coreRelativeWindowSec: [0.466667, 1.366667]
  };
  const plan = {
    mediaUploads: [{ name: 'v1', type: 'video', path: core, sourceMediaId: context.coreVideoId, sourceMediaSha256: context.coreVideoSha256, transportContext: context }],
    uploadCommands: [['upload', 'v1', '-p', projectUuid, '-t', 'video', '--resource', core]]
  };
  await stageLibTvTransportControlContexts(plan, { root });
  assert.equal(plan.mediaUploads[0].path, expanded);
  assert.equal(plan.uploadCommands[0].at(-1), expanded);
  assert.equal(plan.transportDerivations.length, 1);
  assert.equal(plan.transportDerivations[0].transportOnly, true);
  assert.deepEqual(plan.transportDerivations[0].coreRelativeWindowSec, [0.466667, 1.366667]);
});

test('carries a compiled short-controller context into the LibTV upload plan', async () => {
  const context = {
    kind: 'anonymous_broll_transport_context_v1', coreVideoId: 'control-1', coreVideoSha256: 'd'.repeat(64),
    corePath: 'assets/core.mp4', expandedPath: 'assets/context.mp4', expandedSha256: 'e'.repeat(64),
    masterPath: 'outputs/master.mp4', masterSha256: 'f'.repeat(64),
    expandedWindowSec: [6, 7.9], coreSourceWindowSec: [6.466667, 7.366667], coreRelativeWindowSec: [0.466667, 1.366667], transportOnly: true
  };
  const fingerprint = libtvFingerprint('a'.repeat(64));
  fingerprint.inputMedia = { images: [], videos: [{ id: 'control-1', path: 'assets/core.mp4', sha256: 'd'.repeat(64) }], audio: [] };
  const plan = await buildLibTvVideoPlan('/safe/project', 'segment-001', {
    model: 'Seedance 2.0 VIP', projectUuid,
    inspect: async () => ({
      value: { libtvTransportContexts: [context] }, fingerprint,
      input: { prompt: '@视频1 controls composition only.', duration: 5, ratio: '9:16', resolution: '480p', generateAudio: true, imageInputs: [], videoInputs: ['/safe/project/assets/core.mp4'], audioInputs: [] }
    })
  });
  assert.equal(plan.mediaUploads[0].transportContext.coreVideoId, 'control-1');
  assert.equal(plan.mediaUploads[0].sourceMediaSha256, 'd'.repeat(64));
});

test('uses current Seedance 2.5 videoEdit2video auto settings and never binds runtime audio', async () => {
  const fingerprint = {
    sha256: 'e'.repeat(64),
    generationContract: {
      provider: 'libtv', transport: 'official_cli', projectUuid, nodeName: 'direct-edit-001',
      model: 'Seedance 2.5', modeType: 'videoEdit2video',
      request: { ratio_auto: 'adaptive', duration_auto: 0, resolution: '480p', enableSound: true, count: 1, searchEnabled: 0, autoCompliance: true }
    }
  };
  const plan = await buildLibTvVideoPlan('/safe/project', 'direct-edit-001', {
    projectUuid,
    nodeName: 'direct-edit-001',
    model: 'Seedance 2.5',
    inspect: async () => ({
      fingerprint,
      input: {
        prompt: '@图1 identity. @图2 product. @图3 card. @视频1 source pixels.',
        duration: 15, ratio: 'adaptive', resolution: '480p', generateAudio: true,
        imageInputs: ['/safe/project/face.png', '/safe/project/product.png', '/safe/project/card.png'],
        videoInputs: ['/safe/project/source.mp4'], audioInputs: []
      }
    })
  });
  assert.equal(plan.modeType, 'videoEdit2video');
  assert.equal(plan.mediaUploads.filter(item => item.type === 'video').length, 1);
  assert.equal(plan.mediaUploads.filter(item => item.type === 'audio').length, 0);
  assert.ok(plan.createCommand.includes('ratio_auto=adaptive'));
  assert.ok(plan.createCommand.includes('duration_auto=0'));
  assert.equal(plan.createCommand.includes('ratio=adaptive'), false);
  assert.equal(plan.createCommand.includes('duration=15'), false);
  assert.ok(plan.createCommand.includes('enableSound=on'));
  assert.equal(plan.createCommand.includes('--run'), false);
});

test('a reviewed multi-shot contract is written into the actual LibTV node settings', async () => {
  const fingerprint = libtvFingerprint();
  fingerprint.generationContract.request.multi_shots = true;
  fingerprint.executionControlContract = {
    version: 1, plannedShotCount: 12, generatedUnitShotCount: 12,
    executionUnitStrategy: 'platform_multi_shot', requiresIndependentShotControl: true,
    platformCapability: {
      surface: 'LibTV Seedance node', profileId: 'seedance-2-libtv-v1', parameter: 'multi_shots',
      exposed: true, enabled: true, evidence: 'planned exact node readback',
      verificationMode: 'libtv_canvas_node_readback'
    }
  };
  const plan = await buildLibTvVideoPlan('/safe/project', 'segment-001', {
    model: 'Seedance 2.0 VIP', projectUuid,
    inspect: async () => ({
      fingerprint,
      input: { prompt: 'twelve controlled shots', duration: 10, ratio: '9:16', resolution: '480p', imageInputs: [], videoInputs: [], audioInputs: [] }
    })
  });
  assert.equal(plan.createCommand.includes('multi_shots=on'), true);
});

test('draft canvas prepares a 20-second prompt-directed multi-shot unit without sending multi_shots', async () => {
  const fingerprint = libtvFingerprint();
  fingerprint.generationContract.model = 'star-video2.5-draft';
  fingerprint.generationContract.request.duration = 20;
  fingerprint.executionControlContract = {
    version: 1, plannedShotCount: 3, generatedUnitShotCount: 3,
    executionUnitStrategy: 'prompt_multi_shot', requiresIndependentShotControl: false,
    platformCapability: { surface: 'LibTV', profileId: 'draft', parameter: 'prompt', exposed: false, enabled: false, evidence: 'no dedicated switch' }
  };
  const plan = await buildLibTvVideoPlan('/safe/project', 'segment-001', {
    projectUuid, model: 'star-video2.5-draft',
    inspect: async () => ({ fingerprint, input: {
      prompt: '0-5秒全景；5-15秒切近景；15-20秒切产品特写。', duration: 20,
      ratio: '9:16', resolution: '480p', imageInputs: [], videoInputs: [], audioInputs: []
    } })
  });
  assert.ok(plan.createCommand.includes('duration=20'));
  assert.equal(plan.createCommand.some(arg => arg.includes('multi_shots=')), false);
  assert.equal(plan.createCommand.includes('--run'), false);
});

test('names live-run source nodes uniquely when a source namespace is supplied', async () => {
  const root = '/safe/project';
  const inspect = async () => ({
    fingerprint: libtvFingerprint(),
    input: {
      prompt: '@图1 controls identity. @视频1 controls motion.', duration: 10, ratio: '9:16', resolution: '480p',
      imageInputs: ['/safe/project/assets/a.png'], videoInputs: ['/safe/project/assets/motion.mp4'], audioInputs: []
    }
  });
  const plan = await buildLibTvVideoPlan(root, 'segment-001', {
    model: 'Seedance 2.0 VIP', projectUuid, sourceNamespace: 'libtv-video-run-1', inspect
  });
  assert.equal(plan.sourceNamespace, 'libtv-video-run-1');
  assert.match(plan.canvasPrompt, /\{\{Node "segment-001-image-01-libtv-video-run-1"\}\}/);
  assert.match(plan.canvasPrompt, /\{\{Node "segment-001-video-01-libtv-video-run-1"\}\}/);
  assert.equal(plan.createCommand.filter(value => value === 'segment-001-image-01-libtv-video-run-1').length, 1);
  assert.equal(plan.createCommand.filter(value => value === 'segment-001-video-01-libtv-video-run-1').length, 1);
});

test('uses compact traceable canvas aliases for a full Seedance 2.0 9/1/1 input set', async () => {
  const imageInputs = Array.from({ length: 9 }, (_, index) => `/safe/project/assets/i${index + 1}.png`);
  const tags = [
    ...Array.from({ length: 9 }, (_, index) => `@图${index + 1}`),
    '@视频1', '@音频1'
  ];
  const inspect = async () => ({
    fingerprint: libtvFingerprint('b'.repeat(64)),
    input: {
      prompt: `${'约束'.repeat(4500)}${tags.join(' ')}`,
      duration: 10, ratio: '9:16', resolution: '480p', generateAudio: true,
      imageInputs, videoInputs: ['/safe/project/assets/depth.mp4'], audioInputs: ['/safe/project/assets/timing.wav']
    }
  });
  const plan = await buildLibTvVideoPlan('/safe/project', 'segment-001', {
    model: 'Seedance 2.0 VIP', projectUuid, sourceNamespace: 'canvas-bbbbbbbbbbbb', inspect
  });
  for (let index = 1; index <= 9; index += 1) {
    assert.match(plan.canvasPrompt, new RegExp(`\\{\\{Node "i${index}-bbbbbbbbbb"\\}\\}`));
  }
  assert.match(plan.canvasPrompt, /\{\{Node "v1-bbbbbbbbbb"\}\}/);
  assert.match(plan.canvasPrompt, /\{\{Node "a1-bbbbbbbbbb"\}\}/);
  assert.doesNotMatch(plan.canvasPrompt, /@图|@视频|@音频/);
  assert.ok([...plan.canvasPrompt].length < 10000);
  assert.equal(plan.createCommand.includes('--run'), false);
});

async function liveFixture() {
  const root = await mkdtemp(join(tmpdir(), 'libtv-video-'));
  await initializeProject(root, { projectId: 'p1' });
  const digest = 'a'.repeat(64);
  await writeJsonAtomic(join(root, 'reviews', 'batch-1.json'), {
    id: 'batch-1', kind: 'batch_generation_approval', actor: 'human', decision: 'approved', projectId: 'p1', executor: 'libtv', libtvProjectUuid: 'a'.repeat(32), externalAuditModel: 'claude-ocx-anthropic--claude-opus-4-8',
    segments: [{ segmentId: 'segment-001', strategy: 'editorial_cut', maxPaidAttempts: 1 }],
    budget: { unit: 'tasks', limit: 1 }, externalAuditBudget: { unit: 'USD', perCallLimit: 0.4, totalLimit: 0.8 },
    maxPaidSubmissions: 1, stopVetoes: ['blur'], approvedAt: '2026-07-26T00:00:00Z'
  });
  await writeJsonAtomic(join(root, 'reviews', 'audit-1.json'), {
    id: 'audit-1', kind: 'external_audit_attestation', segmentId: 'segment-001', auditStage: 'pre_generation',
    provider: 'anthropic', model: 'claude-ocx-anthropic--claude-opus-4-8', providerTaskId: 'session-1', auditRunId: 'audit-run-1',
    cleanZeroContext: true, decision: 'PASS', fingerprintSha256: digest, reportSha256: 'b'.repeat(64), reviewedAt: '2026-07-26T00:01:00Z'
  });
  await writeJsonAtomic(join(root, 'runs', 'audit-run-1.json'), {
    id: 'audit-run-1', kind: 'external_model_audit', status: 'SUCCESS', attestationId: 'audit-1', sessionId: 'session-1',
    model: 'claude-ocx-anthropic--claude-opus-4-8', segmentId: 'segment-001', auditStage: 'pre_generation', fingerprintSha256: digest
  });
  await writeJsonAtomic(join(root, 'reviews', 'paid-1.json'), {
    id: 'paid-1', kind: 'paid_generation_approval', actor: 'delegated_batch_policy', decision: 'approved', segmentId: 'segment-001',
    fingerprint: libtvFingerprint(digest), parentBatchApprovalId: 'batch-1', externalAuditAttestationId: 'audit-1', executor: 'libtv', libtvProjectUuid: projectUuid,
    consumedByRunId: null, consumedAt: null
  });
  const inspect = async () => ({
    fingerprint: libtvFingerprint(digest),
    input: { prompt: 'natural dialogue', duration: 10, ratio: '9:16', resolution: '480p', imageInputs: [], videoInputs: [], audioInputs: [] }
  });
  return { root, inspect };
}

test('rejects a RunningHub fingerprint before any LibTV command can be built', async () => {
  let called = false;
  await assert.rejects(buildLibTvVideoPlan('/safe/project', 'segment-001', {
    model: 'Seedance 2.0 VIP', projectUuid,
    inspect: async () => ({
      fingerprint: { sha256: 'a'.repeat(64), generationContract: { provider: 'runninghub' } },
      input: { prompt: 'x', duration: 10, ratio: '9:16', resolution: '480p', imageInputs: [], videoInputs: [], audioInputs: [] }
    })
  }).then(value => { called = true; return value; }), /LibTV official-CLI/);
  assert.equal(called, false);
});

test('prepares a real LibTV canvas node with true media placeholders and never runs generation', async () => {
  const root = await mkdtemp(join(tmpdir(), 'libtv-canvas-prep-'));
  await mkdir(join(root, 'runs'), { recursive: true });
  await writeFile(join(root, 'a.png'), 'png-bytes');
  await writeFile(join(root, 'a.wav'), 'wav-bytes');
  const inspect = async () => ({
    fingerprint: libtvFingerprint(),
    input: {
      prompt: '@图1 controls identity. @音频1 controls ambience.', duration: 10, ratio: '9:16', resolution: '480p', generateAudio: true,
      imageInputs: [join(root, 'a.png')], videoInputs: [], audioInputs: [join(root, 'a.wav')]
    }
  });
  const calls = [];
  const runner = async (_exe, args) => {
    calls.push(args);
    if (args[0] === 'node' && args.includes('create')) return { code: 0, stdout: '{"nodeKey":"prepared-node-1"}', stderr: '' };
    if (args[0] === 'node' && args.includes('-p') && args[1] === 'prepared-node-1') {
      return {
        code: 0,
        stdout: JSON.stringify({
          nodeKey: 'prepared-node-1',
          data: {
            type: 'video',
            params: {
              prompt: '{{Node node-i1}} controls identity. {{Node node-a1}} controls ambience.',
              model: 'Seedance 2.0 VIP', modeType: 'mixed2video', count: 1,
              settings: { ratio: '9:16', duration: 10, resolution: '480p', enableSound: 'on' },
              mixedList: [
                { nodeId: 'node-i1', label: 'i1-aaaaaaaaaa', mediaType: 'image' },
                { nodeId: 'node-a1', label: 'a1-aaaaaaaaaa', mediaType: 'audio' }
              ]
            }
          }
        }),
        stderr: ''
      };
    }
    return { code: 0, stdout: '{"nodeKey":"asset-node"}', stderr: '' };
  };
  const probeRunner = async () => ({ code: 0, stdout: '{"format":{"duration":"12.0"}}', stderr: '' });
  const result = await prepareLibTvVideoCanvas(root, {
    segmentId: 'segment-001', projectUuid, nodeName, model: 'Seedance 2.0 VIP'
  }, { inspect, runner, probeRunner, runId: 'canvas-prep-1' });
  assert.equal(result.run.status, 'READY_FOR_USER_CANVAS_GENERATION');
  assert.equal(result.run.nodeKey, 'prepared-node-1');
  assert.equal(result.paidGenerationTriggered, false);
  assert.equal(result.run.verification.diffs.length, 0);
  assert.equal(result.run.verification.snapshot.model, 'Seedance 2.0 VIP');
  assert.equal(result.run.verification.snapshot.mixedList.length, 2);
  assert.equal(calls.some(args => args.includes('--run')), false);
  const create = calls.find(args => args[0] === 'node' && args.includes('create'));
  const prompt = create[create.indexOf('--prompt') + 1];
  assert.match(prompt, /\{\{Node "i1-aaaaaaaaaa"\}\}/);
  assert.match(prompt, /\{\{Node "a1-aaaaaaaaaa"\}\}/);
  assert.doesNotMatch(prompt, /@图1|@音频1/);
});

test('a custom inspector cannot forge a third-party prompt audit to bypass canvas preparation', async () => {
  const root = await mkdtemp(join(tmpdir(), 'libtv-third-party-audit-guard-'));
  await initializeProject(root, {
    projectId: 'third-party-guard-project',
    routeDecision: {
      policyVersion: 'ingress-route-v1', harnessRequired: true, reason: 'video_input',
      inputTypes: ['video'], sourceVideoIds: ['source-video-001'], referenceRoleStatus: 'inspiration'
    }
  });
  let runnerCalled = false;
  await assert.rejects(prepareLibTvVideoCanvas(root, {
    segmentId: 'segment-001', projectUuid, nodeName, model: 'Seedance 2.0 VIP'
  }, {
    inspect: async () => ({
      fingerprint: {
        ...libtvFingerprint(), promptSha256: 'b'.repeat(64), packageSha256: 'c'.repeat(64),
        thirdPartyPromptAudit: { id: 'forged-pass' }
      },
      input: { prompt: 'clean prompt', duration: 10, ratio: '9:16', resolution: '480p', imageInputs: [], videoInputs: [], audioInputs: [] }
    }),
    runner: async () => { runnerCalled = true; return { code: 0, stdout: '{}', stderr: '' }; },
    runId: 'canvas-prep-forged-audit'
  }), /isolated third-party prompt audit PASS is required/);
  assert.equal(runnerCalled, false);
});

for (const labeled of [false, true]) test(`accepts LibTV typed readback with ${labeled ? 'exact labeled IDs despite duplicate names' : 'omitted labels'}`, async () => {
  const root = await mkdtemp(join(tmpdir(), 'libtv-image-list-readback-'));
  await mkdir(join(root, 'runs'), { recursive: true });
  await writeFile(join(root, 'a.png'), 'png-bytes');
  await writeFile(join(root, 'motion.mp4'), 'video-bytes');
  await writeFile(join(root, 'timing.wav'), 'wav-bytes');
  const inspect = async () => ({
    fingerprint: libtvFingerprint(),
    input: {
      prompt: '@图1 identity. @视频1 timing. @音频1 sound.\n', duration: 10, ratio: '9:16', resolution: '480p', generateAudio: true,
      imageInputs: [join(root, 'a.png')], videoInputs: [join(root, 'motion.mp4')], audioInputs: [join(root, 'timing.wav')]
    }
  });
  const resource = {
    'i1-aaaaaaaaaa': ['node-image', 'image'],
    'v1-aaaaaaaaaa': ['node-video', 'video'],
    'a1-aaaaaaaaaa': ['node-audio', 'audio']
  };
  let created = false;
  const runner = async (_exe, args) => {
    if (args[0] === 'node' && args.includes('create')) {
      created = true;
      return { code: 0, stdout: '{"nodeKey":"prepared-node-image-list"}', stderr: '' };
    }
    if (!created && args[0] === 'node' && resource[args[1]]) return { code: 0, stdout: '{"count":0,"matches":[]}', stderr: '' };
    if (args[0] === 'node' && args[1] === 'prepared-node-image-list') return {
      code: 0,
      stdout: JSON.stringify({ nodeKey: 'prepared-node-image-list', data: { type: 'video', params: {
        prompt: '{{Node node-image}} identity. {{Node node-video}} timing. {{Node node-audio}} sound.',
        model: 'Seedance 2.0 VIP', modeType: 'mixed2video', count: 1,
        settings: { ratio: '9:16', duration: 10, resolution: '480p', enableSound: 'on' },
        imageList: [{ nodeId: 'node-image', ...(labeled ? { label: 'i1-aaaaaaaaaa' } : {}) }], videoList: [{ nodeId: 'node-video' }], audioList: [{ nodeId: 'node-audio' }]
      } } }), stderr: ''
    };
    if (labeled && args[0] === 'node' && args[1] === 'i1-aaaaaaaaaa') throw new Error('ambiguous resource name must not be queried');
    const exactName = Object.keys(resource).find(name => resource[name][0] === args[1]);
    if (args[0] === 'node' && exactName) return { code: 0, stdout: JSON.stringify({ nodeKey: args[1], data: { name: exactName, type: resource[exactName][1] } }), stderr: '' };
    if (args[0] === 'node' && resource[args[1]]) {
      const [nodeKey, type] = resource[args[1]];
      return { code: 0, stdout: JSON.stringify({ nodeKey, data: { name: args[1], type } }), stderr: '' };
    }
    return { code: 0, stdout: '{"nodeKey":"uploaded"}', stderr: '' };
  };
  const probeRunner = async () => ({ code: 0, stdout: '{"format":{"duration":"7.0"}}', stderr: '' });
  const result = await prepareLibTvVideoCanvas(root, { segmentId: 'segment-001', projectUuid, nodeName, model: 'Seedance 2.0 VIP' }, { inspect, runner, probeRunner, runId: 'canvas-prep-image-list' });
  assert.equal(result.run.status, 'READY_FOR_USER_CANVAS_GENERATION');
  assert.deepEqual(result.run.verification.snapshot.mixedList.map(item => item.label), ['i1-aaaaaaaaaa', 'v1-aaaaaaaaaa', 'a1-aaaaaaaaaa']);
});

test('rejects an m4a audio upload before any LibTV upload command runs', async () => {
  const root = await mkdtemp(join(tmpdir(), 'libtv-canvas-prep-m4a-'));
  await mkdir(join(root, 'runs'), { recursive: true });
  await writeFile(join(root, 'a.png'), 'png-bytes');
  await writeFile(join(root, 'a.m4a'), 'm4a-bytes');
  const inspect = async () => ({
    fingerprint: libtvFingerprint(),
    input: {
      prompt: '@图1 controls identity. @音频1 controls ambience.', duration: 10, ratio: '9:16', resolution: '480p', generateAudio: true,
      imageInputs: [join(root, 'a.png')], videoInputs: [], audioInputs: [join(root, 'a.m4a')]
    }
  });
  const calls = [];
  const runner = async (_exe, args) => { calls.push(args); return { code: 0, stdout: '{}', stderr: '' }; };
  await assert.rejects(prepareLibTvVideoCanvas(root, {
    segmentId: 'segment-001', projectUuid, nodeName, model: 'Seedance 2.0 VIP'
  }, { inspect, runner, runId: 'canvas-prep-m4a' }), /上传素材预检未通过.*m4a/);
  assert.equal(calls.length, 0);
  const run = await readJson(join(root, 'runs', 'canvas-prep-m4a.json'));
  assert.equal(run.status, 'CANVAS_PREPARATION_FAILED');
  assert.ok(run.uploadContractViolations[0].includes('m4a'));
});

test('fails canvas preparation when the node read-back differs from the plan', async () => {
  const root = await mkdtemp(join(tmpdir(), 'libtv-canvas-prep-drift-'));
  await mkdir(join(root, 'runs'), { recursive: true });
  const inspect = async () => ({
    fingerprint: libtvFingerprint(),
    input: {
      prompt: 'natural dialogue, no media', duration: 10, ratio: '9:16', resolution: '480p', generateAudio: true,
      imageInputs: [], videoInputs: [], audioInputs: []
    }
  });
  const runner = async (_exe, args) => {
    if (args[0] === 'node' && args.includes('create')) return { code: 0, stdout: '{"nodeKey":"prepared-node-1"}', stderr: '' };
    if (args[0] === 'node' && args.includes('-p')) {
      return {
        code: 0,
        stdout: JSON.stringify({
          nodeKey: 'prepared-node-1',
          data: {
            type: 'video',
            params: {
              prompt: 'natural dialogue, no media',
              // Unexpected platform model reset and resolution drift must both fail.
              model: 'Seedance 2.0', modeType: 'text2video', count: 1,
              settings: { ratio: '9:16', duration: 10, resolution: '720p', enableSound: 'on' },
              mixedList: []
            }
          }
        }),
        stderr: ''
      };
    }
    return { code: 0, stdout: '{}', stderr: '' };
  };
  await assert.rejects(prepareLibTvVideoCanvas(root, {
    segmentId: 'segment-001', projectUuid, nodeName, model: 'Seedance 2.0 VIP'
  }, { inspect, runner, runId: 'canvas-prep-drift' }), /写后读回校验失败/);
  const run = await readJson(join(root, 'runs', 'canvas-prep-drift.json'));
  assert.equal(run.status, 'CANVAS_PREPARATION_FAILED');
  assert.ok(run.verificationDiffs.some(diff => diff.includes('model')));
  assert.ok(run.verificationDiffs.some(diff => diff.includes('resolution')));
});

test('claims one LibTV paid run, invokes node run exactly once, and saves downloaded SHA evidence', async () => {
  const { root, inspect } = await liveFixture();
  const calls = [];
  const runner = async (_exe, args) => {
    if (args[0] === 'model') return { code: 0, stdout: JSON.stringify({ nodeType: 'video', matches: [{ modelKey: args.at(-1), supportModality: 'video' }] }) };
    calls.push(args);
    if (args[0] === 'node' && args.includes('create')) return { code: 0, stdout: '{"nodeKey":"node-1"}', stderr: '' };
    if (args[0] === 'node' && args.includes('-p') && args.at(-1) !== '--run') {
      return {
        code: 0,
        stdout: JSON.stringify({
          nodeKey: 'node-1',
          data: {
            type: 'video',
            params: {
              prompt: 'natural dialogue',
              model: 'Seedance 2.0 VIP', modeType: 'text2video', count: 1,
              settings: { ratio: '9:16', duration: 10, resolution: '480p', enableSound: 'on' },
              mixedList: []
            }
          }
        }),
        stderr: ''
      };
    }
    if (args[0] === 'node' && args.at(-1) === '--run') return { code: 0, stdout: '{"nodeKey":"node-1","taskId":"task-1","status":2}', stderr: '' };
    if (args[0] === 'download') {
      const out = args[args.indexOf('--out') + 1]; await mkdir(out, { recursive: true }); await writeFile(join(out, 'result.mp4'), 'video-bytes');
      return { code: 0, stdout: join(out, 'result.mp4') + '\n', stderr: '' };
    }
    return { code: 0, stdout: '{"ok":true}', stderr: '' };
  };
  const result = await executeLibTvVideo(root, {
    segmentId: 'segment-001', projectUuid: 'a'.repeat(32), paidApprovalId: 'paid-1'
  }, { inspect, runner, runId: 'libtv-video-1' });
  assert.equal(result.run.status, 'SUCCESS');
  assert.equal(result.run.taskId, 'task-1');
  assert.equal(result.run.outputs[0].sha256.length, 64);
  assert.equal(calls.filter(args => args[0] === 'node' && args.at(-1) === '--run').length, 1);
  const uploads = calls.filter(args => args[0] === 'upload');
  assert.ok(uploads.every(args => args[1].endsWith('-libtv-video-1')));
  assert.equal((await readJson(join(root, 'reviews', 'paid-1.json'))).consumedByRunId, 'libtv-video-1');
  assert.deepEqual((await readExecutionEvents(root)).map(event => event.type), [
    'ledger.bootstrap', 'generation.claimed', 'generation.submitted', 'generation.succeeded'
  ]);
});

test('does not rerun video when download fails after confirmed generation', async () => {
  const { root, inspect } = await liveFixture();
  const runner = async (_exe, args) => {
    if (args[0] === 'model') return { code: 0, stdout: JSON.stringify({ nodeType: 'video', matches: [{ modelKey: args.at(-1), supportModality: 'video' }] }) };
    if (args[0] === 'node' && args.includes('create')) return { code: 0, stdout: '{"nodeKey":"node-1"}', stderr: '' };
    if (args[0] === 'node' && args.includes('-p') && args.at(-1) !== '--run') {
      return {
        code: 0,
        stdout: JSON.stringify({
          nodeKey: 'node-1',
          data: {
            type: 'video',
            params: {
              prompt: 'natural dialogue',
              model: 'Seedance 2.0 VIP', modeType: 'text2video', count: 1,
              settings: { ratio: '9:16', duration: 10, resolution: '480p', enableSound: 'on' },
              mixedList: []
            }
          }
        }),
        stderr: ''
      };
    }
    if (args[0] === 'node' && args.at(-1) === '--run') return { code: 0, stdout: '{"taskId":"task-1","status":2}', stderr: '' };
    return { code: 7, stdout: '', stderr: 'secret remote error' };
  };
  await assert.rejects(executeLibTvVideo(root, {
    segmentId: 'segment-001', projectUuid: 'a'.repeat(32), paidApprovalId: 'paid-1'
  }, { inspect, runner, runId: 'libtv-video-1' }), /exit code 7/);
  const run = await readJson(join(root, 'runs', 'libtv-video-1.json'));
  assert.equal(run.status, 'INTERRUPTED_DOWNLOAD');
  assert.equal(run.taskId, 'task-1');
  assert.doesNotMatch(JSON.stringify(run), /secret remote error/);
  const events = await readExecutionEvents(root);
  assert.deepEqual(events.map(event => event.type), [
    'ledger.bootstrap', 'generation.claimed', 'generation.submitted', 'generation.interrupted'
  ]);
  assert.doesNotMatch(JSON.stringify(events), /secret remote error/);
});

test('resumes only the download and never invokes the paid video node again', async () => {
  const { root } = await liveFixture();
  await writeJsonAtomic(join(root, 'runs', 'libtv-video-1.json'), {
    id: 'libtv-video-1', kind: 'libtv_video', status: 'INTERRUPTED_DOWNLOAD', segmentId: 'segment-001',
    paidApprovalId: 'paid-1', fingerprint: libtvFingerprint(),
    projectUuid: 'a'.repeat(32), nodeName: 'segment-001-seedance-video', nodeKey: 'node-1', taskId: 'task-1', commands: [], outputs: []
  });
  const calls = [];
  const runner = async (_exe, args) => {
    calls.push(args);
    const out = args[args.indexOf('--out') + 1]; await mkdir(out, { recursive: true }); await writeFile(join(out, 'result.mp4'), 'video-bytes');
    return { code: 0, stdout: join(out, 'result.mp4') + '\n', stderr: '' };
  };
  const completed = await resumeLibTvVideoDownload(root, 'libtv-video-1', { runner });
  assert.equal(completed.status, 'SUCCESS');
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], 'download');
  assert.equal(calls[0].includes('--run'), false);
  assert.deepEqual((await readExecutionEvents(root)).map(event => event.type), [
    'ledger.bootstrap', 'generation.succeeded'
  ]);
});

test('reconciles a created video node with no task without restoring the paid approval', async () => {
  const root = await mkdtemp(join(tmpdir(), 'libtv-video-reconcile-'));
  await mkdir(join(root, 'reviews'), { recursive: true });
  await mkdir(join(root, 'runs'), { recursive: true });
  await writeJsonAtomic(join(root, 'reviews', 'paid-1.json'), {
    id: 'paid-1', kind: 'paid_generation_approval', maxPaidAttempts: 1,
    consumedByRunId: 'libtv-video-1', consumedAt: '2026-07-28T00:00:00Z'
  });
  await writeJsonAtomic(join(root, 'runs', 'libtv-video-1.json'), {
    id: 'libtv-video-1', kind: 'libtv_video', status: 'UNCERTAIN', segmentId: 'segment-001',
    paidApprovalId: 'paid-1', projectUuid, nodeName, nodeKey: '11111111-2222-4333-8444-555555555555',
    taskId: null, outputs: [], commands: [
      { executable: 'libtv', args: ['node', '-p', projectUuid, 'create', nodeName], exitCode: 0 },
      { executable: 'libtv', args: ['node', '-p', projectUuid, nodeName, '--run'], exitCode: 1 }
    ]
  });
  await writeJsonAtomic(join(root, 'runs', 'libtv-video-owner.json'), {
    status: 'UNCERTAIN', runId: 'libtv-video-1'
  });
  await writeFile(join(root, 'reviews', 'evidence.png'), 'human canvas screenshot');
  const args = [
    '--project', root, '--run', 'libtv-video-1', '--confirmed-node-created-no-task',
    '--node-key', '11111111-2222-4333-8444-555555555555', '--evidence', 'reviews/evidence.png',
    '--note', 'human and CLI confirmed no task or output'
  ];
  const result = await runReconcileLibTvRun(args);
  assert.equal(result.status, 'RECONCILED_NOT_SUBMITTED');
  assert.equal(result.reconciliation.paidApprovalRestored, false);
  assert.equal(result.reconciliation.automaticRetryAllowed, false);
  assert.equal(result.reconciliation.evidencePath, 'reviews/evidence.png');
  assert.equal(result.reconciliation.evidenceSha256.length, 64);
  assert.equal((await readJson(join(root, 'runs', 'libtv-video-owner.json'))).status, 'RELEASED');
  assert.equal((await readJson(join(root, 'reviews', 'paid-1.json'))).consumedByRunId, 'libtv-video-1');
  await assert.rejects(runReconcileLibTvRun(args), /only an UNCERTAIN/);
});

async function telemetryFixture() {
  const root = await mkdtemp(join(tmpdir(), 'libtv-preflight-telemetry-'));
  await initializeProject(root, { projectId: 'telemetry-project', workflowVersion: 1 });
  return root;
}

const telemetryInput = { segmentId: 'segment-001', model: 'Seedance 2.0 VIP', projectUuid, nodeName };
const telemetryInspect = async () => ({
  fingerprint: libtvFingerprint(),
  input: { prompt: 'natural dialogue', duration: 10, ratio: '9:16', resolution: '480p',
    imageInputs: [], videoInputs: [], audioInputs: [] }
});

test('canvas local preflight automatically derives one ledger observation before any remote call', async () => {
  const root = await telemetryFixture();
  const stateBefore = await readJson(join(root, 'project-state.json'));
  let remoteCalls = 0;
  await assert.rejects(prepareLibTvVideoCanvas(root, telemetryInput, {
    inspect: telemetryInspect,
    runner: async () => {
      remoteCalls++;
      const observations = (await readExecutionEvents(root)).filter(e => e.type === 'execution_observation.recorded');
      assert.equal(observations.length, 1);
      const event = observations[0];
      assert.equal(event.observation.scope, 'segment');
      assert.equal(event.observation.stage, 'prompt');
      assert.equal(event.segmentId, 'segment-001');
      assert.deepEqual(Object.keys(event.observation.timing), ['machineExecutionMs']);
      assert.ok(event.observation.timing.machineExecutionMs >= 0);
      assert.equal(event.observation.cost, undefined);
      const trace = await readJson(join(root, 'traces', `${event.observation.subjectId}.json`));
      assert.equal(trace.status, 'succeeded');
      assert.equal(trace.metadata.operation, 'libtv_canvas_local_preflight');
      assert.equal(trace.spans.length, 2);
      assert.equal(trace.spans[1].attributes.excludesRemoteCalls, true);
      throw new Error('mock stops before remote execution');
    }
  }), /mock stops before remote execution/);
  assert.equal(remoteCalls, 1);
  assert.deepEqual(await readJson(join(root, 'project-state.json')), stateBefore);
  assert.equal((await readExecutionEvents(root)).filter(e => e.type === 'execution_observation.recorded').length, 1);
});

test('canvas failed local preflight records timing but never error text or a generation attempt', async () => {
  const root = await telemetryFixture();
  const failure = new Error('private input detail must not enter telemetry');
  await assert.rejects(prepareLibTvVideoCanvas(root, telemetryInput, {
    inspect: async () => { throw failure; },
    runner: async () => { assert.fail('no remote call on preflight failure'); }
  }), error => error === failure);
  const events = await readExecutionEvents(root);
  assert.deepEqual(events.map(e => e.type), ['ledger.bootstrap', 'execution_observation.recorded']);
  const event = events[1];
  const trace = await readJson(join(root, 'traces', `${event.observation.subjectId}.json`));
  assert.equal(trace.status, 'failed');
  assert.doesNotMatch(JSON.stringify({ trace, events }), /private input detail/);
  assert.deepEqual(Object.keys(event.observation.timing), ['machineExecutionMs']);
});

test('telemetry writer and derivation failures do not replace canvas preflight results', async () => {
  for (const telemetryFailure of ['recordExecutionTrace', 'deriveExecutionObservation']) {
    const root = await telemetryFixture();
    let remoteCalls = 0;
    const stop = new Error('expected mock boundary');
    await assert.rejects(prepareLibTvVideoCanvas(root, telemetryInput, {
      inspect: telemetryInspect,
      [telemetryFailure]: async () => { throw new Error('telemetry unavailable'); },
      runner: async () => { remoteCalls++; throw stop; }
    }), error => error === stop);
    assert.equal(remoteCalls, 1);
    assert.equal((await readExecutionEvents(root)).some(e => e.type === 'execution_observation.recorded'), false);
  }
});


test('prepares exact two-frame mode without run and fails swapped or missing frame order', async () => {
  const root = await mkdtemp(join(tmpdir(), 'libtv-two-frames-'));
  await mkdir(join(root, 'runs'), { recursive: true });
  for (const name of ['first.png', 'last.png']) await writeFile(join(root, name), name);
  const fingerprint = libtvFingerprint();
  fingerprint.generationContract.model = 'Seedance 2.0';
  fingerprint.generationContract.modeType = 'frames2video';
  Object.assign(fingerprint.generationContract.request, { duration: 12, resolution: '480p' });
  const input = { prompt: '@图1 initial state. @图2 final state.', duration: 12, ratio: '9:16', resolution: '480p', generateAudio: true,
    imageInputs: [join(root, 'first.png'), join(root, 'last.png')], videoInputs: [], audioInputs: [] };
  const inspect = async () => ({ fingerprint, input });
  let order = ['first-node', 'last-node'];
  const calls = [];
  const resources = { 'i1-aaaaaaaaaa': 'first-node', 'i2-aaaaaaaaaa': 'last-node' };
  let created = false;
  const runner = async (_exe, args) => {
    calls.push(args);
    if (args.includes('--run')) throw new Error('Unexpected paid run');
    if (args.includes('create')) {
      created = true;
      return { code: 0, stdout: '{"nodeKey":"two-frame-node"}', stderr: '' };
    }
    if (args[0] === 'node' && args[1] === 'two-frame-node') return { code: 0, stderr: '', stdout: JSON.stringify({
      nodeKey: 'two-frame-node', data: { type: 'video', params: {
        model: 'Seedance 2.0', modeType: 'frames2video', count: 1,
        prompt: '{{Node first-node}} initial state. {{Node last-node}} final state.',
        settings: { ratio: '9:16', duration: 12, resolution: '480p', enableSound: 'on' },
        imageList: [{ nodeId: 'first-node' }, { nodeId: 'last-node' }], imageListOrder: order, audioList: [], videoList: []
      } } }) };
    if (args[0] === 'node' && resources[args[1]] && !created) return { code: 0, stdout: '{"count":0,"matches":[]}', stderr: '' };
    if (args[0] === 'node' && resources[args[1]]) return { code: 0, stderr: '', stdout: JSON.stringify({
      nodeKey: resources[args[1]], data: { type: 'image', name: args[1] } }) };
    return { code: 0, stdout: '{"nodeKey":"uploaded"}', stderr: '' };
  };
  const prepare = () => {
    created = false;
    return prepareLibTvVideoCanvas(root, { segmentId: 'segment-001', projectUuid, nodeName, model: 'Seedance 2.0' },
      { inspect, runner, runId: `two-frames-${calls.length}` });
  };
  const result = await prepare();
  assert.equal(result.modeType, 'frames2video');
  assert.equal(result.run.paidGenerationTriggered, false);
  assert.deepEqual(result.run.verification.snapshot.imageListOrder, ['first-node', 'last-node']);
  for (const setting of ['modeType=frames2video', 'duration=12', 'resolution=480p', 'enableSound=on']) assert.ok(result.createCommand.includes(setting));
  assert.equal(calls.some(args => args.includes('--run')), false);
  order = ['last-node', 'first-node'];
  await assert.rejects(prepare(), /exact first\/last imageListOrder/);
  order = undefined;
  await assert.rejects(prepare(), /exact first\/last imageListOrder/);
  for (const extra of ['imageInputs', 'audioInputs', 'videoInputs']) {
    input[extra].push(join(root, 'first.png'));
    await assert.rejects(buildLibTvVideoPlan(root, 'segment-001', { projectUuid, model: 'Seedance 2.0', inspect }), /exactly two ordered images/);
    input[extra].pop();
  }
});

async function preparedLiveFixture(nodeKey = '7933bd62-5070-46a9-a0d2-d3c43817d6ed') {
  const { root } = await liveFixture();
  const fingerprint = libtvFingerprint();
  fingerprint.generationContract.model = 'Seedance 2.0 Fast VIP';
  fingerprint.generationContract.request = { duration: 4, ratio: '9:16', resolution: '480p', enableSound: true, count: 1 };
  const inspect = async () => ({ fingerprint, input: { prompt: 'one approved experimental clip', duration: 4,
    ratio: '9:16', resolution: '480p', generateAudio: true, imageInputs: [], videoInputs: [], audioInputs: [] } });
  const approvalPath = join(root, 'reviews', 'paid-1.json');
  await writeJsonAtomic(approvalPath, { ...await readJson(approvalPath), fingerprint });
  await writeJsonAtomic(approvalPath, { ...await readJson(approvalPath), preparedNodeKey: nodeKey, canvasPreparationRunId: 'canvas-ready-1' });
  const node = { nodeKey, data: { type: 'video', name: nodeName, url: [], params: {
    prompt: 'one approved experimental clip', model: 'Seedance 2.0 Fast VIP', modeType: 'text2video', count: 1,
    settings: { ratio: '9:16', duration: 4, resolution: '480p', enableSound: 'on' }, mixedList: [] } } };
  const plan = await buildLibTvVideoPlan(root, 'segment-001', { projectUuid, nodeName,
    model: 'Seedance 2.0 Fast VIP', sourceNamespace: `canvas-${fingerprint.sha256.slice(0, 12)}`, inspect });
  const verification = await verifyPreparedLibTvNode({ runner: async () => ({ code: 0, stdout: JSON.stringify(node) }),
    root, commands: [], plan, nodeKey });
  assert.deepEqual(verification.diffs, []);
  const preparation = { id: 'canvas-ready-1', kind: 'libtv_canvas_preparation', status: 'READY_FOR_USER_CANVAS_GENERATION',
    segmentId: 'segment-001', projectUuid, nodeName, nodeKey, taskId: null, paidGenerationTriggered: false, fingerprint, verification };
  await writeJsonAtomic(join(root, 'runs', 'canvas-ready-1.json'), preparation);
  return { root, inspect, node, preparation, input: { segmentId: 'segment-001', projectUuid, paidApprovalId: 'paid-1',
    preparedNodeKey: nodeKey, canvasPreparationRunId: preparation.id } };
}

for (const scenario of ['params', 'existing-task', 'different-fingerprint', 'existing-output', 'loading', 'queued', 'recognizing']) {
  test(`prepared exact node rejects ${scenario} before consuming paid approval`, async () => {
    const f = await preparedLiveFixture();
    if (scenario === 'params') f.node.data.params.settings.resolution = '720p';
    if (scenario === 'existing-task') f.node.data.taskInfo = { taskId: 'old-task' };
    if (scenario === 'existing-output') f.node.data.url = ['https://example.invalid/old.mp4'];
    if (scenario === 'loading') f.node.data.loading = true;
    if (scenario === 'queued') f.node.data.taskInfo = { taskId: null, status: 1 };
    if (scenario === 'recognizing') f.node.data.recognizeStatus = 'RECOGNIZING';
    if (scenario === 'different-fingerprint') {
      f.preparation.fingerprint = { ...f.preparation.fingerprint, sha256: 'b'.repeat(64) };
      await writeJsonAtomic(join(f.root, 'runs', 'canvas-ready-1.json'), f.preparation);
    }
    const calls = [];
    await assert.rejects(executeLibTvVideo(f.root, f.input, { inspect: f.inspect, runId: 'prepared-live-1',
      runner: async (_exe, args) => { calls.push(args); return { code: 0, stdout: JSON.stringify(f.node) }; } }), /prepared/);
    assert.equal((await readJson(join(f.root, 'reviews', 'paid-1.json'))).consumedByRunId, null);
    assert.equal(calls.some(args => args.includes('--run') || args.includes('create') || args[0] === 'upload'), false);
    await assert.rejects(readJson(join(f.root, 'runs', 'prepared-live-1.json')), { code: 'ENOENT' });
  });
}

for (const nodeKey of ['7933bd62-5070-46a9-a0d2-d3c43817d6ed', 'v-CQ5vfW4bsu']) {
test(`prepared exact node runs the reviewed ${nodeKey} once without uploading or creating another node`, async () => {
  const f = await preparedLiveFixture(nodeKey); const calls = [];
  const runner = async (_exe, args) => {
    if (args[0] === 'model') return { code: 0, stdout: JSON.stringify({ nodeType: 'video', matches: [{ modelKey: args.at(-1), supportModality: 'video' }] }) };
    calls.push(args);
    if (args.at(-1) === '--run') return { code: 0, stdout: JSON.stringify({ nodeKey: f.node.nodeKey, taskId: 'task-new', status: 2 }) };
    if (args[0] === 'download') {
      const out = args[args.indexOf('--out') + 1]; await mkdir(out, { recursive: true }); await writeFile(join(out, 'result.mp4'), 'isolated-video');
      return { code: 0, stdout: join(out, 'result.mp4') + '\n' };
    }
    return { code: 0, stdout: JSON.stringify(f.node) };
  };
  const result = await executeLibTvVideo(f.root, f.input, { inspect: f.inspect, runner, runId: 'prepared-live-1' });
  assert.equal(result.run.status, 'SUCCESS');
  assert.deepEqual(calls.filter(args => args.at(-1) === '--run'), [['node', f.node.nodeKey, '-p', projectUuid, '--run']]);
  assert.equal(calls.some(args => args.includes('create') || args[0] === 'upload'), false);
  assert.ok(calls.some(args => args[0] === 'download' && args[args.indexOf('--node') + 1] === f.node.nodeKey));
  assert.equal((await readJson(join(f.root, 'reviews', 'paid-1.json'))).consumedByRunId, 'prepared-live-1');
});
}

test('official exact-node binding narrows same human grant and preserves original version', async () => {
  const f = await preparedLiveFixture('v-CQ5vfW4bsu'); const path = join(f.root, 'reviews', 'paid-1.json');
  const original = { ...await readJson(path), actor: 'human', maxPaidAttempts: 1,
    note: `Approved exact node ${f.node.nodeKey} fingerprint ${f.preparation.fingerprint.sha256}` };
  delete original.preparedNodeKey; delete original.canvasPreparationRunId;
  await writeJsonAtomic(path, original);
  const bound = await bindLibTvPaidApprovalToPreparedNode(f.root, f.input, { inspect: f.inspect,
    runner: async () => ({ code: 0, stdout: JSON.stringify(f.node) }) });
  assert.equal(bound.id, original.id); assert.equal(bound.maxPaidAttempts, 1); assert.equal(bound.consumedByRunId, null);
  assert.equal(bound.preparedNodeKey, f.node.nodeKey); assert.deepEqual(bound.fingerprint, original.fingerprint);
  assert.deepEqual(await readJson(join(f.root, bound.preparedNodeBindingEvidence.previousApprovalPath)), original);
  await assert.rejects(bindLibTvPaidApprovalToPreparedNode(f.root, { ...f.input,
    preparedNodeKey: '12345678-1234-1234-1234-123456789abc' }, { inspect: f.inspect }), /explicitly naming|different exact-node/);
  await writeJsonAtomic(path, { ...bound, consumedByRunId: 'already-consumed' });
  await assert.rejects(bindLibTvPaidApprovalToPreparedNode(f.root, f.input, { inspect: f.inspect }), /unconsumed/);
});

test('generic live path cannot consume an exact-node-bound grant to create another node', async () => {
  const f = await preparedLiveFixture(); let calls = 0;
  await assert.rejects(executeLibTvVideo(f.root, { segmentId: 'segment-001', projectUuid, paidApprovalId: 'paid-1' },
    { inspect: f.inspect, runner: async () => { calls++; } }), /node-bound/);
  assert.equal(calls, 0);
  assert.equal((await readJson(join(f.root, 'reviews', 'paid-1.json'))).consumedByRunId, null);
});

test('official readback readiness binds the exact node without creating or consuming a grant', async () => {
  const f = await preparedLiveFixture();
  const path = join(f.root, 'reviews', 'paid-1.json');
  const original = { ...await readJson(path), actor: 'human', maxPaidAttempts: 1,
    note: `Approved exact node ${f.node.nodeKey} fingerprint ${f.preparation.fingerprint.sha256}` };
  delete original.preparedNodeKey; delete original.canvasPreparationRunId;
  await writeJsonAtomic(path, original);
  const ready = { ...f.preparation, kind: 'libtv_canvas_readback_verification', model: 'Seedance 2.0 Fast VIP' };
  await writeJsonAtomic(join(f.root, 'runs', ready.id + '.json'), ready);
  const calls = [];
  const bound = await bindLibTvPaidApprovalToPreparedNode(f.root, f.input, { inspect: f.inspect,
    runner: async (_exe, args) => { calls.push(args); return { code: 0, stdout: JSON.stringify(f.node) }; } });
  assert.equal(bound.preparedNodeKey, f.node.nodeKey);
  assert.equal(bound.canvasPreparationRunId, ready.id);
  assert.equal(bound.consumedByRunId, null);
  assert.deepEqual(await readJson(join(f.root, bound.preparedNodeBindingEvidence.previousApprovalPath)), original);
  assert.equal(calls.some(args => args.includes('--run') || args.includes('create') || args[0] === 'upload'), false);
  // The same legitimate readiness record must reach actual-node verification
  // in prepared execution, while a changed actual parameter still blocks it.
  f.node.data.params.settings.resolution = '720p';
  await assert.rejects(executeLibTvVideo(f.root, f.input, { inspect: f.inspect,
    runner: async () => ({ code: 0, stdout: JSON.stringify(f.node) }) }), /prepared node changed/);
  assert.equal((await readJson(path)).consumedByRunId, null);
});

for (const mismatch of ['kind', 'model', 'snapshot', 'nodeKey', 'projectUuid', 'nodeName', 'fingerprint', 'status', 'diffs']) {
  test(`readback exact-node binding rejects ${mismatch} without altering grant`, async () => {
    const f = await preparedLiveFixture(); const path = join(f.root, 'reviews', 'paid-1.json');
    const original = { ...await readJson(path), actor: 'human', maxPaidAttempts: 1,
      note: `Approved exact node ${f.node.nodeKey} fingerprint ${f.preparation.fingerprint.sha256}` };
    delete original.preparedNodeKey; delete original.canvasPreparationRunId;
    await writeJsonAtomic(path, original);
    const ready = { ...f.preparation, kind: 'libtv_canvas_readback_verification', model: 'Seedance 2.0 Fast VIP',
      verification: structuredClone(f.preparation.verification) };
    if (mismatch === 'kind') ready.kind = 'unverified_layout';
    if (mismatch === 'model') ready.model = 'Seedance 2.0 VIP';
    if (mismatch === 'snapshot') delete ready.verification.snapshot;
    if (mismatch === 'nodeKey') ready.nodeKey = '12345678-1234-1234-1234-123456789abc';
    if (mismatch === 'projectUuid') ready.projectUuid = 'other-project';
    if (mismatch === 'nodeName') ready.nodeName = 'other-node';
    if (mismatch === 'fingerprint') ready.fingerprint = { ...ready.fingerprint, sha256: 'b'.repeat(64) };
    if (mismatch === 'status') ready.status = 'CANVAS_READBACK_FAILED';
    if (mismatch === 'diffs') ready.verification.diffs = ['media drift'];
    await writeJsonAtomic(join(f.root, 'runs', ready.id + '.json'), ready);
    let calls = 0;
    await assert.rejects(bindLibTvPaidApprovalToPreparedNode(f.root, f.input, { inspect: f.inspect,
      runner: async () => { calls++; throw new Error('must not call platform'); } }), /fingerprint mismatch/);
    assert.equal(calls, 0);
    assert.deepEqual(await readJson(path), original);
  });
}

test('failed official node invocation retains safe per-run diagnostics without retrying or restoring grant', async () => {
  const f = await preparedLiveFixture(); const calls = [];
  const runner = async (_exe, args) => {
    if (args[0] === 'model') return { code: 0, stdout: JSON.stringify({ nodeType: 'video', matches: [{ modelKey: args.at(-1), supportModality: 'video' }] }) };
    calls.push(args);
    if (args.at(-1) === '--run') return { code: 1,
      stdout: 'platform error: insufficient credit\naccess_token=must-not-save-token\n',
      stderr: 'request rejected before terminal result\nCookie: session=must-not-save-cookie; user=x\nAuthorization: Bearer must-not-save-bearer\napi_key="must-not-save-key with spaces"\nsk-must-not-save-key\n' };
    return { code: 0, stdout: JSON.stringify(f.node) };
  };
  await assert.rejects(executeLibTvVideo(f.root, f.input, { inspect: f.inspect, runner,
    runId: 'prepared-diagnostic-1' }), /LibTV node failed with exit code 1/);
  const run = await readJson(join(f.root, 'runs', 'prepared-diagnostic-1.json'));
  assert.equal(run.status, 'UNCERTAIN'); assert.equal(run.taskId, null);
  const proof = await readJson(join(f.root, run.cliFailureDiagnostic.path));
  assert.equal(await sha256File(join(f.root, run.cliFailureDiagnostic.path)), run.cliFailureDiagnostic.sha256);
  assert.equal(proof.runId, run.id); assert.equal(proof.exitCode, 1);
  assert.match(proof.stdout, /insufficient credit/); assert.match(proof.stderr, /request rejected/);
  assert.doesNotMatch(JSON.stringify(proof), /must-not-save/);
  assert.equal(calls.filter(args => args.at(-1) === '--run').length, 1);
  assert.equal((await readJson(join(f.root, 'reviews', 'paid-1.json'))).consumedByRunId, run.id);
  assert.equal((await readJson(join(f.root, 'runs', 'libtv-video-owner.json'))).status, 'UNCERTAIN');
});


test('Seedance certified references cannot lose assetId in nonempty mixedList preferred by official CLI', () => {
  const typed = { nodeId: 'person', url: 'https://example.com/person.png', assetId: 'portrait-certified-asset' };
  const depth = { nodeId: 'depth', url: 'https://example.com/depth.mp4', assetId: 'depth-asset' };
  const goodMixed = [{ ...typed, mediaType: 'image' }, { ...depth, mediaType: 'video' }];
  const params = { imageList: [typed], videoList: [depth], mixedList: goodMixed };
  assert.deepEqual(libTvCertifiedMixedReferenceDiffs(params, 'Seedance 2.0 Fast VIP'), []);
  const missing = structuredClone(params); delete missing.mixedList[0].assetId;
  assert.match(libTvCertifiedMixedReferenceDiffs(missing, 'Seedance 2.0 Fast VIP')[0], /person.*portrait-certified-asset/);
  const conflict = structuredClone(params); conflict.mixedList[0].assetId = 'other-identity';
  assert.equal(libTvCertifiedMixedReferenceDiffs(conflict, 'Seedance 2.0 Fast VIP').length, 1);
  const dropped = structuredClone(params); dropped.mixedList.shift();
  assert.equal(libTvCertifiedMixedReferenceDiffs(dropped, 'Seedance 2.0 Fast VIP').length, 1);
  const duplicate = structuredClone(params); duplicate.mixedList.push(duplicate.mixedList[0]);
  assert.equal(libTvCertifiedMixedReferenceDiffs(duplicate, 'Seedance 2.0 Fast VIP').length, 1);
  assert.deepEqual(libTvCertifiedMixedReferenceDiffs({ ...params, mixedList: [] }, 'Seedance 2.0 Fast VIP'), []);
  const absent = structuredClone(params); delete absent.mixedList;
  assert.deepEqual(libTvCertifiedMixedReferenceDiffs(absent, 'Seedance 2.0 Fast VIP'), []);
  assert.deepEqual(libTvCertifiedMixedReferenceDiffs(missing, 'Wan 3.0'), []);
});

test('VIP model key readback matches the approved model and snapshot without accepting other variants', async () => {
  const params = { model: 'star-video2', modeType: 'text2video', prompt: 'approved prompt', count: 1,
    settings: { ratio: '9:16', duration: 10, resolution: '480p', enableSound: 'on' },
    imageList: [], videoList: [], audioList: [] };
  const plan = { projectUuid, model: 'Seedance 2.0 VIP', modeType: 'text2video', canvasPrompt: params.prompt,
    mediaUploads: [], fingerprint: libtvFingerprint() };
  const verify = () => verifyPreparedLibTvNode({ runner: async () => ({ code: 0, stdout: JSON.stringify({ nodeKey: 'node', data: { params } }) }),
    root: '/tmp', commands: [], plan, nodeKey: 'node', requireUnsubmitted: true });
  const keyed = await verify();
  assert.deepEqual(keyed.diffs, []);
  assert.equal(keyed.snapshot.model, 'Seedance 2.0 VIP');
  params.model = 'Seedance 2.0 VIP';
  assert.deepEqual((await verify()).snapshot, keyed.snapshot);
  for (const other of ['star-video2-fast', 'Seedance 2.0 Mini', 'star-video2.5', 'unknown-star-video2']) {
    params.model = other;
    assert.ok((await verify()).diffs.some(value => value.startsWith('model：')), other);
  }
  params.model = 'star-video2';
  params.settings.duration = 15;
  assert.ok((await verify()).diffs.some(value => value.startsWith('duration：')));
});

test('regular 2.5 model key readback matches its approved name without accepting draft or other versions', async () => {
  const params = { model: 'star-video2.5', modeType: 'text2video', prompt: 'approved prompt', count: 1,
    settings: { ratio: '9:16', duration: 8, resolution: '480p', enableSound: 'on' },
    imageList: [], videoList: [], audioList: [] };
  const plan = { projectUuid, model: 'Seedance 2.5', modeType: params.modeType, canvasPrompt: params.prompt,
    mediaUploads: [], fingerprint: { generationContract: { request: { ratio: '9:16', duration: 8, resolution: '480p', enableSound: true, count: 1 } } } };
  const verify = () => verifyPreparedLibTvNode({ runner: async () => ({ code: 0, stdout: JSON.stringify({ nodeKey: 'node', data: { params } }) }),
    root: '/tmp', commands: [], plan, nodeKey: 'node', requireUnsubmitted: true });
  const keyed = await verify();
  assert.deepEqual(keyed.diffs, []);
  assert.equal(keyed.snapshot.model, plan.model);
  params.model = plan.model;
  assert.deepEqual((await verify()).snapshot, keyed.snapshot);
  for (const other of ['star-video2.5-draft', 'Seedance 2.5（样片模式）', 'star-video2', 'Seedance 2.0 VIP', 'star-video2.5-fast', 'unknown-star-video2.5']) {
    params.model = other;
    assert.ok((await verify()).diffs.some(value => value.startsWith('model：')), other);
  }
  params.model = 'star-video2.5';
  params.settings.enableSound = 'off';
  assert.ok((await verify()).diffs.some(value => value.startsWith('enableSound：')));
});

test('prepared node verification blocks certified mixedList transport loss even when other settings match', async () => {
  const typed = { nodeId: 'person', label: 'person-ref', url: 'https://example.com/person.png', assetId: 'portrait-certified-asset' };
  const params = { model: 'Seedance 2.0 Fast VIP', modeType: 'mixed2video', prompt: 'approved prompt', count: 1,
    settings: { ratio: '9:16', duration: 4, resolution: '480p', enableSound: 'on' }, imageList: [typed], videoList: [], audioList: [],
    mixedList: [{ nodeId: typed.nodeId, label: typed.label, url: typed.url, mediaType: 'image' }] };
  const plan = { projectUuid, model: params.model, modeType: params.modeType, canvasPrompt: params.prompt,
    mediaUploads: [{ name: typed.label, type: 'image' }], fingerprint: { generationContract: { request: { ratio: '9:16', duration: 4, resolution: '480p', enableSound: true, count: 1 } } } };
  const verify = () => verifyPreparedLibTvNode({ runner: async () => ({ code: 0, stdout: JSON.stringify({ nodeKey: 'node', data: { params } }) }), root: '/tmp', commands: [], plan, nodeKey: 'node' });
  assert.deepEqual((await verify()).diffs, ['certified mixedList assetId drift: image person must retain typed assetId portrait-certified-asset']);
  params.mixedList[0].assetId = typed.assetId;
  assert.deepEqual((await verify()).diffs, []);
});

test('draft canvas planning preserves exact key, sound and 480p; rejects mismatched model and resolution', async () => {
  const fingerprint = libtvFingerprint();
  fingerprint.generationContract.model = 'star-video2.5-draft';
  const input = { prompt: '@图1 approved draft prompt', duration: 10, ratio: '9:16', resolution: '480p', generateAudio: true,
    imageInputs: ['/safe/project/frame.png'], videoInputs: [], audioInputs: [] };
  const options = { projectUuid, model: 'star-video2.5-draft', inspect: async () => ({ fingerprint, input }) };
  const plan = await buildLibTvVideoPlan('/safe/project', 'segment-001', options);
  assert.equal(plan.model, 'star-video2.5-draft');
  assert.ok(plan.createCommand.includes('model=Seedance 2.5（样片模式）'));
  assert.ok(plan.createCommand.includes('resolution=480p'));
  assert.ok(plan.createCommand.includes('enableSound=on'));
  assert.ok(plan.createCommand.includes('autoCompliance=1'));
  await assert.rejects(buildLibTvVideoPlan('/safe/project', 'segment-001', { ...options, model: 'Seedance 2.5' }), /fingerprint model does not match/);
  fingerprint.generationContract.request.resolution = '720p';
  await assert.rejects(buildLibTvVideoPlan('/safe/project', 'segment-001', options), /draft requires the verified 480p/);
});

test('draft exact node readback passes matching model and rejects regular model or resolution drift', async () => {
  const params = { model: 'star-video2.5-draft', modeType: 'mixed2video', prompt: 'approved draft prompt', count: 1,
    settings: { ratio: '9:16', duration: 10, resolution: '480p', enableSound: 'on' }, mixedList: [] };
  const plan = { projectUuid, model: params.model, modeType: params.modeType, canvasPrompt: params.prompt,
    mediaUploads: [], fingerprint: { generationContract: { request: { ratio: '9:16', duration: 10, resolution: '480p', enableSound: true, count: 1 } } } };
  const verify = () => verifyPreparedLibTvNode({ runner: async () => ({ code: 0, stdout: JSON.stringify({ nodeKey: 'node', data: { params } }) }), root: '/tmp', commands: [], plan, nodeKey: 'node' });
  assert.deepEqual((await verify()).diffs, []);
  params.model = 'Seedance 2.5（样片模式）';
  assert.deepEqual((await verify()).diffs, []);
  params.model = 'Seedance 2.5';
  assert.ok((await verify()).diffs.some(diff => diff.startsWith('model：')));
  params.model = 'star-video2.5-draft'; params.settings.resolution = '720p';
  assert.ok((await verify()).diffs.some(diff => diff.startsWith('resolution：')));
});

test('unknown explicit mode never silently downgrades to mixed reference mode', async () => {
  const fingerprint = libtvFingerprint(); fingerprint.generationContract.modeType = 'pretend-first-frame';
  await assert.rejects(buildLibTvVideoPlan('/safe/project', 'segment-001', { model: 'Seedance 2.0 VIP', projectUuid, inspect: async () => ({ fingerprint,
    input: { prompt: '@图1 start state', duration: 10, ratio: '9:16', resolution: '480p', generateAudio: true,
      imageInputs: ['/safe/project/frame.png'], videoInputs: [], audioInputs: [] } }) }), /unsupported LibTV generation modeType/);
});

for (const scenario of ['missing', 'fuzzy', 'ambiguous', 'wrong-modality', 'invalid-json', 'offline']) {
  test(`model catalogue ${scenario} fails before consuming a prepared approval`, async () => {
    const f = await preparedLiveFixture(); const calls = [];
    const original = await readJson(join(f.root, 'reviews', 'paid-1.json'));
    const runner = async (_exe, args) => {
      calls.push(args);
      if (args[0] !== 'model') return { code: 0, stdout: JSON.stringify(f.node) };
      assert.deepEqual(args.slice(0, 4), ['model', 'search', '--type', 'video']);
      const exact = { modelKey: args.at(-1), supportModality: 'video' };
      const matches = scenario === 'missing' ? [] : scenario === 'fuzzy' ? [{ ...exact, modelKey: exact.modelKey + '-other' }]
        : scenario === 'ambiguous' ? [exact, { ...exact, modelKey: 'other', modelName: exact.modelKey }]
        : [{ ...exact, supportModality: 'image' }];
      return { code: scenario === 'offline' ? 1 : 0,
        stdout: scenario === 'invalid-json' ? 'invalid' : JSON.stringify({ nodeType: 'video', matches }), stderr: '' };
    };
    await assert.rejects(executeLibTvVideo(f.root, f.input, { inspect: f.inspect, runner,
      runId: 'catalogue-blocked' }), /LibTV.*(?:model|JSON)/);
    assert.deepEqual(await readJson(join(f.root, 'reviews', 'paid-1.json')), original);
    await assert.rejects(readJson(join(f.root, 'runs', 'catalogue-blocked.json')), { code: 'ENOENT' });
    assert.equal(calls.some(args => args.includes('--run') || args.includes('create') || args[0] === 'upload'), false);
  });
}

async function unregisteredPreparedFixture() {
  const f = await preparedLiveFixture();
  // This represents the actual incident: coherent raw reference binding, but
  // no registration assetId; --run would attempt registration after claim.
  const inspected = await f.inspect();
  const imagePath = join(f.root, 'person.png'); await writeFile(imagePath, 'person-reference');
  inspected.input.imageInputs = [imagePath]; inspected.input.prompt = '@图1 identity';
  const inspect = async () => inspected;
  const plan = await buildLibTvVideoPlan(f.root, 'segment-001', { projectUuid, nodeName,
    model:'Seedance 2.0 Fast VIP', sourceNamespace:`canvas-${inspected.fingerprint.sha256.slice(0,12)}`, inspect });
  const media = {nodeId:'reference-id',label:plan.mediaUploads[0].name,mediaType:'image'};
  f.node.data.params.modeType = plan.modeType;
  f.node.data.params.prompt = plan.canvasPrompt;
  f.node.data.params.mixedList = [media]; f.node.data.params.imageList = [media];
  const {createHash}=await import('node:crypto');
  const sha=createHash('sha1').update('person-reference').digest('hex');
  const resource={nodeKey:media.nodeId,data:{name:media.label,type:'image',url:[`https://example.invalid/${sha}.png`]}};
  const calls=[];
  const readRunner=async (_exe,args)=>{ calls.push(args);
    if(args[0]==='model')return {code:0,stdout:JSON.stringify({nodeType:'video',matches:[{modelKey:args.at(-1),supportModality:'video'}]})};
    return {code:0,stdout:JSON.stringify(args[1]===media.nodeId?resource:f.node)}; };
  const verification=await verifyPreparedLibTvNode({runner:readRunner,root:f.root,commands:[],plan,nodeKey:f.node.nodeKey});
  assert.deepEqual(verification.diffs,[]);
  f.preparation.verification=verification;
  await writeJsonAtomic(join(f.root,'runs','canvas-ready-1.json'),f.preparation);
  assert.equal(verification.referenceRegistration.status,'REGISTRATION_REQUIRED');
  return {...f,inspect,readRunner,calls};
}

test('pending reference registration reaches the approved exact node once after atomic claim', async () => {
  const f=await unregisteredPreparedFixture();
  const runner=async (exe,args)=>{
    if(args.includes('--run')){
      f.calls.push(args);
      assert.equal((await readJson(join(f.root,'reviews','paid-1.json'))).consumedByRunId,'registration-integrated');
      assert.equal((await readJson(join(f.root,'runs','registration-integrated.json'))).status,'SUBMITTING');
      return {code:0,stdout:JSON.stringify({nodeKey:f.node.nodeKey,taskId:'registered-task',status:2})};
    }
    if(args[0]==='download'){
      const out=args[args.indexOf('--out')+1]; await mkdir(out,{recursive:true});await writeFile(join(out,'result.mp4'),'isolated-video');
      return {code:0,stdout:join(out,'result.mp4')+'\n'};
    }
    return f.readRunner(exe,args);
  };
  const result=await executeLibTvVideo(f.root,f.input,{inspect:f.inspect,runner,runId:'registration-integrated'});
  assert.equal(result.run.status,'SUCCESS');
  assert.deepEqual(f.calls.filter(args=>args.includes('--run')),[['node',f.node.nodeKey,'-p',projectUuid,'--run']]);
  assert.equal(f.calls.some(args=>args.includes('create')||args[0]==='upload'),false);
});

test('integrated registration network failure stays uncertain and cannot auto-retry', async () => {
  const f=await unregisteredPreparedFixture();
  const runner=async (exe,args)=>{
    if(args.includes('--run')){f.calls.push(args);return {code:1,stdout:'',stderr:'createThirdAsset: fetch failed ECONNRESET'};}
    return f.readRunner(exe,args);
  };
  await assert.rejects(executeLibTvVideo(f.root,f.input,{inspect:f.inspect,runner,runId:'registration-uncertain'}),/LibTV node failed/);
  const run=await readJson(join(f.root,'runs','registration-uncertain.json'));
  assert.equal(run.status,'UNCERTAIN');assert.equal(run.taskId,null);
  assert.equal((await readJson(join(f.root,'reviews','paid-1.json'))).consumedByRunId,run.id);
  const diagnostic=await readJson(join(f.root,run.cliFailureDiagnostic.path));
  assert.equal(diagnostic.failureClassification.category,'ASSET_REGISTRATION_NETWORK_FAILURE');
  await assert.rejects(executeLibTvVideo(f.root,f.input,{inspect:f.inspect,runner,runId:'must-not-retry'}));
  const fresh={...await readJson(join(f.root,'reviews','paid-1.json')),id:'paid-2',consumedByRunId:null,consumedAt:null};
  await writeJsonAtomic(join(f.root,'reviews','paid-2.json'),fresh);
  await assert.rejects(executeLibTvVideo(f.root,{...f.input,paidApprovalId:fresh.id},{inspect:f.inspect,runner,runId:'fresh-must-not-retry'}));
  assert.equal(f.calls.filter(args=>args.includes('--run')).length,1);
  assert.equal((await readJson(join(f.root,'runs','libtv-video-owner.json'))).status,'UNCERTAIN');
});

test('pending registration does not bypass exact reference byte checks', async () => {
  const f=await unregisteredPreparedFixture();
  await writeFile(join(f.root,'person.png'),'changed-person-reference');
  await assert.rejects(executeLibTvVideo(f.root,f.input,{inspect:f.inspect,runner:f.readRunner,runId:'changed-reference'}));
  assert.equal((await readJson(join(f.root,'reviews','paid-1.json'))).consumedByRunId,null);
  assert.equal(f.calls.some(args=>args.includes('--run')),false);
});

async function networkRecoveryFixture(fileNames) {
  const root = await mkdtemp(join(tmpdir(), 'libtv-network-recovery-'));
  await mkdir(join(root, 'runs'), { recursive: true });
  const { createHash } = await import('node:crypto');
  const paths = [];
  for (const fileName of fileNames) {
    const path = join(root, fileName);
    await writeFile(path, `${fileName}-bytes`);
    paths.push(path);
  }
  const names = fileNames.map((_, index) => `i${index + 1}-aaaaaaaaaa`);
  const sha1 = fileNames.map(fileName => createHash('sha1').update(`${fileName}-bytes`).digest('hex'));
  const mixedList = names.map((label, index) => ({ label, mediaType: 'image', nodeId: `node-i${index + 1}` }));
  const node = { nodeKey: 'prepared-recovery-node', data: { type: 'video', params: {
    model: 'Seedance 2.0 VIP', modeType: 'mixed2video', count: 1,
    prompt: names.map((_, index) => `{{Node node-i${index + 1}}} reference ${index + 1}.`).join(' '),
    settings: { ratio: '9:16', duration: 10, resolution: '480p', enableSound: 'on' }, mixedList
  } } };
  const inspect = async () => ({ fingerprint: libtvFingerprint(), input: {
    prompt: names.map((_, index) => `@图${index + 1} reference ${index + 1}.`).join(' '),
    duration: 10, ratio: '9:16', resolution: '480p', generateAudio: true,
    imageInputs: paths, videoInputs: [], audioInputs: []
  } });
  return { root, names, node, inspect,
    resource: index => ({ nodeKey: `node-i${index + 1}`, data: {
      name: names[index], type: 'image', url: [`https://example.invalid/${sha1[index]}.png`]
    } })
  };
}

const cliJson = value => ({ code: 0, stdout: JSON.stringify(value), stderr: '' });
const cliNetworkFailure = () => ({ code: 1, stdout: '', stderr: 'fetch failed: read ECONNRESET' });
const noCliResource = () => cliJson({ count: 0, matches: [] });

test('retries a safe node read, reuses prior image bytes and recovers an interrupted upload', async () => {
  const f = await networkRecoveryFixture(['a.png', 'b.png']);
  const calls = [];
  let firstImageReads = 0;
  let secondImageReads = 0;
  const runner = async (_exe, args) => {
    calls.push(args);
    if (args[0] === 'upload' && args[1] === f.names[1]) return cliNetworkFailure();
    if (args[0] === 'node' && args.includes('create')) return cliJson({ nodeKey: f.node.nodeKey });
    if (args[0] === 'node' && args[1] === f.node.nodeKey) return cliJson(f.node);
    if (args[0] === 'node' && args[1] === f.names[0]) {
      firstImageReads++;
      return firstImageReads === 1 ? cliNetworkFailure() : cliJson(f.resource(0));
    }
    if (args[0] === 'node' && args[1] === f.names[1]) {
      secondImageReads++;
      return secondImageReads === 1 ? noCliResource() : cliJson(f.resource(1));
    }
    throw new Error(`unexpected command: ${args.join(' ')}`);
  };
  const result = await prepareLibTvVideoCanvas(f.root, { segmentId: 'segment-001', model: 'Seedance 2.0 VIP', projectUuid, nodeName },
    { inspect: f.inspect, runner, runId: 'network-recovery-success', retryDelaysMs: [0, 0] });
  assert.equal(result.run.status, 'READY_FOR_USER_CANVAS_GENERATION');
  assert.equal(calls.filter(args => args[0] === 'upload').length, 1);
  assert.equal(calls.filter(args => args[0] === 'node' && args.includes('create')).length, 1);
  assert.equal(calls.some(args => args.includes('--run')), false);
  assert.equal(firstImageReads, 2);
  assert.deepEqual(result.run.verification.diffs, []);
  assert.ok(result.run.commands.some(command => command.recoveryDecision === 'reused_exact_name_type_and_sha1'));
  assert.ok(result.run.commands.some(command => command.recoveryDecision === 'recovered_exact_name_type_and_sha1'));
});

test('bounds image upload retries and preserves every failed attempt without creating a node', async () => {
  const f = await networkRecoveryFixture(['a.png']);
  const calls = [];
  const runner = async (_exe, args) => {
    calls.push(args);
    if (args[0] === 'upload') return cliNetworkFailure();
    if (args[0] === 'node' && args[1] === f.names[0]) return noCliResource();
    throw new Error(`must not create or run a node: ${args.join(' ')}`);
  };
  await assert.rejects(prepareLibTvVideoCanvas(f.root, { segmentId: 'segment-001', model: 'Seedance 2.0 VIP', projectUuid, nodeName },
    { inspect: f.inspect, runner, runId: 'network-retry-limit', retryDelaysMs: [0, 0] }), /LibTV upload failed/);
  assert.equal(calls.filter(args => args[0] === 'upload').length, 3);
  const run = await readJson(join(f.root, 'runs', 'network-retry-limit.json'));
  assert.equal(run.commands.filter(command => command.args[0] === 'upload' && command.exitCode === 1).length, 3);
  assert.equal(run.nodeKey, null);
  assert.equal(run.paidGenerationTriggered, false);
});

test('rejects a same-name resource with different bytes before uploading or creating', async () => {
  const f = await networkRecoveryFixture(['a.png']);
  const calls = [];
  const wrong = f.resource(0);
  wrong.data.url = [`https://example.invalid/${'0'.repeat(40)}.png`];
  const runner = async (_exe, args) => {
    calls.push(args);
    if (args[0] === 'node' && args[1] === f.names[0]) return cliJson(wrong);
    throw new Error('byte mismatch must stop before another mutation');
  };
  await assert.rejects(prepareLibTvVideoCanvas(f.root, { segmentId: 'segment-001', model: 'Seedance 2.0 VIP', projectUuid, nodeName },
    { inspect: f.inspect, runner, runId: 'network-byte-mismatch', retryDelaysMs: [0, 0] }), /bytes\/identity mismatch/);
  assert.equal(calls.length, 1);
  assert.equal(calls.some(args => args[0] === 'upload' || args.includes('create') || args.includes('--run')), false);
});

test('does not retry a non-network image upload rejection', async () => {
  const f = await networkRecoveryFixture(['a.png']);
  const calls = [];
  const runner = async (_exe, args) => {
    calls.push(args);
    if (args[0] === 'node') return noCliResource();
    return { code: 1, stdout: '', stderr: 'compliance rejected' };
  };
  await assert.rejects(prepareLibTvVideoCanvas(f.root, { segmentId: 'segment-001', model: 'Seedance 2.0 VIP', projectUuid, nodeName },
    { inspect: f.inspect, runner, runId: 'network-compliance-stop', retryDelaysMs: [0, 0] }), /LibTV upload failed/);
  assert.equal(calls.filter(args => args[0] === 'upload').length, 1);
  assert.equal(calls.some(args => args.includes('create') || args.includes('--run')), false);
});

test('retries model catalogue search after a network failure before the paid claim', async () => {
  const f = await preparedLiveFixture();
  const calls = [];
  let searches = 0;
  const runner = async (_exe, args) => {
    calls.push(args);
    if (args[0] === 'model') {
      searches++;
      return searches === 1 ? cliNetworkFailure()
        : cliJson({ nodeType: 'video', matches: [{ modelKey: args.at(-1), supportModality: 'video' }] });
    }
    if (args.at(-1) === '--run') return cliJson({ nodeKey: f.node.nodeKey, taskId: 'network-search-task', status: 2 });
    if (args[0] === 'download') {
      const out = args[args.indexOf('--out') + 1];
      await mkdir(out, { recursive: true });
      await writeFile(join(out, 'result.mp4'), 'isolated-video');
      return { code: 0, stdout: `${join(out, 'result.mp4')}\n`, stderr: '' };
    }
    return cliJson(f.node);
  };
  const result = await executeLibTvVideo(f.root, f.input,
    { inspect: f.inspect, runner, runId: 'model-search-network-recovery', retryDelaysMs: [0, 0] });
  assert.equal(result.run.status, 'SUCCESS');
  assert.equal(searches, 2);
  assert.equal(calls.filter(args => args.at(-1) === '--run').length, 1);
});

test('never retries a paid --run network failure', async () => {
  const f = await preparedLiveFixture();
  const calls = [];
  const runner = async (_exe, args) => {
    calls.push(args);
    if (args[0] === 'model') return cliJson({ nodeType: 'video', matches: [{ modelKey: args.at(-1), supportModality: 'video' }] });
    if (args.at(-1) === '--run') return cliNetworkFailure();
    return cliJson(f.node);
  };
  await assert.rejects(executeLibTvVideo(f.root, f.input,
    { inspect: f.inspect, runner, runId: 'paid-run-network-no-retry', retryDelaysMs: [0, 0] }), /LibTV node failed/);
  assert.equal(calls.filter(args => args.at(-1) === '--run').length, 1);
  assert.equal((await readJson(join(f.root, 'runs', 'paid-run-network-no-retry.json'))).status, 'UNCERTAIN');
  assert.equal((await readJson(join(f.root, 'runs', 'libtv-video-owner.json'))).status, 'UNCERTAIN');
});
