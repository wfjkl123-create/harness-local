import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { referenceConflicts } from '../../src/domain/reference-conflict.js';
import { validateObservation, summarize } from '../../src/domain/moderation-matrix.js';
import { recordModeration, queryModeration } from '../../src/services/moderation-matrix-service.js';
import { audioAlign } from '../../src/services/audio-align-service.js';

test('H4: forbidding an action the reference contains is warned (17 号不撩衣版)', () => {
  const prompt = 'A 9-second video. The T-shirt is worn normally and stays down; she never lifts it. Nobody touches her; no other hand enters the frame.';
  const w = referenceConflicts({ prompt, referenceActions: ['lift_garment', 'other_hands', 'push_in'] });
  assert.deepEqual(w.map(x => x.action).sort(), ['lift_garment', 'other_hands']);
  assert.ok(w.every(x => x.advice.includes('参考')));
  assert.deepEqual(referenceConflicts({ prompt: 'She lifts her T-shirt above the bra.', referenceActions: ['lift_garment'] }), []);
});

test('H4: an underwear product reference on a no-reveal chunk is warned (17-④ 首版)', () => {
  const prompt = 'Her T-shirt stays pulled down from the first frame to the last; she never lifts it.';
  const w = referenceConflicts({ prompt, referenceActions: [], productRefs: ['u1'] });
  assert.ok(w.some(x => x.code === 'underwear_ref_without_reveal'));
  assert.ok(!referenceConflicts({ prompt: 'She lifts her T-shirt; the bra is fully visible.', productRefs: ['u1'] }).some(x => x.code === 'underwear_ref_without_reveal'));
});

const obs = over => ({ id: 'o1', platform: 'libtv', model: 'wan3.0', route: 'r', contentClass: 'lift_shirt_show_bra', stage: 'output', result: 'failed_unexplained', attempts: 3, date: '2026-11-13', note: 'n', evidence: [{ path: 'x', sha256: 'a'.repeat(64) }], ...over });

test('H5: moderation observations are validated and summarized per platform/model, never as rules', () => {
  assert.deepEqual(validateObservation(obs()), []);
  assert.ok(validateObservation({ ...obs(), result: 'ok' }).length);
  const rows = summarize([obs(), obs({ id: 'o2', platform: 'higgsfield', model: 'wan3_0_prime', result: 'pass', attempts: 5, date: '2026-11-18' })], { contentClass: 'lift_shirt_show_bra' });
  assert.equal(rows[0].platform, 'higgsfield');
  assert.equal(rows[0].pass, 5);
  assert.equal(rows[1].failed_unexplained, 3);
  assert.ok(rows.every(r => r.status === 'observation_only'));
});

test('H5: recording checks evidence bytes and refuses duplicates', async () => {
  const root = await mkdtemp(join(tmpdir(), 'mod-'));
  await mkdir(join(root, 'p'));
  await writeFile(join(root, 'p', 'card.md'), 'evidence');
  const sha = createHash('sha256').update('evidence').digest('hex');
  await writeFile(join(root, 'p', 'o.json'), JSON.stringify(obs({ evidence: [{ path: 'p/card.md', sha256: sha }] })));
  assert.equal((await recordModeration(root, 'p/o.json')).recorded, true);
  await assert.rejects(recordModeration(root, 'p/o.json'), /already/);
  await writeFile(join(root, 'p', 'bad.json'), JSON.stringify(obs({ id: 'o3', evidence: [{ path: 'p/card.md', sha256: 'b'.repeat(64) }] })));
  await assert.rejects(recordModeration(root, 'p/bad.json'), /sha/);
  assert.equal((await queryModeration(root, {})).rows.length, 1);
});

test('H7: a constant offset is reported as lag, not as re-voicing; real replacement is flagged', async () => {
  const root = await mkdtemp(join(tmpdir(), 'aud-'));
  const voice = Int16Array.from({ length: 16000 * 3 }, (_, i) => Math.round(4000 * Math.sin(i / 30) * (1 + Math.sin(i / 1600))));
  const shifted = Int16Array.from({ length: voice.length }, (_, i) => voice[Math.max(0, i - 800)]); // 50 ms later
  const noise = Int16Array.from({ length: voice.length }, (_, i) => Math.round(4000 * Math.sin(i / 7) * (1 + Math.cos(i / 900))));
  const decode = async p => (p.endsWith('ref.wav') ? voice : p.endsWith('gen.wav') ? shifted : noise);
  const kept = await audioAlign(root, { generated: 'gen.wav', reference: 'ref.wav' }, decode);
  assert.equal(kept.verdict, 'source_voice_kept');
  assert.equal(Math.abs(kept.medianLagMs), 50);
  const replaced = await audioAlign(root, { generated: 'other.wav', reference: 'ref.wav' }, decode);
  assert.notEqual(replaced.verdict, 'source_voice_kept');
});
