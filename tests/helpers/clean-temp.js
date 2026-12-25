// Import this first in any test that creates temporary directories.
// `node --test` runs each test file in its own process, so every file gets one
// private folder: os.tmpdir() points at it (child processes inherit it), and it
// is deleted when the process exits, whether the tests passed or failed.
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const systemTemp = tmpdir();
const root = mkdtempSync(join(systemTemp, 'ht-'));
for (const name of ['TEMP', 'TMP', 'TMPDIR']) process.env[name] = root;

process.on('exit', () => {
  try {
    // Windows cannot delete the folder a process is standing in.
    if (realpathSync(process.cwd()).startsWith(realpathSync(root))) process.chdir(systemTemp);
    rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  } catch (error) {
    process.stderr.write(`clean-temp: could not delete ${root}: ${error.message}\n`);
  }
});
