// node splice.mjs <项目目录> <plan.json>
// 按原片时间轴把生成片段和原片段拼成成片，再出左原片右成片的对比视频。
//
// plan.json：
// {
//   "src": "assets/source/原片-1080.mp4",   原片（对比视频左边，也是 pieces 不给 file 时的来源）
//   "out": "work/final/<名>-成片.mp4", "cmp": "work/final/<名>-对比.mp4",
//   "size": "480x854", "fps": 30,           成片尺寸和帧率，默认如左
//   "denoise": true,                         默认对整片做轻度降噪（nlmeans）
//   "stickers": "work/stickers.json",        可选：把原片静止贴图原样叠回；文件格式见 README
//   "pieces": [ { "a": 起秒, "b": 止秒, "file": 生成片, "off": 从生成片第几秒取, "vend": 画面只用到生成片第几秒,
//                  "k": 画面最多拉长倍数, "endAt": 画面在原片第几秒结束, "hold": 原速播放、在原片这一秒停帧补足 } ]
// }
// 不给 file 的片段整段用原片（画面和声音），会写进 notes，交付说明里要注明。
// 生成片比原片短时：画面整体按比例拉长（末 0.5 秒单独算倍数对齐切点），或用 hold 停帧；
// 声音只用生成音轨，短出的部分用该生成片最后 50 毫秒的底噪循环淡出补齐，绝不补原片声音（规则：声音只在生成时完成）。
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

const [dir, planf] = process.argv.slice(2);
if (!dir || !planf) { console.error('用法：node splice.mjs <项目目录> <plan.json>'); process.exit(1); }
process.chdir(dir);
const P = JSON.parse(fs.readFileSync(planf, 'utf8'));
const [W, H] = (P.size || '480x854').split('x').map(Number);
const FPS = P.fps || 30;
const ff = (args) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args]);
const dur = (f) => +execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]).toString();
const norm = `scale=${W}:${H},fps=${FPS},setsar=1`;
const enc = ['-ac', '2', '-c:v', 'libx264', '-crf', '14', '-preset', 'fast', '-c:a', 'pcm_s16le'];

fs.mkdirSync('work/final/pieces', { recursive: true });
const list = [], notes = [];
P.pieces.forEach((p, i) => {
  const L = +(p.b - p.a).toFixed(4);
  const o = `work/final/pieces/p${String(i).padStart(2, '0')}.mkv`;
  if (!p.file) {
    ff(['-ss', '' + p.a, '-t', '' + L, '-i', P.src, '-vf', norm, '-af', 'aresample=48000', ...enc, o]);
    notes.push(`${p.a.toFixed(3)}–${p.b.toFixed(3)} 原片画面和声音`);
  } else {
    const off = p.off || 0;
    const g = dur(p.file) - off;
    const use = Math.min(g, L);                       // 声音能用多少秒
    const gap = +(L - use).toFixed(4);                // 声音要补多少秒
    const vuse = Math.min(p.vend ? p.vend - off : g, L);
    const Lv = p.endAt ? +(p.endAt - p.a).toFixed(4) : L;
    let vf;
    if (p.hold) {
      const hv = +(p.hold - p.a).toFixed(4);
      vf = `[0:v]split[x1][x2];[x1]trim=${off}:${off + hv},setpts=PTS-STARTPTS,tpad=stop_mode=clone:stop_duration=${(L - vuse).toFixed(4)}[va];[x2]trim=${off + hv}:${off + vuse},setpts=PTS-STARTPTS[vb];[va][vb]concat=n=2:v=1:a=0,${norm},tpad=stop_mode=clone:stop_duration=0.1,trim=0:${L}[v]`;
      if (L - vuse > 0.001) notes.push(`${p.a.toFixed(3)}–${p.b.toFixed(3)} ${p.file.split('/').pop()} 原速，在 ${p.hold} 秒停帧 ${(L - vuse).toFixed(3)} 秒`);
    } else {
      const k = p.k ? Math.min(p.k, L / vuse) : +(L / vuse).toFixed(5);
      const tb = +Math.min(0.5, vuse / 2).toFixed(4);
      const restIn = vuse - tb;
      const k2 = +((Lv - restIn * k) / tb).toFixed(5);
      vf = `[0:v]split[x1][x2];[x1]trim=${off}:${off + restIn},setpts=(PTS-STARTPTS)*${k}[va];[x2]trim=${off + restIn}:${off + vuse},setpts=(PTS-STARTPTS)*${k2}[vb];[va][vb]concat=n=2:v=1:a=0,${norm},tpad=stop_mode=clone:stop_duration=0.1,trim=0:${Lv}[v]`;
      if (k > 1.0005) notes.push(`${p.a.toFixed(3)}–${p.b.toFixed(3)} ${p.file.split('/').pop()} 画面取生成 ${vuse.toFixed(3)} 秒，拉长到 ${Lv.toFixed(3)} 秒（前段×${k.toFixed(4)}、末 ${tb} 秒×${k2}）`);
      if (k > 1.1) notes.push(`  注意：拉长超过 10%，动作会明显变慢，考虑改用 hold 或重切`);
    }
    let af = `[0:a]atrim=${off}:${off + use},asetpts=PTS-STARTPTS,aresample=48000[a0]`;
    if (p.endAt) af += `;[a0]apad,atrim=0:${Lv}[a]`;
    else if (gap > 0.001) {
      af += `;[0:a]atrim=${off + use - 0.05}:${off + use},asetpts=PTS-STARTPTS,aresample=48000,aloop=loop=-1:size=2400,atrim=0:${gap},afade=t=out:d=${gap}[a1];[a0][a1]concat=n=2:v=0:a=1[a]`;
      notes.push(`${(p.a + use).toFixed(3)}–${p.b.toFixed(3)} 声音用 ${p.file.split('/').pop()} 末尾底噪补 ${gap.toFixed(3)} 秒`);
    } else af += ';[a0]anull[a]';
    ff(['-i', p.file, '-filter_complex', `${vf};${af}`, '-map', '[v]', '-map', '[a]', ...enc, o]);
  }
  list.push(`file '${o.replace('work/final/', '')}'`);
});
fs.writeFileSync('work/final/list.txt', list.join('\n') + '\n');
ff(['-f', 'concat', '-safe', '0', '-i', 'work/final/list.txt', '-c', 'copy', 'work/final/raw.mkv']);

const inputs = ['-i', 'work/final/raw.mkv'];
let fc = `[0:v]${P.denoise === false ? 'null' : 'nlmeans=s=3:p=7:r=15'}[d0]`;
let last = 'd0';
if (P.stickers) {
  const sf = typeof P.stickers === 'string' ? P.stickers : 'work/stickers.json';
  const S = JSON.parse(fs.readFileSync(sf, 'utf8'));
  const k = W / (S.baseWidth || 1080);
  S.stickers.forEach((s, j) => {
    inputs.push('-i', s.png);
    fc += `;[${j + 1}]scale=${Math.round(s.w * k)}:${Math.round(s.h * k)}[s${j}];[${last}][s${j}]overlay=${Math.round(s.x * k)}:${Math.round(s.y * k)}:enable='between(n,${s.fromFrame},${s.toFrame})'[t${j}]`;
    last = `t${j}`;
  });
}
ff([...inputs, '-filter_complex', fc, '-map', `[${last}]`, '-map', '0:a', '-c:v', 'libx264', '-crf', '18', '-preset', 'medium', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', P.out]);
if (P.cmp) ff(['-i', P.src, '-i', P.out, '-filter_complex', `[0:v]${norm}[l];[1:v]setsar=1[r];[l][r]hstack=2[v]`, '-map', '[v]', '-map', '1:a', '-c:v', 'libx264', '-crf', '20', '-preset', 'fast', '-c:a', 'aac', '-shortest', P.cmp]);
console.log(JSON.stringify({ out: P.out, cmp: P.cmp, dur: dur(P.out), src: dur(P.src), notes }, null, 1));
