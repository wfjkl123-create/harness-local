import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';

const root = resolve('projects/guofeng-tummy-seamless-original-91s-20260924');
const outDir = 'prompts/segment-001-continuous-v7';
const sourcePath = `${outDir}/source-prompt.txt`;
const executionPath = `${outDir}/execution-prompt.txt`;
const packagePath = `${outDir}/execution-package.json`;
const descriptorPath = 'planning/registration/execution-package-segment-001-continuous-v7.json';
const nl = '\n';

const sha256 = value => createHash('sha256').update(value).digest('hex');
const readJson = async path => JSON.parse(await readFile(resolve(root, path), 'utf8'));
const write = async (path, value) => {
  const absolute = resolve(root, path);
  await mkdir(dirname(absolute), { recursive: true });
  await writeFile(absolute, value, 'utf8');
};
const writeJson = (path, value) => write(path, `${JSON.stringify(value, null, 2)}${nl}`);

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
  'segment-001-platform-safe-blocking-v4'
];
const assets = ids.map(locked);
const fact = locked('source-facts-v4-40ad2b004aab');
const story = locked('story-plan-v14');
const contract = locked('segment-001-contract-v4');
const narration = locked('shot-narration-segment-001-v9');
const capability = locked('capability-story-plan-v14-v10');
const rubric = locked('rubric-v3');

const sourcePrompt = [
  '总时长14秒，竖屏9:16，真人手机生活短剧，全程一镜到底。摄影机从卧室门外偏右的纵深全景开始，门框在前景、床边在中景、床头柜紧邻床侧；只用一次连续、缓慢、由人物交流推动的靠近和重构图，带轻微手持呼吸。禁止任何硬切、跳切、瞬移、跨轴、机位重置、突然变焦或蒙太奇。普通卧室自然漫射光，真实家庭争执表演。',
  '@素材[character-board-mother-v1]只负责婆婆的脸、盘发、年龄、匀称偏瘦的身体比例和稳定身份；不得提供场景、动作、产品或调色。@素材[character-daughter-board-v2]只负责儿媳的脸、低扎黑发、真实生活体态、浅蓝泡泡袖上衣和米色镂空背心；不得提供场景、动作、产品或调色。@素材[scene-bedroom-v1]只负责卧室门框、床、床头柜、浅色墙面、空间结构和光线方向；不得提供人物身份或服装。@素材[wardrobe-mother-v3]只负责婆婆红色无袖略贴合裙、黑腰带、项链和耳饰；不得改变人物身份、场景或动作。@素材[segment-001-platform-safe-blocking-v4]只负责开场站位、人物左右、婆媳180度对话轴、互相视线、门口到床边的路径和摄影机起点；不得控制人物脸、成片纹理、产品或制造分镜切换。',
  '人物关系与边界：开场儿媳已经在床边，红裙婆婆从卧室门口进入并走向床边；两人主要看对方，提到丈夫时共同看向同一画外方向。丈夫不出镜。婆婆红裙、黑腰带、盘发和首饰全段完整；儿媳服装与发型全段一致。全段不得出现内裤、包装、遮瑕产品、商品文案、字幕、文字、标志、水印或背景音乐。',
  '0—4.5秒：门外纵深全景。儿媳看见婆婆进门，身体略前倾并单手指向婆婆，用已经压不住的不满清楚说“我要和你儿子离婚”。婆婆仍自然走向床边；听见“离婚”后才停步看清儿媳，短促问“闹啥呢又”。儿媳说完后闭口等待，手势不机械重复。摄影机保持同一侧，随着婆婆停步开始缓慢靠近。',
  '4.5—8.5秒：没有切镜。摄影机沿原轴连续靠近并平滑重构为婆婆胸上中景，床边和儿媳仍留在空间关系中。婆婆想先稳住这场争执，不做广告式表演，朝儿媳说“不是这孩子，俩孩子都这么大了，干啥呢”。她说话时继续靠近床边，语气像真实家庭劝解；儿媳已经听见前半句，不等整句结束就收回一点指人的手，但仍盯着婆婆。约8.3秒，婆婆自然把视线移向同一画外丈夫方向并起句“你看看你媳妇又生气了”，这句话和摄影机运动都连续跨过8.5秒，不停顿、不重启。',
  '8.5—14秒：仍是同一镜头。婆婆继续并在约10秒前说完已经于约8.3秒起句的“你看看你媳妇又生气了”；她转述时，儿媳已经从床边开始起身。摄影机顺着婆婆视线和儿媳起身动作平滑回撤、侧移并重构为婆媳双人半身，不跨越对话轴。约10秒，儿媳边起身边用较真的家庭争执语气说“来你来评评理”，站稳并转向同一画外丈夫方向后连续完成“这是咱俩结婚还是你跟你妈结婚呢”，约13.6秒结束。从这句话结束到片尾不新增对白：她仍站在床边，婆婆已靠近床边；两人的视线、身体重心、自然呼吸与摄影机轻微移动保持未完成趋势，并持续至少0.3秒，不定格、不重新摆姿势。',
  '声音：两位人物说清指定中文对白，卧室中只有轻微自然环境声。台词只由指定人物说，顺序和字词完全保持；不要旁白、音乐、转场音效、重复音节、吞字或无意义口型。人脸可读时以自然节奏眨眼，视线始终落在当前交流对象或共同画外丈夫方向。'
].join(nl) + nl;

const responsibilityMap = {
  'character-board-mother-v1': { controls: ['mother-in-law identity, face, hair, age and body proportions'], mustNotControl: ['scene', 'story action', 'camera', 'product', 'color grade'] },
  'character-daughter-board-v2': { controls: ['daughter identity, face, hair, body proportions and approved clothes'], mustNotControl: ['scene', 'story action', 'camera', 'product', 'color grade'] },
  'scene-bedroom-v1': { controls: ['bedroom structure, landmarks, depth and light direction'], mustNotControl: ['identity', 'wardrobe', 'story action', 'product', 'final texture'] },
  'wardrobe-mother-v3': { controls: ['mother-in-law red dress, black belt, necklace and earrings'], mustNotControl: ['identity', 'scene', 'camera', 'story action', 'product'] },
  'segment-001-platform-safe-blocking-v4': { controls: ['opening positions, screen sides, 180-degree dialogue axis, eyelines, travel path and camera start'], mustNotControl: ['identity', 'wardrobe', 'product', 'final texture', 'multi-shot editing'] }
};
const tokens = ids.map((id, index) => ({ id, semanticToken: `@素材[${id}]`, tag: `@图${index + 1}`, index: index + 1 }));
let executionPrompt = sourcePrompt;
const mediaTokenMappingManifest = [];
for (const token of tokens) {
  const sourceStart = sourcePrompt.indexOf(token.semanticToken);
  if (sourceStart < 0) throw new Error(`missing token: ${token.semanticToken}`);
  executionPrompt = executionPrompt.replaceAll(token.semanticToken, token.tag);
  const compiledStart = executionPrompt.indexOf(token.tag);
  const asset = assets.find(item => item.id === token.id);
  mediaTokenMappingManifest.push({
    sourceToken: token.semanticToken, sourceStart, sourceEnd: sourceStart + token.semanticToken.length,
    platformToken: token.tag, compiledStart, compiledEnd: compiledStart + token.tag.length,
    assetId: token.id, assetSha256: asset.sha256
  });
}

const imageInputs = assets.map(item => ({ id: item.id, path: item.path, sha256: item.sha256, status: item.status }));
const mediaBindings = tokens.map(token => ({
  tag: token.tag, semanticToken: token.semanticToken, id: token.id, mediaKind: 'image', index: token.index,
  sha256: assets.find(item => item.id === token.id).sha256,
  ...responsibilityMap[token.id]
}));
const packageValue = {
  schemaVersion: 1,
  kind: 'seedance_single_take_execution_package_v1',
  status: 'draft_pending_validation',
  projectId: state.projectId,
  segmentId: 'segment-001',
  executionUnitId: 'segment-001-continuous-v7',
  coverageBeatIds: ['S01_SH01', 'S01_SH02', 'S01_SH03'],
  model: 'Seedance 2.0 VIP', profileId: 'star-video2', operation: 'mixed2video',
  duration: 14, editorialDuration: 13.9, editorialTrimTailSec: 0.1,
  ratio: '9:16', resolution: '480p', generateAudio: true, enableSound: true,
  sourcePrompt: { path: sourcePath, sha256: sha256(sourcePrompt) },
  executionPromptPath: executionPath,
  executionPromptSha256: sha256(executionPrompt),
  imageInputs, videoInputs: [], audioInputs: [], responsibilityMap,
  mediaBindingContractVersion: 1, mediaBindings, mediaTokenMappingManifest,
  sourceFactAnalysis: { id: fact.id, sha256: fact.sha256 },
  storyPlan: { id: story.id, sha256: story.sha256 },
  segmentContract: { id: contract.id, sha256: contract.sha256 },
  shotNarration: { id: narration.id, sha256: narration.sha256 },
  capabilityManifest: { id: capability.id, sha256: capability.sha256 },
  qualityRubric: { id: rubric.id, sha256: rubric.sha256 },
  assetManifest: { path: 'assets/segment-001-asset-manifest.json', sha256: 'e9a8b023ebb9d817a10cd912f812852eb5f3c238414b5f6e1d758b8279d93a29', lockedByReviewId: 'review-63518ab6-d5e9-49b2-a72c-2bc0373e832a' },
  executionControlContract: {
    version: 1, plannedShotCount: 1, generatedUnitShotCount: 1,
    executionUnitStrategy: 'single_take', requiresIndependentShotControl: false,
    platformCapability: { surface: 'LibTV Seedance 2.0 VIP', profileId: 'star-video2', parameter: 'multi_shots', exposed: false, enabled: false, evidence: 'one 14-second uninterrupted node; coverage beats are in-shot reframing only' }
  },
  continuityContract: {
    role: 'canonical_open', narrativeCutCount: 0,
    tailWindow: 'retain at least 8 frames / 0.25 seconds of stable RGB plus motion state after Gate 5',
    nextSegmentHandoff: 'accepted tail window -> Marigold normals v1-1 geometry proxy -> canonical character/product/wardrobe/scene reconstruction -> clear shared boundary first frame',
    directTailFrameAsNextFirstFrame: false
  },
  promptChecks: { zeroContext: 'PENDING', narrativePerformance: 'PENDING', independentReviews: 'PENDING' },
  paidGenerationSubmitted: false,
  submissionBlockers: ['prepare and read back exact LibTV node; user reviews and clicks Generate in canvas']
};

await write(sourcePath, sourcePrompt);
await write(executionPath, executionPrompt);
await writeJson(packagePath, packageValue);
await writeJson(descriptorPath, {
  id: 'execution-package-segment-001-continuous-v7', type: 'execution_package', revision: 7,
  status: 'draft', path: packagePath, segmentId: 'segment-001', scopeKey: 'segment-001-continuous-v7',
  executionUnitId: 'segment-001-continuous-v7', supersedesArtifactId: 'execution-package-segment-001-continuous-v6'
});
console.log(JSON.stringify({ sourcePath, executionPath, packagePath, descriptorPath }, null, 2));
