import csv,re,collections
m=dict(l.split() for l in open('mapping.txt') if l.strip())
G=[]
for g in (1,2):
    R=list(csv.DictReader(open(f'blind/grade{g}.csv',encoding='utf-8-sig'))); print('rows',len(R))
    d={m[s]:{r['K']:float(r[s]) for r in R} for s in m}; G.append(d)
    for k in sorted(d): print(g,k,'sum',sum(d[k].values()),'full',sum(v==1 for v in d[k].values()),'any',sum(v>0 for v in d[k].values()))
print('K base plus')
for i in range(1,29):
    k=f'K{i:02d}'; a=lambda p:sum(G[g][p+str(j)][k] for g in (0,1) for j in (1,2,3))/6
    b,p=a('base'),a('plus'); print(k,round(b,2),round(p,2),'+' if p-b>.2 else '-' if b-p>.2 else '')
agree=sum(G[0][n][k]==G[1][n][k] for n in G[0] for k in G[0][n]);print('agree',agree,'/168')
c=collections.Counter()
for j in (1,2,3):
    for l in open(f'out/plus{j}.md',encoding='utf8'):
        c.update(set(re.findall(r'\bN\d',l.rsplit('|',1)[-1])))
print(sorted(c.items()))
