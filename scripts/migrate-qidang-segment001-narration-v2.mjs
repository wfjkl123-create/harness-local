import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { renderEmotionPerformanceContinuityBlocks } from '../src/domain/emotion-performance.js';
import { renderDirectorScreenConstraints } from '../src/domain/director-narration.js';

const root = resolve('projects/us-woman-qidang-depth-remake-001');
const sourcePath = resolve(root, 'prompts/segment-001/shot-narration-v1.json');
const outputPath = resolve(root, 'prompts/segment-001/shot-narration-v3.json');
const artifactPath = resolve(root, 'prompts/segment-001/shot-narration-v3.artifact.json');
const keep = new Set(['SH01_LIFT_TURN', 'SH02_BACK_STRAP_DELTA', 'SH03_REAL_FRONT_HOOK', 'SH04A_CUP_HANDOFF_15']);
const source = JSON.parse(await readFile(sourcePath, 'utf8'));
const selectedShots = source.shots.filter((shot) => keep.has(shot.shotId)).map((shot) => {
  const endpoint = shot.realismPlan.physicalEndpoint
    .replace('双手和身体重心停止在这一可见状态后再进入下一相位', '双手和身体重心连续经过这一可见状态，不停顿地衔接下一相位');
  const endBehavior = shot.performancePlan.endBehavior
    .replace('手臂、视线和身体重心回稳在', '手臂、视线和身体重心连续经过')
    .replace('，随后自然衔接下一相位。', '，不停顿地自然衔接下一相位。');
  const next = {
    ...shot,
    realismPlan: { ...shot.realismPlan, physicalEndpoint: endpoint },
    performancePlan: { ...shot.performancePlan, endBehavior }
  };
  if (shot.shotId === 'SH04A_CUP_HANDOFF_15') {
    next.performancePlan.endBehavior = '双手保持沿杯面下缘和下围移动，轻接触压力未解除；身体重心随靠近后的自然呼吸微动，视线正从产品回到镜头，15秒不停顿并继续下一段。';
    next.performancePlan.continuityCarry = [
      '近景正面；前扣闭合；双手分别位于杯面下缘和下围并持续移动；轻接触压力未解除；视线正从产品回到镜头',
      '人物身份、米肤色产品真实结构、固定卧室机位和原音频时钟保持不变'
    ];
  }
  return next;
});
const narration = {
  ...source,
  id: 'narration-segment-001-v3',
  revision: 3,
  status: 'draft',
  capabilityManifestId: 'capability-story-plan-v9-v6',
  capabilityManifestSha256: 'd31ed6dee8ab432127cd106c5605fea22bc03db897307d2615571c875c06103c',
  shots: selectedShots
};
if (narration.shots.length !== 4 || narration.shots.some((shot) => !keep.has(shot.shotId))) {
  throw new Error('unexpected current segment-001 shot selection');
}
const artifact = {
  id: narration.id,
  type: 'shot_narration',
  segmentId: 'segment-001',
  revision: 3,
  status: 'draft',
  path: 'prompts/segment-001/shot-narration-v3.json'
};
await writeFile(outputPath, `${JSON.stringify(narration, null, 2)}\n`);
await writeFile(artifactPath, `${JSON.stringify(artifact, null, 2)}\n`);

const sourcePromptPath = resolve(root, 'prompts/segment-001/source-prompt-v5.txt');
const nextPromptPath = resolve(root, 'prompts/segment-001/source-prompt-v6.txt');
const nextPromptArtifactPath = resolve(root, 'prompts/segment-001/source-prompt-v6.artifact.json');
const capabilityPath = resolve(root, 'planning/capability-manifests/capability-story-plan-v9-v6.json');
const capability = JSON.parse(await readFile(capabilityPath, 'utf8'));
const sourcePrompt = await readFile(sourcePromptPath, 'utf8');
const prefix = sourcePrompt.split('【director-constraints-v1｜')[0]
  .replace('台词文字以本提示词逐段原文为准', '台词文字仅用于逐字核对；如有任何冲突，以锁定原音频的实际内容为准')
  .replace('背部交叉或宽带区域', '实拍可见的连体宽背心式背片、下方弧形镂空和水平宽下围区域')
  .replace('背部交叉/宽带区域', '连体宽背心式背片、下方弧形镂空与水平宽下围区域')
  .replaceAll('实拍可见的实拍可见的', '实拍可见的');
const directorBlock = renderDirectorScreenConstraints(narration, capability, narration.capabilityManifestSha256);
const performanceBlock = renderEmotionPerformanceContinuityBlocks(narration);
const nextPrompt = `${prefix.trimEnd()}\n\n${directorBlock}\n\n${performanceBlock}\n`;
await writeFile(nextPromptPath, nextPrompt);
const narrationSha256 = createHash('sha256').update(await readFile(outputPath)).digest('hex');
await writeFile(nextPromptArtifactPath, `${JSON.stringify({
  id: 'prompt-segment-001-v6',
  type: 'seedance_prompt',
  segmentId: 'segment-001',
  revision: 6,
  status: 'draft',
  path: 'prompts/segment-001/source-prompt-v6.txt',
  narrationSourceId: narration.id,
  narrationSha256
}, null, 2)}\n`);
