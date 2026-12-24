import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { decide } from '../../.claude/hooks/guard.mjs';

const sh = (command, tool = 'Bash') => decide({ tool_name: tool, tool_input: { command } })?.decision ?? null;
const file = (file_path, tool = 'Edit') => decide({ tool_name: tool, tool_input: { file_path } })?.decision ?? null;

test('paid submissions ask however they are spelled (audit F1: ask globs were bypassable)', () => {
  for (const cmd of [
    'node src/cli.js generate-libtv-video --project p --live',
    'node C:/Users/x/harness-local/src/cli.js generate-libtv-video --live',
    'harness generate-libtv-video --live',
    'node src/cli generate-libtv-video --live',
    'node src/cli.js "generate-libtv-video" --project p "--live"',
    "sh -c 'node src/cli.js batch-run --live'",
    'npx harness generate-video --live',
    'node src/cli.js external-audit --project p --live',
    'libtv node v-12 --run',
    'libtv.cmd node v-12 --project x --run'
  ]) assert.equal(sh(cmd), 'ask', cmd);
  assert.equal(sh("Start-Process node -ArgumentList 'src/cli.js','generate-libtv-video','--live'", 'PowerShell'), 'ask');
  for (const cmd of ['node src/cli.js generate-libtv-video --dry-run', 'libtv node v-12', 'grep -rn generate-libtv-video docs', 'node src/cli.js film status --project p']) assert.equal(sh(cmd), null, cmd);
});

test('secrets: wildcard and sourced env files, env dumps and credential stores are denied (audit F7)', () => {
  for (const cmd of ['cat .env*', 'source .env', 'cat ./.env.local', 'Get-Content .env.local', 'type D:\\proj\\.env', 'cat ~/.libtv/credentials.json', 'cat ~/.codex/auth.json', 'ls ~/.ssh/', 'printenv', 'env', 'export -p', 'node -e "console.log(process.env)"', 'node -e "console.log(JSON.stringify(process.env))"', 'gci env:', '[Environment]::GetEnvironmentVariables()']) {
    assert.equal(sh(cmd, cmd.includes('gci') || cmd.includes('Environment]') || cmd.startsWith('Get-') ? 'PowerShell' : 'Bash'), 'deny', cmd);
  }
  for (const cmd of ['cat .env.example', 'grep -rn process.env.PIPPIT_EXE src', 'node -e "console.log(process.env.HOME)"', 'env FOO=1 node x.js', 'set -e; npm test', 'git status']) assert.equal(sh(cmd), null, cmd);
  assert.equal(file('C:/repo/.env.local', 'Write'), 'deny');
  assert.equal(file('C:/repo/.env.example', 'Write'), null);
});

test('deleting inside a project asks; failure evidence is kept unless the user agrees (audit F6)', () => {
  for (const cmd of ['rm -rf projects/a/runs', 'Remove-Item D:\\harness-projects-live\\a\\work -Recurse', 'rm D:/harness-projects-live/a/film/out.mp4', 'node -e "require(\'fs\').rmSync(\'projects/a/x\',{recursive:true})"']) assert.equal(sh(cmd, cmd.startsWith('Remove') ? 'PowerShell' : 'Bash'), 'ask', cmd);
  for (const cmd of ['rm -rf C:/Users/x/AppData/Local/Temp/scratch', 'rm tests/tmp.txt']) assert.equal(sh(cmd), null, cmd);
});

test('project state, approvals, run records and the film ledger are written only by the CLI (audit F6)', () => {
  for (const p of ['C:/Users/x/harness-local/projects/a/project-state.json', 'projects/a/reviews/approval-1.json', 'D:\\harness-projects-live\\a\\film\\ledger.json', 'D:/harness-projects-live/a/runs/run-1.json']) {
    assert.equal(file(p), 'deny', p); assert.equal(file(p, 'Write'), 'deny', p);
  }
  assert.equal(sh('echo {} > projects/a/project-state.json'), 'deny');
  assert.equal(sh("sed -i s/x/y/ D:/harness-projects-live/a/film/ledger.json"), 'deny');
  assert.equal(sh('cat projects/a/project-state.json'), null, 'reading is fine');
  assert.equal(sh('node --test tests/x.test.js 2>&1 | grep reviews/'), null, 'a redirect of stderr is not a write');
  assert.equal(file('projects/a/prompts/S1.src.txt', 'Write'), null);
  assert.equal(file('projects/a/film/review-S1.md', 'Write'), null, 'review notes the assistant writes are fine');
});

test('the guard cannot be switched off from inside the session (audit F5)', () => {
  for (const p of ['C:/repo/.claude/settings.json', 'C:/repo/.claude/settings.local.json', 'C:/repo/.claude/hooks/guard.mjs', 'C:/repo/.claude/hooks/.verify-stamp']) assert.equal(file(p, 'Write'), 'deny', p);
  assert.equal(sh('echo 0 > .claude/hooks/.verify-stamp'), 'deny');
  assert.equal(sh('rm .claude/hooks/guard.mjs'), 'deny');
  assert.equal(file('C:/repo/.claude/launch.json', 'Write'), null);
});

test('rule-governance tests and the migration ledger need the user to confirm an edit', () => {
  for (const p of ['C:/repo/tests/rule-governance.test.js', 'C:/repo/tests/rule-consistency.test.js', 'C:/repo/docs/rules/migration.json']) assert.equal(file(p), 'ask', p);
});

test('as a hook it prints a PreToolUse decision, and stays silent when it has no opinion', () => {
  const run = input => spawnSync(process.execPath, ['.claude/hooks/guard.mjs'], { input: JSON.stringify(input), encoding: 'utf8' });
  const denied = run({ tool_name: 'Bash', tool_input: { command: 'cat .env*' } });
  assert.equal(denied.status, 0);
  assert.equal(JSON.parse(denied.stdout).hookSpecificOutput.permissionDecision, 'deny');
  const quiet = run({ tool_name: 'Bash', tool_input: { command: 'git status' } });
  assert.equal(quiet.status, 0); assert.equal(quiet.stdout, '');
});
