# autoblur.py <段.mp4> <出.mp4> [手工.json]：找脸→糊额头眉眼鼻子、嘴留清楚→核对拼图 <出>.jpg
# 手工.json：[[秒, 眼中x, 眼中y, 嘴x, 嘴y], ...]（270 宽坐标），覆盖该秒 ±0.6 秒的自动结果
import sys,json,os,subprocess,numpy as np
here=os.path.dirname(os.path.abspath(__file__));src,dst=sys.argv[1:3];raw=dst+'.face.json'
subprocess.run([sys.executable,os.path.join(here,'findface.py'),src,raw,'8'],check=True)
R=np.array(json.load(open(raw)),float)
d=np.hypot(R[:,3]-R[:,1],R[:,4]-R[:,2]);med=np.median(d)
keep=[]
for i,r in enumerate(R):
    near=R[(np.abs(R[:,0]-r[0])<=1.0)]
    mx,my=np.median(near[:,1]),np.median(near[:,2])
    if np.hypot(r[1]-mx,r[2]-my)<=1.2*d[i] and .6*med<=d[i]<=1.7*med: keep.append(r)
if len(sys.argv)>3:
    H=json.load(open(sys.argv[3]))
    keep=[r for r in keep if not any(abs(r[0]-h[0])<=.6 for h in H)]+[np.array(h,float) for h in H]
R=np.array(sorted(keep,key=lambda r:r[0]))
B=[];M=[]
for t,ex,ey,mx,my in R:
    d=np.hypot(mx-ex,my-ey)
    B.append([t,(ex+mx)/2,ey+.2*d,1.15*d,1.12*d]);M.append([t,mx,my+.2*d,.85*d,.52*d])
json.dump([[float(round(v,2)) for v in r] for r in B],open(dst+'.blur.json','w'));json.dump([[float(round(v,2)) for v in r] for r in M],open(dst+'.mouth.json','w'))
gaps=[(float(a),float(b)) for a,b in zip(R[:,0],R[1:,0]) if b-a>1]
print('用到',len(R),'点；超过1秒没找到脸：',gaps)
subprocess.run([sys.executable,os.path.join(here,'blurface.py'),src,dst,dst+'.blur.json',dst+'.mouth.json'],check=True)
subprocess.run(['ffmpeg','-v','error','-y','-i',dst,'-vf','fps=2,scale=180:320,tile=8x4','-frames:v','1','-fps_mode','vfr',dst+'.jpg'],check=True)
