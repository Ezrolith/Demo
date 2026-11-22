/* NVIDIA valuation tool: UI. Depends on NVE (engine), NVC (charts) and NVDATA (snapshot). */
(function () {
  'use strict';
  const E = window.NVE, C = window.NVC, D = window.NVDATA;
  const H = D.history, S = D.snapshot, PX = D.prices;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const deep = (o) => JSON.parse(JSON.stringify(o));
  const SRC = S.sources;
  const BASEYR = E.baseYear(H, S);

  // ---------- formatting ----------
  const money = (m, d) => {
    if (m == null || !isFinite(m)) return '—';
    const a = Math.abs(m), s = m < 0 ? '−' : '';
    if (a >= 1e6) return s + '$' + (a / 1e6).toFixed(d == null ? 2 : d) + 'T';
    if (a >= 1e3) return s + '$' + (a / 1e3).toFixed(d == null ? 1 : d) + 'B';
    return s + '$' + a.toFixed(0) + 'M';
  };
  const ps = (x, d = 2) => (x == null || !isFinite(x) ? '—' : (x < 0 ? '−$' : '$') + Math.abs(x).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }));
  const ps0 = (x) => ps(x, Math.abs(x) >= 10 ? 0 : 2);
  const pct = (x, d = 1) => (x == null || !isFinite(x) ? '—' : (x < 0 ? '−' : '') + Math.abs(x * 100).toFixed(d) + '%');
  const spct = (x, d = 1) => (x == null || !isFinite(x) ? '—' : (x > 0 ? '+' : x < 0 ? '−' : '') + Math.abs(x * 100).toFixed(d) + '%');
  const xx = (x, d = 1) => (x == null || !isFinite(x) ? '—' : x.toFixed(d) + '×');
  const nb = (m) => (m == null ? '—' : (m / 1000).toFixed(1));
  const date = (s) => { const d = new Date(s + 'T12:00:00Z'); return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }); };
  const sdate = (s) => { const d = new Date(s + 'T12:00:00Z'); return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }); };
  const cls = (x) => (x > 0.0001 ? 'pos' : x < -0.0001 ? 'neg' : '');
  const src = (id, extra) => {
    const s = SRC[id]; if (!s) return '';
    return `<a class="src" href="${s.u}" target="_blank" rel="noopener" title="${(s.t + ' — ' + date(s.d)).replace(/"/g, '&quot;')}${extra ? ' · ' + extra : ''}" aria-label="Source: ${s.t.replace(/"/g, '&quot;')}">↗</a>`;
  };
  const srcU = (u, t) => (u ? `<a class="src" href="${u}" target="_blank" rel="noopener" title="${(t || 'Source').replace(/"/g, '&quot;')}" aria-label="Source">↗</a>` : '');
  const CHIP = { rep: 'Reported', rel: 'Release · 10-Q pending', gui: 'Guidance', con: 'Consensus', med: 'Media report', est: 'Estimate', und: 'Undisclosed', bind: 'Binding', cond: 'Conditional', intent: 'Intention' };
  const chip = (k, t) => `<span class="chip ${k}">${t || CHIP[k]}</span>`;
  const SCOL = { bear: 'var(--s2)', base: 'var(--s1)', bull: 'var(--s3)' };

  // ---------- state ----------
  const DEF = { scen: deep(E.SCENARIOS), g: deep(E.GLOBAL), active: 'base', stress: deep(E.STRESS_DEFAULTS), mos: 0.25, view: 'q', bridge: 'TTM', revSplit: false, revR: 0.10, topKeys: null, peakPE: null };
  let ST = deep(DEF);
  try { const raw = localStorage.getItem('nvda-val-v1'); if (raw) { const o = JSON.parse(raw); if (o && o.scen && o.g) ST = Object.assign(deep(DEF), o); } } catch (e) { /* storage unavailable */ }
  const save = () => { try { localStorage.setItem('nvda-val-v1', JSON.stringify(ST)); } catch (e) { /* ignore */ } };
  let lastWhy = '';

  // ---------- period data ----------
  const Q = H.quarters, Y = H.years;
  function enrich(p) {
    const o = Object.assign({}, p);
    const op = E.operatingEarnings(p);
    o.opNI = op.opNI; o.opEPS = p.ttm ? null : op.opEPS; o.opAdj = op.adj;
    o.gainAT = (p.eqgain || 0) * 0.79;
    o.oneoffAT = op.oneoffPre * (1 - (p.pretax ? p.tax / p.pretax : 0.17));
    o.gm = p.gp / p.rev; o.opm = p.opinc / p.rev; o.nm = p.ni / p.rev; o.fcfm = p.fcf == null ? null : p.fcf / p.rev;
    o.dso = E.dso(p);
    return o;
  }
  const QE = Q.map(enrich);
  const YE = Y.map(enrich);
  const TT = [];
  for (let i = 3; i < Q.length; i++) {
    const t = E.ttm(Q, i);
    const e = enrich(t);
    // TTM operating EPS: sum of quarterly operating EPS
    e.opEPS = QE.slice(i - 3, i + 1).reduce((s, q) => s + q.opEPS, 0);
    e.short = 'TTM ' + Q[i].label;
    TT.push(e);
  }
  const TTM = TT[TT.length - 1];
  const periods = (v) => (v === 'q' ? QE.map((q) => Object.assign(q, { short: q.label })) : v === 'a' ? YE.map((y) => Object.assign(y, { short: y.label.replace('FY20', 'FY') })) : TT.map((t) => Object.assign(t, { short: t.short.replace('TTM ', '') })));

  // ---------- valuation helpers ----------
  const G = () => ST.g;
  const A = (k) => ST.scen[k || ST.active];
  const summary = (k) => E.scenarioSummary(A(k), BASEYR, S, G(), G().horizon);
  const P0 = S.price.close;

  // ---------- controls ----------
  const SPEC = {
    g1: { l: 'FY28 revenue growth', min: -60, max: 120, step: 1, u: '%', p: true, hint: 'Management guides ~75%; consensus ~71%.' },
    g2: { l: 'FY29 revenue growth', min: -60, max: 80, step: 1, u: '%', p: true },
    g3: { l: 'FY30 revenue growth', min: -40, max: 60, step: 1, u: '%', p: true, hint: 'Growth then fades in a straight line to the year-10 rate.' },
    gT: { l: 'Revenue growth in year 10 (FY37)', min: -5, max: 12, step: 0.5, u: '%', p: true },
    gm1: { l: 'Gross margin, FY28', min: 40, max: 80, step: 0.5, u: '%', p: true, hint: 'Guided 72–73% for FY28.' },
    gmLR: { l: 'Gross margin, long run (year 10)', min: 30, max: 80, step: 0.5, u: '%', p: true, hint: 'FY2023 (pre-AI boom) was 56.9%.' },
    ox1: { l: 'Operating costs, FY28 (% of revenue)', min: 3, max: 30, step: 0.5, u: '%', p: true, hint: 'FY27E is 8.5%. Includes stock-based pay.' },
    oxLR: { l: 'Operating costs, long run (% of revenue)', min: 3, max: 35, step: 0.5, u: '%', p: true, hint: 'FY2023 was 41%; FY2026 10.7%.' },
    tax: { l: 'Tax rate', min: 5, max: 35, step: 0.5, u: '%', p: true, hint: 'FY27 guide 16–18%.' },
    shareChg: { l: 'Share count change per year', min: -8, max: 3, step: 0.25, u: '%', p: true, hint: 'Negative = net buybacks after stock-based pay dilution.' },
    payout: { l: 'Dividends as % of EPS', min: 0, max: 60, step: 1, u: '%', p: true, hint: 'Today $1.00 a year ≈ 7% of FY28 base EPS.' },
    exitPE: { l: 'P/E at the end of the holding period', min: 4, max: 45, step: 0.5, u: '×', p: false },
    capex: { l: 'Capital spending (% of revenue)', min: 0, max: 15, step: 0.25, u: '%', p: true, hint: 'TTM: 2.8%.' },
    da: { l: 'Depreciation (% of revenue)', min: 0, max: 10, step: 0.25, u: '%', p: true },
    nwc: { l: 'Working capital per $ of new revenue', min: 0, max: 60, step: 1, u: '%', p: true, hint: 'Receivables + inventory − payables − accruals ≈ 15% of annualised Q3 revenue.' },
    ronic: { l: 'Return on new investment after year 10', min: 8, max: 80, step: 1, u: '%', p: true, hint: 'Sets how much cash growth absorbs in the terminal value.' },
    gInf: { l: 'Terminal growth (after year 10)', min: 0, max: 5, step: 0.25, u: '%', p: true },
    invHaircut: { l: 'Haircut on investment portfolio', min: 0, max: 100, step: 5, u: '%', p: true, hint: 'Private stakes are at cost-based marks; listed stakes are volatile and partly locked up.' },
    r: { l: 'Required annual return (discount rate)', min: 6, max: 16, step: 0.25, u: '%', p: true, g: true, hint: '10-year Treasury 4.91% on 20 Nov 2026.' },
  };
  const dispVal = (key, v) => (SPEC[key].p ? +(v * 100).toFixed(2) : v);
  function ctl(key, scen, opts = {}) {
    const sp = SPEC[key];
    const isG = !!sp.g;
    const v = isG ? ST.g[key] : ST.scen[scen][key];
    const dv = isG ? DEF.g[key] : DEF.scen[scen][key];
    const id = `in-${isG ? 'g' : scen}-${key}${opts.sfx || ''}`;
    const changed = Math.abs(v - dv) > 1e-9;
    return `<div class="ctl ${changed ? 'changed' : ''}" data-ctl="${key}" data-scen="${isG ? '' : scen}">
      <label for="${id}">${opts.label || sp.l}</label>
      <span class="val"><input type="number" id="${id}" inputmode="decimal" step="${sp.step}" min="${sp.min}" max="${sp.max}" value="${dispVal(key, v)}" data-key="${key}" data-scen="${isG ? '' : scen}" aria-label="${sp.l}"><span class="unit">${sp.u}</span></span>
      <input type="range" id="${id}-r" min="${sp.min}" max="${sp.max}" step="${sp.step}" value="${dispVal(key, v)}" data-key="${key}" data-scen="${isG ? '' : scen}" aria-label="${sp.l} slider">
      ${sp.hint && !opts.noHint ? `<span class="hint">${sp.hint}</span>` : ''}
    </div>`;
  }

  // ---------- explanation of changes ----------
  function snapshotResults(k) {
    const a = A(k), d = E.dcf(a, BASEYR, S, G()), p = E.peModel(a, BASEYR, S, G(), null, G().horizon);
    return { dcf: d.perShare, pvTV: d.pvTV, pvExp: d.pvExplicit + d.pvStub, inv: d.invValue, pe: p.fair, irr: p.irr, eps5: p.exitEPS, sh: d.shares };
  }
  function explain(key, scen, oldV, newV, before) {
    const sp = SPEC[key];
    const isG = !!sp.g;
    const k = isG ? 'base' : scen;
    const after = snapshotResults(k);
    const fmtv = (v) => (sp.p ? (v * 100).toFixed(sp.step < 1 ? 2 : 0).replace(/\.?0+$/, '') + '%' : v + '×');
    const dv = after.dcf - before.dcf;
    const scName = isG ? 'base' : ST.scen[scen].name.toLowerCase();
    let s = `You changed <b>${sp.l.toLowerCase()}</b> from ${fmtv(oldV)} to ${fmtv(newV)}${isG ? '' : ` in the ${scName} case`}. `;
    if (key === 'exitPE') {
      s += `The exit P/E only feeds the earnings model, so the DCF is unchanged at ${ps0(after.dcf)}. The earnings-model value moves from ${ps0(before.pe)} to <b>${ps0(after.pe)}</b>, and the ${G().horizon}-year return at today's price from ${pct(before.irr)} to <b>${pct(after.irr)}</b> a year.`;
      return s;
    }
    s += `The ${scName}-case DCF value moves from ${ps0(before.dcf)} to <b>${ps0(after.dcf)}</b> (${dv >= 0 ? '+' : '−'}${ps(Math.abs(dv))}, ${spct(after.dcf / before.dcf - 1)}). `;
    const dTV = (after.pvTV - before.pvTV) / after.sh, dEx = (after.pvExp - before.pvExp) / after.sh, dInv = (after.inv - before.inv) / after.sh;
    const parts = [[Math.abs(dTV), 'the value beyond year 10 (terminal value)'], [Math.abs(dEx), 'cash flows over the next ten years'], [Math.abs(dInv), 'the investment portfolio']].sort((x, y) => y[0] - x[0]);
    if (Math.abs(dv) > 0.005 && parts[0][0] > 0) {
      const tot = Math.abs(dTV) + Math.abs(dEx) + Math.abs(dInv);
      s += `Most of the change (${Math.round((parts[0][0] / tot) * 100)}%) comes through ${parts[0][1]}`;
      if (key === 'r') s += ', because a higher required return shrinks distant cash flows the most.';
      else if (['gmLR', 'oxLR', 'gT', 'gInf', 'ronic'].includes(key)) s += ', because this input describes the business after the boom, which the terminal value capitalises.';
      else if (['g1', 'g2'].includes(key)) s += ', because a different starting level of revenue carries through every later year.';
      else s += '.';
    }
    if (after.eps5 != null) s += ` ${G().horizon}-year EPS: ${ps(after.eps5)}; return at today's price ${pct(before.irr)} → <b>${pct(after.irr)}</b> a year.`;
    return s;
  }

  // ---------- views ----------
  const VIEWS = ['answer', 'facts', 'earnings', 'holdings', 'value', 'scenarios', 'verdict', 'sources'];
  function route() {
    const h = (location.hash || '#answer').slice(1);
    const v = VIEWS.includes(h) ? h : 'answer';
    VIEWS.forEach((x) => { const s = $('#v-' + x); if (s) s.hidden = x !== v; });
    $$('.tabs a').forEach((a) => a.setAttribute('aria-current', a.getAttribute('href') === '#' + v ? 'page' : 'false'));
    renderView(v);
    const t = $(`.tabs a[href="#${v}"]`); if (t && t.scrollIntoView) t.scrollIntoView({ block: 'nearest', inline: 'center' });
  }
  function renderView(v) {
    ({ answer: rAnswer, facts: rFacts, earnings: rEarnings, holdings: rHoldings, value: rValue, scenarios: rScenarios, verdict: rVerdict, sources: rSources })[v]();
  }
  const current = () => { const h = (location.hash || '#answer').slice(1); return VIEWS.includes(h) ? h : 'answer'; };

  // ---------- header ----------
  function rHeader() {
    $('#hdr').innerHTML = `<div class="ticker"><span class="name">NVIDIA · NASDAQ: NVDA</span>
      <span class="px">${ps(P0)}</span><span class="chg neg">${pct(S.price.chg_pct / 100)} on the day</span>
      <span class="meta">Close ${date(S.price.date)} ${src('yq')} · Snapshot ${date(S.asof)} · Market cap ${money(S.market_cap)}</span></div>`;
  }

  // ---------- ANSWER ----------
  function topInputs() {
    if (!ST.topKeys) {
      const t = E.tornado(A('base'), BASEYR, S, G());
      ST.topKeys = t.slice(0, 2).map((x) => x.key);
      save();
    }
    return ST.topKeys;
  }
  function rAnswer() {
    const sums = { bear: summary('bear'), base: summary('base'), bull: summary('bull') };
    const b = sums.base;
    const h = G().horizon;
    const buy = (k) => sums[k].dcf * (1 - ST.mos);
    const fwd = S.consensus.fy28;
    const revR = E.reverse('constG', A('base'), BASEYR, S, G(), P0, h);
    const revM = E.reverse('opm', A('base'), BASEYR, S, G(), P0, h);
    const revGM = E.reverse('gmLR', A('base'), BASEYR, S, G(), P0, h);
    const revG1 = E.reverse('g1', A('base'), BASEYR, S, G(), P0, h);
    const implied = E.reverse('r', A('base'), BASEYR, S, G(), P0, h);
    const keys = topInputs();
    const p100 = E.per100(TTM), p100y = E.per100(TT[TT.length - 5]);
    const gainShare = TTM.gainAT / TTM.ni;
    $('#v-answer').innerHTML = `
      <div class="alert bad" role="note"><span class="ic">!</span><div><b>This is not a normal quarter.</b> In the past fortnight NVIDIA's CEO resigned (11 Nov) ${src('ceo8k')}, the board opened an independent investigation (8 Nov) ${src('board1')}, Q3 results arrived without the usual 10-Q ${src('q3cfo')}, and on 20 Nov Reuters reported that SEC enforcement staff are examining NVIDIA's accounting (scope unknown, unconfirmed by NVIDIA or the SEC) ${src('fool20')}. The stock is down ${pct(1 - P0 / S.price.record_close, 0)} from its record close of ${ps(S.price.record_close)} on ${date(S.price.record_date)}.</div></div>
      <div class="answer">
        <div class="card">
          <div class="head"><div><div class="eyebrow">Today</div>
            <div class="hero-px"><span class="big">${ps(P0)}</span><span class="neg num">${pct(S.price.chg_pct / 100)}</span></div>
            <div class="sub">Nasdaq close, ${date(S.price.date)} ${src('yq')} · market cap ${money(S.market_cap)} ${chip('rep')}</div></div>
            <div class="sub" style="text-align:right">Trailing P/E <b class="num">${xx(P0 / TTM.eps)}</b><br>Forward P/E <b class="num">${xx(P0 / fwd.eps)}</b> <span class="muted">FY28 ${chip('con')}</span></div></div>
          <div><div class="eyebrow" style="margin-bottom:6px">Fair value per share (DCF at ${pct(G().r, 1)}) with your assumptions</div>
            <div class="scen3">${['bear', 'base', 'bull'].map((k) => `<div class="scen"><span class="n"><i style="background:${SCOL[k]}"></i>${ST.scen[k].name}</span>
              <span class="fv">${ps0(sums[k].dcf)}</span><span class="up ${cls(sums[k].upside)}">${spct(sums[k].upside, 0)} vs price</span>
              <span class="x">${money(sums[k].mcap)} mkt cap</span><span class="x">P/E model ${ps0(sums[k].pe)}</span></div>`).join('')}</div></div>
          <div id="ans-range"></div>
          <div class="row between"><div><div class="eyebrow">Return implied by your base case</div>
            <div><span class="stat-inline" style="font-size:1.6rem">${pct(b.irr)}</span> <span class="ink2">a year over ${h} years at today's price</span> ${chip('est')}</div>
            <div class="sub">DCF-implied return: ${pct(implied.x)} a year · your required return ${pct(G().r)}</div></div>
            <div class="seg" role="group" aria-label="Holding period">${[3, 5, 10].map((n) => `<button data-horizon="${n}" aria-pressed="${n === h}">${n} yr</button>`).join('')}</div></div>
          ${keys.includes('r') ? '' : ctl('r', null, { noHint: false })}
          <div class="ctl"><label for="in-mos">Margin of safety</label><span class="val"><input type="number" id="in-mos" min="0" max="60" step="5" value="${Math.round(ST.mos * 100)}"><span class="unit">%</span></span>
            <input type="range" id="in-mos-r" min="0" max="60" step="5" value="${Math.round(ST.mos * 100)}" aria-label="Margin of safety slider">
            <span class="hint">Buy-below prices: bear ${ps0(buy('bear'))} · base ${ps0(buy('base'))} · bull ${ps0(buy('bull'))}. At ${ps(P0)} the price is ${P0 <= buy('base') ? 'below' : 'above'} the base-case buy-below level.</span></div>
        </div>
        <div class="card">
          <div class="head"><h3>The two inputs that move the answer most</h3><button class="btn sm" data-act="rerank">Re-rank</button></div>
          <p class="sub">Ranked by how far the base-case value moves for a typical change in each input (see the full list below). Edit them here; every chart and model updates.</p>
          <div class="ctls">${keys.map((k) => ctl(k, 'base', { sfx: '-top' })).join('')}</div>
          <div class="why" id="why" aria-live="polite">${lastWhy || 'Change an input to see why the answer moves. Results update everywhere in the tool.'}</div>
          <div class="row"><button class="btn sm" data-act="reset-base">Reset base case</button><button class="btn sm" data-act="reset-all">Reset everything</button></div>
          <details><summary>All inputs ranked by impact on the base case</summary><div class="in" id="tornado"></div></details>
        </div>
      </div>
      <div class="card"><h3>Three questions, short answers</h3>
        <div class="grid g3">
          <div class="prose"><h4>1. What does NVIDIA earn, and how much is cash?</h4>
            <p>Over the last twelve months (to 25 Oct 2026) NVIDIA sold ${money(TTM.rev)} of products. For every <b>$100 of revenue</b>, <b>$${p100.opinc.toFixed(0)}</b> became operating profit and <b>$${p100.fcf.toFixed(0)}</b> became free cash flow (a year earlier: $${p100y.opinc.toFixed(0)} and $${p100y.fcf.toFixed(0)}). Profit per dollar rose but cash per dollar did not: free cash flow fell from ${pct(TT[TT.length - 5].fcf / TT[TT.length - 5].opinc, 0)} to ${pct(TTM.fcf / TTM.opinc, 0)} of operating profit, because receivables and inventory are growing faster than sales.</p>
            <p>Investment gains added ${money(TTM.eqgain)} before tax, about <b>${pct(gainShare, 0)} of reported net income</b>. They are paper gains, excluded from operating cash flow, and the listed stakes have fallen sharply since quarter-end.</p></div>
          <div class="prose"><h4>2. What is the market assuming?</h4>
            <p>At ${ps(P0)} and a ${pct(G().r, 0)} required return, the price is consistent with revenue growing only <b>${pct(revR.x)} a year for ten years</b> from FY27's ${money(BASEYR.rev)} with base-case margins, or with operating margins falling to <b>${pct(revM.x, 0)}</b> from today's ${pct(TTM.opm, 0)}. Management guides FY28 revenue up ~75% ${chip('gui')}. The market is pricing FY28 as a peak, plus a discount for governance, accounting and financing risk.</p></div>
          <div class="prose"><h4>3. What range of values can I justify?</h4>
            <p>With your assumptions: <b>${ps0(sums.bear.dcf)}</b> (bear) to <b>${ps0(sums.base.dcf)}</b> (base) to <b>${ps0(sums.bull.dcf)}</b> (bull). Holding the rest of the base case, today's price is covered as long as long-run gross margin stays above <b>${pct(revGM.x, 0)}</b>, or FY28 revenue grows more than <b>${pct(revG1.x, 0)}</b>. It looks expensive in the bear case (FY29 revenue ${spct(A('bear').g2, 0)}, long-run gross margin ${pct(A('bear').gmLR, 0)} as custom chips take share). The ${pct(sums.base.tvShare, 0)} of base value beyond year 10 is the least certain part.</p></div>
        </div></div>`;
    C.range($('#ans-range'), P0, ['bear', 'base', 'bull'].map((k) => ({ name: ST.scen[k].name, v: sums[k].dcf, color: SCOL[k] })), buy('base'));
    const t = E.tornado(A('base'), BASEYR, S, G());
    const mx = t[0].swing;
    $('#tornado').innerHTML = `<div class="tw"><table><thead><tr><th>Input (base case)</th><th>Change tested</th><th>Value if lower</th><th>Value if higher</th><th>Swing</th></tr></thead><tbody>${t.map((x) => `<tr><td>${x.label}</td><td class="num">±${SPEC[x.key].p ? (x.step * 100).toFixed(0) + ' pts' : x.step}</td><td class="num">${ps0(x.dn)}</td><td class="num">${ps0(x.up)}</td><td class="num" style="background:linear-gradient(90deg,color-mix(in srgb,var(--s1) 22%,transparent) ${(x.swing / mx) * 100}%,transparent 0)">${ps0(x.swing)}</td></tr>`).join('')}</tbody></table></div><p class="sub">Each row moves one input up and down by the step shown, holding the rest of the base case constant.</p>`;
  }

  // ---------- FACTS ----------
  function kpi(label, value, detail, chipK, srcId) {
    return `<div class="kpi"><div class="l">${label} ${chipK ? chip(chipK) : ''}</div><div class="v">${value}</div><div class="d">${detail} ${srcId ? src(srcId) : ''}</div></div>`;
  }
  function rFacts() {
    const ev = E.evBridge(S, { includeAnthropic: true });
    const bal = E.balance(S);
    const net = S.bs.cash_and_treasuries - S.bs.debt_lt - S.bs.debt_st;
    const c = S.consensus;
    $('#v-facts').innerHTML = `
      <div><h2>What we actually know</h2><p class="lede">Every figure is labelled by type. Reported figures link to the filing. Where something is undisclosed it says so rather than counting it as zero.</p></div>
      <div class="alert warn"><span class="ic">!</span><div><b>The Q3 FY27 earnings release (17 Nov 2026) is newer than the latest 10-Q</b> (quarter to 26 Jul 2026, filed 26 Aug 2026) ${src('q2q')}. Q3 figures come from the release, CFO commentary and a supplemental schedule ${src('q3supp')}. They are unaudited, carry the tag ${chip('rel')}, and may change when the 10-Q is filed: NVIDIA said it plans to file "in the coming weeks" without giving a reason. The quarter-end share count is undisclosed until then.</div></div>
      <div class="row" style="gap:6px"><span class="small muted">Fact types:</span>${['rep', 'rel', 'gui', 'con', 'med', 'est', 'und'].map((k) => chip(k)).join('')}</div>
      <div class="kpis">
        ${kpi('Share price', ps(P0), `Close ${date(S.price.date)} · ${pct(S.price.chg_pct / 100)} on the day`, 'rep', 'yq')}
        ${kpi('Market cap', money(S.market_cap), `${ps(P0)} × ${S.shares.outstanding.toLocaleString()}M shares (26 Jul)`, 'rep', 'q2q')}
        ${kpi('Enterprise value', money(ev.ev), 'Market cap − cash & Treasuries + debt (incl. investments)', 'est')}
        ${kpi('Net cash', money(net), `Cash & Treasuries ${money(S.bs.cash_and_treasuries)} − debt ${money(S.bs.debt_lt)} · 25 Oct`, 'rel', 'q3supp')}
        ${kpi('Revenue (TTM)', money(TTM.rev), 'Four quarters to 25 Oct 2026', 'rel', 'q3pr')}
        ${kpi('Operating profit (TTM)', money(TTM.opinc), `${pct(TTM.opm)} of revenue`, 'rel', 'q3pr')}
        ${kpi('Net income (TTM)', money(TTM.ni), `incl. ${money(TTM.eqgain)} investment gains (pre-tax)`, 'rel', 'q3pr')}
        ${kpi('Diluted EPS (TTM)', ps(TTM.eps), '$1.76 + $2.39 + $2.46 + $2.70 (GAAP)', 'rel', 'q3pr')}
        ${kpi('Free cash flow (TTM)', money(TTM.fcf), 'Operating cash flow − capex − principal payments', 'rel', 'q3pr')}
        ${kpi('Trailing P/E', xx(P0 / TTM.eps), `On GAAP EPS; ${xx(P0 / TTM.opEPS)} on operating EPS ${ps(TTM.opEPS)}`, 'est')}
        ${kpi('Free-cash-flow yield', pct(TTM.fcf / S.market_cap), 'TTM FCF ÷ market cap', 'est')}
        ${kpi('Forward P/E', xx(P0 / c.fy28.eps), `FY28 (Feb 2027–Jan 2028) adjusted EPS ${ps(c.fy28.eps)}, mean of ${c.fy28.n}, retrieved ${date(c.retrieved)}`, 'con', 'yest')}
      </div>
      <div class="grid g2">
        <div class="card"><h3>Market cap reconciliation</h3>
          <div class="tw"><table><tbody>
            <tr><td>Closing price, ${date(S.price.date)} ${src('yq')}</td><td class="num">${ps(P0)}</td></tr>
            <tr><td>Shares outstanding, 26 Jul 2026 (latest disclosed count) ${src('q2q')}</td><td class="num">${S.shares.outstanding.toLocaleString()}M</td></tr>
            <tr class="total"><td>Market capitalisation</td><td class="num">${money(S.market_cap, 3)}</td></tr>
            <tr><td>Cross-check: Yahoo Finance market cap ${src('yq')}</td><td class="num">$3.031T</td></tr>
            <tr><td>Estimated count at 25 Oct: 24,147M − ~${S.shares.est_retired}M bought back ($22.1B ÷ ~${ps(S.shares.q3_avg_price)} avg. price) + ~${S.shares.est_issued}M issued ${chip('est')}</td><td class="num">~${S.shares.est_oct25.toLocaleString()}M</td></tr>
            <tr><td>Market cap on that estimate</td><td class="num">${money(P0 * S.shares.est_oct25, 3)}</td></tr>
            <tr><td>Q3 diluted weighted-average shares (used for EPS and per-share value) ${src('q3pr')}</td><td class="num">${S.shares.q3_diluted_wavg.toLocaleString()}M</td></tr>
          </tbody></table></div>
          <p class="sub">Market cap uses actual shares outstanding; reported EPS uses weighted-average diluted shares. The Q3 period-end count is ${chip('und')} until the 10-Q.</p></div>
        <div class="card"><div class="head"><h3>From market cap to the operating business</h3></div>
          <div id="evwf"></div>
          <p class="sub">Listed stakes are marked at 20 Nov prices; private stakes at NVIDIA's carrying value (cost-based, not market). The Anthropic shares bought on 19–20 Nov are added and the cash paid removed. Operating leases (${money(S.bs.oplease_lt)}) are left out because their cost already sits in operating expenses. The pending ${money(S.other.hf_price)} Hugging Face purchase is excluded: cash out, business in.</p></div>
      </div>
      <div class="grid g2">
        <div class="card"><h3>What happened, and who says so</h3><div class="timeline">${S.events.map((e) => `<div class="ev"><span class="d">${sdate(e.d)}</span><span class="t">${chip({ filing: 'rep', company: 'rep', transcript: 'gui', media: 'med', market: 'rep' }[e.k], { filing: 'Filing', company: 'Company', transcript: 'Call', media: 'Media report', market: 'Market' }[e.k])} ${e.t} ${src(e.s)}</span></div>`).join('')}</div></div>
        <div class="card"><h3>Share price since 2021</h3><div class="sub">Split-adjusted weekly closes; last point ${date(S.price.date)}.</div><div id="pxchart"></div>
          <div class="sub">Record close ${ps(S.price.record_close)} (${date(S.price.record_date)}) · 52-week range ${ps(S.price.low52)}–${ps(S.price.high52)} · 2022 trough close $11.23 (14 Oct 2022)</div></div>
      </div>
      <div class="grid g2">
        <div class="card"><h3>Management guidance ${chip('gui')}</h3>
          <div class="tw"><table><tbody>
            <tr><td>Q4 FY27 revenue (14 weeks) ${src('q3pr')}</td><td class="num">$130.0B ± 3%</td></tr>
            <tr><td>Q4 gross margin (GAAP & non-GAAP)</td><td class="num">71.0–72.0%</td></tr>
            <tr><td>Q4 operating expenses, GAAP / non-GAAP</td><td class="num">$11.0B / $10.7B</td></tr>
            <tr><td>FY27 tax rate</td><td class="num">16–18%</td></tr>
            <tr><td>FY28 revenue growth (on the call) ${src('call')}</td><td class="num">~75% (was ~70%)</td></tr>
            <tr><td>FY28 gross margin (on the call)</td><td class="num">72–73%</td></tr>
            <tr><td>China data-centre compute in Q4 guide</td><td class="num">None assumed</td></tr>
          </tbody></table></div></div>
        <div class="card"><h3>Analyst consensus ${chip('con')}</h3>
          <div class="tw"><table><thead><tr><th>Period</th><th>EPS (adj.)</th><th>Range</th><th>Analysts</th><th>Revenue</th></tr></thead><tbody>
            <tr><td>${c.q4.period}</td><td class="num">${ps(c.q4.eps)}</td><td class="num">—</td><td class="num">${c.q4.n}</td><td class="num">${money(c.q4.rev)}</td></tr>
            <tr><td>${c.fy27.period}</td><td class="num">${ps(c.fy27.eps)}</td><td class="num">${ps(c.fy27.lo)}–${ps(c.fy27.hi)}</td><td class="num">${c.fy27.n}</td><td class="num">${money(c.fy27.rev)}</td></tr>
            <tr><td>${c.fy28.period}</td><td class="num">${ps(c.fy28.eps)}</td><td class="num">${ps(c.fy28.lo)}–${ps(c.fy28.hi)}</td><td class="num">${c.fy28.n}</td><td class="num">${money(c.fy28.rev)}</td></tr>
          </tbody></table></div>
          <p class="sub">${c.basis} Source: Yahoo Finance aggregate ${src('yest')}, retrieved ${date(c.retrieved)}. FY28 EPS was ${ps(c.fy28.eps_7d)} a week earlier and ${ps(c.fy28.eps_90d)} 90 days earlier. Mean price target ${ps(c.targets.mean)} (${c.targets.n} analysts). Buy/strong-buy ratings fell from ${c.recs.prior_month.strongBuy + c.recs.prior_month.buy} to ${c.recs.strongBuy + c.recs.buy} in a month; holds rose from ${c.recs.prior_month.hold} to ${c.recs.hold}.</p></div>
      </div>`;
    C.waterfall($('#evwf'), ev.steps, (v) => money(v));
    // price chart
    const w = PX.weekly;
    C.chart($('#pxchart'), { cats: w.map((x, i) => (i === 0 || x[0].slice(0, 4) !== w[i - 1][0].slice(0, 4) ? x[0].slice(0, 4) : '')), sparseX: true, series: [{ name: 'NVDA close', color: C.color(0), values: w.map((x) => x[1]), type: 'line' }], yFmt: (v) => '$' + v.toFixed(0), height: 200, tipTitle: (i) => 'Week of ' + date(w[i][0]), tipFmt: (v) => ps(v) });
  }

  // ---------- EARNINGS ----------
  const FLAGS_Q = [{ cat: 'Q1 FY27', short: 'new split' }, { cat: 'Q1 FY26', short: 'H20' }];
  function rEarnings() {
    const v = ST.view;
    const P = periods(v);
    const cats = P.map((p) => p.short);
    const vb = (x) => (x == null ? null : x / 1000);
    const pad = `<div class="seg" role="group" aria-label="Period view">${[['q', 'Quarterly'], ['a', 'Annual'], ['t', 'Trailing 12 months']].map(([k, l]) => `<button data-view="${k}" aria-pressed="${v === k}">${l}</button>`).join('')}</div>`;
    const bridgeOpts = [['TTM', 'Last 12 months (to 25 Oct 2026)']].concat(QE.slice().reverse().map((q) => [q.label, q.label + ' (' + sdate(q.start) + ' – ' + date(q.end) + ')'])).concat(YE.slice().reverse().map((y) => [y.label, y.label + ' (to ' + date(y.end) + ')']));
    const bp = ST.bridge === 'TTM' ? TTM : QE.find((q) => q.label === ST.bridge) || YE.find((y) => y.label === ST.bridge) || TTM;
    const p100 = E.per100(TTM), p100y = E.per100(TT[TT.length - 5]), p100a = E.per100(YE.find((y) => y.label === 'FY2023')), p100b = E.per100(YE.find((y) => y.label === 'FY2025'));
    const arRows = QE.slice(4).map((q, i) => {
      const prev = QE[i], prevQ = QE[i + 3];
      return { label: q.label, arY: q.ar / prev.ar - 1, revY: q.rev / prev.rev - 1, arQ: q.ar / prevQ.ar - 1, revQ: q.rev / prevQ.rev - 1, dso: q.dso, inv: q.inv, dio: q.inv / q.cogs * 91 };
    });
    $('#v-earnings').innerHTML = `
      <div><h2>The earnings engine</h2><p class="lede">GAAP figures throughout, split-adjusted for the 4-for-1 (Jul 2021) and 10-for-1 (Jun 2024) splits. NVIDIA's fiscal year ends on the last Sunday of January, so "FY2026" is roughly calendar 2025. Hover or tap any chart for values.</p></div>
      <div class="card"><h3>For every $100 of revenue</h3>
        <div class="tw"><table><thead><tr><th>Period</th><th>Gross profit</th><th>Operating profit</th><th>Net income</th><th>Free cash flow</th><th>Stock-based pay</th></tr></thead><tbody>
          ${[['FY2023 (pre-boom)', p100a], ['FY2025', p100b], ['12 mo. to Oct 2025', p100y], ['12 mo. to Oct 2026', p100]].map(([l, x]) => `<tr><td style="white-space:nowrap">${l}</td><td class="num">$${x.gp.toFixed(0)}</td><td class="num">$${x.opinc.toFixed(0)}</td><td class="num">$${x.ni.toFixed(0)}</td><td class="num">$${x.fcf.toFixed(0)}</td><td class="num">$${x.sbc.toFixed(1)}</td></tr>`).join('')}
        </tbody></table></div>
        <p>In plain terms: of each $100 NVIDIA now sells, about <b>$${p100.opinc.toFixed(0)}</b> is left after paying for the chips, the engineers and everything else, and about <b>$${p100.fcf.toFixed(0)}</b> arrives as spare cash after investment. In FY2023, before the AI boom, those figures were $${p100a.opinc.toFixed(0)} and $${p100a.fcf.toFixed(0)}. Operating profit per $100 is still edging up (from $${p100y.opinc.toFixed(0)} a year ago), but cash per $100 has not followed: it peaked at $${p100b.fcf.toFixed(0)} in FY2025 and is $${p100.fcf.toFixed(0)} now, because customers are taking longer to pay and NVIDIA is building inventory for the Rubin ramp.</p></div>
      <div class="row between">${pad}<span class="small muted">${v === 'a' ? 'FY2027 ends 31 Jan 2027 (53 weeks); use the trailing view for the latest year.' : v === 't' ? 'Each point sums the four quarters ending that quarter.' : 'Q3 FY27 is from the earnings release; its 10-Q is pending.'}</span></div>
      <div class="grid g2">
        <div class="card"><div class="head"><h3>Revenue by market</h3><label class="toggle"><input type="checkbox" id="revsplit" ${ST.revSplit ? 'checked' : ''}> Split Data Center</label></div><div class="sub">$ billions. ${ST.revSplit ? 'Hyperscale vs AI Clouds, Industrial & Enterprise (ACIE) is only disclosed from FY26; Q4 FY26 is on the pre-reclassification basis.' : 'Data Center vs Edge Computing (gaming, workstations, automotive, other).'}</div><div id="ch-rev"></div></div>
        <div class="card"><h3>Margins</h3><div class="sub">% of revenue. The Q1 FY26 dip is the $4.5B H20 export-licence charge ${src('q1fy26pr')}.</div><div id="ch-mgn"></div></div>
        <div class="card"><h3>Operating costs</h3><div class="sub">$ billions; stock-based pay is included in these costs.</div><div id="ch-opex"></div></div>
        <div class="card"><h3>Net income: operations vs investments</h3><div class="sub">$ billions. Bars stack to GAAP net income: operating earnings (est.) + after-tax investment gains + one-offs.</div><div id="ch-ni"></div></div>
        <div class="card"><h3>Diluted EPS</h3><div class="sub">GAAP EPS vs operating EPS (excluding investment gains and one-offs).</div><div id="ch-eps"></div></div>
        <div class="card"><h3>Cash generation</h3><div class="sub">$ billions. Free cash flow + capital spending stack to operating cash flow (less small principal payments).</div><div id="ch-cash"></div></div>
        <div class="card"><h3>Cash returned and stock-based pay</h3><div class="sub">$ billions. The dividend rose from $0.01 to $0.25 a quarter from Q2 FY27.</div><div id="ch-ret"></div></div>
        <div class="card"><h3>Diluted share count</h3><div class="sub">Weighted-average diluted shares, millions (split-adjusted). Down ${pct(1 - QE[QE.length - 1].shd / QE[0].shd)} since Q1 FY24.</div><div id="ch-sh"></div></div>
      </div>
      <div class="card"><h3>Reporting changes that affect comparisons</h3><ul class="flags">
        <li>${chip('rel', 'Q3 FY27')}<span>Results from the earnings release; the 10-Q has not been filed. Unaudited and subject to change.</span></li>
        <li>${chip('rep', 'Q4 FY27')}<span>Fiscal 2027 has 53 weeks; Q4 has 14. Growth in Q4 and FY27 is flattered by about one week (~7.7% of a quarter). FY28 growth is measured against that longer base.</span></li>
        <li>${chip('rep', 'Q1 FY27')}<span>New market platforms: Data Center (Hyperscale, ACIE) and Edge Computing replace Gaming, Professional Visualization, Automotive and OEM & Other. Recast only to FY26 ${src('q1q')}. Edge Computing before FY26 is the sum of the four old platforms.</span></li>
        <li>${chip('rep', 'Q2 FY27')}<span>One customer moved from ACIE to Hyperscale "due to a change in their business model" (about $5B a quarter); prior periods recast except Q4 FY26 ${src('q2q')}.</span></li>
        <li>${chip('rep', 'Q1 FY27')}<span>Non-GAAP figures now include stock-based pay, so non-GAAP history was restated. This tool uses GAAP figures and its own operating-earnings estimate.</span></li>
        <li>${chip('rep', 'Q3 FY26')}<span>Geographic revenue moved from customer billing location (Singapore had reached ~$10B a quarter) to customer headquarters, with recast history.</span></li>
        <li>${chip('rep', 'FY26–27')}<span>Interest and investment lines were combined into "Other income, net". Investment gains come from the reconciliation tables; for a few quarters before FY26 the "Other, net" line is used as a proxy.</span></li>
        <li>${chip('rep', 'Splits')}<span>4-for-1 (20 Jul 2021) and 10-for-1 (10 Jun 2024). All per-share figures and share counts are on today's basis.</span></li>
      </ul></div>
      <div class="card"><div class="head"><h3>Bridges you can inspect</h3><select id="bridgesel" aria-label="Period for bridges">${bridgeOpts.map(([k, l]) => `<option value="${k}" ${k === ST.bridge ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
        <div class="grid g2">
          <div class="prose"><h4>Revenue → operating profit → reported net income</h4><div id="wf-inc"></div></div>
          <div class="prose"><h4>Net income → operating cash flow → free cash flow</h4><div id="wf-cash"></div></div>
        </div>
        <div class="grid g2">
          <div class="prose"><h4>GAAP earnings vs earnings from the operating business</h4>
            <div class="tw"><table><tbody>${bp.opAdj.map((x) => `<tr class="${x.kind === 'end' || x.kind === 'start' ? 'total' : ''}"><td>${x.k}${x.src ? srcU(x.src) : ''}${x.note ? `<div class="small muted">${x.note}</div>` : ''}</td><td class="num">${money(x.v)}</td></tr>`).join('')}
            <tr><td>Per diluted share: GAAP vs operating</td><td class="num">${bp.ttm ? ps(bp.eps) + ' / ' + ps(bp.opEPS) : ps(bp.eps) + ' / ' + ps(bp.opEPS)}</td></tr></tbody></table></div>
            <p class="sub">Gains are taxed at 21% (US statutory) when removed; NVIDIA's own non-GAAP tax effect on these items was 20.5% for the first nine months of FY27. Interest income stays in operating earnings because it comes from the cash the business generates.</p></div>
          <div class="prose"><h4>Why cash lags profit in this period</h4>${cashGapText(bp)}</div>
        </div></div>
      <div class="card"><h3>Are receivables running ahead of sales?</h3>
        <div class="grid g2"><div><div class="sub">Days sales outstanding (quarter-end receivables ÷ quarterly revenue × 91 days). NVIDIA reported 64 days for Q3 FY27.</div><div id="ch-dso"></div></div>
        <div><div class="tw"><table><thead><tr><th>Quarter</th><th>Receivables y/y</th><th>Revenue y/y</th><th>Receivables q/q</th><th>Revenue q/q</th><th>DSO</th></tr></thead><tbody>
          ${arRows.slice(-8).map((r) => `<tr><td>${r.label}</td><td class="num">${spct(r.arY, 0)}</td><td class="num">${spct(r.revY, 0)}</td><td class="num ${r.arQ > r.revQ + 0.05 ? 'neg' : ''}">${spct(r.arQ, 0)}</td><td class="num">${spct(r.revQ, 0)}</td><td class="num">${r.dso.toFixed(0)}</td></tr>`).join('')}
        </tbody></table></div><p class="sub">Red: receivables grew more than 5 points faster than revenue in the quarter.</p></div></div>
        <div class="alert warn"><span class="ic">!</span><div><b>Flag:</b> in Q3 FY27 receivables rose ${spct(arRows[arRows.length - 1].arQ, 0)} quarter on quarter against revenue up ${spct(arRows[arRows.length - 1].revQ, 0)}, and are up ${spct(arRows[arRows.length - 1].arY, 0)} on a year ago. NVIDIA attributes this to shipment timing in the Rubin launch and "extended payment terms on large, multi-quarter agreements with certain investment-grade customers" ${src('q3cfo')}. Two customers account for 18% and 17% of receivables.</div></div>
        <div class="prose"><p><b>What the evidence can tell us:</b> NVIDIA is financing more of its customers' purchases through longer payment terms, so a larger share of reported revenue is not yet cash. Over the last four quarters receivables grew by ${money(TTM.d_ar)}, equal to ${pct(TTM.d_ar / TTM.rev, 0)} of revenue. DSO of ~64 days is still within the 50–70 day range of past cycles, and the customers named as getting extended terms are investment grade.</p>
          <p><b>What it cannot tell us:</b> which customers have longer terms, how long the terms are, whether any revenue was recognised before customers could deploy the hardware, or whether the receivables are linked to NVIDIA's guarantees, investments or capacity commitments. The SEC inquiry reported on 20 Nov did not specify which practices are under review. Rising receivables are consistent with both a healthy launch and pulled-forward demand; the Q4 cash flow and the 10-Q's receivables note are the next real evidence.</p></div></div>`;
    // charts
    const vbs = (k) => P.map((p) => vb(p[k]));
    const platS = ST.revSplit
      ? [{ name: 'Hyperscale', color: C.color(0), values: P.map((p) => (p.plat.hyper == null ? null : vb(p.plat.hyper))), stack: 'r' }, { name: 'ACIE', color: C.color(6), values: P.map((p) => (p.plat.acie == null ? null : vb(p.plat.acie))), stack: 'r' }, { name: 'Data Center (not split)', color: C.color(0), opacity: 0.45, values: P.map((p) => (p.plat.hyper == null ? vb(p.plat.dc) : null)), stack: 'r' }, { name: 'Edge Computing', color: C.color(3), values: P.map((p) => vb(p.plat.edge)), stack: 'r' }]
      : [{ name: 'Data Center', color: C.color(0), values: P.map((p) => vb(p.plat.dc)), stack: 'r' }, { name: 'Edge Computing', color: C.color(3), values: P.map((p) => vb(p.plat.edge)), stack: 'r' }];
    const flags = v === 'q' ? FLAGS_Q : [];
    const fB = (x) => (x < 0 ? '−$' : '$') + (Math.abs(x) >= 100 ? Math.abs(x).toFixed(0) : Math.abs(x).toFixed(1)) + 'B';
    const fP = (x) => (x * 100).toFixed(0) + '%';
    const fBax = (x) => (x < 0 ? '−$' : '$') + Math.abs(x) + 'B';
    C.chart($('#ch-rev'), { cats, xLabelW: 64, series: platS, yFmt: fBax, tipFmt: fB, flags, tipExtra: (i) => `<div class="r"><span>Total</span><span>${fB(vb(P[i].rev))}</span></div>` });
    C.chart($('#ch-mgn'), { cats, xLabelW: 64, series: [{ name: 'Gross margin', color: C.color(0), values: P.map((p) => p.gm), type: 'line' }, { name: 'Operating margin', color: C.color(2), values: P.map((p) => p.opm), type: 'line' }, { name: 'Net margin', color: C.color(6), values: P.map((p) => p.nm), type: 'line' }, { name: 'FCF margin', color: C.color(1), values: P.map((p) => p.fcfm), type: 'line' }], yFmt: fP, tipFmt: (x) => (x * 100).toFixed(1) + '%', yMin: 0, flags });
    C.chart($('#ch-opex'), { cats, xLabelW: 64, series: [{ name: 'R&D', color: C.color(0), values: vbs('rd'), stack: 'o' }, { name: 'Sales, general & admin', color: C.color(6), values: vbs('sga'), stack: 'o' }, { name: 'Other (Arm termination)', color: C.color(7), values: P.map((p) => (p.other_opex ? vb(p.other_opex) : null)), stack: 'o' }, { name: 'Stock-based pay', color: C.color(1), values: vbs('sbc'), type: 'line' }], yFmt: fBax, tipFmt: fB });
    C.chart($('#ch-ni'), { cats, xLabelW: 64, series: [{ name: 'Operating earnings (est.)', color: C.color(0), values: P.map((p) => vb(p.opNI)), stack: 'n' }, { name: 'Investment gains after tax', color: C.color(6), values: P.map((p) => vb(p.gainAT)), stack: 'n' }, { name: 'One-offs after tax', color: C.color(7), values: P.map((p) => (p.oneoffAT ? vb(p.oneoffAT) : null)), stack: 'n' }], yFmt: fBax, tipFmt: fB, tipExtra: (i) => `<div class="r"><span>GAAP net income</span><span>${fB(vb(P[i].ni))}</span></div>`, flags });
    C.chart($('#ch-eps'), { cats, xLabelW: 64, series: [{ name: 'Diluted EPS (GAAP)', color: C.color(0), values: P.map((p) => p.eps), type: 'line' }, { name: 'Operating EPS (est.)', color: C.color(2), values: P.map((p) => p.opEPS), type: 'line', dash: '5 4' }], yFmt: (x) => '$' + x.toFixed(x < 1 ? 1 : 0), tipFmt: (x) => ps(x) });
    C.chart($('#ch-cash'), { cats, xLabelW: 64, series: [{ name: 'Free cash flow', color: C.color(2), values: vbs('fcf'), stack: 'c' }, { name: 'Capital spending', color: C.color(1), values: vbs('capex'), stack: 'c' }, { name: 'Net income', color: C.color(0), values: vbs('ni'), type: 'line' }], yFmt: fBax, tipFmt: fB, tipExtra: (i) => `<div class="r"><span>Operating cash flow</span><span>${fB(vb(P[i].cfo))}</span></div>` });
    C.chart($('#ch-ret'), { cats, xLabelW: 64, series: [{ name: 'Buybacks', color: C.color(0), values: vbs('buyback'), stack: 'b' }, { name: 'Dividends', color: C.color(2), values: vbs('div'), stack: 'b' }, { name: 'Stock-based pay', color: C.color(1), values: vbs('sbc'), type: 'line' }], yFmt: fBax, tipFmt: fB });
    C.chart($('#ch-sh'), { cats, xLabelW: 64, series: [{ name: 'Diluted shares (M)', color: C.color(0), values: P.map((p) => p.shd), type: 'line' }], yFmt: (x) => (x / 1000).toFixed(2) + 'B', tipFmt: (x) => Math.round(x).toLocaleString() + 'M', yFloor: 23500, lineOnly: true, yMin: 24000 });
    C.chart($('#ch-dso'), { xLabelW: 64, cats: QE.map((q) => q.label), series: [{ name: 'DSO (days)', color: C.color(0), values: QE.map((q) => q.dso), type: 'line' }], yFmt: (x) => x.toFixed(0), tipFmt: (x) => x.toFixed(0) + ' days', height: 180 });
    C.waterfall($('#wf-inc'), E.incomeBridge(bp), (x) => money(x));
    C.waterfall($('#wf-cash'), E.cashBridge(bp), (x) => money(x));
  }
  function cashGapText(p) {
    const gap = p.ni - p.cfo;
    const wc = (p.d_ar || 0) + (p.d_inv || 0) + (p.d_prep || 0) - (p.d_ap || 0) - (p.d_accr || 0);
    const items = [['receivables', p.d_ar], ['inventory', p.d_inv], ['investment gains (non-cash)', p.eqgain]].filter((x) => x[1] > 0).sort((a, b) => b[1] - a[1]);
    return `<p>Net income was ${money(p.ni)}; operating cash flow was ${money(p.cfo)}, ${gap > 0 ? `<b>${money(gap)} less</b>` : `<b>${money(-gap)} more</b>`}. Free cash flow was ${money(p.fcf)} (${pct(p.fcf / p.ni, 0)} of net income).</p>
      <ul><li>Working capital absorbed ${money(wc)}: receivables ${money(p.d_ar)}, inventory ${money(p.d_inv)}, prepaid and other ${money(p.d_prep)}, offset by payables ${money(p.d_ap)} and accruals ${money(p.d_accr)}.</li>
      <li>Investment gains of ${money(p.eqgain)} were counted in profit but produced no operating cash ${chip('rep')}. Cash from selling stakes shows up in investing cash flow instead.</li>
      <li>Stock-based pay of ${money(p.sbc)} is a real cost in net income but not a cash outflow; it is paid in shares, which is why buybacks are needed to hold the share count down.</li></ul>
      ${items.length ? `<p class="sub">Largest drags: ${items.map((x) => x[0] + ' ' + money(x[1])).join(', ')}.</p>` : ''}`;
  }

  // ---------- HOLDINGS ----------
  function rHoldings() {
    const inv = S.investments, bs = S.bs, com = S.commitments;
    const listedNow = inv.ident_now + inv.anthropic.val20;
    const totals = [['Cash & US Treasuries/agencies', bs.cash_and_treasuries, C.color(0)], ['Listed shares & warrants', inv.listed_bs, C.color(2)], ['Debt convertible into a listed company', bs.conv_debt, C.color(3)], ['Private stakes & other', bs.nonmkt_total, C.color(6)]];
    const tot = totals.reduce((s, x) => s + x[1], 0);
    $('#v-holdings').innerHTML = `
      <div><h2>What NVIDIA owns, and what it has promised</h2><p class="lede">Balance sheet at 25 Oct 2026 from the Q3 supplemental schedule ${src('q3supp')}; listed holdings from NVIDIA's 13F (holdings at 30 Sep, filed 16 Nov) ${src('13f')} marked to 20 Nov closes. Share counts may have changed since the date they were disclosed.</p></div>
      <div class="card"><h3>Cash and investments: ${money(tot)} at 25 Oct</h3>
        <div class="seg-bar" role="img" aria-label="Composition of cash and investments">${totals.map((t) => `<div style="flex:${t[1]};background:${t[2]}" title="${t[0]} ${money(t[1])}">${t[1] / tot > 0.12 ? pct(t[1] / tot, 0) : ''}</div>`).join('')}</div>
        <div class="legend">${totals.map((t) => `<span><i style="background:${t[2]}"></i>${t[0]} · ${money(t[1])}</span>`).join('')}</div>
        <div class="tw"><table><thead><tr><th>Bucket</th><th>Balance-sheet line</th><th>25 Oct 2026</th><th>Notes</th></tr></thead><tbody>
          <tr><td>Cash and cash equivalents</td><td class="l">Cash and cash equivalents</td><td class="num">${money(bs.cash)}</td><td class="wrapcell">Includes Treasury bills ${money(bs.cash_tbills)}, money-market funds ${money(bs.cash_mmf)}, agency bonds ${money(bs.cash_agency)}.</td></tr>
          <tr><td>Treasuries & agencies</td><td class="l">Marketable debt securities (part)</td><td class="num">${money(bs.mkt_debt_treas + bs.mkt_debt_agency)}</td><td class="wrapcell">US Treasuries ${money(bs.mkt_debt_treas)}, agencies ${money(bs.mkt_debt_agency)}.</td></tr>
          <tr><td>Convertible debt</td><td class="l">Marketable debt securities (part)</td><td class="num">${money(bs.conv_debt)}</td><td class="wrapcell">"Debt securities convertible into publicly held equity securities", fair-value option. Issuer ${chip('und')}. NVIDIA's "cash and marketable debt of $53.5B" includes this; it is an equity-like investment, not cash.</td></tr>
          <tr><td>Listed shares</td><td class="l">Marketable equity securities + Other assets</td><td class="num">${money(inv.listed_bs)}</td><td class="wrapcell">Level 1 ${money(bs.listed_L1)} + Level 2 (warrants, convertible preferred) ${money(bs.listed_L2)}. ${money(inv.lockup.short_term)} subject to short-term lock-ups; ${money(inv.lockup.lt_dec2027)} locked up to Dec 2027.</td></tr>
          <tr><td>Private stakes</td><td class="l">Non-marketable securities</td><td class="num">${money(bs.nonmkt_total)}</td><td class="wrapcell">Private equity ${money(inv.private.private_equity)} at cost less impairment, adjusted for observed transactions; the remaining ${money(inv.private.other)} includes equity-method stakes in "infrastructure financiers" (${money(inv.private.equity_method)} at 26 Jul; maximum loss ${money(inv.private.vie_max_loss)}).</td></tr>
        </tbody></table></div></div>
      <div class="card"><h3>Named holdings</h3>
        <div class="tw"><table><thead><tr><th>Company</th><th>What NVIDIA owns</th><th>Count disclosed</th><th>Reported value</th><th>20 Nov value</th><th>Change</th><th>Relationship with NVIDIA</th></tr></thead><tbody>
          ${inv.listed.map((hh) => `<tr><td>${hh.name} <span class="muted small">${hh.tk}</span></td><td class="wrapcell">${hh.sh.toLocaleString()} ${hh.what.toLowerCase()}</td><td class="num">as of ${sdate(hh.asof)}<br><span class="muted">filed ${sdate(hh.disclosed)}</span> ${src(hh.src)}</td><td class="num">${hh.v13f == null ? chip('und', 'Not itemised') : money(hh.v13f) + '<br><span class="muted">30 Sep</span>'}</td><td class="num">${money(hh.val20)}<br><span class="muted">@ ${ps(hh.px20)}</span></td><td class="num ${hh.v13f ? cls(hh.val20 - hh.v13f) : ''}">${hh.v13f ? spct(hh.val20 / hh.v13f - 1, 0) : '—'}</td><td class="wrapcell">${hh.rel}</td></tr>`).join('')}
          <tr><td>${inv.anthropic.name} <span class="muted small">ANT</span></td><td class="wrapcell">${inv.anthropic.sh.toLocaleString()} ${inv.anthropic.what}</td><td class="num">bought ${sdate(inv.anthropic.asof)}<br><span class="muted">prospectus ${sdate(inv.anthropic.disclosed)}</span> ${src('ant424')}</td><td class="num">${money(inv.anthropic.cost)}<br><span class="muted">cost</span></td><td class="num">${money(inv.anthropic.val20)}<br><span class="muted">@ ${ps(inv.anthropic.px20)}</span></td><td class="num pos">${spct(inv.anthropic.val20 / inv.anthropic.cost - 1, 0)}</td><td class="wrapcell">${inv.anthropic.rel}</td></tr>
          <tr><td>OpenAI</td><td class="wrapcell">Private stake ${chip('med')}</td><td class="num">Feb–Mar 2026 ${src('cnbcoai')}</td><td class="num">~$30B<br><span class="muted">reported cost</span></td><td class="num">${chip('und', 'No market price')}</td><td class="num">—</td><td class="wrapcell">${inv.private.openai.note} OpenAI is also a customer and the tenant behind NVIDIA's $105B SB Energy guarantee.</td></tr>
          <tr class="total"><td>Named listed holdings at 20 Nov (incl. Anthropic)</td><td></td><td></td><td class="num">${money(inv.listed.reduce((s, x) => s + (x.v13f || 0), 0))}<br><span class="muted">13F, 30 Sep</span></td><td class="num">${money(listedNow)}</td><td></td><td class="wrapcell">Of the listed book, ${money(inv.listed_bs - inv.ident_at_oct23)} could not be matched to named holdings at 23 Oct prices (other warrants or preferred, share-count changes in October, or holdings outside the 13F).</td></tr>
        </tbody></table></div>
        <p class="sub">The listed stakes NVIDIA named on 30 Sep were worth ${money(inv.listed.reduce((s, x) => s + (x.v13f || 0), 0))}; the same share counts were worth ${money(inv.ident_now)} on 20 Nov, a fall of ${money(inv.listed.reduce((s, x) => s + (x.v13f || 0), 0) - inv.ident_now - inv.listed.find((x) => !x.v13f).val20)} before counting the Nebius warrant. That paper loss will appear in Q4 FY27 "other income" unless prices recover.</p></div>
      <div class="grid g2">
        <div class="card"><h3>Reconciling to the balance sheet</h3>
          <div class="tw"><table><tbody>
            <tr><td>Listed equity on the balance sheet, 25 Oct ${src('q3supp')}</td><td class="num">${money(inv.listed_bs)}</td></tr>
            <tr><td>Named holdings at 23 Oct closes (13F counts + Nebius warrant)</td><td class="num">${money(inv.ident_at_oct23)}</td></tr>
            <tr class="total"><td>Unidentified listed balance</td><td class="num">${money(inv.unidentified_listed)}</td></tr>
            <tr><td>Private and other non-marketable securities ${src('q3supp')}</td><td class="num">${money(bs.nonmkt_total)}</td></tr>
            <tr><td>of which OpenAI, reported cost ${chip('med')}</td><td class="num">~${money(inv.private.openai.reported_cost)}</td></tr>
            <tr><td>of which equity-method stakes (26 Jul) ${src('q2q')}</td><td class="num">${money(inv.private.equity_method)}</td></tr>
            <tr class="total"><td>Private balance not attributed to any named company</td><td class="num">~${money(bs.nonmkt_total - inv.private.openai.reported_cost - inv.private.equity_method)}</td></tr>
          </tbody></table></div>
          <p class="sub">NVIDIA does not itemise private stakes. Its pre-IPO Anthropic holding, xAI-derived interests and stakes in neoclouds and "frontier labs" are inside the unattributed balance at undisclosed values.</p></div>
        <div class="card"><h3>Which gains were realised, and where they went</h3>
          <div class="tw"><table><thead><tr><th></th><th>Q3 FY27</th><th>9 months FY27</th></tr></thead><tbody>
            <tr><td>Gains on equity securities in other income (pre-tax)</td><td class="num">${money(inv.gains.q3.total)}</td><td class="num">${money(inv.gains.m9.total)}</td></tr>
            <tr><td>– paper gains on listed stakes still held</td><td class="num">${money(inv.gains.q3.public_unreal_held)}</td><td class="num">${money(inv.gains.m9.public_unreal_held)}</td></tr>
            <tr><td>– private marks: upward revaluations</td><td class="num">${money(inv.private.roll_q3.gains)}</td><td class="num">${money(inv.private.roll_9m.gains)}</td></tr>
            <tr><td>– private impairments & losses</td><td class="num">${money(inv.private.roll_q3.impair)}</td><td class="num">${money(inv.private.roll_9m.impair)}</td></tr>
            <tr><td>– on stakes sold or reclassified in the period (balance) ${chip('est')}</td><td class="num">${money(inv.gains.q3.total - inv.gains.q3.public_unreal_held - inv.private.roll_q3.gains - inv.private.roll_q3.impair)}</td><td class="num">${money(inv.gains.m9.total - inv.gains.m9.public_unreal_held - inv.private.roll_9m.gains - inv.private.roll_9m.impair)}</td></tr>
            <tr><td>Cash from selling stakes (investing cash flow)</td><td class="num">${money(inv.gains.proceeds_q3)}</td><td class="num">${money(inv.gains.proceeds_9m)}</td></tr>
            <tr><td>Cash spent buying stakes (investing cash flow)</td><td class="num">−${money(inv.gains.purchases_q3)}</td><td class="num">−${money(inv.gains.purchases_9m)}</td></tr>
          </tbody></table></div>
          <p class="sub">All of these gains flow through "other income, net" in the income statement and are subtracted again in the operating cash-flow reconciliation. NVIDIA spent ${money(inv.gains.purchases_9m - inv.gains.proceeds_9m)} more buying stakes than it received from selling them in nine months. The Q3 private impairment of $1.8B is not attributed to a company.</p></div>
      </div>
      <div class="card"><h3>Commitments at 25 Oct 2026 ($ billions) ${src('q3cfo')}</h3>
        <div class="tw"><table><thead><tr><th>Commitment</th>${com.cols.map((c) => `<th>${c}</th>`).join('')}<th>26 Jul</th><th class="l">Status</th></tr></thead><tbody>
          ${com.rows.map((r) => `<tr><td>${r.k}</td>${r.v.map((x, i) => `<td class="num" ${i === 6 ? 'style="font-weight:600"' : ''}>${x}</td>`).join('')}<td class="num muted">${r.q2}</td><td class="wrapcell">${r.k.startsWith('Equity') ? chip('cond') : chip('bind')} ${r.status}</td></tr>`).join('')}
          <tr class="total"><td>Total commitments</td><td colspan="6"></td><td class="num">${com.total}</td><td class="num muted">366</td><td></td></tr>
          <tr><td>Neocloud agreements (formerly "AI cloud agreements")</td>${com.neocloud.v.map((x) => `<td class="num">${x}</td>`).join('')}<td class="num muted">${com.neocloud.q2}</td><td class="wrapcell">${chip('cond')} ${com.neocloud.status}</td></tr>
        </tbody></table></div>
        <div class="tw"><table><thead><tr><th>Guarantee</th><th>Maximum exposure</th><th class="l">How it works</th></tr></thead><tbody>
          ${com.guarantees.map((g) => `<tr><td>${g.k}</td><td class="num">$${g.v.toFixed(1)}B</td><td class="wrapcell">${chip('cond')} ${g.status}</td></tr>`).join('')}
          <tr class="total"><td>Total (26 Jul: $${com.guarantees_q2}B)</td><td class="num">$${com.guarantees_total.toFixed(1)}B</td><td class="wrapcell">"To date, we have not made any payments related to our guarantees."</td></tr>
        </tbody></table></div>
        <div class="tw"><table><thead><tr><th>Other obligations and intentions</th><th>Amount</th><th class="l">Status</th></tr></thead><tbody>
          <tr><td>CoreWeave: buy any unsold cloud capacity ${src('crwv8k')}</td><td class="num">$6.3B initial value</td><td class="wrapcell">${chip('bind')} Order of 9 Sep 2025, runs to 13 Apr 2032, subject to delivery and availability. Disclosed by CoreWeave; NVIDIA reports it within cloud service agreements.</td></tr>
          <tr><td>Hugging Face acquisition ${src('hf8k')}</td><td class="num">$11.9B + up to $1.0B retention</td><td class="wrapcell">${chip('cond')} Definitive agreement 2 Sep 2026; expected to close in H1 calendar 2027, subject to approvals (DOJ review reported).</td></tr>
          <tr><td>Anthropic private placement ${src('ant424')}</td><td class="num">$10.0B</td><td class="wrapcell">${chip('bind')} Agreed before the IPO; scheduled to close on 19–20 Nov, after the 25 Oct balance sheet.</td></tr>
          <tr><td>Groq licence: consideration still payable ${src('q2q')}</td><td class="num">$986M (26 Jul)</td><td class="wrapcell">${chip('bind')} Balance of $17B total; $13B paid Dec 2025.</td></tr>
          <tr><td>Senior notes ${src('q3supp')}</td><td class="num">${money(bs.debt_lt)}</td><td class="wrapcell">${chip('bind')} Includes ~$25B issued in June 2026; $1B repaid in Q3.</td></tr>
          <tr><td>Operating leases already started ${src('q3supp')}</td><td class="num">${money(bs.oplease_lt)} long-term</td><td class="wrapcell">${chip('bind')} On the balance sheet.</td></tr>
          <tr><td>OpenAI: up to $100B infrastructure investment (Sept 2025 letter of intent)</td><td class="num">—</td><td class="wrapcell">${chip('intent')} Superseded by a ~$30B equity investment; Jensen Huang said the original plan was probably "not in the cards" ${src('cnbcoai')}.</td></tr>
          <tr><td>Further SB Energy credit support (~3.8 GW)</td><td class="num">${chip('und')}</td><td class="wrapcell">${chip('intent')} An option "exercisable in our sole discretion" ${src('sb8k')}.</td></tr>
        </tbody></table></div></div>
      <div class="card"><h3>When NVIDIA's investors, borrowers and customers are the same companies</h3>
        <div class="tw"><table><thead><tr><th>Counterparty</th><th class="l">NVIDIA's role</th><th class="l">Who pays whom</th><th class="l">Who bears the loss if demand disappoints</th></tr></thead><tbody>
          <tr><td>OpenAI</td><td class="wrapcell">Shareholder (~$30B, reported) · guarantor of up to $105B of lease payments at SB Energy's Ohio campus · supplier (via cloud providers and the campus)</td><td class="wrapcell">OpenAI pays rent to SB Energy for a campus that hosts only NVIDIA hardware; NVIDIA sells the systems. If OpenAI defaults, NVIDIA pays SB Energy the shortfall between the guaranteed lease value and what re-letting or a sale recovers.</td><td class="wrapcell"><b>NVIDIA</b>, after SB Energy's re-letting. OpenAI's promise to reimburse NVIDIA is worth little if OpenAI is insolvent. Exposure starts in FY2029 and grows building by building. ${chip('cond')}</td></tr>
          <tr><td>Neoclouds (unnamed)</td><td class="wrapcell">Supplier · buyer of capacity under $32B of neocloud agreements · guarantor of $3.5B of land, power and shell leases · investor in some</td><td class="wrapcell">The neocloud buys NVIDIA systems (NVIDIA books revenue upfront), then NVIDIA commits to rent capacity back and shares rental revenue above a minimum.</td><td class="wrapcell"><b>Shared.</b> NVIDIA's commitment only starts once the neocloud is financed and the capacity is accepted, but it then pays for capacity whether or not it is used. Lenders to the neocloud rely partly on NVIDIA's guarantees. ${chip('cond')}</td></tr>
          <tr><td>CoreWeave</td><td class="wrapcell">Shareholder (47.2M shares) · large customer · buyer of last resort for unsold capacity ($6.3B)</td><td class="wrapcell">CoreWeave buys NVIDIA GPUs and sells compute; NVIDIA pays for whatever CoreWeave cannot sell until April 2032.</td><td class="wrapcell"><b>NVIDIA</b> bears utilisation risk up to $6.3B, plus the fall in its CoreWeave shares (${spct(inv.listed[2].val20 / inv.listed[2].v13f - 1, 0)} since 30 Sep). ${chip('bind')}</td></tr>
          <tr><td>Anthropic</td><td class="wrapcell">Shareholder (pre-IPO stake + $10B at IPO) · supplier via cloud providers</td><td class="wrapcell">Anthropic rents NVIDIA-based capacity from clouds (and from SpaceX/xAI, Nscale, Lambda) and committed in Nov 2025 to use up to 1GW of NVIDIA systems.</td><td class="wrapcell"><b>Anthropic's shareholders first</b>; NVIDIA through its equity and any lost sales. No disclosed NVIDIA guarantee. ${chip('rep')}</td></tr>
          <tr><td>SpaceX / xAI ("SpaceXSI")</td><td class="wrapcell">Shareholder (130.5M SpaceX shares) · supplier</td><td class="wrapcell">SpaceX's AI unit buys NVIDIA systems; NVIDIA's stake followed its earlier xAI investment.</td><td class="wrapcell">NVIDIA through equity value and sales. ${chip('rep')}</td></tr>
          <tr><td>Nebius</td><td class="wrapcell">Shareholder (shares + pre-funded warrant over 21.1M shares) · supplier</td><td class="wrapcell">Nebius buys NVIDIA systems to run its AI cloud.</td><td class="wrapcell">NVIDIA through equity value (Nebius shares ${spct(inv.listed[6].val20 / inv.listed[6].v13f - 1, 0)} since 30 Sep) and sales.</td></tr>
          <tr><td>Infrastructure financiers (unnamed)</td><td class="wrapcell">Equity-method investor in variable-interest entities</td><td class="wrapcell">These vehicles finance AI data centres that buy NVIDIA hardware.</td><td class="wrapcell"><b>NVIDIA</b> up to ${money(inv.private.vie_max_loss)} (carrying value plus committed amounts). ${chip('rep')}</td></tr>
        </tbody></table></div>
        <p class="sub">Binding means NVIDIA must pay once the contract's conditions are met. Conditional means payment depends on events that have not happened yet (financing, construction, a customer default). Intention means an announced plan with no binding obligation.</p></div>`;
  }

  // ---------- VALUE ----------
  function rValue() {
    const k = ST.active, a = A(k), g = G();
    const pm = { 3: E.peModel(a, BASEYR, S, g, null, 3), 5: E.peModel(a, BASEYR, S, g, null, 5), 10: E.peModel(a, BASEYR, S, g, null, 10) };
    const d = E.dcf(a, BASEYR, S, g);
    const h = g.horizon, m = pm[h];
    // grid
    const peList = [8, 10, 12, 15, 18, 22, 26];
    const e0 = m.exitEPS;
    const epsList = [0.4, 0.6, 0.8, 1, 1.2, 1.4].map((f) => +(e0 * f).toFixed(2));
    const grid = E.grid(a, BASEYR, S, g, h, epsList, peList);
    // sensitivity r × gInf
    const rs = [0.08, 0.09, 0.10, 0.11, 0.12, 0.13], gs = [0.02, 0.025, 0.03, 0.035, 0.04];
    const sens = rs.map((r) => gs.map((gi) => E.dcf(Object.assign({}, a, { gInf: gi }), BASEYR, S, Object.assign({}, g, { r })).perShare));
    const rr = ST.revR;
    const gR = Object.assign({}, g, { r: rr });
    const revKeys = ['g1', 'constG', 'opm', 'gmLR', 'exitPE'];
    const rev = revKeys.map((kk) => E.reverse(kk, a, BASEYR, S, gR, P0, h));
    const implied = E.reverse('r', a, BASEYR, S, g, P0, h);
    const r8 = revKeys.map((kk) => E.reverse(kk, a, BASEYR, S, Object.assign({}, g, { r: 0.08 }), P0, h));
    const r12 = revKeys.map((kk) => E.reverse(kk, a, BASEYR, S, Object.assign({}, g, { r: 0.12 }), P0, h));
    const en8 = E.epsNeeded(a, BASEYR, S, g, h, 0.08, a.exitPE), en12 = E.epsNeeded(a, BASEYR, S, g, h, 0.12, a.exitPE);
    const fx = (z) => (z.x == null ? 'not reachable' : z.fmt === 'x' ? xx(z.x) : pct(z.x));
    $('#v-value').innerHTML = `
      <div><h2>Three ways to value the shares</h2><p class="lede">All three share one set of assumptions per scenario. Pick a scenario to edit; changes flow to the answer screen and scenario table. The starting point is FY2027E: nine reported months plus NVIDIA's Q4 guidance (${money(BASEYR.rev)} revenue, ${pct(BASEYR.opm)} operating margin, ${ps(BASEYR.eps)} operating EPS) ${chip('est')}.</p></div>
      <div class="row between"><div class="seg" role="group" aria-label="Scenario to edit">${['bear', 'base', 'bull'].map((s) => `<button data-active="${s}" aria-pressed="${s === k}">${ST.scen[s].name}</button>`).join('')}</div>
        <div class="row"><div class="seg" role="group" aria-label="Holding period">${[3, 5, 10].map((n) => `<button data-horizon="${n}" aria-pressed="${n === h}">${n} yr</button>`).join('')}</div><button class="btn sm" data-act="reset-scen">Reset ${a.name.toLowerCase()} case</button></div></div>
      <div class="why" id="why2" aria-live="polite">${lastWhy || 'Edit any input below; the explanation of what changed appears here.'}</div>
      <details open><summary>${a.name}-case assumptions</summary><div class="in">
        <p class="sub">${E.RATIONALE[k]}</p>
        <div class="grid g2">
          <fieldset><legend>Revenue growth</legend><div class="ctls">${['g1', 'g2', 'g3', 'gT'].map((x) => ctl(x, k)).join('')}</div></fieldset>
          <fieldset><legend>Margins & tax</legend><div class="ctls">${['gm1', 'gmLR', 'ox1', 'oxLR', 'tax'].map((x) => ctl(x, k)).join('')}</div></fieldset>
          <fieldset><legend>Earnings model (A)</legend><div class="ctls">${['shareChg', 'payout', 'exitPE'].map((x) => ctl(x, k)).join('')}</div></fieldset>
          <fieldset><legend>Cash-flow model (B)</legend><div class="ctls">${['capex', 'da', 'nwc', 'gInf', 'ronic', 'invHaircut'].map((x) => ctl(x, k)).join('')}${ctl('r', null, { sfx: '-v' })}</div></fieldset>
        </div></div></details>

      <div class="card"><div class="head"><h3>A. Earnings and P/E model</h3><span class="sub">${a.name} case · required return ${pct(g.r)}</span></div>
        <div class="tw"><table><thead><tr><th>Holding period</th><th>Exit year EPS</th><th>Exit P/E</th><th>Exit price*</th><th>Value today at ${pct(g.r, 0)}</th><th>Annual return at ${ps(P0)}</th></tr></thead><tbody>
          ${[3, 5, 10].map((n) => `<tr ${n === h ? 'class="total"' : ''}><td>${n} years (FY${27 + n})</td><td class="num">${ps(pm[n].exitEPS)}</td><td class="num">${xx(pm[n].pe)}</td><td class="num">${ps0(pm[n].exitPrice)}</td><td class="num">${ps0(pm[n].fair)}</td><td class="num ${cls(pm[n].irr - g.r)}">${pct(pm[n].irr)}</td></tr>`).join('')}
        </tbody></table></div>
        <p class="sub">*Exit price = P/E × EPS (${ps0(m.exitOp)}) + investments per share (${ps(m.exitInvPS)}) + cash built up beyond dividends and buybacks (${ps(m.exitCashPS)}), ${h}-year case. Dividends are counted when paid. Today is treated as the end of FY2027 (Jan 2027).</p>
        <div class="grid g2">
          <div><h4>Where the ${h}-year return comes from</h4>
            <div class="tw"><table><tbody>
              <tr><td>Operating EPS growth (${ps(m.eps0)} → ${ps(m.exitEPS)})</td><td class="num">${spct(m.epsG)} a year</td></tr>
              <tr><td>Change in P/E (${xx(m.peNow)} today on FY27E, ex-investments → ${xx(m.pe)})</td><td class="num">${spct(m.peChg)} a year</td></tr>
              <tr><td>Dividends</td><td class="num">${spct(m.divPart, 2)} a year</td></tr>
              <tr><td>Cash build-up, investments & compounding</td><td class="num">${spct(m.otherPart, 2)} a year</td></tr>
              <tr class="total"><td>Annualised shareholder return</td><td class="num">${pct(m.irr)}</td></tr>
            </tbody></table></div></div>
          <div><h4>EPS × P/E grid: share price (annual return) in FY${27 + h}</h4>
            <div class="tw"><table class="grid-table"><thead><tr><th>EPS ↓ / P/E →</th>${peList.map((p) => `<th>${p}×</th>`).join('')}</tr></thead><tbody>
              ${grid.map((row, i) => `<tr><td class="num" style="text-align:left">${ps(epsList[i])}${i === 3 ? ' ◀' : ''}</td>${row.map((c) => { const w = Math.min(45, Math.abs(c.ret) * 120); return `<td class="${c.ret >= 0 ? 'heat-pos' : 'heat-neg'} ${i === 3 && Math.abs(c.pe - a.exitPE) < 0.01 ? 'hl' : ''}" style="--w:${w}%">${ps0(c.price)}<br><span style="font-size:0.7rem">${spct(c.ret, 0)}</span></td>`; }).join('')}</tr>`).join('')}
            </tbody></table></div>
            <p class="sub">◀ marks the scenario's own EPS. Prices include investments and cash build-up; returns include dividends (not reinvested).</p></div>
        </div>
        <details><summary>Year-by-year earnings forecast</summary><div class="in"><div class="tw"><table><thead><tr><th>Year</th><th>Revenue</th><th>Growth</th><th>Gross margin</th><th>Op. costs</th><th>Op. margin</th><th>Net income</th><th>Shares</th><th>EPS</th><th>Dividend</th></tr></thead><tbody>
          <tr class="total"><td>FY27E (base year)</td><td class="num">${money(BASEYR.rev)}</td><td class="num">—</td><td class="num">${pct(BASEYR.gm)}</td><td class="num">${pct(BASEYR.opexPct)}</td><td class="num">${pct(BASEYR.opm)}</td><td class="num">${money(BASEYR.opNI)}</td><td class="num">${BASEYR.shares.toLocaleString()}</td><td class="num">${ps(BASEYR.eps)}</td><td class="num">$0.76</td></tr>
          ${pm[10].rows.slice(0, 10).map((x) => `<tr><td>${x.label}</td><td class="num">${money(x.rev)}</td><td class="num">${spct(x.g, 0)}</td><td class="num">${pct(x.gm)}</td><td class="num">${pct(x.ox)}</td><td class="num">${pct(x.opm)}</td><td class="num">${money(x.ni)}</td><td class="num">${Math.round(x.shares).toLocaleString()}</td><td class="num">${ps(x.eps)}</td><td class="num">${ps(x.dps)}</td></tr>`).join('')}
        </tbody></table></div><p class="sub">FY27E dividend: $0.01 + three quarters at $0.25.</p></div></details>
      </div>

      <div class="card"><div class="head"><h3>B. Discounted cash flow</h3><span class="sub">${a.name} case · ${pct(g.r)} discount rate · ${pct(a.gInf)} terminal growth</span></div>
        <div class="grid g2">
          <div><div id="wf-dcf"></div>
            <div class="tw" style="margin-top:10px"><table><tbody>
              <tr class="total"><td>Value per share (÷ ${d.shares.toLocaleString()}M diluted shares)</td><td class="num">${ps(d.perShare)}</td></tr>
              <tr><td>Share of enterprise value from beyond year 10</td><td class="num">${pct(d.tvShare, 0)}</td></tr>
              <tr><td>P/E the DCF implies at year ${h} (vs your exit P/E ${xx(a.exitPE)})</td><td class="num">${xx(d.impliedPE(h))}</td></tr>
              <tr><td>Return implied by today's price (solve for discount rate)</td><td class="num">${pct(implied.x)}</td></tr>
            </tbody></table></div></div>
          <div><h4>Sensitivity: value per share</h4>
            <div class="tw"><table class="grid-table"><thead><tr><th>Discount ↓ / Terminal g →</th>${gs.map((x) => `<th>${pct(x)}</th>`).join('')}</tr></thead><tbody>
              ${sens.map((row, i) => `<tr><td class="num" style="text-align:left">${pct(rs[i], 0)}</td>${row.map((v, j) => { const up = v / P0 - 1; const w = Math.min(45, Math.abs(up) * 40); return `<td class="${up >= 0 ? 'heat-pos' : 'heat-neg'} ${Math.abs(rs[i] - g.r) < 1e-9 && Math.abs(gs[j] - a.gInf) < 1e-9 ? 'hl' : ''}" style="--w:${w}%">${ps0(v)}</td>`; }).join('')}</tr>`).join('')}
            </tbody></table></div>
            <p class="sub">Green: above today's price; red: below.</p>
            <div class="prose small"><p><b>Stock-based pay and dilution.</b> Cash flows start from operating profit after stock-based pay (${money(TTM.sbc)} over the last year) and do not add it back. Treating it as a cash-like cost lets the DCF use today's diluted share count without separately forecasting new shares; adding it back and ignoring dilution would count the same cost twice in NVIDIA's favour.</p>
              <p><b>No double counting of investments.</b> Forecast cash flows exclude investment gains and interest income. Cash, Treasuries and the investment portfolio (after your haircut) are added once, at the end. The Anthropic purchase after quarter-end moves ${money(S.investments.anthropic.cost)} from cash to investments.</p></div></div>
        </div>
        <details><summary>Ten-year cash-flow forecast</summary><div class="in"><div class="tw"><table><thead><tr><th>Year</th><th>Revenue</th><th>Operating profit</th><th>After tax</th><th>Capex</th><th>Depreciation</th><th>Working capital</th><th>Free cash flow</th><th>Discount factor</th><th>Present value</th></tr></thead><tbody>
          <tr><td>Q4 FY27 stub</td><td class="num">${money(BASEYR.q4rev)}</td><td class="num">${money(BASEYR.q4opinc)}</td><td class="num">${money(BASEYR.q4opinc * (1 - a.tax))}</td><td colspan="3" class="num muted">net ${money(BASEYR.q4opinc * (1 - a.tax) - d.q4fcf)}</td><td class="num">${money(d.q4fcf)}</td><td class="num">${(d.pvStub / d.q4fcf).toFixed(3)}</td><td class="num">${money(d.pvStub)}</td></tr>
          ${d.rows.map((x) => `<tr><td>${x.label}</td><td class="num">${money(x.rev)}</td><td class="num">${money(x.ebit)}</td><td class="num">${money(x.nopat)}</td><td class="num">−${money(x.capex)}</td><td class="num">+${money(x.da)}</td><td class="num">${x.dnwc >= 0 ? '−' : '+'}${money(Math.abs(x.dnwc))}</td><td class="num">${money(x.fcff)}</td><td class="num">${x.df.toFixed(3)}</td><td class="num">${money(x.pv)}</td></tr>`).join('')}
          <tr class="total"><td>Terminal value</td><td colspan="6" class="num muted">Year-11 after-tax profit ${money(d.y11.nopat)} × (1 − ${pct(a.gInf)} ÷ ${pct(a.ronic, 0)} reinvested) ÷ (${pct(d.r)} − ${pct(a.gInf)})</td><td class="num">${money(d.tv)}</td><td class="num">${(d.pvTV / d.tv).toFixed(3)}</td><td class="num">${money(d.pvTV)}</td></tr>
        </tbody></table></div><p class="sub">Mid-year discounting from 22 Nov 2026. FY27 ends 70 days later; Q4 cash flow is included because the balance sheet is dated 25 Oct.</p></div></details>
      </div>

      <div class="card"><div class="head"><h3>C. Reverse valuation: what today's price assumes</h3>
        <div class="row"><span class="small muted">Required return</span><div class="seg" role="group" aria-label="Required return for reverse valuation">${[0.08, 0.10, 0.12].map((x) => `<button data-revr="${x}" aria-pressed="${Math.abs(x - rr) < 1e-9}">${pct(x, 0)}</button>`).join('')}</div></div></div>
        <p class="sub">Each row changes one input until the ${a.name.toLowerCase()}-case value equals ${ps(P0)}, holding every other ${a.name.toLowerCase()}-case assumption constant (growth path, margins, tax, reinvestment, terminal growth ${pct(a.gInf)}, investments after a ${pct(a.invHaircut, 0)} haircut). The exit P/E row uses the ${h}-year earnings model.</p>
        <div class="tw"><table><thead><tr><th>To justify ${ps(P0)} at ${pct(rr, 0)}…</th><th>Required</th><th>${a.name} case</th><th>Context</th></tr></thead><tbody>
          <tr><td>${rev[0].label}</td><td class="num">${fx(rev[0])}</td><td class="num">${pct(a.g1)}</td><td class="wrapcell">Guidance ~75% ${chip('gui')}; consensus ${pct(S.consensus.fy28.rev / S.consensus.fy27.rev - 1, 0)} ${chip('con')}</td></tr>
          <tr><td>${rev[1].label}</td><td class="num">${fx(rev[1])}</td><td class="num">—</td><td class="wrapcell">Replaces the whole growth path with one rate from FY27E ${money(BASEYR.rev)}</td></tr>
          <tr><td>${rev[2].label}</td><td class="num">${fx(rev[2])}</td><td class="num">${pct(a.gm1 - a.ox1, 0)} → ${pct(a.gmLR - a.oxLR, 0)}</td><td class="wrapcell">TTM operating margin ${pct(TTM.opm)}; FY2023 ${pct(YE.find((y) => y.label === 'FY2023').opm)}</td></tr>
          <tr><td>${rev[3].label}</td><td class="num">${fx(rev[3])}</td><td class="num">${pct(a.gmLR)}</td><td class="wrapcell">TTM gross margin ${pct(TTM.gm)}</td></tr>
          <tr><td>${rev[4].label}, ${h} years</td><td class="num">${fx(rev[4])}</td><td class="num">${xx(a.exitPE)}</td><td class="wrapcell">Today ${xx(P0 / TTM.eps)} trailing, ${xx(P0 / S.consensus.fy28.eps)} FY28 consensus</td></tr>
          <tr class="total"><td>Return the ${a.name.toLowerCase()} case earns at today's price (DCF)</td><td class="num">${pct(implied.x)}</td><td colspan="2" class="wrapcell">Solves for the discount rate that makes the DCF equal ${ps(P0)}</td></tr>
        </tbody></table></div>
        <div class="grid g2">
          <div class="prose"><h4>What has to be true to earn 8% a year from here?</h4>
            <p>Holding the rest of the ${a.name.toLowerCase()} case: ${r8[0].x == null ? 'no FY28 growth rate in range gets there' : `FY28 revenue can be <b>${spct(r8[0].x, 0)}</b> vs FY27`}, or revenue can grow <b>${fx(r8[1])}</b> a year for ten years, or operating margin can settle at <b>${fx(r8[2])}</b>. On the earnings model, FY${27 + h} EPS of <b>${ps(en8.eps)}</b> at a ${xx(a.exitPE)} P/E is enough (the ${a.name.toLowerCase()} case has ${ps(en8.epsModel)}). An 8% return needs NVIDIA's earnings to shrink from here, or the multiple to stay near ${fx(r8[4])}.</p></div>
          <div class="prose"><h4>…and 12%?</h4>
            <p>FY28 revenue growth of <b>${fx(r12[0])}</b>, or <b>${fx(r12[1])}</b> a year for ten years, or a sustained operating margin of <b>${fx(r12[2])}</b>. On the earnings model, FY${27 + h} EPS of <b>${ps(en12.eps)}</b> at ${xx(a.exitPE)}, or an exit P/E of <b>${fx(r12[4])}</b> on the ${a.name.toLowerCase()} case's EPS. Both are below management guidance; the question is whether FY28 is a peak.</p></div>
        </div></div>`;
    C.waterfall($('#wf-dcf'), d.bridge, (v) => money(v));
  }

  // ---------- SCENARIOS ----------
  function rScenarios() {
    const g = G(), h = g.horizon;
    const sums = { bear: summary('bear'), base: summary('base'), bull: summary('bull') };
    const k = ST.active;
    const rep = E.stressReport(A(k), BASEYR, S, g, ST.stress);
    const pk = E.peakRegain(A(k), BASEYR, S, g, S.price.record_close, h, ST.peakPE || A(k).exitPE);
    const st = ST.stress;
    const sctl = (grp, key, label, min, max, step, unit, mult = 100) => `<div class="ctl"><label for="st-${grp}-${key}">${label}</label><span class="val"><input type="number" id="st-${grp}-${key}" data-stress="${grp}" data-skey="${key}" data-mult="${mult}" min="${min}" max="${max}" step="${step}" value="${+(st[grp][key] * mult).toFixed(2)}"><span class="unit">${unit}</span></span></div>`;
    const sname = { slowdown: 'Slower AI infrastructure spending', margins: 'Lower margins', export: 'Export restrictions', defaults: 'Customer defaults & financing losses', writedown: 'Investment write-downs', lowpe: 'Lower market multiple', accounting: 'Accounting or regulatory adjustment' };
    const sdesc = {
      slowdown: `Caps FY28 growth and FY29 growth at the levels below (permanent: lower revenue path).${sctl('slowdown', 'g1', 'FY28 growth at most', -50, 100, 1, '%')}${sctl('slowdown', 'g2', 'FY29 growth at most', -70, 50, 1, '%')}`,
      margins: `Cuts gross margin in FY28 and in the long run, for example from custom-chip competition (permanent).${sctl('margins', 'gm1', 'FY28 gross margin cut', 0, 20, 0.5, 'pts')}${sctl('margins', 'gmLR', 'Long-run gross margin cut', 0, 30, 0.5, 'pts')}`,
      export: `Removes a share of revenue in every year (permanent). China-headquartered customers were ${pct(S.other.china_q3 / QE[QE.length - 1].rev, 1)} of Q3 revenue, incl. $2.4B of licensed Hopper sales that have now stopped ${src('call')}.${sctl('export', 'cut', 'Revenue lost', 0, 40, 0.5, '%')}`,
      defaults: `One-off: a share of the $118B guarantees is paid out, receivables are written off and neocloud capacity is paid for but unused (after tax). Permanent: the defaulting customers stop buying.${sctl('defaults', 'guar', 'Guarantees paid out', 0, 100, 1, '%')}${sctl('defaults', 'ar', 'Receivables written off', 0, 50, 1, '%')}${sctl('defaults', 'neo', 'Neocloud commitments wasted', 0, 100, 1, '%')}${sctl('defaults', 'revLoss', 'Revenue permanently lost', 0, 30, 0.5, '%')}`,
      writedown: `One-off: marks down the investment portfolio (after your haircut). No effect on earning power.${sctl('writedown', 'pct', 'Further write-down', 0, 100, 5, '%')}`,
      lowpe: `Permanent: the market pays less for each dollar of earnings (earnings model) and demands a higher return (DCF).${sctl('lowpe', 'peCut', 'Exit P/E cut', 0, 60, 1, '%')}${sctl('lowpe', 'dr', 'Discount rate add-on', 0, 5, 0.25, 'pts')}`,
      accounting: `Hypothetical. One-off: a settlement and the time-value cost of revenue restated into later periods. Permanent: revenue that depended on NVIDIA's own financing is removed, plus a governance premium on the required return.${sctl('accounting', 'fine', 'Settlement or fine', 0, 50000, 500, '$M', 1)}${sctl('accounting', 'restate', 'Revenue restated to later periods', 0, 30, 1, '%')}${sctl('accounting', 'lagYears', 'Delay (years)', 0, 3, 0.25, 'yrs', 1)}${sctl('accounting', 'financedShare', 'Revenue reliant on NVIDIA financing (removed)', 0, 40, 1, '%')}${sctl('accounting', 'govDr', 'Governance premium', 0, 4, 0.25, 'pts')}`,
    };
    const modelsDiffer = (s, kk) => {
      const d = s.dcfObj, p = s.peObj;
      const ip = d.impliedPE(h);
      return `${ST.scen[kk].name}: DCF ${ps0(s.dcf)} vs earnings model ${ps0(s.pe)}. The DCF's value at year ${h} equals ${xx(ip)} earnings, against your exit P/E of ${xx(ST.scen[kk].exitPE)}${Math.abs(ip - ST.scen[kk].exitPE) > 2 ? (ip > ST.scen[kk].exitPE ? '; the DCF is the more generous because it credits growth beyond the holding period' : '; the earnings model is the more generous because your exit multiple is above what the cash flows support at this discount rate') : '; the two broadly agree'}. ${pct(s.tvShare, 0)} of DCF value sits beyond year 10.`;
    };
    $('#v-scenarios').innerHTML = `
      <div><h2>Scenarios and stress tests</h2><p class="lede">Three editable cases with stated reasons, then shocks you can switch on. One-off losses and permanent changes to earning power are shown separately.</p></div>
      <div class="tw"><table><thead><tr><th></th>${['bear', 'base', 'bull'].map((kk) => `<th><span style="display:inline-block;width:8px;height:8px;border-radius:2px;background:${SCOL[kk]};margin-right:6px"></span>${ST.scen[kk].name}</th>`).join('')}</tr></thead><tbody>
        <tr class="total"><td>Fair value per share (DCF)</td>${['bear', 'base', 'bull'].map((kk) => `<td class="num">${ps0(sums[kk].dcf)}</td>`).join('')}</tr>
        <tr><td>Implied market cap</td>${['bear', 'base', 'bull'].map((kk) => `<td class="num">${money(sums[kk].mcap)}</td>`).join('')}</tr>
        <tr><td>Upside / downside from ${ps(P0)}</td>${['bear', 'base', 'bull'].map((kk) => `<td class="num ${cls(sums[kk].upside)}">${spct(sums[kk].upside, 0)}</td>`).join('')}</tr>
        <tr><td>Earnings-model value (${h} yr, ${pct(g.r, 0)})</td>${['bear', 'base', 'bull'].map((kk) => `<td class="num">${ps0(sums[kk].pe)}</td>`).join('')}</tr>
        <tr><td>Annual return at today's price, ${h} years</td>${['bear', 'base', 'bull'].map((kk) => `<td class="num ${cls(sums[kk].irr)}">${pct(sums[kk].irr)}</td>`).join('')}</tr>
        <tr><td>Buy-below price (${pct(ST.mos, 0)} margin of safety)</td>${['bear', 'base', 'bull'].map((kk) => `<td class="num">${ps0(sums[kk].dcf * (1 - ST.mos))}</td>`).join('')}</tr>
        <tr><td>Value beyond year 10</td>${['bear', 'base', 'bull'].map((kk) => `<td class="num">${pct(sums[kk].tvShare, 0)}</td>`).join('')}</tr>
        <tr><td>FY28 / FY29 / FY30 growth</td>${['bear', 'base', 'bull'].map((kk) => `<td class="num">${spct(A(kk).g1, 0)} / ${spct(A(kk).g2, 0)} / ${spct(A(kk).g3, 0)}</td>`).join('')}</tr>
        <tr><td>Gross margin FY28 → long run</td>${['bear', 'base', 'bull'].map((kk) => `<td class="num">${pct(A(kk).gm1, 0)} → ${pct(A(kk).gmLR, 0)}</td>`).join('')}</tr>
        <tr><td>Operating margin FY28 → long run</td>${['bear', 'base', 'bull'].map((kk) => `<td class="num">${pct(A(kk).gm1 - A(kk).ox1, 0)} → ${pct(A(kk).gmLR - A(kk).oxLR, 0)}</td>`).join('')}</tr>
        <tr><td>FY${27 + h} EPS · exit P/E</td>${['bear', 'base', 'bull'].map((kk) => `<td class="num">${ps(sums[kk].peObj.exitEPS)} · ${xx(A(kk).exitPE, 0)}</td>`).join('')}</tr>
        <tr><td></td>${['bear', 'base', 'bull'].map((kk) => `<td><button class="btn sm" data-edit="${kk}">Edit ${ST.scen[kk].name.toLowerCase()}</button></td>`).join('')}</tr>
      </tbody></table></div>
      <div class="grid g3">${['bear', 'base', 'bull'].map((kk) => `<div class="card flat"><h4><span style="display:inline-block;width:8px;height:8px;border-radius:2px;background:${SCOL[kk]};margin-right:6px"></span>Why the ${ST.scen[kk].name.toLowerCase()} case</h4><p class="small ink2">${E.RATIONALE[kk]}</p></div>`).join('')}</div>
      <div class="card"><h3>Why the models give different answers</h3>
        <ul class="flags">${['bear', 'base', 'bull'].map((kk) => `<li>${chip('est', ST.scen[kk].name)}<span>${modelsDiffer(sums[kk], kk)}</span></li>`).join('')}</ul>
        <p>Neither number is averaged with the other. The DCF is the better guide in the bull case, where most value lies beyond the holding period. In the bear case the earnings model is more realistic, because a cyclical business rarely earns a steady perpetuity after a collapse. Both methods are very sensitive to the long-run margin and to the discount rate: a one-point change in the required return moves the base case by about ${ps0(Math.abs(E.dcf(A('base'), BASEYR, S, Object.assign({}, g, { r: g.r + 0.01 })).perShare - sums.base.dcf))} a share.</p></div>
      <div class="card"><div class="head"><h3>Stress tests on the ${A(k).name.toLowerCase()} case</h3><div class="row"><div class="seg" role="group" aria-label="Scenario for stress tests">${['bear', 'base', 'bull'].map((s) => `<button data-active="${s}" aria-pressed="${s === k}">${ST.scen[s].name}</button>`).join('')}</div><button class="btn sm" data-act="reset-stress">Reset stress tests</button></div></div>
        <div class="grid g2">${Object.keys(sname).map((sk) => `<fieldset><legend>${sname[sk]}</legend><label class="toggle"><input type="checkbox" data-stress-on="${sk}" ${st[sk].on ? 'checked' : ''}> Apply</label><div class="small ink2" style="margin:6px 0">${sdesc[sk].split('<div class="ctl">')[0]}</div><div class="ctls two">${sdesc[sk].split('<div class="ctl">').slice(1).map((x) => '<div class="ctl">' + x).join('')}</div></fieldset>`).join('')}</div>
        <div class="tw"><table><thead><tr><th>Stress test (each on its own)</th><th>DCF value</th><th>One-off loss</th><th>Lower earning power</th><th>Earnings-model value</th></tr></thead><tbody>
          <tr><td>${A(k).name} case, no stress</td><td class="num">${ps0(rep.v0)}</td><td class="num">—</td><td class="num">—</td><td class="num">${ps0(rep.pe0)}</td></tr>
          ${rep.each.map((x) => `<tr ${x.on ? '' : 'class="muted"'}><td>${sname[x.k]} ${x.on ? chip('est', 'On') : ''}</td><td class="num">${ps0(x.value)}</td><td class="num">${x.oneOff ? ps(x.oneOff) : '—'}${x.oneOffTotal ? `<br><span class="small muted">${money(x.oneOffTotal)}</span>` : ''}</td><td class="num">${Math.abs(x.permanent) > 0.005 ? ps(x.permanent) : '—'}</td><td class="num">${ps0(x.peValue)}</td></tr>`).join('')}
          <tr class="total"><td>Everything switched on together</td><td class="num">${rep.anyOn ? ps0(rep.combined) : '—'}</td><td class="num">${rep.anyOn ? ps(rep.combinedOneOff) : '—'}</td><td class="num">${rep.anyOn ? ps(rep.combinedPermanent) : '—'}</td><td class="num">${rep.anyOn ? ps0(rep.combinedPE) : '—'}</td></tr>
        </tbody></table></div>
        <p class="sub">Rows show each test alone, using its settings, even when it is switched off. The bottom row combines only the tests switched on. A one-off loss is subtracted once from today's value; lower earning power reduces every future year. Even very large one-off losses are small per share (each $10B is ${ps(10000 / S.shares.q3_diluted_wavg)}), while modest permanent changes move value a lot.</p></div>
      <div class="card"><h3>The accounting and regulatory question</h3>
        <div class="grid g3">
          <div class="prose"><h4>${chip('rep', 'Confirmed')}</h4><ul class="small">
            <li>The Q3 10-Q was not filed with the results; NVIDIA plans to file "in the coming weeks" and gave no reason ${src('q3cfo')}.</li>
            <li>An independent board committee, advised by Wachtell, Lipton, Rosen & Katz, is investigating matters arising from reports about the former CEO ${src('board2')}.</li>
            <li>Receivables rose to 64 days of sales with extended payment terms for some customers ${src('q3cfo')}; guarantees reached $118B and neocloud commitments $32B.</li>
            <li>Q3 private-investment impairments were $1.8B ${src('q3cfo')}.</li></ul></div>
          <div class="prose"><h4>${chip('med', 'Reported, not confirmed')}</h4><ul class="small">
            <li>Reuters (20 Nov, two people briefed): SEC enforcement staff are examining potential accounting issues; when it began and which practices are involved are unknown. The SEC declined to comment ${src('fool20')}.</li>
            <li>The WSJ reported on 17 Nov that the SEC was investigating, without saying what about.</li>
            <li>California's Attorney General served a subpoena (19 Nov) about the Huang matter and whether investors were misled ${src('foolwhy')}.</li>
            <li>A DOJ review of the Hugging Face deal.</li></ul></div>
          <div class="prose"><h4>${chip('und', 'Unknown')}</h4><ul class="small">
            <li>Whether the 10-Q delay relates to the board investigation, the SEC inquiry, or neither.</li>
            <li>Whether any revenue, receivable, guarantee, capacity agreement or investment mark would be restated.</li>
            <li>Whether the auditor will qualify its review, or whether internal-control weaknesses will be reported.</li></ul></div>
        </div>
        <p>To size a hypothetical, switch on <b>Accounting or regulatory adjustment</b> above. A restatement that only moves revenue between periods costs little value (time value only), whereas evidence that part of revenue depended on NVIDIA's own financing would lower earning power permanently. The second matters far more.</p></div>
      <div class="card"><h3>The previous peak: what it would take to get back</h3>
        <div class="ctl" style="max-width:420px"><label for="in-peakpe">Exit P/E for this test</label><span class="val"><input type="number" id="in-peakpe" min="5" max="45" step="0.5" value="${ST.peakPE || A(k).exitPE}"><span class="unit">×</span></span></div>
        <div class="tw"><table><tbody>
          <tr><td>Record close, ${date(S.price.record_date)} ${src('yq')}</td><td class="num">${ps(S.price.record_close)} (${money(pk.mcPeak)} at today's share count)</td></tr>
          <tr><td>FY${27 + h} EPS needed at ${xx(ST.peakPE || A(k).exitPE)} (after ${ps(E.peModel(A(k), BASEYR, S, g, null, h).exitInvPS + E.peModel(A(k), BASEYR, S, g, null, h).exitCashPS)} of investments and cash per share)</td><td class="num">${ps(pk.epsNeed)}</td></tr>
          <tr><td>${A(k).name}-case FY${27 + h} EPS</td><td class="num">${ps(pk.epsModel)}</td></tr>
          <tr><td>Revenue needed at the ${A(k).name.toLowerCase()} case's ${pct(pk.opm, 0)} operating margin</td><td class="num">${money(pk.revNeed)} (case: ${money(pk.revModel)})</td></tr>
          <tr class="total"><td>First year the ${A(k).name.toLowerCase()} case's own price path (exit P/E × EPS + cash + investments) passes the peak</td><td class="num">${pk.year ? pk.year.label : 'Not within 10 years'}</td></tr>
        </tbody></table></div>
        <p class="sub">The old price is a reference point only and plays no part in any fair value. Around the peak, FY28 consensus EPS was about ${ps(S.consensus.fy28.eps_60d)}–${ps(S.consensus.fy28.eps_30d)} (Yahoo estimate trend, late Sep to late Oct) ${src('yest')}, so the market paid roughly ${xx(S.price.record_close / S.consensus.fy28.eps_60d, 0)} forward earnings; today it pays ${xx(P0 / S.consensus.fy28.eps)}.</p></div>`;
  }

  // ---------- VERDICT ----------
  function rVerdict() {
    const g = G();
    const s = { bear: summary('bear'), base: summary('base'), bull: summary('bull') };
    const revR = E.reverse('constG', A('base'), BASEYR, S, g, P0, g.horizon);
    $('#v-verdict').innerHTML = `
      <div><h2>Investment judgement</h2><p class="lede">Written from the snapshot of ${date(S.asof)}. The figures in it update with your assumptions; the reasoning does not.</p></div>
      <div class="card verdict"><h3>${chip('est', 'View')} Undervalued on the numbers, with a governance discount that may well be right</h3>
        <p>At ${ps(P0)}, NVIDIA trades at ${xx(P0 / TTM.eps)} trailing GAAP earnings and ${xx(P0 / S.consensus.fy28.eps)} next year's consensus, with a ${pct(TTM.fcf / S.market_cap)} free-cash-flow yield. With a ${pct(g.r, 0)} required return the price only needs revenue to grow about ${pct(revR.x, 0)} a year at base-case margins. The base case (FY28 growth well below guidance, a flat FY29) is worth ${ps0(s.base.dcf)}; the bear case ${ps0(s.bear.dcf)}. The market is roughly balancing a large drop in earnings against an extra discount for an unresolved accounting and governance situation. I would size any position so that the bear case and a qualified or restated 10-Q are survivable.</p></div>
      <div class="grid g2">
        <div class="card prose"><h3>Strongest evidence NVIDIA is undervalued</h3><ul>
          <li><b>The price assumes the business shrinks, and the order book says otherwise.</b> NVIDIA has committed ${'$'}390B to suppliers (up from $279B a quarter earlier), guided Q4 to $130B (+91% y/y) and FY28 to ~75% growth. Even with FY28 at +50% and a flat FY29, the shares are worth ${ps0(s.base.dcf)}.</li>
          <li><b>Profit and cash are real and large.</b> TTM free cash flow of ${money(TTM.fcf)}; ${'$'}${E.per100(TTM).opinc.toFixed(0)} of operating profit per $100 of revenue; ${money(S.other.buyback_remaining)} of buyback authority to be used by end-FY28, which is about ${pct(S.other.buyback_remaining / S.market_cap, 0)} of today's market cap.</li>
          <li><b>The scandal so far is about conduct, not the numbers.</b> The board says it has no reason to believe national security or company secrets were compromised; the SEC inquiry is unconfirmed and unscoped. Consensus FY28 EPS rose in the last week.</li></ul></div>
        <div class="card prose"><h3>Strongest evidence the market's caution is justified</h3><ul>
          <li><b>NVIDIA is increasingly financing its own demand.</b> ${'$'}118B of guarantees (${'$'}105B tied to one OpenAI campus), ${'$'}32B of neocloud capacity commitments, a ${'$'}6.3B CoreWeave backstop, ${money(S.bs.nonmkt_total)} of private stakes largely in customers, and receivables up ${spct(QE[QE.length - 1].ar / QE[QE.length - 2].ar - 1, 0)} in a quarter on "extended payment terms". That is how late-cycle booms look, and it is the likeliest focus of any accounting review.</li>
          <li><b>The customers' own markets are cracking.</b> Since 30 Sep, CoreWeave is ${spct(S.investments.listed[2].val20 / S.investments.listed[2].v13f - 1, 0)}, Nebius ${spct(S.investments.listed[6].val20 / S.investments.listed[6].v13f - 1, 0)}, Intel ${spct(S.investments.listed[1].val20 / S.investments.listed[1].v13f - 1, 0)}; Broadcom fell 12% on reported Google chip cuts. A 2022-style digestion year would cut earnings by half or more.</li>
          <li><b>No permanent CEO, a delayed 10-Q, and regulators circling.</b> These raise the chance of restatement, slower decisions and customer hesitation at the moment the Rubin ramp needs flawless execution.</li></ul></div>
      </div>
      <div class="card prose"><h3>The disclosure that would most change the valuation</h3>
        <p><b>The Q3 FY27 10-Q itself, specifically its notes on revenue recognition, receivables and the neocloud/guarantee arrangements, together with whether the auditor signs off without exceptions.</b> If it arrives soon, unchanged from the release, with no material-weakness disclosure and with a breakdown showing extended terms are limited to investment-grade hyperscalers, the governance discount can unwind and the base case becomes the anchor. If it restates revenue, discloses a material weakness, or shows that a meaningful share of revenue went to customers that NVIDIA financed, guaranteed or invested in, the right model is the bear case with a lower multiple.</p>
        <p>Second in importance: the Q4 FY27 cash flow statement (late February 2027). It will show whether receivables convert to cash and how large the Q4 mark-to-market loss on the investment portfolio is.</p>
        <p class="sub">This is an analytical tool, not investment advice. Check the latest filings before acting; this snapshot will age quickly.</p></div>`;
  }

  // ---------- SOURCES ----------
  function rSources() {
    const kinds = { filing: 'SEC filing', company: 'Company statement', transcript: 'Call transcript', market: 'Market data', consensus: 'Consensus data', media: 'Media report' };
    const rows = Object.entries(SRC).sort((a, b) => (a[1].d < b[1].d ? 1 : -1));
    $('#v-sources').innerHTML = `
      <div><h2>Sources, method and limitations</h2><p class="lede">Snapshot assembled on ${date(S.asof)} from SEC EDGAR (XBRL company facts, filing documents and exhibits), NVIDIA's investor site, Yahoo Finance market data and named press reports. No API key is needed; the tool does not fetch anything live.</p></div>
      <div class="tw"><table><thead><tr><th>Source</th><th>Type</th><th>Date</th><th class="l">Link</th></tr></thead><tbody>
        ${rows.map(([id, s]) => `<tr><td class="l" style="white-space:normal">${s.t}</td><td class="l">${kinds[s.k]}</td><td class="num">${date(s.d)}</td><td class="l"><a href="${s.u}" target="_blank" rel="noopener">Open</a></td></tr>`).join('')}
      </tbody></table></div>
      <div class="grid g2">
        <div class="card prose"><h3>How the numbers were built</h3><ul class="small">
          <li>Quarterly and annual figures come from XBRL facts in each 10-Q and 10-K (latest filed value per period, so restated comparatives win). Q4 figures are the fiscal year less the first three quarters; Q4 EPS and share counts are taken from the Q4 earnings releases.</li>
          <li>Quarterly cash flows are derived from year-to-date statements.</li>
          <li>Per-share data before 10 Jun 2024 is divided by 10, and before 20 Jul 2021 by a further 4.</li>
          <li>Market platforms come from XBRL dimensions; Hyperscale/ACIE figures for Q3 FY26 and Q3 FY27 are from the CFO commentary (rounded to $0.1B).</li>
          <li>Q3 FY27 figures are typed in from the earnings release and supplemental schedule, because no 10-Q exists yet.</li>
          <li>"Operating earnings" = GAAP net income − investment gains × (1 − 21%) − disclosed one-offs × (1 − effective tax rate). It is this tool's estimate, not NVIDIA's non-GAAP measure.</li>
          <li>Listed stakes: 13F share counts at 30 Sep 2026 × 20 Nov 2026 closes, plus the Nebius warrant (13G) and Anthropic placement (424B4).</li></ul></div>
        <div class="card prose"><h3>Model conventions</h3><ul class="small">
          <li>Base year FY2027E = nine reported months + Q4 guidance midpoint; FY28 is the first forecast year.</li>
          <li>Growth: FY28, FY29 and FY30 are set directly, then fade in a straight line to the year-10 rate. Margins fade linearly from FY28 to the long-run value in year 10.</li>
          <li>DCF: free cash flow = after-tax operating profit − capex + depreciation − working capital on new revenue. Terminal value uses value-driver reinvestment (growth ÷ return on new investment). Mid-year discounting from 22 Nov 2026, with a Q4 FY27 stub.</li>
          <li>Earnings model: buybacks happen at the exit P/E; cash beyond dividends and buybacks accumulates and is added at exit, so retained cash is not ignored.</li>
          <li>Per-share values use 24,186M diluted shares (Q3 weighted average).</li>
          <li>Your edits are kept in this browser only (local storage) and can be reset at any time.</li></ul></div>
      </div>
      <div class="card prose"><h3>Known limitations</h3><ul class="small">
        <li>The Q3 FY27 numbers have not been through the 10-Q process and could change.</li>
        <li>Share counts for listed holdings are as of 30 Sep; NVIDIA may have bought or sold since. ${money(S.investments.unidentified_listed)} of listed holdings and most private stakes cannot be named.</li>
        <li>Consensus figures are an aggregator's mean and may mix analysts who have and have not updated after the 17 Nov results.</li>
        <li>Media reports about the SEC inquiry and the former CEO are unconfirmed by NVIDIA; they are labelled as such.</li>
        <li>The model does not forecast the guarantee and capacity commitments as cash flows; their downside appears in the stress tests.</li></ul></div>`;
  }

  // ---------- events ----------
  function onInput(e) {
    const t = e.target;
    // Number boxes commit on change (Enter / leaving the box); sliders update live.
    if (e.type === 'input' && t.type === 'number') return;
    if (t.dataset.key) {
      const key = t.dataset.key, scen = t.dataset.scen || null, sp = SPEC[key];
      let v = parseFloat(t.value); if (!isFinite(v)) return;
      v = Math.max(sp.min, Math.min(sp.max, v));
      const val = sp.p ? v / 100 : v;
      const before = snapshotResults(sp.g ? 'base' : scen);
      const old = sp.g ? ST.g[key] : ST.scen[scen][key];
      if (Math.abs(old - val) < 1e-12) return;
      if (sp.g) ST.g[key] = val; else ST.scen[scen][key] = val;
      lastWhy = explain(key, scen, old, val, before);
      save();
      // sync twin inputs without re-rendering the one being dragged
      $$(`[data-key="${key}"][data-scen="${sp.g ? '' : scen}"]`).forEach((x) => { if (x !== t) x.value = v; });
      scheduleRender(t.type === 'range' ? 140 : 0);
      return;
    }
    if (t.id === 'in-mos' || t.id === 'in-mos-r') { ST.mos = Math.max(0, Math.min(0.6, parseFloat(t.value) / 100 || 0)); save(); scheduleRender(t.type === 'range' ? 140 : 0); return; }
    if (t.dataset.stress) { const grp = t.dataset.stress, key = t.dataset.skey, mult = +t.dataset.mult; const v = parseFloat(t.value); if (!isFinite(v)) return; ST.stress[grp][key] = v / mult; save(); scheduleRender(0); return; }
    if (t.dataset.stressOn) { ST.stress[t.dataset.stressOn].on = t.checked; save(); scheduleRender(0); return; }
    if (t.id === 'revsplit') { ST.revSplit = t.checked; save(); scheduleRender(0); return; }
    if (t.id === 'bridgesel') { ST.bridge = t.value; save(); scheduleRender(0); return; }
    if (t.id === 'in-peakpe') { const v = parseFloat(t.value); if (isFinite(v) && v > 0) { ST.peakPE = v; save(); scheduleRender(400); } return; }
  }
  let rT = null, focusId = null;
  function scheduleRender(ms) {
    clearTimeout(rT);
    rT = setTimeout(() => {
      const a = document.activeElement; focusId = a && a.id ? a.id : null;
      const y = window.scrollY;
      renderView(current());
      if (focusId) { const f = document.getElementById(focusId); if (f) { f.focus({ preventScroll: true }); } }
      window.scrollTo(0, y);
    }, ms);
  }
  function onClick(e) {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.view) { ST.view = b.dataset.view; save(); renderView(current()); return; }
    if (b.dataset.horizon) { ST.g.horizon = +b.dataset.horizon; save(); renderView(current()); return; }
    if (b.dataset.active) { ST.active = b.dataset.active; save(); renderView(current()); return; }
    if (b.dataset.revr) { ST.revR = +b.dataset.revr; save(); renderView(current()); return; }
    if (b.dataset.edit) { ST.active = b.dataset.edit; save(); location.hash = '#value'; return; }
    const act = b.dataset.act;
    if (act === 'reset-base') { ST.scen.base = deep(DEF.scen.base); ST.g = deep(DEF.g); ST.topKeys = null; lastWhy = 'Base case and required return reset to the starting assumptions.'; }
    else if (act === 'reset-all') { ST = deep(DEF); lastWhy = 'Everything reset to the starting assumptions.'; }
    else if (act === 'reset-scen') { ST.scen[ST.active] = deep(DEF.scen[ST.active]); lastWhy = `${ST.scen[ST.active].name} case reset.`; }
    else if (act === 'reset-stress') { ST.stress = deep(DEF.stress); }
    else if (act === 'rerank') { ST.topKeys = null; lastWhy = 'Inputs re-ranked for the current base case.'; }
    else return;
    save(); renderView(current());
  }

  let rz = null;
  window.addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { const v = current(); if (v === 'earnings' || v === 'facts') renderView(v); }, 200); });
  document.addEventListener('input', onInput);
  document.addEventListener('change', (e) => { if (e.target.type === 'number' || e.target.tagName === 'SELECT' || e.target.type === 'checkbox') onInput(e); });
  document.addEventListener('click', onClick);
  window.addEventListener('hashchange', route);
  rHeader();
  route();
})();
