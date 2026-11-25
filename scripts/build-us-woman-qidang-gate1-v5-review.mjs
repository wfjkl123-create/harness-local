import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const projectId = 'us-woman-qidang-depth-remake-001';
const artifactId = 'creative-brief-v5';
const sha = 'b451238cd9ed26d638f13c9e50a620fb5511fbcbbb5131ebfff0541edc7f8046';
const briefPath = resolve(root, 'projects', projectId, 'planning/creative-briefs', `${artifactId}.json`);
const templatePath = resolve(root, 'templates/lavish-checkpoint/checkpoint-creative.html');
const outputPath = resolve(root, '.lavish/us-woman-qidang-doubao-seedance25-gate1-v5/index.html');

const brief = JSON.parse(await readFile(briefPath, 'utf8'));
const template = await readFile(templatePath, 'utf8');
const c = brief.creativeDecision.directorCreativeContract;
const esc = value => String(value ?? '')
  .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;').replaceAll("'", '&#39;');
const list = values => (values ?? []).map(item => `• ${typeof item === 'string' ? item : JSON.stringify(item)}`).join('<br>');
const replacements = {
  PROJECT_ID: projectId,
  CREATIVE_BRIEF_ID: artifactId,
  CREATIVE_BRIEF_SHA: sha,
  PURPOSE_AUDIENCE: `${c.projectIntent.purpose}<br><br>${c.projectIntent.audience}`,
  DESIRED_AUDIENCE_EFFECT: c.projectIntent.desiredAudienceEffect,
  RECOMMENDED_DIRECTION: `${c.recommendedDirection.logline}<br><br>${c.recommendedDirection.coreMeaning}`,
  RECOMMENDATION_RATIONALE: Object.values(c.recommendedDirection.recommendationRationale).join('<br>'),
  CHARACTER_FUNCTIONS: c.characters.map(x => `${x.dramaticFunction}<br>${x.visibleBehavior}`).join('<br><br>'),
  OPENING_PROMISE: `${c.recommendedDirection.openingDesign.firstFrame}<br>${c.recommendedDirection.openingDesign.trigger}`,
  CONFLICT_AND_TURN: `${c.recommendedDirection.centralConflict}<br><br>${c.recommendedDirection.coreTurn}`,
  ENDING_PAYOFF: c.recommendedDirection.endingPayoff,
  COMMERCIAL_FUNCTION_OR_NONCOMMERCIAL_RATIONALE: c.projectIntent.productDramaticFunction,
  EMOTION_RHYTHM: `${c.emotionAndRhythm.emotionCurve}<br>${c.emotionAndRhythm.rhythmStrategy}`,
  AUDIOVISUAL_STRATEGY: `${c.audiovisualStrategy.cameraMotive}<br>${c.audiovisualStrategy.editingStrategy}<br>${c.audiovisualStrategy.soundStrategy}`,
  CREATIVE_BOUNDARIES: `<b>保留</b><br>${list(c.creativeBoundaries.mustKeep)}<br><br><b>避免</b><br>${list(c.creativeBoundaries.mustAvoid)}`,
  ALTERNATIVES_CONSIDERED: list(c.alternativesConsidered.map(x => `${x.materialDifference}｜未选：${x.notSelectedReason}`)),
  REJECTED_PATTERNS: list(c.decisionLedger.rejectedPatterns.map(x => `${x.pattern}｜${x.reason}`)),
  DECISION_LEDGER: `<b>事实</b><br>${list(c.decisionLedger.confirmedFacts)}<br><br><b>锁定</b><br>${list(c.decisionLedger.lockedVariables)}`,
  UNCERTAINTY_LEDGER: list(c.uncertaintyLedger.map(x => `${x.variable}｜${x.disposition}｜${x.resolution}`)),
  TARGET_DURATION: brief.targetDurationSec,
  SEGMENTATION_STRATEGY: brief.creativeDecision.segmentationStrategy,
  SEGMENTATION_RATIONALE: brief.creativeDecision.segmentationRationale,
  ASSET_EXECUTION_MODE: brief.creativeDecision.assetExecutionMode,
  VIDEO_EXECUTION_MODE: brief.creativeDecision.videoExecutionMode,
  ASSET_PARALLEL_PLAN: list(brief.creativeDecision.parallelPlan),
  VIDEO_PARALLEL_PLAN: '两段按20秒动作中交接顺序生成；不并行冒险。',
  ESTIMATED_ASSETS: list(brief.creativeDecision.estimatedAssetCombination),
  CHANGE_IMPACT: `${brief.creativeDecision.revisionImpact.changeSummary}<br>${list(brief.creativeDecision.revisionImpact.requiredRework)}`
};

let html = template;
for (const [key, raw] of Object.entries(replacements)) {
  const value = ['PROJECT_ID', 'CREATIVE_BRIEF_ID', 'CREATIVE_BRIEF_SHA', 'TARGET_DURATION', 'SEGMENTATION_STRATEGY', 'ASSET_EXECUTION_MODE', 'VIDEO_EXECUTION_MODE'].includes(key)
    ? esc(raw)
    : String(raw);
  html = html.replaceAll(`{{${key}}}`, value);
}
await mkdir(dirname(outputPath), { recursive: true });
await writeFile(outputPath, html);
console.log(outputPath);
