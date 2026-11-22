/* NVIDIA valuation engine. Pure functions, no DOM.
   Units: money in US$ millions, shares in millions, per-share in US$.
   Fiscal years end on the last Sunday of January; "FY28" = Feb 2027 – Jan 2028.
   Works in the browser (window.NVE) and in Node (module.exports). */
(function (root) {
  'use strict';
  const E = {};

  // ---------- helpers ----------
  const sum = (a) => a.reduce((s, x) => s + (x || 0), 0);
  const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
  E.sum = sum;

  /** Bisection: find x in [lo,hi] with f(x)=0. Returns null if not bracketed. */
  E.solve = function (f, lo, hi, tol = 1e-6, maxIt = 200) {
    let flo = f(lo), fhi = f(hi);
    if (!isFinite(flo) || !isFinite(fhi)) return null;
    if (flo === 0) return lo;
    if (fhi === 0) return hi;
    if (flo * fhi > 0) return null;
    for (let i = 0; i < maxIt; i++) {
      const mid = (lo + hi) / 2, fm = f(mid);
      if (Math.abs(fm) < tol || (hi - lo) / 2 < tol) return mid;
      if (fm * flo < 0) { hi = mid; fhi = fm; } else { lo = mid; flo = fm; }
    }
    return (lo + hi) / 2;
  };

  /** Internal rate of return for cash flows cf[0..n] at t=0..n (cf[0] negative). */
  E.irr = function (cf) {
    const npv = (r) => cf.reduce((s, c, t) => s + c / Math.pow(1 + r, t), 0);
    return E.solve(npv, -0.95, 5, 1e-9);
  };

  // ---------- history analytics ----------
  /** Trailing-twelve-month aggregate ending at quarter index i (needs 4 quarters). */
  E.ttm = function (qs, i) {
    if (i < 3) return null;
    const w = qs.slice(i - 3, i + 1);
    const flowKeys = ['rev', 'cogs', 'gp', 'rd', 'sga', 'opex', 'opinc', 'nonop', 'eqgain', 'other_nonop', 'pretax', 'tax', 'ni', 'cfo', 'capex', 'princ', 'fcf', 'sbc', 'da', 'buyback', 'div', 'd_ar', 'd_inv', 'd_ap', 'd_prep', 'd_accr', 'dtax', 'eps'];
    const o = { label: 'TTM to ' + w[3].label, end: w[3].end, start: w[0].start, weeks: sum(w.map((q) => q.weeks)), ttm: true };
    flowKeys.forEach((k) => { o[k] = w.some((q) => q[k] == null) ? null : sum(w.map((q) => q[k])); });
    // per-share and balance-sheet items: EPS is the sum of quarterly diluted EPS (how NVIDIA's TTM is usually quoted)
    o.shd = w[3].shd;
    ['ar', 'inv', 'cash', 'mktdebt', 'mkteq', 'nonmkt', 'debt_total', 'equity', 'ap'].forEach((k) => (o[k] = w[3][k]));
    o.plat = {};
    Object.keys(w[3].plat || {}).forEach((k) => {
      if (k === 'ha_note') return;
      o.plat[k] = w.some((q) => !q.plat || q.plat[k] == null) ? null : sum(w.map((q) => q.plat[k]));
    });
    o.seg = {};
    Object.keys(w[3].seg || {}).forEach((k) => { o.seg[k] = w.some((q) => !q.seg || q.seg[k] == null) ? null : sum(w.map((q) => q.seg[k])); });
    o.oneoffs = [].concat(...w.map((q) => q.oneoffs || []));
    o.parts = w.map((q) => q.label);
    return o;
  };

  /** Estimate of earnings from the operating business: strip investment gains/losses and disclosed one-offs. */
  E.operatingEarnings = function (p, gainTax = 0.21, oneoffTax = null) {
    const tr = oneoffTax == null ? (p.pretax ? p.tax / p.pretax : 0.17) : oneoffTax;
    const gain = p.eqgain || 0;
    const oneoffPre = sum((p.oneoffs || []).map((o) => o.pre));
    const adj = [
      { k: 'Reported net income (GAAP)', v: p.ni, kind: 'start' },
      { k: 'Remove gains/losses on equity investments (pre-tax)', v: -gain, kind: 'adj', note: p.eqgain_note || '' },
      { k: 'Add back tax on those gains (at ' + Math.round(gainTax * 100) + '%)', v: gain * gainTax, kind: 'adj' },
    ];
    (p.oneoffs || []).forEach((o) => {
      adj.push({ k: 'Reverse one-off: ' + o.item, v: -o.pre, kind: 'adj', src: o.src });
      adj.push({ k: 'Tax effect of that one-off (at ' + Math.round(tr * 100) + '%)', v: o.pre * tr, kind: 'adj' });
    });
    const opNI = p.ni - gain * (1 - gainTax) - oneoffPre * (1 - tr);
    adj.push({ k: 'Estimated earnings from the operating business', v: opNI, kind: 'end' });
    return { opNI, opEPS: p.shd ? opNI / p.shd : null, adj, gain, oneoffPre };
  };

  /** Per-$100-of-revenue figures. */
  E.per100 = (p) => ({
    gp: (100 * p.gp) / p.rev, opinc: (100 * p.opinc) / p.rev, ni: (100 * p.ni) / p.rev,
    fcf: p.fcf == null ? null : (100 * p.fcf) / p.rev, sbc: p.sbc == null ? null : (100 * p.sbc) / p.rev,
  });

  /** Days sales outstanding from period-end receivables. */
  E.dso = (p) => (p.ar == null ? null : (p.ar / p.rev) * (p.weeks * 7));

  /** Revenue → net income bridge (waterfall steps). */
  E.incomeBridge = function (p) {
    const steps = [
      { k: 'Revenue', v: p.rev, t: 'total' },
      { k: 'Cost of revenue', v: -p.cogs, t: 'delta' },
      { k: 'Gross profit', v: p.gp, t: 'total' },
      { k: 'Research & development', v: -p.rd, t: 'delta' },
      { k: 'Sales, general & admin', v: -p.sga, t: 'delta' },
    ];
    if (p.other_opex) steps.push({ k: p.other_opex_label || 'Other operating expense', v: -p.other_opex, t: 'delta', flag: 'oneoff' });
    steps.push({ k: 'Operating profit', v: p.opinc, t: 'total' });
    if (p.other_nonop != null) steps.push({ k: 'Interest & other (ex-investments)', v: p.other_nonop, t: 'delta' });
    steps.push({ k: 'Investment gains/losses', v: p.eqgain || 0, t: 'delta', flag: 'investments' });
    steps.push({ k: 'Income tax', v: -p.tax, t: 'delta' });
    steps.push({ k: 'Net income (GAAP)', v: p.ni, t: 'total' });
    return steps;
  };

  /** Net income → operating cash flow → free cash flow bridge. Sign: positive adds cash. */
  E.cashBridge = function (p) {
    const s = [
      { k: 'Net income', v: p.ni, t: 'total' },
      { k: 'Stock-based compensation (non-cash)', v: p.sbc, t: 'delta' },
      { k: 'Depreciation & amortisation', v: p.da, t: 'delta' },
      { k: 'Deferred taxes', v: p.dtax, t: 'delta' },
      { k: 'Investment gains (non-cash, removed)', v: -(p.eqgain || 0), t: 'delta', flag: 'investments' },
      { k: 'Receivables increase', v: -(p.d_ar || 0), t: 'delta', flag: 'wc' },
      { k: 'Inventory increase', v: -(p.d_inv || 0), t: 'delta', flag: 'wc' },
      { k: 'Prepaid & other assets increase', v: -(p.d_prep || 0), t: 'delta', flag: 'wc' },
      { k: 'Payables increase', v: p.d_ap || 0, t: 'delta', flag: 'wc' },
      { k: 'Accrued & other liabilities increase', v: p.d_accr || 0, t: 'delta', flag: 'wc' },
    ];
    const known = sum(s.map((x) => x.v || 0));
    s.push({ k: 'Other (derivatives, misc.)', v: p.cfo - known, t: 'delta' });
    s.push({ k: 'Operating cash flow', v: p.cfo, t: 'total' });
    s.push({ k: 'Capital expenditure', v: -p.capex, t: 'delta' });
    s.push({ k: 'Principal payments on financed assets', v: -(p.princ || 0), t: 'delta' });
    s.push({ k: 'Free cash flow', v: p.fcf, t: 'total' });
    return s;
  };

  // ---------- market & balance sheet ----------
  /** Market cap → enterprise value → value of the operating business. */
  E.evBridge = function (snap, opts = {}) {
    const bs = snap.bs, inv = snap.investments, sh = snap.shares;
    const mc = snap.price.close * sh.outstanding;
    const antCash = opts.includeAnthropic === false ? 0 : inv.anthropic.cost;
    const antVal = opts.includeAnthropic === false ? 0 : inv.anthropic.val20;
    const listedNow = inv.ident_now + antVal;
    const steps = [
      { k: 'Market capitalisation', v: mc, t: 'total', note: `$${snap.price.close} × ${sh.outstanding.toLocaleString()}M shares` },
      { k: 'Less cash, Treasuries & agency bonds (25 Oct)', v: -bs.cash_and_treasuries, t: 'delta' },
      { k: 'Add back cash paid for Anthropic shares after quarter-end', v: antCash, t: 'delta' },
      { k: 'Add debt (senior notes, book value)', v: bs.debt_lt + bs.debt_st, t: 'delta' },
      { k: 'Add Groq purchase consideration still payable', v: bs.groq_payable, t: 'delta' },
    ];
    const ev = sum(steps.map((x) => x.v));
    steps.push({ k: 'Enterprise value (incl. investment portfolio)', v: ev, t: 'total' });
    const invSteps = [
      { k: 'Less listed stakes at 20 Nov prices (named)', v: -listedNow, t: 'delta' },
      { k: 'Less listed holdings not matched to names (25 Oct book)', v: -inv.unidentified_listed, t: 'delta' },
      { k: 'Less debt convertible into a listed company', v: -bs.conv_debt, t: 'delta' },
      { k: 'Less private stakes (carrying value, 25 Oct)', v: -bs.nonmkt_total, t: 'delta' },
    ];
    invSteps.forEach((x) => steps.push(x));
    const opEV = ev + sum(invSteps.map((x) => x.v));
    steps.push({ k: 'Implied value of the operating business', v: opEV, t: 'total' });
    if (opts.leases) { steps.splice(steps.length - 1, 0, { k: 'Add operating lease liabilities', v: bs.oplease_lt, t: 'delta' }); }
    return { mc, ev, opEV: opts.leases ? opEV + bs.oplease_lt : opEV, steps, invTotal: listedNow + inv.unidentified_listed + bs.conv_debt + bs.nonmkt_total, listedNow };
  };

  /** Non-operating balance sheet items used by every valuation method. */
  E.balance = function (snap) {
    const bs = snap.bs, inv = snap.investments;
    const cash = bs.cash_and_treasuries - inv.anthropic.cost; // pro forma for the post-quarter Anthropic purchase
    const investments = inv.ident_now + inv.anthropic.val20 + inv.unidentified_listed + bs.conv_debt + bs.nonmkt_total;
    const debt = bs.debt_lt + bs.debt_st + bs.groq_payable;
    return { cash, investments, debt, listed: inv.ident_now + inv.anthropic.val20 + inv.unidentified_listed, private: bs.nonmkt_total, conv: bs.conv_debt };
  };

  /** Base year: FY2027 estimate = nine months reported + Q4 guidance (53-week year). */
  E.baseYear = function (hist, snap, o = {}) {
    const q = hist.quarters.filter((x) => x.fy === 2027);
    const g = snap.guidance;
    const q4rev = o.q4rev != null ? o.q4rev : g.q4_rev;
    const q4gm = o.q4gm != null ? o.q4gm : (g.q4_gm[0] + g.q4_gm[1]) / 2;
    const q4opex = o.q4opex != null ? o.q4opex : g.q4_opex_gaap;
    const rev = sum(q.map((x) => x.rev)) + q4rev;
    const gp = sum(q.map((x) => x.gp)) + q4rev * q4gm;
    const opex = sum(q.map((x) => x.opex)) + q4opex;
    const opinc = gp - opex;
    const other9m = sum(q.map((x) => x.other_nonop || 0));
    const otherQ4 = 250; // assumption: in line with Q3 non-GAAP other income of $253M
    const tax = o.tax != null ? o.tax : 0.17;
    const shares = snap.shares.q3_diluted_wavg;
    const opNI = (opinc + other9m + otherQ4) * (1 - tax);
    const q3 = q.find((x) => x.q === 3);
    return {
      label: 'FY2027E', rev, gp, opex, opinc, gm: gp / rev, opexPct: opex / rev, opm: opinc / rev, opNI, shares,
      eps: opNI / shares, q4rev, q4gm, q4opex, q4opinc: q4rev * q4gm - q4opex, q3rev: q3.rev, nineMonthRev: rev - q4rev,
      note: 'Nine months reported (to 25 Oct 2026) plus NVIDIA\'s Q4 guidance midpoint; Q4 has 14 weeks.',
    };
  };

  // ---------- scenarios ----------
  // All rates are fractions. g1 = FY28 revenue growth, g2 = FY29, g3 = FY30, gT = growth in FY37 (year 10), gInf = perpetual growth.
  // gm = gross margin, ox = operating costs as % of revenue; "1" = FY28, "LR" = long run (reached in year 10).
  E.SCENARIOS = {
    bear: { name: 'Bear', g1: 0.15, g2: -0.35, g3: -0.05, gT: 0.03, gInf: 0.025, gm1: 0.68, gmLR: 0.55, ox1: 0.09, oxLR: 0.18, tax: 0.19, shareChg: -0.01, payout: 0.12, exitPE: 11, capex: 0.04, da: 0.025, nwc: 0.25, ronic: 0.20, invHaircut: 0.50, otherInc: 1000 },
    base: { name: 'Base', g1: 0.50, g2: 0.00, g3: 0.05, gT: 0.04, gInf: 0.03, gm1: 0.72, gmLR: 0.62, ox1: 0.08, oxLR: 0.12, tax: 0.17, shareChg: -0.02, payout: 0.07, exitPE: 15, capex: 0.035, da: 0.02, nwc: 0.18, ronic: 0.30, invHaircut: 0.25, otherInc: 1000 },
    bull: { name: 'Bull', g1: 0.75, g2: 0.20, g3: 0.12, gT: 0.05, gInf: 0.035, gm1: 0.73, gmLR: 0.68, ox1: 0.07, oxLR: 0.09, tax: 0.16, shareChg: -0.015, payout: 0.05, exitPE: 20, capex: 0.03, da: 0.02, nwc: 0.15, ronic: 0.40, invHaircut: 0.0, otherInc: 1000 },
  };
  E.RATIONALE = {
    bear: 'AI infrastructure spending stalls in 2027 as financing for neoclouds and frontier labs tightens; NVIDIA ships into its $390B supply commitments at lower prices, then revenue falls 35% in FY29 (a digestion year like 2022 in gaming, but in data centres). Custom chips (TPUs, Trainium, in-house ASICs) take share, gross margin drifts to the mid-50s and costs stay high. The market pays 11× earnings, a typical multiple for a cyclical chip maker past its peak.',
    base: 'FY28 grows 50%: well below management\'s ~75% guide and the ~71% consensus, to allow for financing-dependent demand, new export controls and the leadership change, but supported by secured supply and Rubin shipments. FY29 is flat (customers absorb two years of capacity), then growth settles at 4–5%. Gross margin fades from the guided 72% to 62% as competition matures; costs rise to 12% of revenue. Exit P/E of 15, roughly a mature large-cap semiconductor multiple.',
    bull: 'Management\'s guidance is met (FY28 +75%) and AI demand keeps compounding (FY29 +20%, FY30 +12%) as inference and enterprise adoption broaden. Gross margin holds near 70% on software, networking and platform pricing; costs stay below 10% of revenue. The market pays 20× earnings, a premium multiple for durable growth.',
  };
  E.GLOBAL = { r: 0.10, horizon: 5, years: 10 };

  /** Growth path: year 1 = g1 (FY28), year 2 = g2 (FY29), year 3 = g3 (FY30), then a straight-line fade to gT in year 10. */
  E.growthPath = function (a, n = 10) {
    const out = [];
    for (let t = 1; t <= n; t++) {
      if (t === 1) out.push(a.g1);
      else if (t === 2) out.push(a.g2);
      else if (t === 3) out.push(a.g3);
      else out.push(a.g3 + ((a.gT - a.g3) * (t - 3)) / (n - 3));
    }
    return out;
  };
  /** Margin path: linear from near-term value (year 1) to long-run value (year 10 onward). */
  E.fade = (v1, vLR, t, n = 10) => vLR + (v1 - vLR) * Math.max(0, (n - t) / (n - 1));

  /** Ten-year projection (plus year 11 for the terminal value). */
  E.project = function (a, base, n = 10, stress = null) {
    const g = E.growthPath(a, n);
    const lvl = stress && stress.revLevel != null ? stress.revLevel : 1; // permanent revenue level shift
    let rev = base.rev, revPrev = base.rev, shares = base.shares, revRaw = base.rev;
    const rows = [];
    for (let t = 1; t <= n + 1; t++) {
      const gt = t <= n ? g[t - 1] : a.gInf;
      revRaw = revRaw * (1 + gt);
      rev = revRaw * lvl;
      const gm = E.fade(a.gm1, a.gmLR, Math.min(t, n), n);
      const ox = E.fade(a.ox1, a.oxLR, Math.min(t, n), n);
      const ebit = rev * (gm - ox);
      const ni = (ebit + (a.otherInc || 0)) * (1 - a.tax);
      shares = shares * (1 + a.shareChg);
      const eps = ni / shares;
      const dps = Math.max(0, eps * a.payout);
      const nopat = ebit * (1 - a.tax);
      const capex = rev * a.capex, da = rev * a.da;
      const dnwc = a.nwc * (rev - (t === 1 ? base.rev * lvl : revPrev));
      const fcff = nopat - capex + da - dnwc;
      rows.push({ t, fy: 2027 + t, label: 'FY' + String(2027 + t).slice(2), g: gt, rev, gm, ox, opm: gm - ox, ebit, ni, shares, eps, dps, nopat, capex, da, dnwc, fcff });
      revPrev = rev;
    }
    return rows;
  };

  // Valuation date: 22 Nov 2026. FY27 ends 31 Jan 2027 (0.19 years later).
  E.STUB = 70 / 365;

  /** DCF of the operating business, plus non-operating items. */
  E.dcf = function (a, base, snap, g = E.GLOBAL, stress = null) {
    const r = g.r + (stress && stress.dr ? stress.dr : 0);
    const rows = E.project(a, base, g.years, stress);
    const n = g.years;
    const s = E.STUB;
    // Q4 FY27 stub cash flow (balance sheet is at 25 Oct, so Q4 cash flow still belongs to the valuation)
    const lvl = stress && stress.revLevel != null ? stress.revLevel : 1;
    const q4nopat = base.q4opinc * (1 - a.tax);
    const q4fcf = q4nopat - base.q4rev * (a.capex - a.da) - a.nwc * (base.q4rev - base.q3rev) * 4 * (13 / 14);
    const pvStub = q4fcf / Math.pow(1 + r, s / 2);
    let pvExplicit = 0;
    rows.slice(0, n).forEach((x) => {
      x.df = 1 / Math.pow(1 + r, x.t - 0.5 + s);
      x.pv = x.fcff * x.df;
      pvExplicit += x.pv;
    });
    const y11 = rows[n];
    const reinvRate = clamp(a.gInf / a.ronic, 0, 0.95);
    const fcf11 = y11.nopat * (1 - reinvRate);
    const tv = r > a.gInf ? fcf11 / (r - a.gInf) : NaN;
    const pvTV = tv / Math.pow(1 + r, n - 0.5 + s);
    const ev = pvStub + pvExplicit + pvTV;
    const bal = E.balance(snap);
    const invValue = bal.investments * (1 - a.invHaircut);
    const oneOff = stress && stress.oneOff ? stress.oneOff : 0;
    const equity = ev + bal.cash - bal.debt + invValue - oneOff;
    const shares = snap.shares.q3_diluted_wavg;
    const perShare = equity / shares;
    // implied exit P/E at year h: value of remaining flows at year h / EPS(h)
    // Operating value at the end of year h (remaining flows + terminal) divided by that year's net income.
    const impliedPE = (h) => {
      let v = 0;
      rows.slice(h, n).forEach((x) => { v += x.fcff / Math.pow(1 + r, x.t - h - 0.5); });
      v += tv / Math.pow(1 + r, n - h - 0.5);
      return v / rows[h - 1].ni;
    };
    return {
      r, rows: rows.slice(0, n), y11, tv, pvTV, pvExplicit, pvStub, q4fcf, ev, tvShare: pvTV / ev,
      cash: bal.cash, debt: bal.debt, investments: bal.investments, invValue, oneOff, equity, shares, perShare,
      reinvRate, fcf11, impliedPE,
      bridge: [
        { k: 'Q4 FY27 cash flow (stub)', v: pvStub, t: 'delta' },
        { k: 'Years 1–10 free cash flow (present value)', v: pvExplicit, t: 'delta' },
        { k: 'Terminal value (present value)', v: pvTV, t: 'delta' },
        { k: 'Enterprise value of the operating business', v: ev, t: 'total' },
        { k: 'Add cash & Treasuries (pro forma for Anthropic purchase)', v: bal.cash, t: 'delta' },
        { k: 'Less debt and Groq payable', v: -bal.debt, t: 'delta' },
        { k: `Add investments after ${Math.round(a.invHaircut * 100)}% haircut`, v: invValue, t: 'delta' },
      ].concat(oneOff ? [{ k: 'Less one-off losses (stress tests)', v: -oneOff, t: 'delta' }] : []).concat([
        { k: 'Equity value', v: equity, t: 'total' },
      ]),
    };
  };

  /** Earnings & P/E model: EPS path, exit price, value today at required return, and IRR at the market price.
      Cash the business generates beyond dividends and buybacks builds up and is added to the exit value,
      so the model does not silently throw away retained cash. Buybacks are assumed to happen at the exit P/E. */
  E.peModel = function (a, base, snap, g = E.GLOBAL, stress = null, horizon = null) {
    const h = horizon || g.horizon;
    const r = g.r + (stress && stress.dr ? stress.dr : 0);
    const rows = E.project(a, base, Math.max(10, h), stress);
    const pe = a.exitPE * (stress && stress.peMult ? stress.peMult : 1);
    const bal = E.balance(snap);
    const shares0 = snap.shares.q3_diluted_wavg;
    // Investments (not cash: its income is already in EPS) are added per share, held flat in value.
    const oneOff = stress && stress.oneOff ? stress.oneOff : 0;
    const invTotal = bal.investments * (1 - a.invHaircut) - oneOff;
    let cashAcc = 0, prevSh = base.shares;
    rows.forEach((x) => {
      const fcfEq = x.fcff + (a.otherInc || 0) * (1 - a.tax);
      const divCash = x.dps * x.shares;
      const bbCash = Math.max(0, prevSh - x.shares) * pe * x.eps;
      cashAcc += fcfEq - divCash - bbCash;
      x.fcfEq = fcfEq; x.divCash = divCash; x.bbCash = bbCash; x.cashAcc = cashAcc;
      x.invPS = invTotal / x.shares; x.cashPS = cashAcc / x.shares;
      prevSh = x.shares;
    });
    const invPS0 = invTotal / shares0;
    const ex = rows[h - 1];
    const exitEPS = ex.eps;
    const exitOp = pe * exitEPS;
    const exitPrice = exitOp + ex.invPS + ex.cashPS;
    const divs = rows.slice(0, h).map((x) => x.dps);
    const pvDiv = divs.reduce((s, d, i) => s + d / Math.pow(1 + r, i + 1), 0);
    const fair = pvDiv + exitPrice / Math.pow(1 + r, h);
    const P0 = snap.price.close;
    const cf = [-P0].concat(divs.map((d, i) => (i === h - 1 ? d + exitPrice : d)));
    const irr = E.irr(cf);
    // decomposition of the annual return
    const eps0 = base.eps;
    const peNow = (P0 - invPS0) / eps0;
    const epsG = Math.pow(exitEPS / eps0, 1 / h) - 1;
    const peChg = Math.pow(pe / peNow, 1 / h) - 1;
    const irrNoDiv = E.irr([-P0].concat(divs.map((d, i) => (i === h - 1 ? exitPrice : 0))));
    const divPart = irr == null || irrNoDiv == null ? null : irr - irrNoDiv;
    const otherPart = irr == null ? null : irr - ((1 + epsG) * (1 + peChg) - 1) - (divPart || 0);
    return { h, pe, rows: rows.slice(0, Math.max(10, h)), exitEPS, exitPrice, exitOp, invPS: invPS0, exitInvPS: ex.invPS, exitCashPS: ex.cashPS, pvDiv, fair, irr, irrNoDiv, eps0, peNow, epsG, peChg, divPart, otherPart, divs };
  };

  /** EPS × P/E grid: implied price and annual return over the horizon. */
  E.grid = function (a, base, snap, g, horizon, epsList, peList) {
    const m = E.peModel(a, base, snap, g, null, horizon);
    const P0 = snap.price.close;
    const divSum = m.divs.reduce((s, d) => s + d, 0);
    return epsList.map((eps) => peList.map((pe) => {
      const price = eps * pe + m.exitInvPS + m.exitCashPS;
      const ret = Math.pow((price + divSum) / P0, 1 / horizon) - 1; // dividends added at the end, not reinvested
      return { eps, pe, price, ret };
    }));
  };

  /** Rank inputs by how much a standard shock moves the DCF value per share. */
  E.SHOCKS = [
    { key: 'g1', label: 'FY28 revenue growth', step: 0.10, fmt: 'pct', min: -0.5, max: 1.2 },
    { key: 'g2', label: 'FY29 revenue growth', step: 0.10, fmt: 'pct', min: -0.6, max: 0.8 },
    { key: 'g3', label: 'FY30 revenue growth', step: 0.05, fmt: 'pct', min: -0.4, max: 0.6 },
    { key: 'gmLR', label: 'Long-run gross margin', step: 0.05, fmt: 'pct', min: 0.35, max: 0.80 },
    { key: 'oxLR', label: 'Long-run operating costs (% of revenue)', step: 0.03, fmt: 'pct', min: 0.04, max: 0.30 },
    { key: 'gT', label: 'Revenue growth in year 10', step: 0.02, fmt: 'pct', min: -0.05, max: 0.12 },
    { key: 'gInf', label: 'Terminal growth', step: 0.01, fmt: 'pct', min: 0.0, max: 0.05 },
    { key: 'r', label: 'Required return (discount rate)', step: 0.01, fmt: 'pct', global: true, min: 0.06, max: 0.16 },
    { key: 'tax', label: 'Tax rate', step: 0.03, fmt: 'pct', min: 0.10, max: 0.30 },
    { key: 'nwc', label: 'Working capital per $ of new revenue', step: 0.10, fmt: 'pct', min: 0, max: 0.6 },
    { key: 'invHaircut', label: 'Haircut on investments', step: 0.25, fmt: 'pct', min: 0, max: 1 },
  ];
  E.tornado = function (a, base, snap, g) {
    const v0 = E.dcf(a, base, snap, g).perShare;
    return E.SHOCKS.map((s) => {
      const get = (sign) => {
        const a2 = Object.assign({}, a), g2 = Object.assign({}, g);
        if (s.global) g2[s.key] = clamp(g[s.key] + sign * s.step, s.min, s.max);
        else a2[s.key] = clamp(a[s.key] + sign * s.step, s.min, s.max);
        return E.dcf(a2, base, snap, g2).perShare;
      };
      const up = get(1), dn = get(-1);
      return { key: s.key, label: s.label, step: s.step, global: !!s.global, up, dn, swing: Math.abs(up - dn), v0 };
    }).sort((x, y) => y.swing - x.swing);
  };

  /** Reverse valuation: solve one input so that value = target price, holding the rest constant. */
  E.REVERSE = {
    g1: { label: 'FY28 revenue growth', lo: -0.9, hi: 3, fmt: 'pct' },
    constG: { label: 'Constant revenue growth, years 1–10', lo: -0.3, hi: 0.8, fmt: 'pct' },
    opm: { label: 'Operating margin sustained from FY28', lo: 0.0, hi: 0.9, fmt: 'pct' },
    gmLR: { label: 'Long-run gross margin', lo: 0.05, hi: 0.95, fmt: 'pct' },
    exitPE: { label: 'Exit P/E (earnings model)', lo: 1, hi: 120, fmt: 'x', method: 'pe' },
    r: { label: 'Implied annual return (DCF discount rate)', lo: 0.02, hi: 0.6, fmt: 'pct', method: 'dcfr' },
  };
  E.reverse = function (key, a, base, snap, g, target, horizon) {
    const spec = Object.assign({}, E.REVERSE[key]);
    if (key === 'r') spec.lo = a.gInf + 0.0025;
    const val = (x) => {
      const a2 = Object.assign({}, a), g2 = Object.assign({}, g);
      if (key === 'g1') a2.g1 = x;
      else if (key === 'constG') { a2.g1 = x; a2.g2 = x; a2.g3 = x; a2.gT = x; }
      else if (key === 'opm') { a2.ox1 = a.oxLR; a2.gm1 = x + a.oxLR; a2.gmLR = x + a.oxLR; }
      else if (key === 'gmLR') a2.gmLR = x;
      else if (key === 'exitPE') a2.exitPE = x;
      else if (key === 'r') g2.r = x;
      if (spec.method === 'pe') return E.peModel(a2, base, snap, g2, null, horizon).fair;
      return E.dcf(a2, base, snap, g2).perShare;
    };
    const x = E.solve((v) => val(v) - target, spec.lo, spec.hi, 1e-7);
    return { key, label: spec.label, x, fmt: spec.fmt, reachable: x != null };
  };

  /** EPS needed at the horizon for a target annual return, at a given exit P/E. */
  E.epsNeeded = function (a, base, snap, g, horizon, ret, pe) {
    const m = E.peModel(a, base, snap, g, null, horizon);
    const P0 = snap.price.close;
    const fvDiv = m.divs.reduce((s, d, i) => s + d * Math.pow(1 + ret, horizon - i - 1), 0);
    const priceNeeded = P0 * Math.pow(1 + ret, horizon) - fvDiv;
    return { priceNeeded, eps: (priceNeeded - m.exitInvPS - m.exitCashPS) / pe, epsModel: m.exitEPS, invPS: m.exitInvPS, cashPS: m.exitCashPS };
  };

  // ---------- stress tests ----------
  E.STRESS_DEFAULTS = {
    slowdown: { on: false, g1: 0.15, g2: -0.20 },
    margins: { on: false, gm1: 0.04, gmLR: 0.08 },
    export: { on: false, cut: 0.08 },
    defaults: { on: false, guar: 0.10, ar: 0.05, neo: 0.25, revLoss: 0.05 },
    writedown: { on: false, pct: 0.50 },
    lowpe: { on: false, peCut: 0.30, dr: 0.015 },
    accounting: { on: false, fine: 5000, restate: 0.05, lagYears: 1, financedShare: 0.0, govDr: 0.01 },
  };
  /** Turn stress settings into (a) modified assumptions, (b) one-off $ losses, (c) discount-rate add-on. */
  E.applyStress = function (a, st, snap, base, which = null) {
    const a2 = Object.assign({}, a);
    const S = { oneOff: 0, dr: 0, revLevel: 1, peMult: 1, oneOffItems: [], permItems: [] };
    const on = (k) => st[k] && st[k].on && (which == null || which === k);
    const bs = snap.bs, com = snap.commitments;
    if (on('slowdown')) { a2.g1 = Math.min(a2.g1, st.slowdown.g1); a2.g2 = Math.min(a2.g2, st.slowdown.g2); S.permItems.push('slowdown'); }
    if (on('margins')) { a2.gm1 -= st.margins.gm1; a2.gmLR -= st.margins.gmLR; S.permItems.push('margins'); }
    if (on('export')) { S.revLevel *= 1 - st.export.cut; S.permItems.push('export'); }
    if (on('defaults')) {
      const loss = (st.defaults.guar * com.guarantees_total * 1000 + st.defaults.ar * bs.ar + st.defaults.neo * com.neocloud.v[6] * 1000) * (1 - a.tax);
      S.oneOff += loss; S.oneOffItems.push({ k: 'defaults', v: loss });
      S.revLevel *= 1 - st.defaults.revLoss; S.permItems.push('defaults');
    }
    if (on('writedown')) {
      const bal = E.balance(snap);
      const loss = bal.investments * (1 - a.invHaircut) * st.writedown.pct;
      S.oneOff += loss; S.oneOffItems.push({ k: 'writedown', v: loss });
    }
    if (on('lowpe')) { S.peMult *= 1 - st.lowpe.peCut; S.dr += st.lowpe.dr; S.permItems.push('lowpe'); }
    if (on('accounting')) {
      const ac = st.accounting;
      // timing restatement: revenue moved later loses only time value on its profit
      const shifted = ac.restate * (base ? base.rev : 0);
      const timeCost = shifted * (a.gm1 - a.ox1) * (1 - a.tax) * (1 - 1 / Math.pow(1.1, ac.lagYears));
      S.oneOff += ac.fine + timeCost; S.oneOffItems.push({ k: 'accounting', v: ac.fine + timeCost });
      if (ac.financedShare) { S.revLevel *= 1 - ac.financedShare; }
      S.dr += ac.govDr; S.permItems.push('accounting');
    }
    return { a: a2, S };
  };
  /** Value impact of each stress test on its own, split into one-off and permanent parts. */
  E.stressReport = function (a, base, snap, g, st) {
    const v0 = E.dcf(a, base, snap, g).perShare;
    const pe0 = E.peModel(a, base, snap, g).fair;
    const keys = Object.keys(E.STRESS_DEFAULTS);
    const each = keys.map((k) => {
      const st1 = {}; st1[k] = Object.assign({}, st[k], { on: true });
      const { a: a2, S } = E.applyStress(a, st1, snap, base);
      const full = E.dcf(a2, base, snap, g, S).perShare;
      const oneOnly = E.dcf(a, base, snap, g, { oneOff: S.oneOff }).perShare; // only the one-off part
      const oneOnlyPE = E.peModel(a, base, snap, g, { oneOff: S.oneOff }).fair;
      const pe = E.peModel(a2, base, snap, g, S).fair;
      return { k, on: !!(st[k] && st[k].on), value: full, dcfDelta: full - v0, oneOff: oneOnly - v0, permanent: full - oneOnly, peValue: pe, peDelta: pe - pe0, peOneOff: oneOnlyPE - pe0, pePermanent: pe - oneOnlyPE, oneOffTotal: S.oneOff };
    });
    const { a: aAll, S: SAll } = E.applyStress(a, st, snap, base);
    const combined = E.dcf(aAll, base, snap, g, SAll).perShare;
    const combinedPE = E.peModel(aAll, base, snap, g, SAll).fair;
    const oneOnlyAll = E.dcf(a, base, snap, g, { oneOff: SAll.oneOff }).perShare;
    return { v0, pe0, each, combined, combinedPE, combinedOneOff: oneOnlyAll - v0, combinedPermanent: combined - oneOnlyAll, anyOn: keys.some((k) => st[k] && st[k].on) };
  };

  /** What it takes to regain a previous peak share price. */
  E.peakRegain = function (a, base, snap, g, peakPrice, horizon, pe) {
    const m = E.peModel(a, base, snap, g, null, horizon);
    const extra = m.exitInvPS + m.exitCashPS;
    const epsNeed = (peakPrice - extra) / pe;
    const row = m.rows[horizon - 1];
    const niNeed = epsNeed * row.shares;
    const revNeed = (niNeed / (1 - a.tax) - (a.otherInc || 0)) / row.opm;
    // first year in which the scenario's own price path (exit P/E × EPS + investments) passes the peak
    let year = null;
    for (const x of m.rows) { if (a.exitPE * x.eps + x.invPS + x.cashPS >= peakPrice) { year = x; break; } }
    return { epsNeed, revNeed, opm: row.opm, shares: row.shares, epsModel: row.eps, revModel: row.rev, year, mcPeak: peakPrice * snap.shares.outstanding };
  };

  /** Headline numbers for one scenario. */
  E.scenarioSummary = function (a, base, snap, g, horizon) {
    const d = E.dcf(a, base, snap, g);
    const p = E.peModel(a, base, snap, g, null, horizon);
    const P0 = snap.price.close;
    return { dcf: d.perShare, pe: p.fair, irr: p.irr, mcap: d.perShare * snap.shares.outstanding, upside: d.perShare / P0 - 1, peUpside: p.fair / P0 - 1, tvShare: d.tvShare, dcfObj: d, peObj: p };
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = E;
  else root.NVE = E;
})(typeof window !== 'undefined' ? window : globalThis);
