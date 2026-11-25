import { mkdir, open, readFile, writeFile, rename, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';

const MAX = 100 * 1024 * 1024;
export function validateMediaURL(value) {
  let url;
  try { url = new URL(value); } catch { throw new Error('INVALID_MEDIA_URL'); }
  const host = url.hostname.toLowerCase();
  const allowed = host === 'libtv-res.liblib.art' || host === 'files.oaiusercontent.com' || host.endsWith('.oaiusercontent.com');
  if (url.protocol !== 'https:' || url.username || url.password || (url.port && url.port !== '443') || !allowed)
    throw new Error('MEDIA_HOST_NOT_ALLOWED: use a ChatGPT attachment download URL or LibTV media URL, never a local path.');
  return url.href;
}
export function identifyMedia(b) {
  if (b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) return ['image','png'];
  if (b[0] === 255 && b[1] === 216 && b[2] === 255) return ['image','jpg'];
  if (b.toString('ascii',0,4) === 'RIFF' && b.toString('ascii',8,12) === 'WEBP') return ['image','webp'];
  if (/^GIF8[79]a/.test(b.toString('ascii',0,6))) return ['image','gif'];
  if (b.toString('ascii',4,8) === 'ftyp' && /^(isom|iso[2-9]|mp4[12]|avc1|M4V |qt  )$/.test(b.toString('ascii',8,12))) return ['video','mp4'];
  if (b.subarray(0,4).equals(Buffer.from([26,69,223,163]))) return ['video','webm'];
  throw new Error('UNSUPPORTED_MEDIA: use PNG/JPEG/WebP/GIF or MP4/MOV/WebM.');
}
export async function downloadMedia(url, fetcher = fetch) {
  const signal = AbortSignal.timeout(60000);
  for (let redirects = 0; redirects <= 3; redirects++) {
    const response = await fetcher(validateMediaURL(url), { redirect: 'manual', signal });
    if ([301,302,303,307,308].includes(response.status)) {
      const location = response.headers.get('location');
      await response.body?.cancel();
      if (!location) throw new Error('INVALID_MEDIA_REDIRECT');
      url = new URL(location, url).href;
      continue;
    }
    if (!response.ok) { await response.body?.cancel(); throw new Error('MEDIA_DOWNLOAD_FAILED: refresh the attachment download URL.'); }
    if (Number(response.headers.get('content-length')) > MAX) { await response.body?.cancel(); throw new Error('MEDIA_TOO_LARGE_100MB'); }
    const chunks = []; let size = 0;
    for await (const chunk of response.body) {
      size += chunk.length;
      if (size > MAX) throw new Error('MEDIA_TOO_LARGE_100MB');
      chunks.push(chunk);
    }
    const bytes = Buffer.concat(chunks);
    const [type, ext] = identifyMedia(bytes);
    return { bytes, type, ext };
  }
  throw new Error('TOO_MANY_MEDIA_REDIRECTS');
}

// Stable per-canvas/file identity. Persist uncertainty before invoking the CLI;
// reconnects must never upload twice after a lost CLI response.
export async function uploadMedia(bridge, { project, file }, fetcher = fetch) {
  if (!/^[a-fA-F0-9-]{32,36}$/.test(project) || !file.file_id || file.file_id.length > 1024) throw new Error('INVALID_UPLOAD_INPUT');
  const id = createHash('sha256').update(JSON.stringify([project,file.file_id])).digest('hex');
  const dir = join(bridge.dir, 'uploads');
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const record = join(dir, `${id}.json`), lock = join(dir, `${id}.lock`);
  const read = async () => { try { return JSON.parse(await readFile(record,'utf8')); } catch(e) { if(e.code === 'ENOENT') return null; throw e; } };
  const existing = await read();
  if (existing) return existing;
  let handle;
  try { handle = await open(lock,'wx',0o600); }
  catch(e) { if(e.code === 'EEXIST') throw new Error('UPLOAD_IN_PROGRESS_OR_UNKNOWN: inspect canvas; do not change file_id to retry.'); throw e; }
  let temp;
  const save = async value => {
    const next = `${record}.${randomUUID()}.tmp`;
    await writeFile(next, JSON.stringify(value), { mode: 0o600 }); await rename(next,record);
  };
  try {
    const again = await read(); if(again) return again;
    const { bytes, type, ext } = await downloadMedia(file.download_url,fetcher);
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    temp = join(dir, `${randomUUID()}.${ext}`);
    await writeFile(temp,bytes,{ mode:0o600, flag:'wx' });
    const name = `ChatGPT-upload-${id.slice(0,20)}`;
    const pending = { status:'unknown', project, name, type, sha256, bytes:bytes.length, instruction:'Read the named node to reconcile; never automatically re-upload.' };
    await save(pending);
    let result;
    try { result = await bridge.run(['upload',name,'-p',project,'-f',temp,'-t',type]); }
    catch { return pending; }
    let node;
    try { node = await bridge.node(project,result.nodeKey || name); }
    catch { return pending; }
    if (!node.nodeKey || node.nodeType !== type || !node.data?.url?.length) return pending;
    const completed = { status:'uploaded', project, node:node.nodeKey, name, type, sha256, bytes:bytes.length, url:node.data.url, instruction:'Use this node ID in generation references. Upload did not generate media.' };
    await save(completed); return completed;
  } finally {
    if(temp) await unlink(temp).catch(()=>{});
    await handle.close(); await unlink(lock).catch(()=>{});
  }
}
