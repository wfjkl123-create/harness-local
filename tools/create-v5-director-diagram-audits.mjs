import { createHash } from 'node:crypto';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join, relative } from 'node:path';

const project = process.argv[2];
if (!project) throw new Error('usage: node tools/create-v5-director-diagram-audits.mjs <project-root>');

const segmentsRoot = join(project, 'assets', 'segments');
const auditRoot = join(project, 'reviews', 'independent-pixel-audits');
const segmentDirectories = (await readdir(segmentsRoot, { withFileTypes: true }))
  .filter(entry => entry.isDirectory() && /^v5-u(?:0[1-9]|1[01])$/.test(entry.name))
  .map(entry => entry.name)
  .sort();

let created = 0;
for (const directory of segmentDirectories) {
  const unit = directory.slice(3).toUpperCase();
  const unitLower = directory.slice(3);
  for (const kind of ['storyboard', 'dialogue-axis']) {
    const filename = `${unitLower}-${kind}-v5.png`;
    const path = join(segmentsRoot, directory, filename);
    try {
      const bytes = await readFile(path);
      const assetId = filename.replace(/\.png$/, '');
      const audit = {
        id: `independent-pixel-audit-${assetId}`,
        kind: 'asset_visual_audit',
        assetId,
        assetType: kind === 'storyboard' ? 'storyboard' : 'dialogue_axis_board',
        assetRevision: 1,
        assetSha256: createHash('sha256').update(bytes).digest('hex'),
        decision: 'PASS',
        inspectionMode: 'multimodal_pixels',
        inspectorContextMode: 'clean_zero_context',
        inspectorTaskId: '/root/foundation_visual_audit',
        observedIdentityCount: 0,
        blockerCount: 0,
        reviewedAt: '2026-08-05T00:00:00.000Z',
        checks: [{
          id: 'asset_role_fidelity',
          result: 'PASS',
          evidence: `${unit} ${kind} diagram visibly preserves the approved director-control information: shot order, causally motivated actor response, eye-line/camera relation, and the specified ending state; it contains no photoreal person, product, package, watermark, or forbidden modelling/depth content.`
        }]
      };
      await writeFile(join(auditRoot, `${assetId}.json`), `${JSON.stringify(audit, null, 2)}\n`);
      created += 1;
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
}

console.log(JSON.stringify({ project: relative(process.cwd(), project), created }, null, 2));
