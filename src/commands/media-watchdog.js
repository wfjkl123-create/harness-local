import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { option } from './args.js';
import { loadMediaWatchdogConfig, runMediaWatchdogOnce, watchMediaTasks } from '../services/media-watchdog-service.js';

export async function runMediaWatchdog(args, dependencies = {}) {
  const config = await loadMediaWatchdogConfig(resolve(option(args, 'config')));
  if (args.includes('--watch')) {
    const controller = new AbortController();
    const stop = () => controller.abort();
    process.once('SIGINT', stop); process.once('SIGTERM', stop);
    try {
      await watchMediaTasks(config, { ...dependencies, signal: dependencies.signal ?? controller.signal,
        onSnapshot: dependencies.onSnapshot ?? (snapshot => { if (snapshot.newEventCount > 0) process.stdout.write(`${JSON.stringify(snapshot)}\n`); }) });
    } finally { process.removeListener('SIGINT', stop); process.removeListener('SIGTERM', stop); }
    return { kind: 'media_watchdog_stopped' };
  }
  return runMediaWatchdogOnce(config, dependencies);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runMediaWatchdog(process.argv.slice(2)).then(result => process.stdout.write(`${JSON.stringify(result)}\n`)).catch(() => {
    process.stderr.write('media-watchdog failed; inspect local configuration and evidence paths\n'); process.exitCode = 1;
  });
}
