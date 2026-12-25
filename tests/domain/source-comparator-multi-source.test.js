import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSourceFactAnalysis, assertSourceFactAnalysis } from '../../src/domain/source-fact-analysis.js';
import { buildSourceComparatorAudit, assertSourceComparatorAudit } from '../../src/domain/source-comparator-audit.js';
const sha = c => c.repeat(64);
function fixture() {
  const sourceAnalysis = buildSourceFactAnalysis({
    projectId: 'compare-1', referenceVideo: { artifactId: 'video-1', artifactRevision: 1, artifactSha256: sha('a') }, durationSec: 2,
    samplingStrategy: { version: 'adaptive-source-sampling-v1', normal: { mode: 'uniform_low_frequency', targetFps: 1 }, strongAction: { mode: 'dense_action_sampling', targetFps: 4 } },
    timeline: [
      { rowId: 'r1', startSec: 0, endSec: 1, samplingClass: 'normal', samplingReason: 'steady', targetFps: 1, sampleTimesSec: [0], observedFacts: [{ statement: '人物居中', modality: 'visual', evidenceTimesSec: [0] }], interpretation: ['人物可能紧张'], uncertainties: ['手部被遮挡'] },
      { rowId: 'r2', startSec: 1, endSec: 2, samplingClass: 'normal', samplingReason: 'steady', targetFps: 1, sampleTimesSec: [1], observedFacts: [{ statement: '听见一句人声', modality: 'audible', evidenceTimesSec: [1.2] }], interpretation: [], uncertainties: [] }
    ]
  }, { revision: 2, createdAt: '2026-08-08T00:00:00Z' });
  const storyPlan = {
    schemaVersion: 1, id: 'story-1', projectId: 'compare-1', creativeBriefId: 'brief-1', targetDurationSec: 2,
    creativeDecision: { storyDirection: 'test', successDefinition: 'test', segmentationStrategy: 'single_clip', segmentationRationale: 'test', executionMode: 'sequential', assetExecutionMode: 'sequential', videoExecutionMode: 'sequential', parallelPlan: ['one local lane'], estimatedAssetCombination: ['one prop'], referenceWorkflow: { referenceIntent: 'faithful_remake', sourceVideoIds: ['video-1'] } },
    sourceFactContract: { analysisMode: 'adaptive_source_analysis', sourceVideoIds: ['video-1'], sourceRange: { startSec: 0, endSec: 2 }, dialoguePolicy: 'verbatim', visualEvidence: ['人物居中'], dialogueEvidence: ['听见一句人声'], preserveFacts: ['人物居中', '听见一句人声'], replaceFacts: [], uncertainties: ['手部被遮挡'], actionLedger: [{ startSec: 0, endSec: 1, observedAction: '人物居中', emotionBeat: '中性', spokenLine: null }, { startSec: 1, endSec: 2, observedAction: '听见一句人声', emotionBeat: '中性', spokenLine: '台词' }] },
    story: { logline: 'x', storyPromise: 'x', initialCondition: 'x', objective: 'x', centralConflict: 'x', turn: 'x', climax: 'x', finalOutcome: 'x', tone: 'x' },
    characters: [{ characterId: 'c1', tag: 'x', role: 'x', background: 'x', personality: 'x', stance: 'x', objective: 'x', obstacle: 'x', appearance: 'x', wardrobeLock: 'x', relationshipMap: 'x', arc: 'x' }],
    script: { scenes: [{ sceneId: 's1', location: 'x', timeOfDay: 'x', sceneFunction: 'x', pov: 'x', powerShift: 'x', subtext: 'x', beats: ['x'], dialogue: [] }] },
    videoSegments: [{ segmentId: 'seg1', startSec: 0, endSec: 2, storyBeat: 'x', splitReason: 'single complete beat', sceneIds: ['s1'] }],
    shotPlanning: { mode: 'shotlist', shots: [{ shotId: 'sh1', segmentId: 'seg1', sceneId: 's1', characterIds: ['c1'], durationSec: 2, purpose: 'x', subjectAction: 'x', shotContract: 'x', blocking: 'x', startState: 'x', endState: 'x', audio: 'x', continuityAnchors: ['x'], risks: ['x'] }], continuousTakePlan: null, roughStoryboardPreview: null },
    assetPlan: [{ assetType: 'story_prop', decision: 'required', reason: 'x', assetIds: ['x'] }]
  };
  return { sourceAnalysis, storyPlan, sourceAnalysisBinding: { artifactId: sourceAnalysis.id, artifactRevision: 2, artifactSha256: sha('b') }, storyPlanBinding: { artifactId: 'story-1', artifactRevision: 3, artifactSha256: sha('c') } };
}


function multiFixture() {
  const one=fixture(); const base=one.sourceAnalysis;
  const second=buildSourceFactAnalysis({projectId:base.projectId,referenceVideo:{...base.referenceVideo,artifactId:'video-2',artifactSha256:sha('d')},durationSec:base.durationSec,samplingStrategy:base.samplingStrategy,timeline:base.timeline,analysisScope:{mode:'opening_only',startSec:0,endSec:2,sourceDurationSec:20}},{revision:3,createdAt:base.createdAt});
  const c1=structuredClone(one.storyPlan.sourceFactContract);c1.referenceVideo=structuredClone(base.referenceVideo);
  const c2=structuredClone(c1);c2.sourceVideoIds=['video-2'];c2.referenceVideo=structuredClone(second.referenceVideo);
  const plan=structuredClone(one.storyPlan);plan.creativeDecision.referenceWorkflow.sourceVideoIds=['video-1','video-2'];plan.sourceFactContract.sourceVideoIds=['video-1','video-2'];plan.sourceFactContract.perSourceContracts=[c1,c2];
  return {storyPlan:plan,storyPlanBinding:one.storyPlanBinding,sources:[{sourceAnalysis:base,sourceAnalysisBinding:one.sourceAnalysisBinding},{sourceAnalysis:second,sourceAnalysisBinding:{artifactId:second.id,artifactRevision:3,artifactSha256:sha('e')}}]};
}
test('multi-source audit preserves independent clocks and exact complete ordered bindings',()=>{
 const input=multiFixture();const audit=buildSourceComparatorAudit(input,{createdAt:'2026-10-14T00:00:00Z'});
 assert.equal(audit.decision,'PASS');assert.equal(audit.perSourceAudits.length,2);assert.equal(assertSourceComparatorAudit(audit),audit);assert.deepEqual(audit.sourceRanges,[{startSec:0,endSec:2},{startSec:0,endSec:2}]);
 const corrupt=structuredClone(audit);corrupt.sourceAnalysisBindings.pop();assert.throws(()=>assertSourceComparatorAudit(corrupt),/missing source bindings/);
});
test('multi-source rejects missing sources, wrong order, wrong source SHA and local range mismatch',()=>{
 for(const mutate of [x=>x.sources.pop(),x=>x.sources.reverse(),x=>x.storyPlan.sourceFactContract.perSourceContracts[1].referenceVideo.artifactSha256=sha('f'),x=>x.storyPlan.sourceFactContract.perSourceContracts[1].sourceRange.endSec=2.5]){
  const input=multiFixture();mutate(input);assert.throws(()=>buildSourceComparatorAudit(input,{createdAt:'2026-10-14T00:00:00Z'}),/all source|order|SHA|range|end/);
 }
});
test('opening-only must be explicit, bounded, and stays distinct from default full-source fingerprint',()=>{
 const base=fixture().sourceAnalysis;
 const input={projectId:base.projectId,referenceVideo:base.referenceVideo,durationSec:2,samplingStrategy:base.samplingStrategy,timeline:base.timeline};
 const full=buildSourceFactAnalysis(input,{revision:1,createdAt:base.createdAt});assert.equal(full.schemaVersion,1);
 const partial=buildSourceFactAnalysis({...input,analysisScope:{mode:'opening_only',startSec:0,endSec:2,sourceDurationSec:20}},{revision:1,createdAt:base.createdAt});assert.equal(partial.schemaVersion,2);assert.equal(assertSourceFactAnalysis(partial),partial);assert.notEqual(full.contentFingerprintSha256,partial.contentFingerprintSha256);
 assert.throws(()=>buildSourceFactAnalysis({...input,analysisScope:{mode:'opening_only',startSec:0,endSec:2,sourceDurationSec:1}},{revision:1,createdAt:base.createdAt}),/exceeds/);
 assert.throws(()=>buildSourceFactAnalysis({...input,analysisScope:{mode:'opening_only',endSec:2,sourceDurationSec:20}},{revision:1,createdAt:base.createdAt}),/explicit/);
});
test('transcript evidence retains ASR source and cannot claim heard-confirmed audio',()=>{
 const base=fixture().sourceAnalysis;const timeline=structuredClone(base.timeline);timeline[1].observedFacts=[{statement:'ASR识别文本',modality:'transcript',evidenceTimesSec:[1.2],evidenceSource:{type:'asr',path:'analysis.json',sha256:sha('a'),heardConfirmed:false}}];
 const input={projectId:base.projectId,referenceVideo:base.referenceVideo,durationSec:2,samplingStrategy:base.samplingStrategy,timeline};
 const result=buildSourceFactAnalysis(input,{revision:1,createdAt:base.createdAt});assert.equal(result.timeline[1].observedFacts[0].evidenceSource.heardConfirmed,false);
 input.timeline[1].observedFacts[0].evidenceSource.heardConfirmed=true;assert.throws(()=>buildSourceFactAnalysis(input,{revision:1,createdAt:base.createdAt}),/provenance/);
});

test('service rechecks actual seven-source plan and rejects a validly fingerprinted two-source aggregate',async()=>{
 const {mkdtemp,writeFile,rm}=await import('node:fs/promises');const {join}=await import('node:path');const {tmpdir}=await import('node:os');
 const {initializeProject}=await import('../../src/services/project-service.js');const {registerArtifact}=await import('../../src/services/intake-service.js');const {autoLockArtifact}=await import('../../src/services/review-service.js');const {writeJsonAtomic}=await import('../../src/storage/json-store.js');const {persistSourceFactAnalysis}=await import('../../src/services/source-fact-analysis-service.js');const {persistSourceComparatorAudit,requirePassingSourceComparatorAudit}=await import('../../src/services/source-comparator-audit-service.js');
 const root=await mkdtemp(join(tmpdir(),'source-multi-gate-'));const input=multiFixture();const plan=input.storyPlan;await initializeProject(root,{projectId:plan.projectId,workflowVersion:2});
 const childTemplate=structuredClone(plan.sourceFactContract.perSourceContracts[0]);plan.sourceFactContract.sourceVideoIds=[];plan.sourceFactContract.perSourceContracts=[];plan.creativeDecision.referenceWorkflow.sourceVideoIds=[];const sources=[];
 for(let i=1;i<=7;i++){
  const refPath=`brief/ref-${i}.mp4`;await writeFile(join(root,refPath),'isolated-reference-'+i);const ref=await registerArtifact(root,{id:`video-${i}`,type:'reference_video',revision:1,status:'draft',path:refPath});await autoLockArtifact(root,ref.id,'isolated source fixture');
  const base=input.sources[0].sourceAnalysis;const result=await persistSourceFactAnalysis(root,{projectId:plan.projectId,referenceVideo:{artifactId:ref.id,artifactRevision:ref.revision,artifactSha256:ref.sha256},durationSec:2,analysisScope:{mode:'opening_only',startSec:0,endSec:2,sourceDurationSec:20},samplingStrategy:base.samplingStrategy,timeline:base.timeline},{probeDuration:async()=>20});
  const child=structuredClone(childTemplate);child.sourceVideoIds=[ref.id];child.referenceVideo=result.analysis.referenceVideo;plan.sourceFactContract.sourceVideoIds.push(ref.id);plan.creativeDecision.referenceWorkflow.sourceVideoIds.push(ref.id);plan.sourceFactContract.perSourceContracts.push(child);sources.push({sourceAnalysis:result.analysis,sourceAnalysisBinding:{artifactId:result.artifact.id,artifactRevision:result.artifact.revision,artifactSha256:result.artifact.sha256}});
 }
 await writeJsonAtomic(join(root,'planning/story.json'),plan);const story=await registerArtifact(root,{id:plan.id,type:'story_plan',revision:1,status:'draft',path:'planning/story.json'});const result=await persistSourceComparatorAudit(root,{storyPlanId:plan.id});assert.equal(result.audit.decision,'PASS');assert.equal((await requirePassingSourceComparatorAudit(root,story)).decision,'PASS');
 const reduced=structuredClone(plan);reduced.sourceFactContract.sourceVideoIds=reduced.sourceFactContract.sourceVideoIds.slice(0,2);reduced.sourceFactContract.perSourceContracts=reduced.sourceFactContract.perSourceContracts.slice(0,2);reduced.creativeDecision.referenceWorkflow.sourceVideoIds=reduced.creativeDecision.referenceWorkflow.sourceVideoIds.slice(0,2);
 const forged=buildSourceComparatorAudit({sources:sources.slice(0,2),storyPlan:reduced,storyPlanBinding:result.audit.storyPlanBinding},{createdAt:result.audit.createdAt});assert.equal(forged.decision,'PASS');assert.equal(assertSourceComparatorAudit(forged),forged);
 await rm(join(root,result.path));await writeJsonAtomic(join(root,'planning/source-comparator-audits',forged.id+'.json'),forged);await assert.rejects(requirePassingSourceComparatorAudit(root,story),/found 0/);
 await rm(join(root,'planning/source-comparator-audits',forged.id+'.json'));const downgraded=result.audit.perSourceAudits[0];assert.equal(downgraded.schemaVersion,1);await writeJsonAtomic(join(root,'planning/source-comparator-audits',downgraded.id+'.json'),downgraded);await assert.rejects(requirePassingSourceComparatorAudit(root,story),/found 0/);
});

test('persistence rejects absent or changed transcript evidence and opening beyond actual media',async()=>{
 const {mkdtemp,writeFile}=await import('node:fs/promises');const {join}=await import('node:path');const {tmpdir}=await import('node:os');const {initializeProject}=await import('../../src/services/project-service.js');const {registerArtifact}=await import('../../src/services/intake-service.js');const {autoLockArtifact}=await import('../../src/services/review-service.js');const {persistSourceFactAnalysis}=await import('../../src/services/source-fact-analysis-service.js');
 const root=await mkdtemp(join(tmpdir(),'source-opening-evidence-'));const base=fixture().sourceAnalysis;await initializeProject(root,{projectId:base.projectId,workflowVersion:2});await writeFile(join(root,'brief/ref.mp4'),'isolated ref');const ref=await registerArtifact(root,{id:'video-1',type:'reference_video',revision:1,status:'draft',path:'brief/ref.mp4'});await autoLockArtifact(root,ref.id,'test reference');
 const input={projectId:base.projectId,referenceVideo:{artifactId:ref.id,artifactRevision:ref.revision,artifactSha256:ref.sha256},durationSec:2,analysisScope:{mode:'opening_only',startSec:0,endSec:2,sourceDurationSec:20},samplingStrategy:base.samplingStrategy,timeline:structuredClone(base.timeline)};
 await assert.rejects(persistSourceFactAnalysis(root,input,{probeDuration:async()=>1}),/real locked source media duration/);
 input.timeline[1].observedFacts=[{statement:'ASR candidate',modality:'transcript',evidenceTimesSec:[1.2],evidenceSource:{type:'asr',path:'brief/transcript.json',sha256:sha('a'),heardConfirmed:false}}];
 await assert.rejects(persistSourceFactAnalysis(root,input,{probeDuration:async()=>20}),/readable regular/);await writeFile(join(root,'brief/transcript.json'),'changed');await assert.rejects(persistSourceFactAnalysis(root,input,{probeDuration:async()=>20}),/evidence file SHA mismatch/);
});
