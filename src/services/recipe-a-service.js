import { mkdir, readFile, writeFile, access } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { planSegments, pickKeyframes, fillTemplate, frameName, RECIPE_A_LIMITS } from '../domain/recipe-a-plan.js';
import * as defaultMedia from '../adapters/recipe-a-media.js';
import { VIDEO_DEFAULT_MODEL, VIDEO_DEFAULT_RESOLUTION } from '../config/defaults.js';

const TEMPLATE_DIR = fileURLToPath(new URL('../../templates/recipe-a/', import.meta.url));
const ACCEPTANCE_TEMPLATE = fileURLToPath(new URL('../../templates/acceptance-card.md', import.meta.url));

async function sha16(path) {
  return createHash('sha256').update(await readFile(path)).digest('hex').slice(0, 16);
}
const exists = path => access(path).then(() => true, () => false);
const seconds = value => `${value.toFixed(2)}秒`;

/**
 * Step 1 of Recipe A (free, local): split the source, pull key frames and per-segment mp3 audio,
 * and write prompt skeletons + acceptance cards. Nothing is uploaded or generated.
 */
export async function planRecipeA({ projectRoot, source, id, framesPerSegment = RECIPE_A_LIMITS.framesPerSegment, maxSeconds = RECIPE_A_LIMITS.maxSeconds, media = defaultMedia }) {
  if (!/^[A-Za-z0-9_-]+$/.test(id ?? '')) throw new Error('--id must be letters, digits, - or _ (e.g. src08)');
  const root = resolve(projectRoot);
  const sourcePath = resolve(source);
  const outDir = join(root, 'work', id, 'recipe-a');
  if (await exists(join(outDir, 'plan.json'))) throw new Error(`plan already exists: ${join(outDir, 'plan.json')} (use a new --id; existing work is never overwritten)`);
  for (const sub of ['cuts', 'audio', 'frames', 'prompts', 'swapped']) await mkdir(join(outDir, sub), { recursive: true });

  const info = await media.probe(sourcePath);
  const cuts = await media.detectCuts(sourcePath);
  const silences = info.hasAudio ? await media.detectSilences(sourcePath) : [];
  const segments = planSegments({ duration: info.duration, cuts, silences, maxSeconds });
  const editTemplate = await readFile(join(TEMPLATE_DIR, 'image-edit.txt'), 'utf8');
  const videoTemplate = await readFile(join(TEMPLATE_DIR, 'video-prompt.txt'), 'utf8');
  const acceptance = await readFile(ACCEPTANCE_TEMPLATE, 'utf8');
  const rel = path => relative(root, path).replaceAll('\\', '/');

  const planned = [];
  for (const segment of segments) {
    const tag = `seg${String(segment.index).padStart(2, '0')}`;
    const cutPath = join(outDir, 'cuts', `${tag}-src.mp4`);
    await media.cutSegment(sourcePath, segment.start, segment.duration, cutPath);
    let audio = null;
    if (info.hasAudio) {
      const audioPath = join(outDir, 'audio', `${tag}-原声.mp3`);
      await media.cutAudioMp3(sourcePath, segment.start, segment.duration, audioPath);
      audio = { path: rel(audioPath), sha256: await sha16(audioPath), nodeName: `原声-${id}-第${segment.index}段` };
    }
    const keyframes = [];
    for (const { time, isShotStart } of pickKeyframes(segment, { maxFrames: framesPerSegment })) {
      const name = frameName(segment.index, time);
      const framePath = join(outDir, 'frames', `${name}.jpg`);
      await media.grabFrame(sourcePath, segment.start + time, framePath);
      const nodeName = `原帧-${id}-第${segment.index}段-${time.toFixed(2)}s`;
      const promptPath = join(outDir, 'prompts', `${name}.edit.txt`);
      await writeFile(promptPath, fillTemplate(editTemplate, { FRAME_NODE: nodeName, SEG: segment.index, T: time.toFixed(2) }));
      keyframes.push({
        time, sourceTime: Math.round((segment.start + time) * 100) / 100, isShotStart,
        frame: rel(framePath), sha256: await sha16(framePath), nodeName,
        editPrompt: rel(promptPath),
        swappedExpected: rel(join(outDir, 'swapped', `${name}.png`)), swappedNodeName: `分镜-${id}-第${segment.index}段-${time.toFixed(2)}s`
      });
    }
    const sheetPath = join(outDir, 'frames', `${tag}-原帧板.jpg`);
    await media.composeGrid([keyframes.map(k => join(root, k.frame))], sheetPath);
    const shotTimes = [0, ...segment.cuts];
    const timeline = shotTimes.map((start, i) => `${seconds(start)}到${seconds(shotTimes[i + 1] ?? segment.duration)}：${shotTimes.length > 1 ? `镜头${i + 1}。` : ''}【照原片写这一段的动作】`).join('\n');
    const videoPromptPath = join(outDir, 'prompts', `${tag}.video.txt`);
    await writeFile(videoPromptPath, fillTemplate(videoTemplate, {
      DURATION: Math.round(segment.duration),
      SHOTS_LINE: segment.cuts.length ? `共${segment.cuts.length + 1}个镜头，在${segment.cuts.map(seconds).join('、')}处硬切。` : '一镜到底。',
      FRAME_NODES: keyframes.map(k => `{{Node "${k.swappedNodeName}"}}`).join('、'),
      FRAME_TIMES: keyframes.map(k => seconds(k.time)).join('、'),
      AUDIO_NODE: audio?.nodeName ?? '【本段没有原声】',
      TIMELINE: timeline
    }));
    const cardPath = join(outDir, `验收卡-${tag}.md`);
    await writeFile(cardPath, acceptance.replace('<项目> <段名> <版本>', `${id} 第${segment.index}段 v1`));
    planned.push({
      ...segment, cut: rel(cutPath), cutSha256: await sha16(cutPath), audio, keyframes,
      sourceFrameSheet: rel(sheetPath), videoPrompt: rel(videoPromptPath), acceptanceCard: rel(cardPath),
      settings: { model: VIDEO_DEFAULT_MODEL, modeType: 'mixed2video', ratio: '9:16', resolution: VIDEO_DEFAULT_RESOLUTION, sound: 'on', count: 1, duration: Math.min(15, Math.max(4, Math.round(segment.duration))) }
    });
  }

  const plan = {
    kind: 'recipe_a_plan', version: 1, id,
    source: { path: rel(sourcePath), sha256: await sha16(sourcePath), ...info },
    detected: { cuts: cuts.map(t => Math.round(t * 100) / 100), silences },
    segments: planned,
    totals: { segments: planned.length, keyframes: planned.reduce((n, s) => n + s.keyframes.length, 0), maxVideoGenerations: planned.length },
    nextSteps: [
      '1. 上传 frames/ 下的原帧（节点名用 keyframes[].nodeName），以及人物板、产品三视图、背景图。',
      '2. 填好 prompts/*.edit.txt 里的【】，对每张原帧做图片编辑（换人物、背景、产品），结果存到 swapped/（文件名见 keyframes[].swappedExpected）。',
      '3. 运行 recipe-a board 生成效果图板，给用户看，等用户点头。',
      '4. 上传 audio/ 下的原声 mp3 和换好的分镜图，填好 prompts/segNN.video.txt 建视频节点；读回后跑 libtv-preflight。',
      '5. 展示全部节点的生成包，取得授权（逐段或整条片一次）后提交；每段出片先对照原片和验收卡。'
    ],
    note: 'Local planning only. Nothing was uploaded, generated or authorized.'
  };
  await writeFile(join(outDir, 'plan.json'), `${JSON.stringify(plan, null, 2)}\n`);
  return { ...plan, planPath: rel(join(outDir, 'plan.json')) };
}

/** Step 3: effect board — top row original key frames, bottom row swapped ones (black = not made yet). */
export async function boardRecipeA({ projectRoot, id, segment, media = defaultMedia }) {
  const root = resolve(projectRoot);
  const outDir = join(root, 'work', id, 'recipe-a');
  const plan = JSON.parse(await readFile(join(outDir, 'plan.json'), 'utf8'));
  const wanted = segment === undefined ? plan.segments : plan.segments.filter(s => s.index === Number(segment));
  if (wanted.length === 0) throw new Error(`segment ${segment} not in plan`);
  const boards = [];
  for (const seg of wanted) {
    const originals = seg.keyframes.map(k => join(root, k.frame));
    const swapped = [];
    const missing = [];
    for (const k of seg.keyframes) {
      const path = join(root, k.swappedExpected);
      if (await exists(path)) swapped.push(path); else { swapped.push(null); missing.push(k.swappedExpected); }
    }
    const boardPath = join(outDir, `效果图板-seg${String(seg.index).padStart(2, '0')}.jpg`);
    await media.composeGrid([originals, swapped], boardPath);
    boards.push({ segment: seg.index, board: relative(root, boardPath).replaceAll('\\', '/'), frames: seg.keyframes.length, missing, ready: missing.length === 0 });
  }
  return { kind: 'recipe_a_board', id, layout: '上排原帧，下排换好的分镜；黑格表示还没做', ready: boards.every(b => b.ready), boards };
}
