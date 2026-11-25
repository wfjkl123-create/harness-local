// Capabilities some tests need from the machine.  A test that needs one the
// machine lacks is skipped with the reason shown, instead of failing on an
// environment error (e.g. Windows without symlink privilege, no python3).
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

function probeSymlink() {
  const dir = mkdtempSync(join(tmpdir(), 'symlink-probe-'));
  try {
    writeFileSync(join(dir, 'target'), 'x');
    symlinkSync(join(dir, 'target'), join(dir, 'link'));
    return true;
  } catch {
    return false;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export const symlinkSupported = probeSymlink();
export const NO_SYMLINK = !symlinkSupported && 'this machine cannot create symlinks (Windows needs Developer Mode or admin)';

export const NO_SHEBANG = process.platform === 'win32' && 'Windows cannot execute "#!" mock scripts directly';

export const python3Available = spawnSync('python3', ['--version'], { encoding: 'utf8' }).status === 0;
export const NO_PYTHON3 = !python3Available && 'python3 is not installed on this machine';
