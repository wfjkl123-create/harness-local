import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, isAbsolute, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const ledgerPath = resolve(repoRoot, 'docs/research/source-edit-method-ledger.json');
const cardPath = resolve(repoRoot, 'knowledge/replication-library/workflows/10-source-video-edit-method.md');

test('source-edit method ledger disposes every method with an existing destination', async () => {
  const ledger = JSON.parse(await readFile(ledgerPath, 'utf8'));
  const allowed = new Set(['ADOPT', 'CONDITIONAL_ADOPT', 'EXPERIMENT', 'REJECT', 'ALREADY_COVERED', 'UNVERIFIED']);
  assert.equal(ledger.kind, 'source_edit_method_ledger_v1');
  const sourceIds = new Set(ledger.sources.map(s => s.sourceId));
  assert.equal(new Set(ledger.methods.map(m => m.methodId)).size, ledger.methods.length);
  for (const method of ledger.methods) {
    assert.ok(allowed.has(method.disposition), `${method.methodId} disposition`);
    assert.ok(method.sourceEvidence.every(e => sourceIds.has(e.sourceId) && e.locator.trim()), `${method.methodId} evidence`);
    assert.ok(method.trigger.trim() && method.boundary.trim() && method.currentCoverage.trim(), `${method.methodId} routing fields`);
    for (const file of method.implementationFiles) {
      assert.ok(existsSync(isAbsolute(file) ? file : resolve(repoRoot, file)), `${method.methodId} implementation path must exist: ${file}`);
    }
    assert.ok(method.testIds.length > 0, `${method.methodId} test destination`);
    for (const id of method.testIds) {
      if (id.startsWith('PLANNED')) continue;
      assert.ok(existsSync(resolve(repoRoot, id)), `${method.methodId} test path must exist: ${id}`);
    }
  }
});

test('user decisions stay reflected: sound on, advisory checks, no auto trim, 480p final', async () => {
  const ledger = JSON.parse(await readFile(ledgerPath, 'utf8'));
  const byId = Object.fromEntries(ledger.methods.map(m => [m.methodId, m]));
  assert.equal(byId['SE-012'].disposition, 'REJECT', 'turning generated sound off is rejected');
  assert.equal(byId['SE-013'].disposition, 'REJECT', 'no draft-to-1080p step');
  assert.equal(byId['SE-014'].disposition, 'REJECT', 'no automatic tail trim');
  assert.match(byId['SE-009'].boundary, /只作参考/);

  const card = await readFile(cardPath, 'utf8');
  assert.match(card, /生成声音永远开启/);
  assert.match(card, /480p 就是最终画质/);
  assert.match(card, /默认模型以一页需求表“默认设置”为准/);
  assert.doesNotMatch(card, /默认 Seedance 2\.0/, 'default model must be referenced, not restated');
  assert.match(card, /裁不裁、能不能接受由用户判断/);
  assert.match(card, /候选方法/);
});
