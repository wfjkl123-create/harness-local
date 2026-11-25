import test from 'node:test';
import assert from 'node:assert/strict';
import { validateSh02Adoption, validateSh02ScopedGate, failureEventsSha, SH02_ADOPTION_PROJECT as projectId,
 SH02_ADOPTION_FP as fp, SH02_PAID_QUOTE as quote } from '../src/services/sh02-adopted-failure-reconciliation-service.js';
const raw='1f7ee148011ffae22b97dbeaa2e7e2ec8ea8d537c2e0425de950330ee3d6cbc8';
const wetSHA='144fa53c7c43e7ad1587716514b99aee5ad53698bae64014a27c6247ca312eed';
function fixture() {
 const events=[{segmentId:'segment-001'},{id:'latest',segmentId:'segment-001',outputSha256:raw,rootCauseKey:'POST_GENERATION_EXTERNAL_AUDIT_FAIL'}];
 return {state:{projectId},policy:{projectId,kind:'project_generation_policy',actor:'human',decision:'approved',qualityFailurePolicy:{maxFailedGeneratedOutputs:4,includesHistoricalFailures:true,automaticPaidRetryAllowed:false}},
 ledger:{projectId,events,maxFailedGeneratedOutputs:4}, human:{kind:'human_sh02_exact_submission_authorization',quote,fingerprintSha256:fp,segmentId:'segment-002',failureCap:4,historicalFailures:2,maxPaidSubmissions:1},
 adoption:{kind:'human_editorial_adoption',quote:'抱腿这点先不用再修了，就用这版接着做，把漏尿的湿痕加上，后面的剧情也继续往下做。',sha256:raw},
 wet:{kind:'human_current_decision',wetHumanAccepted:true,wetVideoSHA256:wetSHA,failureCap:4,historicalFailures:2},
 artifact:{status:'locked',segmentId:'segment-001',sha256:wetSHA,sourceVideoSHA256:raw,lockedByReviewId:'review'},
 review:{id:'review',actor:'human',decision:'approved',artifactSha256:wetSHA,submittedArtifactSha256:wetSHA},actualRawSHA:raw,actualWetSHA:wetSHA};
}
test('human adoption requires exact source, wet review, cap and one node authority',()=>{
 assert.equal(validateSh02Adoption(fixture()),true);
 for (const mutate of [c=>c.policy.qualityFailurePolicy.maxFailedGeneratedOutputs=5,c=>c.human.quote='继续',c=>c.human.fingerprintSha256='0'.repeat(64),c=>c.actualRawSHA='0'.repeat(64),c=>c.actualWetSHA='0'.repeat(64),c=>c.artifact.sourceVideoSHA256='0'.repeat(64),c=>c.review.actor='system',c=>c.wet.wetHumanAccepted=false,c=>c.ledger.events.push({...c.ledger.events[1]}),c=>c.ledger.events[1].rootCauseKey='other',c=>c.state.projectId='other']) {
  const c=fixture();mutate(c);assert.throws(()=>validateSh02Adoption(c));
 }
});
test('new node scoped gate never permits old segment, other fingerprint, altered failures or cap exhaustion',()=>{
 const {ledger}=fixture();
 const d={kind:'human_adopted_prior_output_next_scoped_node_v1',actor:'human',decision:'approved',projectId,allowedSegmentId:'segment-002',allowedFingerprintSHA256:fp,historicalFailureCount:2,failureCap:4,preservedEventsSHA256:failureEventsSha(ledger.events),adoptedFailureId:'latest',adoptedRawOutputSHA256:raw,approvedWetOutputSHA256:wetSHA};
 assert.equal(validateSh02ScopedGate(ledger,{segmentId:'segment-002',sha256:fp},d),true);
 assert.throws(()=>validateSh02ScopedGate(ledger,{segmentId:'segment-001',sha256:fp},d));
 assert.throws(()=>validateSh02ScopedGate(ledger,{segmentId:'segment-002',sha256:'0'.repeat(64)},d));
 const altered=structuredClone(ledger);altered.events[1].id='other';assert.throws(()=>validateSh02ScopedGate(altered,{segmentId:'segment-002',sha256:fp},d));
 const exhausted=structuredClone(ledger);exhausted.events.push({},{});assert.throws(()=>validateSh02ScopedGate(exhausted,{segmentId:'segment-002',sha256:fp},d));
 assert.throws(()=>validateSh02ScopedGate({...ledger,maxFailedGeneratedOutputs:2},{segmentId:'segment-002',sha256:fp},d));
 assert.throws(()=>validateSh02ScopedGate(ledger,{segmentId:'segment-002',sha256:fp},{...d,actor:'system'}));
 assert.throws(()=>validateSh02ScopedGate(ledger,{segmentId:'segment-002',sha256:fp},{...d,adoptedFailureId:'other'}));
});
