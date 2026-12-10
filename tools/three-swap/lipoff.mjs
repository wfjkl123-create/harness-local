// node lipoff.mjs <成片> <原片> <起秒> <止秒> [宽x高，默认 480x854]
// 脸下半部运动曲线互相关：成片画面相对原片晚几帧（正=滞后）。原片先缩放到成片尺寸再比。
import { execFileSync } from 'node:child_process';
const [f, o, a, b, size = '480x854'] = process.argv.slice(2);
const [W, H] = size.split('x');
const mot = (file, sc) => { const bb = execFileSync('ffmpeg', ['-v', 'error', '-ss', '' + (+a - 0.3), '-to', '' + (+b + 0.3), '-i', file, '-vf', `${sc}fps=30,crop=iw*0.5:ih*0.14:iw*0.25:ih*0.16,scale=48:24,format=gray`, '-f', 'rawvideo', '-'], { maxBuffer: 1e9 }); const S = 48 * 24, N = bb.length / S, m = []; for (let i = 1; i < N; i++) { let d = 0; for (let j = 0; j < S; j++) d += Math.abs(bb[i * S + j] - bb[(i - 1) * S + j]); m.push(d / S); } return m; };
const F = mot(f, ''), O = mot(o, `scale=${W}:${H},`);
let best = [-9, 0];
for (let k = -8; k <= 8; k++) { let sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0, n = 0; for (let i = 9; i < F.length - 9; i++) { const x = F[i], y = O[i - k]; if (y === undefined) continue; sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y; n++; } const r = (n * sxy - sx * sy) / Math.sqrt((n * sxx - sx * sx) * (n * syy - sy * sy)); if (r > best[0]) best = [r, k]; }
console.log(`${a}-${b} 画面相对原片 ${best[1]} 帧 r=${best[0].toFixed(2)}`);
