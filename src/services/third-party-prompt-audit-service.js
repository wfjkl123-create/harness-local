import { selectedExecutionPackageId } from './execution-package-selection.js';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { OpenCodexAuditAdapter } from '../adapters/opencodex-audit-adapter.js';
import { assertCleanContextPromptAuditModel } from '../adapters/opencodex-audit-adapter.js';
import { assertProjectState } from '../domain/project-state.js';
import {
  assertThirdPartyPromptAudit,
  assertThirdPartyPromptAuditApproval
} from '../domain/third-party-prompt-audit.js';
import { assertSeedanceMediaBindingContract } from './seedance-media-binding-service.js';
import { requireCleanSeedanceExecutionPrompt } from './seedance-prompt-lint-service.js';
import { sha256File } from '../storage/checksum.js';
import { readJson, writeJsonAtomic } from '../storage/json-store.js';
import { withProjectLock } from '../storage/project-lock.js';
import { commitJsonTransaction } from '../storage/transaction-journal.js';
import { inspectArtifactFile, verifyLockedArtifact } from './artifact-file-service.js';
import { registerArtifact } from './intake-service.js';
import { autoLockArtifact } from './review-service.js';

const SHA256 = /^[a-f0-9]{64}$/;
const REQUIRED_COVERAGE = Object.freeze([
  'model_body_purity',
  'workflow_or_platform_metadata',
  'internal_identifiers_and_audit_prose',
  'media_reference_self_containment',
  'visible_output_constraints_only'
]);

// Optional constraint blocks are judged by utility and content, not by language.
const INTERNAL_CONTRACT_BLOCK_CRITERION = 'Well-formed performance-continuity-v1 and director-constraints-v1 blocks are optional: their labels and local shot/character labels are allowed when they clarify necessary visible timing, spatial or continuity constraints. All block contents remain subject to every purity criterion; blocks cannot hide workflow, checksum, transport or audit metadata. Do not require blocks or reject necessary English camera terms solely because they are English. Flag redundant, conflicting or unexplained constraints; uncertain utility requires human clarification.';

function requiredText(value, label) {
  if (typeof value !== 'string' || value.trim() === '') throw new TypeError(`${label} must be a non-empty string`);
  return value;
}

function safeRelative(root, value, label) {
  if (typeof value !== 'string' || value.trim() === '' || isAbsolute(value)) throw new Error(`${label} must be a project-relative path`);
  const path = resolve(root, value);
  const rel = relative(resolve(root), path);
  if (rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)) throw new Error(`${label} must stay inside the project`);
  return { path, relativePath: rel.split(sep).join('/') };
}

function digest(value) {
  return createHash('sha256').update(`${JSON.stringify(value, null, 2)}\n`).digest('hex');
}

// LibTV removes a terminal line break from a text-node value. Audit the exact
// text that reaches the platform; inspectArtifactFile still locks the source
// file before this normalization occurs.
function platformPromptBinding(path, sourceSha256, sourceText) {
  const text = sourceText.replace(/\r?\n$/, '');
  return {
    path,
    sha256: createHash('sha256').update(text).digest('hex'),
    text,
    sourceSha256
  };
}

function providerFor(model) {
  const match = model.match(/^(?:claude-ocx-)?(anthropic|kimi|qwen)(?:--|\/)/);
  if (match) return match[1];
  if (/^gpt-[A-Za-z0-9._-]+$/.test(model)) return 'openai';
  throw new Error('cannot identify the isolated prompt-audit provider');
}

function policyRequired(state) {
  return state?.promptAuditPolicy?.enforcement === 'external_clean_context_required';
}

async function requireFile(root, binding, label) {
  const file = safeRelative(root, binding?.path, label);
  const actual = await sha256File(file.path);
  if (actual !== binding?.sha256) throw new Error(`${label} checksum changed`);
  return file;
}

async function currentPromptBinding(root, segmentId) {
  const state = assertProjectState(await readJson(join(root, 'project-state.json')));
  // A technical route change may retain an older fixed-name package as
  // evidence. Only an explicit current operation-spec selection can override
  // historical filename precedence; revision numbers alone never change route.
  const spec = await readJson(join(root, 'brief', 'operation-spec.json'))
    .catch(error => error.code === 'ENOENT' ? null : Promise.reject(error));
  const selectedId = selectedExecutionPackageId(spec, segmentId);
  if (selectedId !== null) {
    if (state.routeDecision?.executionClass === 'mechanical_asset_prompt') {
      throw new Error('explicit execution-package selection is not supported for mechanical prompt bundles');
    }
    return currentSelectedPromptBinding(root, state, segmentId, spec, selectedId);
  }
  if (state.routeDecision?.executionClass === 'mechanical_asset_prompt') {
    return currentMechanicalPromptBinding(root, state, segmentId);
  }
  const specialized = await currentSpecializedPromptBinding(root, state, segmentId);
  if (specialized) return specialized;
  return currentGenericPromptBinding(root, state, segmentId);
}

async function currentSelectedPromptBinding(root, state, segmentId, spec, id) {
  if (spec.projectId !== undefined && spec.projectId !== state.projectId) {
    throw new Error('explicit execution-package selection belongs to another project');
  }
  const matches = state.artifacts.filter(item => item.id === id);
  if (matches.length !== 1 || matches[0].type !== 'execution_package'
    || matches[0].segmentId !== segmentId || matches[0].status !== 'locked'
    || matches[0].invalidatedByScopeRevisionId || matches[0].supersededByArtifactId) {
    throw new Error('explicit execution-package selection must identify one current locked package for this segment');
  }
  const artifact = matches[0];
  const packageFile = await verifyLockedArtifact(root, artifact);
  const value = await readJson(packageFile.path);
  if (value.segmentId !== undefined && value.segmentId !== segmentId) {
    throw new Error('selected execution-package payload belongs to another segment');
  }
  const specialized = typeof value.executionPromptPath === 'string';
  const promptPath = specialized ? value.executionPromptPath : value.promptPath;
  const promptFile = await inspectArtifactFile(root, promptPath);
  if (specialized) {
    if (!SHA256.test(value.executionPromptSha256 ?? '') || promptFile.sha256 !== value.executionPromptSha256) {
      throw new Error('selected execution prompt checksum changed or is missing');
    }
  } else {
    const prompts = state.artifacts.filter(item => item.type === 'seedance_prompt'
      && item.segmentId === segmentId && item.path === promptPath && item.status === 'locked'
      && item.sha256 === promptFile.sha256 && !item.invalidatedByScopeRevisionId);
    if (prompts.length !== 1) throw new Error('selected generic execution prompt must have one exact locked artifact');
    await verifyLockedArtifact(root, prompts[0]);
  }
  const bindings = specialized ? assertStandaloneMediaBindings(value.mediaBindings)
    : assertSeedanceMediaBindingContract(value);
  const promptText = await readFile(promptFile.path, 'utf8');
  const lint = requireCleanSeedanceExecutionPrompt(promptText, { bindings });
  return {
    state,
    package: { path: artifact.path, sha256: packageFile.sha256 },
    prompt: platformPromptBinding(promptPath, promptFile.sha256, promptText),
    bindings,
    mediaBindingSha256: digest(bindings),
    localLint: lint
  };
}

async function currentGenericPromptBinding(root, state, segmentId) {
  const packagePattern = new RegExp(`^prompts/${segmentId}/seedance-package(?:-v\\d+)?\\.json$`);
  const candidates = (state.artifacts ?? [])
    .filter(item => item.type === 'execution_package' && item.status === 'locked' && packagePattern.test(item.path ?? ''))
    .sort((left, right) => right.revision - left.revision || right.id.localeCompare(left.id));
  const artifact = candidates[0] ?? null;
  // Older projects predate artifact registration for the generic package.
  // Preserve their established filename-based binding; once a registered
  // revision exists, it becomes the sole authoritative package and must lock.
  if (artifact) await verifyLockedArtifact(root, artifact);
  const packagePath = artifact?.path ?? `prompts/${segmentId}/seedance-package.json`;
  const packageFile = await inspectArtifactFile(root, packagePath);
  if (artifact && packageFile.sha256 !== artifact.sha256) throw new Error('locked generic execution package checksum changed');
  const packageValue = await readJson(packageFile.path);
  const promptFile = await inspectArtifactFile(root, packageValue.promptPath);
  const promptArtifact = (state.artifacts ?? []).find(item => item.type === 'seedance_prompt'
    && item.path === packageValue.promptPath && item.status === 'locked');
  if (artifact && !promptArtifact) throw new Error('generic execution prompt must be locked before third-party prompt audit');
  if (promptArtifact) {
    await verifyLockedArtifact(root, promptArtifact);
    if (promptFile.sha256 !== promptArtifact.sha256) throw new Error('locked generic execution prompt checksum changed');
  }
  const promptText = await readFile(promptFile.path, 'utf8');
  const bindings = assertSeedanceMediaBindingContract(packageValue);
  const lint = requireCleanSeedanceExecutionPrompt(promptText, { bindings });
  return {
    state,
    package: { path: packagePath, sha256: packageFile.sha256 },
    prompt: platformPromptBinding(packageValue.promptPath, promptFile.sha256, promptText),
    bindings,
    mediaBindingSha256: digest(bindings),
    localLint: lint
  };
}

async function currentSpecializedPromptBinding(root, state, segmentId) {
  const packagePaths = [
    `prompts/${segmentId}/seedance20-standard15-package.json`,
    `prompts/${segmentId}/seedance25-standard-package.json`,
    `prompts/${segmentId}/seedance25-standard30-package.json`,
    `prompts/${segmentId}/seedance25-video-edit-package.json`
  ];
  for (const packagePath of packagePaths) {
    const packageValue = await readJson(join(root, packagePath)).catch(error => error.code === 'ENOENT' ? null : Promise.reject(error));
    if (!packageValue) continue;
    const packageFile = await inspectArtifactFile(root, packagePath);
    if (typeof packageValue?.executionPromptPath !== 'string' || !SHA256.test(packageValue.executionPromptSha256 ?? '')) {
      throw new Error('specialized execution package lacks an exact compiled prompt binding');
    }
    const artifact = (state.artifacts ?? []).find(item => item.type === 'execution_package'
      && item.path === packagePath && item.sha256 === packageFile.sha256 && item.status === 'locked');
    if (!artifact) throw new Error('specialized execution package must be locked before third-party prompt audit');
    await verifyLockedArtifact(root, artifact);
    const promptFile = await inspectArtifactFile(root, packageValue.executionPromptPath);
    if (promptFile.sha256 !== packageValue.executionPromptSha256) throw new Error('specialized execution prompt checksum changed');
    const promptText = await readFile(promptFile.path, 'utf8');
    const bindings = assertStandaloneMediaBindings(packageValue.mediaBindings);
    const lint = requireCleanSeedanceExecutionPrompt(promptText, { bindings });
    return {
      state,
      package: { path: packagePath, sha256: packageFile.sha256 },
      prompt: platformPromptBinding(packageValue.executionPromptPath, promptFile.sha256, promptText),
      bindings,
      mediaBindingSha256: digest(bindings),
      localLint: lint
    };
  }
  // Director-built single-take packages use versioned execution-unit paths
  // instead of one of the fixed standard filenames above. Prefer the latest
  // locked package for the requested segment and apply the same exact prompt,
  // checksum, binding, and local-lint checks.
  const candidates = (state.artifacts ?? [])
    .filter(item => item.type === 'execution_package' && item.status === 'locked'
      && item.segmentId === segmentId && typeof item.path === 'string')
    .sort((left, right) => right.revision - left.revision || right.id.localeCompare(left.id));
  for (const artifact of candidates) {
    const packageValue = await readJson(join(root, artifact.path)).catch(error => error.code === 'ENOENT' ? null : Promise.reject(error));
    if (!packageValue || typeof packageValue.executionPromptPath !== 'string'
      || !SHA256.test(packageValue.executionPromptSha256 ?? '')
      || !Array.isArray(packageValue.mediaBindings)) continue;
    await verifyLockedArtifact(root, artifact);
    const packageFile = await inspectArtifactFile(root, artifact.path);
    if (packageFile.sha256 !== artifact.sha256) throw new Error('locked versioned execution package checksum changed');
    const promptFile = await inspectArtifactFile(root, packageValue.executionPromptPath);
    if (promptFile.sha256 !== packageValue.executionPromptSha256) throw new Error('versioned execution prompt checksum changed');
    const promptText = await readFile(promptFile.path, 'utf8');
    const bindings = assertStandaloneMediaBindings(packageValue.mediaBindings);
    const lint = requireCleanSeedanceExecutionPrompt(promptText, { bindings });
    return {
      state,
      package: { path: artifact.path, sha256: packageFile.sha256 },
      prompt: platformPromptBinding(packageValue.executionPromptPath, promptFile.sha256, promptText),
      bindings,
      mediaBindingSha256: digest(bindings),
      localLint: lint
    };
  }
  return null;
}

function assertStandaloneMediaBindings(bindings) {
  if (!Array.isArray(bindings)) throw new Error('mechanical segment requires deterministic media bindings');
  const synthetic = {
    mediaBindingContractVersion: 1,
    mediaBindings: bindings,
    responsibilityMap: {},
    imageInputs: [],
    videoInputs: [],
    audioInputs: []
  };
  for (const binding of bindings) {
    if (!binding || typeof binding !== 'object') throw new Error('mechanical segment has an invalid media binding');
    const field = binding.mediaKind === 'image' ? 'imageInputs'
      : binding.mediaKind === 'video' ? 'videoInputs'
        : binding.mediaKind === 'audio' ? 'audioInputs' : null;
    if (!field) throw new Error('mechanical segment has an invalid media binding kind');
    synthetic[field].push({ id: binding.id, sha256: binding.sha256 });
    synthetic.responsibilityMap[binding.id] = {
      controls: binding.controls,
      mustNotControl: binding.mustNotControl
    };
  }
  return assertSeedanceMediaBindingContract(synthetic);
}

async function currentMechanicalPromptBinding(root, state, segmentId) {
  const candidates = state.artifacts.filter(item => item.type === 'execution_package'
    && item.executionClass === 'mechanical_asset_prompt' && item.status === 'locked')
    .sort((left, right) => right.revision - left.revision || right.id.localeCompare(left.id));
  const artifact = candidates[0];
  if (!artifact) throw new Error('a locked mechanical execution package is required for third-party prompt audit');
  await verifyLockedArtifact(root, artifact);
  const packageFile = await inspectArtifactFile(root, artifact.path);
  if (packageFile.sha256 !== artifact.sha256) throw new Error('locked mechanical execution package checksum changed');
  const packageValue = await readJson(packageFile.path);
  const segment = packageValue?.segments?.find(item => item?.id === segmentId);
  if (!segment?.executionPrompt?.path || !segment?.executionPrompt?.sha256) {
    throw new Error(`mechanical execution package does not contain ${segmentId}`);
  }
  const promptFile = await inspectArtifactFile(root, segment.executionPrompt.path);
  if (promptFile.sha256 !== segment.executionPrompt.sha256) throw new Error('locked mechanical execution prompt checksum changed');
  const promptText = await readFile(promptFile.path, 'utf8');
  const bindings = assertStandaloneMediaBindings(segment.mediaBindings);
  const lint = requireCleanSeedanceExecutionPrompt(promptText, { bindings });
  return {
    state,
    package: { path: artifact.path, sha256: packageFile.sha256 },
    prompt: platformPromptBinding(segment.executionPrompt.path, promptFile.sha256, promptText),
    bindings,
    mediaBindingSha256: digest(bindings),
    localLint: lint
  };
}

function briefFor({ state, segmentId, packageBinding, promptBinding, bindings, mediaBindingSha256 }) {
  return {
    kind: 'third_party_prompt_audit_brief_v1',
    projectId: state.projectId,
    segmentId,
    contextMode: 'isolated_prompt_bundle',
    auditorRole: 'You are an independent prompt-purity auditor. You receive only this exact rendered prompt and its positional media tags. You have no project history, source footage, or conversation context. Do not improve or rewrite the prompt.',
    target: {
      renderedPrompt: promptBinding.text,
      promptSha256: promptBinding.sha256,
      sourcePromptSha256: promptBinding.sourceSha256,
      packageSha256: packageBinding.sha256,
      mediaTags: bindings.map(binding => ({ tag: binding.tag, mediaKind: binding.mediaKind })),
      mediaBindingSha256
    },
    mandatoryCoverage: REQUIRED_COVERAGE,
    passCriteria: [
      'The rendered body contains only visible scene, action, camera, identity, product, sound, exclusion, and positional media-role instructions.',
      INTERNAL_CONTRACT_BLOCK_CRITERION,
      'The rendered body contains no production workflow stage, generation or editing platform name, model name, internal asset ID, checksum, transport rule, audit instruction, post-production instruction, or review instruction. A social or commerce app name used only in spoken dialogue or visible story content is not production metadata.',
      'Every media tag is positional, present in the declared tag list, and has a self-contained creative role.',
      'The prompt does not rely on prior conversation, prior segments, hidden files, or unstated project context.'
    ],
    failCriteria: [
      'Any B-roll/A-roll label, Gate reference, generation or editing platform or model name, internal controller/transport wording, SHA/hash, asset identifier, audit text, package/node/canvas operation, or deterministic post-production instruction appears in the rendered prompt. A social or commerce app name solely in dialogue or visible story content is not grounds for failure.',
      'A media tag is unbound, a role depends on an internal identifier, or the text asks the model to infer omitted context.'
    ],
    outputContract: 'Return PASS only when every mandatory coverage category passes and there are no blocker findings. Return FAIL for any ambiguity or prohibited metadata.',
    createdAt: new Date().toISOString()
  };
}

// This is deliberately narrower than the locally retained brief.  The
// external reviewer receives neither the project/segment identity nor any
// internal package, checksum, or media-asset identifiers.  Local code binds
// its answer back to those exact bytes before a PASS can unlock a canvas.
function externalSubmissionFor(brief) {
  return {
    kind: 'third_party_prompt_auditor_submission_v1',
    contextMode: 'isolated_prompt_bundle',
    auditorRole: 'You are an independent prompt-purity auditor. You receive only this exact rendered prompt and its positional media tags. You have no project history, source footage, or conversation context. Do not improve or rewrite the prompt.',
    target: {
      renderedPrompt: brief.target.renderedPrompt,
      mediaTags: brief.target.mediaTags
    },
    mandatoryCoverage: brief.mandatoryCoverage,
    passCriteria: brief.passCriteria,
    failCriteria: brief.failCriteria,
    outputContract: brief.outputContract
  };
}

export async function prepareThirdPartyPromptAudit(root, segmentId) {
  root = resolve(root);
  const current = await currentPromptBinding(root, segmentId);
  if (!policyRequired(current.state)) throw new Error('third-party prompt audit policy is not enabled for this project');
  const priorBriefs = await readdir(join(root, 'reviews', 'third-party-prompt-audit-briefs')).catch(error => error.code === 'ENOENT' ? [] : Promise.reject(error));
  const revision = 1 + priorBriefs.filter(name => name.startsWith(`${segmentId}-v`) && name.endsWith('.json')).length;
  const brief = briefFor({
    state: current.state,
    segmentId,
    packageBinding: current.package,
    promptBinding: current.prompt,
    bindings: current.bindings,
    mediaBindingSha256: current.mediaBindingSha256
  });
  const path = `reviews/third-party-prompt-audit-briefs/${segmentId}-v${revision}-${current.prompt.sha256.slice(0, 12)}.json`;
  await writeJsonAtomic(join(root, path), brief);
  const sha256 = await sha256File(join(root, path));
  return {
    kind: 'third_party_prompt_audit_preparation_v1',
    mutatesExternalModel: false,
    cleanContext: 'isolated_prompt_bundle',
    brief: { path, sha256 },
    binding: {
      brief: { path, sha256 },
      prompt: { path: current.prompt.path, sha256: current.prompt.sha256 },
      package: current.package,
      mediaBindingSha256: current.mediaBindingSha256
    },
    requiredCoverage: REQUIRED_COVERAGE,
    next: 'A human must authorize exactly one named isolated auditor model and a bounded audit budget for this exact brief. No canvas node may be prepared until its PASS artifact is locked.'
  };
}

async function verifyApprovalBinding(root, approval) {
  const [briefFile, packageFile] = await Promise.all([
    requireFile(root, approval.binding.brief, 'prompt audit brief'),
    requireFile(root, approval.binding.package, 'prompt audit package')
  ]);
  const brief = await readJson(briefFile.path);
  if (brief.kind !== 'third_party_prompt_audit_brief_v1' || brief.projectId !== approval.projectId || brief.segmentId !== approval.segmentId) {
    throw new Error('approval must bind a matching third-party prompt-audit brief');
  }
  const current = await currentPromptBinding(root, approval.segmentId);
  if (brief.target?.promptSha256 !== approval.binding.prompt.sha256 || brief.target?.sourcePromptSha256 !== current.prompt.sourceSha256 || brief.target?.packageSha256 !== approval.binding.package.sha256
    || brief.target?.mediaBindingSha256 !== approval.binding.mediaBindingSha256) {
    throw new Error('prompt audit brief binding changed after approval');
  }
  if (current.package.path !== approval.binding.package.path || current.package.sha256 !== approval.binding.package.sha256) {
    throw new Error('compiled package changed after approval');
  }
  if (current.prompt.path !== approval.binding.prompt.path || current.prompt.sha256 !== approval.binding.prompt.sha256) {
    throw new Error('compiled prompt changed after approval');
  }
  if (digest(current.bindings) !== approval.binding.mediaBindingSha256) throw new Error('compiled media binding changed after approval');
  if (current.prompt.text !== brief.target.renderedPrompt) throw new Error('prompt audit brief does not contain the exact submitted prompt bytes');
  return { brief, briefFile, packageFile };
}

export async function persistThirdPartyPromptAuditApproval(root, approval) {
  root = resolve(root);
  approval = assertThirdPartyPromptAuditApproval(approval);
  const state = assertProjectState(await readJson(join(root, 'project-state.json')));
  if (!policyRequired(state)) throw new Error('third-party prompt audit policy is not enabled for this project');
  if (approval.projectId !== state.projectId) throw new Error('prompt audit approval projectId does not match the project');
  await verifyApprovalBinding(root, approval);
  return withProjectLock(root, async () => {
    const path = join(root, 'reviews', `${encodeURIComponent(approval.id)}.json`);
    await readJson(path).then(() => { throw new Error(`prompt audit approval already exists: ${approval.id}`); }, error => {
      if (error.code !== 'ENOENT') throw error;
    });
    await writeJsonAtomic(path, approval);
    return approval;
  });
}

async function priorRuns(root, approvalId) {
  const entries = await readdir(join(root, 'runs'), { withFileTypes: true }).catch(error => error.code === 'ENOENT' ? [] : Promise.reject(error));
  const runs = [];
  for (const entry of entries) {
    if (!entry.isFile() || entry.name.startsWith('._') || !entry.name.endsWith('.json')) continue;
    const value = await readJson(join(root, 'runs', entry.name));
    if (value?.kind === 'third_party_prompt_audit_run_v1' && value.approvalId === approvalId) runs.push(value);
  }
  return runs;
}

function assertConsistentReport(report, coverage) {
  const byCategory = new Map(report.coverage.map(item => [item.category, item.status]));
  const missing = coverage.filter(category => !byCategory.has(category));
  if (missing.length > 0) throw new Error(`third-party prompt auditor omitted required coverage: ${missing.join(', ')}`);
  if (report.decision !== 'PASS') return;
  if (report.findings.some(item => item.severity === 'blocker')) throw new Error('third-party prompt auditor returned PASS with a blocker');
  const failed = coverage.filter(category => byCategory.get(category) !== 'PASS');
  if (failed.length > 0) throw new Error(`third-party prompt auditor did not PASS required coverage: ${failed.join(', ')}`);
}

async function writeSandbox(root, approval, brief) {
  const directory = join(root, 'reviews', 'third-party-prompt-audit-sandboxes', encodeURIComponent(approval.id));
  const submission = externalSubmissionFor(brief);
  await mkdir(directory, { recursive: true });
  await writeFile(join(directory, 'brief.json'), `${JSON.stringify(submission, null, 2)}\n`, { mode: 0o600 });
  return { directory, submission, sha256: digest(submission) };
}

export async function executeThirdPartyPromptAudit(root, input, options = {}) {
  root = resolve(root);
  const approval = assertThirdPartyPromptAuditApproval(await readJson(join(root, 'reviews', `${encodeURIComponent(input.approvalId)}.json`)));
  const state = assertProjectState(await readJson(join(root, 'project-state.json')));
  if (!policyRequired(state) || approval.projectId !== state.projectId) throw new Error('third-party prompt audit policy or project binding is invalid');
  const verified = await verifyApprovalBinding(root, approval);
  const runId = options.runId ?? `third-party-prompt-audit-${randomUUID()}`;
  const sessionId = options.sessionId ?? randomUUID();
  const runPath = join(root, 'runs', `${encodeURIComponent(runId)}.json`);
  const sandbox = await writeSandbox(root, approval, verified.brief);
  const adapter = options.adapter ?? new OpenCodexAuditAdapter({
    cwd: sandbox.directory, model: approval.model, budget: approval.budget, executionPolicy: approval.executionPolicy,
    allowGptPromptAudit: true
  });
  const executorPreflight = await adapter.preflight();
  await withProjectLock(root, async () => {
    if ((await priorRuns(root, approval.id)).length >= approval.maxCalls) throw new Error(`prompt audit approval ${approval.id} has already been consumed`);
    await readJson(runPath).then(() => { throw new Error(`prompt audit run already exists: ${runId}`); }, error => {
      if (error.code !== 'ENOENT') throw error;
    });
    await writeJsonAtomic(runPath, {
      id: runId,
      kind: 'third_party_prompt_audit_run_v1',
      status: 'SUBMITTING',
      approvalId: approval.id,
      projectId: approval.projectId,
      segmentId: approval.segmentId,
      provider: providerFor(approval.model),
      model: approval.model,
      sessionId,
      contextMode: 'isolated_prompt_bundle',
      sandbox: relative(root, sandbox.directory).split(sep).join('/'),
      auditorSubmissionSha256: sandbox.sha256,
      binding: structuredClone(approval.binding),
      budget: approval.budget,
      permissions: approval.permissions,
      executionPolicy: approval.executionPolicy,
      executorPreflight,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    });
  });
  try {
    const result = await adapter.audit({
      prompt: JSON.stringify(sandbox.submission, null, 2),
      sessionId,
      requiredCoverage: REQUIRED_COVERAGE
    });
    if (result.sessionId !== sessionId || result.cleanZeroContext !== true || result.model !== approval.model) {
      throw new Error('third-party prompt audit identity does not match its isolated session');
    }
    assertConsistentReport(result.report, REQUIRED_COVERAGE);
    if (approval.budget.unit === 'USD') {
      const expectedUsdEvidence = approval.executionPolicy.costEvidenceRequired;
      const validUsdEvidence = expectedUsdEvidence === 'actual_billed_usd'
        ? result.costEvidence?.classification === 'actual_billed_usd' && result.costEvidence.actualBilledUsd === result.costUsd
        : expectedUsdEvidence === 'runtime_reported_usd'
          ? result.costEvidence?.classification === 'api_list_price_equivalent' && result.costEvidence.amountUsd === result.costUsd
          : false;
      if (!validUsdEvidence) throw new Error(`third-party audit lacks required ${expectedUsdEvidence} evidence`);
      if (!Number.isFinite(result.costUsd) || result.costUsd < 0 || result.costUsd > approval.budget.perCallLimit) throw new Error('third-party audit exceeded its approved USD limit');
    } else if (!Number.isFinite(result.consumedCredits) || result.consumedCredits < 0 || result.consumedCredits > approval.budget.perCallLimit) {
      throw new Error('third-party audit exceeded its approved credit limit');
    }
    const reviewedAt = new Date().toISOString();
    const reportPath = `reviews/third-party-prompt-audits/${encodeURIComponent(runId)}.provider.json`;
    await writeJsonAtomic(join(root, reportPath), result.report);
    const reportSha256 = await sha256File(join(root, reportPath));
    const completed = {
      ...(await readJson(runPath)),
      status: 'SUCCESS',
      decision: result.report.decision,
      ...(approval.budget.unit === 'USD' ? { costUsd: result.costUsd } : { consumedCredits: result.consumedCredits }),
      costEvidence: result.costEvidence ?? null,
      usage: result.usage ?? null,
      reportPath,
      reportSha256,
      updatedAt: reviewedAt
    };
    if (result.report.decision === 'FAIL') {
      await writeJsonAtomic(runPath, completed);
      return { run: completed, audit: null, artifact: null, review: null };
    }
    const revision = 1 + Math.max(0, ...(state.artifacts ?? [])
      .filter(item => item.type === 'third_party_prompt_audit' && item.segmentId === approval.segmentId)
      .map(item => item.revision));
    const audit = assertThirdPartyPromptAudit({
      kind: 'third_party_prompt_audit_v1',
      id: `third-party-prompt-audit-${approval.segmentId}-v${revision}-${approval.binding.prompt.sha256.slice(0, 12)}`,
      projectId: approval.projectId,
      segmentId: approval.segmentId,
      revision,
      decision: 'PASS',
      provider: providerFor(approval.model),
      model: approval.model,
      sessionId,
      runId,
      cleanZeroContext: true,
      contextMode: 'isolated_prompt_bundle',
      briefPath: approval.binding.brief.path,
      briefSha256: approval.binding.brief.sha256,
      reportPath,
      reportSha256,
      promptSha256: approval.binding.prompt.sha256,
      packageSha256: approval.binding.package.sha256,
      mediaBindingSha256: approval.binding.mediaBindingSha256,
      reviewedAt
    });
    const auditPath = `reviews/third-party-prompt-audits/${encodeURIComponent(audit.id)}.json`;
    await writeJsonAtomic(join(root, auditPath), audit);
    const completedWithAudit = {
      ...completed,
      auditPath,
      auditId: audit.id,
      updatedAt: reviewedAt
    };
    await writeJsonAtomic(runPath, completedWithAudit);
    const artifact = await registerArtifact(root, {
      id: audit.id,
      type: 'third_party_prompt_audit',
      segmentId: approval.segmentId,
      revision,
      status: 'draft',
      path: auditPath
    });
    const review = await autoLockArtifact(root, artifact.id, 'auto-locked: isolated third-party prompt audit PASS for the exact compiled prompt');
    return { run: completedWithAudit, audit, artifact: { ...artifact, status: 'locked', lockedByReviewId: review.id }, review };
  } catch (error) {
    await withProjectLock(root, async () => {
      const current = await readJson(runPath);
      await writeJsonAtomic(runPath, {
        ...current,
        status: 'UNCERTAIN',
        errorMessage: error.message,
        ...(error?.code ? { errorCode: error.code } : {}),
        ...(error?.executionEvidence ? { executionEvidence: error.executionEvidence } : {}),
        updatedAt: new Date().toISOString()
      });
    });
    throw error;
  }
}

// Codex task delegation is not an external API call: the clean-context GPT
// reviewer is executed by the orchestrator, then its structured report is
// recorded here against the exact current package.  Keep it deliberately
// separate from the OpenCodex adapter path, which has independent runtime
// cost evidence requirements.
export async function recordDelegatedGptPromptAudit(root, input) {
  root = resolve(root);
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new TypeError('delegated GPT prompt audit input must be an object');
  const segmentId = requiredText(input.segmentId, 'segmentId');
  const model = assertCleanContextPromptAuditModel(input.model);
  if (!/^gpt-[A-Za-z0-9._-]+$/.test(model)) throw new Error('delegated prompt audit requires an explicit catalog GPT model');
  const agentTaskId = requiredText(input.agentTaskId, 'agentTaskId');
  if (input.cleanZeroContext !== true || input.contextMode !== 'isolated_prompt_bundle') {
    throw new Error('delegated GPT prompt audit requires isolated clean context evidence');
  }
  assertConsistentReport(input.report, REQUIRED_COVERAGE);
  const current = await currentPromptBinding(root, segmentId);
  if (!policyRequired(current.state)) throw new Error('third-party prompt audit policy is not enabled for this project');
  if (input.promptSha256 !== current.prompt.sha256 || input.packageSha256 !== current.package.sha256) {
    throw new Error('delegated GPT prompt audit must bind the exact current prompt and package');
  }
  const briefFile = await requireFile(root, { path: input.briefPath, sha256: input.briefSha256 }, 'delegated GPT prompt audit brief');
  const brief = await readJson(briefFile.path);
  if (brief?.kind !== 'third_party_prompt_audit_brief_v1' || brief.projectId !== current.state.projectId
    || brief.segmentId !== segmentId || brief.contextMode !== 'isolated_prompt_bundle'
    || brief.target?.renderedPrompt !== current.prompt.text
    || brief.target?.promptSha256 !== current.prompt.sha256
    || brief.target?.sourcePromptSha256 !== current.prompt.sourceSha256
    || brief.target?.packageSha256 !== current.package.sha256
    || brief.target?.mediaBindingSha256 !== current.mediaBindingSha256) {
    throw new Error('delegated GPT prompt audit brief is stale or does not bind the exact isolated submission');
  }
  const runId = `delegated-gpt-prompt-audit-${randomUUID()}`;
  const reviewedAt = new Date().toISOString();
  const reportPath = `reviews/third-party-prompt-audits/${encodeURIComponent(runId)}.provider.json`;
  await writeJsonAtomic(join(root, reportPath), input.report);
  const reportSha256 = await sha256File(join(root, reportPath));
  const revision = 1 + Math.max(0, ...(current.state.artifacts ?? [])
    .filter(item => item.type === 'third_party_prompt_audit' && item.segmentId === segmentId)
    .map(item => item.revision));
  const audit = assertThirdPartyPromptAudit({
    kind: 'third_party_prompt_audit_v1',
    id: `third-party-prompt-audit-${segmentId}-v${revision}-${current.prompt.sha256.slice(0, 12)}`,
    projectId: current.state.projectId,
    segmentId,
    revision,
    decision: input.report.decision,
    provider: 'openai',
    model,
    sessionId: agentTaskId,
    runId,
    cleanZeroContext: true,
    contextMode: 'isolated_prompt_bundle',
    briefPath: input.briefPath,
    briefSha256: input.briefSha256,
    reportPath,
    reportSha256,
    promptSha256: current.prompt.sha256,
    packageSha256: current.package.sha256,
    mediaBindingSha256: current.mediaBindingSha256,
    reviewedAt
  });
  const auditPath = `reviews/third-party-prompt-audits/${encodeURIComponent(audit.id)}.json`;
  const run = {
    id: runId,
    kind: 'third_party_prompt_audit_run_v1',
    status: 'SUCCESS',
    decision: input.report.decision,
    executionMethod: 'codex_separate_gpt_agent',
    projectId: current.state.projectId,
    segmentId,
    provider: 'openai',
    model,
    sessionId: agentTaskId,
    contextMode: 'isolated_prompt_bundle',
    cleanZeroContext: true,
    binding: {
      prompt: { path: current.prompt.path, sha256: current.prompt.sha256 },
      package: current.package,
      mediaBindingSha256: current.mediaBindingSha256
    },
    reportPath,
    reportSha256,
    auditPath,
    auditId: audit.id,
    createdAt: reviewedAt,
    updatedAt: reviewedAt
  };
  await withProjectLock(root, async () => {
    const latest = assertProjectState(await readJson(join(root, 'project-state.json')));
    if (latest.projectId !== current.state.projectId || !policyRequired(latest)) throw new Error('third-party prompt audit policy changed while recording delegated GPT audit');
    await writeJsonAtomic(join(root, auditPath), audit);
    await writeJsonAtomic(join(root, 'runs', `${encodeURIComponent(runId)}.json`), run);
  });
  if (audit.decision === 'FAIL') return { run, audit: null, artifact: null, review: null };
  const artifact = await registerArtifact(root, {
    id: audit.id,
    type: 'third_party_prompt_audit',
    segmentId,
    revision,
    status: 'draft',
    path: auditPath
  });
  const review = await autoLockArtifact(root, artifact.id, 'auto-locked: isolated delegated GPT prompt audit PASS for the exact compiled prompt');
  return { run, audit, artifact: { ...artifact, status: 'locked', lockedByReviewId: review.id }, review };
}

export async function requireThirdPartyPromptAudit(root, segmentId, fingerprint) {
  root = resolve(root);
  const rawState = await readJson(join(root, 'project-state.json')).catch(error => error.code === 'ENOENT' ? null : Promise.reject(error));
  // Low-level plan/readback utilities are also used by isolated transport
  // tests and legacy packages that deliberately have no project state.  The
  // policy is opt-in for those legacy callers; all current video projects get
  // it during intake or explicit activation.
  if (!rawState) return null;
  const state = assertProjectState(rawState);
  if (!policyRequired(state)) return null;
  const candidates = (state.artifacts ?? [])
    .filter(item => item.type === 'third_party_prompt_audit' && item.segmentId === segmentId)
    .sort((left, right) => right.revision - left.revision || right.id.localeCompare(left.id));
  const artifact = candidates[0];
  if (!artifact || artifact.status !== 'locked') throw new Error(`isolated third-party prompt audit PASS is required before canvas preparation for ${segmentId}`);
  await verifyLockedArtifact(root, artifact);
  const audit = assertThirdPartyPromptAudit(await readJson(join(root, artifact.path)));
  if (audit.id !== artifact.id || audit.revision !== artifact.revision || audit.decision !== 'PASS') throw new Error('third-party prompt audit artifact is invalid');
  const current = await currentPromptBinding(root, segmentId);
  const declaredSourceSha256 = fingerprint?.promptSha256 ?? fingerprint?.executionPromptSha256;
  const promptMatches = audit.promptSha256 === declaredSourceSha256
    || (audit.promptSha256 === current.prompt.sha256 && declaredSourceSha256 === current.prompt.sourceSha256);
  if (!promptMatches || audit.packageSha256 !== fingerprint?.packageSha256) {
    throw new Error('third-party prompt audit is stale for the current compiled prompt or package');
  }
  const run = await readJson(join(root, 'runs', `${encodeURIComponent(audit.runId)}.json`));
  if (run.kind !== 'third_party_prompt_audit_run_v1' || run.status !== 'SUCCESS' || run.auditId !== audit.id
    || run.sessionId !== audit.sessionId || run.contextMode !== 'isolated_prompt_bundle') {
    throw new Error('third-party prompt audit lacks matching isolated execution evidence');
  }
  return {
    id: artifact.id,
    revision: artifact.revision,
    auditSha256: artifact.sha256,
    provider: audit.provider,
    model: audit.model,
    sessionId: audit.sessionId,
    reportPath: audit.reportPath,
    reportSha256: audit.reportSha256,
    contextMode: audit.contextMode,
    reviewedAt: audit.reviewedAt
  };
}

export async function attachThirdPartyPromptAuditToFingerprint(root, segmentId, fingerprint) {
  if (!fingerprint || typeof fingerprint !== 'object' || Array.isArray(fingerprint)) {
    throw new TypeError('fingerprint must be an object');
  }
  const rawState = await readJson(join(resolve(root), 'project-state.json')).catch(error => error.code === 'ENOENT' ? null : Promise.reject(error));
  if (!rawState || !policyRequired(assertProjectState(rawState))) return fingerprint;
  const promptSha256 = fingerprint.promptSha256 ?? fingerprint.executionPromptSha256;
  const promptPath = fingerprint.promptPath ?? fingerprint.executionPromptPath;
  if (typeof promptSha256 !== 'string' || typeof fingerprint.packageSha256 !== 'string') {
    throw new Error('fingerprint requires an exact prompt and package checksum before third-party prompt audit');
  }
  const audit = await requireThirdPartyPromptAudit(root, segmentId, { ...fingerprint, promptSha256, promptPath });
  if (!audit) return fingerprint;
  fingerprint.promptSha256 = promptSha256;
  if (typeof promptPath === 'string') fingerprint.promptPath = promptPath;
  fingerprint.thirdPartyPromptAudit = audit;
  const { sha256: _sha256, ...payload } = fingerprint;
  fingerprint.sha256 = createHash('sha256').update(JSON.stringify(payload)).digest('hex');
  return fingerprint;
}

export async function activateThirdPartyPromptAuditPolicy(root) {
  root = resolve(root);
  return withProjectLock(root, async () => {
    const path = join(root, 'project-state.json');
    const state = assertProjectState(await readJson(path));
    state.promptAuditPolicy = {
      version: 1,
      enforcement: 'external_clean_context_required',
      contextMode: 'isolated_prompt_bundle',
      auditAfterCompilation: true,
      requiredBeforeCanvas: true
    };
    state.blockedReason = 'An isolated third-party prompt audit PASS is required before any new canvas preparation.';
    state.updatedAt = new Date().toISOString();
    assertProjectState(state);
    await writeJsonAtomic(path, state);
    return state.promptAuditPolicy;
  });
}
