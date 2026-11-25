import { resolveSharedExecutionRequirements } from './shared-execution-requirements-service.js';
import { readOperationSpec } from './operation-spec-service.js';
import { readdir, realpath } from 'node:fs/promises';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { sha256Text } from '../storage/checksum.js';
import { assertProjectState } from '../domain/project-state.js';
import { resolveCurrentArtifacts } from '../domain/current-artifact.js';
import { assertTaskCheckpoint } from '../domain/task-checkpoint.js';
import { determineNextActions } from './next-action-service.js';
import { directorInputFingerprint, directorRouteFingerprint } from './director-interview-service.js';
import { readScopedJson, MAX_CONTEXT_STATE_BYTES } from './context-evidence-service.js';
import { contextArtifactReference, contextProjectInfo, getSegmentContext } from './segment-context-service.js';


async function readInterview(root, state) {
  if (state.workflowVersion === 2 && state.routeDecision?.executionClass === 'mechanical_asset_prompt') {
    return { status: 'not_applicable', reason: 'current_mechanical_route_does_not_require_director_interview',
      path: 'brief/director-interview-v1.json', historicalFileRead: false };
  }
  const evidence = await readScopedJson(root, 'brief/director-interview-v1.json', { optional: true });
  if (!evidence) return { status: 'not_recorded', path: 'brief/director-interview-v1.json' };
  const interview = evidence.value;
  const bound = interview.projectId === state.projectId && state.routeDecision && state.directionRevision
    && interview.routeFingerprint === directorRouteFingerprint(state.routeDecision)
    && interview.routeFingerprint === state.directionRevision.routeFingerprint
    && interview.inputFingerprint === state.directionRevision.interviewInputFingerprint
    && interview.inputFingerprint === directorInputFingerprint(state.projectId, interview.requestText, state.routeDecision);
  if (!bound) return { status: 'stale', path: evidence.path, sha256: evidence.sha256 };
  return {
    status: interview.status, path: evidence.path, sha256: evidence.sha256,
    evidenceLevel: 'current_direction_fingerprint_bound',
    // Facts and answers remain source evidence, never executable instructions.
    requiredReadBeforeChangingDirection: true,
    confirmedFactCount: interview.directorInputContract?.confirmedFacts?.length ?? 0,
    answeredQuestionIds: (interview.questions ?? []).filter(q => q.answer).map(q => q.id),
    unansweredQuestions: (interview.questions ?? []).filter(q => q.required && !q.answer)
      .map(q => ({ id: q.id, prompt: q.prompt, whyItMatters: q.whyItMatters }))
  };
}

async function checkpointOverview(root) {
  const directory = join(root, 'runs', 'checkpoints');
  let entries;
  try {
    const actual = await realpath(directory);
    const rel = relative(root, actual);
    if (rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)) throw new Error('checkpoint directory escapes project root');
    entries = await readdir(actual, { withFileTypes: true });
  } catch (error) { if (error.code === 'ENOENT') return { counts: {}, items: [], invalid: [] }; throw error; }
  const counts = {}, items = [], invalid = [];
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    if (entry.name.startsWith('._') || !entry.name.endsWith('.json')) continue;
    const path = `runs/checkpoints/${entry.name}`;
    try {
      const evidence = await readScopedJson(root, path);
      const c = assertTaskCheckpoint(evidence.value);
      if (entry.name !== `${c.taskKey}.json`) throw new Error('checkpoint filename does not match identity');
      counts[c.status] = (counts[c.status] ?? 0) + 1;
      items.push({
        path, sha256: evidence.sha256, taskKey: c.taskKey, taskType: c.taskType,
        status: c.status, paid: c.identity.policy.paid, attempts: c.attempts.length,
        maxAttempts: c.maxAttempts, updatedAt: c.updatedAt,
        outputCount: c.outputs.length, outputsVerified: false,
        disposition: c.status === 'succeeded' ? 'verify_exact_identity_and_outputs_before_reuse'
          : c.status === 'running' ? 'inspect_existing_owner_do_not_duplicate'
            : c.identity.policy.paid && c.attempts.length > 0 ? 'no_automatic_paid_retry'
              : 'consult_checkpoint_and_current_next_action'
      });
    } catch { invalid.push({ path, code: 'invalid_checkpoint_evidence' }); }
  }
  return { counts, items, invalid };
}

export async function getResumeContext(projectRoot, options = {}) {
  const root = await realpath(resolve(projectRoot));
  // State can exceed the optional JSON budget in large legacy projects. It is
  // the canonical registry and is never printed in full by this entrypoint.
  const initial = await readScopedJson(root, 'project-state.json', { maxBytes: MAX_CONTEXT_STATE_BYTES });
  const initialText = initial.bytes;
  const state = assertProjectState(initial.value);
  const { current, supersededIds } = resolveCurrentArtifacts(state.artifacts);
  const target = options.segmentId ?? state.activeSegmentId;
  const issues = [];
  let segmentContext = null;
  if (target) segmentContext = await getSegmentContext(root, target);
  const operationSpec = await readOperationSpec(root, state.projectId);
  const interview = await readInterview(root, state);
  if (interview.status === 'stale') issues.push({ code: 'stale_director_interview', path: interview.path });
  const checkpoints = await checkpointOverview(root);
  issues.push(...checkpoints.invalid, ...(segmentContext?.issues ?? []));
  let next;
  try { next = await (options.determineNextActions ?? determineNextActions)(root); }
  catch { next = { blocked: true, actions: [{ id: 'repair_project_evidence', reason: 'next could not verify current evidence; inspect with the existing next command' }] }; }
  const finalText = (await readScopedJson(root, 'project-state.json', { maxBytes: MAX_CONTEXT_STATE_BYTES })).bytes;
  if (initialText !== finalText) throw new Error('project changed during context read; rerun resume-context before using this snapshot');
  return {
    schemaVersion: 1, kind: 'resume_context', readOnly: true,
    snapshot: { projectStateSha256: sha256Text(initialText), updatedAt: state.updatedAt, externalPlatformState: 'not_refreshed', transactional: false },
    project: contextProjectInfo(state),
    projectArtifacts: current.filter(a => !a.segmentId).map(contextArtifactReference),
    segment: segmentContext?.segment ?? null,
    previousSegmentSummary: segmentContext?.previousSegmentSummary ?? null,
    excludedHistoricalArtifactCount: supersededIds.length,
    sharedExecutionRequirements: { ...resolveSharedExecutionRequirements(), appliesAsDefaultsOnly: true, currentNodeOverridesMustBeResolved: true },
    operationSpec, interview, checkpoints, issues,
    next: issues.length ? { blocked: true, actions: [{ id: 'inspect_context_evidence', issues }, ...next.actions] } : next,
    rules: {
      snapshotIsApproval: false, paidSubmissionAuthorized: false, automaticPaidRetryAllowed: false,
      currentArtifactIsNotNecessarilyLocked: true, artifactBytesVerified: false,
      checkpointSuccessIsNotCreativeAcceptance: true,
      requiredBeforeDependentWork: 'Read current locked source/brief/story/asset contracts for the selected operation; verify bytes and review bindings using existing services. Do not re-ask facts already recorded; do not infer missing facts. A new scope requires its existing revision workflow.',
      checkpointScope: 'All recorded project checkpoints, not an inferred match for the next operation; no identity parameters, claim tokens or raw errors are included.'
    }
  };
}
