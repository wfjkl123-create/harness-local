import { createHash } from 'node:crypto';

export const TYPESAFE_DEFAULT_MODEL = 'jev-latest';
export const TYPESAFE_INPUT_USD_PER_MILLION = 0.042;

const MATERIAL_SCORE_LEVELS = Object.freeze({
  topicFit: [
    'Unrelated to the requested business topic.',
    'Related only indirectly or too generic to be useful.',
    'Directly relevant to the requested business topic and audience.'
  ],
  novelty: [
    'It repeats an existing item or theme without a useful new observation.',
    'It adds a small variation or supporting example.',
    'It adds a materially new fact, creative pattern, or actionable observation.'
  ]
});

function requiredObject(value, name) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`${name} must be an object`);
  return value;
}

function requiredText(value, name, max = 32_000) {
  if (typeof value !== 'string' || !value.trim() || value.length > max) throw new Error(`${name} must be non-empty text within ${max} characters`);
  return value.trim();
}

function optionalArray(value, name, max = 64) {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > max) throw new Error(`${name} must be an array with at most ${max} entries`);
  return value;
}

function probability(value, name) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1) throw new Error(`TypeSafe response has invalid ${name}`);
  return value;
}

function validateProbabilityMap(value, expectedKeys, name) {
  requiredObject(value, name);
  const actual = Object.keys(value).sort();
  const expected = [...expectedKeys].map(String).sort();
  if (actual.length !== expected.length || actual.some((key, index) => key !== expected[index])) throw new Error(`TypeSafe response has invalid ${name} keys`);
  const total = expected.reduce((sum, key) => sum + probability(value[key], `${name}.${key}`), 0);
  if (Math.abs(total - 1) > 0.02) throw new Error(`TypeSafe response has invalid ${name} total`);
}

function validateTypeSafeResponse(body, request, modelRequested) {
  requiredObject(body, 'TypeSafe response');
  requiredText(body.model, 'TypeSafe response model', 128);
  if (!['jev-latest', 'jev-preview'].includes(modelRequested) && body.model !== modelRequested) throw new Error('TypeSafe response model does not match the pinned requested model');
  const usage = requiredObject(body.usage, 'TypeSafe response usage');
  for (const key of ['input_tokens', 'output_tokens']) {
    if (!Number.isInteger(usage[key]) || usage[key] < 0) throw new Error(`TypeSafe response has invalid usage.${key}`);
  }
  const answers = requiredObject(body.answers, 'TypeSafe response answers');
  const expectedIds = Object.keys(request.questions).sort();
  const actualIds = Object.keys(answers).sort();
  if (actualIds.length !== expectedIds.length || actualIds.some((id, index) => id !== expectedIds[index])) throw new Error('TypeSafe response answer ids do not match request questions');
  for (const id of expectedIds) {
    const question = request.questions[id];
    const answer = requiredObject(answers[id], `answer ${id}`);
    if (answer.type !== question.type) throw new Error(`TypeSafe response type mismatch for ${id}`);
    if (question.type === 'noul') probability(answer.noul, `${id}.noul`);
    if (question.type === 'choice') {
      probability(answer.confidence, `${id}.confidence`);
      const choices = Object.keys(question.criteria);
      if (!choices.includes(answer.choice)) throw new Error(`TypeSafe response has invalid choice for ${id}`);
      validateProbabilityMap(answer.probabilities, choices, `${id}.probabilities`);
    }
    if (question.type === 'score') {
      probability(answer.confidence, `${id}.confidence`);
      if (typeof answer.score !== 'number' || !Number.isFinite(answer.score) || answer.score < 0 || answer.score > question.criteria.length - 1) throw new Error(`TypeSafe response has invalid score for ${id}`);
      validateProbabilityMap(answer.probabilities, question.criteria.map((_, index) => index), `${id}.probabilities`);
      const legend = requiredObject(answer.legend, `${id}.legend`);
      const legendKeys = Object.keys(legend).sort();
      const expectedLegendKeys = question.criteria.map((_, index) => String(index));
      if (legendKeys.length !== expectedLegendKeys.length || legendKeys.some((key, index) => key !== expectedLegendKeys[index])
        || expectedLegendKeys.some((key, index) => legend[key] !== question.criteria[index])) throw new Error(`TypeSafe response has invalid legend for ${id}`);
    }
  }
  return body;
}

function jsonSha256(value) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

function commonEnvelope(kind, state, questions) {
  return {
    schemaVersion: 1,
    kind,
    shadowOnly: true,
    automaticAction: 'none',
    state,
    questions
  };
}

export function buildMaterialShadowRequest(input) {
  requiredObject(input, 'material input');
  const item = requiredObject(input.item, 'item');
  const policy = requiredObject(input.policy, 'policy');
  const title = requiredText(item.title, 'item.title', 1_000);
  const summary = requiredText(item.summary, 'item.summary', 20_000);
  const topic = requiredText(policy.topic, 'policy.topic', 4_000);
  const existingItems = optionalArray(input.existingItems, 'existingItems', 32);

  const evidence = optionalArray(item.evidence, 'item.evidence', 64);
  const evidenceIds = new Set();
  for (const entry of evidence) {
    requiredObject(entry, 'evidence entry');
    const id = requiredText(entry.id, 'evidence entry id', 128);
    if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/.test(id) || evidenceIds.has(id)) throw new Error('evidence ids must be unique safe identifiers');
    evidenceIds.add(id);
    requiredText(entry.observation, `evidence observation for ${id}`, 8_000);
  }
  const claims = optionalArray(item.claims, 'item.claims', 16);
  if (!claims.length) throw new Error('item.claims must contain at least one claim');
  const claimIds = new Set();
  for (const claim of claims) {
    requiredObject(claim, 'claim entry');
    const id = requiredText(claim.id, 'claim id', 64);
    if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(id) || claimIds.has(id)) throw new Error('claim ids must be unique safe identifiers');
    claimIds.add(id);
    requiredText(claim.text, `claim text for ${id}`, 4_000);
    const refs = optionalArray(claim.evidenceRefs, `claim evidenceRefs for ${id}`, 16);
    if (!refs.length || refs.some(ref => typeof ref !== 'string' || !evidenceIds.has(ref))) throw new Error(`claim ${id} must reference declared evidence`);
  }

  const state = {
    item: {
      title,
      summary,
      source: item.source ?? null,
      publishedAt: item.publishedAt ?? null,
      metrics: item.metrics ?? null,
      claims,
      evidence
    },
    policy: {
      topic,
      audience: policy.audience ?? null,
      acceptanceNotes: policy.acceptanceNotes ?? null
    },
    existingItems
  };
  const questions = {
    topic_fit: {
      type: 'score',
      instructions: 'How directly does `item` serve the business topic and audience defined in `policy`?',
      criteria: MATERIAL_SCORE_LEVELS.topicFit
    },
    novelty: {
      type: 'score',
      instructions: 'How much useful new information does `item` add compared with `existingItems`?',
      criteria: MATERIAL_SCORE_LEVELS.novelty
    },
    likely_duplicate: {
      type: 'noul',
      instructions: 'Is `item` substantially the same underlying event, source, or creative pattern as any entry in `existingItems`?',
      criteria: {
        true: 'Substantially duplicates an existing entry despite wording differences.',
        false: 'Materially distinct from all supplied existing entries.'
      }
    }
  };
  for (const claim of claims) {
    questions[`claim_${claim.id}_supported`] = {
      type: 'noul',
      instructions: `Does the evidence referenced by claim id ${claim.id} directly support that claim? Judge only the referenced observations and locators; do not use outside knowledge or an upstream verified flag.`,
      criteria: {
        true: 'The referenced evidence directly supports the claim as written.',
        false: 'The referenced evidence is missing, indirect, contradictory, or insufficient for the claim as written.'
      }
    };
  }
  return commonEnvelope('typesafe_material_shadow_request', state, questions);
}

export function buildHarnessPreflightShadowRequest(input) {
  requiredObject(input, 'harness preflight input');
  const lockedRequirements = optionalArray(input.lockedRequirements, 'lockedRequirements', 64);
  const mediaBindings = optionalArray(input.mediaBindings, 'mediaBindings', 64);
  const requiredMediaRoles = optionalArray(input.requiredMediaRoles, 'requiredMediaRoles', 32);
  if (!lockedRequirements.length) throw new Error('lockedRequirements must contain at least one requirement');
  const prompt = requiredText(input.prompt, 'prompt', 32_000);

  const state = {
    route: input.route ?? null,
    sourceFacts: input.sourceFacts ?? null,
    lockedRequirements,
    requiredMediaRoles,
    prompt,
    mediaBindings,
    executionControl: input.executionControl ?? null,
    claimedStatus: input.claimedStatus ?? null
  };
  const questions = {
    contains_execution_contradiction: {
      type: 'noul',
      instructions: 'Does the combination of `prompt`, `mediaBindings`, `executionControl`, and `route` contain an instruction that conflicts with another supplied instruction?',
      criteria: {
        true: 'At least one concrete execution conflict exists.',
        false: 'No concrete conflict is present in the supplied state.'
      }
    },
    unsupported_completion_claim: {
      type: 'noul',
      instructions: 'Does `claimedStatus` assert generation, delivery, acceptance, or platform completion without corresponding evidence in the supplied state?',
      criteria: {
        true: 'The status overclaims what the supplied evidence proves.',
        false: 'The status is absent, cautious, or supported by supplied evidence.'
      }
    }
  };
  lockedRequirements.forEach((requirement, index) => {
    requiredText(requirement, `lockedRequirements[${index}]`, 4_000);
    questions[`requirement_${String(index + 1).padStart(2, '0')}_preserved`] = {
      type: 'noul',
      instructions: `Does the supplied execution package preserve lockedRequirements[${index}] without omission, weakening, or contradiction?`,
      criteria: {
        true: 'This one requirement is explicitly preserved or deterministically covered.',
        false: 'This one requirement is omitted, weakened, or contradicted.'
      }
    };
  });
  for (const role of requiredMediaRoles) {
    requiredObject(role, 'requiredMediaRoles entry');
    const id = requiredText(role.id, 'required media role id', 64);
    if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(id)) throw new Error('required media role ids must be safe identifiers');
    requiredText(role.description, `required media role description for ${id}`, 2_000);
    const questionId = `binding_${id}_complete`;
    if (questions[questionId]) throw new Error('required media role ids must be unique');
    questions[questionId] = {
      type: 'noul',
      instructions: `Does mediaBindings contain one explicit binding that fulfills required media role id ${id}? Judge semantic coverage only; do not claim that a file exists or was uploaded.`,
      criteria: {
        true: 'The required role has one explicit and semantically correct binding.',
        false: 'The required role is missing, ambiguous, or bound to the wrong medium.'
      }
    };
  }
  return commonEnvelope('typesafe_harness_preflight_shadow_request', state, questions);
}

export function buildSkillRouteShadowRequest(input) {
  requiredObject(input, 'skill route input');
  const request = requiredText(input.request, 'request', 12_000);
  const roster = optionalArray(input.roster, 'roster', 24);
  if (!roster.length) throw new Error('roster must contain at least one skill');
  const names = new Set();
  const criteria = Object.create(null);
  const reservedNames = new Set(['none', '__proto__', 'constructor', 'prototype']);
  for (const entry of roster) {
    requiredObject(entry, 'roster entry');
    const name = requiredText(entry.name, 'roster entry name', 128);
    const description = requiredText(entry.description, `roster description for ${name}`, 4_000);
    if (!/^[A-Za-z0-9][A-Za-z0-9:_-]{0,127}$/.test(name) || names.has(name) || reservedNames.has(name)) throw new Error('roster skill names must be unique non-reserved safe identifiers');
    names.add(name);
    criteria[name] = description;
  }
  criteria.none = 'No listed skill materially helps with the request.';

  return commonEnvelope('typesafe_skill_route_shadow_request', {
    request,
    routingPolicy: input.routingPolicy ?? 'Select at most one skill. Prefer none when the request is ordinary, deterministic, or outside the roster.'
  }, {
    selected_skill: {
      type: 'choice',
      instructions: 'Which single listed skill best helps fulfill `request` under `routingPolicy`?',
      criteria
    },
    needs_specialized_skill: {
      type: 'noul',
      instructions: 'Does fulfilling `request` materially benefit from one of the listed specialized skills?',
      criteria: {
        true: 'A listed skill adds task-specific instructions or capabilities needed for a good result.',
        false: 'No listed skill is needed or applicable.'
      }
    }
  });
}

export function buildTypeSafeShadowRequest(mode, input) {
  if (mode === 'material') return buildMaterialShadowRequest(input);
  if (mode === 'harness-preflight') return buildHarnessPreflightShadowRequest(input);
  if (mode === 'skill-route') return buildSkillRouteShadowRequest(input);
  throw new Error('mode must be material, harness-preflight, or skill-route');
}

export function estimateTypeSafeCostUsd(usage, rate = TYPESAFE_INPUT_USD_PER_MILLION) {
  const inputTokens = Number(usage?.input_tokens ?? 0);
  if (!Number.isFinite(inputTokens) || inputTokens < 0) return null;
  return Number(((inputTokens / 1_000_000) * rate).toFixed(9));
}

export async function runTypeSafeShadow({
  request,
  apiKey,
  model = TYPESAFE_DEFAULT_MODEL,
  fetchImpl = fetch,
  now = () => new Date().toISOString(),
  timeoutMs = 15_000,
  maxInputTokens = 60_000,
  maxCostUsd = 0.01
}) {
  requiredObject(request, 'request');
  const credential = requiredText(apiKey, 'TYPESAFE_API_KEY', 4_096);
  const payload = { state: request.state, questions: request.questions, model };
  const conservativeInputTokenEstimate = Buffer.byteLength(JSON.stringify(payload), 'utf8');
  const conservativeCostEstimateUsd = estimateTypeSafeCostUsd({ input_tokens: conservativeInputTokenEstimate });
  if (!Number.isInteger(maxInputTokens) || maxInputTokens < 1 || conservativeInputTokenEstimate > maxInputTokens) throw new Error('TypeSafe request exceeds max input token budget');
  if (typeof maxCostUsd !== 'number' || !Number.isFinite(maxCostUsd) || maxCostUsd <= 0 || conservativeCostEstimateUsd > maxCostUsd) throw new Error('TypeSafe request exceeds max cost budget');
  if (!Number.isInteger(timeoutMs) || timeoutMs < 100 || timeoutMs > 60_000) throw new Error('TypeSafe timeout must be between 100 and 60000 ms');
  const requestSha256 = jsonSha256(payload);
  const response = await fetchImpl('https://api.typesafe.ai/v1/systemone', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${credential}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(timeoutMs)
  });
  let body;
  try {
    body = await response.json();
  } catch {
    body = null;
  }
  if (!response.ok) throw new Error(`TypeSafe request failed with status ${response.status}; automatic retry is disabled`);
  validateTypeSafeResponse(body, request, model);
  return {
    schemaVersion: 1,
    kind: 'typesafe_shadow_result',
    shadowOnly: true,
    automaticAction: 'none',
    generatedAt: now(),
    requestKind: request.kind,
    request,
    requestSha256,
    modelRequested: model,
    modelReturned: body?.model ?? null,
    answers: body?.answers ?? {},
    usage: body?.usage ?? null,
    estimatedInputCostUsd: estimateTypeSafeCostUsd(body?.usage),
    budget: {
      attempts: 1,
      automaticRetry: false,
      timeoutMs,
      conservativeInputTokenEstimate,
      conservativeCostEstimateUsd,
      maxInputTokens,
      maxCostUsd
    },
    limitations: [
      'This result is a semantic judgment over supplied text, not proof of file, media, platform, or delivery state.',
      'No publication, Gate transition, skill execution, paid generation, or external write is authorized by this result.',
      'Thresholds remain uncalibrated until evaluated on labeled project examples.'
    ]
  };
}
