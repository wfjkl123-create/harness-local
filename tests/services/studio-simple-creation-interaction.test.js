import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdtemp } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { initializeProject } from '../../src/services/project-service.js';
import { persistVideoIntake } from '../../src/services/video-intake-service.js';
import { getWorkflowProfileView, setWorkflowProfile } from '../../src/services/workflow-profile-service.js';
import { readJson } from '../../src/storage/json-store.js';
import { STUDIO_ACTION_COVERAGE } from '../../src/services/studio-operational-readiness-service.js';

async function dialogHarness(project, handlers) {
  const source = await readFile(new URL('../../apps/harness-studio/public/app.js', import.meta.url), 'utf8');
  const code = source.slice(source.indexOf('function openWorkflowUpgrade() {'), source.indexOf('async function setWorkflowProfileClient('));
  const events = {};
  const controls = {
    '.close': { addEventListener: (name, fn) => { events.close = fn; } },
    '#upgrade-workflow-form': project.workflowProfileView.canSwitch ? { addEventListener: (name, fn) => { events.submit = fn; } } : null,
    '#edit-locked-direction-for-upgrade': !project.workflowProfileView.canSwitch ? { addEventListener: (name, fn) => { events.edit = fn; } } : null
  };
  const dialog = { open: false, innerHTML: '', querySelector: selector => controls[selector], close() { this.open = false; }, showModal() { this.open = true; } };
  const context = { data: { current: project }, activeSlug: 'short-001', dialog, escapeHtml: value => String(value), FormData: class { get() { return 'original'; } }, alert: message => { throw new Error(message); }, ...handlers };
  runInNewContext(`${code}\nopenWorkflowUpgrade();`, context);
  return { dialog, events, source };
}

test('the upgrade dialog executes the selected real profile API without losing artifacts or granting generation', async () => {
  const root = await mkdtemp(join(tmpdir(), 'upgrade-workflow-ui-'));
  await initializeProject(root, { projectId: 'short-001' });
  await persistVideoIntake(root, { requestText: '做产品缓慢旋转的视频。', requestKind: 'video_creation', inputs: [] });
  const before = await readJson(join(root, 'project-state.json'));
  const calls = [];
  const project = { workflowProfileView: await getWorkflowProfileView(root), next: { actions: [{ id: 'upgrade_workflow_profile', reason: '当前计划改为多个镜头。' }] } };
  const { dialog, events, source } = await dialogHarness(project, {
    request: async (url, init) => { calls.push({ url, body: JSON.parse(init.body) }); return setWorkflowProfile(root, JSON.parse(init.body)); },
    loadProject: async () => {}, openStageEditor: () => { throw new Error('unlocked selection must use profile API'); }
  });
  assert.equal(STUDIO_ACTION_COVERAGE.upgrade_workflow_profile.assisted, true);
  assert.match(dialog.innerHTML, /upgrade-workflow-form/);
  assert.match(source, /data-upgrade-workflow.*openWorkflowUpgrade/);
  await events.submit({ preventDefault() {}, currentTarget: {} });
  const after = await readJson(join(root, 'project-state.json'));
  assert.equal(calls[0].url, '/api/projects/short-001/workflow-profile');
  assert.equal(calls[0].body.confirm, true);
  assert.equal(after.workflowProfile.id, 'original');
  assert.deepEqual(after.artifacts, before.artifacts);
  assert.equal(dialog.open, false);
});

test('a locked direction opens the existing direction editor rather than silently changing profile', async () => {
  const edited = [];
  const project = { workflowProfileView: { profiles: [], canSwitch: false, switchBlockReason: '故事已锁定，请先更新方向。' } };
  const { events } = await dialogHarness(project, { request: async () => { throw new Error('locked direction must not switch'); }, loadProject: async () => {}, openStageEditor: stage => edited.push(stage) });
  events.edit();
  assert.deepEqual(edited, [1]);
});
