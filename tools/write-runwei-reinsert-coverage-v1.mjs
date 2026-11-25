import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';

const project = 'projects/runwei-6air-invisible-depth-remake-001';
const sourcePath = `${project}/brief/reference/source-001-d67debf1f0ad.mp4`;
const finalPath = `${project}/deliverables/runwei-full-aroll-reinsert-v5-480p.mp4`;
const sourceManifestPath = `${project}/analysis/face-replacement-reel-manifest-v4.json`;
const ssimPath = `${project}/evidence/reinsert-audit-v5/segment-ssim.csv`;
const outputPath = `${project}/planning/remediation/full-aroll-reinsert-coverage-v1.json`;

const sha256 = async (path) => createHash('sha256').update(await readFile(path)).digest('hex');
const sourceManifest = JSON.parse(await readFile(sourceManifestPath, 'utf8'));
const ssimRows = Object.fromEntries((await readFile(ssimPath, 'utf8')).trim().split('\n').slice(1).map((line) => {
  const [segment, sourceStart, duration, replacement, ssimAll, status] = line.split(',');
  return [segment, { sourceStart: Number(sourceStart), duration: Number(duration), replacement, ssimAll: Number(ssimAll), status }];
}));

const placements = {
  S06: 'S06', S11: 'S11', S12: 'S12', S13: 'S13', S15: 'S15', S21: 'S21',
  S22: 'S22', S24: 'S24', S25: 'S25', S28: 'S28_S29', S29: 'S28_S29',
  S31: 'S31', S33: 'S33', S38: 'S38', S40: 'S40', S41: 'S41', S51: 'S51',
  S53: 'S53', S54: 'S54', S55: 'S55', S57: 'S57', S62: 'S62', S67: 'S67',
  S72: 'S72', S75: 'S75'
};
const retainedBroll = new Set(['S42', 'S74']);
const noUsableFrames = new Set(['S46']);

const coverage = sourceManifest.sourceShots.map((shot) => {
  if (placements[shot.shotId]) {
    const verification = ssimRows[placements[shot.shotId]];
    return {
      shotId: shot.shotId, sourceStartSec: shot.startSec, sourceEndSec: shot.endSec,
      disposition: 'reinserted_generated_A_roll', physicalReplacement: verification.replacement,
      segmentAuditKey: placements[shot.shotId], ssimAll: verification.ssimAll, verification: verification.status
    };
  }
  if (retainedBroll.has(shot.shotId)) return {
    shotId: shot.shotId, sourceStartSec: shot.startSec, sourceEndSec: shot.endSec,
    disposition: 'retained_original_B_roll', verification: 'source-preserve-policy'
  };
  if (noUsableFrames.has(shot.shotId)) return {
    shotId: shot.shotId, sourceStartSec: shot.startSec, sourceEndSec: shot.endSec,
    disposition: 'no_usable_generated_frames', verification: 'three-point visual QA failed',
    evidence: 'evidence/user-review/S46-three-point-source-vs-generated-v1.jpg',
    reason: 'The only candidate changes camera, background, product and body beyond the permitted head replacement across start, middle and end.'
  };
  throw new Error(`No disposition for ${shot.shotId}`);
});
const counts = coverage.reduce((acc, row) => ((acc[row.disposition] ??= 0), acc[row.disposition]++, acc), {});
const failed = coverage.filter((row) => row.verification === 'FAIL');
if (failed.length) throw new Error(`Failed physical verification: ${failed.map((row) => row.shotId).join(', ')}`);

const result = {
  schemaVersion: 1,
  kind: 'full_aroll_reinsertion_coverage',
  generatedBy: 'tools/write-runwei-reinsert-coverage-v1.mjs',
  authority: {
    sourceManifest: sourceManifestPath,
    sourceVideo: sourcePath,
    sourceSha256: await sha256(sourcePath),
    finalVideo: finalPath,
    finalSha256: await sha256(finalPath),
    ssimReport: ssimPath
  },
  policy: 'All usable generated A-roll frames are reinserted at authority source timecodes. B-roll stays source. A generated result cannot be used if it changes camera, body, product or background beyond the permitted head replacement.',
  counts,
  coverage,
  conclusion: '25 of 28 target A-roll shots are reinserted through 24 physical replacement files (S28/S29 share a contiguous file); S42 and S74 remain original B-roll; S46 has no usable generated frame in the available candidate set.'
};
await writeFile(outputPath, `${JSON.stringify(result, null, 2)}\n`);
console.log(JSON.stringify({ counts, outputPath, finalSha256: result.authority.finalSha256 }, null, 2));
