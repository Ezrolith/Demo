/* Minimal SVG charts with hover tooltips. No dependencies. */
(function (root) {
  'use strict';
  const C = {};
  const NS = 'http://www.w3.org/2000/svg';
  const el = (tag, attrs = {}, parent) => {
    const e = document.createElementNS(NS, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  };
  const cssVar = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  C.color = (i) => cssVar('--s' + ((i % 8) + 1));

  function niceTicks(lo, hi, n = 4) {
    if (lo === hi) { hi = lo + 1; }
    const span = hi - lo;
    const step0 = span / n;
    const mag = Math.pow(10, Math.floor(Math.log10(step0)));
    const err = step0 / mag;
    const step = (err >= 7.5 ? 10 : err >= 3.5 ? 5 : err >= 1.5 ? 2 : 1) * mag;
    const t0 = Math.floor(lo / step) * step, t1 = Math.ceil(hi / step) * step;
    const out = [];
    for (let t = t0; t <= t1 + step * 0.5; t += step) out.push(Math.round(t / step) * step);
    return out;
  }
  C.niceTicks = niceTicks;

  function legendHTML(series) {
    return '<div class="legend">' + series.filter((s) => !s.noLegend).map((s) =>
      `<span><i class="${s.type === 'line' ? 'ln' : ''}" style="background:${s.color}"></i>${s.name}</span>`).join('') + '</div>';
  }

  /** Bar / line combo chart. opts: cats[], series[{name,color,values[],type:'bar'|'line',stack:'a'}], yFmt, height, tipFmt, flags{} */
  C.chart = function (container, opts) {
    container.innerHTML = '';
    const series = opts.series.filter((s) => s.values.some((v) => v != null));
    if (series.length > 1 || opts.legend) container.insertAdjacentHTML('beforeend', legendHTML(series));
    const box = document.createElement('div'); box.className = 'chart'; container.appendChild(box);
    const W = Math.max(280, container.clientWidth || 600), Hh = opts.height || 220;
    const m = { l: opts.ml || 46, r: 10, t: 10, b: 26 };
    const cats = opts.cats, n = cats.length;
    const iw = W - m.l - m.r, ih = Hh - m.t - m.b;
    // y-range: stacks summed per category
    let lo = 0, hi = 0;
    const stacks = {};
    series.forEach((s) => {
      if (s.type === 'line') s.values.forEach((v) => { if (v != null) { lo = Math.min(lo, v); hi = Math.max(hi, v); } });
      else {
        const key = s.stack || s.name;
        stacks[key] = stacks[key] || { pos: new Array(n).fill(0), neg: new Array(n).fill(0) };
        s.values.forEach((v, i) => { if (v == null) return; if (v >= 0) stacks[key].pos[i] += v; else stacks[key].neg[i] += v; });
      }
    });
    Object.values(stacks).forEach((st) => { hi = Math.max(hi, ...st.pos); lo = Math.min(lo, ...st.neg); });
    if (opts.yMin != null) lo = Math.min(lo, opts.yMin);
    if (opts.yMax != null) hi = Math.max(hi, opts.yMax);
    if (opts.lineOnly && opts.yFloor != null) lo = opts.yFloor;
    const ticks = niceTicks(lo, hi, opts.ticks || 4);
    const y0 = ticks[0], y1 = ticks[ticks.length - 1];
    const Y = (v) => m.t + ih - ((v - y0) / (y1 - y0)) * ih;
    const band = iw / n;
    const X = (i) => m.l + band * (i + 0.5);
    const svg = el('svg', { viewBox: `0 0 ${W} ${Hh}`, role: 'img', 'aria-label': opts.aria || 'chart' }, box);
    const g = el('g', { class: 'grid' }, svg);
    ticks.forEach((t) => {
      el('line', { x1: m.l, x2: W - m.r, y1: Y(t), y2: Y(t) }, g);
      const tx = el('text', { x: m.l - 6, y: Y(t) + 3.5, 'text-anchor': 'end' }, svg); tx.textContent = opts.yFmt ? opts.yFmt(t) : t;
    });
    if (y0 < 0 && y1 > 0) el('line', { x1: m.l, x2: W - m.r, y1: Y(0), y2: Y(0), stroke: cssVar('--line-2') }, svg);
    // x labels: thin to fit
    const maxLabels = Math.max(2, Math.floor(iw / (opts.xLabelW || 46)));
    const every = Math.ceil(n / maxLabels);
    cats.forEach((c, i) => {
      if (opts.sparseX) { if (!c) return; }
      else if ((n - 1 - i) % every !== 0) return;
      const tx = el('text', { x: X(i), y: Hh - 8, 'text-anchor': 'middle' }, svg); tx.textContent = c;
    });
    // flags (reporting changes) as small markers above the axis
    (opts.flags || []).forEach((f, fi) => {
      const i = cats.indexOf(f.cat); if (i < 0) return;
      const x = X(i) - band / 2;
      el('line', { x1: x, x2: x, y1: m.t, y2: m.t + ih, stroke: cssVar('--warn'), 'stroke-width': 1 }, svg);
      const right = x > m.l + iw * 0.7;
      const tx = el('text', { x: right ? x - 3 : x + 3, y: m.t + 9 + fi * 12, 'text-anchor': right ? 'end' : 'start', style: 'fill:' + cssVar('--warn') }, svg); tx.textContent = f.short || '!';
    });
    // bars
    const barSeries = series.filter((s) => s.type !== 'line');
    const stackKeys = [...new Set(barSeries.map((s) => s.stack || s.name))];
    const groupW = Math.min(band * 0.72, 24 * stackKeys.length + 2 * (stackKeys.length - 1));
    const bw = (groupW - 2 * (stackKeys.length - 1)) / stackKeys.length;
    const acc = {};
    stackKeys.forEach((k) => (acc[k] = { pos: new Array(n).fill(0), neg: new Array(n).fill(0) }));
    barSeries.forEach((s) => {
      const k = s.stack || s.name, ki = stackKeys.indexOf(k);
      s.values.forEach((v, i) => {
        if (v == null || v === 0) return;
        const x = X(i) - groupW / 2 + ki * (bw + 2);
        let yTop, yBot;
        if (v >= 0) { yBot = Y(acc[k].pos[i]); acc[k].pos[i] += v; yTop = Y(acc[k].pos[i]); }
        else { yTop = Y(acc[k].neg[i]); acc[k].neg[i] += v; yBot = Y(acc[k].neg[i]); }
        const h = Math.max(0.5, yBot - yTop - (acc[k].pos[i] !== v && v > 0 ? 2 : 0));
        el('rect', { x, y: v >= 0 ? yTop : yTop + (acc[k].neg[i] !== v ? 2 : 0), width: Math.max(1, bw), height: h, rx: Math.min(3, bw / 3), fill: s.color, opacity: s.opacity || 1 }, svg);
      });
    });
    // lines
    series.filter((s) => s.type === 'line').forEach((s) => {
      let d = '', started = false;
      s.values.forEach((v, i) => {
        if (v == null) { started = false; return; }
        d += (started ? 'L' : 'M') + X(i).toFixed(1) + ',' + Y(v).toFixed(1); started = true;
      });
      el('path', { d, fill: 'none', stroke: s.color, 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', 'stroke-dasharray': s.dash || 'none' }, svg);
      const lastI = s.values.map((v, i) => (v == null ? -1 : i)).filter((i) => i >= 0).pop();
      if (lastI != null && !opts.noDots) el('circle', { cx: X(lastI), cy: Y(s.values[lastI]), r: 4, fill: s.color, stroke: cssVar('--surface'), 'stroke-width': 2 }, svg);
    });
    // hover
    const hl = el('rect', { class: 'hover-band', x: 0, y: m.t, width: band, height: ih, visibility: 'hidden' }, svg);
    const tip = document.createElement('div'); tip.className = 'tip'; tip.hidden = true; box.appendChild(tip);
    const hit = el('rect', { x: m.l, y: m.t, width: iw, height: ih, fill: 'transparent' }, svg);
    const fmt = opts.tipFmt || opts.yFmt || ((v) => v);
    const show = (evt) => {
      const rect = svg.getBoundingClientRect();
      const px = ((evt.clientX - rect.left) / rect.width) * W;
      const i = Math.max(0, Math.min(n - 1, Math.floor((px - m.l) / band)));
      hl.setAttribute('x', m.l + band * i); hl.setAttribute('visibility', 'visible');
      const rows = series.map((s) => s.values[i] == null ? '' : `<div class="r"><span><i style="background:${s.color}"></i>${s.name}</span><span>${fmt(s.values[i], s)}</span></div>`).join('');
      const extra = opts.tipExtra ? opts.tipExtra(i) : '';
      tip.innerHTML = `<div class="t">${opts.tipTitle ? opts.tipTitle(i) : cats[i]}</div>${rows}${extra}`;
      tip.hidden = false;
      const bx = box.getBoundingClientRect();
      let left = evt.clientX - bx.left + 12;
      if (left + 220 > bx.width) left = Math.max(0, evt.clientX - bx.left - 232);
      tip.style.left = left + 'px'; tip.style.top = Math.max(0, evt.clientY - bx.top - 30) + 'px';
    };
    const hide = () => { tip.hidden = true; hl.setAttribute('visibility', 'hidden'); };
    hit.addEventListener('pointermove', show); hit.addEventListener('pointerdown', show); hit.addEventListener('pointerleave', hide);
    return svg;
  };

  /** Horizontal waterfall. steps: [{k, v, t:'total'|'delta', flag}] */
  C.waterfall = function (container, steps, fmt, opts = {}) {
    let run = 0, lo = 0, hi = 0;
    const pts = steps.map((s) => {
      let a, b;
      if (s.t === 'total') { a = 0; b = s.v; run = s.v; }
      else { a = run; b = run + (s.v || 0); run = b; }
      lo = Math.min(lo, a, b); hi = Math.max(hi, a, b);
      return Object.assign({}, s, { a, b });
    });
    const span = hi - lo || 1;
    const P = (v) => ((v - lo) / span) * 100;
    const up = cssVar('--s3'), dn = cssVar('--s2'), tot = cssVar('--s1'), flag = cssVar('--s7');
    container.innerHTML = '<div class="wf">' + pts.map((p) => {
      const l = Math.min(P(p.a), P(p.b)), w = Math.max(0.6, Math.abs(P(p.b) - P(p.a)));
      const col = p.t === 'total' ? tot : p.flag === 'investments' || p.flag === 'oneoff' ? flag : p.v >= 0 ? up : dn;
      const hatch = p.flag === 'investments' || p.flag === 'oneoff' ? ' hatch' : '';
      const sign = p.t === 'total' ? '' : p.v > 0 ? '+' : p.v < 0 ? '−' : '';
      const val = p.t === 'total' ? fmt(p.v) : sign + fmt(Math.abs(p.v || 0));
      return `<div class="r ${p.t === 'total' ? 'tot' : ''}" title="${p.note || ''}"><div class="k">${p.k}${p.src ? p.src : ''}</div><div class="bar"><span class="zero" style="left:${P(0)}%"></span><i class="${hatch}" style="left:${l}%;width:${w}%;background:${col}"></i></div><div class="v">${val}</div></div>`;
    }).join('') + '</div>' + (opts.legend === false ? '' : `<div class="legend" style="margin-top:8px"><span><i style="background:${tot}"></i>Subtotal</span><span><i style="background:${up}"></i>Adds</span><span><i style="background:${dn}"></i>Subtracts</span>${pts.some((p) => p.flag === 'investments' || p.flag === 'oneoff') ? `<span><i class="hatch" style="background:${flag}"></i>Investments / one-offs</span>` : ''}</div>`);
  };

  /** Fair-value range chart: price line + scenario markers + optional buy-below marker. */
  C.range = function (container, price, marks, buy) {
    const vals = marks.map((m) => m.v).concat([price, buy || price]);
    const hi = Math.max(...vals) * 1.08, lo = 0;
    const P = (v) => (Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo) * 100;
    const minV = Math.min(...marks.map((m) => m.v)), maxV = Math.max(...marks.map((m) => m.v));
    container.innerHTML = `<div class="rangechart" role="img" aria-label="Fair value range versus price">
      <div class="track"></div>
      <div class="band" style="left:${P(minV)}%;width:${P(maxV) - P(minV)}%"></div>
      ${marks.map((m) => `<div class="mk" style="left:${P(m.v)}%"><b style="background:${m.color}"></b><span>${m.name} $${m.v.toFixed(0)}</span></div>`).join('')}
      <div class="px" style="left:${P(price)}%"><span>Price $${price.toFixed(2)}</span></div>
      ${buy ? `<div class="mk buy" style="left:${P(buy)}%"><span>Base buy-below $${buy.toFixed(0)}</span></div>` : ''}
    </div>`;
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = C;
  else root.NVC = C;
})(typeof window !== 'undefined' ? window : globalThis);
