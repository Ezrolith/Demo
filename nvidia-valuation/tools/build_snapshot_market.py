"""Builds data/snapshot.json: market data, share counts, investments, commitments,
consensus, events and the source register. Figures are in $ millions unless noted.
Run from the scratchpad that holds the downloaded filings (see README)."""
import json, sys, os
OUT = os.path.join(os.path.dirname(__file__), '..', 'data', 'snapshot.json')
E = lambda acc, doc: f"https://www.sec.gov/Archives/edgar/data/1045810/{acc.replace('-','')}/{doc}"
S = {  # source register
 'q3pr':   dict(t='Q3 FY27 earnings release (8-K Ex. 99.1)', d='2026-11-17', u=E('0001045810-26-000088','q3fy27pr.htm'), k='filing'),
 'q3cfo':  dict(t='Q3 FY27 CFO commentary (8-K Ex. 99.2)', d='2026-11-17', u=E('0001045810-26-000088','q3fy27cfocommentary.htm'), k='filing'),
 'q3supp': dict(t='Q3 FY27 supplemental financial information (8-K Ex. 99.3)', d='2026-11-17', u=E('0001045810-26-000088','supplementalfinancialinfor.htm'), k='filing'),
 'q2q':    dict(t='Form 10-Q, quarter ended 26 Jul 2026 (latest 10-Q)', d='2026-08-26', u=E('0001045810-26-000075','nvda-20260726.htm'), k='filing'),
 'q1q':    dict(t='Form 10-Q, quarter ended 26 Apr 2026', d='2026-05-20', u=E('0001045810-26-000052','nvda-20260426.htm'), k='filing'),
 'k26':    dict(t='Form 10-K, fiscal year ended 25 Jan 2026', d='2026-02-25', u=E('0001045810-26-000021','nvda-20260125.htm'), k='filing'),
 '13f':    dict(t='Form 13F-HR, holdings at 30 Sep 2026', d='2026-11-16', u=E('0001045810-26-000084','xslForm13F_X02/primary_doc.xml'), k='filing'),
 '13g':    dict(t='Schedule 13G filed by NVIDIA on Nebius Group', d='2026-07-20', u=E('0001045810-26-000062','xslSCHEDULE_13G_X01/primary_doc.xml'), k='filing'),
 'ceo8k':  dict(t='8-K Item 5.02: CEO resignation, interim CEO, board chair', d='2026-11-12', u=E('0001045810-26-000082','nvda-20261111.htm'), k='filing'),
 'sb8k':   dict(t='8-K Items 1.01/2.03: SB Energy residual value guaranties (OpenAI tenant)', d='2026-08-17', u=E('0001045810-26-000069','nvda-20260817.htm'), k='filing'),
 'hf8k':   dict(t='8-K Item 8.01: agreement to acquire Hugging Face', d='2026-09-03', u=E('0001045810-26-000078','nvda-20260902.htm'), k='filing'),
 'ant424': dict(t='Anthropic, PBC final prospectus (424B4): concurrent private placement', d='2026-11-19', u='https://www.sec.gov/Archives/edgar/data/2130357/000162828026074944/anthropicpbc-424b4.htm', k='filing'),
 'crwv8k': dict(t='CoreWeave 8-K: NVIDIA order to buy residual unsold capacity', d='2025-09-15', u='https://www.sec.gov/Archives/edgar/data/1769628/000176962825000047/crwv-20250909.htm', k='filing'),
 'q1fy26pr': dict(t='Q1 FY26 earnings release (H20 charge)', d='2025-05-28', u=E('0001045810-25-000115','q1fy26pr.htm'), k='filing'),
 'board1': dict(t='NVIDIA board statement: independent investigation', d='2026-11-08', u='https://nvidianews.nvidia.com/news/statement-from-nvidia-board-of-directors', k='company'),
 'board2': dict(t='Statement from the independent members of the NVIDIA board (counsel retained)', d='2026-11-10', u='https://investor.nvidia.com/news/press-release-details/2026/Statement-from-the-Independent-Members-of-the-NVIDIA-Board/default.aspx', k='company'),
 'call':   dict(t='Q3 FY27 earnings call transcript (Quartr via StockAnalysis)', d='2026-11-17', u='https://stockanalysis.com/stocks/nvda/transcripts/739383-q3-2027/', k='transcript'),
 'yq':     dict(t='Yahoo Finance quote & daily history (Nasdaq official close)', d='2026-11-20', u='https://finance.yahoo.com/quote/NVDA/history/', k='market'),
 'yest':   dict(t='Yahoo Finance analyst estimates (consensus mean, adjusted basis)', d='2026-11-22', u='https://finance.yahoo.com/quote/NVDA/analysis/', k='consensus'),
 'fool20': dict(t='Motley Fool: SEC reportedly probes Nvidia accounting (citing Reuters)', d='2026-11-20', u='https://www.fool.com/investing/2026/11/20/nvidia-stock-plunge-wipes-out-nearly-usd500-billion-in-one-day-as-sec-reportedly-probes-its-accounting/', k='media'),
 'foolmkt':dict(t='Motley Fool market close report, 20 Nov 2026', d='2026-11-20', u='https://www.fool.com/coverage/stock-market-today/2026/11/20/stock-market-today-nov-20-nvidia-s-usd2-5-trillion-rout-deepens-as-sec-accounting-probe-adds-to-wall-street-s-ai-sell-off/', k='media'),
 'foolwhy':dict(t='Motley Fool: why Nvidia stock crashed on Friday (California AG subpoena)', d='2026-11-20', u='https://www.fool.com/investing/2026/11/20/here-is-why-nvidia-stock-crashed-on-friday/', k='media'),
 'aj':     dict(t='Al Jazeera: why did Jensen Huang resign', d='2026-11-12', u='https://www.aljazeera.com/news/2026/11/12/why-did-nvidia-ceo-jensen-huang-resign-and-who-is-colette-kress', k='media'),
 'cnbcoai':dict(t='CNBC: Huang says $30B OpenAI investment "might be the last"', d='2026-03-04', u='https://www.cnbc.com/2026/03/04/nvidia-huang-openai-investment.html', k='media'),
 'cnbcant':dict(t='CNBC: Anthropic IPO raises $81.3B at $83 a share', d='2026-11-18', u='https://www.cnbc.com/2026/11/18/anthropic-ipo-ai-offering-price.html', k='media'),
 'tnx':    dict(t='US 10-year Treasury yield (^TNX), Yahoo Finance', d='2026-11-20', u='https://finance.yahoo.com/quote/%5ETNX/', k='market'),
}
price = dict(close=125.53, date='2026-11-20', prev=145.98, chg_pct=-14.01, record_close=239.24, record_date='2026-10-06', high52=243.37, low52=124.50, low52_date='2026-11-20', src='yq', xcheck='foolmkt')
shares = dict(outstanding=24147, outstanding_date='2026-07-26', outstanding_src='q2q', outstanding_note="Statement of shareholders' equity, 10-Q for the quarter ended 26 Jul 2026. The Q3 count is undisclosed until the Q3 10-Q is filed.",
  cover=24100, cover_date='2026-08-21',
  q3_diluted_wavg=24186, q3_basic_wavg=24106, q3_src='q3pr',
  q3_buyback_cash=22122, q3_avg_price=219.82,
  est_retired=round(22122/219.82), est_issued=30)
shares['est_oct25'] = shares['outstanding'] - shares['est_retired'] + shares['est_issued']
mc = price['close']*shares['outstanding']
# Balance sheet at 25 Oct 2026 (Q3 supplemental)
bs = dict(date='2026-10-25', src='q3supp', cash=29089, cash_tbills=14283, cash_agency=918, cash_mmf=12320, mkt_debt=24423, mkt_debt_treas=20274, mkt_debt_agency=678, conv_debt=3471,
  mkt_equity_current=44219, mkt_equity_lt_other_assets=4669, listed_L1=38372, listed_L2=10516, nonmkt_total=65528, private_equity=61650,
  ar=81033, inv=39724, ap=21074, accrued=33287, debt_lt=32371, debt_st=0, oplease_lt=5777, equity=266666, total_assets=372188,
  groq_payable=986, groq_payable_date='2026-07-26', groq_src='q2q')
bs['cash_and_treasuries'] = bs['cash'] + bs['mkt_debt_treas'] + bs['mkt_debt_agency']
# Listed holdings
P20 = dict(SPCX=127.79, INTC=51.28, CRWV=39.51, COHR=187.22, SNPS=396.17, NOK=6.88, NBIS=81.31, GENB=9.54, ANT=88.91)
P23 = dict(SPCX=147.49, INTC=86.96, CRWV=54.24, COHR=209.29, SNPS=430.14, NOK=8.14, NBIS=158.74, GENB=12.41)
listed = [
 dict(name='SpaceX (Space Exploration Technologies)', tk='SPCX', what='Class A common', sh=130472925, v13f=19683, rel='Customer ("SpaceXSI" compute partner); stake traces to NVIDIA\'s earlier xAI investment (press reports)', src='13f'),
 dict(name='Intel', tk='INTC', what='Common stock', sh=161082488, v13f=19367, rel='Product partner and competitor; NVIDIA agreed in Sept 2025 to invest $5B. Holding fell from 214.8M shares (30 Jun) to 161.1M (30 Sep); NVIDIA has not explained the change', src='13f'),
 dict(name='CoreWeave', tk='CRWV', what='Class A common', sh=47213353, v13f=4113, rel='Large customer; NVIDIA must buy its unsold capacity under a $6.3B order to Apr 2032', src='13f'),
 dict(name='Coherent', tk='COHR', what='Common stock', sh=7788161, v13f=2242, rel='Supplier (optical components)', src='13f'),
 dict(name='Synopsys', tk='SNPS', what='Common stock', sh=4354077, v13f=1894, rel='Supplier (chip-design software) and partner', src='13f'),
 dict(name='Nokia', tk='NOK', what='Sponsored ADRs', sh=72859751, v13f=739, rel='Partner/customer (AI-RAN). ADRs fell from 166.4M (30 Jun) to 72.9M (30 Sep)', src='13f'),
 dict(name='Nebius Group', tk='NBIS', what='Class A ordinary shares', sh=1190476, v13f=281, rel='Customer (AI cloud)', src='13f'),
 dict(name='Nebius Group (pre-funded warrant)', tk='NBIS', what='Pre-funded warrant over Class A shares (acquired 11 Mar 2026; exercisable from 11 Sep 2026)', sh=21065936, v13f=None, rel='Customer (AI cloud). Not a 13F security; disclosed in NVIDIA\'s Schedule 13G', src='13g', disclosed='2026-07-20', asof='2026-07-13'),
 dict(name='Generate Biomedicines', tk='GENB', what='Common shares', sh=833325, v13f=12.5, rel='Healthcare AI start-up', src='13f'),
]
for h in listed:
    h.setdefault('disclosed','2026-11-16'); h.setdefault('asof','2026-09-30')
    h['px20']=P20[h['tk']]; h['val20']=round(h['sh']*P20[h['tk']]/1e6,1); h['val23']=round(h['sh']*P23[h['tk']]/1e6,1)
ant = dict(name='Anthropic', tk='ANT', what='Class N common (non-voting), concurrent private placement at the $83 IPO price', sh=120481927, cost=10000, px20=P20['ANT'], val20=round(120481927*P20['ANT']/1e6,1),
  disclosed='2026-11-19', asof='2026-11-19', src='ant424', rel='Customer (Claude runs partly on NVIDIA GPUs via cloud providers; Nov 2025 pledge of up to 1GW). Bought after NVIDIA\'s quarter-end, so not in the 25 Oct balance sheet; paid in cash in Q4. Restricted securities, not locked up',
  note='NVIDIA\'s earlier, pre-IPO Anthropic stake (from its Nov 2025 pledge of up to $10B, partly invested in Feb 2026 per press reports) is undisclosed. It sat in private securities at 25 Oct and becomes listed after the 19 Nov IPO.')
ident23 = sum(h['val23'] for h in listed)
listed_bs = bs['listed_L1'] + bs['listed_L2']
inv = dict(listed=listed, anthropic=ant, listed_bs=listed_bs, ident_at_oct23=round(ident23,1), unidentified_listed=round(listed_bs-ident23,1),
  ident_now=round(sum(h['val20'] for h in listed),1),
  private=dict(total=bs['nonmkt_total'], private_equity=bs['private_equity'], other=bs['nonmkt_total']-bs['private_equity'],
    equity_method=3300, equity_method_date='2026-07-26', vie_max_loss=4700,
    cum_unreal_gain=9900, cum_impair=2200,
    openai=dict(reported_cost=30000, src='cnbcoai', note='Press reports (Feb–Mar 2026) of a ~$30B investment at a $730B pre-money valuation. NVIDIA\'s filings do not itemise it; carrying value undisclosed.'),
    roll_q3=dict(begin=47898, additions=15431, gains=804, reclass=-637, impair=-1846, end=61650),
    roll_9m=dict(begin=22251, additions=46436, gains=8308, reclass=-13349, impair=-1996, end=61650)),
  gains=dict(q3=dict(total=1767, public=2800, private=-1000, private_impair=-1800, public_unreal_held=2300),
             m9=dict(total=25474, public_unreal_held=14600, private_unreal=8308, private_impair=-1996),
             proceeds_9m=9493, purchases_9m=58100, proceeds_q3=2253, purchases_q3=15696),
  lockup=dict(short_term=21000, lt_dec2027=4669))
# commitments (Q3 CFO commentary, $B) and Q2 10-Q comparatives
com = dict(asof='2026-10-25', src='q3cfo', cols=['Rest of FY27','FY28','FY29','FY30','FY31','FY32+','Total'],
 rows=[ dict(k='Supply and capacity', v=[69,203,92,10,8,8,390], q2=279, status='Binding purchase obligations; some agreements can be cancelled, rescheduled or adjusted before firm orders are placed'),
        dict(k='Cloud service agreements', v=[2,7,7,6,4,2,28], q2=29, status='Binding; reduced if the cloud provider sells the capacity to others'),
        dict(k='Data-centre leases not yet commenced', v=[0,1,2,4,4,63,74], q2=45, status='Signed leases starting Q4 FY27 to FY33, terms up to 20 years; NVIDIA may assign some to third parties'),
        dict(k='Equity investment commitments', v=[5,11,2,2,0,0,20], q2=25, status='Conditional: subject to contingencies'),
        dict(k='Capital expenditure', v=[6,0,0,0,0,0,6], q2=8, status='Binding orders for equipment and infrastructure')],
 total=518,
 neocloud=dict(v=[0,6,7,6,5,8,32], q2=36, status='Conditional: takes effect only if the neocloud secures financing and the capacity is deployed, operational and accepted by NVIDIA'),
 guarantees=[dict(k='Land, power & shell guarantees for neoclouds', v=3.5, status='Pays if partner defaults on data-centre lease obligations'),
             dict(k='SB Energy credit support (OpenAI is the tenant)', v=105.0, status='Builds phase by phase from FY2029 as each of nine buildings is ready; declines over each 20-year lease; ends if OpenAI gains a satisfactory credit rating; OpenAI must reimburse NVIDIA'),
             dict(k='Power & systems credit support', v=9.5, status='New in Q3; counterparties undisclosed')],
 guarantees_total=118.0, guarantees_q2=108.5, guarantees_paid=0)
consensus = dict(src='yest', retrieved='2026-11-22', basis='Adjusted (non-GAAP). Since Q1 FY27 NVIDIA\'s non-GAAP figures include stock-based compensation; they exclude investment gains/losses and acquisition costs.',
 fy27=dict(period='FY2027 (Feb 2026 – Jan 2027, 53 weeks)', eps=9.67, lo=9.39, hi=10.52, n=53, rev=423754, eps_90d=9.01),
 fy28=dict(period='FY2028 (Feb 2027 – Jan 2028)', eps=16.61, lo=12.27, hi=18.79, n=55, rev=725522, eps_90d=13.00, eps_60d=15.68, eps_30d=15.91, eps_7d=15.91),
 q4=dict(period='Q4 FY2027', eps=2.88, rev=130814, n=42),
 targets=dict(mean=244.18, median=235.0, hi=425.0, lo=130.0, n=56),
 recs=dict(strongBuy=11, buy=34, hold=16, sell=2, prior_month=dict(strongBuy=10, buy=49, hold=2, sell=1)))
guidance = dict(src='q3pr', q4_rev=130000, q4_rev_band=0.03, q4_gm=(0.71,0.72), q4_opex_gaap=11000, q4_opex_ng=10700, fy27_tax=(0.16,0.18), q4_weeks=14,
  fy28_growth=0.75, fy28_growth_prior=0.70, fy28_gm=(0.72,0.73), call_src='call', china_excluded=True)
events = [
 dict(d='2026-10-06', k='market', t='Record close of $239.24 (intraday high $243.37).', s='yq'),
 dict(d='2026-11-08', k='company', t='Board opens an independent investigation after reports that CEO Jensen Huang was the target of a foreign intelligence effort; says it has no reason to believe national security or company secrets were compromised.', s='board1'),
 dict(d='2026-11-10', k='company', t='Independent directors retain former acting US Attorney Joon H. Kim and Wachtell, Lipton, Rosen & Katz.', s='board2'),
 dict(d='2026-11-11', k='filing', t='Board accepts Huang\'s resignation as CEO and director, effective immediately. CFO Colette Kress becomes interim CEO (and stays CFO); Harvey C. Jones becomes board chair. No reason given in the filing; on the call the chair cited "personal behavior inconsistent with the company\'s code of conduct".', s='ceo8k'),
 dict(d='2026-11-17', k='filing', t='Q3 FY27 results: revenue $115.8B (+103% y/y). Q4 guide $130B. 10-Q not filed; "we plan to file our 10-Q in the coming weeks". New National Security and Export Control Oversight Committee.', s='q3pr'),
 dict(d='2026-11-17', k='transcript', t='Interim CEO guides FY2028 revenue growth of ~75% (was ~70%) and gross margin of 72–73%; says new US export controls were released that week.', s='call'),
 dict(d='2026-11-19', k='filing', t='Anthropic IPO prices at $83; NVIDIA buys 120.5M Class N shares (~$10.0B) in a concurrent private placement.', s='ant424'),
 dict(d='2026-11-19', k='media', t='California Attorney General serves an investigative subpoena on NVIDIA relating to the Huang matter and whether investors were misled (reported).', s='foolwhy'),
 dict(d='2026-11-20', k='media', t='Reuters (two people briefed) reports SEC enforcement staff are examining potential accounting issues; scope and start date unknown. SEC declined to comment. Stock closes $125.53 (−14.0%); Nasdaq −5.1%.', s='fool20'),
]
macro = dict(ust10=4.912, ust10_date='2026-11-20', src='tnx', nasdaq_day=-5.13, sp500_day=-3.82)
snap = dict(asof='2026-11-22', price=price, shares=shares, market_cap=round(mc), bs=bs, investments=inv, commitments=com, consensus=consensus,
  guidance=guidance, events=events, macro=macro, sources=S,
  other=dict(hf_price=11900, hf_retention=1000, hf_src='hf8k', hf_close='first half of calendar 2027 (pending approvals; DOJ review reported)',
    crwv_backstop=6300, crwv_term='to 13 Apr 2032', crwv_src='crwv8k', dividend_q=0.25, dividend_raised='2026-05-18', buyback_remaining=227300,
    dso_q3=64, ar_top2=(18,17), rev_top3=(14,11,11), china_q3=11050, hopper_china_q3=2400, frontier_labs_dc_share=0.15))
json.dump(snap, open(OUT,'w'), indent=1)
print('market cap', round(mc), 'cash&treasuries', bs['cash_and_treasuries'], 'listed BS', listed_bs, 'ident Oct23', round(ident23), 'unident', round(listed_bs-ident23), 'ident now', inv['ident_now'], 'ANT', ant['val20'], 'est shares Oct25', shares['est_oct25'])
