"""How a saved network was made, as JSON. python train/record.py runs/x.pt"""
import sys,json,torch
k=torch.load(sys.argv[1],map_location='cpu',weights_only=True); print(json.dumps(dict(k['args'],weights=sum(v.numel() for n,v in k['ema'].items() if n.endswith(('weight','bias')) and v.ndim>0)),indent=1))
