# findface.py <视频> <出.json> [每秒几次]：缩到 270 宽找正脸，给出 [秒, 两眼中点x, y, 嘴x, y]；找不到的不写，要人工补
import sys,json,cv2,numpy as np
v,out=sys.argv[1:3];n=float(sys.argv[3]) if len(sys.argv)>3 else 8
b=cv2.data.haarcascades;C=[cv2.CascadeClassifier(b+x) for x in('haarcascade_frontalface_alt2.xml','haarcascade_frontalface_default.xml')]
c=cv2.VideoCapture(v);fps=c.get(5);i=0;R=[];last=None;nxt=0;miss=[]
while True:
    ok,f=c.read()
    if not ok:break
    t=i/fps;i+=1
    if t+1e-6<nxt:continue
    nxt+=1/n
    f=cv2.resize(f,(540,int(f.shape[0]*540/f.shape[1])),interpolation=cv2.INTER_AREA);g=cv2.equalizeHist(cv2.cvtColor(f[:560],cv2.COLOR_BGR2GRAY))
    D=[]
    for a in(0,-15,15):
        M=cv2.getRotationMatrix2D((270,280),a,1);h=cv2.warpAffine(g,M,(540,560));I=cv2.invertAffineTransform(M)
        for k in C:
            for(x,y,w,q)in k.detectMultiScale(h,1.08,5,minSize=(90,90),maxSize=(330,330)):
                e=I@np.array([x+w*.5,y+w*.39,1]);m=I@np.array([x+w*.5,y+w*.79,1]);D.append((e[0]/2,e[1]/2,m[0]/2,m[1]/2))
        if D:break
    if not D:miss.append(round(t,2));continue
    d=np.median(np.array(D),0) if len(D)<3 else np.median(np.array(D),0);R.append([round(t,3),*[round(float(z),1) for z in d]])
json.dump(R,open(out,'w'));print(len(R),'found; missing',miss)
