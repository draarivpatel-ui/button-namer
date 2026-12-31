"""Folds batch norm into the weights, rounds them to 8 bits per output channel, writes the model file.
export.py runs/x.pt out.bin   File: "BNM1", uint32 header length, JSON header, then for each layer: scales f32, bias f32, weights int8."""
import sys,os,json,struct,numpy as np,torch; sys.path.insert(0,os.path.dirname(__file__)); from net import Net,steps
def load(p,dev='cpu'):
    k=torch.load(p,map_location=dev); a=k['args']; m=Net(w=tuple(map(int,a['w'].split(','))),deep=tuple(map(int,a['deep'].split(','))),side=a.get('side',32)); m.load_state_dict(k['ema']); return m.setbits(int(a.get('bits',0))).eval().to(dev)
def fold(c,b):
    s=b.weight/(b.running_var+b.eps).sqrt(); return (c.weight*s[:,None,None,None]).detach().numpy(),(b.bias-b.running_mean*s).detach().numpy()
def layers(m):
    L=[('stem',m.stem.stride[0],1)+fold(m.stem,m.b0)]
    for b in m.body: L.append(('dw',b.dw.stride[0],0)+fold(b.dw,b.b1)); L.append(('pw',1,int(b.res))+fold(b.pw,b.b2))
    L.append(('head',1,0,m.head.weight.detach().numpy(),m.head.bias.detach().numpy())); return L
def write(m,out,bias=0.,extra=None):
    """bias: taken off the "not sure" score (chosen on validation icon sets)."""
    H=[];B=b''; bits=m.bits or 8
    for t,st,res,w,bi in layers(m):
        n=bits if t in('pw','head') else 8; top=2**(n-1)-1; f=w.reshape(len(w),-1); s=steps(torch.from_numpy(w),n).numpy().reshape(-1); q=np.clip(np.round(f/s[:,None]),-top,top).astype(np.int8)
        if t=='head': bi=bi.copy(); bi[-1]-=bias
        H.append(dict(t=t,s=st,r=res,o=w.shape[0],i=1 if t=='dw' else w.shape[1],k=w.shape[2] if w.ndim==4 else 1,**({'b':4} if n==4 else {})))
        q=q.reshape(-1)
        if n==4: q=np.append(q,np.zeros(len(q)%2,np.int8)); q=((q[0::2]&15)|((q[1::2]&15)<<4)).astype(np.uint8)
        B+=s.astype('<f4').tobytes()+bi.astype('<f4').tobytes()+q.tobytes(); B+=b'\0'*(-len(B)%4)
    h=json.dumps(dict(side=m.side,layers=H,**(extra or {})),separators=(',',':')).encode(); h+=b' '*(-len(h)%4)
    open(out,'wb').write(b'BNM1'+struct.pack('<I',len(h))+h+B); return os.path.getsize(out)
if __name__=='__main__':   # a file for the product: only a network that was trained with 4 bit rounding
    m=load(sys.argv[1]); assert m.bits==4,f'trained with {m.bits} bits, not 4: this is not the network the product would run'
    n=write(m,sys.argv[2],float(sys.argv[3]) if len(sys.argv)>3 else 0.); B=open(sys.argv[2],'rb').read(); H=json.loads(B[8:8+struct.unpack('<I',B[4:8])[0]]); assert all(l.get('b',8)==(4 if l['t'] in('pw','head') else 8) for l in H['layers']); assert n<=300000,f'{n} bytes, over 300 KB'; print(n,'bytes, 4 bit weights')
