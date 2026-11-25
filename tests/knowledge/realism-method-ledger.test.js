import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, isAbsolute, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ledgerUrl = new URL('../../docs/research/realism-method-ledger.json', import.meta.url);
const schemaUrl = new URL('../../schemas/realism-method-ledger.schema.json', import.meta.url);
const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

test('realism method ledger has a declared evidence denominator and zero undisposed methods', async () => {
  const ledger = JSON.parse(await readFile(ledgerUrl, 'utf8'));
  const allowed = new Set(['ADOPT', 'CONDITIONAL_ADOPT', 'EXPERIMENT', 'REJECT', 'ALREADY_COVERED', 'UNVERIFIED']);
  assert.equal(ledger.kind, 'realism_method_ledger_v1');
  assert.equal(ledger.sources.length, 10);
  assert.ok(ledger.methods.length >= 40);
  assert.equal(new Set(ledger.sources.map(item => item.sourceId)).size, ledger.sources.length);
  assert.equal(new Set(ledger.methods.map(item => item.methodId)).size, ledger.methods.length);
  const sourceIds = new Set(ledger.sources.map(item => item.sourceId));
  for (const method of ledger.methods) {
    assert.ok(allowed.has(method.disposition), `${method.methodId} disposition`);
    assert.ok(method.sourceEvidence.length > 0, `${method.methodId} evidence`);
    assert.ok(method.sourceEvidence.every(item => sourceIds.has(item.sourceId) && item.locator.trim()), `${method.methodId} source linkage`);
    assert.ok(method.trigger.trim() && method.boundary.trim() && method.currentCoverage.trim(), `${method.methodId} routing fields`);
    assert.ok(method.implementationFiles.length > 0, `${method.methodId} implementation destination`);
    for (const implementationFile of method.implementationFiles) {
      const path = isAbsolute(implementationFile) ? implementationFile : resolve(repoRoot, implementationFile);
      assert.equal(existsSync(path), true, `${method.methodId} implementation path must exist: ${implementationFile}`);
    }
    assert.ok(method.testIds.length > 0, `${method.methodId} test or explicit experiment destination`);
    for (const testId of method.testIds) {
      if (testId.startsWith('PLANNED')) continue;
      const path = isAbsolute(testId) ? testId : resolve(repoRoot, testId);
      assert.equal(existsSync(path), true, `${method.methodId} implemented test path must exist: ${testId}`);
    }
  }
});

test('realism method ledger schema publishes the same closed disposition vocabulary', async () => {
  const schema = JSON.parse(await readFile(schemaUrl, 'utf8'));
  const dispositions = schema.properties.methods.items.properties.disposition.enum;
  assert.deepEqual(dispositions, ['ADOPT', 'CONDITIONAL_ADOPT', 'EXPERIMENT', 'REJECT', 'ALREADY_COVERED', 'UNVERIFIED']);
  assert.equal(schema.properties.sources.minItems, 10);
});

test('replication workflows treat four-view boards as conditional Shot coverage, not a universal default', async () => {
  const paths = [
    'knowledge/replication-library/workflows/00-replication-backbone.md',
    'knowledge/replication-library/workflows/02-outfit-change-replication.md',
    'knowledge/replication-library/workflows/03-dance-replication.md'
  ];
  const combined = (await Promise.all(paths.map(path => readFile(resolve(repoRoot, path), 'utf8')))).join('\n');
  for (const forbidden of ['**人物四视图**', '角色定妆照 → 四视图', '场景图 + 人物四视图']) {
    assert.equal(combined.includes(forbidden), false, `fixed four-view default must stay retired: ${forbidden}`);
  }
  assert.match(combined, /Shot 覆盖/);
});
