#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

function option(name) {
  const index = process.argv.indexOf(name);
  return index === -1 ? null : process.argv[index + 1] ?? null;
}

const inventoryPath = option('--inventory');
const outputRoot = option('--output-root');
const manifestPath = option('--manifest');
if (!inventoryPath || !outputRoot || !manifestPath) {
  throw new Error('usage: download-libtv-readback-videos.mjs --inventory <json> --output-root <directory> --manifest <json>');
}

const inventory = JSON.parse((await import('node:fs')).readFileSync(resolve(inventoryPath), 'utf8'));
const root = resolve(outputRoot);
const manifestFile = resolve(manifestPath);
mkdirSync(root, { recursive: true });
mkdirSync(dirname(manifestFile), { recursive: true });

function mediaFiles(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    // macOS may create AppleDouble sidecars (._<name>.mp4). They are Finder
    // metadata, not a second video result, and must not make a download look
    // ambiguous.
    .filter(entry => entry.isFile() && !entry.name.startsWith('._') && /\.(mp4|mov|mkv|webm)$/i.test(entry.name))
    .map(entry => join(dir, entry.name));
}

const allNodes = inventory.canvases.flatMap(canvas => canvas.nodes.map(node => ({ canvas: canvas.canvas, node })));
const unique = new Map();
for (const { canvas, node } of allNodes) {
  if (!node.isDownloadableVideo) continue;
  for (const url of node.downloadableUrls.filter(value => /\.mp4(?:[?#]|$)/i.test(value))) {
    const references = unique.get(url) ?? [];
    references.push({ canvasUuid: canvas.uuid, canvasName: canvas.name, nodeKey: node.nodeKey, nodeName: node.graphName, action: node.data.action ?? null, resourceMeta: node.data.resourceMeta ?? null });
    unique.set(url, references);
  }
}

const manifest = {
  schemaVersion: 1,
  kind: 'libtv_workspace_unique_video_download_manifest',
  sourceInventory: resolve(inventoryPath),
  startedAt: new Date().toISOString(),
  uniqueResourceCount: unique.size,
  entries: []
};

let index = 0;
for (const [url, references] of unique) {
  index += 1;
  const selected = references[0];
  const directory = join(root, String(index).padStart(3, '0'));
  mkdirSync(directory, { recursive: true });
  let files = mediaFiles(directory);
  let status = 'REUSED_LOCAL';
  let error = null;
  if (files.length === 0) {
    try {
      execFileSync('libtv', ['download', '-n', selected.nodeKey, '-p', selected.canvasUuid, '-o', directory, '--without-ai-watermark', '--vip'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
      files = mediaFiles(directory);
      status = files.length === 1 ? 'DOWNLOADED' : 'DOWNLOAD_OUTPUT_AMBIGUOUS';
    } catch (caught) {
      status = 'DOWNLOAD_FAILED';
      error = String(caught.stderr ?? caught.message ?? caught);
    }
  }
  manifest.entries.push({ index, url, selected, references, status, files: files.map(file => ({ path: file, size: statSync(file).size })), ...(error ? { error } : {}) });
  writeFileSync(manifestFile, `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(JSON.stringify({ index, total: unique.size, status, node: selected.nodeName, canvas: selected.canvasName, files }, null, 2));
}
manifest.finishedAt = new Date().toISOString();
manifest.summary = manifest.entries.reduce((summary, entry) => ({ ...summary, [entry.status]: (summary[entry.status] ?? 0) + 1 }), {});
writeFileSync(manifestFile, `${JSON.stringify(manifest, null, 2)}\n`);
console.log(JSON.stringify({ manifest: manifestFile, summary: manifest.summary }, null, 2));
