import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Long-running, single-purpose adapter for the existing YYT MCP server.
// The standard yyt wrapper times every call out after 30 seconds, which is
// insufficient for a 66 MB local video upload. No credentials are emitted.
const here = dirname(fileURLToPath(import.meta.url));
const yytHome = process.env.YYT_MCP_HOME || join(homedir(), 'YYT-MCP');
const config = {};
for (const line of readFileSync(join(yytHome, 'config.env'), 'utf8').split('\n')) {
  const match = line.match(/^([A-Z_]+)=(.*)$/);
  if (match) config[match[1]] = match[2];
}
const argsPath = process.argv[2];
if (!argsPath) throw new Error('usage: node tools/yyt-mcp-upload.mjs <request.json>');
const request = JSON.parse(readFileSync(argsPath, 'utf8'));
const toolName = process.env.YYT_MCP_TOOL || 'yyt_upload_video_material';
const legacyEntry = process.env.YYT_MCP_LEGACY_ENTRY;
const runtimeEntry = process.env.YYT_MCP_RUNTIME_ENTRY || join(yytHome, 'runtime/dist/index.js');
const child = legacyEntry
  ? spawn('/bin/zsh', [legacyEntry], { env: { ...process.env }, stdio: ['pipe', 'pipe', 'pipe'] })
  : spawn(config.NODE_PATH || 'node', [runtimeEntry], {
  env: { ...process.env, TOKEN: config.TOKEN, BASEURL: config.BASEURL, SPEC_PATH: config.SPEC_PATH },
  stdio: ['pipe', 'pipe', 'pipe']
});
let nextId = 0;
let buffer = '';
const pending = new Map();
const rpc = (method, params = {}, timeoutMs = 600000) => new Promise((resolve, reject) => {
  const id = ++nextId;
  const timer = setTimeout(() => { pending.delete(id); reject(new Error(`${method} timed out after ${timeoutMs}ms`)); }, timeoutMs);
  pending.set(id, { resolve, reject, timer });
  child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
});
child.stdout.on('data', (chunk) => {
  buffer += chunk.toString();
  const lines = buffer.split('\n'); buffer = lines.pop();
  for (const line of lines) {
    if (!line.trim()) continue;
    const message = JSON.parse(line);
    if (!message.id || !pending.has(message.id)) continue;
    const call = pending.get(message.id); pending.delete(message.id); clearTimeout(call.timer);
    message.error ? call.reject(new Error(JSON.stringify(message.error))) : call.resolve(message.result);
  }
});
child.stderr.on('data', (chunk) => {
  const text = chunk.toString();
  if (/error|fatal/i.test(text)) process.stderr.write('[YYT MCP] error received\n');
});
try {
  await rpc('initialize', { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'harness-yyt-upload', version: '1.0.0' } }, 60000);
  child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`);
  const result = await rpc('tools/call', { name: toolName, arguments: request }, 600000);
  process.stdout.write(`${result.content?.[0]?.text ?? JSON.stringify(result)}\n`);
} finally {
  child.kill();
}
