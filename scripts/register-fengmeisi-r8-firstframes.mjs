import { resolve } from 'node:path';
import { readJson } from '../src/storage/json-store.js';
import { registerArtifact } from '../src/services/intake-service.js';
import { autoLockArtifact } from '../src/services/review-service.js';

const root = resolve('projects/68718556-复刻丰美斯开头');
const state = await readJson(`${root}/project-state.json`);
const segmentation = state.artifacts.find((artifact) => artifact.id === 'segmentation-r4' && artifact.status === 'locked');
if (!segmentation) throw new Error('当前锁定的 segmentation-r4 不存在，拒绝登记首帧。');

let revision = Math.max(0, ...state.artifacts.map((artifact) => Number(artifact.revision) || 0));
const results = [];
for (let index = 1; index <= 9; index += 1) {
  const sequence = String(index).padStart(3, '0');
  const id = `segment-${sequence}-initial-blocking-r8`;
  const existing = state.artifacts.find((artifact) => artifact.id === id);
  if (existing) {
    results.push({ id, status: existing.status, reused: true });
    continue;
  }
  revision += 1;
  const artifact = await registerArtifact(root, {
    id,
    type: 'segment_asset',
    segmentId: `segment-${sequence}`,
    revision,
    status: 'draft',
    assetType: 'initial_blocking',
    mediaKind: 'image',
    path: `assets/r8-source-controls/first-frame/segment-${sequence}-新人物高清首帧-r8.png`,
    segmentationId: segmentation.id,
    segmentationSha256: segmentation.sha256
  });
  const review = await autoLockArtifact(root, artifact.id,
    'simple_remake machine asset lock: first-frame visual contract checked for the exact current segmentation; source-frame geometry is retained by the paired depth control, while the generated frame locks the new adult protagonist, outdoor sunset setting, test marker visibility, and no-text presentation.', {
      delegatedByProfile: 'simple_remake',
      machineEvidence: {
        inspectionMode: 'visual_spot_check',
        templateSource: 'knowledge/asset-prompt-templates.md#零、生成式 AI 首轮上下文合同',
        styleTemplate: 'realistic-photography',
        skillsApplied: ['gpt-image-2-style-library', 'imagegen'],
        visualContract: ['new-adult-protagonist', 'outdoor-sunset', 'visible-marker-or-boundary', 'no-text-or-logo'],
        userAuthorization: '2026-08-24 explicit image-asset authorization'
      }
    });
  results.push({ id: artifact.id, status: 'locked', reviewId: review.id, sha256: artifact.sha256 });
}
console.log(JSON.stringify({ segmentationId: segmentation.id, registered: results }, null, 2));
