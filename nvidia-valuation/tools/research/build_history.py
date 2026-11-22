import json, os, datetime as dt
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'data', 'history.json')
D=dt.date.fromisoformat
h=json.load(open('sec/hist_raw.json')); dims=json.load(open('sec/dims.json')); segs=json.load(open('sec/segs.json'))
periodic={rd:(f,a,doc) for rd,f,a,doc in json.load(open('sec/periodic.json'))}
M=1e6
def url(acc,doc): return f"https://www.sec.gov/Archives/edgar/data/1045810/{acc.replace('-','')}/{doc}"
PR={ # earnings releases (8-K exhibit 99.1) by quarter label
 'Q4 FY24':('0001045810-24-000028','q4fy24pr.htm','2024-02-21'),
 'Q4 FY25':('0001045810-25-000021','q4fy25pr.htm','2025-02-26'),
 'Q4 FY26':('0001045810-26-000019','q4fy26pr.htm','2026-02-25'),
 'Q1 FY26':('0001045810-25-000115','q1fy26pr.htm','2025-05-28'),
 'Q3 FY27':('0001045810-26-000088','q3fy27pr.htm','2026-11-17'),
}
FIL={'2024-01-28':'2024-02-21','2025-01-26':'2025-02-26','2026-01-25':'2026-02-25'}
def plat(mem,s,e):
    k=f"Revenues|ProductOrServiceAxis|{mem}|{s}|{e}"
    return dims[k]['v']/M if k in dims else None
def seg(mem,s,e,n='Revenues'):
    for m in (mem, mem.replace('Member','SegmentMember')):
        k=f"{n}|SEG|{m}|OperatingSegmentsMember|{s}|{e}"
        if k in segs: return segs[k]['v']/M
    return None
FYS={2022:'2021-02-01',2023:'2022-01-31',2024:'2023-01-30',2025:'2024-01-29',2026:'2025-01-27',2027:'2026-01-26'}
qs=[r for r in h['quarters'] if (r['fy'],r['q'])>=(2024,1)]
def qstart(r):
    if r['q']==1: return FYS[r['fy']]
    prev=[x for x in h['quarters'] if x['fy']==r['fy'] and x['q']==r['q']-1][0]
    return (D(prev['end'])+dt.timedelta(days=1)).isoformat()
PLATS=dict(dc='DataCenterMember',hyper='HyperscaleMember',acie='AICloudsIndustrialEnterpriseMember',edge='EdgeComputingMember',gaming='GamingMember',proviz='ProfessionalVisualizationMember',auto='AutomotiveMember',oem='OEMAndOtherMember',compute='ComputeMember',networking='NetworkingMember')
def platforms(s,e,fy=None,q=None):
    out={k:plat(m,s,e) for k,m in PLATS.items()}
    return out
out_q=[]
for r in qs:
    s=qstart(r); e=r['end']
    o={k:(r[k]/M if isinstance(r.get(k),(int,float)) and k not in ('eps','epsb','fy','q') else r.get(k)) for k in r if k not in ('src',)}
    o['start']=s; o['weeks']=round(((D(e)-D(s)).days+1)/7)
    if o.get('shd'): o['shd']=r['shd']/M
    if o.get('shb'): o['shb']=r['shb']/M
    # platforms
    if r['q']<4:
        o['plat']=platforms(s,e)
        o['seg']={'cn':seg('ComputeAndNetworkingMember',s,e),'gr':seg('GraphicsMember',s,e),'cn_oi':seg('ComputeAndNetworkingMember',s,e,'OperatingIncomeLoss'),'gr_oi':seg('GraphicsMember',s,e,'OperatingIncomeLoss')}
    else:
        fy=r['fy']; fs=FYS[fy]
        p={}
        for k,m in PLATS.items():
            a=plat(m,fs,e); parts=[platforms(qstart(x),x['end'])[k] for x in h['quarters'] if x['fy']==fy and x['q']<4]
            p[k]=None if a is None or None in parts else a-sum(parts)
        o['plat']=p
        sg={}
        for k,(m,n) in {'cn':('ComputeAndNetworkingMember','Revenues'),'gr':('GraphicsMember','Revenues'),'cn_oi':('ComputeAndNetworkingMember','OperatingIncomeLoss'),'gr_oi':('GraphicsMember','OperatingIncomeLoss')}.items():
            a=seg(m,fs,e,n); parts=[seg(m,qstart(x),x['end'],n) for x in h['quarters'] if x['fy']==fy and x['q']<4]
            sg[k]=None if a is None or None in parts else a-sum(parts)
        o['seg']=sg
    # source
    lab=r['label']
    if r['q']<4 and e in periodic:
        f,a,doc=periodic[e]; o['src']={'type':'10-Q','url':url(a,doc),'filed':None,'acc':a}
    elif r['q']==4:
        a,doc,fd=PR[lab]; o['src']={'type':'Q4 derived: 10-K full year less Q1–Q3 10-Qs; EPS from earnings release','url':url(*periodic[e][1:]) ,'pr':url(a,doc),'filed':fd}
    out_q.append(o)
# filing dates for 10-Q/10-K from submissions
sub=json.load(open('sec/submissions.json'))['filings']['recent']
fdate={sub['accessionNumber'][i]:sub['filingDate'][i] for i in range(len(sub['form']))}
for o in out_q:
    if o['src'].get('acc'): o['src']['filed']=fdate.get(o['src']['acc'])
# overrides: Q4 EPS & shares from earnings releases (split-adjusted)
Q4={'Q4 FY23':(0.057,24770,1414),'Q4 FY24':(0.493,24900,12285),'Q4 FY25':(0.89,24706,22091),'Q4 FY26':(1.76,24432,42960)}
for o in out_q:
    if o['label'] in Q4: o['eps'],o['shd'],o['ni']=Q4[o['label']]
# equity gains: fill from 'Other, net' where untagged; Q3 FY26 and Q4 FY26 from releases
for o in out_q:
    o['eqgain_note']=None
    if o['label']=='Q3 FY26': o['eqgain']=1354.0; o['eqgain_note']='Q3 FY27 release reconciliation'
    elif o['label']=='Q4 FY26': o['eqgain']=8918-(-175+2247+1354); o['eqgain_note']='FY26 10-K total less Q1–Q3'
    elif o.get('eqgain') is None: o['eqgain']=o.get('othnet'); o['eqgain_note']="proxy: 'Other, net' line (mainly investment gains/losses)"
# Q2 FY26 H20 release & Q1 FY26 charge (one-offs, pre-tax, in cost of revenue)
ONE={'Q1 FY26':[{'item':'H20 export-licence charge (excess inventory & purchase obligations), in cost of revenue','pre':-4500,'src':url('0001045810-25-000115','q1fy26pr.htm')}],
     'Q2 FY26':[{'item':'H20 inventory reserve releases, net (derived: $4.3B nine-month net less $4.5B Q1 charge)','pre':200,'src':url('0001045810-26-000088','q3fy27pr.htm')}],
     'Q3 FY27':[{'item':'Legal settlement costs (opex)','pre':-107,'src':url('0001045810-26-000088','q3fy27pr.htm')}]}
for o in out_q: o['oneoffs']=ONE.get(o['label'],[])
# Q3 FY27 manual (earnings release 17 Nov 2026; 10-Q not yet filed)
q3=dict(fy=2027,q=3,label='Q3 FY27',start='2026-07-27',end='2026-10-25',weeks=13,rev=115844,cogs=29168,gp=86676,rd=7454,sga=1702,opex=9156,opinc=77520,nonop=1497,eqgain=1767,eqgain_note='Q3 FY27 release',
  pretax=79017,tax=13730,ni=65287,eps=2.70,epsb=2.71,shd=24186,shb=24106,cfo=48253,capex=4422,princ=54,sbc=2088,da=1254,buyback=22122,div=6026,
  d_ar=18052,d_inv=8148,d_ap=4424,d_prep=1366,d_accr=1651+1897,dtax=676,ar=81033,inv=39724,cash=29089,mktdebt=24423,mkteq=44219,nonmkt=65528,debt_total=32371,equity=265666+1000,
  intinc=None,intexp=None,othnet=None,eqbuy=15696,eqsell=2253,taxpaid=None,assets=372188,ap=21074,oplease=None,
  plat={'dc':107600,'hyper':60100,'acie':47500,'edge':8200,'gaming':None,'proviz':None,'auto':None,'oem':None,'compute':None,'networking':None},
  seg={'cn':106000,'gr':9800,'cn_oi':None,'gr_oi':None},oneoffs=ONE['Q3 FY27'],
  src={'type':'Earnings release (8-K Ex. 99.1) + supplemental info (Ex. 99.3); 10-Q NOT YET FILED','url':url('0001045810-26-000088','q3fy27pr.htm'),'supp':url('0001045810-26-000088','supplementalfinancialinfor.htm'),'cfo':url('0001045810-26-000088','q3fy27cfocommentary.htm'),'filed':'2026-11-17'})
q3['equity']=266666
out_q.append(q3)
# Hyperscale/ACIE on the post-reclassification basis (Q2 FY27 10-Q, Q3 FY27 CFO commentary)
HA={'Q1 FY26':(46428-24168,33780-16928,'derived from 6M FY26 recast in Q2 FY27 10-Q'),'Q2 FY26':(24168,16928,'Q2 FY27 10-Q (recast)'),'Q3 FY26':(35100,16100,'Q3 FY27 CFO commentary (recast, $0.1B rounding)'),
    'Q4 FY26':(33814,28500,'Q1 FY27 10-Q; NOT restated for the Q2 FY27 reclassification'),'Q1 FY27':(43050,32196,'Q2 FY27 10-Q (recast)'),'Q2 FY27':(48710,40313,'Q2 FY27 10-Q'),'Q3 FY27':(60100,47500,'Q3 FY27 CFO commentary ($0.1B rounding)')}
for o in out_q:
    if o['label'] in HA:
        o['plat']['hyper'],o['plat']['acie'],o['plat']['ha_note']=HA[o['label']]
    p=o['plat']
    if p.get('edge') is None and p.get('gaming') is not None:
        p['edge']=sum(p[k] for k in ('gaming','proviz','auto','oem'))
for o in out_q:
    o['fcf']=o['cfo']-o['capex']-(o.get('princ') or 0) if o.get('cfo') is not None and o.get('capex') is not None else None
    o['other_nonop']=o['nonop']-o['eqgain'] if o.get('nonop') is not None and o.get('eqgain') is not None else None
# annual
out_y=[]
for r in h['years']:
    if r['fy']<2022: continue
    o={k:(r[k]/M if isinstance(r.get(k),(int,float)) and k not in ('eps','epsb','fy') else r.get(k)) for k in r if k!='src'}
    o['shd']=r['shd']/M; o['shb']=r['shb']/M
    fs=r['start']; e=r['end']
    o['plat']=platforms(fs,e)
    o['seg']={'cn':seg('ComputeAndNetworkingMember',fs,e),'gr':seg('GraphicsMember',fs,e),'cn_oi':seg('ComputeAndNetworkingMember',fs,e,'OperatingIncomeLoss'),'gr_oi':seg('GraphicsMember',fs,e,'OperatingIncomeLoss')}
    p=o['plat']
    if p.get('edge') is None and p.get('gaming') is not None: p['edge']=sum((p[k] or 0) for k in ('gaming','proviz','auto','oem'))
    f,a,doc=periodic[e]; o['src']={'type':'10-K','url':url(a,doc),'filed':fdate.get(a)}
    o['weeks']=52
    o['fcf']=o['cfo']-o['capex']-(o.get('princ') or 0)
    o['other_nonop']=o['nonop']-o['eqgain']
    o['oneoffs']=[]
    out_y.append(o)
for o in out_y:
    if o['label']=='FY2023': o['oneoffs']=[{'item':'Arm acquisition termination cost (opex, Q1 FY23)','pre':-1353,'src':url(*periodic['2023-01-29'][1:])}]
    if o['label']=='FY2026': o['oneoffs']=[{'item':'H20 charges/(releases), net, in cost of revenue','pre':-4300,'src':url('0001045810-26-000019','q4fy26pr.htm')}]
    if o['label']=='FY2026':
        o['plat']['hyper']=sum(x['plat']['hyper'] for x in out_q if x['fy']==2026); o['plat']['acie']=sum(x['plat']['acie'] for x in out_q if x['fy']==2026); o['plat']['ha_note']='sum of quarters; Q4 not restated for Q2 FY27 reclassification'
json.dump({'quarters':out_q,'years':out_y},open(OUT,'w'),indent=1)
for o in out_q[-15:]:
    print(o['label'],o['start'],o['end'],o['weeks'],'rev',round(o['rev']),'ni',round(o['ni']),'eps',o['eps'],'shd',o['shd'],'fcf',o['fcf'] and round(o['fcf']),'eqg',round(o['eqgain']),'dc',o['plat']['dc'],'edge',o['plat']['edge'],'hyp',o['plat']['hyper'],'cn',o['seg']['cn'],'gr',o['seg']['gr'])
for o in out_y: print(o['label'],'rev',round(o['rev']),'ni',round(o['ni']),'eps',o['eps'],'fcf',round(o['fcf']),'dc',o['plat']['dc'],'edge',o['plat']['edge'],'cn',o['seg']['cn'])
# post-process: explicit other operating expense lines (FY23 Arm termination)
h2=json.load(open(OUT))
for r in h2['quarters']+h2['years']:
    d=r['opex']-r['rd']-r['sga']; r['other_opex']=round(d) if abs(d)>1.5 else 0
    if r['other_opex']: r['other_opex_label']='Arm acquisition termination cost'
json.dump(h2,open(OUT,'w'),indent=1)
