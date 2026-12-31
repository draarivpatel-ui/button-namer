"""Groups sets into families, picks held-out families with a fixed seed, marks near-duplicates. Writes data/split.npz and docs/split.json."""
import json, os, collections, hashlib, random, numpy as np, torch
SEED=20261230; T=0.985; OTHER=98; DEV='cuda' if torch.cuda.is_available() else 'mps' if torch.backends.mps.is_available() else 'cpu'
A=json.load(open('data/all.json')); sets=A['sets']; z=np.load('data/all.npz'); Y,S=z['Y'],z['S']
share=np.load('data/share.npy'); n=np.bincount(S,minlength=len(sets)); col=json.load(open('data/iconify/collections.json'))
ix={s:i for i,s in enumerate(sets)}; par=list(range(len(sets)))
def find(i):
    while par[i]!=i: i=par[i]
    return i
def join(a,b): par[find(a)]=find(b)
HAND=['lucide lucide-extended lucide-lab feather meteor-icons kineticons','ion famicons','fa7-solid fa7-regular fa7-brands fa6-solid fa6-regular fa6-brands fa-solid fa-regular fa-brands la icons8 wpf flat-color-icons',
 'ic material-symbols material-symbols-light mdi mdi-light line-md memory','heroicons heroicons-outline heroicons-solid sidekickicons','ci coolicons','mi mono-icons','bx bxs bxl boxicons',
 'uil uim uit uis','tabler tabler-flags','cil cib cif','glyphs glyphs-poly','kubai-line kubai-duotone','noviair noviair-light','fluent fluent-color fluent-mdl2 fluent-emoji fluent-emoji-flat fluent-emoji-high-contrast',
 'solar reicon fmicon fmicon-color','feather fe','carbon ibm']
for h in HAND:
    L=[ix[s] for s in h.split() if s in ix]
    for b in L[1:]: join(L[0],b)
for pre in ('streamline','uix','icon-park','pepicons','withicons','devicon','token','cryptocurrency','thesvg','emojione','noto'):
    L=[i for i,s in enumerate(sets) if s==pre or s.startswith(pre+'-')]
    for b in L[1:]: join(L[0],b)
ui=lambda s:(col[s].get('category') or 'None').startswith('UI') or (col[s].get('category') in(None,'Archive / Unmaintained'))
for a in range(len(sets)):
    for b in range(len(sets)):
        if a!=b and share[a,b]>.2 and ui(sets[a]) and ui(sets[b]) and not {'fmicon-color','svg-spinners','k8s'}&{sets[a],sets[b]}: join(a,b)
fam=collections.defaultdict(list)
for i,s in enumerate(sets): fam[find(i)].append(s)
info=[]
for r,L in fam.items():
    m=np.isin(S,[ix[s] for s in L])&(Y<OTHER); info.append((sorted(L),int(m.sum()),len(set(Y[m]))))
info.sort(key=lambda t:-t[1])
WEB={'fa6-solid','ic','lucide','bi'}  # the families real sites use most stay in training, on purpose
ok=[t for t in info if t[1]>=150 and t[2]>=45 and all(ui(s) for s in t[0]) and not WEB&set(t[0])]
random.Random(SEED).shuffle(ok)
test,val=ok[:9],ok[9:15]
if os.path.exists('docs/split.json'): # the picked families never change, only names inside them can be cleaned
    fz=json.load(open('docs/split.json')); test=[(f,0,0) for f in fz['test_families']]; val=[(f,0,0) for f in fz['validation_families']]
if __name__=='__main__':
    print('eligible',len(ok)); 
    X=torch.from_numpy(np.load('data/feat.npy')).to(DEV)
    part=np.zeros(len(Y),np.int8); drop=np.isin(S,[ix['fmicon-color']])
    part[np.isin(S,[ix[s] for t in val for s in t[0]])]=1; part[np.isin(S,[ix[s] for t in test for s in t[0]])]=2
    dup=np.zeros(len(Y),bool)
    for p,refs in((1,(0,)),(2,(0,1))):
        q=np.where(part==p)[0]; r=torch.from_numpy(np.where(np.isin(part,refs)&~drop)[0]).to(DEV); R=X[r]
        for i in range(0,len(q),1000):
            Q=X[torch.from_numpy(q[i:i+1000]).to(DEV)]; dup[q[i:i+1000]]|=((Q@R.T).max(1).values>=T).cpu().numpy()
        # inside the held-out part keep only the first of each repeated drawing
        for i in range(len(q)):
            pass
        G=X[torch.from_numpy(q).to(DEV)]; first=np.zeros(len(q),bool)
        for i in range(0,len(q),1000):
            sim=(G[i:i+1000]@G.T)>=T; sim=torch.tril(sim,diagonal=i-1) if False else sim
            idx=torch.arange(len(q),device=DEV)[None]; row=torch.arange(i,min(i+1000,len(q)),device=DEV)[:,None]
            first[i:i+1000]=(sim&(idx<row)).any(1).cpu().numpy()
        dup[q]|=first
    np.savez('data/split.npz',part=part,dup=dup,drop=drop)
    ids=json.loads(os.popen("node -e \"import('./src/actions.js').then(m=>console.log(JSON.stringify(m.ACTIONS.map(a=>a.id))))\"").read())
    for p in(1,2):
        a=(part==p)&(Y<OTHER); c=np.bincount(Y[a&~dup],minlength=98)
        print('part',p,'action icons',a.sum(),'after near-duplicates removed',(a&~dup).sum(),'others',((part==p)&(Y==OTHER)&~dup).sum()); print({ids[i]:int(c[i]) for i in np.argsort(c)[:25]})
    d={'seed':SEED,'same_drawing_threshold':T,'test_families':[t[0] for t in test],'validation_families':[t[0] for t in val],
       'always_training':sorted(WEB),'train_icons':int(((part==0)&~drop).sum()),'test_icons_sha256':hashlib.sha256(json.dumps([[sets[S[i]],A['names'][i]] for i in np.where((part==2)&~dup)[0]]).encode()).hexdigest()}
    json.dump(d,open('docs/split.json','w'),indent=1)
    json.dump([[sets[S[i]],A['names'][i],int(Y[i]),int(part[i]),int(dup[i])] for i in np.where(part>0)[0]],open('data/heldout.json','w'))
