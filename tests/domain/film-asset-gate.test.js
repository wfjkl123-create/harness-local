import test from 'node:test';
import assert from 'node:assert/strict';
import { assetGateFindings, withFindings } from '../../src/domain/film-asset-gate.js';

const img = nodeId => ({ nodeId });

test('unregistered images and any unbuilt image (character, product or scene) are blocked', () => {
  const manifest = { assets: {
    'i-face': { role: 'character', built: true },
    'i-card': { role: 'character', built: false },
    'i-bra': { role: 'product', built: false },
    'i-room': { role: 'scene', built: true },
    'i-photo': { role: 'scene', built: false }
  } };
  const findings = assetGateFindings([img('i-face'), img('i-card'), img('i-bra'), img('i-room'), img('i-photo'), img('i-new')], manifest);
  assert.deepEqual(findings.map(f => [f.code, f.ref]), [
    ['asset_not_built', 'i-card'], ['asset_not_built', 'i-bra'], ['asset_not_built', 'i-photo'], ['asset_unregistered', 'i-new']
  ]);
  assert.ok(findings.every(f => f.level === 'BLOCK'));
});

test('withFindings keeps the preflight counters consistent', () => {
  const base = { pass: true, blocks: 0, warnings: 1, findings: [{ level: 'WARN', code: 'w' }] };
  assert.equal(withFindings(base, []), base);
  const merged = withFindings(base, [{ level: 'BLOCK', code: 'b' }]);
  assert.deepEqual([merged.pass, merged.blocks, merged.warnings], [false, 1, 1]);
});
