import { mkdir, lstat, readFile, writeFile } from 'node:fs/promises';
import { resolve, join, relative, isAbsolute } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createHash } from 'node:crypto';
const run = promisify(execFile);
const hash = data => createHash('sha256').update(data).digest('hex');

// Generation always uses original inputs. Only visual inspection uses this
// bounded overview plus an original-resolution, lossless detail crop.
export async function prepareImageReviewContext(rootValue, input, { maxBytes = 4 * 1024 * 1024 } = {}) {
  const root = resolve(rootValue);
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/.test(input.id) || !Array.isArray(input.images) || !input.images.length || input.images.length > 4) throw new Error('invalid bounded review context');
  async function pathInside(path) {
    if (isAbsolute(path) || path.includes('\\') || path.split('/').some(x => !x || x === '..' || x === '.')) throw new Error('review context path must be project-relative');
    let current = root;
    for (const part of path.split('/')) {
      current = join(current, part);
      try { if ((await lstat(current)).isSymbolicLink()) throw new Error('review context refuses symlinks'); }
      catch (error) { if (error.code !== 'ENOENT') throw error; }
    }
    return current;
  }
  const directory = await pathInside(`work/image-context/review-bundles/${input.id}`);
  await mkdir(directory, { recursive: true });
  const manifestPath = join(directory, 'manifest.json');
  try { await lstat(manifestPath); throw new Error('review bundle already exists; reuse the recorded bundle, do not silently overwrite'); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  const images = [];
  let bytes = 0;
  for (const [index, image] of input.images.entries()) {
    const source = await pathInside(image.path);
    if (!(await lstat(source)).isFile() || typeof image.role !== 'string') throw new Error('review input must be a file with an explicit role');
    const sourceSha256 = hash(await readFile(source));
    if (image.sha256 && image.sha256 !== sourceSha256) throw new Error('review source SHA changed');
    const overview = join(directory, `${index}-overview.jpg`);
    await run('ffmpeg', ['-v', 'error', '-i', source, '-vf', "scale='min(1280,iw)':-2", '-frames:v', '1', '-q:v', '1', '-n', overview], { timeout: 30_000, maxBuffer: 4096 });
    const add = async (path, detail) => {
      const info = await lstat(path); bytes += info.size;
      images.push({ path: relative(root, path), sha256: hash(await readFile(path)), bytes: info.size, role: image.role,
        sourcePath: image.path, sourceSha256, detail, generationInputModified: false });
    };
    await add(overview, 'overview_only_JPEG_not_a_lossless_texture_authority');
    if (image.detail === 'right-third') {
      const detail = join(directory, `${index}-native-face.png`);
      await run('ffmpeg', ['-v', 'error', '-i', source, '-vf', 'crop=trunc(iw/3):ih:iw-trunc(iw/3):0', '-frames:v', '1', '-n', detail], { timeout: 30_000, maxBuffer: 4096 });
      await add(detail, 'original_resolution_lossless_right_third_no_resizing');
    }
  }
  if (bytes > maxBytes) throw new Error('review bundle exceeds byte budget; select a smaller native detail region before invoking a reviewer');
  const result = { schemaVersion: 1, kind: 'bounded_image_review_context', id: input.id, images, bytes,
    conservativeInlineBytes: Math.ceil(bytes / 3) * 4, maxBytes, originalInputsUnchanged: true,
    reviewerMustStartWithFreshContext: true, overviewCannotProveFineTextureAlone: true };
  await writeFile(manifestPath, `${JSON.stringify(result, null, 2)}\n`, { flag: 'wx', mode: 0o600 });
  return result;
}
