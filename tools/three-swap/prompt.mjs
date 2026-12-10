// 原片三换（HappyWan mixed2video，绑原片段+关键帧+产品卡）的提示词骨架。在项目的一次性脚本里 import 使用：
//   import { build } from '<仓库>/tools/three-swap/prompt.mjs';
//   build({ dir, seg:'S1', a:0, b:15.07, src:'原片-S1', keep, room, why, sum, kfs, cards, glob, camera, board, extra });
// 写出 <dir>/prompts/<seg>.src.txt，素材用 @@名@@ 占位，build.sh 再换成节点。返回字数。
// 逐句表演从 <dir>/work/transcript.json 取（film words / asr-whisper 的输出），时间换算成段内秒。
// 写之前仍要按规则调用 seedance2-prompt Skill（HappyWan 模型卡、replication 题材卡）；本文件只是把定好的写法固定下来。
// 产品描述放批次自己的 JSON（{"代号":"描述"}），用 loadProducts 读，不写死在这里。
import fs from 'node:fs';
export const f = (x) => (+(+x).toFixed(2)).toString();
export const loadProducts = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
export function lines(dir, a, b, why) {
  const j = JSON.parse(fs.readFileSync(dir + '/work/transcript.json', 'utf8'));
  return (j.segments || j).filter((x) => x.end > a + 0.05 && x.start < b - 0.05).map((x) =>
    `- ${f(Math.max(0, x.start - a))} 到 ${f(Math.min(b, x.end) - a)} 秒「${x.text.trim()}」：${why}，视线方向、表情和嘴型照原视频，语气、语速和停顿照原声，手上的动作照原视频。`);
}
export function build({ dir, seg, a, b, sum, src, keep, room, kfs, cards, glob, camera, board, why, extra }) {
  const o = ['【概要】', sum, '', '【参考素材绑定】',
    `@@${src}@@ 是要编辑的原视频：她的脸、发型、身材、首饰、${keep}、动作、手势、表情、${room}、机位、取景、镜头运动和每一处剪辑的时间都沿用原视频。人物说话时，直接使用 @@${src}@@ 的原始音轨，作为这一段唯一的声音和说话来源，逐字照原声，不改词、不重配、不增不减不重复，口型跟随原声。`,
    '换好后的画面参考：' + kfs.map(([k, t, d]) => `@@${k}@@（第 ${f(t)} 秒，${d}）`).join('；') + '。这些秒数上的内衣样子、颜色、花纹和位置和对应的图一致。',
    ...cards.map(([k, d]) => `@@${k}@@ 是${d}。`), '每款内衣的印花、颜色、杯型和肩带只按各自的产品图。', ...(extra || []), '',
    '【整体设定】', glob, '', '【分镜设计】', camera, ...board, '', '逐句表演', ...lines(dir, a, b, why)];
  fs.mkdirSync(`${dir}/prompts`, { recursive: true });
  fs.writeFileSync(`${dir}/prompts/${seg}.src.txt`, o.join('\n') + '\n');
  return o.join('\n').length;
}
