import re, json, glob, sys
from collections import defaultdict
def parse(fn):
    x=open(fn,encoding='utf-8',errors='ignore').read()
    ctx={}
    for m in re.finditer(r'<(?:xbrli:)?context id="([^"]+)">(.*?)</(?:xbrli:)?context>', x, re.S):
        cid,b=m.group(1),m.group(2)
        dims=tuple(sorted(re.findall(r'<xbrldi:explicitMember dimension="([^"]+)">([^<]+)</xbrldi:explicitMember>', b)))
        st=re.search(r'<(?:xbrli:)?startDate>([^<]+)<',b); en=re.search(r'<(?:xbrli:)?endDate>([^<]+)<',b); ins=re.search(r'<(?:xbrli:)?instant>([^<]+)<',b)
        ctx[cid]=(st.group(1) if st else None, en.group(1) if en else (ins.group(1) if ins else None), dims)
    facts=[]
    for m in re.finditer(r'<([\w-]+:[\w]+)\s+([^>]*?)contextRef="([^"]+)"([^>]*)>([^<]*)</\1>', x):
        name,cref,val=m.group(1),m.group(3),m.group(5)
        attrs=m.group(2)+m.group(4)
        if cref not in ctx: continue
        try: v=float(val)
        except: continue
        sc=re.search(r'scale="(-?\d+)"',attrs)
        facts.append((name,)+ctx[cref]+(v,))
    return facts
out=defaultdict(dict)
for fn in sorted(glob.glob('sec/xbrl/*.xml')):
    for name,s,e,dims,v in parse(fn):
        if name not in ('us-gaap:Revenues','us-gaap:RevenueFromContractWithCustomerExcludingAssessedTax','us-gaap:OperatingIncomeLoss'): continue
        if not dims: continue
        if len(dims)!=1: continue
        ax,mem=dims[0]
        key=f"{name.split(':')[1]}|{ax.split(':')[1]}|{mem.split(':')[1]}|{s}|{e}"
        out[key][fn[-14:-4]]=v
# keep latest filing value per key
res={}
for k,d in out.items():
    lastf=max(d); res[k]={'v':d[lastf],'filing':lastf,'all':d}
json.dump(res,open('sec/dims.json','w'),indent=0)
axes=defaultdict(set)
for k in res:
    n,ax,mem,s,e=k.split('|'); axes[ax].add(mem)
for a,m in axes.items(): print(a, sorted(m))
