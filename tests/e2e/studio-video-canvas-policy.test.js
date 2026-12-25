import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { mkdtemp, readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { initializeProject } from '../../src/services/project-service.js';
import { issueOwnerSession } from '../../src/services/studio-team-access-service.js';
import { createStudioGenerationJob, claimStudioGenerationJob } from '../../src/services/studio-generation-job-service.js';

async function freePort() {
  const server = createServer();
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const port = server.address().port;
  await new Promise(resolve => server.close(resolve));
  return port;
}

test('Studio rejects old video payment and resume routes without consuming approvals or queueing provider work', { timeout: 20000 }, async t => {
  const root = await mkdtemp(join(tmpdir(), 'studio-canvas-policy-'));
  const projectsRoot = join(root, 'projects');
  const stateRoot = join(root, 'state');
  const project = join(projectsRoot, 'policy');
  await initializeProject(project, { projectId: 'policy', workflowVersion: 2 });
  const owner = await issueOwnerSession(stateRoot);
  const input = { kind: 'video', principalId: owner.principal.id, projectSlug: 'policy', fingerprintSha256: 'a'.repeat(64), request: { segmentId: 'segment-001' } };
  const paused = await createStudioGenerationJob(stateRoot, input);
  const uncertain = await createStudioGenerationJob(stateRoot, { ...input, request: { segmentId: 'segment-002' } });
  await claimStudioGenerationJob(stateRoot, uncertain.id);
  const before = await readFile(join(project, 'project-state.json'), 'utf8');
  const port = await freePort();
  const child = spawn(process.execPath, ['apps/harness-studio/server.js'], {
    cwd: fileURLToPath(new URL('../..', import.meta.url)),
    env: { ...process.env, HARNESS_PROJECTS_ROOT: projectsRoot, HARNESS_STUDIO_STATE_ROOT: stateRoot, HARNESS_STUDIO_PORT: String(port), HARNESS_STUDIO_HOST: '127.0.0.1', HARNESS_STUDIO_DISABLE_LOOPBACK_OWNER: 'true' },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  t.after(() => child.kill('SIGTERM'));
  let output = '';
  child.stdout.on('data', c => { output += c; }); child.stderr.on('data', c => { output += c; });
  const deadline = Date.now() + 10000;
  while (!output.includes(`127.0.0.1:${port}`)) {
    if (child.exitCode !== null || Date.now() > deadline) throw new Error(`isolated server did not start: ${output}`);
    await new Promise(resolve => setTimeout(resolve, 20));
  }
  const base = `http://127.0.0.1:${port}`;
  const cookie = `harness_studio_session=${owner.token}`;
  const session = await (await fetch(`${base}/api/session`, { headers: { cookie } })).json();
  assert.equal(session.localOnly, true);
  assert.equal(session.teamMode, false);
  const headers = { cookie, origin: base, 'content-type': 'application/json', 'x-harness-csrf': session.csrfToken };
  for (const endpoint of ['paid-video/preflight', 'paid-video/submit', `generation-jobs/${paused.id}/resume-preflight`, `generation-jobs/${paused.id}/resume`]) {
    const response = await fetch(`${base}/api/projects/policy/${endpoint}`, { method: 'POST', headers, body: JSON.stringify({ confirm: true, segmentId: 'segment-001', authorizationId: 'stale', fingerprintSha256: input.fingerprintSha256, note: 'synthetic stale confirmation' }) });
    assert.equal(response.status, 409, `${endpoint}: ${await response.clone().text()}`);
    assert.match(await response.text(), /LibTV.*画布/);
  }
  const jobs = (await (await fetch(`${base}/api/projects/policy/generation-jobs`, { headers: { cookie } })).json()).jobs;
  assert.equal(jobs.length, 2);
  assert.equal(jobs.find(j => j.id === paused.id).status, 'PAUSED_REQUIRES_CONFIRMATION');
  assert.equal(jobs.find(j => j.id === uncertain.id).status, 'NEEDS_RECONCILIATION');
  assert.equal(await readFile(join(project, 'project-state.json'), 'utf8'), before);
  assert.deepEqual(await readdir(join(project, 'reviews')), []);
  const icon = await fetch(`${base}/favicon.ico`);
  assert.equal(icon.status, 200);
  assert.match(icon.headers.get('content-type'), /image\/svg/);
  const staticIcon = await fetch(`${base}/favicon.svg`);
  assert.equal(staticIcon.status, 200);
});
