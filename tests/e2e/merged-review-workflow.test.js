import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFile, spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { promisify } from 'node:util';
import { creativeBrief } from '../helpers/creative-brief-fixture.js';
import { validPlan } from '../helpers/story-plan-fixture.js';
import { readJson } from '../../src/storage/json-store.js';
import { issueOwnerSession } from '../../src/services/studio-team-access-service.js';

const execute = promisify(execFile);
const cli = fileURLToPath(new URL('../../src/cli.js', import.meta.url));
async function command(args) {
  const result = await execute(process.execPath, [cli, ...args]);
  return JSON.parse(result.stdout);
}

test('public CLI prepares both plans before one human checkpoint and never grants paid approval', async () => {
  const root = await mkdtemp(join(tmpdir(), 'merged-cli-e2e-'));
  await command(['init', '--project', root, '--project-id', 'STORY-1', '--workflow-version', '2', '--review-policy-version', '3']);
  await writeFile(join(root, 'brief', 'creative-input.json'), JSON.stringify(creativeBrief({ projectId: 'STORY-1' })));
  await writeFile(join(root, 'brief', 'story-input.json'), JSON.stringify(validPlan()));
  const creative = await command(['creative-brief', '--project', root, '--input', 'brief/creative-input.json']);
  const next = await command(['next', '--project', root]);
  assert.equal(next.actions[0].id, 'prepare_story_plan');
  const story = await command(['story-plan', '--project', root, '--input', 'brief/story-input.json']);
  await command(['submit-review', '--project', root, '--artifact', story.id]);
  const pending = await command(['next', '--project', root]);
  assert.equal(pending.actions[0].checkpoint, 'checkpoint_planning');
  assert.deepEqual(new Set(pending.actions[0].artifactIds), new Set([creative.id, story.id]));
  const approved = await command(['checkpoint-approve', '--project', root, '--checkpoint', 'checkpoint_planning', '--note', 'one human approval for both plans']);
  assert.equal(approved.approvedCount, 2);
  const state = await readJson(join(root, 'project-state.json'));
  assert.ok(state.artifacts.filter(item => [creative.id, story.id].includes(item.id)).every(item => item.status === 'locked'));
  assert.equal(state.artifacts.some(item => item.type === 'video_segment'), false);
  for (const review of approved.reviews) {
    const record = await readJson(join(root, 'reviews', `${review.id}.json`));
    assert.equal(record.actor, 'human');
    assert.equal(record.kind === 'paid-generation-approval', false);
  }
});

test('Studio shows both planning versions and one approval locks the pair without video submission', async context => {
  const workspace = await mkdtemp(join(tmpdir(), 'merged-studio-e2e-'));
  const projects = join(workspace, 'projects');
  const root = join(projects, 'STORY-1');
  await command(['init', '--project', root, '--project-id', 'STORY-1', '--workflow-version', '2', '--review-policy-version', '3']);
  await writeFile(join(root, 'brief', 'creative.json'), JSON.stringify(creativeBrief({ projectId: 'STORY-1' })));
  await writeFile(join(root, 'brief', 'story.json'), JSON.stringify(validPlan()));
  await command(['creative-brief', '--project', root, '--input', 'brief/creative.json']);
  const story = await command(['story-plan', '--project', root, '--input', 'brief/story.json']);
  await command(['submit-review', '--project', root, '--artifact', story.id]);
  const listener = createServer();
  await new Promise(resolve => listener.listen(0, '127.0.0.1', resolve));
  const port = listener.address().port;
  await new Promise(resolve => listener.close(resolve));
  const stateRoot = join(workspace, 'studio-state');
  const owner = await issueOwnerSession(stateRoot);
  const child = spawn(process.execPath, [fileURLToPath(new URL('../../apps/harness-studio/server.js', import.meta.url))], {
    env: { ...process.env, HARNESS_PROJECTS_ROOT: projects, HARNESS_STUDIO_STATE_ROOT: stateRoot,
      HARNESS_STUDIO_PORT: String(port), HARNESS_STUDIO_HOST: '127.0.0.1', HARNESS_STUDIO_DISABLE_LOOPBACK_OWNER: 'true' },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  context.after(() => child.kill('SIGTERM'));
  let output = '';
  child.stdout.on('data', chunk => { output += chunk; });
  child.stderr.on('data', chunk => { output += chunk; });
  const deadline = Date.now() + 10_000;
  while (!output.includes(`127.0.0.1:${port}`)) {
    if (child.exitCode !== null || Date.now() > deadline) throw new Error(`Studio failed to start: ${output}`);
    await new Promise(resolve => setTimeout(resolve, 25));
  }
  const base = `http://127.0.0.1:${port}`;
  const cookie = `harness_studio_session=${owner.token}`;
  const session = await (await fetch(`${base}/api/session`, { headers: { cookie } })).json();
  const detailResponse = await fetch(`${base}/api/projects/STORY-1/artifacts/${story.id}`, { headers: { cookie } });
  assert.equal(detailResponse.status, 200);
  const detail = await detailResponse.json();
  assert.equal(detail.planningBundle.length, 2);
  assert.ok(detail.planningBundle.every(item => item.artifact.sha256 && item.content));
  const response = await fetch(`${base}/api/projects/STORY-1/reviews/${story.id}`, {
    method: 'POST', headers: { cookie, origin: base, 'content-type': 'application/json', 'x-harness-csrf': session.csrfToken },
    body: JSON.stringify({ decision: 'approve', note: 'reviewed both versions on one surface', confirm: true })
  });
  assert.equal(response.status, 200, await response.text());
  const state = await readJson(join(root, 'project-state.json'));
  assert.ok(state.artifacts.filter(item => ['creative_brief', 'story_plan'].includes(item.type)).every(item => item.status === 'locked'));
  assert.equal(state.artifacts.some(item => item.type === 'video_segment'), false);
});
