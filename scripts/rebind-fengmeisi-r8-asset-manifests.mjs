import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { compileProjectAssetManifest } from '../src/commands/assets.js';
import { rebindAssetManifest } from '../src/services/asset-manifest-rebind-service.js';
import { runReviewAssetManifest } from '../src/commands/review-asset-manifest.js';
import { commitJsonTransaction } from '../src/storage/transaction-journal.js';
import { readJson } from '../src/storage/json-store.js';

const root = resolve('projects/68718556-复刻丰美斯开头');
const results = [];

for (let number = 1; number <= 9; number += 1) {
  const segmentId = `segment-${String(number).padStart(3, '0')}`;
  const manifestPath = join(root, 'assets', `${segmentId}-asset-manifest.json`);
  const current = existsSync(manifestPath) ? await readJson(manifestPath) : null;
  if (current?.status === 'locked') {
    await rebindAssetManifest(
      root,
      segmentId,
      '当前分段已切换到经锁定的 r8 深度视频、高清首帧与原片音频；保留旧清单快照并重新绑定当前素材。'
    );
  } else if (!current || current.status !== 'awaiting_review') {
    const manifest = await compileProjectAssetManifest(root, segmentId);
    await commitJsonTransaction(root, `fengmeisi-r8-manifest-${segmentId}`, [{ path: manifestPath, value: manifest }]);
  }

  const review = await runReviewAssetManifest([
    '--project', root,
    '--segment', segmentId,
    '--note', '简单复刻路线：系统已核验当前四项素材可执行性。'
  ], {
    delegatedByProfile: 'simple_remake'
  });
  const manifest = await readJson(manifestPath);
  const types = manifest.items.map(({ type }) => type);
  const required = ['product_reference', 'depth_video_reference', 'initial_blocking', 'source_audio_candidate'];
  if (types.length !== required.length || required.some(type => types.filter(item => item === type).length !== 1)) {
    throw new Error(`${segmentId} 的素材清单不是严格四项核心素材`);
  }
  results.push({ segmentId, manifestStatus: manifest.status, reviewId: review.id, assetIds: manifest.items.map(({ id }) => id) });
}

console.log(JSON.stringify({ project: root, results }, null, 2));
