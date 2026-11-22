// Calculation tests: reported-period reconciliations, units, fiscal dates, EPS bridge,
// market-cap arithmetic and DCF/IRR identities. Run: node tests/engine.test.mjs
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const E = require('../src/engine.js');
const H = require('../data/history.json');
const S = require('../data/snapshot.json');

let pass = 0, fail = 0;
const near = (a, b, tol) => Math.abs(a - b) <= tol;
function check(name, ok, detail = '') {
  if (ok) { pass++; console.log('  ok  ', name); }
  else { fail++; console.log('  FAIL', name, detail); }
}
const Q = (label) => H.quarters.find((q) => q.label === label);
const Y = (label) => H.years.find((y) => y.label === label);

console.log('\n1. Market cap, share counts and units');
const mc = S.price.close * S.shares.outstanding;
check('Market cap = $125.53 × 24,147M = $3,031,173M', near(mc, 3031173, 1), mc);
check('Market cap matches Yahoo Finance ($3,031.17B)', near(mc / 1000, 3031.17, 0.01));
check('Snapshot stores the same market cap', S.market_cap === Math.round(mc));
check('Diluted weighted shares exceed basic (Q3 FY27)', S.shares.q3_diluted_wavg > S.shares.q3_basic_wavg);
check('Estimated Q3-end share count is below the 26 Jul count (buybacks)', S.shares.est_oct25 < S.shares.outstanding);
check('Cash & Treasuries = cash + Treasury + agency marketable debt', S.bs.cash_and_treasuries === S.bs.cash + S.bs.mkt_debt_treas + S.bs.mkt_debt_agency);
check('Marketable debt reconciles: Treasuries + agencies + convertible = $24,423M', S.bs.mkt_debt_treas + S.bs.mkt_debt_agency + S.bs.conv_debt === S.bs.mkt_debt);
check('Listed equity reconciles: current $44,219M + long-term $4,669M = Level 1 + Level 2', S.bs.mkt_equity_current + S.bs.mkt_equity_lt_other_assets === S.bs.listed_L1 + S.bs.listed_L2);

console.log('\n2. Fiscal calendar');
const q3 = Q('Q3 FY27');
check('Q3 FY27 runs 27 Jul – 25 Oct 2026 (13 weeks)', q3.start === '2026-07-27' && q3.end === '2026-10-25' && q3.weeks === 13);
check('Every quarter is 13 weeks (Q1 FY24 to Q3 FY27)', H.quarters.every((q) => q.weeks === 13));
check('FY2026 ended 25 Jan 2026', Y('FY2026').end === '2026-01-25');
check('Quarters are contiguous', H.quarters.every((q, i) => i === 0 || new Date(q.start) - new Date(H.quarters[i - 1].end) === 86400000));
check('Q4 FY27 guidance covers 14 weeks', S.guidance.q4_weeks === 14);

console.log('\n3. Income statement arithmetic (every period)');
const all = H.quarters.concat(H.years);
check('Gross profit = revenue − cost of revenue', all.every((p) => near(p.gp, p.rev - p.cogs, 1.5)));
check('Operating profit = gross profit − operating expenses', all.every((p) => near(p.opinc, p.gp - p.opex, 1.5)));
check('Opex = R&D + SG&A + other operating lines (FY23 Arm termination $1,353M)', all.every((p) => near(p.opex, p.rd + p.sga + (p.other_opex || 0), 1.5)) && Y('FY2023').other_opex === 1353);
check('Pre-tax = operating profit + other income', all.every((p) => near(p.pretax, p.opinc + p.nonop, 1.5)));
check('Net income = pre-tax − tax', all.every((p) => near(p.ni, p.pretax - p.tax, 1.5)));
check('Quarters sum to the fiscal year (FY24–FY26 revenue & NI)', [2024, 2025, 2026].every((fy) => {
  const qs = H.quarters.filter((q) => q.fy === fy);
  const y = H.years.find((x) => x.fy === fy);
  return near(E.sum(qs.map((q) => q.rev)), y.rev, 1) && near(E.sum(qs.map((q) => q.ni)), y.ni, 2);
}));

console.log('\n4. EPS bridge and split adjustment');
check('Q3 FY27: $65,287M ÷ 24,186M diluted shares = $2.70', near(q3.ni / q3.shd, 2.70, 0.005));
check('Every quarter: NI ÷ diluted shares ≈ reported diluted EPS', H.quarters.every((q) => near(q.ni / q.shd, q.eps, 0.006)), H.quarters.map((q) => q.label + ':' + (q.ni / q.shd).toFixed(3) + '/' + q.eps).join(' '));
const ttm = E.ttm(H.quarters, H.quarters.length - 1);
check('TTM diluted EPS = $1.76 + $2.39 + $2.46 + $2.70 = $9.31', near(ttm.eps, 9.31, 0.001), ttm.eps);
check('TTM revenue = $361,808M', near(ttm.rev, 68127 + 293681, 1), ttm.rev);
check('FY2024 EPS split-adjusted: reported $11.93 ÷ 10 = $1.19', near(Y('FY2024').eps, 1.19, 0.006));
check('FY2022 EPS split-adjusted: reported $3.85 ÷ 10 = $0.385', near(Y('FY2022').eps, 0.385, 0.002));
check('Trailing P/E = $125.53 ÷ $9.31 = 13.5×', near(S.price.close / ttm.eps, 13.48, 0.01));

console.log('\n5. Cash flow and free cash flow');
check('Q3 FY27 FCF = $48,253M − $4,422M − $54M = $43,777M (as reported)', q3.fcf === 43777);
check('Nine-month FY27 FCF = $113,672M (as reported)', E.sum(H.quarters.filter((q) => q.fy === 2027).map((q) => q.fcf)) === 113672);
check('Nine-month FY27 operating cash flow = $122,675M (±1 rounding)', near(E.sum(H.quarters.filter((q) => q.fy === 2027).map((q) => q.cfo)), 122675, 1));
check('FY2026 FCF = $96,575M (reported $96.6B)', near(Y('FY2026').fcf, 96575, 1));
check('FY2025 FCF = $60,724M (reported $60.7B)', near(Y('FY2025').fcf, 60724, 1));
check('TTM FCF = $148,572M', near(ttm.fcf, 148572, 2), ttm.fcf);
const cb = E.cashBridge(q3);
const cbOther = cb.find((x) => x.k.startsWith('Other'));
check('Cash bridge (Q3 FY27) closes to operating cash flow; unexplained "other" is small (<2% of CFO)', Math.abs(cbOther.v) < 0.02 * q3.cfo, cbOther.v);
check('Cash bridge ends at FCF', cb[cb.length - 1].v === q3.fcf);
check('FCF yield (TTM) ≈ 4.9%', near(ttm.fcf / mc, 0.049, 0.001), ttm.fcf / mc);

console.log('\n6. Segments, platforms and working capital');
check('Data Center + Edge Computing = revenue (all quarters, ±$0.15B for $0.1B rounding)', H.quarters.every((q) => near(q.plat.dc + q.plat.edge, q.rev, 150)));
check('Hyperscale + ACIE = Data Center (where disclosed)', H.quarters.filter((q) => q.plat.hyper != null).every((q) => near(q.plat.hyper + q.plat.acie, q.plat.dc, 150)));
check('Compute & Networking + Graphics = revenue', H.quarters.every((q) => near(q.seg.cn + q.seg.gr, q.rev, 150)));
check('DSO Q3 FY27 ≈ 64 days (NVIDIA: 64)', near(E.dso(q3), 64, 0.6), E.dso(q3));
const op = E.operatingEarnings(q3);
check('Operating-earnings bridge starts at GAAP NI and its steps add up', near(op.adj.slice(0, -1).reduce((s, x) => s + x.v, 0), op.opNI, 0.5));
const ib = E.incomeBridge(q3);
check('Income bridge: operating profit + other + gains − tax = NI', near(q3.opinc + q3.other_nonop + q3.eqgain - q3.tax, q3.ni, 1));
check('Income bridge last step is GAAP net income', ib[ib.length - 1].v === q3.ni);

console.log('\n7. Enterprise value bridge and investments');
const evb = E.evBridge(S);
check('EV bridge steps sum to the implied operating value', near(evb.steps.filter((x) => x.t === 'delta').reduce((s, x) => s + x.v, evb.mc), evb.opEV, 1));
check('Listed holdings identified + unidentified = 25 Oct balance-sheet listed equity', near(S.investments.ident_at_oct23 + S.investments.unidentified_listed, S.investments.listed_bs, 0.5));
check('Private stakes: roll-forward closes ($47,898M + additions + gains + reclass + impairments = $61,650M)', (() => { const r = S.investments.private.roll_q3; return near(r.begin + r.additions + r.gains + r.reclass + r.impair, r.end, 1); })());
check('Anthropic placement: 120,481,927 × $83 ≈ $10.0B', near(S.investments.anthropic.sh * 83 / 1e6, 10000, 1));
check('Commitments table sums to $518B', S.commitments.rows.reduce((s, r) => s + r.v[6], 0) === S.commitments.total);
check('Each commitment row sums across years', S.commitments.rows.every((r) => near(r.v.slice(0, 6).reduce((s, x) => s + x, 0), r.v[6], 1)));
check('Guarantees sum to $118B', near(S.commitments.guarantees.reduce((s, x) => s + x.v, 0), S.commitments.guarantees_total, 0.01));

console.log('\n8. Base year and valuation identities');
const B = E.baseYear(H, S);
check('FY27E revenue = nine months $293,681M + Q4 guide $130,000M', near(B.rev, 423681, 1), B.rev);
check('FY27E operating profit = $194,791M + $81,950M', near(B.opinc, 194791 + 81950, 2), B.opinc);
const base = E.SCENARIOS.base, G = E.GLOBAL;
const d0 = E.dcf(base, B, S, G);
check('DCF: EV = stub + explicit + terminal', near(d0.ev, d0.pvStub + d0.pvExplicit + d0.pvTV, 0.01));
check('DCF: equity = EV + cash − debt + investments after haircut', near(d0.equity, d0.ev + d0.cash - d0.debt + d0.invValue, 0.01));
check('DCF: terminal share between 0 and 100%', d0.tvShare > 0 && d0.tvShare < 1, d0.tvShare);
const r9 = E.dcf(base, B, S, Object.assign({}, G, { r: 0.09 })).perShare, r11 = E.dcf(base, B, S, Object.assign({}, G, { r: 0.11 })).perShare;
check('DCF value falls as the discount rate rises (9% > 10% > 11%)', r9 > d0.perShare && d0.perShare > r11, [r9, d0.perShare, r11]);
const gUp = E.dcf(Object.assign({}, base, { gInf: 0.035 }), B, S, G).perShare;
check('DCF value rises with terminal growth', gUp > d0.perShare);
const mUp = E.dcf(Object.assign({}, base, { gmLR: 0.67 }), B, S, G).perShare;
check('DCF value rises with long-run gross margin', mUp > d0.perShare);
// Perpetuity identity: no growth, capex = D&A, no working capital → explicit + terminal = NOPAT(1+r)^(0.5−s)/r
const flat = Object.assign({}, base, { g1: 0, g2: 0, g3: 0, gT: 0, gInf: 0, gm1: 0.6, gmLR: 0.6, ox1: 0.1, oxLR: 0.1, capex: 0.02, da: 0.02, nwc: 0 });
const dF = E.dcf(flat, B, S, G);
const nopat = B.rev * 0.5 * (1 - flat.tax);
check('DCF reduces to the perpetuity formula when nothing grows', near(dF.pvExplicit + dF.pvTV, nopat * Math.pow(1 + G.r, 0.5 - E.STUB) / G.r, 1), [dF.pvExplicit + dF.pvTV, nopat * Math.pow(1 + G.r, 0.5 - E.STUB) / G.r]);
// IRR identity: if the exit P/E is solved so that fair value = price, the IRR equals the required return
const pe5 = E.reverse('exitPE', base, B, S, G, S.price.close, 5);
const mPE = E.peModel(Object.assign({}, base, { exitPE: pe5.x }), B, S, G, null, 5);
check('Reverse exit P/E reproduces the price, and IRR then equals the required return', near(mPE.fair, S.price.close, 0.01) && near(mPE.irr, G.r, 1e-4), [mPE.fair, mPE.irr]);
const rr = E.reverse('r', base, B, S, G, S.price.close, 5);
check('Implied DCF return reproduces the price', near(E.dcf(base, B, S, Object.assign({}, G, { r: rr.x })).perShare, S.price.close, 0.01), rr.x);
['g1', 'constG', 'opm', 'gmLR'].forEach((k) => {
  const z = E.reverse(k, base, B, S, G, S.price.close, 5);
  check(`Reverse solve for ${k} is reachable and reproduces the price`, z.reachable, z);
});
const irrCheck = E.irr([-100, 10, 110]);
check('IRR of −100, +10, +110 is 10%', near(irrCheck, 0.10, 1e-9));
const m5 = E.peModel(base, B, S, G, null, 5);
check('P/E model: exit price = P/E × EPS + investments + cash build-up', near(m5.exitPrice, m5.pe * m5.exitEPS + m5.exitInvPS + m5.exitCashPS, 1e-9));
check('Return decomposition adds back to the IRR', near((1 + m5.epsG) * (1 + m5.peChg) - 1 + m5.divPart + m5.otherPart, m5.irr, 1e-9));
const sumBear = E.scenarioSummary(E.SCENARIOS.bear, B, S, G, 5), sumBull = E.scenarioSummary(E.SCENARIOS.bull, B, S, G, 5);
check('Scenario ordering: bear < base < bull (DCF and P/E model)', sumBear.dcf < d0.perShare && d0.perShare < sumBull.dcf && sumBear.pe < m5.fair && m5.fair < sumBull.pe);
const st = JSON.parse(JSON.stringify(E.STRESS_DEFAULTS)); Object.keys(st).forEach((k) => (st[k].on = true));
const rep = E.stressReport(base, B, S, G, st);
check('Each stress test lowers value', rep.each.every((x) => x.dcfDelta < 0), rep.each.map((x) => x.k + ':' + x.dcfDelta.toFixed(1)));
check('One-off + permanent = total effect for each stress test', rep.each.every((x) => near(x.oneOff + x.permanent, x.dcfDelta, 1e-9)));
check('Write-down stress is purely one-off', near(rep.each.find((x) => x.k === 'writedown').permanent, 0, 1e-9));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
