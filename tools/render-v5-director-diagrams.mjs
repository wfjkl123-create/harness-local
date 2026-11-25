import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';

const root = resolve(process.argv[2] ?? 'projects/marketing48-shapewear-remake-001');

const palette = {
  bride: '#617B8A', pink: '#D98A9D', elder: '#9B7B55', white: '#778C67',
  door: '#342C2A', warm: '#D9A255', paper: '#F4F0E7', ink: '#262421', line: '#7D756A', blue: '#4D7187'
};

const units = [
  ['u01', '00–10 秒｜入口拒绝', '婚礼入口 / 阴天', ['A 0–3s：女主完整偏丰满轮廓抵达，非孕态。', 'B 3–6s：粉西装看见整体礼服线条，后退半步。', 'C 6–10s：女主压住大收纳袋提手，把解释咽回。'], ['bride', 'pink'], '门框始终隔开两人；先女主，后施压者，再女主反应。'],
  ['u02', '10–20 秒｜钱与脸面', '入口门柱 / 宾客虚焦', ['A 10–13s：母亲拉住粉西装，压低声线施压。', 'B 13–17s：女主隔门柱，只听见语气而非交易。', 'C 17–20s：白衬衫在后景看到她被排除。'], ['elder', 'pink', 'bride', 'white'], '门柱遮挡知情权；女主不得听清替代安排。'],
  ['u03', '20–30 秒｜被打断的发声', '入口内侧', ['A 20–23s：白衬衫向前半步，说别把她晾着。', 'B 23–26s：母亲横向抬手，截断他的话。', 'C 26–30s：女主看见他收回半步，首次留意他。'], ['white', 'elder', 'bride'], '发言者→打断者→女主见证；没有推搡。'],
  ['u04', '30–40 秒｜替代压力', '侧廊 / 门柱远隔', ['A 30–34s：粉西装逼近白衬衫，以出身刺他。', 'B 34–37s：母亲与粉西装把他夹在内侧。', 'C 37–40s：女主隔门柱只看见冲突，听不清内容。'], ['pink', 'elder', 'white', 'bride'], '观众看懂压力；女主只能看见羞辱与困惑。'],
  ['u05', '40–50 秒｜债务边界', '侧廊', ['A 40–43s：母亲以养育债逼白衬衫承担。', 'B 43–47s：他吞下委屈，目光从母子移开。', 'C 47–50s：他离开母子站位，决定不转嫁伤害。'], ['elder', 'white'], '先被迫，后选择；不拍成英雄登场。'],
  ['u06', '50–60 秒｜平视说明', '入口外缘', ['A 50–53s：白衬衫走近，在一臂距离停住。', 'B 53–57s：他坦白自己也被推入局面。', 'C 57–60s：女主看着他判断，尚未放下防备。'], ['white', 'bride'], '同一眼线高度；他说话后必须给女主完整反应。'],
  ['u07', '60–70 秒｜确认安全', '入口侧静区', ['A 60–63s：女主先问：你会不会也嫌弃我？', 'B 63–66s：白衬衫短答：我不把伤害传给你。', 'C 66–70s：女主呼吸松开一点，不立刻微笑。'], ['bride', 'white'], '提问者→回应者→提问者反应；保留停顿。'],
  ['u08', '70–80 秒｜她自己离开', '入口到休息室方向', ['A 70–74s：共同伤口被说出，白衬衫停在原地。', 'B 74–77s：女主的防御松下来，重新握好提袋。', 'C 77–80s：她自己转身走向私密休息室。'], ['bride', 'white'], '决定属于女主；本段不塞入身后讥讽。'],
  ['u09', '80–90 秒｜跨门与安静', '休息室门口', ['A 80–83s：身后只留一句短促讥讽，女主不回头。', 'B 83–86s：她跨过深色房门，门声切断户外。', 'C 86–90s：暖色镜前，她卸下外搭并稳定呼吸。'], ['bride', 'pink'], '户外冷压迫 → 室内暖可控；身形仍是整体偏丰满。'],
  ['u10', '90–100 秒｜产品进入动作', '私密梳妆台 / 大收纳袋', ['A 90–93s：女主在镜前完成内在决定。', 'B 93–97s：从可容纳包装的大婚纱收纳袋取出产品。', 'C 97–100s：辨认高腰方向，走向象牙折屏。'], ['bride'], '只出现真实包装、腰头与材质；不展示穿后结果。'],
  ['u11', '100–106 秒｜首次使用开始', '折屏前 / 暖色私密区', ['A 100–102s：包装留在梳妆台，女主拿未穿的产品。', 'B 102–105s：她展开腰头，走入折屏遮挡区。', 'C 105–106s：开始整理动作，切黑。'], ['bride'], '产品不可能同时在台面与已穿着；终止于开始，不回婚礼。']
];

const roleLabel = { bride: '女主', pink: '粉西装', elder: '母亲', white: '白衬衫' };
const esc = (value) => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

function roleCircle(role, x, y, scale = 1) {
  const color = palette[role];
  return `<g><circle cx="${x}" cy="${y}" r="${34 * scale}" fill="${color}"/><circle cx="${x}" cy="${y - 39 * scale}" r="${21 * scale}" fill="${color}"/><text x="${x}" y="${y + 7 * scale}" text-anchor="middle" class="role">${roleLabel[role]}</text></g>`;
}

function multiline(value, x, y, width, className = 'detail') {
  const words = value.split(''); let line = ''; const lines = [];
  for (const word of words) { line += word; if (line.length >= width) { lines.push(line); line = ''; } }
  if (line) lines.push(line);
  return lines.map((line, index) => `<text x="${x}" y="${y + index * 27}" class="${className}">${esc(line)}</text>`).join('');
}

function panelScene(roles, index) {
  const positions = [[148, 260], [272, 280], [210, 350], [330, 345]];
  const chosen = roles.slice(0, 4);
  return `<rect x="40" y="110" width="420" height="530" rx="20" fill="#EAE3D5" stroke="#C9BFAE"/>` +
    `<rect x="72" y="160" width="126" height="300" rx="10" fill="${palette.door}"/><rect x="208" y="160" width="210" height="28" fill="${palette.warm}" opacity=".65"/><path d="M220 520 H418" stroke="${palette.line}" stroke-width="10"/>` +
    chosen.map((role, roleIndex) => roleCircle(role, positions[(roleIndex + index) % positions.length][0], positions[(roleIndex + index) % positions.length][1], 0.65)).join('') +
    `<path d="M90 570 H408" stroke="#AAA092" stroke-width="3" stroke-dasharray="9 9"/>`;
}

function storyboard(id, title, location, beats, roles, rule) {
  const parts = beats.map((beat, index) => {
    const x = 60 + index * 510;
    return `<g transform="translate(${x} 0)">${panelScene(roles, index)}${multiline(beat, 40, 690, 17)}<text x="40" y="820" class="micro">切点：${esc(index === 2 ? '进入下一生成单元' : '情绪/反应落稳后切') }</text></g>`;
  }).join('');
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900" viewBox="0 0 1600 900">
<style>.title{font:700 36px 'PingFang SC',sans-serif;fill:${palette.ink}}.sub{font:500 20px 'PingFang SC',sans-serif;fill:${palette.line}}.detail{font:600 22px 'PingFang SC',sans-serif;fill:${palette.ink}}.micro{font:500 16px 'PingFang SC',sans-serif;fill:${palette.line}}.role{font:600 13px 'PingFang SC',sans-serif;fill:white}</style>
<rect width="1600" height="900" fill="${palette.paper}"/><text x="60" y="58" class="title">${esc(title)}｜导演分镜控制图</text><text x="60" y="90" class="sub">${esc(location)}　•　谁说话给谁镜头；谁受伤给谁反应；不使用建模/假模/深度控制</text>
${parts}<rect x="60" y="858" width="1480" height="1" fill="#C9BFAE"/><text x="60" y="886" class="micro">连续性硬约束：${esc(rule)}</text>
</svg>`;
}

function axis(id, title, location, roles, rule) {
  const active = roles.slice(0, 4);
  const points = [[420, 290], [850, 285], [620, 540], [1080, 520]];
  const people = active.map((role, index) => roleCircle(role, points[index][0], points[index][1], 1.1)).join('');
  const cameraX = [220, 1280, 750];
  const cameras = cameraX.map((x, index) => `<g><rect x="${x - 34}" y="700" width="68" height="35" rx="8" fill="${palette.blue}"/><path d="M${x - 55} 718 H${x + 55}" stroke="${palette.blue}" stroke-width="8"/><text x="${x}" y="765" text-anchor="middle" class="micro">C${index + 1}</text></g>`).join('');
  const eyes = active.length > 1 ? `<path d="M450 245 C580 160 720 160 820 245" fill="none" stroke="#C86F6F" stroke-width="5" stroke-dasharray="10 10"/><text x="635" y="165" text-anchor="middle" class="micro">主对白眼线</text>` : `<path d="M420 245 C540 185 670 185 750 245" fill="none" stroke="#C86F6F" stroke-width="5" stroke-dasharray="10 10"/><text x="585" y="170" text-anchor="middle" class="micro">镜 / 折屏方向</text>`;
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900" viewBox="0 0 1600 900">
<style>.title{font:700 36px 'PingFang SC',sans-serif;fill:${palette.ink}}.sub{font:500 20px 'PingFang SC',sans-serif;fill:${palette.line}}.detail{font:600 22px 'PingFang SC',sans-serif;fill:${palette.ink}}.micro{font:500 18px 'PingFang SC',sans-serif;fill:${palette.line}}.role{font:600 16px 'PingFang SC',sans-serif;fill:white}</style>
<rect width="1600" height="900" fill="${palette.paper}"/><text x="60" y="58" class="title">${esc(title)}｜对白轴线与机位控制图</text><text x="60" y="90" class="sub">${esc(location)}　•　俯视导演示意，不是人物建模或假模资产</text>
<rect x="130" y="125" width="1340" height="520" rx="28" fill="#E9E2D4" stroke="#C9BFAE" stroke-width="3"/><rect x="170" y="185" width="120" height="330" rx="10" fill="${palette.door}"/><text x="230" y="550" text-anchor="middle" class="micro">门 / 柱</text><rect x="1220" y="180" width="150" height="110" rx="8" fill="#E4D1A3"/><text x="1295" y="245" text-anchor="middle" class="micro">暖光锚点</text>
${eyes}${people}${cameras}<path d="M220 682 L420 420 M1280 682 L850 410 M750 682 L620 620" stroke="${palette.blue}" stroke-width="4" stroke-dasharray="10 12"/>
<text x="150" y="820" class="detail">轴线与结束状态：${esc(rule)}</text><text x="150" y="855" class="micro">剪辑顺序固定：说话者 → 被触发者 → 对方反应；任何越轴必须以门框/移镜重新建立。</text>
</svg>`;
}

for (const [id, title, location, beats, roles, rule] of units) {
  const index = Number(id.slice(1));
  const storyPath = `assets/segments/v5-${id}/${id}-storyboard-v5.svg`;
  await mkdir(dirname(resolve(root, storyPath)), { recursive: true });
  await writeFile(resolve(root, storyPath), storyboard(id, title, location, beats, roles, rule));
  if (index <= 8) {
    const axisPath = `assets/segments/v5-${id}/${id}-dialogue-axis-v5.svg`;
    await writeFile(resolve(root, axisPath), axis(id, title, location, roles, rule));
  }
}
console.log(JSON.stringify({ root, storyboards: 11, dialogueAxes: 8, method: 'deterministic_svg_director_diagrams_v1' }));
