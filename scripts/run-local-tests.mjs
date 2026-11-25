import { readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';

// Routine verification covers maintained offline tests. Real connection and
// paid audit entrypoints remain separately invoked tools, never discovery.
const root = fileURLToPath(new URL('../', import.meta.url));
const suites = ['tests', 'tools/typesafe-desktop-control/test', 'tools/libtv-chatgpt-mcp/test'];
async function discover(directory) {
  let entries;
  try { entries = await readdir(resolve(root, directory), { withFileTypes: true }); }
  catch (error) { if (error.code === 'ENOENT' && directory !== 'tests') return []; throw error; }
  const found = [];
  for (const entry of entries.sort((a,b) => a.name.localeCompare(b.name))) {
    if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
    const relative = `${directory}/${entry.name}`;
    if (entry.isDirectory()) found.push(...await discover(relative));
    else if (entry.isFile() && /\.test\.(?:js|mjs)$/.test(entry.name)) found.push(relative);
  }
  return found;
}
const files = (await Promise.all(suites.map(discover))).flat();
if (!files.length) throw new Error('No maintained local tests found');
if (process.argv.includes('--list')) process.stdout.write(JSON.stringify(files));
else {
  const child = spawn(process.execPath, ['--test', ...files], { cwd: root, stdio: 'inherit', env: process.env });
  child.once('error', error => { process.stderr.write(`${error.message}\n`); process.exitCode = 1; });
  child.once('exit', (code, signal) => { process.exitCode = signal ? 1 : code ?? 1; });
}
