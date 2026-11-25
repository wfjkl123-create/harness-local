import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { canonicalModelName, packageFingerprint } from '../../src/domain/film-ledger.js';

const pkg = model => ({
  model, modeType: 'mixed2video', count: 1, prompt: '生成一段 8 秒的视频',
  images: [{ nodeId: 'i-1', url: 'https://example.test/a.png', name: '人物' }],
  videos: [], audios: [{ nodeId: 'a-1', url: 'https://example.test/a.mp3' }],
  settings: { duration: 8, ratio: '9:16', resolution: '1080p' }
});

// The fingerprint as computed before model names were canonicalised.
function legacyFingerprint(p) {
  const canonical = v => Array.isArray(v) ? `[${v.map(canonical).join(',')}]`
    : v && typeof v === 'object' ? `{${Object.keys(v).sort().map(k => `${JSON.stringify(k)}:${canonical(v[k])}`).join(',')}}`
    : JSON.stringify(v ?? null);
  const strip = list => list.map(({ nodeId, url }) => ({ nodeId, url }));
  const input = { model: p.model, modeType: p.modeType, count: p.count, prompt: p.prompt, images: strip(p.images), videos: strip(p.videos), audios: strip(p.audios), settings: p.settings };
  return createHash('sha256').update(canonical(input)).digest('hex');
}

test('case-only model-name rewrites by the canvas keep the fingerprint (2026-11-25 #5 S2a/S2b)', () => {
  assert.equal(packageFingerprint(pkg('magi-2')), packageFingerprint(pkg('MAGI-2')));
  assert.equal(packageFingerprint(pkg('wan 3.0 prime')), packageFingerprint(pkg('Wan 3.0 Prime')));
});

test('fingerprints already recorded with the canonical spelling are unchanged', () => {
  for (const model of ['MAGI-2', 'Wan 3.0 Prime', 'Wan 3.0', 'Seedance 2.5']) {
    assert.equal(packageFingerprint(pkg(model)), legacyFingerprint(pkg(model)));
  }
});

test('different models and unknown names still change the fingerprint', () => {
  assert.notEqual(packageFingerprint(pkg('Wan 3.0')), packageFingerprint(pkg('Wan 3.0 Prime')));
  assert.notEqual(packageFingerprint(pkg('magi-2')), packageFingerprint(pkg('magi-3')));
  assert.equal(canonicalModelName('Some New Model'), 'Some New Model');
  assert.equal(packageFingerprint(pkg('Some New Model')), legacyFingerprint(pkg('Some New Model')));
});
