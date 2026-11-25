import { createHash } from 'node:crypto';

import {
  ACTIONS,
  DEFAULT_CONFIDENCE_THRESHOLD,
  DEFAULT_MODEL,
  TYPESAFE_INPUT_USD_PER_MILLION,
  assertPlainObject,
  assertProbability,
  assertText
} from './contracts.js';
import {
  extractPaths,
  extractUrls,
  indexedCriteria,
  resolveIndexedChoice,
  shortlistApps,
  shortlistWindows
} from './inventory.js';

function sha256Json(value) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

function validateChoice(answer, criteria, label) {
  assertPlainObject(answer, label);
  if (answer.type !== 'choice' || !Object.hasOwn(criteria, answer.choice)) {
    throw new Error(`TypeSafe returned an invalid ${label}`);
  }
  assertProbability(answer.confidence, `${label}.confidence`);
  const probabilities = assertPlainObject(answer.probabilities, `${label}.probabilities`);
  for (const key of Object.keys(criteria)) assertProbability(probabilities[key], `${label}.probabilities.${key}`);
  return answer;
}

export function buildDesktopRouteRequest({ request, observation, installedApps, openWindows = [] }) {
  const utterance = assertText(request, 'request');
  const apps = shortlistApps(utterance, installedApps);
  const urls = extractUrls(utterance);
  const paths = extractPaths(utterance);
  const windows = shortlistWindows(utterance, openWindows, observation?.frontmostApplication);
  const questions = {
    action: {
      type: 'choice',
      instructions: 'Choose the single low-risk desktop action the user explicitly requests. Do not infer permission for sending, publishing, deleting, paying, installing, changing settings, entering credentials, or other unsupported actions.',
      criteria: ACTIONS
    },
    app_target: {
      type: 'choice',
      instructions: 'Which supplied installed application is the explicit target? Choose none when the user does not identify one.',
      criteria: indexedCriteria('app_', apps, 'installed application')
    },
    url_target: {
      type: 'choice',
      instructions: 'Which supplied URL does the user explicitly want opened? Never invent a URL.',
      criteria: indexedCriteria('url_', urls, 'URL')
    },
    path_target: {
      type: 'choice',
      instructions: 'Which supplied local path does the user explicitly want opened or revealed? Never invent a path.',
      criteria: indexedCriteria('path_', paths, 'local path')
    },
    window_target: {
      type: 'choice',
      instructions: 'Which supplied open window does the user explicitly want focused? Choose none when no supplied window is clearly identified.',
      criteria: indexedCriteria('window_', windows, 'open window')
    }
  };
  return {
    payload: {
      model: DEFAULT_MODEL,
      state: {
        user_request: utterance,
        current_desktop_observation: {
          frontmostApplication: observation?.frontmostApplication ?? null,
          accessibilityReadable: observation?.accessibilityReadable === true
        },
        supplied_candidates: { applications: apps, urls, paths, openWindows: windows },
        policy: {
          allowed_actions: Object.keys(ACTIONS),
          visual_handoff_actions: ['click', 'drag', 'read_rendered_screen', 'fill_non_sensitive_field'],
          blocked_actions: ['send', 'publish', 'delete', 'pay', 'install', 'change_permissions', 'login', 'enter_credentials', 'arbitrary_shell'],
          rule: 'Select only what the user explicitly requested from the supplied candidates.'
        }
      },
      questions
    },
    candidates: { apps, urls, paths, openWindows: windows }
  };
}

export function composePlan(routeRequest, response, confidenceThreshold = DEFAULT_CONFIDENCE_THRESHOLD) {
  const answers = assertPlainObject(response.answers, 'TypeSafe answers');
  const action = validateChoice(answers.action, routeRequest.payload.questions.action.criteria, 'action');
  const app = validateChoice(answers.app_target, routeRequest.payload.questions.app_target.criteria, 'app_target');
  const url = validateChoice(answers.url_target, routeRequest.payload.questions.url_target.criteria, 'url_target');
  const path = validateChoice(answers.path_target, routeRequest.payload.questions.path_target.criteria, 'path_target');
  const window = validateChoice(answers.window_target, routeRequest.payload.questions.window_target.criteria, 'window_target');
  const plan = {
    action: action.choice,
    target: null,
    confidence: action.confidence,
    threshold: confidenceThreshold,
    source: 'typesafe',
    requestSha256: sha256Json(routeRequest.payload),
    model: assertText(response.model, 'TypeSafe response model', 128)
  };
  if (plan.action === 'open_app') {
    plan.target = resolveIndexedChoice(app.choice, 'app_', routeRequest.candidates.apps);
    plan.confidence = Math.min(plan.confidence, app.confidence);
  } else if (plan.action === 'open_url') {
    plan.target = resolveIndexedChoice(url.choice, 'url_', routeRequest.candidates.urls);
    plan.confidence = Math.min(plan.confidence, url.confidence);
  } else if (plan.action === 'open_path' || plan.action === 'reveal_path') {
    plan.target = resolveIndexedChoice(path.choice, 'path_', routeRequest.candidates.paths);
    plan.confidence = Math.min(plan.confidence, path.confidence);
  } else if (plan.action === 'focus_window') {
    plan.target = resolveIndexedChoice(window.choice, 'window_', routeRequest.candidates.openWindows);
    plan.confidence = Math.min(plan.confidence, window.confidence);
  }
  const targetless = ['observe', 'list_windows', 'delegate_visual', 'blocked_high_risk', 'none'];
  plan.ready = plan.confidence >= confidenceThreshold && (targetless.includes(plan.action) || Boolean(plan.target));
  plan.reason = plan.ready
    ? 'route_confident_and_target_resolved'
    : plan.confidence < confidenceThreshold
      ? 'confidence_below_threshold'
      : 'required_target_missing';
  return plan;
}

export async function routeDesktopRequest({
  request,
  observation,
  installedApps,
  openWindows = [],
  apiKey,
  fetchImpl = fetch,
  timeoutMs = 8_000,
  maxEstimatedCostUsd = 0.001,
  confidenceThreshold = DEFAULT_CONFIDENCE_THRESHOLD
}) {
  assertText(apiKey, 'TYPESAFE_API_KEY', 4096);
  const routeRequest = buildDesktopRouteRequest({ request, observation, installedApps, openWindows });
  const estimatedInputTokens = Math.ceil(Buffer.byteLength(JSON.stringify(routeRequest.payload), 'utf8') / 3);
  const estimatedCostUsd = estimatedInputTokens / 1_000_000 * TYPESAFE_INPUT_USD_PER_MILLION;
  if (estimatedCostUsd > maxEstimatedCostUsd) throw new Error('TypeSafe route exceeds the configured cost cap');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error('TypeSafe route timed out')), timeoutMs);
  let response;
  try {
    response = await fetchImpl('https://api.typesafe.ai/v1/systemone', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(routeRequest.payload),
      signal: controller.signal
    });
  } finally {
    clearTimeout(timer);
  }
  if (!response.ok) throw new Error(`TypeSafe route failed with HTTP ${response.status}; automatic retry is disabled`);
  const body = await response.json();
  return {
    plan: composePlan(routeRequest, body, confidenceThreshold),
    usage: body.usage ?? null,
    estimatedCostUsd: Number(estimatedCostUsd.toFixed(9))
  };
}
