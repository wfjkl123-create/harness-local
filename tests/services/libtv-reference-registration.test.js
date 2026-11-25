import test from 'node:test';
import assert from 'node:assert/strict';
import { inspectLibTvReferenceRegistration, classifyLibTvSubmissionFailure } from '../../src/domain/libtv-reference-registration.js';

test('raw references are unregistered, not rejected content', () => {
  const params={mixedList:[{nodeId:'face',label:'wife',mediaType:'image'},{nodeId:'voice',label:'husband voice',mediaType:'audio'}]};
  const r=inspectLibTvReferenceRegistration(params,'Seedance 2.0 VIP');
  assert.equal(r.status,'REGISTRATION_REQUIRED');
  assert.deepEqual(r.pending.map(x=>x.nodeId),['face','voice']);
  assert.equal(r.contentRejectionConfirmed,false);
});

test('registered references and a product image exemption are ready', () => {
  const params={mixedList:[{nodeId:'face',mediaType:'image',assetId:'asset-face'},
    {nodeId:'product',mediaType:'image',compliantExempt:true},{nodeId:'voice',mediaType:'audio',assetId:'asset-voice'}]};
  assert.equal(inspectLibTvReferenceRegistration(params,'Seedance 2.0 VIP').status,'REGISTERED');
  params.mixedList[2]={nodeId:'voice',mediaType:'audio',compliantExempt:true};
  assert.equal(inspectLibTvReferenceRegistration(params,'Seedance 2.0 VIP').status,'REGISTRATION_REQUIRED');
});

test('effective mixedList cannot borrow registration from typed references', () => {
  const params={imageList:[{nodeId:'face',assetId:'certified'}],mixedList:[{nodeId:'face',mediaType:'image'}]};
  assert.equal(inspectLibTvReferenceRegistration(params,'Seedance 2.0 VIP').status,'REGISTRATION_REQUIRED');
  delete params.mixedList;
  assert.equal(inspectLibTvReferenceRegistration(params,'Seedance 2.0 VIP').status,'REGISTERED');
  assert.equal(inspectLibTvReferenceRegistration({mixedList:[]},'Seedance 2.0 VIP').status,'REGISTERED');
  assert.equal(inspectLibTvReferenceRegistration(params,'Wan 3.0').status,'NOT_APPLICABLE');
});

test('TLS failure during asset creation takes precedence over generic compliance wording', () => {
  const d=classifyLibTvSubmissionFailure('createThirdAssetCli\nrunSeedanceComplianceCheckCli\nECONNRESET\nClient network socket disconnected before secure TLS connection was established\n您有图片/视频/音频未通过Seedance2.0的合规检测');
  assert.equal(d.category,'ASSET_REGISTRATION_NETWORK_FAILURE');
  assert.equal(d.contentRejectionConfirmed,false);
  assert.equal(d.taskCreationConfirmed,false);
  assert.equal(classifyLibTvSubmissionFailure('未通过Seedance2.0的合规检测').category,'COMPLIANCE_UNRESOLVED');
  assert.equal(classifyLibTvSubmissionFailure('unknown failure').category,'UNKNOWN');
});
