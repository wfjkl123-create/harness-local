import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { userInfo } from 'node:os';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
export const TOOL_ROOT = resolve(HERE, '..');
export const WORKSPACE_ROOT = resolve(TOOL_ROOT, '..', '..');
export const KEYCHAIN_SERVICE = 'ai.typesafe.desktop-control';

function parseEnvLine(line) {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith('#')) return null;
  const match = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)=(.*)$/.exec(trimmed);
  if (!match) return null;
  let value = match[2].trim();
  if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
    value = value.slice(1, -1);
  }
  return [match[1], value];
}

export function loadWorkspaceEnv(env = process.env, envFile = resolve(WORKSPACE_ROOT, '.env')) {
  const merged = { ...env };
  if (existsSync(envFile)) {
    for (const line of readFileSync(envFile, 'utf8').split(/\r?\n/)) {
      const pair = parseEnvLine(line);
      if (pair && merged[pair[0]] === undefined) merged[pair[0]] = pair[1];
    }
  }
  if (!merged.TYPESAFE_API_KEY && process.platform === 'darwin') {
    try {
      merged.TYPESAFE_API_KEY = execFileSync('/usr/bin/security', [
        'find-generic-password', '-a', userInfo().username, '-s', KEYCHAIN_SERVICE, '-w'
      ], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    } catch {
      // Missing Keychain entry is reported by doctor without exposing a secret.
    }
  }
  return merged;
}

export function credentialStatus(env = process.env) {
  return typeof env.TYPESAFE_API_KEY === 'string' && env.TYPESAFE_API_KEY.trim()
    ? 'configured'
    : 'not_configured';
}
