import { access, lstat } from 'node:fs/promises';
import { constants } from 'node:fs';
import { extname, normalize, resolve } from 'node:path';
import { homedir } from 'node:os';

import {
  AUTONOMOUS_ACTIONS,
  BLOCKED_FILE_EXTENSIONS,
  SENSITIVE_PATH_PARTS,
  assertPlainObject,
  assertText
} from './contracts.js';

function expandHome(path) {
  return path === '~' ? homedir() : path.startsWith('~/') ? resolve(homedir(), path.slice(2)) : resolve(path);
}

async function inspectSafePath(path) {
  const absolute = normalize(expandHome(assertText(path, 'plan.target', 4096)));
  const lowered = absolute.toLocaleLowerCase();
  if (SENSITIVE_PATH_PARTS.some(part => `${lowered}/`.includes(part))) {
    throw new Error('Policy blocked a sensitive credential path');
  }
  await access(absolute, constants.R_OK);
  const stat = await lstat(absolute);
  if (stat.isSymbolicLink()) throw new Error('Policy blocks symbolic-link targets');
  if (!stat.isDirectory() && BLOCKED_FILE_EXTENSIONS.has(extname(absolute).toLocaleLowerCase())) {
    throw new Error('Policy blocks executable or installable file types');
  }
  return absolute;
}

export async function authorizePlan(plan) {
  assertPlainObject(plan, 'plan');
  const action = assertText(plan.action, 'plan.action', 64);
  if (action === 'delegate_visual') {
    return { allowed: false, reason: 'requires_visual_computer_controller', plan };
  }
  if (action === 'blocked_high_risk') {
    return { allowed: false, reason: 'high_risk_action_requires_explicit_scoped_workflow', plan };
  }
  if (!AUTONOMOUS_ACTIONS.has(action)) {
    return { allowed: false, reason: 'action_not_in_low_risk_allowlist', plan };
  }
  if (plan.ready === false) return { allowed: false, reason: plan.reason ?? 'plan_not_ready', plan };
  if (action === 'open_url') {
    const url = new URL(assertText(plan.target, 'plan.target', 4096));
    if (!['http:', 'https:'].includes(url.protocol)) return { allowed: false, reason: 'url_scheme_not_allowed', plan };
    return { allowed: true, reason: 'low_risk_url_open', plan: { ...plan, target: url.href } };
  }
  if (action === 'open_path' || action === 'reveal_path') {
    try {
      return { allowed: true, reason: 'safe_existing_path', plan: { ...plan, target: await inspectSafePath(plan.target) } };
    } catch (error) {
      return { allowed: false, reason: error.message, plan };
    }
  }
  if (action === 'open_app') {
    if (!plan.target) return { allowed: false, reason: 'application_target_missing', plan };
    return { allowed: true, reason: 'installed_application_focus', plan };
  }
  if (action === 'focus_window') {
    if (!plan.target || typeof plan.target !== 'object' || Array.isArray(plan.target)
      || typeof plan.target.application !== 'string' || typeof plan.target.title !== 'string') {
      return { allowed: false, reason: 'window_target_missing_or_invalid', plan };
    }
    return { allowed: true, reason: 'existing_window_focus', plan };
  }
  return { allowed: true, reason: 'read_only_observation', plan };
}
