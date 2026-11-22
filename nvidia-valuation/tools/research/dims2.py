import re, json, glob
from collections import defaultdict
exec(open('tools/dims.py').read().split('out=defaultdict')[0])
out=defaultdict(dict)
for fn in sorted(glob.glob('sec/xbrl/*.xml')):
    for name,s,e,dims,v in parse(fn):
        n=name.split(':')[1]
        if n not in ('Revenues','OperatingIncomeLoss'): continue
        dd=dict((a.split(':')[1],m.split(':')[1]) for a,m in dims)
        if 'StatementBusinessSegmentsAxis' in dd and len(dd)<=2:
            key=f"{n}|SEG|{dd['StatementBusinessSegmentsAxis']}|{dd.get('ConsolidationItemsAxis','')}|{s}|{e}"
            out[key][fn[-14:-4]]=v
res={}
for k,d in out.items():
    lastf=max(d); res[k]={'v':d[lastf],'filing':lastf}
json.dump(res,open('sec/segs.json','w'),indent=0)
print(len(res)); print(sorted({k.split('|')[2]+'/'+k.split('|')[3] for k in res}))
