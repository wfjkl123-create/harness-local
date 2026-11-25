#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

function option(name) {
  const index = process.argv.indexOf(name);
  return index === -1 ? null : process.argv[index + 1] ?? null;
}

const workspace = option('--workspace');
const output = option('--output');
if (!/^\d+$/.test(workspace ?? '') || !output) {
  throw new Error('usage: readback-libtv-workspace-video-nodes.mjs --workspace <id> --output <absolute-or-relative-json-path>');
}

function libtv(args) {
  const raw = execFileSync('libtv', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  return JSON.parse(raw);
}

const canvasList = libtv(['project', 'list', '-w', workspace, '-s', '100']);
const canvases = [];
for (const canvas of canvasList.projectMetaList ?? []) {
  const graph = libtv(['project', canvas.uuid]);
  const nodes = [];
  for (const graphNode of graph.nodes ?? []) {
    const detail = libtv(['node', graphNode.id, '-p', canvas.uuid]);
    const data = detail.data ?? {};
    const urls = Array.isArray(data.url) ? data.url : [];
    nodes.push({
      nodeKey: graphNode.id,
      graphName: graphNode.name,
      graphType: graphNode.type,
      nodeType: detail.nodeType ?? graphNode.type,
      data,
      downloadableUrls: urls,
      isVideoNode: graphNode.type === 'video' || detail.nodeType === 'video',
      isDownloadableVideo: (graphNode.type === 'video' || detail.nodeType === 'video') && urls.some(url => typeof url === 'string' && /\.mp4(?:[?#]|$)/i.test(url))
    });
  }
  canvases.push({
    canvas,
    graph: { edges: graph.edges ?? [] },
    nodes
  });
}

const allNodes = canvases.flatMap(entry => entry.nodes.map(node => ({ canvasUuid: entry.canvas.uuid, canvasName: entry.canvas.name, ...node })));
const videos = allNodes.filter(node => node.isVideoNode);
const downloadableVideos = videos.filter(node => node.isDownloadableVideo);
const uniqueResources = new Map();
for (const node of downloadableVideos) {
  for (const url of node.downloadableUrls.filter(value => /\.mp4(?:[?#]|$)/i.test(value))) {
    const group = uniqueResources.get(url) ?? [];
    group.push({ canvasUuid: node.canvasUuid, canvasName: node.canvasName, nodeKey: node.nodeKey, nodeName: node.graphName, action: node.data.action ?? null });
    uniqueResources.set(url, group);
  }
}

const inventory = {
  schemaVersion: 1,
  kind: 'libtv_workspace_full_node_readback',
  workspaceId: Number(workspace),
  readbackAt: new Date().toISOString(),
  canvasCount: canvases.length,
  nodeCount: allNodes.length,
  videoNodeCount: videos.length,
  downloadableVideoNodeCount: downloadableVideos.length,
  uniqueDownloadableVideoResourceCount: uniqueResources.size,
  canvases,
  uniqueVideoResources: [...uniqueResources.entries()].map(([url, references]) => ({ url, references }))
};

const resolvedOutput = resolve(output);
mkdirSync(dirname(resolvedOutput), { recursive: true });
writeFileSync(resolvedOutput, `${JSON.stringify(inventory, null, 2)}\n`);
console.log(JSON.stringify({ output: resolvedOutput, canvasCount: inventory.canvasCount, nodeCount: inventory.nodeCount, videoNodeCount: inventory.videoNodeCount, downloadableVideoNodeCount: inventory.downloadableVideoNodeCount, uniqueDownloadableVideoResourceCount: inventory.uniqueDownloadableVideoResourceCount }, null, 2));
