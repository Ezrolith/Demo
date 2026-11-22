import json, re, glob, datetime as dt
from collections import defaultdict
D=dt.date.fromisoformat
cf=json.load(open('sec/companyfacts.json'))['facts']['us-gaap']
periodic=json.load(open('sec/periodic.json'))  # (reportDate, form, acc, doc)
ACC={rd:(form,acc,doc) for rd,form,acc,doc in periodic}
SPLITS=[(D('2021-07-20'),4),(D('2024-06-10'),10)]
def sf(filed):
    f=1
    for d0,r in SPLITS:
        if D(filed)<d0: f*=r
    return f
FYE={2021:'2021-01-31',2022:'2022-01-30',2023:'2023-01-29',2024:'2024-01-28',2025:'2025-01-26',2026:'2026-01-25'}
FYS={y:(D(FYE[y-1])+dt.timedelta(days=1)).isoformat() for y in FYE if y-1 in FYE}
FYS[2021]='2020-01-27'; FYS[2027]='2026-01-26'
# quarter ends
QE={}
for x in cf['Revenues']['units']['USD']:
    if x.get('start') and 80<(D(x['end'])-D(x['start'])).days<100:
        QE[(x['start'],x['end'])]=1
def fy_of(end):
    for y in sorted(FYE):
        if D(end)<=D(FYE[y]): return y
    return 2027
QUARTERS=[]
for (s,e) in sorted(QE,key=lambda k:k[1]):
    y=fy_of(e); q=round((D(e)-D(FYS[y])).days/91)
    QUARTERS.append(dict(fy=y,q=q,start=s,end=e))
for y in range(2021,2027):
    QUARTERS.append(dict(fy=y,q=4,start=None,end=FYE[y]))
QUARTERS.sort(key=lambda r:r['end'])
def getf(concept, s, e, kind='usd'):
    if concept not in cf: return None
    best=None
    for u,arr in cf[concept]['units'].items():
        for x in arr:
            if x.get('start')==s and x['end']==e:
                if best is None or x['filed']>best['filed']: best=x
    if best is None: return None
    v=best['val']; f=sf(best['filed'])
    if kind=='sh': v*=f
    if kind=='eps': v/=f
    return v
def geti(concept, e):
    if concept not in cf: return None
    best=None
    for u,arr in cf[concept]['units'].items():
        for x in arr:
            if 'start' not in x and x['end']==e:
                if best is None or x['filed']>best['filed']: best=x
    return best['val'] if best else None
# nvda custom from instances
def inst_facts(fn):
    x=open(fn,encoding='utf-8',errors='ignore').read()
    ctx={}
    for m in re.finditer(r'<(?:xbrli:)?context id="([^"]+)">(.*?)</(?:xbrli:)?context>', x, re.S):
        cid,b=m.group(1),m.group(2)
        if 'explicitMember' in b: continue
        st=re.search(r'<(?:xbrli:)?startDate>([^<]+)<',b); en=re.search(r'<(?:xbrli:)?endDate>([^<]+)<',b); ins=re.search(r'<(?:xbrli:)?instant>([^<]+)<',b)
        ctx[cid]=(st.group(1) if st else None, en.group(1) if en else ins.group(1))
    out={}
    for m in re.finditer(r'<(nvda:\w+)\s+[^>]*?contextRef="([^"]+)"[^>]*>([^<]*)</\1>', x):
        if m.group(2) in ctx:
            try: out[(m.group(1),)+ctx[m.group(2)]]=float(m.group(3))
            except: pass
    return out
NV={}
for fn in sorted(glob.glob('sec/xbrl/*.xml')):
    NV.update(inst_facts(fn))
def getnv(concept, s, e):
    return NV.get(('nvda:'+concept, s, e))
FLOW=dict(rev='Revenues',cogs='CostOfRevenue',gp='GrossProfit',rd='ResearchAndDevelopmentExpense',sga='SellingGeneralAndAdministrativeExpense',
  opex='OperatingExpenses',opinc='OperatingIncomeLoss',intinc='InvestmentIncomeInterest',othnet='OtherNonoperatingIncomeExpense',nonop='NonoperatingIncomeExpense',
  pretax='IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest',tax='IncomeTaxExpenseBenefit',ni='NetIncomeLoss',
  eqgain='GainLossOnInvestments')
CASH=dict(cfo='NetCashProvidedByUsedInOperatingActivities',capex='PaymentsToAcquireProductiveAssets',sbc='ShareBasedCompensation',buyback='PaymentsForRepurchaseOfCommonStock',
  div='PaymentsOfDividends',da='DepreciationDepletionAndAmortization',d_ar='IncreaseDecreaseInAccountsReceivable',d_inv='IncreaseDecreaseInInventories',d_ap='IncreaseDecreaseInAccountsPayable',
  d_prep='IncreaseDecreaseInPrepaidDeferredExpenseAndOtherAssets',d_accr='IncreaseDecreaseInAccruedLiabilitiesAndOtherOperatingLiabilities',dtax='DeferredIncomeTaxExpenseBenefit',
  taxpaid='IncomeTaxesPaidNet')
CASH_ALT=dict(capex=['PaymentsToAcquirePropertyPlantAndEquipment'])
NVCASH=dict(princ='PaymentsForFinancedPropertyPlantAndEquipmentAndIntangibleAssetsFinancingActivities',eqbuy='PaymentsToAcquireEquitySecurities',eqsell='ProceedsFromSaleOfEquitySecurities')
INST=dict(cash='CashAndCashEquivalentsAtCarryingValue',mktdebt='DebtSecuritiesCurrent',mkteq='EquitySecuritiesFvNi',ar='AccountsReceivableNetCurrent',inv='InventoryNet',
  assets='Assets',equity='StockholdersEquity',ap='AccountsPayableCurrent',debt_lt='LongTermDebtNoncurrent',debt_cur='LongTermDebtCurrent',debt_total='LongTermDebt',
  oplease='OperatingLeaseLiability',nonmkt_priv='EquitySecuritiesWithoutReadilyDeterminableFairValueAmount',mktsec='MarketableSecuritiesCurrent')
def interest_exp(s,e):
    for c in ('InterestExpenseNonoperating','InterestExpense'):
        v=getf(c,s,e)
        if v is not None: return v
    return None
def ytd_start(fy): return FYS[fy]
rows=[]
for Q in QUARTERS:
    fy,q,s,e=Q['fy'],Q['q'],Q['start'],Q['end']
    if fy<2021: continue
    r=dict(fy=fy,q=q,end=e,label=f"Q{q} FY{str(fy)[2:]}")
    # flows
    for k,c in FLOW.items():
        if q<4: v=getf(c,s,e)
        else:
            fyv=getf(c,FYS[fy],e); qs=[getf(c,x['start'],x['end']) for x in QUARTERS if x['fy']==fy and x['q']<4]
            v=None if fyv is None or any(z is None for z in qs) else fyv-sum(qs)
        r[k]=v
    iv=lambda s_,e_: interest_exp(s_,e_)
    if q<4: r['intexp']=iv(s,e)
    else:
        fyv=iv(FYS[fy],e); qs=[iv(x['start'],x['end']) for x in QUARTERS if x['fy']==fy and x['q']<4]
        r['intexp']=None if fyv is None or None in qs else fyv-sum(qs)
    # per share & shares
    if q<4:
        r['eps']=getf('EarningsPerShareDiluted',s,e,'eps'); r['epsb']=getf('EarningsPerShareBasic',s,e,'eps')
        r['shd']=getf('WeightedAverageNumberOfDilutedSharesOutstanding',s,e,'sh'); r['shb']=getf('WeightedAverageNumberOfSharesOutstandingBasic',s,e,'sh')
    # cash flows (YTD differencing)
    def ytd(c, upto_q, nv=False):
        ends=[x for x in QUARTERS if x['fy']==fy and x['q']==upto_q]
        if not ends: return None
        ee=ends[0]['end']
        if nv: return getnv(c, FYS[fy], ee)
        v=getf(c, FYS[fy], ee)
        if v is None and c in sum(CASH_ALT.values(),[]): return None
        return v
    for k,c in list(CASH.items())+[(k,c) for k,c in NVCASH.items()]:
        nv = k in NVCASH
        cur=ytd(c,q,nv)
        if cur is None and k in CASH_ALT:
            for alt in CASH_ALT[k]:
                cur=ytd(alt,q)
                if cur is not None: break
        if q==1: v=cur
        else:
            prev=ytd(c,q-1,nv)
            if prev is None and k in CASH_ALT:
                for alt in CASH_ALT[k]:
                    prev=ytd(alt,q-1)
                    if prev is not None: break
            v=None if cur is None or prev is None else cur-prev
        r[k]=v
    for k,c in INST.items(): r[k]=geti(c,e)
    if r.get('nonmkt_priv') is None: r['nonmkt_priv']=None
    r['nonmkt']=NV.get(('nvda:NonMarketableSecurities',None,e))
    fa=ACC.get(e)
    r['src']={'form':fa[0],'acc':fa[1],'doc':fa[2]} if fa else None
    rows.append(r)
# annual
years=[]
for y in range(2021,2027):
    r=dict(fy=y,label=f"FY{y}",end=FYE[y],start=FYS[y])
    for k,c in FLOW.items(): r[k]=getf(c,FYS[y],FYE[y])
    r['intexp']=interest_exp(FYS[y],FYE[y])
    r['eps']=getf('EarningsPerShareDiluted',FYS[y],FYE[y],'eps'); r['epsb']=getf('EarningsPerShareBasic',FYS[y],FYE[y],'eps')
    r['shd']=getf('WeightedAverageNumberOfDilutedSharesOutstanding',FYS[y],FYE[y],'sh'); r['shb']=getf('WeightedAverageNumberOfSharesOutstandingBasic',FYS[y],FYE[y],'sh')
    for k,c in CASH.items():
        v=getf(c,FYS[y],FYE[y])
        if v is None and k in CASH_ALT:
            for alt in CASH_ALT[k]:
                v=getf(alt,FYS[y],FYE[y])
                if v is not None: break
        r[k]=v
    for k,c in NVCASH.items(): r[k]=getnv(c,FYS[y],FYE[y])
    for k,c in INST.items(): r[k]=geti(c,FYE[y])
    r['nonmkt']=NV.get(('nvda:NonMarketableSecurities',None,FYE[y]))
    fa=ACC.get(FYE[y]); r['src']={'form':fa[0],'acc':fa[1],'doc':fa[2]} if fa else None
    years.append(r)
json.dump({'quarters':rows,'years':years},open('sec/hist_raw.json','w'),indent=1)
M=1e6
def f(r,k):
    v=r.get(k)
    if v is None: return f"{k}=NA"
    if k in ('eps','epsb'): return f"{k}={v:.3f}"
    return f"{k}={v/M:,.0f}"
K=['rev','gp','opex','opinc','nonop','eqgain','tax','ni','eps','shd','cfo','capex','princ','sbc','buyback','div','d_ar','d_inv','d_ap']
for r in rows[-16:]: print(r['label'], r['end'], ' '.join(f(r,k) for k in K))
for r in years: print(r['label'], ' '.join(f(r,k) for k in K))
