// Exact project-scoped continuation of the user's reviewed 8-image + mother-audio experiment.
// This never clears failures or grants another node, retry, or quality acceptance.
import { join, resolve } from 'node:path';
import { readJson } from '../storage/json-store.js';
import { sha256Text } from '../storage/checksum.js';
import { withProjectLock } from '../storage/project-lock.js';
import { commitJsonTransaction, recoverJsonTransactions } from '../storage/transaction-journal.js';
export const S03_V15_STATUS = 'HUMAN_EXACT_S03_V15_ONE_ATTEMPT';
export const S03_V15_FP = '8304afdb90c692cefbfd0b38273b347928360d22c6ee79f12a342ed73beb9800';
export const S03_V15_QUOTE = '那就把这个续作流程修好，保留之前的失败记录，按我刚才批准的 S03 v15 生成一次，45积分，失败就停，其他段不要动。不要再让我重复确认了。';
export const S03_V15_BASE = 'planning/higgsfield-checkout-s03-v15-single-audio';
const project = '8095-supermarket-20261019';
const ensure = (v, m) => { if (!v) throw new Error(`S03 v15 continuation: ${m}`); };
const hash = v => sha256Text(JSON.stringify(v));
export function validateS03V15Continuation({state,ledger,contract,human,approval}) {
  ensure(state.projectId === project && ledger.projectId === project, 'project mismatch');
  const {fingerprint,...body} = contract;
  ensure(fingerprint === S03_V15_FP && hash(body) === fingerprint, 'reviewed request changed');
  ensure(human.actor === 'human' && human.decision === 'approved' && human.quote === S03_V15_QUOTE
    && human.fingerprint === fingerprint && human.maxCredits === 45 && human.maxPaidAttempts === 1
    && human.preserveFailureRecords === true && human.autoRetry === false && human.otherSegmentsAuthorized === false, 'exact continuation authorization required');
  ensure(approval.actor === 'human' && approval.decision === 'approved' && approval.fingerprint === fingerprint
    && approval.maxCredits === 45 && approval.maxPaidAttempts === 1 && approval.autoRetry === false
    && approval.otherSegmentsAuthorized === false, 'original reviewed paid approval missing');
  ensure(ledger.events?.length === 2 && ledger.events[0].id === 'generation-failure-128b298c-28a6-476f-bc8b-d62a2a938e42'
    && ledger.events[1].id === 'generation-failure-44c181c1-9f5f-4c70-a6a2-69573962e87d', 'historical failures changed');
  ensure(contract.params.model === 'seedance_2_0' && contract.params.resolution === '480p'
    && contract.params.duration === 15 && contract.params.aspect_ratio === '9:16'
    && contract.params.generate_audio === true && contract.params.count === 1 && contract.quoteCredits === 45
    && contract.params.medias.filter(m=>m.role==='image').length === 8
    && contract.params.medias.filter(m=>m.role==='audio').length === 1
    && contract.params.medias.at(-1).value === '0109fd3e-52d0-42b5-aae0-73b3f70637bd', 'input controls changed');
  return true;
}
async function context(root) {
  const base=join(root,S03_V15_BASE);
  const [state,ledger,contract,human,approval]=await Promise.all([
    readJson(join(root,'project-state.json')),readJson(join(root,'runs/generation-failure-ledger.json')),
    readJson(join(base,'final-api-review-contract.json')),readJson(join(base,'continuation-user-authorization.json')),
    readJson(join(base,'explicit-user-approval.json'))]);
  validateS03V15Continuation({state,ledger,contract,human,approval});
  return {state,ledger,contract,human,approval};
}
export async function recordS03V15Continuation(root) {
  root = resolve(root);
  return withProjectLock(root,async()=>{
    await recoverJsonTransactions(root);const ctx=await context(root);
    ensure(ctx.ledger.status==='TERMINATED_FAILURE_LIMIT_EXCEEDED','only terminal historical state can continue');
    const base=join(root,S03_V15_BASE), prior=await readJson(join(root,'reviews/remake-v2-generation-policy.json'));
    const intent=await readJson(join(base,'paid-submit-intent.json')).catch(e=>{if(e.code==='ENOENT')return null;throw e});
    ensure(!intent,'prior claim exists; reconcile, never resubmit');
    const disposition={kind:'human_exact_s03_v15_continuation',fingerprint:S03_V15_FP,
      authorizationSha256:hash(ctx.human),originalApprovalSha256:hash(ctx.approval),eventsSha256:hash(ctx.ledger.events),
      previousLedgerSha256:hash(ctx.ledger),historicalFailureCount:2,maxAdditionalPaidSubmissions:1,maxCredits:45,
      priorFailuresResolved:false,recordedAt:new Date().toISOString()};
    const policy={kind:'project_generation_policy',projectId:project,actor:'human',decision:'approved',
      authorizationKind:'exact_s03_v15_single_continuation',approvalEvidence:`${S03_V15_BASE}/continuation-user-authorization.json`,
      historicalFailureCount:2,maxAdditionalPaidSubmissions:1,
      targets:[{segmentId:'S03',fingerprint:S03_V15_FP,maxPaidAttempts:1,maxCredits:45}],
      qualityFailurePolicy:{maxFailedGeneratedOutputs:3,automaticPaidRetryAllowed:false},
      scopeNote:'Two retained failures plus exactly one human-authorized changed-input attempt. No prior failure is closed.'};
    disposition.policySha256=hash(policy);
    await commitJsonTransaction(root,'s03-v15-continuation-'+Date.now(),[
      {path:join(base,'previous-failure-ledger.json'),value:ctx.ledger},{path:join(base,'previous-generation-policy.json'),value:prior},
      {path:join(base,'continuation-disposition.json'),value:disposition},
      {path:join(root,'reviews/remake-v2-generation-policy.json'),value:policy},
      {path:join(root,'runs/generation-failure-ledger.json'),value:{...ctx.ledger,status:S03_V15_STATUS,
        policyStatus:'EXACT_HUMAN_CONTINUATION',maxFailedGeneratedOutputs:3,remainingFailureTolerance:1,
        s03V15Continuation:disposition,updatedAt:disposition.recordedAt}}]);
    return disposition;
  });
}
export async function assertS03V15ContinuationGate(root,ledger,fingerprint) {
  root = resolve(root);
  const ctx=await context(root);ensure(hash(ctx.ledger)===hash(ledger),'ledger changed');
  const d=ledger.s03V15Continuation;
  ensure(ledger.status===S03_V15_STATUS && fingerprint?.segmentId==='S03' && fingerprint.sha256===S03_V15_FP,'only exact S03 v15 allowed');
  ensure(d?.fingerprint===S03_V15_FP && d.eventsSha256===hash(ledger.events)
    && d.authorizationSha256===hash(ctx.human) && d.originalApprovalSha256===hash(ctx.approval),'continuation evidence changed');
  const base=join(root,S03_V15_BASE), before=await readJson(join(base,'previous-failure-ledger.json'));
  ensure(hash(before)===d.previousLedgerSha256 && hash(before.events)===hash(ledger.events),'failure archive changed');
  ensure(hash(await readJson(join(base,'continuation-disposition.json')))===hash(d),'disposition changed');
  ensure(hash(await readJson(join(root,'reviews/remake-v2-generation-policy.json')))===d.policySha256,'policy changed');
  const intent=await readJson(join(base,'paid-submit-intent.json')).catch(e=>{if(e.code==='ENOENT')return null;throw e});
  ensure(!intent,'attempt consumed or submission unknown; no resubmission');return true;
}
export async function claimS03V15Once(root) {
  root = resolve(root);
  return withProjectLock(root,async()=>{
    await recoverJsonTransactions(root);const ctx=await context(root);
    await assertS03V15ContinuationGate(root,ctx.ledger,{segmentId:'S03',sha256:S03_V15_FP});
    const intent={status:'SUBMITTING',fingerprint:S03_V15_FP,attempt:1,taskId:null,autoRetry:false,createdAt:new Date().toISOString()};
    await commitJsonTransaction(root,'s03-v15-claim-'+Date.now(),[{path:join(root,S03_V15_BASE,'paid-submit-intent.json'),value:intent}]);
    return ctx.contract.params;
  });
}
