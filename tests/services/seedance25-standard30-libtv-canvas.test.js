import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildLibTvVideoPlan } from '../../src/services/libtv-video-generation-service.js';
import { inspectSeedance25Standard30ExecutionPackage } from '../../src/services/seedance25-standard30-execution-service.js';

const repositoryRoot = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const projectRoot = resolve(repositoryRoot, 'tests/fixtures/project-snapshots/seven-level-buckle-depth-remake-001');
const projectUuid = 'a'.repeat(32);
const unitId = 'seedance25-standard30-030-060-v3';
const nodeName = 'source-030-060-seedance25-standard30-v3';

test('rejects the historical standard30 package because its model prompt still contains audit-only media metadata', async () => {
  await assert.rejects(
    () => inspectSeedance25Standard30ExecutionPackage(projectRoot, unitId, {
      libtvProjectUuid: projectUuid, nodeName
    }),
    /INTERNAL_MEDIA_BINDING_METADATA_IN_EXECUTION_PROMPT/
  );
});

test('refuses to prepare a canvas node from the historical standard30 package', async () => {
  const inspect = (...args) => inspectSeedance25Standard30ExecutionPackage(...args);
  await assert.rejects(
    () => buildLibTvVideoPlan(projectRoot, unitId, {
      projectUuid, nodeName, model: 'Seedance 2.5', sourceNamespace: 'canvas-standard30test', inspect
    }),
    /INTERNAL_MEDIA_BINDING_METADATA_IN_EXECUTION_PROMPT/
  );
});
