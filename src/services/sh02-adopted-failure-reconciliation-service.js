import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { readJson } from '../storage/json-store.js';
import { sha256File, sha256Text } from '../storage/checksum.js';
import { withProjectLock } from '../storage/project-lock.js';
import { commitJsonTransaction, recoverJsonTransactions } from '../storage/transaction-journal.js';

export const SH02_ADOPTION_PROJECT = 'nanjiren-family-leakage-ad-20260930';
export const SH02_ADOPTION_FP = 'cb749a08d10c0a74cd3e73c1097482250c84e4b919e512031b955a89f23a433b';
export const SH02_PAID_QUOTE = '我已审阅，批准提交 SH02-v30-scene-15s-480p 当前指纹一次。失败上限4次，包含历史2次，旧台账你自己修正好，接着生成。';
const BASE = 'planning/sh02-node-preparation-20261012';
const RAW = '1f7ee148011ffae22b97dbeaa2e7e2ec8ea8d537c2e0425de950330ee3d6cbc8';
const WET = '144fa53c7c43e7ad1587716514b99aee5ad53698bae64014a27c6247ca312eed';
const STATUS = 'HUMAN_ADOPTED_PRIOR_OUTPUT_NEXT_SCOPED_NODE';
const ensure = (v, message) => { if (!v) throw new Error(message); };
export const failureEventsSha = events => sha256Text(JSON.stringify(events));

export function validateSh02Adoption({state, policy, ledger, human, adoption, wet, artifact, review, actualRawSHA, actualWetSHA}) {
  ensure(state.projectId === SH02_ADOPTION_PROJECT && policy.projectId === state.projectId && ledger.projectId === state.projectId, 'SH02 adoption project mismatch');
  ensure(policy.kind === 'project_generation_policy' && policy.actor === 'human' && policy.decision === 'approved'
    && policy.qualityFailurePolicy?.maxFailedGeneratedOutputs === 4
    && policy.qualityFailurePolicy.includesHistoricalFailures === true
    && policy.qualityFailurePolicy.automaticPaidRetryAllowed === false, 'SH02 current approved cap4 policy required');
  ensure(human.kind === 'human_sh02_exact_submission_authorization' && human.quote === SH02_PAID_QUOTE
    && human.fingerprintSha256 === SH02_ADOPTION_FP && human.segmentId === 'segment-002'
    && human.failureCap === 4 && human.historicalFailures === 2 && human.maxPaidSubmissions === 1, 'SH02 exact human authorization mismatch');
  ensure(ledger.events?.length === 2 && ledger.events.every(e => e.segmentId === 'segment-001'), 'SH02 historical two failures mismatch');
  ensure(ledger.events[1].outputSha256 === RAW && ledger.events[1].rootCauseKey === 'POST_GENERATION_EXTERNAL_AUDIT_FAIL', 'SH02 latest adopted failure mismatch');
  ensure(adoption.kind === 'human_editorial_adoption'
    && adoption.quote === '抱腿这点先不用再修了，就用这版接着做，把漏尿的湿痕加上，后面的剧情也继续往下做。'
    && adoption.sha256 === RAW && actualRawSHA === RAW, 'SH02 prior human adoption/source mismatch');
  ensure(wet.kind === 'human_current_decision' && wet.wetHumanAccepted === true && wet.wetVideoSHA256 === WET && actualWetSHA === WET
    && wet.failureCap === 4 && wet.historicalFailures === 2, 'SH02 wet human approval mismatch');
  ensure(artifact?.status === 'locked' && artifact.segmentId === 'segment-001' && artifact.sha256 === WET && artifact.sourceVideoSHA256 === RAW
    && artifact.lockedByReviewId === review?.id && review.actor === 'human' && review.decision === 'approved'
    && review.artifactSha256 === WET && review.submittedArtifactSha256 === WET, 'SH02 locked wet output review mismatch');
  return true;
}

async function adoptionContext(root) {
  const state = await readJson(join(root, 'project-state.json'));
  const artifact = state.artifacts?.find(a => a.id === 'video-segment-001-postwet-v27-r2');
  const [policy, ledger, human, adoption, wet, review] = await Promise.all([
    readJson(join(root,'reviews/remake-v2-generation-policy.json')),
    readJson(join(root,'runs/generation-failure-ledger.json')),
    readJson(join(root, BASE, 'exact-submit-human-authorization.json')),
    readJson(join(root,'planning/continuation-sh01-v27-20261012/human-adoption.json')),
    readJson(join(root,BASE,'human-decision.json')),
    readJson(join(root,'reviews',`${artifact?.lockedByReviewId}.json`))
  ]);
  // Paths are fixed project records and bytes are checked against hard locked SHAs.
  ensure(adoption.sourceVideoPath === 'outputs/.libtv-video-runs/libtv-video-cb397fd7-c517-459d-857e-b3957a9b1e36/segment-001/SH01-v27-scene-12s-480p.mp4'
    && artifact.path === 'outputs/postwet-sh01-v27-20261012/SH01-v27-wet-480p.mp4', 'SH02 adopted source path mismatch');
  const [actualRawSHA, actualWetSHA] = await Promise.all([sha256File(join(root,adoption.sourceVideoPath)),sha256File(join(root,artifact.path))]);
  return {state,policy,ledger,human,adoption,wet,artifact,review,actualRawSHA,actualWetSHA};
}

export async function reconcileSh02AdoptedFailureLedger(root, options={}) {
  return withProjectLock(root, async () => {
    await recoverJsonTransactions(root);
    const ctx = await adoptionContext(root);
    validateSh02Adoption(ctx);
    if (ctx.ledger.status === STATUS) {
      await assertSh02AdoptedFailureGate(root,ctx.ledger,{segmentId:'segment-002',sha256:SH02_ADOPTION_FP});
      return {status:'ALREADY_RECONCILED', disposition:ctx.ledger.adoptionDisposition};
    }
    ensure(ctx.ledger.status === 'TERMINATED_FAILURE_LIMIT_EXCEEDED' && ctx.ledger.maxFailedGeneratedOutputs === 2,
      'SH02 only stale historical cap2 terminal may be reconciled');
    const id = `sh02-human-adoption-${randomUUID()}`;
    const disposition = {kind:'human_adopted_prior_output_next_scoped_node_v1',id, actor:'human',decision:'approved',
      projectId:SH02_ADOPTION_PROJECT, historicalFailureCount:2, failureCap:4,
      preservedEventsSHA256:failureEventsSha(ctx.ledger.events), adoptedFailureId:ctx.ledger.events[1].id,
      adoptedRawOutputSHA256:RAW, approvedWetOutputSHA256:WET,
      allowedSegmentId:'segment-002', allowedFingerprintSHA256:SH02_ADOPTION_FP,
      humanAuthorizationPath:`${BASE}/exact-submit-human-authorization.json`,
      humanAuthorizationSHA256:await sha256File(join(root,BASE,'exact-submit-human-authorization.json')),
      note:'Editorial adoption of prior SH01 output only; historical failures retained, no remediation claim and no old-segment retry permission.',
      recordedAt:new Date().toISOString()};
    const next = {...ctx.ledger,status:STATUS,maxFailedGeneratedOutputs:4,policyStatus:'APPROVED_CURRENT_LIMIT',remainingFailureTolerance:2,
      adoptionDisposition:disposition,updatedAt:disposition.recordedAt};
    await commitJsonTransaction(root,id,[
      {path:join(root,'versions/generation-failure-reconciliation',`${id}.before.json`),value:ctx.ledger},
      {path:join(root,'evidence/generation-failure-reconciliation',`${id}.json`),value:disposition},
      {path:join(root,'runs/generation-failure-ledger.json'),value:next}
    ],options.transactionOptions);
    return {status:'RECONCILED',disposition};
  });
}

export function validateSh02ScopedGate(ledger, fingerprint, disposition) {
  ensure(ledger.events.length < 4 && ledger.maxFailedGeneratedOutputs === 4, 'SH02 failure cap reached or changed');
  ensure(disposition?.kind === 'human_adopted_prior_output_next_scoped_node_v1' && disposition.actor === 'human' && disposition.decision === 'approved'
    && disposition.projectId === SH02_ADOPTION_PROJECT && disposition.allowedSegmentId === 'segment-002'
    && disposition.allowedFingerprintSHA256 === SH02_ADOPTION_FP && disposition.historicalFailureCount === 2 && disposition.failureCap === 4,
    'SH02 adoption disposition mismatch');
  ensure(failureEventsSha(ledger.events) === disposition.preservedEventsSHA256, 'SH02 failure events changed after adoption');
  ensure(disposition.adoptedFailureId === ledger.events.at(-1)?.id
    && disposition.adoptedRawOutputSHA256 === RAW && disposition.approvedWetOutputSHA256 === WET,
    'SH02 disposition must bind latest adopted failure and approved wet output');
  ensure(fingerprint.segmentId === 'segment-002' && fingerprint.sha256 === SH02_ADOPTION_FP, 'SH02 adoption permits only exact next node; old failed nodes remain blocked');
  return true;
}
export async function assertSh02AdoptedFailureGate(root,ledger,fingerprint) {
  const ctx = await adoptionContext(root);
  validateSh02Adoption(ctx);
  const d = ledger.adoptionDisposition;
  validateSh02ScopedGate(ledger,fingerprint,d);
  ensure(await sha256File(join(root,BASE,'exact-submit-human-authorization.json')) === d.humanAuthorizationSHA256, 'SH02 human authorization bytes changed');
  const stored = await readJson(join(root,'evidence/generation-failure-reconciliation',`${d.id}.json`));
  ensure(JSON.stringify(stored) === JSON.stringify(d), 'SH02 adoption immutable evidence mismatch');
  return true;
}
