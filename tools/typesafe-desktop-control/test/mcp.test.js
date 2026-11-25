import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function frame(value) {
  return Buffer.from(`${JSON.stringify(value)}\n`);
}

test('MCP server initializes and advertises only bounded tools', async t => {
  const child = spawn(process.execPath, [resolve(ROOT, 'src/mcp-server.js')], { stdio: ['pipe', 'pipe', 'pipe'] });
  t.after(() => child.kill('SIGTERM'));
  const output = [];
  child.stdout.on('data', chunk => output.push(chunk));
  child.stdin.write(frame({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05' } }));
  child.stdin.write(frame({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} }));
  // Wait for the tools/list answer itself (bounded), not a fixed 200 ms: Node start-up on a
  // busy Windows machine can take longer than that.
  const deadline = Date.now() + 10_000;
  while (!/"id":\s*2/.test(Buffer.concat(output).toString('utf8')) && Date.now() < deadline) {
    await new Promise(resolvePromise => setTimeout(resolvePromise, 25));
  }
  const text = Buffer.concat(output).toString('utf8');
  assert.match(text, /typesafe-desktop-control/);
  assert.match(text, /desktop_command/);
  assert.doesNotMatch(text, /delete_file/);
});
