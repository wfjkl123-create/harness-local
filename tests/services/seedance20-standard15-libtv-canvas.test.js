import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildLibTvVideoPlan } from '../../src/services/libtv-video-generation-service.js';
import { inspectSeedance20Standard15ExecutionPackage } from '../../src/services/seedance20-standard15-execution-service.js';

const repositoryRoot = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const projectRoot = resolve(repositoryRoot, 'tests/fixtures/project-snapshots/seven-level-buckle-depth-remake-001');
const projectUuid = 'a'.repeat(32);
const unitId = 'seedance20-standard15-030-045-v8';
const nodeName = 'source-030-045-seedance20-standard15-v8-dialogue-only';

test('rejects the historical v8 package because its model prompt still contains audit-only media metadata', async () => {
  await assert.rejects(
    () => inspectSeedance20Standard15ExecutionPackage(projectRoot, unitId, {
      libtvProjectUuid: projectUuid, nodeName
    }),
    /INTERNAL_MEDIA_BINDING_METADATA_IN_EXECUTION_PROMPT/
  );
});

test('rejects the locked historical v7 package after the corrected dialogue-only v8 package supersedes it', async () => {
  await assert.rejects(
    () => inspectSeedance20Standard15ExecutionPackage(projectRoot, 'seedance20-standard15-030-045-v7', {
      libtvProjectUuid: projectUuid, nodeName: 'source-030-045-seedance20-standard15-v7-dialogue-only'
    }),
    /superseded by locked artifact prompt-seedance20-standard15-030-045-v8-package/
  );
});

test('refuses to prepare a canvas node from the historical v8 package', async () => {
  await assert.rejects(
    () => buildLibTvVideoPlan(projectRoot, unitId, {
      projectUuid, nodeName, model: 'Seedance 2.0 VIP', sourceNamespace: 'canvas-standard15',
      inspect: (...args) => inspectSeedance20Standard15ExecutionPackage(...args)
    }),
    /INTERNAL_MEDIA_BINDING_METADATA_IN_EXECUTION_PROMPT/
  );
});
