import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readFile, rm, symlink } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

import {
  buildMaterialShadowRequest,
  buildHarnessPreflightShadowRequest,
  buildSkillRouteShadowRequest,
  estimateTypeSafeCostUsd,
  runTypeSafeShadow
} from '../../src/services/typesafe-shadow-service.js';
import { runTypeSafeShadowCommand } from '../../src/commands/typesafe-shadow.js';

import { NO_SYMLINK } from '../helpers/platform.js';
const materialInput = {
  item: {
    title: '新型塑形衣创意',
    summary: '展示七档调节扣，附原始视频和发布时间。',
    claims: [{ id: 'adjustment', text: '视频展示七档调节动作。', evidenceRefs: ['video'] }],
    evidence: [{ id: 'video', type: 'source_video', sourceLocator: '00:02-00:05', observation: '画面显示手把扣位从第三档移动到第六档。' }]
  },
  policy: { topic: '内衣塑形短视频创意', audience: '千川素材研究' },
  existingItems: [{ title: '旧素材', summary: '普通无痕内衣展示' }]
};

function validAnswers(request) {
  return Object.fromEntries(Object.entries(request.questions).map(([id, question]) => {
    if (question.type === 'noul') return [id, { type: 'noul', noul: 0.5 }];
    if (question.type === 'choice') {
      const choices = Object.keys(question.criteria);
      return [id, { type: 'choice', choice: choices[0], confidence: 1, probabilities: Object.fromEntries(choices.map((choice, index) => [choice, index === 0 ? 1 : 0])) }];
    }
    return [id, {
      type: 'score', score: 0, confidence: 1,
      legend: Object.fromEntries(question.criteria.map((criterion, index) => [index, criterion])),
      probabilities: Object.fromEntries(question.criteria.map((_, index) => [index, index === 0 ? 1 : 0]))
    }];
  }));
}

test('material request decomposes relevance, novelty, duplicate, and claim-level evidence judgments', () => {
  const request = buildMaterialShadowRequest(materialInput);
  assert.equal(request.shadowOnly, true);
  assert.equal(request.automaticAction, 'none');
  assert.deepEqual(Object.keys(request.questions), ['topic_fit', 'novelty', 'likely_duplicate', 'claim_adjustment_supported']);
  assert.equal(request.questions.topic_fit.type, 'score');
  assert.equal(request.questions.likely_duplicate.type, 'noul');
});

test('harness preflight stays semantic and explicitly avoids platform proof', () => {
  const request = buildHarnessPreflightShadowRequest({
    route: 'faithful_remake',
    lockedRequirements: ['保留原音频', '不得修改 B-roll'],
    requiredMediaRoles: [{ id: 'source_video', description: '原视频控制' }],
    prompt: '保留原音频与 B-roll，只重建 A-roll 主角身份。',
    mediaBindings: [{ role: 'source_video', assetId: 'source-1' }],
    claimedStatus: '画布已准备，尚未生成'
  });
  assert.match(request.questions.binding_source_video_complete.instructions, /do not claim that a file exists or was uploaded/);
  assert.equal(request.questions.requirement_01_preserved.type, 'noul');
  assert.equal(request.questions.requirement_02_preserved.type, 'noul');
  assert.equal(request.questions.unsupported_completion_claim.type, 'noul');
});

test('skill routing has an explicit none option and rejects unsafe or duplicate names', () => {
  const request = buildSkillRouteShadowRequest({
    request: '把蝉妈妈素材整理成日报',
    roster: [
      { name: 'qianchuan-material-research', description: '研究千川广告素材' },
      { name: 'lark-doc', description: '编辑飞书文档' }
    ]
  });
  assert.equal(request.questions.selected_skill.criteria.none.includes('No listed skill'), true);
  assert.throws(() => buildSkillRouteShadowRequest({ request: 'x', roster: [
    { name: 'same', description: 'a' }, { name: 'same', description: 'b' }
  ] }), /unique/);
  for (const name of ['none', '__proto__', 'constructor', 'prototype']) {
    assert.throws(() => buildSkillRouteShadowRequest({ request: 'x', roster: [{ name, description: 'reserved' }] }), /non-reserved/);
  }
});

test('live runner sends the credential only in the header and returns a non-authorizing report', async () => {
  let captured;
  const request = buildMaterialShadowRequest(materialInput);
  const result = await runTypeSafeShadow({
    request,
    apiKey: 'secret-test-key',
    now: () => '2026-09-19T00:00:00.000Z',
    fetchImpl: async (url, init) => {
      captured = { url, init };
      return { ok: true, status: 200, json: async () => ({
        model: 'jev-1.13.0', answers: validAnswers(request), usage: { input_tokens: 2_000, output_tokens: 4 }
      }) };
    }
  });
  assert.equal(captured.init.headers.Authorization, 'Bearer secret-test-key');
  assert.equal(captured.init.body.includes('secret-test-key'), false);
  assert.equal(JSON.stringify(result).includes('secret-test-key'), false);
  assert.equal(result.automaticAction, 'none');
  assert.deepEqual(result.request, request);
  assert.equal(result.budget.attempts, 1);
  assert.equal(result.estimatedInputCostUsd, 0.000084);
});

test('live runner fails closed on incomplete success responses and before over-budget calls', async () => {
  const request = buildMaterialShadowRequest(materialInput);
  await assert.rejects(runTypeSafeShadow({
    request,
    apiKey: 'secret-test-key',
    fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({
      model: 'jev-1.13.0', answers: { likely_duplicate: { type: 'noul', noul: 0.1 } }, usage: { input_tokens: 100, output_tokens: 2 }
    }) })
  }), /answer ids/);
  const malformed = validAnswers(request);
  delete malformed.topic_fit.legend;
  await assert.rejects(runTypeSafeShadow({
    request,
    apiKey: 'secret-test-key',
    fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({
      model: 'jev-1.13.0', answers: malformed, usage: { input_tokens: 100, output_tokens: 2 }
    }) })
  }), /topic_fit\.legend/);
  let called = false;
  await assert.rejects(runTypeSafeShadow({
    request,
    apiKey: 'secret-test-key',
    maxCostUsd: 0.000000001,
    fetchImpl: async () => { called = true; }
  }), /max cost budget/);
  assert.equal(called, false);
  let attempts = 0;
  await assert.rejects(runTypeSafeShadow({
    request,
    apiKey: 'secret-test-key',
    fetchImpl: async () => { attempts += 1; return { ok: false, status: 429, json: async () => ({}) }; }
  }), /automatic retry is disabled/);
  assert.equal(attempts, 1);
  await assert.rejects(runTypeSafeShadow({
    request,
    apiKey: 'secret-test-key',
    model: 'jev-1.13.0',
    fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({
      model: 'jev-9.9.9', answers: validAnswers(request), usage: { input_tokens: 100, output_tokens: 2 }
    }) })
  }), /pinned requested model/);
});

test('live runner enforces its timeout', async () => {
  const request = buildMaterialShadowRequest(materialInput);
  await assert.rejects(runTypeSafeShadow({
    request,
    apiKey: 'secret-test-key',
    timeoutMs: 100,
    fetchImpl: async (_url, init) => new Promise((_resolve, reject) => {
      init.signal.addEventListener('abort', () => reject(init.signal.reason), { once: true });
    })
  }), /timeout|aborted/i);
});

test('command previews without a credential and writes only explicit output', { skip: NO_SYMLINK }, async t => {
  const root = await mkdtemp(join(tmpdir(), 'typesafe-shadow-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const input = join(root, 'input.json');
  const output = join(root, 'report.json');
  await writeFile(input, JSON.stringify(materialInput));
  const args = ['--mode', 'material', '--input', input, '--root', root, '--output', output];
  const report = await runTypeSafeShadowCommand(args, { env: {} });
  assert.equal(report.kind, 'typesafe_shadow_preview');
  assert.equal(JSON.parse(await readFile(output, 'utf8')).automaticAction, 'none');
  await assert.rejects(runTypeSafeShadowCommand(args, { env: {} }), /already exists/);
  await assert.rejects(runTypeSafeShadowCommand(['--mode', 'material', '--input', input, '--root', root, '--output', join(root, '..', 'escape.json')], { env: {} }), /inside --root/);
  const symlinkOutput = join(root, 'linked-report.json');
  await symlink(output, symlinkOutput);
  await assert.rejects(runTypeSafeShadowCommand(['--mode', 'material', '--input', input, '--root', root, '--output', symlinkOutput, '--force'], { env: {} }), /symbolic link/);
});

test('live command stdout summary omits the persisted request envelope', async t => {
  const root = await mkdtemp(join(tmpdir(), 'typesafe-shadow-live-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const input = join(root, 'input.json');
  const output = join(root, 'report.json');
  await writeFile(input, JSON.stringify(materialInput));
  const request = buildMaterialShadowRequest(materialInput);
  const summary = await runTypeSafeShadowCommand([
    '--mode', 'material', '--input', input, '--root', root, '--live', '--output', output
  ], {
    env: { TYPESAFE_API_KEY: 'secret-test-key' },
    fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({
      model: 'jev-1.13.0', answers: validAnswers(request), usage: { input_tokens: 100, output_tokens: 2 }
    }) })
  });
  assert.equal(Object.hasOwn(summary, 'request'), false);
  assert.equal(summary.requestPersisted, true);
  assert.equal(JSON.parse(await readFile(output, 'utf8')).request.kind, 'typesafe_material_shadow_request');
});

test('cost estimate is input-token only and rejects malformed usage', () => {
  assert.equal(estimateTypeSafeCostUsd({ input_tokens: 1_000_000 }), 0.042);
  assert.equal(estimateTypeSafeCostUsd({ input_tokens: -1 }), null);
});
