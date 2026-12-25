import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

import { initializeProject } from '../../src/services/project-service.js';
import { registerArtifact } from '../../src/services/intake-service.js';
import { approveArtifact, submitForReview } from '../../src/services/review-service.js';
import {
  authorCanonicalPromptSource,
  verifyCanonicalPromptSourceForCompilation
} from '../../src/services/canonical-prompt-source-service.js';
import { repairCanonicalSourceCrossStageSupersession } from '../../src/services/artifact-lineage-repair-service.js';
import { sha256File } from '../../src/storage/checksum.js';
import { readJson, writeJsonAtomic } from '../../src/storage/json-store.js';

async function lockedArtifact(root, descriptor, body) {
  await writeFile(join(root, descriptor.path), body);
  await registerArtifact(root, { ...descriptor, revision: 1, status: 'draft' });
  await submitForReview(root, descriptor.id);
  await approveArtifact(root, descriptor.id, `approve ${descriptor.id}`);
  const state = await readJson(join(root, 'project-state.json'));
  return state.artifacts.find(item => item.id === descriptor.id);
}

test('authors an immutable canonical Skill provenance artifact and verifies exact source bytes', async () => {
  const root = await mkdtemp(join(tmpdir(), 'canonical-prompt-source-'));
  await initializeProject(root, {
    projectId: 'CANONICAL-SOURCE-1', workflowVersion: 2,
    realismContractsVersion: 2, realismContractsWriteMode: 'enabled'
  });
  await mkdir(join(root, 'prompts', 'segment-001'), { recursive: true });
  await mkdir(join(root, 'segments'), { recursive: true });
  const narration = await lockedArtifact(root, {
    id: 'director-ir-segment-001', type: 'script', segmentId: 'segment-001',
    path: 'segments/director-ir-segment-001.json'
  }, '{"kind":"director_ir_fixture","observable":"她听见门响后才抬眼"}\n');
  const authored = await authorCanonicalPromptSource(root, {
    segmentId: 'segment-001',
    sourceBody: '她听见门响后才抬眼，目光先到，头部晚半拍跟上。\n',
    inputIrArtifactIds: [narration.id],
    lockedAssetArtifactIds: [],
    loadedReferencePaths: ['SKILL.md'],
    authorExecution: {
      taskId: 'codex-task-canonical-source-1',
      outputId: 'assistant-output-canonical-source-1',
      completedAt: '2026-09-04T00:00:00.000Z'
    }
  });
  assert.equal(authored.artifact.type, 'canonical_prompt_source');
  assert.equal(authored.artifact.status, 'locked');
  assert.equal(authored.promptArtifact.type, 'seedance_prompt');
  assert.equal(authored.promptArtifact.status, 'locked');
  assert.equal(authored.promptArtifact.canonicalAuthorEventId, authored.source.authorEvent.id);
  assert.equal(authored.source.authorEvent.route, 'canonical_skill_author_service');
  assert.equal(authored.source.authorEvent.proofLevel, 'system_route_and_byte_integrity');
  assert.equal(authored.source.sourceBodyOrigin, 'caller_supplied_unverified');
  assert.equal(authored.source.sourceBody, '她听见门响后才抬眼，目光先到，头部晚半拍跟上。\n');
  assert.equal(authored.source.loadedReferences[0].path, 'SKILL.md');

  const state = await readJson(join(root, 'project-state.json'));
  const verified = await verifyCanonicalPromptSourceForCompilation(root, state, authored.promptArtifact);
  assert.equal(verified.artifact.id, authored.artifact.id);
  const persisted = JSON.parse(await readFile(join(root, authored.artifact.path), 'utf8'));
  assert.equal(persisted.sourceBodySha256, authored.source.sourceBodySha256);

  const repeated = await authorCanonicalPromptSource(root, {
    segmentId: 'segment-001',
    sourceBody: '她听见门响后才抬眼，目光先到，头部晚半拍跟上。\n',
    inputIrArtifactIds: [narration.id],
    lockedAssetArtifactIds: [],
    loadedReferencePaths: ['SKILL.md'],
    authorExecution: {
      taskId: 'codex-task-canonical-source-1',
      outputId: 'assistant-output-canonical-source-1',
      completedAt: '2026-09-04T00:00:00.000Z'
    }
  });
  assert.equal(repeated.reused, true);
  assert.equal(repeated.promptArtifact.id, authored.promptArtifact.id);
});

test('rejects direct artifact wrapping without overstating caller-supplied body authorship', async () => {
  const root = await mkdtemp(join(tmpdir(), 'canonical-prompt-posthoc-'));
  await initializeProject(root, {
    projectId: 'CANONICAL-POSTHOC-1', workflowVersion: 2,
    realismContractsVersion: 2, realismContractsWriteMode: 'enabled'
  });
  await mkdir(join(root, 'prompts', 'segment-001'), { recursive: true });
  const prompt = await lockedArtifact(root, {
    id: 'arbitrary-prompt-v1', type: 'seedance_prompt', segmentId: 'segment-001',
    path: 'prompts/segment-001/arbitrary.txt'
  }, '这是一条没有 canonical author route 证据的旧提示词。\n');
  await assert.rejects(authorCanonicalPromptSource(root, {
    segmentId: 'segment-001',
    sourcePromptArtifactId: prompt.id
  }), /direct wrapping/);
});

test('refuses canonical source writes on legacy or read-only profiles', async () => {
  const root = await mkdtemp(join(tmpdir(), 'canonical-prompt-source-legacy-'));
  await initializeProject(root, { projectId: 'CANONICAL-LEGACY-1', workflowVersion: 2 });
  await assert.rejects(authorCanonicalPromptSource(root, {}), /realismContractsVersion 2/);
});


for (const compiledStage of ['compiled_execution', 'compiled']) {
test(`canonical source successors never inherit ${compiledStage} scope; official recovery archives an existing wrong-stage pointer`, async () => {
  const root = await mkdtemp(join(tmpdir(), 'canonical-source-stage-'));
  await initializeProject(root, { projectId: 'CANONICAL-STAGE', workflowVersion: 2,
    realismContractsVersion: 2, realismContractsWriteMode: 'enabled' });
  await mkdir(join(root, 'prompts/segment-001'), { recursive: true });
  const ir = await lockedArtifact(root, { id: 'director-fixture', type: 'script', segmentId: 'segment-001',
    path: 'prompts/segment-001/director.json' }, '{"kind":"director_fixture"}');
  const input = { segmentId: 'segment-001', sourceBody: '奶奶静默低头，女儿看向奶奶。',
    inputIrArtifactIds: [ir.id], lockedAssetArtifactIds: [], loadedReferencePaths: ['SKILL.md'],
    authorExecution: { taskId: 'author-fixture', outputId: 'source-first', completedAt: '2026-10-09T00:00:00Z' } };
  const first = await authorCanonicalPromptSource(root, input);
  await writeFile(join(root, 'prompts/segment-001/compiled.txt'), '女儿看向奶奶。');
  await registerArtifact(root, { id: 'compiled-stage', type: 'seedance_prompt', segmentId: 'segment-001',
    revision: 20, status: 'draft', path: 'prompts/segment-001/compiled.txt', promptStage: compiledStage,
    ...(compiledStage === 'compiled_execution' ? { scopeKey: 'compiled_execution' } : {}) });
  await submitForReview(root, 'compiled-stage');
  await approveArtifact(root, 'compiled-stage', 'fixture compiled stage');
  const second = await authorCanonicalPromptSource(root, { ...input, sourceBody: '奶奶静默低头，女儿举起内裤。',
    authorExecution: { ...input.authorExecution, outputId: 'source-second' } });
  assert.equal(second.promptArtifact.supersedesArtifactId, first.promptArtifact.id);
  assert.notEqual(second.promptArtifact.supersedesArtifactId, 'compiled-stage');
  const reused = await authorCanonicalPromptSource(root, { ...input, sourceBody: '奶奶静默低头，女儿举起内裤。',
    authorExecution: { ...input.authorExecution, outputId: 'source-second' } });
  assert.equal(reused.reused, true);
  const state = await readJson(join(root, 'project-state.json'));
  state.artifacts.find(a => a.id === second.promptArtifact.id).supersedesArtifactId = 'compiled-stage';
  await writeJsonAtomic(join(root, 'project-state.json'), state); // Isolated regression fixture recreates already-published bug.
  const originalSource = await readFile(join(root, second.promptArtifact.path), 'utf8');
  await assert.rejects(authorCanonicalPromptSource(root, input), /cannot supersede a different scope/);
  const reviewPath = join(root, 'reviews', `${second.promptArtifact.lockedByReviewId}.json`);
  const officialReview = await readJson(reviewPath);
  await writeJsonAtomic(reviewPath, { ...officialReview, authorEventId: 'wrong-author-event' });
  await assert.rejects(repairCanonicalSourceCrossStageSupersession(root, {
    artifactId: second.promptArtifact.id, priorArtifactId: 'compiled-stage', note: 'reject wrong author receipt' }), /exact official author publication receipts/);
  await writeJsonAtomic(reviewPath, officialReview);
  const publicationPath = join(root, second.artifact.path);
  const originalPublication = await readJson(publicationPath);
  const publicationReviewPath = join(root, 'reviews', `${second.artifact.lockedByReviewId}.json`);
  const originalPublicationReview = await readJson(publicationReviewPath);
  for (const change of [
    { authorEvent: { ...originalPublication.authorEvent, route: 'manual_noncanonical_route' } },
    { projectId: 'WRONG-PROJECT' }, { segmentId: 'WRONG-SEGMENT' }
  ]) {
    await writeJsonAtomic(publicationPath, { ...originalPublication, ...change });
    const tamperedState = structuredClone(state);
    const publicationSha = await sha256File(publicationPath);
    tamperedState.artifacts.find(a => a.id === second.artifact.id).sha256 = publicationSha;
    await writeJsonAtomic(join(root, 'project-state.json'), tamperedState);
    await writeJsonAtomic(publicationReviewPath, { ...originalPublicationReview,
      submittedArtifactSha256: publicationSha, artifactSha256: publicationSha });
    await assert.rejects(repairCanonicalSourceCrossStageSupersession(root, {
      artifactId: second.promptArtifact.id, priorArtifactId: 'compiled-stage', note: 'reject locked noncanonical publication' }),
      /authorEvent.route|publication bytes do not bind/);
  }
  await writeJsonAtomic(publicationPath, originalPublication);
  await writeJsonAtomic(publicationReviewPath, originalPublicationReview);
  await writeJsonAtomic(join(root, 'project-state.json'), state);
  const receipt = await repairCanonicalSourceCrossStageSupersession(root, {
    artifactId: second.promptArtifact.id, priorArtifactId: 'compiled-stage', note: 'recover exact fixture author-stage bug' });
  assert.equal(receipt.removedSupersedesArtifactId, 'compiled-stage');
  assert.equal(await readFile(join(root, second.promptArtifact.path), 'utf8'), originalSource);
  const repaired = await readJson(join(root, 'project-state.json'));
  assert.ok(repaired.artifacts.some(a => a.id === 'compiled-stage'));
  assert.equal(repaired.artifacts.find(a => a.id === second.promptArtifact.id).supersedesArtifactId, undefined);
  await assert.rejects(repairCanonicalSourceCrossStageSupersession(root, {
    artifactId: second.promptArtifact.id, priorArtifactId: 'compiled-stage', note: 'do not repeat recovery' }), /exact official source/);
});
}
