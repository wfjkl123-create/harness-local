import test from 'node:test';
import assert from 'node:assert/strict';
import { lintPrompt, quotedLines } from '../../src/domain/prompt-lint.js';
import { preflightLibTvNode } from '../../src/domain/libtv-node-preflight.js';

const codes = findings => findings.map(f => f.code);

test('named removal of a colour is flagged, reference-role scoping is not', () => {
  assert.deepEqual(codes(lintPrompt('中间格不要出现荧光黄绿色蕾丝文胸。')), ['prompt_named_removal']);
  assert.deepEqual(codes(lintPrompt('只取人物，不取灰色影棚背景和拼图排版。')), []);
  assert.deepEqual(codes(lintPrompt('没有音乐，没有字幕，没有旁白。')), [], 'plain negative safety lines are fine');
  assert.deepEqual(codes(lintPrompt('没有蕾丝、花边、网纱、钢圈或蝴蝶结。')), [], 'product description is not a named removal');
});

test('flat light, context references and work titles are flagged', () => {
  assert.ok(codes(lintPrompt('人物被均匀照亮，全画面清晰。')).includes('prompt_flat_light'));
  assert.ok(codes(lintPrompt('动作和上一版一样。')).includes('prompt_context_reference'));
  assert.ok(codes(lintPrompt('像《穿普拉达的女王》的质感。')).includes('prompt_title_reference'));
});

test('dialogue capacity: Chinese characters and foreign words per second', () => {
  const zh = '妈妈说：“你今天怎么这么好看，我都快认不出你来了呀，真的太好看了”';
  assert.ok(codes(lintPrompt(zh, { durationSec: 4 })).includes('prompt_dialogue_capacity'));
  assert.deepEqual(codes(lintPrompt(zh, { durationSec: 8 })), []);
  const es = '“¿Me puedes ayudar a encontrar esto en mi talla?” “Lo siento, no tenemos nada de tu talla.”';
  assert.ok(codes(lintPrompt(es, { durationSec: 4 })).includes('prompt_dialogue_capacity'));
  assert.deepEqual(codes(lintPrompt(es, { durationSec: 8 })), []);
  assert.equal(quotedLines('用户说的“分镜法”不是台词').length, 1, 'short quoted terms are counted but stay under the rate');
  const repeated = '台词：“江湾小卫士，行动！不乱扔垃圾，分类放进桶！”镜头二他喊“江湾小卫士，行动”，重音在“行动”。';
  assert.deepEqual(quotedLines(repeated).map(l => l.text), ['江湾小卫士，行动！不乱扔垃圾，分类放进桶！'], 'repeats and partial quotes count once');
  assert.deepEqual(codes(lintPrompt(repeated, { durationSec: 5 })), []);
});

test('preflight carries prompt warnings without blocking', () => {
  const report = preflightLibTvNode({ data: { params: { prompt: '人物被均匀照亮。', model: 'Wan 3.0 Prime', modeType: 'mixed2video', settings: { duration: 10, resolution: '480p', enableSound: 'on' } } } });
  assert.equal(report.pass, true);
  assert.ok(report.findings.some(f => f.code === 'prompt_flat_light' && f.level === 'WARN'));
});
