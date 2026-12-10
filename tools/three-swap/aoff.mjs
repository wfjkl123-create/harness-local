// node aoff.mjs <生成.mp4> <原片切片.mp4>  → 生成音频相对原片的偏移（秒，正=生成晚）、末尾长度差、相关度
import {execFileSync} from 'node:child_process';
const pcm=f=>{const b=execFileSync('ffmpeg',['-v','error','-i',f,'-ac','1','-ar','8000','-f','s16le','-'],{maxBuffer:1e9});const a=new Int16Array(b.buffer,b.byteOffset,b.length/2);const e=[];for(let i=0;i+80<=a.length;i+=80){let s=0;for(let j=0;j<80;j++)s+=Math.abs(a[i+j]);e.push(s/80);}return e;}; // 10ms 包络
const g=pcm(process.argv[2]),o=pcm(process.argv[3]);
const norm=x=>{const m=x.reduce((p,c)=>p+c,0)/x.length;const d=x.map(v=>v-m);const s=Math.sqrt(d.reduce((p,c)=>p+c*c,0))||1;return d.map(v=>v/s);};
const G=norm(g),O=norm(o);let best=[-2,0];
for(let k=-30;k<=30;k++){let s=0;for(let i=0;i<G.length;i++){const j=i-k;if(j>=0&&j<O.length)s+=G[i]*O[j];}if(s>best[0])best=[s,k];}
console.log(process.argv[2].split('/').pop(),'offset',(best[1]/100).toFixed(2),'corr',best[0].toFixed(2),'len gen',(g.length/100).toFixed(2),'src',(o.length/100).toFixed(2));
