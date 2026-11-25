import test from 'node:test';
import assert from 'node:assert/strict';

import { authorizePlan } from '../src/policy.js';
import { buildDesktopRouteRequest, composePlan, routeDesktopRequest } from '../src/typesafe-router.js';
import { shortlistWindows } from '../src/inventory.js';

function responseFor(request, overrides = {}) {
  const answers = Object.fromEntries(Object.entries(request.payload.questions).map(([id, question]) => {
    const keys = Object.keys(question.criteria);
    const choice = overrides[id] ?? keys[0];
    return [id, {
      type: 'choice', choice, confidence: 0.95,
      probabilities: Object.fromEntries(keys.map(key => [key, key === choice ? 1 : 0]))
    }];
  }));
  return { model: 'jev-1.13.0', answers, usage: { input_tokens: 100, output_tokens: 4 } };
}

test('builds a closed action set and resolves an explicit app candidate', () => {
  const request = buildDesktopRouteRequest({
    request: '打开飞书', observation: { frontmostApplication: 'Codex' }, installedApps: ['Finder', 'Lark', 'Safari'], openWindows: []
  });
  assert.equal(request.candidates.apps[0], 'Lark');
  const body = responseFor(request, { action: 'open_app', app_target: 'app_1' });
  const plan = composePlan(request, body);
  assert.equal(plan.action, 'open_app');
  assert.equal(plan.target, 'Lark');
  assert.equal(plan.ready, true);
  assert.equal(Object.hasOwn(request.payload.state.current_desktop_observation, 'frontmostWindow'), false);
});

test('rejects low confidence and missing targets', () => {
  const request = buildDesktopRouteRequest({ request: '打开它', observation: {}, installedApps: ['Finder'], openWindows: [] });
  const body = responseFor(request, { action: 'open_app', app_target: 'none' });
  body.answers.action.confidence = 0.4;
  assert.equal(composePlan(request, body).ready, false);
});

test('never sends the API key in state or persisted plan', async () => {
  let captured;
  const result = await routeDesktopRequest({
    request: '打开飞书', observation: {}, installedApps: ['Lark'], apiKey: 'secret-key',
    fetchImpl: async (_url, init) => {
      captured = init;
      const route = buildDesktopRouteRequest({ request: '打开飞书', observation: {}, installedApps: ['Lark'], openWindows: [] });
      return { ok: true, status: 200, json: async () => responseFor(route, { action: 'open_app', app_target: 'app_1' }) };
    }
  });
  assert.equal(captured.headers.Authorization, 'Bearer secret-key');
  assert.equal(captured.body.includes('secret-key'), false);
  assert.equal(JSON.stringify(result).includes('secret-key'), false);
});

test('policy blocks unsupported actions and unsafe URL schemes', async () => {
  assert.equal((await authorizePlan({ action: 'delete', target: '/tmp/a', ready: true })).allowed, false);
  assert.equal((await authorizePlan({ action: 'open_url', target: 'file:///etc/passwd', ready: true })).allowed, false);
  assert.equal((await authorizePlan({ action: 'open_url', target: 'https://example.com', ready: true })).allowed, true);
});

test('resolves a selected open window as a structured target', () => {
  const openWindows = [{ application: 'ego lite', title: 'LibTV canvas review layout' }];
  const request = buildDesktopRouteRequest({
    request: '回到 LibTV canvas review layout 窗口', observation: {}, installedApps: ['ego lite'], openWindows
  });
  const body = responseFor(request, { action: 'focus_window', window_target: 'window_1' });
  const plan = composePlan(request, body);
  assert.deepEqual(plan.target, openWindows[0]);
  assert.equal(plan.ready, true);
});

test('visual and high-risk routes are never authorized as local direct actions', async () => {
  assert.equal((await authorizePlan({ action: 'delegate_visual', ready: true, confidence: 1 })).reason, 'requires_visual_computer_controller');
  assert.equal((await authorizePlan({ action: 'blocked_high_risk', ready: true, confidence: 1 })).reason, 'high_risk_action_requires_explicit_scoped_workflow');
});

test('window candidates are locally shortlisted before leaving the machine', () => {
  const windows = Array.from({ length: 20 }, (_, index) => ({ application: `App ${index}`, title: `Window ${index}` }));
  windows.push({ application: 'ego lite', title: 'LibTV canvas review layout' });
  const selected = shortlistWindows('切换到 ego lite 的 LibTV canvas review layout', windows, 'Finder');
  assert.deepEqual(selected[0], { application: 'ego lite', title: 'LibTV canvas review layout' });
  assert.equal(selected.length, 12);
});
