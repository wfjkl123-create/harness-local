import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import { inspectArtifactFile } from './artifact-file-service.js';
import { verifyLockedArtifact } from './artifact-file-service.js';
import { loadVerifiedCapabilityManifest } from './director-route-service.js';
import { compileSeedanceMediaBoundPrompt, verifySeedanceMediaTokenMapping } from './seedance-media-binding-service.js';
import { requireCleanSeedanceExecutionPrompt } from './seedance-prompt-lint-service.js';
import { assertShotNarration } from '../domain/shot-narration.js';
import {
  assertPromptExcludesEmotionPerformanceCapsule
} from '../domain/emotion-performance.js';

const SHA256 = /^[a-f0-9]{64}$/;
const KINDS = new Set(['image', 'video', 'audio']);
const runFile = promisify(execFile);

function text(value, field) {
  if (typeof value !== 'string' || value.trim() === '') throw new TypeError(`${field} must be a non-empty string`);
}

function projectPath(value, field) {
  text(value, field);
  if (isAbsolute(value) || value.split(/[\\/]+/).includes('..')) throw new TypeError(`${field} must be project-relative`);
}

function outside(root, candidate) {
  const value = relative(root, candidate);
  return value === '..' || value.startsWith(`..${sep}`) || isAbsolute(value);
}

function digest(value) {
  return createHash('sha256').update(value).digest('hex');
}

function assertMedia(item, field) {
  if (!item || typeof item !== 'object' || Array.isArray(item)) throw new TypeError(`${field} must be an object`);
  text(item.id, `${field}.id`);
  if (!KINDS.has(item.mediaKind)) throw new TypeError(`${field}.mediaKind must be image, video, or audio`);
  projectPath(item.path, `${field}.path`);
  if (!SHA256.test(item.sha256 ?? '')) throw new TypeError(`${field}.sha256 must be a lowercase SHA-256`);
  if (!Array.isArray(item.controls) || item.controls.length === 0) throw new TypeError(`${field}.controls must be non-empty`);
  if (!Array.isArray(item.mustNotControl) || item.mustNotControl.length === 0) throw new TypeError(`${field}.mustNotControl must be non-empty`);
  item.controls.forEach((entry, index) => text(entry, `${field}.controls[${index}]`));
  item.mustNotControl.forEach((entry, index) => text(entry, `${field}.mustNotControl[${index}]`));
  if (item.derived !== true) text(item.lockedByReviewId, `${field}.lockedByReviewId`);
  if (item.derived === true) {
    text(item.derivedFromArtifactId, `${field}.derivedFromArtifactId`);
    text(item.derivedFromReviewId, `${field}.derivedFromReviewId`);
    if (!item.trim || typeof item.trim.start !== 'number' || typeof item.trim.end !== 'number' || item.trim.start < 0 || item.trim.end <= item.trim.start) {
      throw new TypeError(`${field}.trim must contain a valid numeric start/end range`);
    }
  }
}

export function assertSeedanceClipPlan(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError('clip plan must be an object');
  text(value.id, 'id');
  text(value.parentSegmentId, 'parentSegmentId');
  if (!Array.isArray(value.clips) || value.clips.length < 2) throw new TypeError('clip plan requires at least two clips');
  const ids = new Set();
  for (const [index, clip] of value.clips.entries()) {
    text(clip.id, `clips[${index}].id`);
    if (ids.has(clip.id)) throw new TypeError(`duplicate clip id: ${clip.id}`);
    ids.add(clip.id);
    if (clip.parentSegmentId !== value.parentSegmentId) throw new TypeError(`${clip.id} parentSegmentId must match the plan`);
    if (typeof clip.start !== 'number' || typeof clip.end !== 'number' || clip.start < 0 || clip.end <= clip.start || clip.end - clip.start > 15) {
      throw new TypeError(`${clip.id} requires a valid range no longer than 15 seconds`);
    }
    if (!Number.isInteger(clip.generationDuration) || clip.generationDuration < Math.ceil(clip.end - clip.start) || clip.generationDuration > 15) {
      throw new TypeError(`${clip.id}.generationDuration must be an integer covering the editorial duration and no longer than 15 seconds`);
    }
    projectPath(clip.promptPath, `${clip.id}.promptPath`);
    projectPath(clip.narrationPath, `${clip.id}.narrationPath`);
    projectPath(clip.outputDirectory, `${clip.id}.outputDirectory`);
    if (!Array.isArray(clip.media) || clip.media.length === 0) throw new TypeError(`${clip.id}.media must be non-empty`);
    clip.media.forEach((item, mediaIndex) => assertMedia(item, `${clip.id}.media[${mediaIndex}]`));
    const audio = clip.media.filter(item => item.mediaKind === 'audio');
    if (audio.length !== 1 || audio[0].derived !== true) throw new TypeError(`${clip.id} requires exactly one derived clip audio input`);
    if (Math.abs(audio[0].trim.start - clip.start) > 0.000001 || Math.abs(audio[0].trim.end - clip.end) > 0.000001) {
      throw new TypeError(`${clip.id} derived audio trim must exactly match the clip range`);
    }
  }
  const ordered = [...value.clips].sort((a, b) => a.start - b.start);
  for (let index = 1; index < ordered.length; index += 1) {
    if (Math.abs(ordered[index - 1].end - ordered[index].start) > 0.000001) throw new TypeError('clip ranges must be contiguous');
  }
  return value;
}

// Preserve canonical prose. Never append internal constraints or silently strip
// legacy blocks: polluted text must fail lint and be revised by its author.
export function composeClipPrompt(sourcePrompt) {
  text(sourcePrompt, 'sourcePrompt');
  return `${sourcePrompt.trim()}\n`;
}

async function verifyFile(root, item) {
  const inspected = await inspectArtifactFile(root, item.path);
  if (inspected.sha256 !== item.sha256) throw new Error(`clip media checksum changed for ${item.id}`);
}

function selectedMedia(clip) {
  const grouped = { imageInputs: [], videoInputs: [], audioInputs: [] };
  const field = { image: 'imageInputs', video: 'videoInputs', audio: 'audioInputs' };
  for (const item of clip.media) grouped[field[item.mediaKind]].push({ id: item.id, path: item.path, sha256: item.sha256, status: 'locked' });
  return grouped;
}

function responsibilities(clip) {
  return Object.fromEntries(clip.media.map(item => [item.id, { controls: [...item.controls], mustNotControl: [...item.mustNotControl] }]));
}

export async function compileSeedanceClips(root, state, rawPlan, options = {}) {
  const plan = assertSeedanceClipPlan(rawPlan);
  const parent = (state.artifacts ?? []).find(item => item.type === 'segmentation' && item.status === 'locked');
  if (!parent) throw new Error('a locked segmentation artifact is required');
  let executionRouting = null;
  let executionRoutingBinding = null;
  const decodedSources = new Map();
  if (plan.clips.length > 2 || plan.executionClipRoutingPath) {
    const route = await loadVerifiedCapabilityManifest(root,state,{segmentId:plan.parentSegmentId});
    const binding = route?.manifest.executionClipPlanBinding;
    if (!binding || binding.path !== plan.executionClipRoutingPath) throw new Error('N-clip compilation requires the exact verified execution clip routing binding');
    executionRoutingBinding = structuredClone(binding);
    executionRouting = JSON.parse(await readFile(resolve(root,binding.path),'utf8'));
    const segmentFile = await verifyLockedArtifact(root,parent);
    const canonical = JSON.parse(await readFile(segmentFile.path,'utf8')).segments.find(s=>s.id===plan.parentSegmentId);
    const ordered=[...plan.clips].sort((a,b)=>a.start-b.start);
    if (!canonical || Math.abs(ordered[0].start-canonical.startState.sourceStartSec)>0.000001
      || Math.abs(ordered.at(-1).end-canonical.endState.sourceEndSec)>0.000001 || plan.clips.length!==executionRouting.units.length) {
      throw new Error('clips must cover the complete locked parent segment and every execution unit');
    }
    for (const clip of plan.clips) {
      const unit=executionRouting.units.find(u=>u.id===clip.id);
      if (!unit || unit.shotIds[0]!==clip.shotId || Math.abs(unit.startSec-clip.start)>0.000001 || Math.abs(unit.endSec-clip.end)>0.000001
        || unit.generationDuration!==clip.generationDuration || clip.resolution!=='480p') throw new Error('compiled clip must match its exact single-shot execution unit');
    }
  }
  const outputs = [];
  for (const clip of plan.clips) {
    const videoInputs = clip.media.filter(item => item.mediaKind === 'video');
    if (videoInputs.length > 0 && options.allowVideoInputs !== true) {
      throw new Error(`video inputs are disabled by default because they increase credit consumption; explicit user confirmation is required before uploading: ${videoInputs.map(item => item.id).join(', ')}`);
    }
    for (const item of clip.media) {
      await verifyFile(root, item);
      if (item.derived === true) {
        const source = (state.artifacts ?? []).find(candidate => candidate.id === item.derivedFromArtifactId);
        if (!source || source.status !== 'locked' || source.lockedByReviewId !== item.derivedFromReviewId) throw new Error(`derived media source is not locked for ${item.id}`);
        if (executionRouting && item.mediaKind==='audio') {
          if (source.type!=='reference_video' || source.sourceDerivation) throw new Error('clip audio must derive from the locked original source video');
          const original=await verifyLockedArtifact(root,source);
          if (!decodedSources.has(source.id)) decodedSources.set(source.id,runFile('ffmpeg',['-v','error','-i',original.path,'-map','0:a:0','-ac','2','-ar','44100','-c:a','pcm_s16le','-f','s16le','pipe:1'],{encoding:'buffer',maxBuffer:64*1024*1024}).then(r=>r.stdout));
          const pcm=await decodedSources.get(source.id);
          const start=item.trim.start*44100,end=item.trim.end*44100;
          if (Math.abs(start-Math.round(start))>0.000001 || Math.abs(end-Math.round(end))>0.000001) throw new Error('source audio trim must fall on exact sample boundaries');
          const decoded=await runFile('ffmpeg',['-v','error','-i',resolve(root,item.path),'-map','0:a:0','-ac','2','-ar','44100','-c:a','pcm_s16le','-f','s16le','pipe:1'],{encoding:'buffer',maxBuffer:64*1024*1024});
          if (!pcm.subarray(Math.round(start)*4,Math.round(end)*4).equals(decoded.stdout)) throw new Error(`derived clip audio does not equal the exact decoded original slice for ${item.id}`);
        }
      } else {
        const source = (state.artifacts ?? []).find(candidate => candidate.id === item.id);
        if (!source || source.status !== 'locked' || source.lockedByReviewId !== item.lockedByReviewId || source.sha256 !== item.sha256) {
          throw new Error(`clip media is not locked at the declared SHA for ${item.id}`);
        }
      }
    }
    const sourcePrompt = await readFile(resolve(root, clip.promptPath), 'utf8');
    const narration = assertShotNarration(JSON.parse(await readFile(resolve(root, clip.narrationPath), 'utf8')));
    if (narration.segmentId !== clip.id || narration.sourceSegmentId !== plan.parentSegmentId) throw new Error(`narration identity mismatch for ${clip.id}`);
    const prompt = composeClipPrompt(sourcePrompt, narration);
    assertPromptExcludesEmotionPerformanceCapsule(prompt);
    const selected = selectedMedia(clip);
    const responsibilityMap = responsibilities(clip);
    const base = {
      clipId: clip.id,
      parentSegmentId: plan.parentSegmentId,
      start: clip.start,
      end: clip.end,
      duration: clip.generationDuration,
      editorialDuration: Number((clip.end - clip.start).toFixed(6)),
      postGenerationTrim: { start: 0, end: Number((clip.end - clip.start).toFixed(6)) },
      ratio: '9:16',
      resolution: clip.resolution ?? '480p',
      sourcePromptPath: clip.promptPath,
      promptPath: `${clip.outputDirectory}/execution-prompt.txt`,
      ...selected,
      responsibilityMap,
      excludedInputs: [],
      hardRuleIds: []
    };
    if (executionRouting) Object.assign(base,{
      model:'star-video2',audioStrategy:'reference_guided',generateAudio:true,enableSound:true,paidGenerationSubmitted:false,
      executionControlContract:{version:1,plannedShotCount:1,generatedUnitShotCount:1,executionUnitStrategy:'single_take',requiresIndependentShotControl:false,
        platformCapability:{surface:'libtv',profileId:'star-video2',parameter:'multi_shots',exposed:false,enabled:false,evidence:executionRouting.surface.schemaSha256}},
      executionClipRouting:executionRoutingBinding
    });
    const bound = compileSeedanceMediaBoundPrompt(prompt, base);
    verifySeedanceMediaTokenMapping(prompt, bound.text, bound.mediaTokenMappingManifest);
    requireCleanSeedanceExecutionPrompt(bound.text, { bindings: bound.bindings });
    const promptSha256 = digest(bound.text);
    const packagePayload = {
      ...base,
      mediaBindingContractVersion: bound.contractVersion,
      mediaBindings: bound.bindings,
      sourceBodySha256: digest(prompt),
      compiledBodySha256: promptSha256,
      mediaTokenMappingManifest: bound.mediaTokenMappingManifest,
      promptSha256,
      governanceBindings: {
        parentSegmentation: { id: parent.id, sha256: parent.sha256, lockedByReviewId: parent.lockedByReviewId },
        narration: { id: narration.id, sha256: digest(`${JSON.stringify(narration, null, 2)}\n`) },
        derivedMedia: clip.media.filter(item => item.derived === true).map(item => ({ id: item.id, sha256: item.sha256, derivedFromArtifactId: item.derivedFromArtifactId, derivedFromReviewId: item.derivedFromReviewId, trim: item.trim }))
      }
    };
    packagePayload.packageFingerprint = digest(`${JSON.stringify(packagePayload, null, 2)}\n`);
    outputs.push({ clip, executionPrompt: bound.text, packagePayload });
  }
  return outputs;
}
