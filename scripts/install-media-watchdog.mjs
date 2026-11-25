import { writeFile, mkdir, access } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { writeImagePilotJournal } from '../src/services/libtv-image-context-service.js';
const exec = promisify(execFile);
if (process.platform !== 'darwin') throw new Error('This installer is for a per-user macOS LaunchAgent only.');
const repo = resolve(fileURLToPath(new URL('..', import.meta.url)));
const project = join(repo, 'projects/english-posture-drama-90s-20261101');
const ids = ['pilot-male-details-v1', 'pilot-female-board-v1', 'pilot-male-board-v1'];
const threadId = '01a19b4e-8ec4-78f3-a980-13572f1cdf08';
await writeImagePilotJournal(project, ids, { threadId });
const dir = join(homedir(), 'Library/Application Support/HarnessMediaMonitor/pilot-20261102');
await mkdir(dir, { recursive: true, mode: 0o700 });
const configPath = join(dir, 'config.json');
const config = { schemaVersion: 1, outputDir: dir, thresholdsMs: { warn: 180000, inspect: 300000, stalled: 600000 },
  intervalMs: 15000, notify: true,
  threads: [{ id: threadId, rolloutPath: join(homedir(), '.codex/sessions/2026/11/02/rollout-2026-11-02T03-09-44-01a19b4e-8ec4-78f3-a980-13572f1cdf08.jsonl') },
    { id: '01a19a12-a504-7fd1-a5f2-08bcdbe165dc', rolloutPath: join(homedir(), '.codex/sessions/2026/11/01/rollout-2026-11-01T21-24-39-01a19a12-a504-7fd1-a5f2-08bcdbe165dc.jsonl') }],
  journalDirectories: [{ id: 'pilot-images', path: join(project, 'work/image-context') }] };
const label = 'com.wangfan.harness.media-pilot-watchdog';
const plistPath = join(homedir(), 'Library/LaunchAgents', `${label}.plist`);
const xml = s => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const argv = ['/opt/homebrew/bin/node', join(repo, 'src/commands/media-watchdog.js'), '--config', configPath, '--watch'];
const plist = `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0"><dict><key>Label</key><string>${label}</string><key>ProgramArguments</key><array>${argv.map(x=>`<string>${xml(x)}</string>`).join('')}</array><key>RunAtLoad</key><true/><key>KeepAlive</key><dict><key>SuccessfulExit</key><false/></dict><key>ThrottleInterval</key><integer>30</integer><key>StandardOutPath</key><string>${xml(join(dir,'daemon.stdout.log'))}</string><key>StandardErrorPath</key><string>${xml(join(dir,'daemon.stderr.log'))}</string></dict></plist>\n`;
await mkdir(join(homedir(), 'Library/LaunchAgents'), { recursive: true });
try { await access(plistPath); throw new Error('Existing monitor installation found; inspect it instead of overwriting.'); }
catch (error) { if (error.code !== 'ENOENT') throw error; }
await writeFile(configPath, `${JSON.stringify(config, null, 2)}\n`, { flag: 'wx', mode: 0o600 });
await writeFile(plistPath, plist, { flag: 'wx', mode: 0o600 });
await exec('/usr/bin/plutil', ['-lint', plistPath]);
await exec('/bin/launchctl', ['bootstrap', `gui/${process.getuid()}`, plistPath]);
console.log(JSON.stringify({ installed: true, label, configPath, plistPath, monitoredThreads: config.threads.length, monitoredImageTasks: 3, automaticPaidRetry: false, automaticCancel: false }));
