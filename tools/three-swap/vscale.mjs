// node vscale.mjs <生成.mp4> <原片切片.mp4> → 哪个时间缩放让生成画面的运动曲线最贴原片（1=只截短，>1=被压缩）
import {execFileSync} from 'node:child_process';
const mot=f=>{const b=execFileSync('ffmpeg',['-v','error','-i',f,'-vf','fps=30,scale=32:56,format=gray','-f','rawvideo','-'],{maxBuffer:1e9});const S=32*56,N=b.length/S,m=[];for(let i=1;i<N;i++){let d=0;for(let j=0;j<S;j++)d+=Math.abs(b[i*S+j]-b[(i-1)*S+j]);m.push(d/S);}return m;};
const g=mot(process.argv[2]),o=mot(process.argv[3]);let best=[-9,1];
for(let k=0.95;k<=1.12;k+=0.005){let sx=0,sy=0,sxx=0,syy=0,sxy=0,n=0;for(let i=0;i<g.length;i++){const j=Math.round(i*k);if(j>=o.length)break;const x=g[i],y=o[j];sx+=x;sy+=y;sxx+=x*x;syy+=y*y;sxy+=x*y;n++;}const r=(n*sxy-sx*sy)/Math.sqrt((n*sxx-sx*sx)*(n*syy-sy*sy));if(r>best[0])best=[r,k];}
console.log(process.argv[2].split('/').pop(),'best scale',best[1].toFixed(3),'r',best[0].toFixed(2),'expected-if-compressed',(o.length/g.length).toFixed(3));
