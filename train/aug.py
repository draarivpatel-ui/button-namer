import torch, torch.nn.functional as F, math
def fitmax(x): return (x/x.amax((1,2,3),keepdim=True).clamp_min(.05)).clamp(0,1)
def plain(x64,side=32):
    """64x64 (2 px edge), or halved to 32x32 (1 px edge), the same picture the shipped code makes."""
    return fitmax(F.avg_pool2d(x64,2) if side==32 else x64)
def inside(x):
    """The closed inner parts of an outline drawing (1 where the paper cannot be reached from the edge)."""
    free=(x<.35).float(); b=torch.zeros_like(x); b[...,0,:]=b[...,-1,:]=b[...,:,0]=b[...,:,-1]=1; b=b*free
    for _ in range(80): b=F.max_pool2d(b,3,1,1)*free
    return (1-b)*free
def tones(x):
    """Grey second tones as many icon families draw them: a soft halo around the lines, or a grey inside. Lines themselves stay as they are, nothing is filled solid."""
    B=len(x); d=x.device; u=torch.rand(B,1,1,1,device=d); a=.15+.3*torch.rand(B,1,1,1,device=d)
    halo=F.max_pool2d(x,7,1,3)*a; q=torch.where(u<.05,torch.maximum(x,halo),x); i=((u>=.05)&(u<.13)).view(-1).nonzero()[:,0]
    if len(i): q[i]=torch.maximum(x[i],inside(x[i])*a[i]*1.3)
    return q
def augment(x):
    """x: B,1,64,64 in 0..1 -> what the tiny network sees (64 by 64, halve it for a 32 pixel network) and a clean view for the teachers. No mirror images: Next and Previous would swap."""
    B=len(x); d=x.device; r=lambda *s: torch.rand(*s,device=d)
    x=tones(x)
    # thicker or thinner lines
    k=r(B,1,1,1); fat=F.max_pool2d(x,3,1,1); thin=-F.max_pool2d(-x,3,1,1); t=r(B,1,1,1)
    keep=(thin.flatten(1).sum(1)>.35*x.flatten(1).sum(1)).view(B,1,1,1)
    x=torch.where(k<.22,x+(fat-x)*t,torch.where((k>.82)&keep,x+(thin-x)*t,x))
    # sometimes: a ring around it, or cut out of a solid disc or square
    u=r(B,1,1,1); g=(torch.arange(64,device=d)-31.5)/30.
    yy,xx=torch.meshgrid(g,g,indexing='ij'); rad=(xx*xx+yy*yy).sqrt()[None,None]; sq=torch.maximum(xx.abs(),yy.abs())[None,None]
    pill=(((xx.abs()-.42).clamp_min(0)**2+(yy*1.0)**2).sqrt()/.58)[None,None]; c=r(B,1,1,1); shape=torch.where(c<.5,rad,torch.where(c<.85,sq*.97+rad*.03,pill)); disc=((1-shape)*30+.5).clamp(0,1)
    w=1.5+3*r(B,1,1,1); ring=disc-(((1-shape)*30-w)+.5).clamp(0,1)
    s=1.6+.7*r(B); th=torch.zeros(B,2,3,device=d); th[:,0,0]=s; th[:,1,1]=s
    small=F.grid_sample(x,F.affine_grid(th,x.shape,align_corners=False),align_corners=False)
    grey=torch.maximum(small,disc*(.2+.3*r(B,1,1,1))); x=torch.where(u<.06,(small+ring).clamp(0,1),torch.where(u<.12,disc*(1-small),torch.where(u<.15,grey,x)))
    # small turn, stretch, shift
    a=(torch.randn(B,device=d)*4).clamp(-10,10)*math.pi/180; sc=1/(.9+.13*r(B)); asp=1+.16*(r(B)-.5); sh=.12*(r(B)-.5)
    th=torch.stack([torch.stack([sc*asp*a.cos(),-sc*a.sin()+sh,.08*(r(B)-.5)],1),torch.stack([sc*a.sin(),sc/asp*a.cos(),.08*(r(B)-.5)],1)],1)
    x=F.grid_sample(x,F.affine_grid(th,x.shape,align_corners=False),align_corners=False)
    big=fitmax(x)
    # small or blurry originals: down to 10 to 40 pixels and back up, per group
    n=int(torch.randint(10,41,(1,))); lo=F.interpolate(F.interpolate(x,size=(n,n),mode='area'),size=(64,64),mode='bilinear',align_corners=False)
    b=(r(B,1,1,1)<.35).float(); x=lo*b+x*(1-b)
    x=fitmax(x); gam=(.75+.6*r(B,1,1,1)); x=x.clamp_min(1e-4)**gam
    x=x+torch.randn_like(x)*.04*(r(B,1,1,1)<.3)
    # a missing patch now and then
    if torch.rand(1)<.15:
        i,j=torch.randint(0,52,(2,)); m=(r(B)<.3).view(B,1,1,1); p=torch.ones(1,1,64,64,device=d); p[...,i:i+12,j:j+12]=0; x=torch.where(m,x*p,x)
    return x.clamp(0,1),big
