import test from 'node:test';
import assert from 'node:assert/strict';

import {
  deriveRequiredBindingsFromAssets,
  assertRequiredBindings,
  assertRequiredBindingsSatisfied,
  notApplicableBinding,
  realismContractsVersionOf,
  requiredBinding
} from '../../src/domain/realism-contracts.js';

const locked = {
  id: 'identity-pack-a-v2',
  status: 'locked',
  sha256: 'a'.repeat(64)
};

test('legacy projects dual-read as realism contracts v1', () => {
  assert.equal(realismContractsVersionOf({}), 1);
  assert.equal(realismContractsVersionOf({ realismContractsVersion: 2 }), 2);
  assert.throws(() => realismContractsVersionOf({ realismContractsVersion: 3 }), /must be 1 or 2/);
});

test('required bindings fail closed on stale, unlocked or missing authorities', () => {
  const contract = assertRequiredBindings({
    version: 1,
    entries: [
      requiredBinding('character_identity_pack_v2', locked, '当前 Shot 可见正面和侧面。', 'segment-001'),
      notApplicableBinding('scene_geometry_v2', '单人紧近景，不需要主空间锚。', 'segment-001')
    ]
  });
  assert.equal(assertRequiredBindingsSatisfied(contract, [locked]), contract);
  assert.throws(() => assertRequiredBindingsSatisfied(contract, []), /required binding is missing/);
  assert.throws(() => assertRequiredBindingsSatisfied(contract, [{ ...locked, status: 'rework' }]), /stale or unlocked/);
  assert.throws(() => assertRequiredBindingsSatisfied(contract, [{ ...locked, sha256: 'b'.repeat(64) }]), /stale or unlocked/);
});

test('not-applicable bindings require an explicit reason and cannot smuggle an artifact', () => {
  assert.throws(() => assertRequiredBindings({
    version: 1,
    entries: [{ bindingType: 'scene_geometry_v2', scopeKey: 'segment-001', applicability: 'not_applicable', reason: '' }]
  }), /reason/);
  assert.throws(() => assertRequiredBindings({
    version: 1,
    entries: [{
      bindingType: 'scene_geometry_v2', scopeKey: 'segment-001', applicability: 'not_applicable',
      reason: '不需要', artifactId: 'hidden', sha256: 'a'.repeat(64)
    }]
  }), /must not bind an artifact/);
});


test('locked first-frame image supplies checksum-bound visible identity replacement authority', () => {
  const frame = { ...locked, type: 'first_frame_state', mediaKind: 'image', characterId: 'host' };
  const contract = deriveRequiredBindingsFromAssets([frame], { segmentId: 'segment-001' });
  const entry = contract.entries.find(e => e.bindingType === 'replacement_asset');
  assert.equal(entry.artifactId, frame.id);
  assert.equal(entry.scopeKey, 'segment-001:host');
  assert.equal(entry.sha256, frame.sha256);
  assert.throws(() => deriveRequiredBindingsFromAssets([{ ...frame, mediaKind: 'video' }]), /requires an image/);
  assert.equal(deriveRequiredBindingsFromAssets([{ ...frame, status: 'draft' }]).entries.some(e => e.bindingType === 'replacement_asset'), false);
});

const localMuxCandidate = () => ({id:'approved-local-source-audio',type:'source_audio_candidate',status:'locked',mediaKind:'audio',sha256:'d'.repeat(64),required:false,excludeFromGeneration:true,generationInputAllowed:false,audioUsage:'local_final_remux',sourceDerivation:{kind:'deterministic_source_derivative_v1',sceneWindow:true}});
test('a locked local final remux candidate is forbidden instead of becoming a governance authority',()=>{
 const candidate=localMuxCandidate();const before=structuredClone(candidate);
 assert.throws(()=>deriveRequiredBindingsFromAssets([candidate],{segmentId:'single'}),/该策略已被用户禁止/);assert.deepEqual(candidate,before);
 const registered=localMuxCandidate();registered.type='segment_asset';registered.assetType='source_audio_candidate';
 assert.throws(()=>deriveRequiredBindingsFromAssets([registered]),/该策略已被用户禁止/);
 const ordinary=localMuxCandidate();ordinary.type='timing_audio_reference';
 assert.throws(()=>deriveRequiredBindingsFromAssets([ordinary]),/该策略已被用户禁止/,'local_final_remux usage is forbidden on any audio type');
});
test('excluded optional audio without a final-mux role stays not applicable',()=>{
 const candidate={...localMuxCandidate(),type:'timing_audio_reference'};delete candidate.audioUsage;
 const audio=deriveRequiredBindingsFromAssets([candidate]).entries.find(e=>e.bindingType==='approved_source_audio');assert.equal(audio.applicability,'not_applicable');
});
