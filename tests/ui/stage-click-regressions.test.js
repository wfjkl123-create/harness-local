import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
const source = await readFile(new URL('../../apps/harness-studio/public/app.js', import.meta.url), 'utf8');
function renderStage(results, focusButton = '') {
  const start = source.indexOf('function simpleStageView(');
  const end = source.indexOf('\nfunction mediaLibraryView(', start);
  const context = {
    selectedWorkspaceStage: 2, STAGE_NAMES: ['需求','方向','镜头'],
    workspaceProgress: () => ({ currentStep: 3 }), stageResults: () => results,
    directionEditableArtifact: () => null, currentTaskCopy: () => ['准备','继续'],
    escapeHtml: value => String(value), artifactRow: value => `<button data-artifact="${value.id}">${value.id}</button>`,
  };
  vm.createContext(context);
  vm.runInContext(source.slice(start, end), context);
  return context.simpleStageView({}, { gate: 2, focusButton });
}
test('all stage results remain in the stage including non-media results after the sixth', () => {
  const results = Array.from({ length: 9 }, (_, i) => ({ id: `story-${i}`, status: 'locked' }));
  const html = renderStage(results);
  assert.match(html, /<details class="stage-more-results">/);
  assert.match(html, /查看其余3项结果/);
  for (const result of results) assert.match(html, new RegExp(`data-artifact="${result.id}"`));
  assert.doesNotMatch(html, /data-project-tab="assets"/);
});
test('both supplement and current-action interview buttons receive click handlers without duplicate ids', () => {
  const html = renderStage([], '<button data-open-director-interview>继续导演访谈</button>');
  assert.equal([...html.matchAll(/data-open-director-interview/g)].length, 2);
  assert.doesNotMatch(html, /id="open-director-interview"/);
  const clicks = [];
  const buttons = [0, 1].map(index => ({ addEventListener: (event, handler) => clicks.push({index,event,handler}) }));
  const binding = source.split('\n').find(line => line.includes("querySelectorAll('[data-open-director-interview]')"));
  assert.ok(binding);
  const handler = () => {};
  vm.runInNewContext(binding, {document: {querySelectorAll: selector => {
    assert.equal(selector, '[data-open-director-interview]'); return buttons;
  }}, openDirectorInterview: handler});
  assert.equal(clicks.length, 2);
  assert.ok(clicks.every(click => click.event === 'click' && click.handler === handler));
});
test('shared interview uses a neutral title for original and remake routes', () => {
  const start = source.indexOf('function renderDirectorInterviewChat(');
  const end = source.indexOf('\nasync function submitDirectorInterviewAnswers', start);
  const render = source.slice(start, end);
  assert.match(render, /制作需求对话/);
  assert.doesNotMatch(render, /原创剧情对话/);
});
