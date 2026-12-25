import '../helpers/clean-temp.js';
import { runPrepareNaturalKocMechanicalPackage } from '../../src/commands/prepare-natural-koc-mechanical-package.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { initializeProject } from '../../src/services/project-service.js';
import { registerArtifact } from '../../src/services/intake-service.js';
import { autoLockArtifact } from '../../src/services/review-service.js';
import { readJson } from '../../src/storage/json-store.js';
import { sha256File } from '../../src/storage/checksum.js';
import { prepareNaturalKocMechanicalPackage } from '../../src/services/natural-koc-mechanical-package-service.js';

async function fixture() {
  const root = await mkdtemp(join(tmpdir(), 'natural-koc-shared-'));
  const routeDecision = { policyVersion: 'ingress-route-v1', harnessRequired: true, reason: 'video_input_and_creation_intent', inputTypes: ['video','image'], sourceVideoIds: ['source-video'], assetInputIds: ['identity'], referenceRoleStatus: 'authority', executionClass: 'mechanical_asset_prompt' };
  await initializeProject(root, { projectId: 'NATURAL-KOC-1', routeDecision });
  await mkdir(join(root, 'assets', 'project'), { recursive: true });
  await writeFile(join(root,'brief/source.mp4'), 'local fixture source');
  await writeFile(join(root,'assets/project/identity.png'), 'local fixture identity');
  for (const [id,type,path,extra] of [['source-video','reference_video','brief/source.mp4',{}],['identity','project_asset','assets/project/identity.png',{assetType:'character_identity_single_view',characterId:'identity-person',visualContractVersion:1,mediaKind:'image'}]]) {
    await registerArtifact(root,{id,type,path,revision:1,status:'draft',...extra});
    await autoLockArtifact(root,id,'mechanical input checksum verified',type==='project_asset'?{delegatedByExecutionClass:'mechanical_asset_prompt'}:{});
  }
  const state = await readJson(join(root,'project-state.json'));
  const source=state.artifacts.find(a=>a.id==='source-video');
  const identity=state.artifacts.find(a=>a.id==='identity');
  const control = { id:'control',path:'brief/source.mp4',sha256:await sha256File(join(root,'brief/source.mp4')),durationSec:4 };
  await writeFile(join(root,'brief/natural-manifest.json'),JSON.stringify({schemaVersion:1,kind:'natural_koc_face_replacement_manifest_v1',projectId:state.projectId,sourceVideo:source,identityReference:identity,faceIdentityDescription:'中年女性，深色眼睛，自然皮肤纹理。',sourceInventoryAudit:{status:'PASS',auditSha256:'a'.repeat(64),sourceVideoSha256:source.sha256,allArollRangesAccountedFor:true,brollRangesExcluded:true},segments:[{id:'segment-001',sourceRange:{startSec:0,endSec:4},contentClass:'aroll',containsBroll:false,continuousTakeComplete:true,continuousTakeId:'take-1',coreControl:control,runtimeControl:control,maskAudit:{status:'PASS',auditSha256:'b'.repeat(64),coverage:'full_head_above_neck',outsideHeadPreserved:true}}]}));
  return root;
}

test('natural KOC completes sound at generation, keeps generated audio on by default and rejects an unapproved off request', async()=>{
  const root=await fixture();
  const result=await prepareNaturalKocMechanicalPackage(root,{manifestPath:'brief/natural-manifest.json'});
  assert.equal(result.package.segments[0].generationSettings.enableSound,'on');
  assert.equal(result.package.segments[0].generationSettings.resolution,'480p');
  // No post-generation original-audio mux is planned any more (user rule 2026-11-11).
  assert.equal(result.package.postGenerationAssembly,undefined);
  const prompt=await readFile(join(root,result.package.segments[0].sourcePrompt.path),'utf8');
  assert.doesNotMatch(prompt,/回填/);
  assert.match(prompt,/原有声音/);
  await assert.rejects(prepareNaturalKocMechanicalPackage(root,{manifestPath:'brief/natural-manifest.json',enableSound:'off'}),/generated audio/);
});


test('natural KOC command forwards a scoped existing user exception without a new approval gate', async()=>{
 const root=await fixture();
 const file=join(root,'brief/override.json');
 await writeFile(file, JSON.stringify({generatedAudio:{requirement:'generatedAudio',value:false,projectId:'NATURAL-KOC-1',scopeId:'NATURAL-KOC-1',sourceReference:'test:current-user-command',requestText:'Only this project node test should generate silently.'}}));
 const result=await runPrepareNaturalKocMechanicalPackage(['--project',root,'--input','brief/natural-manifest.json','--enable-sound','off','--execution-requirement-overrides',file]);
 assert.equal(result.package.segments[0].generationSettings.enableSound,'off');
});
