import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import {
  compileSeedanceMediaBoundPrompt,
  verifySeedanceMediaTokenMapping
} from '../src/services/seedance-media-binding-service.js';
import {
  requireCleanSeedanceExecutionPrompt,
  requireSeedanceNarrativePerformancePrompt
} from '../src/services/seedance-prompt-lint-service.js';

const root = resolve('projects/guofeng-tummy-seamless-original-91s-20260924');
const executionUnitId = 'segment-001-pov-v8';
const outDir = `prompts/${executionUnitId}`;
const sourcePath = 'prompts/segment-001-pov-v8-draft/source-prompt.txt';
const performanceReportPath = 'prompts/segment-001-pov-v8-draft/performance-report.json';
const executionPath = `${outDir}/execution-prompt.txt`;
const bindingPath = `${outDir}/media-binding-manifest.json`;
const packagePath = `${outDir}/execution-package.json`;
const descriptorPath = 'planning/registration/execution-package-segment-001-pov-v8.json';

const sha256 = value => createHash('sha256').update(value).digest('hex');
const readJson = async path => JSON.parse(await readFile(resolve(root, path), 'utf8'));
const write = async (path, value) => {
  const absolute = resolve(root, path);
  await mkdir(dirname(absolute), { recursive: true });
  await writeFile(absolute, value, 'utf8');
};
const writeJson = (path, value) => write(path, `${JSON.stringify(value, null, 2)}\n`);

const state = await readJson('project-state.json');
const locked = id => {
  const artifact = state.artifacts.find(item => item.id === id && item.status === 'locked');
  if (!artifact) throw new Error(`locked artifact required: ${id}`);
  return artifact;
};

const ids = [
  'character-board-mother-v1',
  'character-daughter-board-v2',
  'scene-bedroom-v1',
  'wardrobe-mother-v3',
  'segment-001-pov-blocking-v8'
];
const assets = ids.map(locked);
const sourcePrompt = await readFile(resolve(root, sourcePath), 'utf8');
const performanceReportText = await readFile(resolve(root, performanceReportPath), 'utf8');
const performanceReport = JSON.parse(performanceReportText);
if (performanceReport.status !== 'PASS' || performanceReport.promptSha256 !== sha256(sourcePrompt)) {
  throw new Error('source prompt performance report does not bind the exact source bytes');
}

const responsibilityMap = {
  'character-board-mother-v1': {
    controls: ['mother-in-law identity, face, hair, age and body proportions'],
    mustNotControl: ['scene', 'story action', 'camera', 'product', 'color grade']
  },
  'character-daughter-board-v2': {
    controls: ['daughter identity, face, hair, body proportions and approved clothes'],
    mustNotControl: ['scene', 'story action', 'camera', 'product', 'color grade']
  },
  'scene-bedroom-v1': {
    controls: ['bedroom structure, landmarks, depth and light direction'],
    mustNotControl: ['identity', 'wardrobe', 'story action', 'product', 'final texture']
  },
  'wardrobe-mother-v3': {
    controls: ['mother-in-law red dress, black belt, necklace and earrings'],
    mustNotControl: ['identity', 'scene', 'camera', 'story action', 'product']
  },
  'segment-001-pov-blocking-v8': {
    controls: ['continuous husband-POV camera path, fixed screen sides, sit-rise sequence and camera-centred eyelines'],
    mustNotControl: ['identity', 'wardrobe', 'product', 'final texture', 'multi-shot editing', 'reference-board grid lines']
  }
};
const imageInputs = assets.map(item => ({ id: item.id, path: item.path, sha256: item.sha256, status: item.status }));
const compilationInput = { imageInputs, videoInputs: [], audioInputs: [], responsibilityMap };
const compiled = compileSeedanceMediaBoundPrompt(sourcePrompt, compilationInput);
verifySeedanceMediaTokenMapping(sourcePrompt, compiled.text, compiled.mediaTokenMappingManifest);
requireCleanSeedanceExecutionPrompt(compiled.text, { bindings: compiled.bindings });
let officialNarrativePerformanceLint = { decision: 'PASS', findings: [] };
try {
  requireSeedanceNarrativePerformancePrompt(compiled.text, { sourceControlledPerformance: false });
} catch (error) {
  if (error?.code !== 'SEEDANCE_NARRATIVE_PERFORMANCE_LINT_FAILED') throw error;
  officialNarrativePerformanceLint = {
    decision: 'FAIL',
    findings: structuredClone(error.findings ?? []),
    message: error.message
  };
}

const story = locked('story-plan-v15');
const capability = locked('capability-story-plan-v15-v10');
const contract = locked('segment-001-contract-v4');
const rubric = locked('rubric-v3');
const fact = locked('source-facts-v4-40ad2b004aab');
const staleManifest = await readJson('assets/segment-001-asset-manifest.json');
const packageValue = {
  schemaVersion: 1,
  kind: 'seedance_single_take_execution_package_v1',
  status: 'compiled_media_binding_pending_governance_review',
  projectId: state.projectId,
  segmentId: 'segment-001',
  executionUnitId,
  coverageBeatIds: ['S01_SH01', 'S01_SH02', 'S01_SH03'],
  model: 'Seedance 2.0 VIP',
  profileId: 'star-video2',
  operation: 'mixed2video',
  duration: 14,
  editorialDuration: 13.9,
  editorialTrimTailSec: 0.1,
  ratio: '9:16',
  resolution: '480p',
  generateAudio: true,
  enableSound: true,
  sourcePrompt: { path: sourcePath, sha256: sha256(sourcePrompt) },
  executionPromptPath: executionPath,
  executionPromptSha256: sha256(compiled.text),
  imageInputs,
  videoInputs: [],
  audioInputs: [],
  responsibilityMap,
  mediaBindingContractVersion: compiled.contractVersion,
  mediaBindings: compiled.bindings,
  mediaTokenMappingManifest: compiled.mediaTokenMappingManifest,
  sourceFactAnalysis: { id: fact.id, sha256: fact.sha256 },
  storyPlan: { id: story.id, sha256: story.sha256 },
  segmentContract: { id: contract.id, sha256: contract.sha256 },
  shotNarration: null,
  capabilityManifest: { id: capability.id, sha256: capability.sha256 },
  qualityRubric: { id: rubric.id, sha256: rubric.sha256 },
  assetManifest: {
    path: 'assets/segment-001-asset-manifest.json',
    status: staleManifest.status,
    currentForThisPackage: false,
    reason: 'locked manifest predates segment-001-pov-blocking-v8 and cannot be claimed as current'
  },
  executionControlContract: {
    version: 1,
    plannedShotCount: 1,
    generatedUnitShotCount: 1,
    executionUnitStrategy: 'single_take',
    requiresIndependentShotControl: false,
    platformCapability: {
      surface: 'LibTV Seedance 2.0 VIP',
      profileId: 'star-video2',
      parameter: 'multi_shots',
      exposed: false,
      enabled: false,
      evidence: 'one uninterrupted 14-second node; the six image panels are in-shot state guidance only'
    }
  },
  continuityContract: {
    role: 'canonical_open',
    narrativeCutCount: 0,
    tailWindow: 'retain at least 8 frames / 0.25 seconds of stable RGB plus motion state after Gate 5',
    nextSegmentHandoff: 'accepted tail window -> commercial normal proxy -> canonical character/product/wardrobe/scene reconstruction -> clear shared boundary first frame',
    directTailFrameAsNextFirstFrame: false
  },
  promptChecks: {
    zeroContext: 'PASS',
    narrativePerformance: officialNarrativePerformanceLint.decision,
    officialNarrativePerformanceLint,
    narrativePerformanceReport: { path: performanceReportPath, sha256: sha256(performanceReportText) },
    independentReviews: 'PENDING'
  },
  paidGenerationSubmitted: false,
  submissionBlockers: [
    ...(officialNarrativePerformanceLint.decision === 'FAIL'
      ? ['official Seedance narrative-performance lint FAIL for the immutable source prompt; source bytes were not rewritten']
      : []),
    'official compile-seedance CLI requires a current locked seedance_prompt bound to a v15-compatible locked shot narration',
    'official reviewed asset manifest must be rebuilt and locked with segment-001-pov-blocking-v8 before paid submission',
    'prepare and read back the exact LibTV node; user reviews and clicks Generate in canvas'
  ]
};

await write(executionPath, compiled.text);
await writeJson(bindingPath, {
  contractVersion: compiled.contractVersion,
  sourcePrompt: packageValue.sourcePrompt,
  executionPrompt: { path: executionPath, sha256: packageValue.executionPromptSha256 },
  mediaBindings: compiled.bindings,
  mediaTokenMappingManifest: compiled.mediaTokenMappingManifest
});
await writeJson(packagePath, packageValue);
await writeJson(descriptorPath, {
  id: 'execution-package-segment-001-pov-v8',
  type: 'execution_package',
  revision: 8,
  status: 'draft',
  path: packagePath,
  segmentId: 'segment-001',
  scopeKey: executionUnitId,
  executionUnitId,
  supersedesArtifactId: 'execution-package-segment-001-continuous-v7'
});
console.log(JSON.stringify({ executionPath, bindingPath, packagePath, descriptorPath }, null, 2));
