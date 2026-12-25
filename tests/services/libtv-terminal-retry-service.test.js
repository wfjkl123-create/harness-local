import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readJson, writeJsonAtomic } from '../../src/storage/json-store.js';
import { authorizeLibTvTerminalComplianceRetry, verifyLibTvTerminalRetryGrant, terminalRetryClaimWrites, isExactTerminalComplianceTask } from '../../src/services/libtv-terminal-retry-service.js';
import { commitJsonTransaction } from '../../src/storage/transaction-journal.js';
async function fixture() {
  const root = await mkdtemp(join(tmpdir(), 'terminal-compliance-retry-'));
  for (const dir of ['reviews', 'runs', 'evidence']) await mkdir(join(root, dir));
  const fingerprint = { sha256: 'a'.repeat(64), generationContract: { model: 'Seedance 2.0 Fast VIP' } };
  const node = { nodeKey: 'same-node', data: { url: [], params: { model: 'Seedance 2.0 Fast VIP', settings: { resolution: '480p' },
    imageList: [{ nodeId: 'identity', url: 'https://example.com/same.png', assetId: 'same-asset', label: 'first-image' }] },
    taskInfo: { taskId: 'old-task', status: 3, loading: false, failedReason: '参考图可能包含真人形象，请先进行合规校验后重试。' } } };
  const oldRun = { id: 'old-run', status: 'FAILED', nodeKey: node.nodeKey, paidApprovalId: 'old-approval', fingerprint, outputs: [], terminalFailure: { taskId: 'old-task' } };
  const approval = { id: 'new-approval', kind: 'paid_generation_approval', actor: 'human', decision: 'approved', executor: 'libtv', maxPaidAttempts: 1,
    fingerprint, note: `我已审阅，批准再次提交 same-node ${fingerprint.sha256} 一次，人物480p不变` };
  const owner = { status: 'RELEASED', runId: 'old-run' };
  const remediation = { status: 'REFERENCE_COMPLIANCE_COMPLETED', personImagesChanged: false, firstNodeParamsUnchanged: true, firstPersonAssetIdUnchanged: true, nodeResolution: '480p' };
  const failure = { rootCauseKey: 'platform_reference_real_person_compliance_rejection', runId: 'old-run', platformTaskId: 'old-task', nodeKey: node.nodeKey, outputCount: 0, fingerprint: fingerprint.sha256 };
  const index = [{ nodeId: 'identity', url: ['https://example.com/same.png'], asset: 'same-asset', checkedAt: 42, complianceFields: { portraitAssetId: 'same-asset' } }];
  const evidence = { terminal: 'evidence/terminal.json', postCompliance: 'evidence/post.json', failureReceipt: 'evidence/failure.json', remediation: 'evidence/remediation.json', complianceIndex: 'evidence/index.json', complianceUi: 'evidence/ui.txt' };
  for (const [path, value] of [['runs/old-run.json', oldRun], ['runs/libtv-video-owner.json', owner], ['reviews/old-approval.json', { id: 'old-approval', maxPaidAttempts: 1, consumedByRunId: 'old-run' }], ['reviews/new-approval.json', approval], [evidence.terminal,node], [evidence.postCompliance,node], [evidence.failureReceipt,failure], [evidence.remediation,remediation], [evidence.complianceIndex,index]]) await writeJsonAtomic(join(root,path),value);
  await writeFile(join(root,evidence.complianceUi),'first-image 素材内容已合规，可用于Seedance视频生成');
  const input = { priorRunId: 'old-run', paidApprovalId: 'new-approval', preparedNodeKey: node.nodeKey, canvasPreparationRunId: 'prep', evidence };
  return { root, input, node, approval, oldRun };
}
test('explicit corrected compliance grant preserves history and atomically consumes once with new paid claim', async () => {
  const f = await fixture(); const grant = await authorizeLibTvTerminalComplianceRetry(f.root,f.input);
  const input = { ...f.input, terminalRetryGrantId: grant.id };
  const exception = await verifyLibTvTerminalRetryGrant(f.root,input,f.approval);
  assert.equal(isExactTerminalComplianceTask(f.node,exception),true);
  assert.equal(isExactTerminalComplianceTask(f.node,null),false);
  const writes = await terminalRetryClaimWrites(f.root,{ input, approval:f.approval, runId:'new-run', now:'now' });
  await commitJsonTransaction(f.root,'test-claim',[...writes,{path:join(f.root,'reviews/new-approval.json'),value:{...f.approval,consumedByRunId:'new-run'}}]);
  await assert.rejects(verifyLibTvTerminalRetryGrant(f.root,input,f.approval),/new exact human approval/);
  assert.deepEqual(await readJson(join(f.root,'runs/old-run.json')),f.oldRun);
  assert.equal((await readJson(join(f.root,'reviews/old-approval.json'))).consumedByRunId,'old-run');
});
test('busy, unknown, successful and quality-failed tasks do not qualify', async () => {
  const f = await fixture(), grant = await authorizeLibTvTerminalComplianceRetry(f.root,f.input);
  for (const change of [{loading:true},{taskId:'other-task'},{status:2},{failedReason:'文字错误'}]) {
    const node = structuredClone(f.node); Object.assign(node.data.taskInfo,change);
    assert.equal(isExactTerminalComplianceTask(node,grant.exception),false);
  }
  const extraTask = structuredClone(f.node); extraTask.data.other = { task_id: 'unknown-task' }; assert.equal(isExactTerminalComplianceTask(extraTask,grant.exception),false);
  const output = structuredClone(f.node); output.data.url=['generated.mp4']; assert.equal(isExactTerminalComplianceTask(output,grant.exception),false);
});
test('changed person URL, resolution, generic approval and mutated evidence fail closed', async () => {
  for (const mutation of ['person','resolution','approval','evidence']) {
    const f=await fixture();
    if (mutation==='approval') { f.approval.note='继续'; await writeJsonAtomic(join(f.root,'reviews/new-approval.json'),f.approval); }
    if (mutation==='person' || mutation==='resolution') { const node=structuredClone(f.node); if(mutation==='person')node.data.params.imageList[0].url='different';else node.data.params.settings.resolution='720p';await writeJsonAtomic(join(f.root,f.input.evidence.postCompliance),node); }
    if(mutation!=='evidence') { await assert.rejects(authorizeLibTvTerminalComplianceRetry(f.root,f.input)); continue; }
    const grant=await authorizeLibTvTerminalComplianceRetry(f.root,f.input);
    await writeFile(join(f.root,f.input.evidence.complianceUi),'altered');
    await assert.rejects(verifyLibTvTerminalRetryGrant(f.root,{...f.input,terminalRetryGrantId:grant.id},f.approval),/SHA changed/);
  }
});

test('active owner, wrong old grant, unrelated quality failure and identity certification mismatch are rejected', async () => {
  for(const mutation of ['active','old-grant','quality','certificate']) {
    const f=await fixture();
    if(mutation==='active')await writeJsonAtomic(join(f.root,'runs/libtv-video-owner.json'),{status:'ACTIVE',runId:'old-run'});
    if(mutation==='old-grant')await writeJsonAtomic(join(f.root,'reviews/old-approval.json'),{maxPaidAttempts:1,consumedByRunId:'other'});
    if(mutation==='quality'){const failure=await readJson(join(f.root,f.input.evidence.failureReceipt));failure.rootCauseKey='native_banner_typography_failure';await writeJsonAtomic(join(f.root,f.input.evidence.failureReceipt),failure);}
    if(mutation==='certificate'){const index=await readJson(join(f.root,f.input.evidence.complianceIndex));index[0].url=['other.png'];await writeJsonAtomic(join(f.root,f.input.evidence.complianceIndex),index);}
    await assert.rejects(authorizeLibTvTerminalComplianceRetry(f.root,f.input));
  }
});
