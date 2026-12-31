"""Version 2's package for the GPU machine. No sealed family, and nothing that looks nearly like a sealed action icon, is ever put in."""
import runpy,numpy as np,json,glob,os,hashlib,torch,torch.nn.functional as F
def check_sources(files,sealed):
    bad=[f for f in files if os.path.basename(f)[:-4] in sealed]
    if bad: raise SystemExit(f'{len(bad)} sealed sets among the extras, nothing packed')
    return files
def main():
    z=np.load('data/all.npz');s=np.load('data/v2/split.npz');A=json.load(open('data/all.json'));X,Y,S=z['X'],z['Y'],z['S'];part=s['part']; os.makedirs('tmp/g3/data',exist_ok=True)
    m=runpy.run_path('tools/split.py',run_name='x'); find,DEV=m['find'],m['DEV']; k=(part!=2)&~s['drop']&~s['twin']; np.savez_compressed('tmp/g3/data/icons.npz',X=X[k]&0xf8,Y=Y[k],S=S[k],part=part[k],dup=s['dup'][k],fam=np.array([find(int(i)) for i in range(len(A['sets']))])[S[k]]); json.dump({'sets':A['sets'],'names':[A['names'][i] for i in np.where(k)[0]]},open('tmp/g3/data/names.json','w'))
    feat=lambda B:F.normalize(F.avg_pool2d(torch.from_numpy(B).float()[:,None],4).flatten(1),dim=1,eps=1e-6)
    R=torch.from_numpy(np.load('data/feat.npy')[(part==2)&(Y<98)]).to(DEV); E=[]
    sp=json.load(open('docs/v2/split.json')); v1=json.load(open('docs/split.json')); files=check_sources(sorted(glob.glob('data/unclear/*.bin')),{x for f in sp['sealed_families'] for x in f}); val={x for f in v1['validation_families'] for x in f}; src=[]
    for f in files:
        n=os.path.basename(f)[:-4]
        if n in val: continue
        B=np.fromfile(f,np.uint8).reshape(-1,64,64)
        if len(B): E.append(B); src+=[n]*len(B)
    E=np.concatenate(E); src=np.array(src); keep=np.concatenate([((feat(E[i:i+2000]).to(DEV)@R.T).max(1).values<.985).cpu().numpy() for i in range(0,len(E),2000)]); np.savez_compressed('tmp/g3/data/extra2.npz',X=E[keep]&0xf8,src=src[keep]); json.dump({'sets':sorted(set(src[keep])),'pictures':int(keep.sum()),'sha256':hashlib.sha256((E[keep]&0xf8).tobytes()).hexdigest()},open('docs/v2/extras.json','w'),indent=1)
    print('icons',k.sum(),'action',(Y[k]<98).sum(),'unlabelled',keep.sum(),'of',len(E),[os.path.getsize(f)/1e6 for f in glob.glob('tmp/g3/data/*')])
    M=json.load(open('data/real_train.json')); B=np.fromfile('data/real_train.bin',np.uint8).reshape(-1,64,64); q=np.concatenate([((feat(B[i:i+2000]).to(DEV)@R.T).max(1).values<.985).cpu().numpy() for i in range(0,len(B),2000)])
    np.savez_compressed('tmp/g3/data/real.npz',X=B[q]); json.dump([M[i] for i in np.where(q)[0]],open('tmp/g3/data/real.json','w')); print('page pictures',q.sum(),'of',len(B))
if __name__=='__main__': main()
