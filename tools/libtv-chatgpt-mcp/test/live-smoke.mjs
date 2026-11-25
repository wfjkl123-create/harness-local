import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
const client = new Client({ name: 'libtv-read-only-smoke', version: '1.0' });
const transport = new StdioClientTransport({ command: process.execPath, args: [fileURLToPath(new URL('../src/server.mjs', import.meta.url))], env: { ...process.env, LIBTV_MCP_ALLOW_PAID: '0' }, stderr: 'pipe' });
await client.connect(transport);
try {
  const { tools } = await client.listTools(); assert.equal(tools.length, 11);
  assert.deepEqual(tools.find(t => t.name === 'upload_media')._meta['openai/fileParams'], ['file']);
  for (const [name, args] of [['connection_status', {}], ['list_models', { type: 'image' }], ['list_models', { type: 'video' }], ['list_canvases', { page: 1 }]]) {
    const r = await client.callTool({ name, arguments: args }); assert.ok(!r.isError, `${name} failed`);
    const data = r.structuredContent.result;
    if (name === 'connection_status') assert.equal(data.paidEnabled, false);
    console.log(JSON.stringify({ tool: name, ok: true, count: data.models?.length ?? data.projects?.length ?? data.accounts?.length }));
  }
  const invalid = await client.callTool({ name: 'read_node', arguments: { project: '--run', node: '--run' } }); assert.equal(invalid.isError, true);
  const disabled = await client.callTool({ name: 'submit_generation', arguments: { previewId: '00000000-0000-4000-8000-000000000000', fingerprint: '0'.repeat(64), confirmation: '我已审阅完整提示词、全部媒体绑定、模型、时长、画幅和分辨率，批准提交此节点一次' } });
  assert.equal(disabled.isError, true); assert.match(disabled.content[0].text, /PAID_DISABLED/);
  console.log(JSON.stringify({ protocol: 'MCP stdio', tools: tools.length, invalidInputBlocked: true, paidBlocked: true, mutations: 0 }));
} finally { await client.close(); }
