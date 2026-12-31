"""Writes 48 validation icons (MIT licensed sets only) with the answers of PyTorch, to check the JavaScript runner. parity.py runs/x.pt src/model.bin test/parity.json
The answers come from a second reader of the exported file, written with PyTorch's own layers. It also prints how far the file is from the network as it was trained (the file keeps the small filters with 8 bits)."""
import sys,json,struct,base64,numpy as np,torch,torch.nn.functional as F; sys.path.insert(0,'train'); from export import load
def read(p):
    B=open(p,'rb').read(); n=struct.unpack('<I',B[4:8])[0]; H=json.loads(B[8:8+n]); at=8+n; L=[]
    for l in H['layers']:
        o,per=l['o'],l['i']*l['k']**2; s=np.frombuffer(B,'<f4',o,at); b=np.frombuffer(B,'<f4',o,at+4*o); at+=8*o; N=o*per
        if l.get('b')==4: q=np.frombuffer(B,np.uint8,(N+1)//2,at); at+=len(q); q=np.stack([q&15,q>>4],1).reshape(-1)[:N].astype(np.int8); q=np.where(q>7,q-16,q)
        else: q=np.frombuffer(B,np.int8,N,at); at+=N
        at+=-at%4; L.append((l,torch.tensor(q.reshape(o,l['i'],l['k'],l['k'])*s[:,None,None,None],dtype=torch.float32),torch.tensor(b)))
    assert at==len(B); return H['side'],L
def answer(L,x):
    skip=None
    for l,w,b in L:
        if l['t']=='head': return F.linear(torch.cat([x.mean((2,3)),x.amax((2,3))],1),w.flatten(1),b)
        if l['t']=='dw': skip=x
        y=F.relu(F.conv2d(x,w,b,l['s'],l['k']//2,groups=w.shape[0] if l['t']=='dw' else 1)); x=y+skip if l['t']=='pw' and l['r'] else y
side,L=read(sys.argv[2]); m=load(sys.argv[1]); assert m.side==side; z=np.load('data/all.npz'); p=np.load('data/split.npz')['part']; sets=json.load(open('data/all.json'))['sets']; col=json.load(open('data/iconify/collections.json')); mit=np.array([col[s]['license']['spdx']=='MIT' for s in sets])
i=np.where((p==1)&mit[z['S']]&(z['Y']<98))[0]; i=i[::len(i)//48][:48]; x=torch.from_numpy(z['X'][i])[:,None].float(); x=x if side==64 else F.avg_pool2d(x,2).round()
with torch.no_grad(): a=answer(L,x/255); t=m(x/255); t[:,-1]+=L[-1][2][-1]-m.head.bias[-1]   # the same offset for "not sure"
P,T=a.softmax(1).numpy(),t.softmax(1).numpy(); print('file against the trained network: largest difference',round(float(abs(P-T).max()),4),', same best answer',int((P.argmax(1)==T.argmax(1)).sum()),'of 48')
json.dump(dict(x=[base64.b64encode(q.astype(np.uint8).tobytes()).decode() for q in x[:,0].numpy()],p=P.round(6).tolist()),open(sys.argv[3],'w'),separators=(',',':'))
