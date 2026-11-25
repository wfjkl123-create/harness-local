import { randomUUID } from 'node:crypto';

import { credentialStatus } from './env.js';
import { listInstalledApps } from './inventory.js';
import { executeMacPlan, listOpenWindows, observeDesktop } from './macos.js';
import { authorizePlan } from './policy.js';
import { routeDesktopRequest } from './typesafe-router.js';

export async function previewCommand(request, { env = process.env, fetchImpl = fetch } = {}) {
  const observation = await observeDesktop();
  const installedApps = await listInstalledApps();
  const openWindows = await listOpenWindows();
  const routed = await routeDesktopRequest({
    request,
    observation,
    installedApps,
    openWindows,
    apiKey: env.TYPESAFE_API_KEY,
    fetchImpl,
    confidenceThreshold: Number(env.TSDC_CONFIDENCE_THRESHOLD || 0.82),
    maxEstimatedCostUsd: Number(env.TSDC_MAX_ROUTE_COST_USD || 0.001)
  });
  const authorization = await authorizePlan(routed.plan);
  return {
    schemaVersion: 1,
    commandId: randomUUID(),
    request,
    observation,
    plan: routed.plan,
    authorization: { allowed: authorization.allowed, reason: authorization.reason },
    typeSafe: { usage: routed.usage, estimatedCostUsd: routed.estimatedCostUsd }
  };
}

export async function executePlan(plan) {
  const authorization = await authorizePlan(plan);
  if (!authorization.allowed) {
    return { status: 'blocked', authorization: { allowed: false, reason: authorization.reason }, plan };
  }
  const execution = await executeMacPlan(authorization.plan);
  return { ...execution, authorization: { allowed: true, reason: authorization.reason } };
}

export async function runCommand(request, { execute = false, env = process.env, fetchImpl = fetch } = {}) {
  const preview = await previewCommand(request, { env, fetchImpl });
  if (!execute) return { ...preview, status: 'preview_only' };
  if (!preview.authorization.allowed) return { ...preview, status: 'blocked' };
  const execution = await executePlan(preview.plan);
  return { ...preview, status: execution.status, execution };
}

export async function doctor({ env = process.env } = {}) {
  const observation = await observeDesktop();
  const apps = await listInstalledApps();
  return {
    schemaVersion: 1,
    platform: process.platform,
    node: process.version,
    typeSafeCredential: credentialStatus(env),
    accessibilityObservation: observation.accessibilityReadable ? 'available' : 'unavailable',
    desktopState: observation,
    installedApplicationCount: apps.length,
    supportedActions: ['observe', 'list_windows', 'open_app', 'focus_window', 'open_url', 'open_path', 'reveal_path'],
    openWindowCount: (await listOpenWindows()).length,
    routingHandoffs: ['delegate_visual'],
    blockedCategories: ['send', 'publish', 'delete', 'pay', 'install', 'change_permissions', 'enter_credentials', 'arbitrary_shell']
  };
}
