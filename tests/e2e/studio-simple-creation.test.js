import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { initializeProject } from '../../src/services/project-service.js';
import { issueOwnerSession } from '../../src/services/studio-team-access-service.js';
import { readJson } from '../../src/storage/json-store.js';

test('Studio first intake enters lightweight creation with no extra profile or story interview', { timeout: 15000 }, async t => {
  const root = await mkdtemp(join(tmpdir(), 'studio-simple-creation-'));
  const projectsRoot = join(root, 'projects');
  const stateRoot = join(root, 'state');
  const projectRoot = join(projectsRoot, 'simple-001');
  await initializeProject(projectRoot, { projectId: 'simple-001' });
  const owner = await issueOwnerSession(stateRoot);
  const port = await new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => { const port = server.address().port; server.close(error => error ? reject(error) : resolve(port)); });
  });
  const child = spawn(process.execPath, ['apps/harness-studio/server.js'], {
    cwd: fileURLToPath(new URL('../..', import.meta.url)),
    env: { ...process.env, HARNESS_PROJECTS_ROOT: projectsRoot, HARNESS_STUDIO_STATE_ROOT: stateRoot, HARNESS_STUDIO_PORT: String(port), HARNESS_STUDIO_HOST: '127.0.0.1', HARNESS_STUDIO_DISABLE_LOOPBACK_OWNER: 'true' },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  t.after(() => child.kill('SIGTERM'));
  let output = '';
  child.stdout.on('data', data => { output += data; });
  child.stderr.on('data', data => { output += data; });
  const deadline = Date.now() + 10000;
  while (!output.includes(`127.0.0.1:${port}`)) {
    if (child.exitCode !== null || Date.now() > deadline) throw new Error(`isolated Studio did not start: ${output}`);
    await new Promise(resolve => setTimeout(resolve, 20));
  }
  const base = `http://127.0.0.1:${port}`;
  const cookie = `harness_studio_session=${owner.token}`;
  const session = await (await fetch(`${base}/api/session`, { headers: { cookie } })).json();
  const response = await fetch(`${base}/api/projects/simple-001/intake`, {
    method: 'POST', headers: { cookie, origin: base, 'content-type': 'application/json', 'x-harness-csrf': session.csrfToken },
    body: JSON.stringify({ confirm: true, requestText: '做产品缓慢旋转的视频，先生成首帧。', referenceIntent: 'idea_only' })
  });
  assert.equal(response.status, 200);
  const intake = await response.json();
  assert.equal(intake.routeDecision.executionClass, 'creative_production');
  assert.equal(intake.directorInterview.status, 'complete');
  assert.equal(intake.directorInterview.questionCount, 0);
  const detail = await (await fetch(`${base}/api/projects/simple-001`, { headers: { cookie } })).json();
  assert.equal(detail.workflowProfileView.profileId, 'simple_creation');
  assert.deepEqual(detail.workflowProfileView.assetDefaults.recommended, []);
  const state = await readJson(join(projectRoot, 'project-state.json'));
  assert.deepEqual(state.artifacts, []);
  assert.equal(state.directionRevision.status, 'confirmed');
  assert.equal(state.workflowProfile.selectedBy, 'system_recommendation');
});
