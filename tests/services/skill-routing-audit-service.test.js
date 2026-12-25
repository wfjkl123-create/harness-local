import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, symlink, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { auditSkillRouting } from '../../src/services/skill-routing-audit-service.js';
import { runAuditWorkflowSkills } from '../../src/commands/audit-workflow-skills.js';

import { NO_SYMLINK } from '../helpers/platform.js';
async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'skill-route-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const roots = { a: join(root, 'a'), b: join(root, 'b') };
  for (const p of Object.values(roots)) await mkdir(p);
  const routes = [{ id: 'sample', preferredRoot: 'a', preferredDirectory: 'sample-skill', directories: ['sample-skill', 'sample'] }];
  async function put(which, directory, content) { const p = join(roots[which], directory); await mkdir(p, { recursive: true }); await writeFile(join(p, 'SKILL.md'), content); }
  return { root, roots, routes, put };
}

test('reports configured alias, divergent copies and no raw skill instructions without mutating files', async t => {
  const f = await fixture(t); await f.put('a', 'sample-skill', 'new instructions'); await f.put('b', 'sample', 'old instructions');
  const before = await readFile(join(f.roots.a, 'sample-skill/SKILL.md'));
  const r = await auditSkillRouting(f);
  assert.deepEqual(r.routes[0].issues, ['different_copies_require_scope_review']);
  assert.equal(r.routes[0].distinctPhysicalFiles, 2);
  assert.equal(r.routes[0].selected.directory, 'sample-skill');
  assert.equal(r.automaticAction, 'none'); assert.equal(r.readOnly, true);
  assert.ok(!JSON.stringify(r).includes('new instructions'));
  assert.deepEqual(await readFile(join(f.roots.a, 'sample-skill/SKILL.md')), before);
});

test('missing preferred route never silently falls back to a readable copy', async t => {
  const f=await fixture(t); await f.put('b','sample','exists'); const r=await auditSkillRouting(f);
  assert.equal(r.routes[0].selected.status,'missing'); assert.ok(r.routes[0].issues.includes('preferred_skill_unavailable'));
});

test('identical physical aliases report shared targets without duplication conflict',{ skip: NO_SYMLINK },async t=>{
  const f=await fixture(t); const shared=join(f.root,'shared');await mkdir(shared);await writeFile(join(shared,'SKILL.md'),'same');
  await symlink(shared,join(f.roots.a,'sample-skill'));await symlink(shared,join(f.roots.b,'sample'));
  const r=await auditSkillRouting(f);assert.equal(r.routes[0].distinctPhysicalFiles,1);assert.equal(r.routes[0].selected.sharedTarget,true);assert.deepEqual(r.routes[0].issues,[]);
});

test('baseline detects content drift, while missing baseline entries remain unknown',async t=>{
  const f=await fixture(t);await f.put('a','sample-skill','before');const baseline=await auditSkillRouting(f);
  await f.put('a','sample-skill','after');const r=await auditSkillRouting({...f,baseline});assert.ok(r.routes[0].issues.includes('preferred_content_changed'));
  const empty={...baseline,routes:[]};assert.equal((await auditSkillRouting({...f,baseline:empty})).routes[0].baselineComparison,'route_not_in_baseline');
});

test('refuses unsafe directories and duplicate route identities before reading',async t=>{
  const f=await fixture(t);
  await assert.rejects(auditSkillRouting({...f,routes:[{...f.routes[0],directories:['../outside']}]}),/invalid/);
  await assert.rejects(auditSkillRouting({...f,routes:[f.routes[0],f.routes[0]]}),/duplicate/);
  await assert.rejects(auditSkillRouting({...f,roots:{a:'relative'}}),/absolute/);
  await assert.rejects(auditSkillRouting({...f,baseline:{kind:'resume_context'}}),/baseline/);
});

test('oversized and directory entries are not parsed as Skills',async t=>{
  const f=await fixture(t);await f.put('a','sample-skill','x'.repeat(512*1024+1));await mkdir(join(f.roots.b,'sample/SKILL.md'),{recursive:true});
  const r=await auditSkillRouting(f);assert.equal(r.routes[0].selected.status,'invalid_file');assert.ok(r.routes[0].issues.includes('candidate_not_inspectable'));
});

test('CLI rejects missing values, mutation switches and invalid baseline without echoing content',async t=>{
  await assert.rejects(runAuditWorkflowSkills(['--baseline']),/usage/);
  await assert.rejects(runAuditWorkflowSkills(['--sync']),/usage/);
  const f=await fixture(t);const p=join(f.root,'bad.json');await writeFile(p,'private-invalid-content');
  await assert.rejects(runAuditWorkflowSkills(['--baseline',p]),e=>e.message==='baseline must contain valid JSON');
});
