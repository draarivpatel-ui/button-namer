"""Version 2 split. Draws the sealed families by the rule in docs/v2/RULES.md. python tools/split2.py  -> docs/v2/split.json, data/v2/split.npz, data/v2/heldout-val.json, heldout-opened.json and heldout-sealed.json"""
import json,os,random,runpy,hashlib,numpy as np,torch
m=runpy.run_path('tools/split.py',run_name='x'); DEV=m['DEV']; T=.985; OTHER=98; sets,Y,S,ix,names=m['sets'],m['Y'],m['S'],m['ix'],m['A']['names']
v1=json.load(open('docs/split.json')); used={s for f in v1['test_families']+v1['validation_families'] for s in f}
el=sorted([t for t in m['info'] if t[1]>=150 and t[2]>=45 and all(m['ui'](s) for s in t[0]) and not m['WEB']&set(t[0]) and not used&set(t[0])],key=lambda t:(-t[1],t[0]))
random.Random(20261231).shuffle(el); test=[t[0] for t in el[:10]]
os.makedirs('data/v2',exist_ok=True); part=np.zeros(len(Y),np.int8); ins=lambda F:np.isin(S,[ix[s] for f in F for s in f])
part[ins(v1['validation_families'])]=1; part[ins(v1['test_families'])]=3; part[ins(test)]=2   # 0 other families, 1 and 3 opened families, 2 sealed
drop=np.isin(S,[ix['fmicon-color']]); X=torch.from_numpy(np.load('data/feat.npy')).to(DEV)
def near(q,r):
    R=X[torch.from_numpy(r).to(DEV)]; return np.concatenate([((X[torch.from_numpy(q[i:i+1000]).to(DEV)]@R.T).max(1).values>=T).cpu().numpy() for i in range(0,len(q),1000)])
dup=np.zeros(len(Y),bool); q=np.where(part==2)[0]; dup[q]=near(q,np.where((part!=2)&~drop)[0])
def first(q):
    G=X[torch.from_numpy(q).to(DEV)]; o=np.zeros(len(q),bool)
    for i in range(0,len(q),1000):
        row=torch.arange(i,min(i+1000,len(q)),device=DEV)[:,None]; o[i:i+1000]=(((G[i:i+1000]@G.T)>=T)&(torch.arange(len(q),device=DEV)[None]<row)).any(1).cpu().numpy()
    return o
dup[q]|=first(q)
for p,refs in((1,(0,3)),(3,(0,1))):   # part 1 is for choosing and is compared with everything trained on; part 3 is trained on in version 2
    r=np.where(part==p)[0]; dup[r]=near(r,np.where(np.isin(part,refs)&~drop)[0])|first(r)
o=np.where((part!=2)&~drop)[0]; twin=np.zeros(len(Y),bool); twin[o]=near(o,np.where((part==2)&(Y<OTHER))[0])   # nearly the same drawing as a sealed action icon: not trained on
np.savez('data/v2/split.npz',part=part,dup=dup,drop=drop,twin=twin)
g=(part==2)&~dup&(Y<OTHER)
d={'seed':20261231,'families_to_draw_from':len(el),'sealed_families':test,'sealed_action_icons':int(g.sum()),'sealed_action_icons_with_near_copies':int(((part==2)&(Y<OTHER)).sum()),'left_out_of_training_as_near_copies':int(twin.sum()),
 'opened_families':v1['validation_families']+v1['test_families'],'sealed_sha256':hashlib.sha256(json.dumps([[sets[S[i]],names[i]] for i in np.where(g)[0]]).encode()).hexdigest()}
json.dump(d,open('docs/v2/split.json','w'),indent=1)
for p,n in((1,'val'),(3,'opened'),(2,'sealed')): json.dump([[sets[S[i]],names[i],int(Y[i]),p,int(dup[i])] for i in np.where(part==p)[0]],open(f'data/v2/heldout-{n}.json','w'))
print(json.dumps(d,indent=0)); a=(part!=2)&~drop&(Y<OTHER); print('action icons left to train and choose on',a.sum(),'after near copies',(a&~twin).sum(),'classes hit hardest'); c=np.bincount(Y[a],minlength=98); c2=np.bincount(Y[a&~twin],minlength=98); k=np.argsort(c2/c)[:12]; print([(m['A'] and int(i),int(c[i]),int(c2[i])) for i in k])
