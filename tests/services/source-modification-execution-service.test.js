import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildLibTvVideoPlan } from '../../src/services/libtv-video-generation-service.js';
import { hasVisibleProductFact, inspectSourceModificationExecutionPackage } from '../../src/services/source-modification-execution-service.js';
import { buildSourceModificationCanvasBatch } from '../../src/services/source-modification-canvas-batch-service.js';

const repositoryRoot = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const projectRoot = resolve(repositoryRoot, 'tests/fixtures/project-snapshots/mom-bra-first34-koc-remake-001');
const projectUuid = '1a3e7c6005284919bca812296f7c22b7';

const cases = [
  ['segment-001-unit-001-mask-v3', '001', ['identity-reference-face-closeup-001', 'product-reference-reviewed-001'], 'segment-001-SF001-face-product-mask-reference-v2', [0, 33]],
  ['segment-001-unit-002-mask-v3', '002', ['identity-reference-face-closeup-001', 'product-reference-reviewed-001'], 'segment-001-SF002-face-product-mask-reference-v2', [0, 87]],
  ['segment-001-unit-003-mask-v3', '003', ['identity-reference-face-closeup-001', 'product-reference-reviewed-001'], 'segment-001-SF003-face-product-mask-reference-v2', [0, 67]],
  ['segment-001-unit-004-mask-v3', '004', ['identity-reference-face-closeup-001', 'product-reference-reviewed-001'], 'segment-001-SF004-face-product-mask-reference-v2', [7, 54]]
];

test('source-modification packages bind tight-mask face-and-product controls at the current 480p audio-enabled video-edit surface', async () => {
  for (const [unitId, code, expectedImages, expectedVideo, expectedTransportRange] of cases) {
    const nodeName = `mom-bra-s001-${code}-mask-v3`;
    const inspected = await inspectSourceModificationExecutionPackage(projectRoot, unitId, { libtvProjectUuid: projectUuid, nodeName });
    assert.equal(inspected.input.resolution, '480p');
    assert.equal(inspected.input.generateAudio, true);
    assert.deepEqual(inspected.fingerprint.inputMedia.images.map(item => item.id), expectedImages);
    assert.equal(inspected.fingerprint.inputMedia.videos[0].id, expectedVideo);
    assert.deepEqual(
      [inspected.fingerprint.outputCore.transportFrameStartInclusive, inspected.fingerprint.outputCore.transportFrameEndExclusive],
      expectedTransportRange
    );
    const plan = await buildLibTvVideoPlan(projectRoot, unitId, {
      projectUuid, nodeName, model: 'Seedance 2.5', sourceNamespace: `canvas-${code}test`,
      inspect: (...args) => inspectSourceModificationExecutionPackage(...args)
    });
    assert.equal(plan.modeType, 'videoEdit2video');
    assert.equal(plan.runCommand.includes('--run'), true);
    assert.equal(plan.createCommand.includes('resolution=480p'), true);
    assert.equal(plan.createCommand.includes('enableSound=on'), true);
    assert.equal(plan.createCommand.includes('duration_auto=0'), true);
    assert.equal(plan.createCommand.includes('multi_shots=on'), false);
  }
});

test('batch canvas plan binds four newly named mask controls and reuses the two replacement images once each', async () => {
  const batch = await buildSourceModificationCanvasBatch(projectRoot, {
    projectUuid,
    unitIds: cases.map(([unitId]) => unitId),
    nodeNames: Object.fromEntries(cases.map(([unitId, code]) => [unitId, `mom-bra-s001-${code}-mask-v3`]))
  });
  assert.equal(batch.sharedUploads.length, 2);
  assert.equal(batch.preflightMedia.length, 6);
  assert.deepEqual(batch.preflightMedia.map(item => item.name), [
    's001-face', 's001-product', 's001-001-control-mask-v2', 's001-002-control-mask-v2', 's001-003-control-mask-v2', 's001-004-control-mask-v2'
  ]);
  assert.equal(batch.nodes.length, 4);
  for (const node of batch.nodes) {
    assert.equal(node.plan.createCommand.includes('--run'), false);
    assert.equal(node.plan.createCommand.includes('resolution=480p'), true);
    assert.equal(node.plan.createCommand.includes('enableSound=on'), true);
  }
});

test('batch canvas plan accepts a source-aligned subset and discovers the shared product after a face-only unit', async () => {
  const unitIds = [
    'segment-002-unit-002-mask-v1',
    'segment-002-unit-001-mask-v1',
    'segment-002-unit-003-mask-v1',
    'segment-002-unit-004-mask-v1'
  ];
  const batch = await buildSourceModificationCanvasBatch(projectRoot, {
    projectUuid,
    unitIds,
    nodeNames: Object.fromEntries(unitIds.map((unitId, index) => [unitId, `mom-bra-s002-${String(index + 1).padStart(3, '0')}-mask-v1`]))
  });
  assert.equal(batch.sharedUploads.length, 2);
  assert.deepEqual(batch.preflightMedia.map(item => item.name), [
    's001-face', 's001-product', 's002-006-control-mask-v2', 's002-005-control-mask-v2', 's002-007-control-mask-v2', 's002-008-control-mask-v2'
  ]);
  assert.equal(batch.nodes[0].plan.mediaUploads.length, 2, 'the face-only row must not bind a product image');
  assert.equal(batch.nodes[1].plan.mediaUploads.length, 3, 'a visible-product row must bind both replacement images');
  assert.equal(batch.action, 'upload 6 approved sources, create 4 video nodes, and read every node back');
});

test('batch canvas plan permits a single independently editable source unit', async () => {
  const unitId = 'segment-002-unit-001-mask-v1';
  const batch = await buildSourceModificationCanvasBatch(projectRoot, {
    projectUuid,
    unitIds: [unitId],
    nodeNames: { [unitId]: 'mom-bra-s002-single-mask-v1' }
  });
  assert.equal(batch.nodes.length, 1);
  assert.equal(batch.preflightMedia.length, 3);
  assert.equal(batch.action, 'upload 3 approved sources, create 1 video nodes, and read every node back');
});

test('product-only controls compile without an identity upload while native audio remains enabled', async () => {
  const unitId = 'segment-003-unit-003-mask-v1';
  const inspected = await inspectSourceModificationExecutionPackage(projectRoot, unitId, {
    libtvProjectUuid: projectUuid,
    nodeName: 'mom-bra-s003-011-mask-v1'
  });
  assert.deepEqual(inspected.fingerprint.inputMedia.images.map(item => item.id), ['product-reference-reviewed-001']);
  assert.equal(inspected.fingerprint.inputMedia.videos[0].id, 'segment-003-SF011-face-product-mask-reference-v2');
  assert.equal(inspected.input.generateAudio, true);
  assert.equal(inspected.input.enableSound, true);
  assert.deepEqual(inspected.fingerprint.targets, { face: false, product: true });

  const batch = await buildSourceModificationCanvasBatch(projectRoot, {
    projectUuid,
    unitIds: ['segment-003-unit-003-mask-v1', 'segment-003-unit-005-mask-v1'],
    nodeNames: {
      'segment-003-unit-003-mask-v1': 'mom-bra-s003-011-mask-v1',
      'segment-003-unit-005-mask-v1': 'mom-bra-s003-013-mask-v1'
    }
  });
  assert.equal(batch.sharedUploads.length, 1);
  assert.deepEqual(batch.preflightMedia.map(item => item.name), [
    's001-product',
    's003-011-control-mask-v2',
    's003-013-control-mask-v2'
  ]);
  assert.equal(batch.nodes.every(node => node.plan.createCommand.includes('enableSound=on')), true);
});

test('a negated product observation does not create a product target', () => {
  assert.equal(hasVisibleProductFact('末帧为另一名侧身女性的可见原脸和浅色普通上衣；未见手持内衣。'), false);
  assert.equal(hasVisibleProductFact('手持内衣的网纱与下围清晰可见。'), true);
});
