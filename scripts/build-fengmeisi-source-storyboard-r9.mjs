#!/usr/bin/env node
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';

const projectRoot = resolve('projects/68718556-复刻丰美斯开头');
const sourceVideo = resolve(projectRoot, 'brief/reference/reference-video-001-18d3d4c6afca.mp4');
// r9 remains preserved as the rejected, left-half-cropped evidence.  This
// builder intentionally publishes a new revision instead of overwriting it.
const outputRoot = resolve(projectRoot, 'planning/source-storyboard-r10');
const sourcePanels = resolve(outputRoot, 'source-panels');
const linePanels = resolve(outputRoot, 'line-panels');
const reviewRoot = resolve('.lavish/丰美斯-原片动作故事板-r10');
const reviewImages = resolve(reviewRoot, 'images');
const font = '/System/Library/Fonts/PingFang.ttc';

const panels = [
  { id: 'P01', time: 2.25, range: '00.0–03.2 秒', shot: 'S01', title: '第一轮：肩带画线', action: '掀开右侧领口；画外手在肩带上缘与皮肤交界处落下短黑标线。', endpoint: '短黑标线、肩带上缘和皮肤同框，画笔离开。', focus: 'crop=360:620:155:125' },
  { id: 'P02', time: 5.2, range: '03.2–07.6 秒', shot: 'S02', title: '第一轮：站姿受力', action: '站姿连续摆臂并抬臂，让肩带经历完整牵拉。', endpoint: '抬臂结束、身体回稳后才允许切镜。', focus: 'crop=440:760:50:115' },
  { id: 'P03', time: 8.45, range: '07.6–09.8 秒', shot: 'S03', title: '第一轮：同位回查', action: '硬切回右肩近景，比较短黑标线与肩带、皮肤交界的位置。', endpoint: '参照位置清楚，才构成第一轮结论。', focus: 'crop=360:620:155:125' },
  { id: 'P04', time: 11.25, range: '09.8–16.2 秒', shot: 'S04', title: '第二轮：下围画线', action: '掀起上衣；白色贴片贴在下围下方，画笔沿贴片旁落下竖向黑线。', endpoint: '白色贴片、竖线、下围边缘和皮肤同时可读。', focus: 'crop=430:700:55:185' },
  { id: 'P05', time: 14.2, range: '09.8–16.2 秒', shot: 'S04', title: '第二轮：持拍起势', action: '放下上衣后手持羽毛球拍起势，准备以挥拍和转体施压。', endpoint: '球拍进入画面，黑线仍是唯一判断锚点。', focus: 'crop=440:760:50:115' },
  { id: 'P06', time: 16.45, range: '16.2–17.2 秒', shot: 'S05', title: '第二轮：第一次硬切续压', action: '原片硬切到新的挥拍构图；压力动作不断。', endpoint: '切镜只改变机位，不改变“先受力、后回查”的因果。', focus: 'crop=440:760:50:115' },
  { id: 'P07', time: 17.4, range: '17.2–18.1 秒', shot: 'S06', title: '第二轮：第二次硬切续压', action: '原片再次硬切，主角继续持拍完成抬臂和转体。', endpoint: '受力尚未结束，不能提前展示结论。', focus: 'crop=440:760:50:115' },
  { id: 'P08', time: 19.35, range: '18.1–22.6 秒', shot: 'S07', title: '第二轮：受力峰值', action: '挥拍、抬臂、转体进入压力峰值，再回稳。', endpoint: '完整压力结束后，才允许回到下围参照。', focus: 'crop=440:760:50:115' },
  { id: 'P09', time: 21.4, range: '20.7–22.6 秒', shot: 'S07', title: '第二轮：下围回查', action: '画面回到下围近景，直接比较白色贴片旁的竖线与下围边缘。', endpoint: '竖线未偏移，第二轮证明才成立。', focus: 'crop=430:700:55:185' },
  { id: 'P10', time: 23.45, range: '22.6–24.7 秒', shot: 'S08', title: '第三轮：坐姿检查起点', action: '切到场边座椅，主角露出下围并进入坐姿测试构图。', endpoint: '下围边缘与坐姿关系清楚，尚未做后靠受力。', focus: 'crop=430:720:55:145' },
  { id: 'P11', time: 27.15, range: '24.7–28.9 秒', shot: 'S08', title: '第三轮：坐姿受力', action: '双臂前伸、躯干后靠椅背，再回到坐姿，让下围经历坐姿压力。', endpoint: '回坐完成后才允许进行最终回查。', focus: 'crop=440:780:50:95' },
  { id: 'P12', time: 30.65, range: '28.9–31.0 秒', shot: 'S08', title: '第三轮：回查进入', action: '回坐后再次掀起上衣，开始检查下围位置。', endpoint: '本次只裁到 31 秒；回查已开始，但完整结论不在本段伪造。', focus: 'crop=430:720:55:145' }
];

function runFfmpeg(args) {
  execFileSync('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', ...args], { stdio: 'inherit' });
}

function removeAppleDouble(root) {
  execFileSync('find', [root, '-name', '._*', '-type', 'f', '-delete'], { stdio: 'inherit' });
}

function lineFilter(focus) {
  return [
    focus,
    'gblur=sigma=1.2',
    'format=gray',
    'edgedetect=low=0.10:high=0.26',
    'negate',
    'eq=contrast=1.80:brightness=0.13',
    'scale=540:850:force_original_aspect_ratio=decrease:flags=lanczos',
    'pad=540:960:(ow-iw)/2:(oh-ih)/2:color=white'
  ].join(',');
}

function sourceFilter() {
  return 'scale=540:960:force_original_aspect_ratio=decrease:flags=lanczos,pad=540:960:(ow-iw)/2:(oh-ih)/2:color=white';
}

rmSync(outputRoot, { recursive: true, force: true });
mkdirSync(sourcePanels, { recursive: true });
mkdirSync(linePanels, { recursive: true });

for (const panel of panels) {
  const base = `${panel.id}-${String(panel.time).replace('.', '_')}`;
  const sourcePath = resolve(sourcePanels, `${base}.jpg`);
  const linePath = resolve(linePanels, `${base}.png`);
  runFfmpeg(['-ss', panel.time.toFixed(2), '-i', sourceVideo, '-frames:v', '1', '-vf', sourceFilter(), sourcePath]);
  runFfmpeg(['-i', sourcePath, '-frames:v', '1', '-vf', lineFilter(panel.focus), linePath]);
  panel.sourceFile = `source-panels/${base}.jpg`;
  panel.lineFile = `line-panels/${base}.png`;
}

const manifest = {
  version: 'r10',
  sourceVideo: 'brief/reference/reference-video-001-18d3d4c6afca.mp4',
  lockedDurationSeconds: 31,
  purpose: '原片动作与切镜控制证据，不作为视频生成的视觉风格输入',
  panels
};
writeFileSync(resolve(outputRoot, 'storyboard-manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);

rmSync(reviewRoot, { recursive: true, force: true });
mkdirSync(reviewImages, { recursive: true });
cpSync(sourcePanels, resolve(reviewImages, 'source-panels'), { recursive: true });
cpSync(linePanels, resolve(reviewImages, 'line-panels'), { recursive: true });

const cards = panels.map((panel) => `
  <article class="panel" data-panel="${panel.id}">
    <div class="panel-meta"><span>${panel.id}</span><span>${panel.range}</span></div>
    <div class="image-wrap">
      <img class="line-image" src="images/${panel.lineFile}" alt="${panel.title}黑白线稿" />
      <img class="source-image" src="images/${panel.sourceFile}" alt="${panel.title}原片画面" />
    </div>
    <div class="panel-copy">
      <p class="shot">${panel.shot} · ${panel.title}</p>
      <p>${panel.action}</p>
      <p class="endpoint">动作终点：${panel.endpoint}</p>
    </div>
  </article>`).join('\n');

const html = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>复刻丰美斯开头｜原片动作故事板</title>
  <style>
    :root { --canvas:#f5f5f7; --surface:rgba(255,255,255,.78); --ink:#1d1d1f; --body:#424245; --muted:#6e6e73; --accent:#0071e3; --hair:rgba(29,29,31,.09); --radius:24px; font-family:-apple-system,BlinkMacSystemFont,'SF Pro Display','PingFang SC',sans-serif; color:var(--ink); background:var(--canvas); }
    * { box-sizing:border-box; }
    body { margin:0; background:radial-gradient(circle at 75% 2%,rgba(138,181,255,.17),transparent 25%),var(--canvas); color:var(--ink); }
    main { margin:0 auto; max-width:1520px; padding:52px 32px 76px; }
    .eyebrow { color:var(--muted); font-size:12px; font-weight:600; letter-spacing:.08em; margin:0 0 13px; }
    h1 { font-size:clamp(34px,5vw,64px); letter-spacing:-.06em; line-height:1; margin:0; }
    .lede { color:var(--body); font-size:18px; line-height:1.7; margin:24px 0 0; max-width:840px; }
    .summary { align-items:center; background:var(--surface); border:1px solid rgba(255,255,255,.9); border-radius:var(--radius); box-shadow:inset 0 0 0 1px var(--hair),0 16px 46px rgba(29,29,31,.05); display:flex; flex-wrap:wrap; gap:16px 26px; margin:32px 0 38px; padding:18px 22px; }
    .summary strong { font-size:15px; } .summary span { color:var(--muted); font-size:13px; }
    .switcher { align-items:center; display:flex; gap:10px; margin-left:auto; }
    button { background:rgba(255,255,255,.82); border:1px solid var(--hair); border-radius:999px; color:var(--ink); cursor:pointer; font:600 14px inherit; padding:11px 18px; }
    button.active { background:var(--ink); border-color:var(--ink); color:#fff; }
    .legend { color:var(--muted); display:grid; font-size:13px; gap:7px; line-height:1.55; margin:0 0 22px; }
    .legend b { color:var(--ink); }
    .grid { display:grid; gap:18px; grid-template-columns:repeat(3,minmax(0,1fr)); }
    .panel { background:var(--surface); border:1px solid rgba(255,255,255,.92); border-radius:22px; box-shadow:inset 0 0 0 1px var(--hair),0 12px 34px rgba(29,29,31,.05); overflow:hidden; }
    .panel-meta { color:var(--muted); display:flex; font-size:12px; font-weight:600; justify-content:space-between; letter-spacing:.02em; padding:13px 15px 11px; }
    .panel-meta span:first-child { color:var(--accent); }
    .image-wrap { aspect-ratio:9 / 16; background:#fff; overflow:hidden; position:relative; }
    img { display:block; height:100%; object-fit:cover; width:100%; }
    .source-image { display:none; position:absolute; inset:0; }
    .panel-copy { border-top:1px solid var(--hair); min-height:142px; padding:14px 15px 16px; }
    .panel-copy p { color:var(--body); font-size:13px; line-height:1.5; margin:0; }
    .panel-copy .shot { color:var(--ink); font-size:15px; font-weight:700; margin-bottom:7px; }
    .panel-copy .endpoint { color:var(--muted); font-size:12px; margin-top:8px; }
    body.source-mode .source-image { display:block; } body.source-mode .line-image { visibility:hidden; }
    .notice { background:linear-gradient(145deg,#101011,#28282d); border-radius:var(--radius); color:#fff; margin-top:34px; padding:24px; }
    .notice p { color:rgba(255,255,255,.72); line-height:1.65; margin:7px 0 0; max-width:880px; }
    @media (max-width:900px) { main { padding:28px 16px 52px; } .grid { grid-template-columns:repeat(2,minmax(0,1fr)); } .switcher { margin-left:0; } }
    @media (max-width:560px) { .grid { grid-template-columns:1fr; } h1 { font-size:40px; } }
  </style>
</head>
<body>
  <main>
    <p class="eyebrow">复刻丰美斯开头 · 原片动作控制</p>
    <h1>原片动作故事板</h1>
    <p class="lede">把前 31 秒拆成 12 格：每格对应原片真实时段、动作终点和切镜逻辑。三轮测试都遵循同一因果：<strong>先画基准线 → 完成受力动作 → 切回同一交界线复核</strong>；第三轮的完整回查在本段 31 秒裁切之外，不作伪造补全。</p>
    <section class="summary">
      <div><strong>12 格</strong><br><span>覆盖 00.0–31.0 秒</span></div>
      <div><strong>9 个原片镜头</strong><br><span>每个镜头至少对应一格</span></div>
      <div><strong>3 轮验证</strong><br><span>基准、受力、回查</span></div>
      <div class="switcher" aria-label="故事板显示方式"><button id="lineButton" class="active">黑白线稿</button><button id="sourceButton">原片分镜</button></div>
    </section>
    <p class="legend"><b>阅读方式：</b>从左至右、从上至下。线稿用于确认人物位置、画笔基准线、受力动作与硬切点；原片分镜用于核对事实。画面内的文字与背景不继承到成片。</p>
    <section class="grid">${cards}</section>
    <section class="notice"><strong>这不是视频生成素材</strong><p>该故事板只作为动作顺序、节拍和切镜的控制依据。后续视频仍只绑定深度视频、首帧、产品图和原视频音频；不会把黑白线稿的风格带入最终画面。</p></section>
  </main>
  <script>
    const lineButton = document.querySelector('#lineButton');
    const sourceButton = document.querySelector('#sourceButton');
    function setMode(mode) { document.body.classList.toggle('source-mode', mode === 'source'); lineButton.classList.toggle('active', mode === 'line'); sourceButton.classList.toggle('active', mode === 'source'); }
    lineButton.addEventListener('click', () => setMode('line'));
    sourceButton.addEventListener('click', () => setMode('source'));
  </script>
</body>
</html>\n`;

writeFileSync(resolve(reviewRoot, 'index.html'), html);
removeAppleDouble(outputRoot);
removeAppleDouble(reviewRoot);
console.log(JSON.stringify({ outputRoot, reviewRoot, panelCount: panels.length }, null, 2));
