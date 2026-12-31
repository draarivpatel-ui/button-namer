"""Finds how much every pair of sets shares the same drawing, groups them into families, picks the held-out families
with a fixed seed, removes near-duplicates, and writes data/split.npz plus docs/split.json (the frozen split)."""
import json, glob, os, sys, hashlib, collections, numpy as np, torch
torch.set_num_threads(4)
OTHER=98; dev='cuda' if torch.cuda.is_available() else 'mps' if torch.backends.mps.is_available() else 'cpu'
X=[];Y=[];S=[];names=[];sets=[]
for f in sorted(glob.glob('data/icons/*.json')):
    m=json.load(open(f))
    if not m: continue
    s=len(sets); sets.append(os.path.basename(f)[:-5])
    X.append(np.fromfile(f[:-5]+'.bin',np.uint8).reshape(-1,64,64)); Y+=[y for _,y in m]; names+=[n for n,_ in m]; S+=[s]*len(m)
X=np.concatenate(X);Y=np.array(Y);S=np.array(S);print(X.shape,len(sets),'sets')
# 16x16 picture of each icon; two icons are "the same drawing" when their cosine likeness is at least T
F=np.concatenate([torch.nn.functional.avg_pool2d(torch.from_numpy(X[i:i+20000]).float()[:,None],4).flatten(1).numpy() for i in range(0,len(X),20000)])
F/=np.linalg.norm(F,axis=1,keepdims=True)+1e-6
F=torch.from_numpy(F).to(dev); T=0.985
np.save('data/feat.npy',F.cpu().numpy())
share=np.zeros((len(sets),len(sets)))
Sx=torch.from_numpy(S).to(dev); n=np.bincount(S,minlength=len(sets)); starts=np.r_[0,np.cumsum(n)]
# only "rich" drawings count (plus, chevron and menu look the same in every set and prove nothing)
simple={'close','more','next','previous','up','down','add','remove','menu','stop','play','pause','confirm','tracknext','trackprev','fastforward','rewind','info','help','sort','list','other_'}
ids=json.loads(os.popen("node -e \"import('./src/actions.js').then(m=>console.log(JSON.stringify(m.ACTIONS.map(a=>a.id))))\"").read())
rich=np.array([y==OTHER or ids[y] not in simple for y in Y]); rx=torch.from_numpy(rich).to(dev)
for a in range(len(sets)):
    idx=torch.arange(starts[a],starts[a+1],device=dev); idx=idx[rx[idx]]
    if len(idx)==0: continue
    hit=torch.zeros(len(idx),len(sets),device=dev)
    for i in range(0,len(idx),2000):
        sim=(F[idx[i:i+2000]]@F.T)>=T; sim&=rx[None]
        r,c=sim.nonzero(as_tuple=True); hit[i+r,Sx[c]]=1
    share[a]=(hit.sum(0)/len(idx)).cpu().numpy()
np.save('data/share.npy',share)
pairs=sorted([(share[a,b],int(n[a]),sets[a],sets[b]) for a in range(len(sets)) for b in range(len(sets)) if a!=b and share[a,b]>.12],reverse=True)
print(len(pairs),'pairs share drawings')
np.savez('data/all.npz',X=X,Y=Y,S=S); json.dump({'sets':sets,'names':names},open('data/all.json','w'))
