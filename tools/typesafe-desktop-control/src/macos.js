import { spawn } from 'node:child_process';

function run(command, args, { timeoutMs = 8_000 } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => child.kill('SIGTERM'), timeoutMs);
    child.stdout.on('data', chunk => { stdout += chunk; });
    child.stderr.on('data', chunk => { stderr += chunk; });
    child.on('error', error => {
      clearTimeout(timer);
      reject(error);
    });
    child.on('close', code => {
      clearTimeout(timer);
      if (code === 0) resolve({ stdout: stdout.trim(), stderr: stderr.trim() });
      else reject(new Error(`${command} exited ${code}: ${stderr.trim() || 'no error text'}`));
    });
  });
}

export async function observeDesktop() {
  const script = [
    'tell application "System Events"',
    'set p to first application process whose frontmost is true',
    'set appName to name of p',
    'set windowName to ""',
    'try',
    'set windowName to name of front window of p',
    'end try',
    'return appName & linefeed & windowName',
    'end tell'
  ].join('\n');
  try {
    const { stdout } = await run('/usr/bin/osascript', ['-e', script]);
    const [application = '', ...windowParts] = stdout.split('\n');
    return {
      observedAt: new Date().toISOString(),
      platform: 'macos',
      frontmostApplication: application || null,
      frontmostWindow: windowParts.join('\n') || null,
      accessibilityReadable: true
    };
  } catch (error) {
    return {
      observedAt: new Date().toISOString(),
      platform: 'macos',
      frontmostApplication: null,
      frontmostWindow: null,
      accessibilityReadable: false,
      observationError: error.message
    };
  }
}

export async function listOpenWindows() {
  const script = [
    'const se = Application("System Events");',
    'const rows = [];',
    'for (const p of se.applicationProcesses()) {',
    '  let visible = false;',
    '  try { visible = p.visible(); } catch (_) {}',
    '  if (!visible) continue;',
    '  let app = "";',
    '  try { app = p.name(); } catch (_) { continue; }',
    '  let windows = [];',
    '  try { windows = p.windows(); } catch (_) {}',
    '  for (const w of windows.slice(0, 20)) {',
    '    let title = "";',
    '    try { title = w.name(); } catch (_) {}',
    '    if (title) rows.push({ application: app, title });',
    '    if (rows.length >= 100) break;',
    '  }',
    '  if (rows.length >= 100) break;',
    '}',
    'JSON.stringify(rows);'
  ].join('\n');
  try {
    const { stdout } = await run('/usr/bin/osascript', ['-l', 'JavaScript', '-e', script], { timeoutMs: 10_000 });
    const rows = JSON.parse(stdout || '[]');
    return Array.isArray(rows) ? rows : [];
  } catch {
    return [];
  }
}

async function focusApplication(name) {
  await run('/usr/bin/open', ['-a', name]);
  const script = [
    'on run argv',
    'set appName to item 1 of argv',
    'tell application "System Events"',
    'repeat 20 times',
    'if exists application process appName then',
    'set frontmost of application process appName to true',
    'return',
    'end if',
    'delay 0.1',
    'end repeat',
    'end tell',
    'error "application process did not appear"',
    'end run'
  ].join('\n');
  await run('/usr/bin/osascript', ['-e', script, name]);
}

async function finderSelection() {
  const script = [
    'tell application "Finder"',
    'if (count of selection) is 0 then return ""',
    'return POSIX path of (item 1 of selection as alias)',
    'end tell'
  ].join('\n');
  try {
    return (await run('/usr/bin/osascript', ['-e', script])).stdout;
  } catch {
    return '';
  }
}

async function focusWindow(target) {
  await focusApplication(target.application);
  const script = [
    'on run argv',
    'set appName to item 1 of argv',
    'set windowTitle to item 2 of argv',
    'tell application "System Events"',
    'tell application process appName',
    'set frontmost to true',
    'repeat with candidateWindow in windows',
    'try',
    'if name of candidateWindow is windowTitle then',
    'perform action "AXRaise" of candidateWindow',
    'return',
    'end if',
    'end try',
    'end repeat',
    'end tell',
    'end tell',
    'error "window did not appear"',
    'end run'
  ].join('\n');
  await run('/usr/bin/osascript', ['-e', script, target.application, target.title]);
}

export async function executeMacPlan(plan) {
  const before = await observeDesktop();
  if (plan.action === 'observe') {
    return { status: 'verified', action: plan.action, before, after: before, verification: { matched: true, evidence: 'desktop observation returned' } };
  }
  if (plan.action === 'list_windows') {
    const windows = await listOpenWindows();
    const after = await observeDesktop();
    return { status: 'verified', action: plan.action, before, after, windows, verification: { matched: true, evidence: 'open window inventory returned' } };
  }
  if (plan.action === 'open_app') {
    await focusApplication(plan.target);
    const after = await observeDesktop();
    const matched = after.frontmostApplication?.toLocaleLowerCase() === plan.target.toLocaleLowerCase();
    return { status: matched ? 'verified' : 'accepted_unverified', action: plan.action, target: plan.target, before, after, verification: { matched, evidence: matched ? 'frontmost application matches target' : 'launch succeeded but frontmost application readback differs' } };
  }
  if (plan.action === 'reveal_path') {
    await run('/usr/bin/open', ['-R', plan.target]);
    const selected = await finderSelection();
    const after = await observeDesktop();
    const matched = selected === plan.target;
    return { status: matched ? 'verified' : 'accepted_unverified', action: plan.action, target: plan.target, before, after, verification: { matched, selectedPath: selected || null, evidence: matched ? 'Finder selection matches target' : 'Finder accepted reveal but selection readback differs' } };
  }
  if (plan.action === 'focus_window') {
    await focusWindow(plan.target);
    const after = await observeDesktop();
    const matched = after.frontmostApplication?.toLocaleLowerCase() === plan.target.application.toLocaleLowerCase()
      && after.frontmostWindow === plan.target.title;
    return { status: matched ? 'verified' : 'accepted_unverified', action: plan.action, target: plan.target, before, after, verification: { matched, evidence: matched ? 'frontmost application and window match target' : 'window focus command succeeded but readback differs' } };
  }
  if (plan.action === 'open_url') {
    const args = process.env.TSDC_BROWSER ? ['-a', process.env.TSDC_BROWSER, plan.target] : [plan.target];
    await run('/usr/bin/open', args);
    const after = await observeDesktop();
    return { status: 'accepted_unverified', action: plan.action, target: plan.target, before, after, verification: { matched: false, evidence: 'OS accepted URL open; page URL/content requires browser-specific or visual readback' } };
  }
  if (plan.action === 'open_path') {
    await run('/usr/bin/open', [plan.target]);
    const after = await observeDesktop();
    return { status: 'accepted_unverified', action: plan.action, target: plan.target, before, after, verification: { matched: false, evidence: 'OS accepted path open; document content requires application-specific or visual readback' } };
  }
  throw new Error(`Unsupported action: ${plan.action}`);
}
