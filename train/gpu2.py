"""Version 2 on a GPU machine. python train/gpu2.py stage[,stage..]   stages: clean, dev, final. Nothing from version 1's networks is used.
Teachers start from public image models (DINOv2 and CLIP, both open licences) and learn our icons; the tiny network learns from them and from the labels.
Part 1 (version 1's validation families) is never trained on: not in the name check, not as an unlabelled extra. It is only for choosing. Part 3 is trained on, so its scores are printed as a check of the training, never for choosing.
Pictures are read from the disk as they are needed. A file named PAUSE in the output folder makes the program save, leave with code 77 and go on later from there."""
import sys,os,json,time,math,numpy as np,torch,torch.nn as nn,torch.nn.functional as F,timm
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__))); from net import Net; from aug import augment,plain,fitmax
dev='cuda' if torch.cuda.is_available() else 'mps'; CU=dev=='cuda'; OUT=os.environ.get('OUT','runs'); OTHER=98; torch.set_float32_matmul_precision('high'); os.makedirs(OUT,exist_ok=True); HALF=torch.bfloat16 if CU else torch.float16
comp=lambda m: torch.compile(m) if CU else m
free=lambda: torch.cuda.empty_cache() if CU else torch.mps.empty_cache()
SAVE=float(os.environ.get('SAVE_SECONDS',200))
def arr(name):   # the array X of data/name.npz as a file that is read piece by piece
    f=f'data/{name}_X.npy'
    if not os.path.exists(f): np.save(f+'.part.npy',np.load(f'data/{name}.npz')['X']); os.replace(f+'.part.npy',f)
    return np.load(f,mmap_mode='r')
def get(M,i): return M[torch.from_numpy(i).to(dev)] if torch.is_tensor(M) else torch.from_numpy(np.ascontiguousarray(M[i])).to(dev)
def paused(): return os.path.exists(f'{OUT}/PAUSE')
def leave(*a): say('paused,',*a); sys.stdout.flush(); os._exit(77)
def put(o,f): torch.save(o,f+'.part'); os.replace(f+'.part',f)   # a drop in the middle of saving leaves the last good file

z=np.load('data/icons.npz'); y,S,part,dup,fam=z['Y'],z['S'],z['part'],z['dup'],z['fam']; dup=np.load('data/fix.npz')['dup'] if os.path.exists('data/fix.npz') else dup; Y=torch.from_numpy(y).long().to(dev)
X,EX,RX=arr('icons'),arr('extra2'),arr('real'); RM=json.load(open('data/real.json')); RT=torch.zeros(len(RM),99)
for i,a in enumerate(RM): RT[i,a]=1
h=np.array([x[:16].tobytes() for x in (RX[:,::4,::4]>>5)]); _,inv,c=np.unique(h,return_inverse=True,return_counts=True); rw=c[inv]**-.5; rw[RT[:,OTHER].numpy()>0]*=.4
cum=lambda w: np.cumsum(w)/np.sum(w)
draw=lambda R,W,k: np.minimum(np.searchsorted(W,R.random(k)),len(W)-1)
RW=cum(rw); LOG=open(f'{OUT}/log.txt','a')
def say(*a): t=' '.join(map(str,a)); print(t,flush=True); LOG.write(t+'\n'); LOG.flush()
def weights(tr,other): # rare actions and small families count more (families, not sets: a family with many styles must not get many votes)
    c=np.bincount(y[tr],minlength=99).astype(float); w=c[y[tr]]**-.55; n=np.bincount(fam[tr]); w*=n[fam[tr]]**-.35; o=y[tr]==OTHER; w[o]*=other/w[o].sum(); w[~o]*=(1-other)/w[~o].sum(); return cum(w)
class Big(nn.Module):
    def __init__(s,name):
        super().__init__(); s.name=name; s.px=112 if 'patch14' in name else 128
        s.m=timm.create_model(name,pretrained=True,num_classes=0,img_size=s.px,drop_path_rate=.1); d=s.m.num_features; s.head=nn.Sequential(nn.LayerNorm(2*d),nn.Dropout(.2),nn.Linear(2*d,99)); s.p=s.m.num_prefix_tokens
    def forward(s,x64):
        x=F.interpolate(x64,size=(s.px,s.px),mode='bilinear',align_corners=False); x=((1-x)-.45)/.26; t=s.m.forward_features(x.expand(-1,3,-1,-1)); return s.head(torch.cat([t[:,0],t[:,s.p:].mean(1)],1).float())
def big64(x): return fitmax(x[:,None].float()/255)
def predict(ms,idx,src=None):
    src=X if src is None else src; idx=idx.cpu().numpy() if torch.is_tensor(idx) else idx; P=[]
    for m in ms: m.eval()
    with torch.no_grad(),torch.autocast(dev,dtype=HALF):
        for i in range(0,len(idx),512):
            b=get(src,idx[i:i+512]); P.append(sum((m(big64(b)) if isinstance(m,Big) else m(plain(b[:,None].float()/255,m.side))).float().softmax(1) for m in ms)/len(ms))
    return torch.cat(P)
def score(P,idx,bias=0.):
    q=P.clone().clamp_min(1e-9).log(); q[:,OTHER]-=bias; t=Y[idx]; g=q.argmax(1); a=t<OTHER; f=q[:,:OTHER].argmax(1); ok=(g==t); fa=fam[idx.cpu().numpy()]; A=a.cpu().numpy(); o=ok.cpu().numpy()
    return dict(gate=round(ok[a].float().mean().item(),4),forced=round((f==t)[a].float().mean().item(),4),fam=round(float(np.mean([o[A&(fa==k)].mean() for k in np.unique(fa[A])])),4),other_named=round((g[~a]<OTHER).float().mean().item(),4),n=int(a.sum()))
def val(p): return torch.from_numpy(np.where(np.isin(part,p)&~dup)[0]).to(dev)
def report(tag,ms):
    for p in((1,),(3,)):
        v=val(p); P=predict(ms,v); say(tag,'opened part',p,' '.join(f'bias {b}: {score(P,v,b)}' for b in(0,1.)))
def batch(R,tr,W,k,real=0,extra=0):
    i=tr[draw(R,W,k-real-extra)]; x=[get(X,i)]; t=[F.one_hot(Y[torch.from_numpy(i).to(dev)],99).float()]
    if real: j=draw(R,RW,real); x.append(get(RX,j)); t.append(RT[j].to(dev))
    if extra: x.append(get(EX,R.integers(0,len(EX),extra))); t.append(torch.zeros(extra,99,device=dev))
    view,big=augment(torch.cat(x)[:,None].float()/255); return view,big,torch.cat(t)
def teacher(name,tr,steps,seed,tag,bs=384,lr=6e-5,parts=1):   # parts: the batch goes through in so many pieces, which needs less memory and gives the same step
    torch.manual_seed(seed); m=Big(name).to(dev); done=f'{OUT}/{tag}.pt'; ck=f'{OUT}/{tag}.ck'
    if os.path.exists(done): m.load_state_dict({k:v.float() if v.dtype.is_floating_point else v for k,v in torch.load(done,map_location=dev)['sd'].items()}); say(tag,'was finished before'); return m.eval()
    W=weights(tr,.22); L=len(m.m.blocks); G=[]
    for n,p in m.named_parameters():
        d=L+1 if n.startswith('head') else int(n.split('blocks.')[1].split('.')[0])+1 if 'blocks.' in n else L if 'norm' in n else 0
        G.append(dict(params=[p],lr=1e-3 if n.startswith('head') else lr*.8**(L-min(d,L)),weight_decay=.05 if p.ndim>1 else 0.))
    opt=torch.optim.AdamW(G,betas=(.9,.99)); sc=torch.optim.lr_scheduler.LambdaLR(opt,lambda s:min(1,(s+1)/200)*(.5+.5*math.cos(math.pi*s/steps))+.01); f=comp(m); ema={k:v.detach().clone() for k,v in m.state_dict().items()}; t0=last=time.time(); start=1
    if os.path.exists(ck): c=torch.load(ck,map_location='cpu'); m.load_state_dict(c['m']); ema={k:v.to(dev) for k,v in c['ema'].items()}; opt.load_state_dict(c['opt']); sc.load_state_dict(c['sc']); start=c['s']+1; del c; torch.manual_seed(seed+start); say(tag,'goes on from step',start)
    for s in range(start,steps+1):
        stop=paused()
        if stop or time.time()-last>SAVE: put(dict(m=m.state_dict(),ema=ema,opt=opt.state_dict(),sc=sc.state_dict(),s=s-1),ck); last=time.time(); say(tag,'saved at',s-1); stop and leave(tag)
        m.train(); view,big,t=batch(np.random.default_rng([seed,s]),tr,W,bs,real=bs//8)
        # half of the time the teacher sees a 32 pixel picture, and sometimes the blurred one, because that is all the tiny network gets
        x=torch.where(torch.rand(len(big),1,1,1,device=dev)<.5,F.interpolate(F.avg_pool2d(view,2),size=(64,64),mode='bilinear',align_corners=False),torch.where(torch.rand(len(big),1,1,1,device=dev)<.4,view,big))
        opt.zero_grad(set_to_none=True); loss=0.
        for u,v in zip(x.chunk(parts),t.chunk(parts)):
            with torch.autocast(dev,dtype=HALF): out=f(u)
            lp=out.float().log_softmax(1); l=-(.95*torch.logsumexp(lp.masked_fill(v==0,-1e4),1)+.05*lp.mean(1)).sum()/len(x); l.backward(); loss=loss+l.detach()
        nn.utils.clip_grad_norm_(m.parameters(),1.); opt.step(); sc.step()
        if s%5==0:
            with torch.no_grad():
                d=min(.99,s/(s+50)); 
                for k,v in m.state_dict().items(): ema[k].lerp_(v,1-d) if v.dtype.is_floating_point else ema[k].copy_(v)
        if s%100==0: say(tag,'step',s,'loss',round(loss.item(),3),round(time.time()-t0),'s')
    m.load_state_dict(ema); m.eval()
    put(dict(name=name,sd={k:v.half() if v.dtype.is_floating_point else v for k,v in m.state_dict().items()}),done)
    if os.path.exists(ck): os.remove(ck)
    return m
def pool(ms,tr,n,seed,tag,other=.2,bs=512):
    """n varied pictures with the teachers' answers, made once, kept on disk. The tiny network then learns from the pool, which is far quicker."""
    k=n//bs; f=[f'{OUT}/{tag}.{q}.npy' for q in 'APL']; at=f'{OUT}/{tag}.at'; i0=int(open(at).read()) if os.path.exists(at) and all(map(os.path.exists,f)) else 0
    if i0>=k: say(tag,'pool was finished before'); return [np.load(q,mmap_mode='r') for q in f]
    mode='r+' if i0 else 'w+'; op=np.lib.format.open_memmap; A,P,L=[op(q,mode) if i0 else op(q,mode,dtype=d,shape=(k*bs,*sh)) for q,d,sh in zip(f,(np.uint8,np.float16,np.bool_),((64,32),(99,),(99,)))]
    W=weights(tr,other); T=[comp(m.eval()) for m in ms()]; t0=time.time(); torch.manual_seed(seed+i0)
    for i in range(i0,k):
        view,big,t=batch(np.random.default_rng([seed,i,7]),tr,W,bs,real=bs//6,extra=bs//3); q=slice(i*bs,(i+1)*bs)
        with torch.no_grad(),torch.autocast(dev,dtype=HALF): P[q]=(sum(m(big).float().log_softmax(1) for m in T)/len(T)).half().cpu().numpy()
        v=(view[:,0]*15).round().to(torch.uint8); A[q]=(v[:,:,::2]*16+v[:,:,1::2]).cpu().numpy();   # 16 greys, two pixels in a byte
        L[q]=(t>0).cpu().numpy()
        if i%50==49 or i==k-1 or paused():
            [q.flush() for q in(A,P,L)]; open(at+'.part','w').write(str(i+1)); os.replace(at+'.part',at); say('pool',i+1,'of',k,round(time.time()-t0),'s')
            if paused(): leave('pool')
    del T; free(); return A,P,L
def unpack(a,side): x=torch.stack([a>>4,a&15],3).flatten(2)[:,None].float()/15; return x if side==64 else F.avg_pool2d(x,2)
def nudge(x):
    """Small changes on top of the pool, so that no picture is seen twice in exactly the same way."""
    B=len(x); r=torch.rand(B,4,device=dev); th=torch.zeros(B,2,3,device=dev); s=1+.1*(r[:,0]-.5); th[:,0,0]=s; th[:,1,1]=s; th[:,0,2]=.09*(r[:,1]-.5); th[:,1,2]=.09*(r[:,2]-.5)
    x=F.grid_sample(x,F.affine_grid(th,x.shape,align_corners=False),align_corners=False); return (x*(.88+.24*r[:,3]).view(B,1,1,1)).clamp(0,1)
def rebn(m,pl,seed,n=120,bs=1024):
    """Batch norm averages of the averaged, rounded network itself. The copied ones belong to the network that is still moving."""
    L=[x for x in m.modules() if isinstance(x,nn.BatchNorm2d)]; keep=[x.momentum for x in L]; drop=m.drop.p; m.drop.p=0.; m.train(); R=np.random.default_rng([seed,99])
    for x in L: x.reset_running_stats(); x.momentum=None
    with torch.no_grad():
        for _ in range(n): m(nudge(unpack(get(pl[0],np.sort(R.integers(0,len(pl[0]),bs))),m.side)))
    for x,k in zip(L,keep): x.momentum=k
    m.drop.p=drop; return m.eval()
def student(pl,steps,seed,tag,w=(20,44,92,176),deep=(1,3,2),bs=1024,lr=6e-3,bits=4,check=True,act=0.,side=64,qat=.4,own=False):   # act: extra weight of the plain label on action icons
    ck=f'{OUT}/{tag}.ck'
    if os.path.exists(f'{OUT}/{tag}.pt') and torch.load(f'{OUT}/{tag}.pt',map_location='cpu')['args'].get('at')==steps: say(tag,'was finished before'); return
    A0,P0,L0=[torch.from_numpy(np.array(q)).to(dev) for q in pl] if CU else pl; torch.manual_seed(seed); start=1; last=time.time(); net=Net(w=w,deep=deep,drop=.05,side=side).to(dev); ema=Net(w=w,deep=deep,side=side).to(dev); ema.load_state_dict(net.state_dict()); net=net.to(memory_format=torch.channels_last) if CU else net; opt=torch.optim.AdamW(net.parameters(),lr=lr,weight_decay=.02); sc=torch.optim.lr_scheduler.OneCycleLR(opt,lr,total_steps=steps,pct_start=.08); t0=time.time()
    A=[q for q in ema.state_dict().values() if q.dtype.is_floating_point]; B=[q for q in net.state_dict().values() if q.dtype.is_floating_point]
    if os.path.exists(ck):
        c=torch.load(ck,map_location='cpu'); net.load_state_dict(c['net']); ema.load_state_dict(c['ema']); opt.load_state_dict(c['opt']); sc.load_state_dict(c['sc']); start=c['s']+1; del c; torch.manual_seed(seed+start); say(tag,'goes on from step',start)
        if bits and start>int(steps*qat): net.setbits(bits); ema.setbits(bits)
    for s in range(start,steps+1):
        if (stop:=paused()) or time.time()-last>SAVE: put(dict(net=net.state_dict(),ema=ema.state_dict(),opt=opt.state_dict(),sc=sc.state_dict(),s=s-1),ck); last=time.time(); stop and leave(tag,'at',s-1)
        if bits and s==int(steps*qat): net.setbits(bits); ema.setbits(bits)
        net.train(); i=np.sort(np.random.default_rng([seed,s]).integers(0,len(A0),bs)); t=get(L0,i); tp=(get(P0,i).float()/2).softmax(1); v=nudge(unpack(get(A0,i),side))
        with torch.autocast(dev,dtype=HALF,enabled=CU): out=net(v.to(memory_format=torch.channels_last) if CU else v)   # more than twice as fast on a big GPU
        out=out.float(); lp=out.log_softmax(1)
        lab=t.any(1).float(); hard=-torch.logsumexp(lp.masked_fill(~t,-1e4),1)*lab; loss=(.15*hard.sum()+act*hard[t[:,:OTHER].any(1)].sum())/lab.sum().clamp_min(1)+.85*4*F.kl_div((out/2).log_softmax(1),tp,reduction='batchmean')
        opt.zero_grad(); loss.backward(); nn.utils.clip_grad_norm_(net.parameters(),2.); opt.step(); sc.step()
        with torch.no_grad(): torch._foreach_lerp_(A,B,1-min(.999,(s+1)/(s+20)))
        if s%500==0: say(tag,'at',s,'loss',round(loss.item(),3),round(time.time()-t0),'s')
        if s%5000==0 or s==steps:
            if own: rebn(ema,[A0],seed)
            say(tag,'step',s,'loss',round(loss.item(),3),round(time.time()-t0),'s'); check and report(tag,[ema])
            put(dict(ema=ema.state_dict(),args=dict(at=s,side=side,name=tag,w=','.join(map(str,w)),deep=','.join(map(str,deep)),bits=bits if s>=int(steps*qat) else 0,teacher=False,seed=seed,steps=steps,bs=bs,lr=lr,act=act,qat=qat,own=own),hist=[]),f'{OUT}/{tag}.pt')
    if os.path.exists(ck): os.remove(ck)
    return ema
DINO='vit_base_patch14_dinov2.lvd142m'; CLIP='vit_base_patch16_clip_224.openai'; SMALL='vit_small_patch14_dinov2.lvd142m'; DINOL='vit_large_patch14_dinov2.lvd142m'; CLIPL='vit_large_patch14_clip_224.openai'
Q=float(os.environ.get('QUICK',1)); N=lambda n: max(4,int(n*Q))   # QUICK=.002 is for a dry run
def clean(name,steps,bs):
    """Icons whose drawing does not fit their name, judged by a network that never saw their family."""
    if os.path.exists(f'{OUT}/clean.npz'): say('names were checked before'); return np.load(f'{OUT}/clean.npz')['bad']
    allf=np.unique(fam); f=np.random.default_rng(5).integers(0,3,len(allf)); fold=f[np.searchsorted(allf,fam)]; P=np.zeros((len(y),99),np.float32)
    for k in range(3):
        m=teacher(name,np.where((fold!=k)&(part!=1))[0],steps,k,f'fold{k}',bs=bs); q=np.where(fold==k)[0]; P[q]=predict([m],q).cpu().numpy(); say('fold',k,'unseen families, action icons right',round(float((P[q].argmax(1)==y[q])[y[q]<98].mean()),4)); del m; free()
    own=P[np.arange(len(y)),y]; bad=((y==98)&(P[:,:98].max(1)>.6))|((y<98)&(own<.03)&(P.max(1)>.6)); say('left out',int(bad.sum()),'of which action icons',int((bad&(y<98)).sum())); np.savez(f'{OUT}/clean.npz',bad=bad,own=own.astype(np.float16),guess=P.argmax(1),top=P.max(1).astype(np.float16)); return bad
if __name__=='__main__':
    st=sys.argv[1].split(','); say('stages',st,'icons',len(y),'families',len(np.unique(fam)),torch.cuda.get_device_name() if CU else dev)
    if 'sizes' in st: # one question: does a tiny network that sees 64 by 64 beat one that sees 32 by 32, same data, same steps?
        bad=clean(SMALL,N(900),256); tr=np.where((part!=1)&~bad)[0]; p=pool(lambda:[teacher(SMALL,tr,1,31,'macA')],tr,N(300)*1024,6,'sizes'); free()
        for sd in(32,64): student(p,N(7000),1,f'size{sd}',bs=512,bits=0,side=sd)
    elif 'mac' in st:   # the safety net: one small teacher, version 1's six validation families kept aside
        bad=clean(SMALL,N(900),256); tr=np.where((part!=1)&~bad)[0]; T=lambda:[teacher(SMALL,tr,N(3000),31,'macA',bs=256)]; p=pool(T,tr,N(900)*1024,3,'mac'); free(); student(p,N(26000),1,'mac1',bs=640,side=32)   # this one saw 32 by 32 pictures
    elif 'night' in st: # the stronger round on the same laptop: two bigger teachers and the small one together
        bad=clean(SMALL,N(900),256); tr=np.where((part!=1)&~bad)[0]
        def T():
            a=[teacher(DINO,tr,N(2600),41,'nightA',bs=256,parts=4)]; os.path.exists(f'{OUT}/nightB.pt') or report('big teacher DINO',a)
            if not os.path.exists(f'{OUT}/nightB.pt'): a.clear(); free()
            b=teacher(CLIP,tr,N(2600),42,'nightB',bs=256,parts=4); a=a or [teacher(DINO,tr,1,41,'nightA')]; a+=[b,teacher(SMALL,tr,1,31,'macA')]; report('all three teachers',a); return a
        p=pool(T,tr,N(1200)*1024,4,'night'); free(); student(p,N(40000),1,'night1',bs=640); student(p,N(40000),1,'night2act',bs=640,act=.15); student(p,N(40000),2,'night3',w=(24,48,96,160),deep=(2,3,2),bs=640)
    elif 'cloud' in st: # the strongest round, on a rented GPU: four big teachers from two public models, then three tiny networks. The same families are kept aside.
        bad=clean(DINO,N(1400),384); tr=np.where((part!=1)&~bad)[0]; Q4=[(DINO,4000,51,'cloudA',384,6e-5),(CLIP,4000,52,'cloudB',384,6e-5),(DINOL,3200,53,'cloudC',256,4e-5),(CLIPL,3200,54,'cloudD',256,4e-5)]
        def T():
            for n,k,sd,t,bs,lr in Q4:
                if not os.path.exists(f'{OUT}/{t}.pt'): m=teacher(n,tr,N(k),sd,t,bs=bs,lr=lr); report(t,[m]); del m; free()
            a=[teacher(n,tr,1,sd,t) for n,k,sd,t,bs,lr in Q4]; report('two smaller teachers',a[:2]); report('all four teachers',a); return a
        p=pool(T,tr,N(3000)*1024,5,'cloud',bs=1024); free(); K=N(120000); student(p,K,1,'cloud1'); student(p,K,1,'cloud2act',act=.15); student(p,K,3,'cloud3',w=(24,48,96,160),deep=(2,3,2)); student(p,K,1,'cloudbig',w=(32,64,128,256),deep=(2,3,2))   # the last one is over 100 KB: is more size worth it?
    elif 'ship' in st:  # after 'cloud', with its pictures: the better recipe in three sizes (docs/v2/RULES.md, "Which network ships"). They ran side by side, one process each: gpu2.py ship tiny2
        p=[np.load(f'{OUT}/cloud.{q}.npy',mmap_mode='r') for q in 'APL']
        for n,kw in dict(tiny2=dict(),big2=dict(w=(32,64,128,256),deep=(2,3,2)),big3=dict(w=(40,88,176,344),deep=(2,3,2))).items():
            if not sys.argv[2:] or n in sys.argv[2:]: student(p,N(100000),7,n,qat=.6,own=True,**kw); open(f'{OUT}/DONE_{n}','w').write('ok')
    else: bad=clean(DINO,N(1100),384)
    if 'dev' in st:   # train without any opened family, look at the opened ones
        tr=np.where((part==0)&~bad)[0]; a=teacher(DINO,tr,N(2200),11,'devA'); report('teacher DINO',[a]); b=teacher(CLIP,tr,N(2200),12,'devB'); report('teacher CLIP',[b]); report('both teachers',[a,b]); p=pool(lambda:[a,b],tr,N(1400)*1024,1,'dev'); del a,b; free()
        student(p,N(30000),1,'dev1'); student(p,N(30000),1,'dev2',w=(24,48,96,160),deep=(2,3,2)); student(p,N(20000),1,'devfree',bits=0); student(p,N(20000),1,'devbig',w=(32,64,128,256),deep=(2,3,2),bits=0); del p; free()
    if 'final' in st: # the same recipe with part 3 added
        tr=np.where((part!=1)&~bad)[0]; a=teacher(DINO,tr,N(2600),21,'finA'); b=teacher(CLIP,tr,N(2600),22,'finB'); p=pool(lambda:[a,b],tr,N(2000)*1024,2,'fin'); del a,b; free()
        for k in(1,2): student(p,N(45000),k,f'fin{k}',check=False)
        student(p,N(45000),1,'finw',w=(24,48,96,160),deep=(2,3,2),check=False)
    open(f'{OUT}/DONE_{st[0]}','w').write('ok'); say('DONE',st[0])
