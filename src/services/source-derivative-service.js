import { assertTimingAudioMappings } from '../domain/timing-audio-mapping.js';
import { postGenerationAudioForbidden } from '../domain/audio-execution-plan.js';
import { randomUUID } from 'node:crypto';
import { mkdir, access, realpath } from 'node:fs/promises';
import { dirname, join, resolve, relative, isAbsolute, sep } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { readJson } from '../storage/json-store.js';
import { currentArtifactsOf } from '../domain/current-artifact.js';
import { inspectArtifactFile, verifyArtifactFile, verifyLockedArtifact } from './artifact-file-service.js';
import { withProjectLock } from '../storage/project-lock.js';
import { commitJsonTransaction, recoverJsonTransactions } from '../storage/transaction-journal.js';
import { assertProjectState } from '../domain/project-state.js';
import { loadVerifiedCapabilityManifest } from './director-route-service.js';
import { workflowProfileIdOf } from '../domain/workflow-profile.js';
import { assertReferenceWorkflow, isSourceFactMachineDelegated } from '../domain/reference-workflow.js';
import { assertSourceFactAnalysis } from '../domain/source-fact-analysis.js';

const exec = promisify(execFile);
const SAFE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
const KIND = 'deterministic_source_derivative_v1';
const forbidden = ['source identity', 'source product appearance', 'source subtitles and logos', 'source marketing claims', 'final audio identity'];
const run = async (bin, args) => (await exec(bin, args, { maxBuffer: 2 * 1024 * 1024 })).stdout.trim();
const bind = a => ({ id: a.id, revision: a.revision, sha256: a.sha256, reviewId: a.lockedByReviewId });
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
function requireValue(ok, message) { if (!ok) throw new Error(message); }
// source_audio_candidate existed only to restore source audio after generation
// (local_final_remux). That is forbidden (user rule 2026-11-11), so old locked
// candidates fail loudly instead of being silently reused.
function rejectLocalFinalRemux(a) {
  if (a?.assetType === 'source_audio_candidate' || a?.audioUsage === 'local_final_remux') {
    throw postGenerationAudioForbidden(`source audio derivative ${a?.id ?? '(unnamed)'} is a local final remux candidate`);
  }
}
function derivativeType(a) {
  return a.mediaKind === 'video' && a.type === 'reference_video' && a.assetType === 'source_motion_reference'
    || a.mediaKind === 'audio' && a.type === 'segment_asset' && a.assetType === 'timing_audio_reference';
}
async function probe(path) {
  return JSON.parse(await run('ffprobe', ['-v','error','-count_frames','-show_streams','-show_format','-of','json',path]));
}
async function videoTimes(path) {
  const data = JSON.parse(await run('ffprobe',['-v','error','-select_streams','v:0','-show_frames','-show_entries','frame=best_effort_timestamp_time','-of','json',path]));
  return data.frames.map(f => Number(f.best_effort_timestamp_time));
}
function fpsOf(s) { const [n,d] = (s.avg_frame_rate || '').split('/').map(Number); return n/d; }
function canonicalSourceFrameRange(segment, fps) {
  requireValue(segment && Number.isFinite(fps) && fps > 0, 'canonical source frame range requires a segment and proven fps');
  const top = segment.sourceFrameRange;
  const startFrame = segment.startState?.sourceStartFrame;
  const endFrame = segment.endState?.sourceEndFrameExclusive;
  const explicit = startFrame !== undefined || endFrame !== undefined
    ? { startFrameInclusive: startFrame, endFrameExclusive: endFrame } : undefined;
  const valid = range => range && Number.isInteger(range.startFrameInclusive)
    && Number.isInteger(range.endFrameExclusive) && range.startFrameInclusive >= 0
    && range.endFrameExclusive > range.startFrameInclusive;
  requireValue((top !== undefined || explicit !== undefined)
    && (top === undefined || valid(top)) && (explicit === undefined || valid(explicit)),
  'canonical source frame range requires an explicit nonnegative ordered integer frame pair');
  requireValue(top === undefined || explicit === undefined
    || top.startFrameInclusive === explicit.startFrameInclusive && top.endFrameExclusive === explicit.endFrameExclusive,
  'canonical source frame range conflicts with explicit state frames');
  const range = top ?? explicit;
  const start = segment.startState?.sourceStartSec ?? segment.startState?.at;
  const end = segment.endState?.sourceEndSec ?? segment.endState?.at;
  requireValue(Number.isFinite(start) && Number.isFinite(end)
    && Math.abs(range.startFrameInclusive / fps - start) < 1e-7
    && Math.abs(range.endFrameExclusive / fps - end) < 1e-7,
  'canonical source frame range must match exact source clock and fps');
  return range;
}
// Resolve only the already-supported machine delegation. This does not grant
// source authority or alter the human-approved story contract on disk.
async function effectiveSourceContract(root, state, plan, source) {
  if (plan.sourceFactContract) return { contract: plan.sourceFactContract };
  const delegation = plan.sourceFactDelegation;
  const workflow = plan.creativeDecision?.referenceWorkflow;
  requireValue(workflowProfileIdOf(state) === 'simple_remake'
    && delegation?.workflowProfileId === 'simple_remake'
    && typeof delegation.reason === 'string' && delegation.reason.trim()
    && isSourceFactMachineDelegated(workflow, plan.creativeDecision, 'simple_remake'),
  'source derivative requires an approved source contract or explicit simple_remake delegation');
  const resolved = assertReferenceWorkflow(workflow);
  requireValue(resolved.sourceRole === 'authority' && resolved.workflowRoute === 'source_fact'
    && resolved.sourceVideoIds.includes(source.id)
    && state.routeDecision?.referenceRoleStatus === 'authority'
    && state.routeDecision.sourceVideoIds?.includes(source.id),
  'delegated source derivative requires the current source-authority route');
  const candidates = currentArtifactsOf(state.artifacts).filter(a => a.type === 'source_fact_analysis'
    && a.sourceVideoId === source.id);
  requireValue(candidates.length === 1 && candidates[0].status === 'locked',
    'delegated source derivative requires one current locked source fact analysis');
  const factsArtifact = candidates[0];
  const facts = assertSourceFactAnalysis(await readJson((await verifyLockedArtifact(root, factsArtifact)).path));
  requireValue(facts.projectId === state.projectId && plan.projectId === state.projectId
    && facts.id === factsArtifact.id && facts.revision === factsArtifact.revision
    && factsArtifact.contentFingerprintSha256 === facts.contentFingerprintSha256
    && factsArtifact.sourceVideoRevision === source.revision && factsArtifact.sourceVideoSha256 === source.sha256
    && facts.referenceVideo.artifactId === source.id && facts.referenceVideo.artifactRevision === source.revision
    && facts.referenceVideo.artifactSha256 === source.sha256,
  'delegated source fact analysis must bind the exact project and source revision/SHA');
  const metadata = await probe(join(root, source.path));
  requireValue(Number.isFinite(Number(metadata.format?.duration))
    && facts.sourceRange.endSec <= Number(metadata.format.duration) + 1e-7,
  'delegated source fact range exceeds the actual source duration');
  for (const row of facts.timeline) for (const fact of row.observedFacts) {
    if (!fact.evidenceSource) continue;
    const evidence = await inspectArtifactFile(root, fact.evidenceSource.path);
    requireValue(evidence.sha256 === fact.evidenceSource.sha256, 'delegated source fact evidence SHA mismatch');
  }
  return { contract: { sourceVideoIds: [source.id], sourceRange: facts.sourceRange }, sourceFactAnalysis: bind(factsArtifact) };
}
async function context(root, state, provenance, segmentId, { timingAudio = false } = {}) {
  requireValue(provenance?.kind === KIND, 'source derivative provenance required');
  const current = currentArtifactsOf(state.artifacts ?? []);
  const find = (binding, type) => {
    const a = current.find(x => x.id === binding?.id && x.type === type && x.status === 'locked');
    requireValue(a && same(bind(a), binding), `stale source derivative ${type} binding`); return a;
  };
  const source = find(provenance.source, 'reference_video');
  requireValue(!source.sourceDerivation, 'source derivative ancestor must be original video, not another derivative');
  const story = find(provenance.story, 'story_plan');
  const segmentation = find(provenance.segmentation, 'segmentation');
  for (const a of [source, story, segmentation]) await verifyLockedArtifact(root, a);
  const storyReview = await readJson(join(root,'reviews',`${encodeURIComponent(story.lockedByReviewId)}.json`));
  requireValue(storyReview.actor === 'human' && storyReview.decision === 'approved', 'source derivative requires current human-approved story');
  const plan = await readJson(join(root,story.path));
  requireValue(['source_modification','faithful_remake'].includes(plan.creativeDecision?.referenceWorkflow?.referenceIntent), 'story must authorize source-fact reference use');
  const { contract, sourceFactAnalysis } = await effectiveSourceContract(root, state, plan, source);
  requireValue(contract.sourceVideoIds?.includes(source.id), 'story does not authorize derivative source');
  const canonical = await readJson(join(root,segmentation.path));
  const segment = canonical.segments?.find(x => x.id === (provenance.parentSegmentId ?? segmentId) && x.status === 'locked');
  requireValue(segment, 'source derivative requires locked canonical segment');
  let range;
  let start = segment.startState?.sourceStartSec ?? segment.startState?.at;
  let end = segment.endState?.sourceEndSec ?? segment.endState?.at;
  let shot = plan.shotPlanning?.shots?.filter(x => x.segmentId === segmentId);
  if (provenance.executionUnitId) {
    requireValue(provenance.executionUnitId===segmentId && provenance.parentSegmentId===segment.id,'source derivative execution unit identity mismatch');
    const route=await loadVerifiedCapabilityManifest(root,state,{segmentId:segment.id});
    const b=route?.manifest.executionClipPlanBinding;
    requireValue(b && b.sha256===provenance.executionClipPlanSha256,'source derivative requires current exact verified execution clip plan');
    const units=(await readJson(join(root,b.path))).units;
    const unit=units.find(u=>u.id===segmentId && u.parentSegmentId===segment.id);
    requireValue(unit && unit.shotIds.length===1,'source derivative must map to one approved shot');
    start=unit.startSec;end=unit.endSec;
    shot=plan.shotPlanning.shots.filter(x=>x.shotId===unit.shotIds[0] && x.segmentId===segment.id);
    range={startFrameInclusive:Math.round(start*provenance.trim.fps),endFrameExclusive:Math.round(end*provenance.trim.fps)};
  }
  const mapping = provenance.timingAudioMapping;
  if (mapping) {
    requireValue(timingAudio && provenance.sceneWindow === true && !provenance.executionUnitId, 'explicit source mapping is only for scene timing audio');
    const approvedMapping = assertTimingAudioMappings(contract, plan.videoSegments).find(m => m.segmentId === segment.id && m.sourceVideoId === source.id);
    requireValue(approvedMapping && same(mapping, approvedMapping), 'timing audio mapping must equal current locked story mapping');
    requireValue(start === mapping.targetRange.startSec && end === mapping.targetRange.endSec, 'timing audio target differs from canonical segment');
  }
  if (provenance.sceneWindow === true) {
    requireValue(!provenance.executionUnitId && shot?.length > 0, 'scene audio requires a canonical parent window');
    const ordered = [...shot].sort((a,b)=>a.startSec-b.startSec);
    requireValue(Math.abs(ordered[0].startSec-start)<1e-7 && Math.abs(ordered.at(-1).endSec-end)<1e-7
      && ordered.every((s,i)=>s.endSec>s.startSec && (i===0 || Math.abs(ordered[i-1].endSec-s.startSec)<1e-7)),
    'scene audio window must equal contiguous complete human-approved shots');
  } else requireValue(shot?.length === 1 && Math.abs(shot[0].startSec - start) < 1e-7 && Math.abs(shot[0].endSec - end) < 1e-7, 'derivative window must match human-approved story shot');
  const t = provenance.trim;
  if (mapping) {
    start = mapping.sourceRange.startSec; end = mapping.sourceRange.endSec;
    requireValue(t && t.start === start && t.end === end && t.sampleRate === 44100
      && t.startSample === Math.round(start*44100) && t.endSample === Math.round(end*44100), 'timing audio trim must match approved source PCM sample range');
  } else {
  requireValue(t && Number.isInteger(t.startFrame) && Number.isInteger(t.endFrame) && t.startFrame >= 0 && t.endFrame > t.startFrame && Number.isFinite(t.fps) && t.fps > 0, 'invalid derivative trim');
  if (!provenance.executionUnitId) range = canonicalSourceFrameRange(segment, t.fps);
  requireValue(range && t.startFrame === range.startFrameInclusive && t.endFrame === range.endFrameExclusive
    && Math.abs(t.start - start) < 1e-7 && Math.abs(t.end - end) < 1e-7
    && Math.abs(t.startFrame/t.fps - start) < 1e-7 && Math.abs(t.endFrame/t.fps - end) < 1e-7, 'derivative trim must match exact locked segment frame/time range');
  }
  const sr = contract.sourceRange;
  requireValue(sr && start >= sr.startSec && end <= sr.endSec + 1e-7, 'derivative trim exceeds approved source range');
  requireValue(typeof state.directionRevision?.id === 'string' && provenance.directionRevisionId === state.directionRevision.id, 'source derivative direction revision mismatch');
  const metadata = await probe(join(root,source.path));
  const v = metadata.streams.find(x => x.codec_type === 'video');
  if (mapping) requireValue(v && Number(metadata.format.duration) + 1e-7 >= end, 'timing audio exceeds actual source duration');
  else requireValue(v && Math.abs(fpsOf(v) - t.fps) < 1e-7 && Number(v.nb_read_frames) >= t.endFrame, 'source fps/frame range mismatch');
  return { source, story, segmentation, segment, video:v, sourceFactAnalysis };
}
function filters(kind, trim, source) {
  if (kind === 'video') return source ? `trim=start_frame=${trim.startFrame}:end_frame=${trim.endFrame},format=yuv420p` : 'format=yuv420p';
  const base = 'aresample=48000,aformat=sample_fmts=s16:channel_layouts=stereo';
  return source ? `${base},atrim=start_sample=${Math.round(trim.start*48000)}:end_sample=${Math.round(trim.end*48000)}` : base;
}
async function decodedHash(path, kind, trim, source) {
  return run('ffmpeg',['-v','error','-i',path,'-map',kind==='video'?'0:v:0':'0:a:0',kind==='video'?'-vf':'-af',filters(kind,trim,source),
    ...(kind==='video'?['-an','-c:v','rawvideo']:['-vn','-c:a','pcm_s16le']),'-f','hash','-hash','sha256','-']);
}
export async function verifySourceDerivative(root, state, artifact, { requireLocked = true } = {}) {
  root = resolve(root);
  rejectLocalFinalRemux(artifact);
  requireValue(derivativeType(artifact), 'source derivative must use true reference_video/video or segment_asset/audio type');
  if (artifact.sourceDerivation?.sceneWindow === true) requireValue(artifact.mediaKind === 'audio', 'sceneWindow is only an audio composition, not video control');
  requireValue(typeof artifact.segmentId === 'string', 'source derivative segmentId required');
  if (requireLocked) {
    await verifyLockedArtifact(root,artifact);
    const review = await readJson(join(root,'reviews',`${encodeURIComponent(artifact.lockedByReviewId)}.json`));
    requireValue(review.actor === 'system' && review.machineReviewed === true && review.delegatedBySourceDerivative === KIND, 'derivative requires verified system provenance review');
  } else await verifyArtifactFile(root,artifact);
  const c = await context(root,state,artifact.sourceDerivation,artifact.segmentId,{timingAudio:artifact.mediaKind==='audio' && artifact.assetType==='timing_audio_reference'});
  if (requireLocked && c.sourceFactAnalysis) {
    const review = await readJson(join(root,'reviews',`${encodeURIComponent(artifact.lockedByReviewId)}.json`));
    requireValue(same(review.sourceDerivativeEvidence?.sourceFactAnalysis, c.sourceFactAnalysis), 'delegated source fact review binding changed');
  }
  const kind = artifact.mediaKind, trim = artifact.sourceDerivation.trim;
  const md = await probe(join(root,artifact.path));
  requireValue(md.streams.length === 1 && md.streams[0].codec_type === kind, 'derivative must have one stream of declared media kind');
  const stream = md.streams[0];
  if (kind === 'video') requireValue(Number(stream.nb_read_frames) === trim.endFrame-trim.startFrame && Math.abs(fpsOf(stream)-trim.fps)<1e-7
    && stream.width===c.video.width && stream.height===c.video.height, 'derivative video metadata mismatch');
  else requireValue(Number(stream.sample_rate)===((artifact.sourceDerivation.executionUnitId || artifact.sourceDerivation.sceneWindow) ? 44100 : 48000) && stream.channels===2 && stream.codec_name==='pcm_s16le'
    && Math.abs(Number(stream.duration ?? md.format.duration)-(trim.end-trim.start))<=1/Number(stream.sample_rate)+1e-8, 'derivative audio metadata mismatch');
  if (kind === 'video') {
    const original = (await videoTimes(join(root,c.source.path))).slice(trim.startFrame,trim.endFrame);
    const actualTimes = await videoTimes(join(root,artifact.path));
    requireValue(actualTimes.length === original.length && actualTimes.every((t,i) => Number.isFinite(t) && Math.abs(t-i/trim.fps)<1e-5 && Math.abs((original[i]-original[0])-t)<1e-5), 'derivative frame timing mismatch');
  }
  let expected,actual;
  if (kind==='audio' && (artifact.sourceDerivation.executionUnitId || artifact.sourceDerivation.sceneWindow)) {
    const decode=async path=>(await exec('ffmpeg',['-v','error','-i',path,'-map','0:a:0','-ac','2','-ar','44100','-c:a','pcm_s16le','-f','s16le','pipe:1'],{encoding:'buffer',maxBuffer:64*1024*1024})).stdout;
    const [original,wav]=await Promise.all([decode(join(root,c.source.path)),decode(join(root,artifact.path))]);
    const first=trim.start*44100,last=trim.end*44100;
    requireValue(Math.abs(first-Math.round(first))<1e-6 && Math.abs(last-Math.round(last))<1e-6,'source derivative requires exact PCM sample boundary');
    requireValue(original.subarray(Math.round(first)*4,Math.round(last)*4).equals(wav),'derivative decoded content does not match exact original source PCM slice');
    const {createHash}=await import('node:crypto');actual=expected='SHA256='+createHash('sha256').update(wav).digest('hex');
  } else {
    expected = await decodedHash(join(root,c.source.path),kind,trim,true);
    actual = await decodedHash(join(root,artifact.path),kind,trim,false);
  }
  requireValue(expected === actual, 'derivative decoded content does not match exact source trim');
  return { kind:KIND, source:bind(c.source), story:bind(c.story), segmentation:bind(c.segmentation), ...(c.sourceFactAnalysis ? {sourceFactAnalysis:c.sourceFactAnalysis} : {}), trim, decodedSha256: actual.replace(/^SHA256=/,''), inheritedHumanReviewId:c.story.lockedByReviewId };
}
export function sourceDerivativeManifestItem(a) {
  rejectLocalFinalRemux(a);
  return { id:a.id,type:a.mediaKind==='video'?'reference_video':a.assetType,scope:a.mediaKind==='video'?'reference':'segment',segmentId:a.segmentId,status:a.status,
    revision:a.revision,path:a.path,sha256:a.sha256,lockedByReviewId:a.lockedByReviewId,mediaKind:a.mediaKind,
    segmentationId:a.sourceDerivation.segmentation.id,segmentationSha256:a.sourceDerivation.segmentation.sha256,
    responsibility:a.mediaKind==='video'?'exact approved source-window action, camera, occlusion and timing reference only':'exact approved source-window rhythm reference only, not final audio',
    mustNotControl:[...forbidden],sourceDerivation:structuredClone(a.sourceDerivation), required:true };
}
// Deterministically create, verify and register a new derivative. No generative API or human review is fabricated.
export async function createSourceDerivative(root, input) {
  root=resolve(root); requireValue(SAFE.test(input?.id??'')&&SAFE.test(input?.segmentId??''),'safe derivative id/segment required');
  requireValue(['video','audio'].includes(input.mediaKind),'derivative mediaKind must be video or audio');
  return withProjectLock(root,async()=>{
    await recoverJsonTransactions(root);const state=assertProjectState(await readJson(join(root,'project-state.json')));
    requireValue(!state.artifacts.some(x=>x.id===input.id),'derivative id already exists');
    const current=currentArtifactsOf(state.artifacts);const source=current.find(x=>x.id===input.sourceArtifactId&&x.status==='locked');
    const stories=current.filter(x=>x.type==='story_plan'&&x.status==='locked');const segs=current.filter(x=>x.type==='segmentation'&&x.status==='locked');
    requireValue(source&&stories.length===1&&segs.length===1,'unique current locked source/story/segmentation required');
    const provenance={kind:KIND,source:bind(source),story:bind(stories[0]),segmentation:bind(segs[0]),directionRevisionId:state.directionRevision?.id,trim:input.trim};
    await context(root,state,provenance,input.segmentId);
    const path=`assets/source-derivatives/${input.id}.${input.mediaKind==='video'?'mp4':'wav'}`;const out=join(root,path);
    try{await access(out);throw new Error('derivative output already exists');}catch(e){if(e.code!=='ENOENT')throw e;}
    await mkdir(dirname(out),{recursive:true});
    const actualRoot=await realpath(root), actualDirectory=await realpath(dirname(out));
    const relativeDirectory=relative(actualRoot,actualDirectory);
    requireValue(relativeDirectory !== '..' && !relativeDirectory.startsWith(`..${sep}`) && !isAbsolute(relativeDirectory), 'derivative directory must stay inside project root');
    const kind=input.mediaKind;await run('ffmpeg',['-v','error','-nostdin','-n','-i',join(root,source.path),'-map',kind==='video'?'0:v:0':'0:a:0',kind==='video'?'-vf':'-af',filters(kind,input.trim,true)+(kind==='video'?',setpts=PTS-STARTPTS':',asetpts=PTS-STARTPTS'),
      ...(kind==='video'?['-an','-c:v','libx264','-qp','0','-preset','fast','-fps_mode','passthrough']:['-vn','-c:a','pcm_s16le']),out]);
    const inspected=await inspectArtifactFile(root,path);const reviewId=`review-${randomUUID()}`;
    const artifact={id:input.id,type:kind==='video'?'reference_video':'segment_asset',assetType:kind==='video'?'source_motion_reference':'timing_audio_reference',mediaKind:kind,segmentId:input.segmentId,revision:1,status:'locked',path,sha256:inspected.sha256,lockedByReviewId:reviewId,sourceDerivation:provenance};
    const evidence=await verifySourceDerivative(root,state,artifact,{requireLocked:false});
    const review={id:reviewId,artifactId:artifact.id,actor:'system',decision:'approved',machineReviewed:true,delegatedBySourceDerivative:KIND,artifactSha256:artifact.sha256,submittedArtifactSha256:artifact.sha256,sourceDerivativeEvidence:evidence,createdAt:new Date().toISOString()};
    state.artifacts.push(artifact);state.updatedAt=review.createdAt;assertProjectState(state);
    await commitJsonTransaction(root,`source-derivative-${artifact.id}`,[{path:join(root,'project-state.json'),value:state},{path:join(root,'reviews',`${reviewId}.json`),value:review}]);return artifact;
  });
}

// Import an existing exact PCM crop only after the official execution route
// proves its single-shot range; no human asset approval is invented.
export async function registerExistingSourceAudioDerivative(root,input) {
  root=resolve(root);
  const assetType = input?.assetType ?? 'timing_audio_reference';
  rejectLocalFinalRemux({ id: input?.id, assetType, audioUsage: input?.audioUsage });
  requireValue(assetType === 'timing_audio_reference', 'unsupported existing source audio assetType');
  requireValue(SAFE.test(input?.id??'') && SAFE.test(input?.executionUnitId??''),'safe derivative and execution unit IDs required');
  return withProjectLock(root,async()=>{
    await recoverJsonTransactions(root);
    const state=assertProjectState(await readJson(join(root,'project-state.json')));
    requireValue(!state.artifacts.some(a=>a.id===input.id),'derivative artifact already exists');
    const route=await loadVerifiedCapabilityManifest(root,state,{segmentId:input.parentSegmentId});
    const b=route?.manifest.executionClipPlanBinding;
    let execution;
    if (input.sceneWindow === true) {
      requireValue(input.executionUnitId===input.parentSegmentId,'scene audio execution ID must equal canonical parent');
      execution=null;
    } else {
      requireValue(b,'existing source audio import requires verified single-shot execution routing');
      execution=(await readJson(join(root,b.path))).units.find(u=>u.id===input.executionUnitId && u.parentSegmentId===input.parentSegmentId);
      requireValue(execution && execution.shotIds.length===1,'existing source audio must map to one exact execution unit');
    }
    const current=currentArtifactsOf(state.artifacts??[]);
    const source=current.find(a=>a.id===input.sourceVideoId && a.type==='reference_video' && a.status==='locked');
    const story=current.find(a=>a.id===route.manifest.storyPlanId && a.type==='story_plan' && a.status==='locked');
    const segmentations=current.filter(a=>a.type==='segmentation' && a.status==='locked').sort((a,b)=>b.revision-a.revision);
    requireValue(source && story && segmentations.length===1,'import requires unique current locked original/story/segmentation');
    const sourceMetadata=await probe(join(root,source.path));
    const fps=fpsOf(sourceMetadata.streams.find(stream=>stream.codec_type==='video')??{});
    requireValue(Number.isFinite(fps) && fps>0,'source audio import requires proven original video fps');
    if (input.sceneWindow === true) {
      const canonical=await readJson(join(root,segmentations[0].path));
      const parent=canonical.segments?.find(s=>s.id===input.parentSegmentId && s.status==='locked');
      const plan=await readJson(join(root,story.path));
      const {contract}=await effectiveSourceContract(root,state,plan,source);
      const mapping=assertTimingAudioMappings(contract,plan.videoSegments).find(m=>m.segmentId===input.parentSegmentId && m.sourceVideoId===source.id);
      if (mapping && assetType==='timing_audio_reference') {
        requireValue(parent,'scene audio requires canonical parent');
        execution={startSec:mapping.sourceRange.startSec,endSec:mapping.sourceRange.endSec,timingAudioMapping:mapping};
      } else {
        const range=canonicalSourceFrameRange(parent,fps);
        execution={startSec:range.startFrameInclusive/fps,endSec:range.endFrameExclusive/fps};
      }
    }
    const trim=execution.timingAudioMapping ? {start:execution.startSec,end:execution.endSec,sampleRate:44100,startSample:Math.round(execution.startSec*44100),endSample:Math.round(execution.endSec*44100)} : {start:execution.startSec,end:execution.endSec,startFrame:Math.round(execution.startSec*fps),endFrame:Math.round(execution.endSec*fps),fps};
    const provenance={kind:KIND,source:bind(source),story:bind(story),segmentation:bind(segmentations[0]),directionRevisionId:state.directionRevision?.id,
      parentSegmentId:input.parentSegmentId,...(execution.timingAudioMapping ? {timingAudioMapping:execution.timingAudioMapping} : {}),...(input.sceneWindow===true ? {sceneWindow:true} : {executionUnitId:input.executionUnitId,executionClipPlanSha256:b.sha256}),trim};
    const inspected=await inspectArtifactFile(root,input.path);
    requireValue(inspected.sha256===input.sha256,'existing source audio file SHA mismatch');
    let predecessor;
    if (input.supersedesArtifactId !== undefined) {
      requireValue(SAFE.test(input.supersedesArtifactId) && input.supersedesArtifactId !== input.id, 'safe distinct source audio predecessor required');
      predecessor = current.find(a => a.id === input.supersedesArtifactId);
      requireValue(predecessor?.status === 'locked' && predecessor.type === 'segment_asset'
        && predecessor.mediaKind === 'audio' && predecessor.assetType === assetType
        && predecessor.segmentId === input.executionUnitId
        && predecessor.sha256 === inspected.sha256, 'source audio successor must preserve exact predecessor segment, audio profile and SHA');
      await verifyLockedArtifact(root, predecessor);
      const previous = predecessor.sourceDerivation;
      requireValue(previous?.kind === KIND && same(previous.source, provenance.source)
        && same(previous.trim, provenance.trim)
        && previous.parentSegmentId === provenance.parentSegmentId
        && previous.executionUnitId === provenance.executionUnitId
        && previous.sceneWindow === provenance.sceneWindow
        && same(previous.timingAudioMapping?.sourceRange, provenance.timingAudioMapping?.sourceRange)
        && predecessor.generationInputAllowed === undefined
        && predecessor.audioUsage === undefined,
      'source audio successor must preserve original source, exact trim, source range and input policy');
      const previousReview = await readJson(join(root,'reviews',`${encodeURIComponent(predecessor.lockedByReviewId)}.json`));
      requireValue(previousReview.actor === 'system' && previousReview.decision === 'approved'
        && previousReview.machineReviewed === true && previousReview.delegatedBySourceDerivative === KIND
        && same(previousReview.sourceDerivativeEvidence?.source, previous.source)
        && same(previousReview.sourceDerivativeEvidence?.story, previous.story)
        && same(previousReview.sourceDerivativeEvidence?.segmentation, previous.segmentation)
        && same(previousReview.sourceDerivativeEvidence?.trim, previous.trim), 'source audio predecessor requires its exact deterministic review evidence');
    }
    const reviewId=`review-${randomUUID()}`;
    const artifact={id:input.id,type:'segment_asset',assetType,mediaKind:'audio',segmentId:input.executionUnitId,revision:predecessor ? predecessor.revision + 1 : 1,...(predecessor ? {supersedesArtifactId:predecessor.id} : {}),status:'locked',path:input.path,sha256:inspected.sha256,lockedByReviewId:reviewId,sourceDerivation:provenance};
    const evidence=await verifySourceDerivative(root,state,artifact,{requireLocked:false});
    const review={id:reviewId,artifactId:artifact.id,actor:'system',decision:'approved',machineReviewed:true,delegatedBySourceDerivative:KIND,
      artifactSha256:artifact.sha256,submittedArtifactSha256:artifact.sha256,sourceDerivativeEvidence:evidence,createdAt:new Date().toISOString()};
    state.artifacts.push(artifact);state.updatedAt=review.createdAt;assertProjectState(state);
    await commitJsonTransaction(root,`source-audio-import-${artifact.id}`,[{path:join(root,'project-state.json'),value:state},{path:join(root,'reviews',`${reviewId}.json`),value:review}]);
    return artifact;
  });
}
