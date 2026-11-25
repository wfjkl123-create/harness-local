import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createHash } from 'node:crypto';
import { readJson } from '../storage/json-store.js';
import { currentArtifactsOf } from '../domain/current-artifact.js';
import { assertSourceFaceCrop } from '../domain/source-face-crop.js';
import { verifyArtifactFile, verifyLockedArtifact } from './artifact-file-service.js';

const execute = promisify(execFile);
async function run(binary, args) {
  const { stdout } = await execute(binary, args, { encoding: 'buffer', maxBuffer: 64 * 1024 * 1024 });
  return stdout;
}
async function probe(path) {
  const result = JSON.parse((await run('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height,avg_frame_rate', '-of', 'json', path])).toString());
  const s = result.streams?.[0];
  if (!s) throw new Error('source face crop media has no visual stream');
  return s;
}

// Recomputed from actual locked source bytes, never trusted from a caller's PASS receipt.
export async function verifySourceFaceCrop(root, state, asset) {
  const p = assertSourceFaceCrop(asset, state);
  const artifacts = currentArtifactsOf(state.artifacts ?? []);
  const source = artifacts.find(a => a.id === p.referenceVideoId && a.type === 'reference_video');
  const story = artifacts.find(a => a.id === p.storyPlanId && a.type === 'story_plan');
  const sourceFile = await verifyLockedArtifact(root, source);
  const storyFile = await verifyLockedArtifact(root, story);
  const candidateFile = await verifyArtifactFile(root, asset);
  const storyPayload = await readJson(storyFile.path);
  const shots = (storyPayload.shotPlanning?.shots ?? []).filter(s => s.segmentId === p.segmentId
    && (s.visibleCharacterIds ?? s.characterIds ?? []).includes(p.characterId));
  if (!shots.length || !storyPayload.sourceFactContract?.sourceVideoIds?.includes(p.referenceVideoId)) {
    throw new Error('source face crop target is not a source-backed locked Shotlist role');
  }
  const [sourceInfo, cropInfo] = await Promise.all([probe(sourceFile.path), probe(candidateFile.path)]);
  const [num, den] = sourceInfo.avg_frame_rate.split('/').map(Number);
  const fps = num / den;
  if (!Number.isFinite(fps) || fps <= 0) throw new Error('source face crop source fps is invalid');
  const sec = p.sourceFrameIndex / fps;
  if (!shots.some(s => sec >= s.startSec && sec < s.endSec)) throw new Error('source face crop frame is outside the locked target shot');
  const { x, y, width, height } = p.cropBounds;
  if (x + width > sourceInfo.width || y + height > sourceInfo.height) throw new Error('source face crop bounds exceed source canvas');
  if (cropInfo.width !== width || cropInfo.height !== height) throw new Error('source face crop was resized or has wrong native dimensions');
  const filter = `select=eq(n\\,${p.sourceFrameIndex}),format=rgb24,crop=${width}:${height}:${x}:${y}`;
  const [expected, actual] = await Promise.all([
    run('ffmpeg', ['-v', 'error', '-i', sourceFile.path, '-vf', filter, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1']),
    run('ffmpeg', ['-v', 'error', '-i', candidateFile.path, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1'])
  ]);
  const sha = createHash('sha256').update(actual).digest('hex');
  if (expected.length !== width * height * 3 || !expected.equals(actual) || sha !== p.decodedRgbSha256) {
    throw new Error('source face crop pixels do not exactly match the declared source frame and bounds');
  }
  return { decodedRgbSha256: sha, sourceFaceCrop: structuredClone(p), candidateSha256: candidateFile.sha256 };
}
