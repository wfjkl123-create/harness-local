import '../helpers/clean-temp.js';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { applyGenerationInputPolicy } from '../../src/services/generation-input-policy-service.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveSharedExecutionRequirements, assertSharedExecutionSettings } from '../../src/services/shared-execution-requirements-service.js';
import { buildLibTvVideoPlan, verifyPreparedLibTvNode } from '../../src/services/libtv-video-generation-service.js';
import { mechanicalAssetPromptInternals } from '../../src/services/mechanical-asset-prompt-service.js';

const projectId = 'project-a';
const scopeId = 'segment-001';
const override = (requirement, value) => ({ requirement, value, projectId, scopeId, sourceReference: 'current-conversation:user-request-2', requestText: `For this node explicitly use ${requirement}=${value}.` });
const context = { projectId, scopeId, executionRequirementOverrides: { generatedAudio: override('generatedAudio', false), resolution: override('resolution', '720p') } };

test('one source defaults to audio on and 480p across independent new scopes', () => {
  for (const scopeId of ['project-a', 'project-b']) {
    const settings = resolveSharedExecutionRequirements({ scopeId });
    assert.equal(settings.generatedAudio, true);
    assert.equal(settings.resolution, '480p');
  }
  assert.throws(() => assertSharedExecutionSettings({ enableSound: 'off', resolution: '480p', sourceAudio: true }), /generated audio/);
  assert.throws(() => assertSharedExecutionSettings({ enableSound: 'on', resolution: '720p' }), /480p/);
});

test('current explicit exception is usable, while missing or different scope evidence is rejected', () => {
  assert.equal(assertSharedExecutionSettings({ enableSound: 'off', resolution: '720P' }, context).generatedAudio, false);
  assert.throws(() => assertSharedExecutionSettings({ enableSound: 'off' }, { ...context, scopeId: 'segment-002' }), /matching current projectId and scopeId/);
  assert.throws(() => resolveSharedExecutionRequirements({ scopeId, executionRequirementOverrides: { generatedAudio: { ...override('generatedAudio', false), requestText: '' } } }), /explicit user request/);
  assert.throws(() => assertSharedExecutionSettings({ enableSound: 'on', generateAudio: false }), /conflict/);
});

test('readback requires actual fields and rejects a plan/readback pair that both disable sound', async () => {
  const settings = { model: 'Seedance 2.0 VIP', enableSound: 'off', resolution: '480p' };
  assert.throws(() => mechanicalAssetPromptInternals.verifyGeneratorReadback({ data: { params: { settings } } }, { name: 'n', clipKey: 'v', replacementKeys: ['i'], prompt: '', settings }), /generated audio/);
  await assert.rejects(verifyPreparedLibTvNode({ runner: async () => ({ code: 0, stdout: JSON.stringify({ data: { params: { model: 'Seedance 2.0 VIP', settings } } }) }), root: '/tmp', commands: [], nodeKey: 'n', plan: { segmentId: scopeId, projectUuid: 'a'.repeat(32), model: settings.model, fingerprint: { generationContract: { request: { enableSound: false, resolution: '480p' } } } } }), /generated audio/);
  assert.throws(() => assertSharedExecutionSettings({}, { requireExplicit: true }), /actual execution readback/);
});

test('LibTV blocks unauthorized off and high resolution before commands, preserves scoped explicit exceptions', async () => {
  const make = executionRequirements => ({ fingerprint: { sha256: 'a'.repeat(64), generationContract: { provider: 'libtv', transport: 'official_cli', projectUuid: 'b'.repeat(32), nodeName: 'node-1', model: 'Seedance 2.0 VIP', request: { duration: 4, ratio: '9:16', resolution: '720p', enableSound: false, count: 1 }, executionRequirements } }, input: { prompt: 'test', duration: 4, ratio: '9:16', resolution: '720p', generateAudio: false, imageInputs: [], videoInputs: [], audioInputs: [] } });
  await assert.rejects(buildLibTvVideoPlan('/tmp', scopeId, { model: 'Seedance 2.0 VIP', projectUuid: 'b'.repeat(32), nodeName: 'node-1', inspect: async () => make() }), /generated audio/);
  const root = await mkdtemp(join(tmpdir(), 'shared-project-scope-'));
  await writeFile(join(root, 'project-state.json'), JSON.stringify({ projectId }));
  const plan = await buildLibTvVideoPlan(root, scopeId, { model: 'Seedance 2.0 VIP', projectUuid: 'b'.repeat(32), nodeName: 'node-1', inspect: async () => { const inspected = make(context); delete inspected.input.generateAudio; return inspected; } });
  assert.ok(plan.createCommand.includes('enableSound=off'));
  assert.ok(plan.createCommand.includes('resolution=720p'));
  assert.equal(plan.createCommand.includes('--run'), false);
  await writeFile(join(root, 'project-state.json'), JSON.stringify({ projectId: 'project-b' }));
  await assert.rejects(buildLibTvVideoPlan(root, scopeId, { model: 'Seedance 2.0 VIP', projectUuid: 'b'.repeat(32), nodeName: 'node-1', inspect: async () => make(context) }), /matching current projectId and scopeId/);
  let remoteCalls = 0;
  await assert.rejects(verifyPreparedLibTvNode({ root, plan, nodeKey: 'node-1', commands: [], runner: async () => { remoteCalls++; throw new Error('must not call'); } }), /matching current projectId and scopeId/);
  assert.equal(remoteCalls, 0);
});


test('post-generation delivery audio strategies are forbidden whatever the audio type alias', () => {
 const approvedSourceAudio = { artifactId: 'original', sha256: 'a'.repeat(64) };
 for (const type of ['timing_audio_reference', 'dialogue_audio_reference']) {
  const item = { id: 'original', type, mediaKind: 'audio', sha256: approvedSourceAudio.sha256 };
  for (const strategy of ['external_remux', 'preserve_source_audio_exact']) assert.throws(() => applyGenerationInputPolicy([item], { audioExecutionPlan: { strategy, generateAudio: true, approvedSourceAudio } }), /该策略已被用户禁止/);
  assert.equal(applyGenerationInputPolicy([item], { audioExecutionPlan: { strategy: 'reference_guided', generateAudio: true, approvedSourceAudio } })[0].generationInputAllowed, undefined);
 }
});


test('explicit project-wide settings inherit only inside that project without another approval', () => {
 const project = { projectId, scopeId: 'segment-002', executionRequirementOverrides: {
 generatedAudio: { ...override('generatedAudio', false), scopeType: 'project', scopeId: '*' }
 }};
 assert.equal(assertSharedExecutionSettings({ enableSound: false }, project).generatedAudio, false);
 assert.throws(() => assertSharedExecutionSettings({ enableSound: false }, { ...project, projectId: 'different' }), /matching current/);
 assert.throws(() => assertSharedExecutionSettings({ enableSound: false }, { ...project, executionRequirementOverrides: {generatedAudio: {...project.executionRequirementOverrides.generatedAudio, scopeType: undefined}}}), /matching current/);
});
