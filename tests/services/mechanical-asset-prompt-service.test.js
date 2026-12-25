import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

import { initializeProject } from '../../src/services/project-service.js';
import { registerArtifact } from '../../src/services/intake-service.js';
import { autoLockArtifact } from '../../src/services/review-service.js';
import {
  mechanicalAssetPromptInternals,
  prepareMechanicalAssetPromptPackage,
  prepareMechanicalLibTvCanvas
} from '../../src/services/mechanical-asset-prompt-service.js';
import { readJson } from '../../src/storage/json-store.js';
import {
  executeThirdPartyPromptAudit,
  persistThirdPartyPromptAuditApproval,
  prepareThirdPartyPromptAudit
} from '../../src/services/third-party-prompt-audit-service.js';

const routeDecision = {
  policyVersion: 'ingress-route-v1',
  harnessRequired: true,
  reason: 'video_input_and_creation_intent',
  inputTypes: ['video', 'image'],
  sourceVideoIds: ['source-video-001'],
  assetInputIds: ['product-001'],
  referenceRoleStatus: 'authority',
  executionClass: 'mechanical_asset_prompt'
};

const auditModel = 'claude-ocx-anthropic--claude-opus-4-8';
const auditExecutionPolicy = {
  costEvidenceRequired: 'actual_billed_usd', maxTurns: 1, maxInputTokensPerTurn: 1000, maxOutputTokensPerTurn: 1000,
  requiredExecutorCapabilities: ['max_output_tokens', 'max_turns'],
  pricing: { unit: 'USD_per_million_tokens', inputUsdPerMillion: 5, outputUsdPerMillion: 25, source: 'test-price', verifiedAt: '2026-09-08T00:00:00Z' },
  worstCaseUsd: 0.03
};

function thirdPartyPassAdapter() {
  return {
    preflight: async () => ({ checkedWithoutModelCall: true, capabilities: { max_turns: true, max_output_tokens: true } }),
    audit: async ({ sessionId, requiredCoverage }) => ({
      sessionId, model: auditModel, cleanZeroContext: true, costUsd: 0.01,
      costEvidence: { classification: 'actual_billed_usd', actualBilledUsd: 0.01 },
      usage: { input_tokens: 10, output_tokens: 10 },
      report: {
        decision: 'PASS', summary: 'The exact compiled prompt is clean.',
        coverage: requiredCoverage.map(category => ({ category, status: 'PASS', evidence: 'checked exact rendered prompt' })),
        findings: []
      }
    })
  };
}

async function approveAllMechanicalPromptAudits(root) {
  const state = await readJson(join(root, 'project-state.json'));
  const artifact = state.artifacts
    .filter(item => item.type === 'execution_package' && item.executionClass === 'mechanical_asset_prompt' && item.status === 'locked')
    .sort((left, right) => right.revision - left.revision || right.id.localeCompare(left.id))[0];
  const packageValue = await readJson(join(root, artifact.path));
  for (const [index, segment] of packageValue.segments.entries()) {
    const prepared = await prepareThirdPartyPromptAudit(root, segment.id);
    const approval = {
      id: `mechanical-prompt-audit-approval-${String(index + 1).padStart(3, '0')}`,
      kind: 'third_party_prompt_audit_approval_v1', actor: 'human', decision: 'approved',
      projectId: state.projectId, segmentId: segment.id, model: auditModel, maxCalls: 1,
      budget: { unit: 'USD', perCallLimit: 0.05, totalLimit: 0.05 }, executionPolicy: auditExecutionPolicy,
      permissions: { readOnly: true, automaticRetries: false, imageGeneration: false, videoGeneration: false, externalMessages: false },
      binding: prepared.binding, approvedAt: '2026-09-08T00:00:00Z'
    };
    await persistThirdPartyPromptAuditApproval(root, approval);
    await executeThirdPartyPromptAudit(root, { approvalId: approval.id }, {
      adapter: thirdPartyPassAdapter(), runId: `mechanical-prompt-audit-run-${String(index + 1).padStart(3, '0')}`
    });
  }
}

async function fixture() {
  const root = await mkdtemp(join(tmpdir(), 'mechanical-package-'));
  await initializeProject(root, { projectId: 'MECHANICAL-1', routeDecision });
  await mkdir(join(root, 'assets', 'project'), { recursive: true });
  await writeFile(join(root, 'brief', 'source.mp4'), 'source-video');
  await writeFile(join(root, 'assets', 'project', 'product.png'), 'product-image');
  await registerArtifact(root, {
    id: 'source-video-001', type: 'reference_video', revision: 1, status: 'draft', path: 'brief/source.mp4'
  });
  await autoLockArtifact(root, 'source-video-001', 'source input checksum verified');
  await registerArtifact(root, {
    id: 'product-001', type: 'project_asset', assetType: 'product_reference',
    mediaKind: 'image', revision: 1, status: 'draft', path: 'assets/project/product.png'
  });
  await autoLockArtifact(root, 'product-001', 'mechanical product input checksum verified', {
    delegatedByExecutionClass: 'mechanical_asset_prompt'
  });
  return root;
}

async function faceFixture() {
  const root = await mkdtemp(join(tmpdir(), 'mechanical-face-package-'));
  const faceRoute = { ...routeDecision, assetInputIds: ['face-001'] };
  await initializeProject(root, { projectId: 'MECHANICAL-FACE-1', routeDecision: faceRoute });
  await mkdir(join(root, 'assets', 'project'), { recursive: true });
  await writeFile(join(root, 'brief', 'source.mp4'), 'source-video');
  await writeFile(join(root, 'assets', 'project', 'face.png'), 'face-image');
  await registerArtifact(root, {
    id: 'source-video-001', type: 'reference_video', revision: 1, status: 'draft', path: 'brief/source.mp4'
  });
  await autoLockArtifact(root, 'source-video-001', 'source input checksum verified');
  await registerArtifact(root, {
    id: 'face-001', type: 'project_asset', assetType: 'character_identity_single_view',
    characterId: 'replacement-face-subject', visualContractVersion: 1,
    mediaKind: 'image', revision: 1, status: 'draft', path: 'assets/project/face.png'
  });
  await autoLockArtifact(root, 'face-001', 'mechanical face input checksum verified', {
    delegatedByExecutionClass: 'mechanical_asset_prompt'
  });
  return root;
}

async function multiSourceFaceFixture() {
  const root = await mkdtemp(join(tmpdir(), 'mechanical-multi-face-package-'));
  const faceRoute = {
    ...routeDecision,
    sourceVideoIds: ['source-video-001', 'source-video-002'],
    assetInputIds: ['face-001']
  };
  await initializeProject(root, { projectId: 'MECHANICAL-MULTI-FACE-1', routeDecision: faceRoute });
  await mkdir(join(root, 'assets', 'project'), { recursive: true });
  await writeFile(join(root, 'brief', 'source-001.mp4'), 'source-video-001');
  await writeFile(join(root, 'brief', 'source-002.mp4'), 'source-video-002');
  await writeFile(join(root, 'assets', 'project', 'face.png'), 'face-image');
  for (const id of ['001', '002']) {
    await registerArtifact(root, {
      id: `source-video-${id}`, type: 'reference_video', revision: 1, status: 'draft', path: `brief/source-${id}.mp4`
    });
    await autoLockArtifact(root, `source-video-${id}`, 'source input checksum verified');
  }
  await registerArtifact(root, {
    id: 'face-001', type: 'project_asset', assetType: 'character_identity_single_view',
    characterId: 'replacement-face-subject', visualContractVersion: 1,
    mediaKind: 'image', revision: 1, status: 'draft', path: 'assets/project/face.png'
  });
  await autoLockArtifact(root, 'face-001', 'mechanical face input checksum verified', {
    delegatedByExecutionClass: 'mechanical_asset_prompt'
  });
  return root;
}

async function faceAndProductFixture() {
  const root = await mkdtemp(join(tmpdir(), 'mechanical-face-product-package-'));
  const combinedRoute = { ...routeDecision, assetInputIds: ['face-001', 'product-001'] };
  await initializeProject(root, { projectId: 'MECHANICAL-FACE-PRODUCT-1', routeDecision: combinedRoute });
  await mkdir(join(root, 'assets', 'project'), { recursive: true });
  await writeFile(join(root, 'brief', 'source.mp4'), 'source-video');
  await writeFile(join(root, 'assets', 'project', 'face.png'), 'face-image');
  await writeFile(join(root, 'assets', 'project', 'product.png'), 'product-image');
  await registerArtifact(root, { id: 'source-video-001', type: 'reference_video', revision: 1, status: 'draft', path: 'brief/source.mp4' });
  await autoLockArtifact(root, 'source-video-001', 'source input checksum verified');
  for (const [id, assetType, path] of [['face-001', 'character_identity_single_view', 'assets/project/face.png'], ['product-001', 'product_reference', 'assets/project/product.png']]) {
    await registerArtifact(root, {
      id, type: 'project_asset', assetType, mediaKind: 'image', revision: 1, status: 'draft', path,
      ...(assetType === 'character_identity_single_view' ? { characterId: 'replacement-face-subject', visualContractVersion: 1 } : {})
    });
    await autoLockArtifact(root, id, 'mechanical input checksum verified', { delegatedByExecutionClass: 'mechanical_asset_prompt' });
  }
  return root;
}

function localRunner(calls) {
  return async (executable, args) => {
    calls.push({ executable, args: [...args] });
    if (executable === 'ffprobe' && args.includes('format=duration:stream=codec_type')) {
      const clip = await readFile(args.at(-1), 'utf8');
      const duration = Number(clip.split(':').at(-1));
      return { code: 0, stdout: JSON.stringify({ format: { duration }, streams: [{ codec_type: 'video' }, { codec_type: 'audio' }] }), stderr: '' };
    }
    if (executable === 'ffprobe') return { code: 0, stdout: '190.8\n', stderr: '' };
    if (executable === 'ffmpeg') {
      await writeFile(args.at(-1), `clip:${args[args.indexOf('-ss') + 1]}:${args[args.indexOf('-t') + 1]}`);
      return { code: 0, stdout: '', stderr: '' };
    }
    throw new Error(`unexpected executable ${executable}`);
  };
}

test('mechanical package deterministically creates 13 clips and media-bound prompts without generation', async () => {
  const root = await fixture();
  const calls = [];
  const result = await prepareMechanicalAssetPromptPackage(root, { runner: localRunner(calls) });
  assert.equal(result.reused, false);
  assert.equal(result.package.effectiveDurationSec, 190);
  assert.equal(result.package.segmentCount, 13);
  assert.deepEqual(result.package.segments.map(item => item.durationSec), [...Array(12).fill(15), 10]);
  assert.equal(result.package.assistantMaySubmitPaidGeneration, false);
  assert.equal(result.package.segments.every(item => item.generationSettings.enableSound === 'on'), true);
  assert.equal(result.package.segments.every(item => item.clip.hasAudio && item.clip.verifiedDurationSec === item.durationSec), true);
  assert.equal(calls.filter(item => item.executable === 'ffmpeg').length, 13);
  assert.equal(calls.filter(item => item.executable === 'ffprobe').length, 14);
  const executionPrompt = await readFile(join(root, result.package.segments[0].executionPrompt.path), 'utf8');
  assert.match(executionPrompt, /@视频1/);
  assert.match(executionPrompt, /@图1/);
  assert.doesNotMatch(executionPrompt, /@素材\[/);
  assert.match(executionPrompt, /只做一项修改/);
  const again = await prepareMechanicalAssetPromptPackage(root, { runner: localRunner([]) });
  assert.equal(again.reused, true);
});

test('mechanical windows cover the requested duration without sub-4-second fragments', () => {
  for (let total = 4; total <= 30; total += 1) {
    for (let segment = 4; segment <= 15; segment += 1) {
      const windows = mechanicalAssetPromptInternals.buildWindows(total, segment);
      assert.equal(windows[0].startSec, 0, `${total}/${segment} starts at zero`);
      assert.equal(windows.at(-1).endSec, total, `${total}/${segment} covers the end`);
      assert.equal(windows.every(item => item.durationSec >= 4 && item.durationSec <= 15), true, `${total}/${segment} durations are valid`);
      for (let index = 1; index < windows.length; index += 1) {
        assert.equal(windows[index - 1].endSec, windows[index].startSec, `${total}/${segment} has no gaps or overlaps`);
      }
    }
  }
});

test('mechanical face package uses the whole replacement identity and preserves a fractional scene-cut boundary', async () => {
  const root = await faceFixture();
  const result = await prepareMechanicalAssetPromptPackage(root, {
    maxDurationSec: 10.933,
    runner: localRunner([])
  });
  assert.equal(result.package.effectiveDurationSec, 10.933);
  assert.equal(result.package.segmentCount, 1);
  assert.equal(result.package.segments[0].durationSec, 10.933);
  assert.equal(result.package.segments[0].generationSettings.duration, 11);
  assert.equal(result.package.replacementAsset.assetType, 'character_identity_single_view');
  const executionPrompt = await readFile(join(root, result.package.segments[0].executionPrompt.path), 'utf8');
  assert.match(executionPrompt, /整张人脸身份/);
  assert.match(executionPrompt, /不得只参考眉眼/);
  assert.match(executionPrompt, /不是把两张脸融合/);
  assert.match(executionPrompt, /保留原片已有的字幕/);
});

test('mechanical face package can add an image-grounded text anchor without creating a second identity owner', async () => {
  const root = await faceFixture();
  const description = '脸部整体是偏窄的柔和鹅蛋脸，下颌线自然内收，眼睛是中等大小的杏仁眼。';
  const result = await prepareMechanicalAssetPromptPackage(root, {
    maxDurationSec: 9.833,
    faceIdentityDescription: description,
    runner: localRunner([])
  });
  assert.equal(result.package.faceIdentityDescription, description);
  assert.equal(result.package.faceIdentityDescriptionRole, 'image-grounded-readable-feature-anchor_not_an_independent_identity_source');
  assert.equal(result.package.promptMethod, 'seedance2-prompt/face_identity_replacement_with_text_anchor_v2');
  const executionPrompt = await readFile(join(root, result.package.segments[0].executionPrompt.path), 'utf8');
  assert.match(executionPrompt, /不是第二个身份来源/);
  assert.match(executionPrompt, /始终以 @图1 为准/);
  assert.match(executionPrompt, /柔和鹅蛋脸/);
});

test('mechanical face-and-product package carries the image-grounded face and concrete living-performance contract', async () => {
  const root = await faceAndProductFixture();
  const description = '柔和偏长鹅蛋脸，黑色偏分发髻，平直自然眉，深棕杏仁眼，顺直鼻梁，低饱和豆沙唇，保留自然肤质。';
  const result = await prepareMechanicalAssetPromptPackage(root, {
    maxDurationSec: 9.833,
    faceIdentityDescription: description,
    sourceFaceIdentityScrubbed: true,
    sourceProductIdentityScrubbed: true,
    faceReplacementScope: 'primary_presenter_only',
    runner: localRunner([])
  });
  assert.equal(result.package.promptMethod, 'seedance2-prompt/face_and_product_replacement_with_identity_and_performance_v2');
  const executionPrompt = await readFile(join(root, result.package.segments[0].executionPrompt.path), 'utf8');
  assert.match(executionPrompt, /柔和偏长鹅蛋脸/);
  assert.match(executionPrompt, /不是对镜头摆表情/);
  assert.match(executionPrompt, /只有嘴巴在动/);
  assert.match(executionPrompt, /每次表情变化都要有进入/);
  assert.match(executionPrompt, /第二位女性及任何非主讲人均不是换脸目标/);
});

test('mechanical package locks a segment-specific repair addendum into only the specified execution prompt', async () => {
  const root = await faceAndProductFixture();
  const result = await prepareMechanicalAssetPromptPackage(root, {
    maxDurationSec: 19.833,
    segmentDurationSec: 15,
    segmentPromptAddenda: {
      'segment-002': '本段修订：只换脸部像素，原头部外轮廓、发型和头肩比例保持不变。'
    },
    runner: localRunner([])
  });
  assert.equal(result.package.segmentPromptAddenda['segment-002'], '本段修订：只换脸部像素，原头部外轮廓、发型和头肩比例保持不变。');
  const first = await readFile(join(root, result.package.segments[0].executionPrompt.path), 'utf8');
  const second = await readFile(join(root, result.package.segments[1].executionPrompt.path), 'utf8');
  assert.doesNotMatch(first, /只换脸部像素/);
  assert.match(second, /只换脸部像素/);
});

test('mechanical face package preserves multiple presegmented sources and locked 480p vertical defaults', async () => {
  const root = await multiSourceFaceFixture();
  const calls = [];
  const runner = async (executable, args) => {
    calls.push({ executable, args: [...args] });
    assert.equal(executable, 'ffprobe');
    const source = args.at(-1);
    const duration = source.endsWith('source-001.mp4') ? 10.5 : 12.5;
    if (args.includes('format=duration:stream=codec_type')) {
      return { code: 0, stdout: JSON.stringify({ format: { duration }, streams: [{ codec_type: 'video' }, { codec_type: 'audio' }] }), stderr: '' };
    }
    return { code: 0, stdout: `${duration}\n`, stderr: '' };
  };
  const result = await prepareMechanicalAssetPromptPackage(root, { runner, sourceFaceIdentityScrubbed: true });
  assert.equal(result.package.segmentCount, 2);
  assert.equal(result.package.effectiveDurationSec, 23);
  assert.deepEqual(result.package.sourceVideos.map(item => item.id), ['source-video-001', 'source-video-002']);
  assert.deepEqual(result.package.segments.map(item => item.clip.id), ['source-video-001', 'source-video-002']);
  assert.equal(result.package.segments.every(item => item.generationSettings.model === 'Seedance 2.0 VIP'), true);
  assert.equal(result.package.segments.every(item => item.generationSettings.resolution === '480p'), true);
  assert.equal(result.package.segments.every(item => item.generationSettings.ratio === '9:16'), true);
  assert.equal(result.package.segments.every(item => item.generationSettings.enableSound === 'on'), true);
  assert.equal(calls.some(call => call.executable === 'ffmpeg'), false);
  const executionPrompt = await readFile(join(root, result.package.segments[0].executionPrompt.path), 'utf8');
  assert.match(executionPrompt, /只为清除旧人物身份而做的输入预处理/);
  assert.match(executionPrompt, /不得保留模糊、马赛克、空白脸/);
  assert.match(executionPrompt, /依据原有声音、粗略头姿和说话节奏重建自然同步的新人脸表演/);
  assert.match(executionPrompt, /嘴唇、面颊与下颌随发音自然联动/);
  assert.match(executionPrompt, /不复制已被模糊的旧五官轨迹/);
  assert.doesNotMatch(executionPrompt, /每 2 至 5 秒|任何一秒至少|全段不超过 1 至 2 次/);
  assert.match(executionPrompt, /允许人物在消化信息、压住反应或维持立场时短暂主动静止/);
});

function libTvRunner(calls) {
  const nodes = new Map();
  let sequence = 0;
  return async (executable, args) => {
    assert.equal(executable, 'libtv');
    calls.push([...args]);
    assert.equal(args.includes('--run'), false);
    if (args[0] === 'upload') {
      const name = args[1];
      const type = args[args.indexOf('-t') + 1];
      const value = { nodeKey: `upload-${++sequence}`, data: { name, type } };
      nodes.set(name, value); nodes.set(value.nodeKey, value);
      return { code: 0, stdout: JSON.stringify(value), stderr: '' };
    }
    if (args[0] === 'node' && args[1] === 'create') {
      const name = args[2];
      const prompt = args[args.indexOf('--prompt') + 1];
      const settings = Object.fromEntries(args.filter(item => item.includes('=')).map(item => item.split(/=(.*)/s).slice(0, 2)));
      const leftKeys = args.flatMap((item, index) => item === '--left' ? [args[index + 1]] : []);
      const value = {
        nodeKey: `video-${++sequence}`, name,
        data: { params: {
          prompt, model: settings.model, modeType: settings.modeType, count: Number(settings.count),
          settings: {
            ratio: settings.ratio, resolution: settings.resolution, duration: Number(settings.duration),
            enableSound: settings.enableSound, search_enabled: Number(settings.search_enabled)
          },
          mixedList: leftKeys.map((nodeId, index) => ({ nodeId, label: `input-${index + 1}`, mediaType: index === 0 ? 'video' : 'image' }))
        } }
      };
      nodes.set(name, value); nodes.set(value.nodeKey, value);
      return { code: 0, stdout: JSON.stringify(value), stderr: '' };
    }
    if (args[0] === 'node') {
      const value = nodes.get(args[1]);
      return value
        ? { code: 0, stdout: JSON.stringify(value), stderr: '' }
        : { code: 1, stdout: '', stderr: 'node not found' };
    }
    throw new Error(`unexpected LibTV args: ${args.join(' ')}`);
  };
}

test('LibTV preparation uploads, binds and reads back every segment but never runs generation', async () => {
  const root = await fixture();
  await prepareMechanicalAssetPromptPackage(root, { runner: localRunner([]) });
  await approveAllMechanicalPromptAudits(root);
  const calls = [];
  const runner = libTvRunner(calls);
  const projectUuid = 'a'.repeat(32);
  const result = await prepareMechanicalLibTvCanvas(root, { projectUuid, runner });
  assert.equal(result.status, 'READY_FOR_USER_CANVAS_GENERATION');
  assert.equal(result.nodes.length, 13);
  assert.equal(result.paidGenerationTriggered, false);
  assert.equal(result.assistantMaySubmitPaidGeneration, false);
  assert.equal(calls.filter(args => args[0] === 'node' && args[1] === 'create').length, 13);
  const state = await readJson(join(root, 'project-state.json'));
  assert.equal(state.mechanicalCanvas.packageArtifactId, result.packageArtifactId);
  const callCount = calls.length;
  const reused = await prepareMechanicalLibTvCanvas(root, { projectUuid, runner });
  assert.equal(reused.reused, true);
  assert.ok(calls.length > callCount, 'cached local state must still be verified against live LibTV nodes');
});

test('LibTV canvas reuses locked media when only generator settings change', async () => {
  const root = await fixture();
  await prepareMechanicalAssetPromptPackage(root, { runner: localRunner([]) });
  await approveAllMechanicalPromptAudits(root);
  const projectUuid = 'c'.repeat(32);
  await prepareMechanicalLibTvCanvas(root, { projectUuid, runner: libTvRunner([]) });

  const state = await readJson(join(root, 'project-state.json'));
  const priorArtifact = state.artifacts
    .filter(item => item.type === 'execution_package' && item.executionClass === 'mechanical_asset_prompt' && item.status === 'locked')
    .sort((left, right) => right.revision - left.revision || right.id.localeCompare(left.id))[0];
  const revisedPackage = structuredClone(await readJson(join(root, priorArtifact.path)));
  for (const segment of revisedPackage.segments) {
    segment.generationSettings.model = 'Seedance 2.0 Mini';
    segment.generationSettings.enableSound = 'on';
  }

  const reusable = await mechanicalAssetPromptInternals.compatiblePriorMechanicalCanvas(root, state, projectUuid, revisedPackage);
  assert.equal(reusable?.projectUuid, projectUuid);
  assert.equal(reusable?.nodes.length, revisedPackage.segments.length);

  revisedPackage.segments[0].clip.sha256 = 'changed-control-clip';
  const incompatible = await mechanicalAssetPromptInternals.compatiblePriorMechanicalCanvas(root, state, projectUuid, revisedPackage);
  assert.equal(incompatible, null);
});

test('mechanical LibTV preparation fails before any upload when exact third-party prompt audits are missing', async () => {
  const root = await fixture();
  await prepareMechanicalAssetPromptPackage(root, { runner: localRunner([]) });
  const calls = [];
  await assert.rejects(prepareMechanicalLibTvCanvas(root, {
    projectUuid: 'b'.repeat(32),
    runner: async (_command, args) => { calls.push(args); return { code: 0, stdout: '{}', stderr: '' }; }
  }), /isolated third-party prompt audit PASS is required/);
  assert.equal(calls.length, 0);
});

test('LibTV preparation rejects stale product bindings and disabled sound on readback', async () => {
  for (const mutate of [
    params => { params.mixedList[1].nodeId = 'stale-product-node'; },
    params => { params.settings.enableSound = 'off'; },
    params => { params.mixedList.push({ ...params.mixedList[0] }); }
  ]) {
    const root = await fixture();
    await prepareMechanicalAssetPromptPackage(root, { runner: localRunner([]) });
    await approveAllMechanicalPromptAudits(root);
    const baseRunner = libTvRunner([]);
    const runner = async (command, args) => {
      const result = await baseRunner(command, args);
      if (result.code === 0 && args[0] === 'node' && args[1] !== 'create') {
        const value = JSON.parse(result.stdout);
        if (value?.data?.params?.prompt) {
          mutate(value.data.params);
          return { ...result, stdout: JSON.stringify(value) };
        }
      }
      return result;
    };
    await assert.rejects(
      prepareMechanicalLibTvCanvas(root, { projectUuid: 'e'.repeat(32), runner }),
      /LibTV readback mismatch/
    );
  }
});

test('LibTV preparation stops immediately on authentication or project access failure', async () => {
  const root = await fixture();
  await prepareMechanicalAssetPromptPackage(root, { runner: localRunner([]) });
  await approveAllMechanicalPromptAudits(root);
  const calls = [];
  const runner = async (command, args) => {
    calls.push([command, ...args]);
    return { code: 1, stdout: '', stderr: '401 unauthorized for project' };
  };
  await assert.rejects(
    prepareMechanicalLibTvCanvas(root, { projectUuid: 'd'.repeat(32), runner }),
    /authentication or project access failed/
  );
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].slice(0, 2), ['libtv', 'node']);
});


test('an audio-free mechanical source is rejected instead of planning a post-generation original-audio mux', async () => {
  const root = await faceFixture();
  await writeFile(join(root, 'brief/original.wav'), 'locked original audio');
  await registerArtifact(root, { id: 'original-audio', type: 'project_asset', assetType: 'timing_audio_reference', sourceVideoId: 'source-video-001', mediaKind: 'audio', path: 'brief/original.wav', revision: 1, status: 'draft' });
  await autoLockArtifact(root, 'original-audio', 'mechanical input checksum verified', { delegatedByExecutionClass: 'mechanical_asset_prompt' });
  const baseRunner = localRunner([]);
  const runner = async (exe, args) => exe === 'ffprobe' && args.at(-1).endsWith('source.mp4')
    ? { code: 0, stdout: args.includes('json') ? JSON.stringify({ format: { duration: 10 }, streams: [{ codec_type: 'video' }] }) : '10\n', stderr: '' }
    : baseRunner(exe, args);
  await assert.rejects(
    prepareMechanicalAssetPromptPackage(root, { runner, maxDurationSec: 10, sourceFaceIdentityScrubbed: true }),
    /该策略已被用户禁止.*has no audio stream/
  );
});

const textOnlyFaceSpec = '新面孔的统一基调：画面中所有女性都是约35岁的中国女性，端庄、温和、自然。\n每个人的样貌必须互不相同：同一画面中的女性不得共用同一张脸。';

async function textOnlyFaceFixture() {
  const root = await mkdtemp(join(tmpdir(), 'mechanical-text-face-package-'));
  const textRoute = {
    ...routeDecision,
    inputTypes: ['video'],
    assetInputIds: [],
    mechanicalReplacementMode: 'text_only_face'
  };
  await initializeProject(root, { projectId: 'MECHANICAL-TEXT-FACE-1', routeDecision: textRoute });
  await writeFile(join(root, 'brief', 'source.mp4'), 'source-video');
  await registerArtifact(root, {
    id: 'source-video-001', type: 'reference_video', revision: 1, status: 'draft', path: 'brief/source.mp4'
  });
  await autoLockArtifact(root, 'source-video-001', 'source input checksum verified');
  return root;
}

test('text-only face package makes the written spec the sole identity source and binds no image', async () => {
  const root = await textOnlyFaceFixture();
  const result = await prepareMechanicalAssetPromptPackage(root, {
    maxDurationSec: 14.866667,
    sourceFaceIdentityScrubbed: true,
    textFaceIdentitySpec: textOnlyFaceSpec,
    runner: localRunner([])
  });
  assert.equal(result.package.promptMethod, 'seedance2-prompt/text_only_face_identity_replacement_v1');
  assert.equal(result.package.faceIdentityMode, 'text_only');
  assert.equal(result.package.textFaceIdentitySpec, textOnlyFaceSpec.replace(/\s+/g, ' '));
  assert.deepEqual(result.package.replacementAssets, []);
  assert.equal(result.package.segments.length, 1);
  assert.equal(result.package.segments[0].generationSettings.duration, 15);
  assert.equal(result.package.segments[0].generationSettings.resolution, '480p');
  assert.equal(result.package.assistantMaySubmitPaidGeneration, false);
  assert.equal(result.artifact.status, 'locked');
  assert.deepEqual(result.artifact.replacementAssetIds, []);
  const executionPrompt = await readFile(join(root, result.package.segments[0].executionPrompt.path), 'utf8');
  assert.match(executionPrompt, /@视频1/);
  assert.doesNotMatch(executionPrompt, /@图\d/);
  assert.doesNotMatch(executionPrompt, /参考图|本段提示词/);
  assert.match(executionPrompt, /约35岁的中国女性/);
  assert.match(executionPrompt, /互不相同/);
  assert.match(executionPrompt, /大面积头部模糊/);
  assert.doesNotMatch(executionPrompt, /预处理/);
  const again = await prepareMechanicalAssetPromptPackage(root, {
    maxDurationSec: 14.866667,
    sourceFaceIdentityScrubbed: true,
    textFaceIdentitySpec: textOnlyFaceSpec,
    runner: localRunner([])
  });
  assert.equal(again.reused, true);
});

test('text-only face package refuses a missing spec, unscrubbed source heads, or an image-grounded description', async () => {
  const root = await textOnlyFaceFixture();
  await assert.rejects(prepareMechanicalAssetPromptPackage(root, {
    sourceFaceIdentityScrubbed: true, runner: localRunner([])
  }), /requires a textFaceIdentitySpec/);
  await assert.rejects(prepareMechanicalAssetPromptPackage(root, {
    textFaceIdentitySpec: textOnlyFaceSpec, runner: localRunner([])
  }), /requires sourceFaceIdentityScrubbed/);
  await assert.rejects(prepareMechanicalAssetPromptPackage(root, {
    sourceFaceIdentityScrubbed: true, textFaceIdentitySpec: textOnlyFaceSpec,
    faceIdentityDescription: '杏仁眼', runner: localRunner([])
  }), /use textFaceIdentitySpec/);
  await assert.rejects(prepareMechanicalAssetPromptPackage(root, {
    sourceFaceIdentityScrubbed: true, textFaceIdentitySpec: 'x'.repeat(4001), runner: localRunner([])
  }), /at most 4000 characters/);
});

test('image-backed mechanical routes reject a text-only identity spec', async () => {
  const root = await faceFixture();
  await assert.rejects(prepareMechanicalAssetPromptPackage(root, {
    sourceFaceIdentityScrubbed: true, textFaceIdentitySpec: textOnlyFaceSpec, runner: localRunner([])
  }), /only valid for a text_only_face mechanical route/);
});

test('text-only face LibTV canvas uploads only the control video and binds a single media input', async () => {
  const root = await textOnlyFaceFixture();
  await prepareMechanicalAssetPromptPackage(root, {
    maxDurationSec: 14.866667,
    sourceFaceIdentityScrubbed: true,
    textFaceIdentitySpec: textOnlyFaceSpec,
    runner: localRunner([])
  });
  await approveAllMechanicalPromptAudits(root);
  const calls = [];
  const runner = libTvRunner(calls);
  const projectUuid = 'b'.repeat(32);
  const result = await prepareMechanicalLibTvCanvas(root, { projectUuid, runner });
  assert.equal(result.status, 'READY_FOR_USER_CANVAS_GENERATION');
  assert.equal(result.paidGenerationTriggered, false);
  assert.deepEqual(result.nodes[0].replacementNodes, []);
  assert.match(result.nodes[0].generatorNode.name, /replace-face-text$/);
  const uploads = calls.filter(args => args[0] === 'upload');
  assert.deepEqual(uploads.map(args => args[args.indexOf('-t') + 1]), ['video']);
  const create = calls.find(args => args[0] === 'node' && args[1] === 'create');
  assert.equal(create.filter(item => item === '--left').length, 1);
  const prompt = create[create.indexOf('--prompt') + 1];
  assert.doesNotMatch(prompt, /@(?:图|视频)\d/);
  assert.match(prompt, /\{\{Node upload-\d+\}\}/);
  const reused = await prepareMechanicalLibTvCanvas(root, { projectUuid, runner });
  assert.equal(reused.reused, true);
});
