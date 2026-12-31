import torch, torch.nn as nn, torch.nn.functional as F
def steps(w,bits):
    """Size of one step for each output channel. 8 bits: the largest weight fits. 4 bits: rare large weights are cut off, which costs less."""
    f=w.detach().flatten(1); m=f.abs().amax(1); top=2**(bits-1)-1
    if bits<8: m=torch.minimum(m,2.7*f.pow(2).mean(1).sqrt())
    return (m/top).clamp_min(1e-8).view(-1,*[1]*(w.ndim-1))
def quant(w,bits):
    if not bits: return w
    s=steps(w,bits); top=2**(bits-1)-1; return w+((w/s).round().clamp(-top,top)*s-w).detach()   # rounding is seen forwards, ignored backwards
class Sep(nn.Module):
    def __init__(s,a,b,stride=1,k=3):
        super().__init__(); s.res=a==b and stride==1; s.bits=0
        s.dw=nn.Conv2d(a,a,k,stride,k//2,groups=a,bias=False); s.b1=nn.BatchNorm2d(a)
        s.pw=nn.Conv2d(a,b,1,bias=False); s.b2=nn.BatchNorm2d(b)
    def forward(s,x):
        y=F.relu(s.b2(F.conv2d(F.relu(s.b1(s.dw(x))),quant(s.pw.weight,s.bits)))); return x+y if s.res else y
class Net(nn.Module):
    """Input 1 x side x side ink map (32, or 64 with a first layer that halves it, which costs the same time), output 99 scores (98 actions and "not sure")."""
    def __init__(s,n=99,w=(16,32,64,128),deep=(1,2,2),drop=.1,side=32):
        super().__init__(); s.cfg=dict(w=list(w),deep=list(deep)); s.side=side
        s.stem=nn.Conv2d(1,w[0],3,1,1,bias=False) if side==32 else nn.Conv2d(1,w[0],5,2,2,bias=False); s.b0=nn.BatchNorm2d(w[0]); L=[]
        for i in range(3):
            L.append(Sep(w[i],w[i+1],2,5 if i<2 else 3)); L+= [Sep(w[i+1],w[i+1],1,3) for _ in range(deep[i])]
        s.body=nn.Sequential(*L); s.drop=nn.Dropout(drop); s.head=nn.Linear(w[3]*2,n); s.bits=0
    def setbits(s,b):
        s.bits=b
        for m in s.body: m.bits=b
        return s
    def feats(s,x):
        x=s.body(F.relu(s.b0(s.stem(x)))); return torch.cat([x.mean((2,3)),x.amax((2,3))],1)
    def forward(s,x): return F.linear(s.drop(s.feats(x)),quant(s.head.weight,s.bits),s.head.bias)
class Teacher(nn.Module):
    """Bigger network with plain 3x3 layers. Only used to teach the tiny one."""
    def __init__(s,n=99,w=(48,96,192,384),deep=3,drop=.2):
        super().__init__()
        def blk(a,b,st):
            return nn.ModuleDict(dict(c1=nn.Conv2d(a,b,3,st,1,bias=False),n1=nn.BatchNorm2d(b),c2=nn.Conv2d(b,b,3,1,1,bias=False),n2=nn.BatchNorm2d(b),sk=nn.Identity() if a==b and st==1 else nn.Sequential(nn.Conv2d(a,b,1,st,bias=False),nn.BatchNorm2d(b))))
        s.stem=nn.Sequential(nn.Conv2d(1,w[0],3,1,1,bias=False),nn.BatchNorm2d(w[0]),nn.ReLU()); L=[]; a=w[0]
        for i,b in enumerate(w):
            for j in range(deep): L.append(blk(a,b,2 if j==0 and i else 1)); a=b
        s.L=nn.ModuleList(L); s.drop=nn.Dropout(drop); s.head=nn.Linear(2*a,n)
    def forward(s,x):
        x=s.stem(x)
        for b in s.L: x=F.relu(b['n2'](b['c2'](F.relu(b['n1'](b['c1'](x)))))+b['sk'](x))
        return s.head(s.drop(torch.cat([x.mean((2,3)),x.amax((2,3))],1)))
