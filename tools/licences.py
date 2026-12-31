"""Writes docs/ICON-SETS.md: every icon set used in training or tests, with licence and author."""
import json
col=json.load(open('data/iconify/collections.json')); s=json.load(open('data/all.json'))['sets']; sp=json.load(open('docs/v2/split.json')); v1=json.load(open('docs/split.json'))
te={x for f in sp['sealed_families'] for x in f}; va={x for f in v1['validation_families'] for x in f}
link=lambda t,u: f'[{t}]({u})' if u else t
L=['# Icon sets','',f'{len(s)} sets from `@iconify/json` 2.2.574. Only MIT, Apache-2.0, ISC, CC0-1.0, CC-BY-4.0 and CC-BY-3.0 were used. No icon file from these sets is included here, only a model trained on pictures of them. The last column is for version 2, the one that ships. The families that tested version 1 were open by then and trained on.','','| Set | Author | Licence | Used for |','|---|---|---|---|']
for k in s:
    c=col[k]; L.append(f"| {link(c['name'],c['author'].get('url'))} | {c['author']['name']} | {link(c['license']['spdx'],c['license'].get('url'))} | {'final test' if k in te else 'choosing' if k in va else 'training'} |")
open('docs/ICON-SETS.md','w').write('\n'.join(L)+'\n'); print(len(s))
