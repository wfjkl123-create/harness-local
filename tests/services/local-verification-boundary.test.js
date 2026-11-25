import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

test('routine verify discovers core and tool unit tests while real-connection and paid audits remain explicit', async () => {
 const root = fileURLToPath(new URL('../../', import.meta.url));
 const {stdout} = await promisify(execFile)(process.execPath, ['scripts/run-local-tests.mjs', '--list'], {cwd:root});
 const files = JSON.parse(stdout);
 for (const file of ['tests/services/libtv-video-generation-service.test.js', 'tests/services/local-verification-boundary.test.js', 'tools/typesafe-desktop-control/test/mcp.test.js', 'tools/libtv-chatgpt-mcp/test/bridge.test.mjs']) {
  assert.ok(files.includes(file), `${file} must remain covered`);
 }
 assert.ok(files.some(file=>file.startsWith('tools/libtv-chatgpt-mcp/test/') && file.endsWith('.test.mjs')));
 assert.ok(files.every(file=>/\.test\.(?:js|mjs)$/.test(file)));
 assert.ok(files.every(file=>!file.includes('live-smoke')&&!file.includes('full-live-audit')&&!file.startsWith('outputs/')));
});
