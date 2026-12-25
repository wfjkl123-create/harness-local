import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { sha256File } from '../../src/storage/checksum.js';
import { buildSeedanceMediaBindings } from '../../src/services/seedance-media-binding-service.js';
import {
  attachThirdPartyPromptAuditToFingerprint,
  executeThirdPartyPromptAudit,
  persistThirdPartyPromptAuditApproval,
  prepareThirdPartyPromptAudit,
  recordDelegatedGptPromptAudit,
  requireThirdPartyPromptAudit
} from '../../src/services/third-party-prompt-audit-service.js';
import { readJson, writeJsonAtomic } from '../../src/storage/json-store.js';

const model = 'claude-ocx-anthropic--claude-opus-4-8';
const executionPolicy = {
  costEvidenceRequired: 'actual_billed_usd', maxTurns: 1, maxInputTokensPerTurn: 1000, maxOutputTokensPerTurn: 1000,
  requiredExecutorCapabilities: ['max_output_tokens', 'max_turns'],
  pricing: { unit: 'USD_per_million_tokens', inputUsdPerMillion: 5, outputUsdPerMillion: 25, source: 'test-price', verifiedAt: '2026-09-08T00:00:00Z' },
  worstCaseUsd: 0.03
};

async function fixture() {
  const root = await mkdtemp(join(tmpdir(), 'third-party-prompt-audit-'));
  for (const directory of ['prompts/segment-001', 'assets', 'reviews', 'runs']) await mkdir(join(root, directory), { recursive: true });
  const imagePath = join(root, 'assets', 'face.png');
  await writeFile(imagePath, 'face');
  const image = { id: 'face-v1', path: 'assets/face.png', sha256: await sha256File(imagePath), status: 'locked' };
  const packageValue = {
    promptPath: 'prompts/segment-001/execution-prompt.txt',
    imageInputs: [image], videoInputs: [], audioInputs: [],
    responsibilityMap: { 'face-v1': { controls: ['identity'], mustNotControl: ['scene'] } },
    mediaBindingContractVersion: 1
  };
  packageValue.mediaBindings = buildSeedanceMediaBindings(packageValue);
  await writeFile(join(root, packageValue.promptPath), '生成一条竖屏真人视频。@图1只提供脸部身份，不改变服装或背景。画面没有文字、logo或水印。');
  await writeJsonAtomic(join(root, 'prompts/segment-001/seedance-package.json'), packageValue);
  await writeJsonAtomic(join(root, 'project-state.json'), {
    projectId: 'prompt-audit-test', phase: 'production', activeSegmentId: 'segment-001', blockedReason: null,
    videoGovernanceVersion: 2,
    promptAuditPolicy: { version: 1, enforcement: 'external_clean_context_required', contextMode: 'isolated_prompt_bundle', auditAfterCompilation: true, requiredBeforeCanvas: true },
    artifacts: [], updatedAt: '2026-09-08T00:00:00Z'
  });
  return { root };
}

async function specializedFixture() {
  const { root } = await fixture();
  const base = await readJson(join(root, 'prompts/segment-001/seedance-package.json'));
  const promptPath = 'prompts/segment-001/specialized-execution-prompt.txt';
  await writeFile(join(root, promptPath), '生成一条竖屏真人视频。@图1只提供脸部身份，不改变服装或背景。画面没有文字、logo或水印。');
  const specialPackagePath = 'prompts/segment-001/seedance20-standard15-package.json';
  const specialPackage = {
    kind: 'seedance20_standard15_execution_package',
    executionPromptPath: promptPath,
    executionPromptSha256: await sha256File(join(root, promptPath)),
    mediaBindings: base.mediaBindings
  };
  await writeJsonAtomic(join(root, specialPackagePath), specialPackage);
  const packageSha256 = await sha256File(join(root, specialPackagePath));
  const review = {
    id: 'specialized-package-lock-review', actor: 'human', decision: 'approved',
    artifactId: 'specialized-package', artifactSha256: packageSha256, createdAt: '2026-09-08T00:00:00Z'
  };
  await writeJsonAtomic(join(root, 'reviews', `${review.id}.json`), review);
  const state = await readJson(join(root, 'project-state.json'));
  state.artifacts = [{
    id: 'specialized-package', type: 'execution_package', revision: 1, status: 'locked',
    path: specialPackagePath, sha256: packageSha256, lockedByReviewId: review.id
  }];
  await writeJsonAtomic(join(root, 'project-state.json'), state);
  return { root, promptPath, promptSha256: specialPackage.executionPromptSha256, packageSha256 };
}

async function selectedPackageFixture({ generic = false, promptText } = {}) {
  const old = await specializedFixture();
  const { root } = old;
  await mkdir(join(root, 'brief'), { recursive: true });
  const base = await readJson(join(root, 'prompts/segment-001/seedance-package.json'));
  const promptPath = 'prompts/segment-001/selected-firstframe-prompt.txt';
  await writeFile(join(root, promptPath), promptText ?? '固定双人中景。@图1初始化两人的服装和左右站位。右侧店员说：“省点成本吧？”左侧老板闭嘴倾听。');
  const promptSha256 = await sha256File(join(root, promptPath));
  const packagePath = 'prompts/segment-001/selected-firstframe-package-v2.json';
  const value = generic ? { ...base, promptPath } : {
    segmentId: 'segment-001', executionPromptPath: promptPath,
    executionPromptSha256: promptSha256, mediaBindings: base.mediaBindings
  };
  await writeJsonAtomic(join(root, packagePath), value);
  const packageSha256 = await sha256File(join(root, packagePath));
  const artifact = {
    id: 'selected-firstframe-package', type: 'execution_package', segmentId: 'segment-001',
    revision: 2, status: 'locked', path: packagePath, sha256: packageSha256,
    lockedByReviewId: 'selected-package-lock-review'
  };
  await writeJsonAtomic(join(root, 'reviews/selected-package-lock-review.json'), {
    id: artifact.lockedByReviewId, actor: 'human', decision: 'approved',
    artifactId: artifact.id, artifactSha256: packageSha256
  });
  const state = await readJson(join(root, 'project-state.json'));
  state.artifacts.push(artifact);
  if (generic) {
    state.artifacts.push({ id: 'selected-execution-prompt', type: 'seedance_prompt', segmentId: 'segment-001',
      revision: 2, status: 'locked', path: promptPath, sha256: promptSha256, lockedByReviewId: 'selected-prompt-lock-review' });
    await writeJsonAtomic(join(root, 'reviews/selected-prompt-lock-review.json'), {
      actor: 'human', decision: 'approved', artifactId: 'selected-execution-prompt', artifactSha256: promptSha256
    });
  }
  await writeJsonAtomic(join(root, 'project-state.json'), state);
  await writeJsonAtomic(join(root, 'brief/operation-spec.json'), {
    projectId: state.projectId, executionScope: { executionPackageArtifactId: artifact.id }
  });
  return { ...old, selectedPromptPath: promptPath, selectedPackagePath: packagePath, selectedPackageSha256: packageSha256 };
}

test('explicit current package selection audits the new firstframe bytes while retaining old fixed package', async () => {
  const f = await selectedPackageFixture();
  const result = await prepareThirdPartyPromptAudit(f.root, 'segment-001');
  assert.equal(result.binding.package.path, f.selectedPackagePath);
  assert.equal(result.binding.package.sha256, f.selectedPackageSha256);
  assert.equal(result.binding.prompt.path, f.selectedPromptPath);
  assert.equal((await readJson(join(f.root, 'project-state.json'))).artifacts[0].status, 'locked');
  // No explicit selector: preserve historical fixed-filename precedence even
  // though the unselected versioned package has a higher revision.
  await writeJsonAtomic(join(f.root, 'brief/operation-spec.json'), { executionScope: {} });
  const legacy = await prepareThirdPartyPromptAudit(f.root, 'segment-001');
  assert.equal(legacy.binding.package.sha256, f.packageSha256);
  assert.equal(legacy.binding.prompt.path, f.promptPath);
});

test('explicit generic package selection still requires its exact locked execution prompt', async () => {
  const f = await selectedPackageFixture({ generic: true });
  const result = await prepareThirdPartyPromptAudit(f.root, 'segment-001');
  assert.equal(result.binding.package.sha256, f.selectedPackageSha256);
  const state = await readJson(join(f.root, 'project-state.json'));
  state.artifacts.find(a => a.id === 'selected-execution-prompt').status = 'draft';
  await writeJsonAtomic(join(f.root, 'project-state.json'), state);
  await assert.rejects(prepareThirdPartyPromptAudit(f.root, 'segment-001'), /one exact locked artifact/);
});

for (const [label, mutate, errorPattern] of [
  ['empty pointer', async f => {
    await writeJsonAtomic(join(f.root, 'brief/operation-spec.json'), { executionScope: { executionPackageArtifactId: '' } });
  }, /non-empty string/],
  ['missing pointer target', async f => {
    await writeJsonAtomic(join(f.root, 'brief/operation-spec.json'), { executionScope: { executionPackageArtifactId: 'absent-package' } });
  }, /one current locked package/],
  ['wrong segment', async f => {
    const state = await readJson(join(f.root, 'project-state.json'));
    state.artifacts.find(a => a.id === 'selected-firstframe-package').segmentId = 'segment-002';
    await writeJsonAtomic(join(f.root, 'project-state.json'), state);
  }, /one current locked package/],
  ['unlocked target', async f => {
    const state = await readJson(join(f.root, 'project-state.json'));
    state.artifacts.find(a => a.id === 'selected-firstframe-package').status = 'draft';
    await writeJsonAtomic(join(f.root, 'project-state.json'), state);
  }, /one current locked package/],
  ['invalidated target', async f => {
    const state = await readJson(join(f.root, 'project-state.json'));
    Object.assign(state.artifacts.find(a => a.id === 'selected-firstframe-package'), {
      invalidatedByScopeRevisionId: 'new-scope', invalidationReason: 'direction changed', invalidatedAt: '2026-10-12T00:00:00Z'
    });
    await writeJsonAtomic(join(f.root, 'project-state.json'), state);
  }, /one current locked package/],
  ['changed package bytes', async f => {
    await writeFile(join(f.root, f.selectedPackagePath), '{}');
  }, /artifact checksum changed/],
  ['changed execution prompt bytes', async f => {
    await writeFile(join(f.root, f.selectedPromptPath), 'changed prompt');
  }, /execution prompt checksum changed/],
  ['mismatched package review', async f => {
    await writeJsonAtomic(join(f.root, 'reviews/selected-package-lock-review.json'), {
      actor: 'human', decision: 'approved', artifactId: 'wrong-id', artifactSha256: f.selectedPackageSha256
    });
  }, /artifact review checksum binding/],
  ['foreign project selector', async f => {
    await writeJsonAtomic(join(f.root, 'brief/operation-spec.json'), {
      projectId: 'another-project', executionScope: { executionPackageArtifactId: 'selected-firstframe-package' }
    });
  }, /another project/]
]) {
  test(`explicit package selection fails closed on ${label}, never falling back to valid old package`, async () => {
    const f = await selectedPackageFixture();
    await mutate(f);
    await assert.rejects(prepareThirdPartyPromptAudit(f.root, 'segment-001'), errorPattern);
  });
}

test('explicit package selection preserves local purity lint instead of falling back', async () => {
  const f = await selectedPackageFixture({ promptText: 'B-roll：@图1只提供身份。' });
  await assert.rejects(prepareThirdPartyPromptAudit(f.root, 'segment-001'), /ROLL_LABEL_IN_EXECUTION_PROMPT/);
});

test('explicit selected package retains media-binding validation even with a valid package lock', async () => {
  const f = await selectedPackageFixture();
  const value = await readJson(join(f.root, f.selectedPackagePath));
  value.mediaBindings[0].mediaKind = 'unsupported-media';
  await writeJsonAtomic(join(f.root, f.selectedPackagePath), value);
  const changedSha = await sha256File(join(f.root, f.selectedPackagePath));
  const state = await readJson(join(f.root, 'project-state.json'));
  state.artifacts.find(a => a.id === 'selected-firstframe-package').sha256 = changedSha;
  await writeJsonAtomic(join(f.root, 'project-state.json'), state);
  await writeJsonAtomic(join(f.root, 'reviews/selected-package-lock-review.json'), {
    actor: 'human', decision: 'approved', artifactId: 'selected-firstframe-package', artifactSha256: changedSha
  });
  await assert.rejects(prepareThirdPartyPromptAudit(f.root, 'segment-001'), /invalid media binding kind/);
});

test('explicit selected package cannot escape project file validation', async () => {
  const f = await selectedPackageFixture();
  const state = await readJson(join(f.root, 'project-state.json'));
  state.artifacts.find(a => a.id === 'selected-firstframe-package').path = '../outside-package.json';
  await writeJsonAtomic(join(f.root, 'project-state.json'), state);
  await assert.rejects(prepareThirdPartyPromptAudit(f.root, 'segment-001'), /stay inside project root/);
});

function fakeAdapter(auditorModel = model) {
  return {
    preflight: async () => ({ checkedWithoutModelCall: true, capabilities: { max_turns: true, max_output_tokens: true } }),
    audit: async ({ sessionId, requiredCoverage }) => ({
      sessionId, model: auditorModel, cleanZeroContext: true, costUsd: 0.01,
      costEvidence: { classification: 'actual_billed_usd', actualBilledUsd: 0.01 },
      usage: { input_tokens: 10, output_tokens: 10 },
      report: {
        decision: 'PASS', summary: 'The exact rendered prompt is clean.',
        coverage: requiredCoverage.map(category => ({ category, status: 'PASS', evidence: 'checked exact rendered text' })),
        findings: []
      }
    })
  };
}

test('tells the isolated auditor to judge optional constraint blocks by content', async () => {
  const { root } = await fixture();
  const prepared = await prepareThirdPartyPromptAudit(root, 'segment-001');
  const brief = JSON.parse(await readFile(join(root, prepared.brief.path), 'utf8'));
  const allowance = brief.passCriteria.find(item => item.includes('performance-continuity-v1'));
  assert.ok(allowance, 'brief must define optional block boundary');
  assert.match(allowance, /director-constraints-v1/);
  assert.match(allowance, /blocks are optional/);
  assert.ok(brief.failCriteria.some(item => /asset identifier/.test(item)));
});

test('allows an explicitly named catalog GPT as an isolated prompt auditor', async () => {
  const { root } = await fixture();
  const prepared = await prepareThirdPartyPromptAudit(root, 'segment-001');
  const gptModel = 'gpt-5.6-sol';
  const approval = {
    id: 'prompt-audit-approval-gpt-001', kind: 'third_party_prompt_audit_approval_v1', actor: 'human', decision: 'approved',
    projectId: 'prompt-audit-test', segmentId: 'segment-001', model: gptModel, maxCalls: 1,
    budget: { unit: 'USD', perCallLimit: 0.05, totalLimit: 0.05 }, executionPolicy,
    permissions: { readOnly: true, automaticRetries: false, imageGeneration: false, videoGeneration: false, externalMessages: false },
    binding: prepared.binding, approvedAt: '2026-09-08T00:00:00Z'
  };
  await persistThirdPartyPromptAuditApproval(root, approval);
  const result = await executeThirdPartyPromptAudit(root, { approvalId: approval.id }, {
    adapter: fakeAdapter(gptModel), runId: 'prompt-audit-run-gpt-001', sessionId: '33333333-3333-4333-8333-333333333333'
  });
  assert.equal(result.audit.model, gptModel);
  assert.equal(result.audit.provider, 'openai');
  await requireThirdPartyPromptAudit(root, 'segment-001', {
    promptSha256: prepared.binding.prompt.sha256, packageSha256: prepared.binding.package.sha256
  });
});

test('records a separate clean-context GPT task against only its exact prompt and package', async () => {
  const { root } = await fixture();
  const prepared = await prepareThirdPartyPromptAudit(root, 'segment-001');
  const report = {
    decision: 'PASS', summary: 'The isolated GPT reviewer found no model-body contamination.',
    coverage: prepared.requiredCoverage.map(category => ({ category, status: 'PASS', evidence: 'checked the exact rendered prompt only' })),
    findings: []
  };
  const result = await recordDelegatedGptPromptAudit(root, {
    segmentId: 'segment-001', model: 'gpt-5.6-sol', agentTaskId: '/root/clean-gpt-audit-001',
    cleanZeroContext: true, contextMode: 'isolated_prompt_bundle',
    briefPath: prepared.binding.brief.path, briefSha256: prepared.binding.brief.sha256,
    promptSha256: prepared.binding.prompt.sha256, packageSha256: prepared.binding.package.sha256,
    report
  });
  assert.equal(result.run.executionMethod, 'codex_separate_gpt_agent');
  assert.equal(result.artifact.status, 'locked');
  const required = await requireThirdPartyPromptAudit(root, 'segment-001', {
    promptSha256: prepared.binding.prompt.sha256, packageSha256: prepared.binding.package.sha256
  });
  assert.equal(required.model, 'gpt-5.6-sol');
  await assert.rejects(recordDelegatedGptPromptAudit(root, {
    segmentId: 'segment-001', model: 'gpt-5.6-sol', agentTaskId: '/root/clean-gpt-audit-002',
    cleanZeroContext: true, contextMode: 'isolated_prompt_bundle',
    briefPath: prepared.binding.brief.path, briefSha256: prepared.binding.brief.sha256,
    promptSha256: 'f'.repeat(64), packageSha256: prepared.binding.package.sha256,
    report
  }), /exact current prompt and package/);
  await assert.rejects(recordDelegatedGptPromptAudit(root, {
    segmentId: 'segment-001', model: 'gpt-5.6-sol', agentTaskId: '/root/clean-gpt-audit-003',
    cleanZeroContext: true, contextMode: 'isolated_prompt_bundle',
    briefPath: prepared.binding.brief.path, briefSha256: 'e'.repeat(64),
    promptSha256: prepared.binding.prompt.sha256, packageSha256: prepared.binding.package.sha256,
    report
  }), /brief checksum changed/);
});

function fakeFailAdapter() {
  return {
    preflight: async () => ({ checkedWithoutModelCall: true, capabilities: { max_turns: true, max_output_tokens: true } }),
    audit: async ({ sessionId, requiredCoverage }) => ({
      sessionId, model, cleanZeroContext: true, costUsd: 0.01,
      costEvidence: { classification: 'actual_billed_usd', actualBilledUsd: 0.01 },
      usage: { input_tokens: 10, output_tokens: 10 },
      report: {
        decision: 'FAIL', summary: 'A prohibited workflow label was found.',
        coverage: requiredCoverage.map(category => ({
          category,
          status: category === 'workflow_or_platform_metadata' ? 'FAIL' : 'PASS',
          evidence: 'checked exact rendered text'
        })),
        findings: [{ severity: 'blocker', category: 'workflow_or_platform_metadata', evidence: 'B-roll is present.' }]
      }
    })
  };
}

function fakeRuntimeReportedUsdAdapter() {
  return {
    preflight: async () => ({ checkedWithoutModelCall: true, capabilities: { max_turns: true, max_output_tokens: true } }),
    audit: async ({ sessionId, requiredCoverage }) => ({
      sessionId, model, cleanZeroContext: true, costUsd: 0.01,
      costEvidence: { classification: 'api_list_price_equivalent', amountUsd: 0.01, actualBilledUsd: null },
      usage: { input_tokens: 10, output_tokens: 10 },
      report: {
        decision: 'PASS', summary: 'The exact rendered prompt is clean.',
        coverage: requiredCoverage.map(category => ({ category, status: 'PASS', evidence: 'checked exact rendered text' })),
        findings: []
      }
    })
  };
}

test('isolates an exact compiled prompt for a third-party audit and blocks until its PASS is locked', async () => {
  const { root } = await fixture();
  const prepared = await prepareThirdPartyPromptAudit(root, 'segment-001');
  assert.equal(prepared.cleanContext, 'isolated_prompt_bundle');
  assert.match(prepared.brief.path, /^reviews\/third-party-prompt-audit-briefs\//);
  await assert.rejects(requireThirdPartyPromptAudit(root, 'segment-001', {
    promptSha256: prepared.binding.prompt.sha256, packageSha256: prepared.binding.package.sha256
  }), /third-party prompt audit PASS is required/);

  const approval = {
    id: 'prompt-audit-approval-001', kind: 'third_party_prompt_audit_approval_v1', actor: 'human', decision: 'approved',
    projectId: 'prompt-audit-test', segmentId: 'segment-001', model, maxCalls: 1,
    budget: { unit: 'USD', perCallLimit: 0.05, totalLimit: 0.05 }, executionPolicy,
    permissions: { readOnly: true, automaticRetries: false, imageGeneration: false, videoGeneration: false, externalMessages: false },
    binding: prepared.binding, approvedAt: '2026-09-08T00:00:00Z'
  };
  await persistThirdPartyPromptAuditApproval(root, approval);
  const result = await executeThirdPartyPromptAudit(root, { approvalId: approval.id }, {
    adapter: fakeAdapter(), runId: 'prompt-audit-run-001', sessionId: '11111111-1111-4111-8111-111111111111'
  });
  assert.equal(result.run.status, 'SUCCESS');
  assert.equal(result.audit.decision, 'PASS');
  assert.equal(result.artifact.status, 'locked');
  const sandboxBrief = JSON.parse(await readFile(join(root, result.run.sandbox, 'brief.json'), 'utf8'));
  assert.equal(sandboxBrief.kind, 'third_party_prompt_auditor_submission_v1');
  assert.equal(Object.hasOwn(sandboxBrief, 'projectId'), false);
  assert.equal(Object.hasOwn(sandboxBrief.target, 'promptSha256'), false);
  assert.equal(Object.hasOwn(sandboxBrief.target, 'packageSha256'), false);
  assert.equal(sandboxBrief.target.renderedPrompt, '生成一条竖屏真人视频。@图1只提供脸部身份，不改变服装或背景。画面没有文字、logo或水印。');
  const required = await requireThirdPartyPromptAudit(root, 'segment-001', {
    promptSha256: prepared.binding.prompt.sha256, packageSha256: prepared.binding.package.sha256
  });
  assert.equal(required.contextMode, 'isolated_prompt_bundle');
  assert.equal(required.model, model);
});

test('local purity lint rejects a dirty compiled body before an external auditor is asked to review it', async () => {
  const { root } = await fixture();
  await writeFile(join(root, 'prompts/segment-001/execution-prompt.txt'), 'B-roll control boundary: wait for Gate 5.');
  await assert.rejects(prepareThirdPartyPromptAudit(root, 'segment-001'), /ROLL_LABEL_IN_EXECUTION_PROMPT/);
});

test('adapts a specialized execution package and its executionPrompt fingerprint to the same isolated audit gate', async () => {
  const { root, promptPath, promptSha256, packageSha256 } = await specializedFixture();
  const prepared = await prepareThirdPartyPromptAudit(root, 'segment-001');
  assert.equal(prepared.binding.package.path, 'prompts/segment-001/seedance20-standard15-package.json');
  assert.equal(prepared.binding.prompt.path, promptPath);
  const approval = {
    id: 'prompt-audit-approval-specialized-001', kind: 'third_party_prompt_audit_approval_v1', actor: 'human', decision: 'approved',
    projectId: 'prompt-audit-test', segmentId: 'segment-001', model, maxCalls: 1,
    budget: { unit: 'USD', perCallLimit: 0.05, totalLimit: 0.05 }, executionPolicy,
    permissions: { readOnly: true, automaticRetries: false, imageGeneration: false, videoGeneration: false, externalMessages: false },
    binding: prepared.binding, approvedAt: '2026-09-08T00:00:00Z'
  };
  await persistThirdPartyPromptAuditApproval(root, approval);
  await executeThirdPartyPromptAudit(root, { approvalId: approval.id }, {
    adapter: fakeAdapter(), runId: 'prompt-audit-run-specialized-001'
  });
  const fingerprint = { executionPromptPath: promptPath, executionPromptSha256: promptSha256, packageSha256 };
  await attachThirdPartyPromptAuditToFingerprint(root, 'segment-001', fingerprint);
  assert.equal(fingerprint.promptSha256, promptSha256);
  assert.equal(fingerprint.thirdPartyPromptAudit.contextMode, 'isolated_prompt_bundle');
});

test('a completed external FAIL remains audit evidence and never unlocks canvas preparation', async () => {
  const { root } = await fixture();
  const prepared = await prepareThirdPartyPromptAudit(root, 'segment-001');
  const approval = {
    id: 'prompt-audit-approval-fail-001', kind: 'third_party_prompt_audit_approval_v1', actor: 'human', decision: 'approved',
    projectId: 'prompt-audit-test', segmentId: 'segment-001', model, maxCalls: 1,
    budget: { unit: 'USD', perCallLimit: 0.05, totalLimit: 0.05 }, executionPolicy,
    permissions: { readOnly: true, automaticRetries: false, imageGeneration: false, videoGeneration: false, externalMessages: false },
    binding: prepared.binding, approvedAt: '2026-09-08T00:00:00Z'
  };
  await persistThirdPartyPromptAuditApproval(root, approval);
  const result = await executeThirdPartyPromptAudit(root, { approvalId: approval.id }, {
    adapter: fakeFailAdapter(), runId: 'prompt-audit-run-fail-001', sessionId: '22222222-2222-4222-8222-222222222222'
  });
  assert.equal(result.run.status, 'SUCCESS');
  assert.equal(result.run.decision, 'FAIL');
  assert.equal(result.audit, null);
  assert.equal(result.artifact, null);
  const savedRun = await readJson(join(root, 'runs', 'prompt-audit-run-fail-001.json'));
  assert.equal(savedRun.decision, 'FAIL');
  assert.ok(savedRun.reportPath);
  await assert.rejects(requireThirdPartyPromptAudit(root, 'segment-001', {
    promptSha256: prepared.binding.prompt.sha256, packageSha256: prepared.binding.package.sha256
  }), /third-party prompt audit PASS is required/);
});

test('a bounded runtime-reported USD audit can unlock only its exact prompt', async () => {
  const { root } = await fixture();
  const prepared = await prepareThirdPartyPromptAudit(root, 'segment-001');
  const runtimePolicy = { ...executionPolicy, costEvidenceRequired: 'runtime_reported_usd' };
  const approval = {
    id: 'prompt-audit-approval-runtime-usd-001', kind: 'third_party_prompt_audit_approval_v1', actor: 'human', decision: 'approved',
    projectId: 'prompt-audit-test', segmentId: 'segment-001', model, maxCalls: 1,
    budget: { unit: 'USD', perCallLimit: 0.05, totalLimit: 0.05 }, executionPolicy: runtimePolicy,
    permissions: { readOnly: true, automaticRetries: false, imageGeneration: false, videoGeneration: false, externalMessages: false },
    binding: prepared.binding, approvedAt: '2026-09-08T00:00:00Z'
  };
  await persistThirdPartyPromptAuditApproval(root, approval);
  const result = await executeThirdPartyPromptAudit(root, { approvalId: approval.id }, {
    adapter: fakeRuntimeReportedUsdAdapter(), runId: 'prompt-audit-run-runtime-usd-001'
  });
  assert.equal(result.run.status, 'SUCCESS');
  assert.equal(result.artifact.status, 'locked');
});

test('per-segment selection overrides stale fixed packages and never falls back for omitted segment', async () => {
  const f = await selectedPackageFixture();
  await writeJsonAtomic(join(f.root, 'brief/operation-spec.json'), {
    executionScope: { executionPackageArtifactIdsBySegment: { 'segment-001': 'selected-firstframe-package' } }
  });
  const result = await prepareThirdPartyPromptAudit(f.root, 'segment-001');
  assert.equal(result.binding.package.path, f.selectedPackagePath);
  await assert.rejects(prepareThirdPartyPromptAudit(f.root, 'segment-002'), /no explicit package/);
  await writeFile(join(f.root, f.selectedPackagePath), '{}');
  await assert.rejects(prepareThirdPartyPromptAudit(f.root, 'segment-001'), /artifact checksum changed/);
});
