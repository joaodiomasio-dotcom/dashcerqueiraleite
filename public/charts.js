/* Gráficos SVG leves, sem dependências */
(function (root) {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';
  const tip = () => document.getElementById('tip');
  function el(tag, attrs, parent) { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (parent) parent.appendChild(e); return e; }
  function txt(parent, x, y, s, attrs) { const t = el('text', Object.assign({ x, y }, attrs || {}), parent); t.textContent = s; return t; }
  function showTip(evt, html) { const t = tip(); t.innerHTML = html; t.style.opacity = 1; const w = t.offsetWidth, h = t.offsetHeight; let x = evt.clientX + 14, y = evt.clientY + 14; if (x + w > innerWidth - 8) x = evt.clientX - w - 14; if (y + h > innerHeight - 8) y = evt.clientY - h - 14; t.style.left = x + 'px'; t.style.top = y + 'px'; }
  function hideTip() { tip().style.opacity = 0; }
  function bindTip(node, fn) { node.addEventListener('mousemove', e => showTip(e, fn())); node.addEventListener('mouseleave', hideTip); }
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  function niceMax(v) { if (v <= 0) return 1; const p = Math.pow(10, Math.floor(Math.log10(v))); const n = v / p; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p; }
  const short = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
  const firstLast = s => { const p = s.split(/\s+/); return p.length > 2 ? p[0] + ' ' + p[p.length - 1] : s; };

  // Barras horizontais empilhadas com marcador de potencial
  function hbars(container, rows, o) {
    container.innerHTML = '';
    if (!rows.length) { container.innerHTML = '<div class="empty">Sem dados no filtro atual</div>'; return; }
    const W = Math.max(container.clientWidth, 300), labelW = Math.min(170, W * .32), rowH = 30, top = 8, H = top + rows.length * rowH + 22;
    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, height: H }, container);
    const max = niceMax(Math.max(...rows.map(r => Math.max(o.series.reduce((s, x) => s + (r[x.key] || 0), 0), o.potentialKey ? r[o.potentialKey] || 0 : 0))));
    const x = v => labelW + (W - labelW - 10) * v / max;
    for (let i = 0; i <= 4; i++) { const v = max * i / 4; el('line', { x1: x(v), x2: x(v), y1: top - 4, y2: H - 20, stroke: 'var(--border)' }, svg); txt(svg, x(v), H - 4, o.fmt(v), { 'text-anchor': 'middle', 'font-size': 10.5, fill: 'var(--text-3)' }); }
    rows.forEach((r, i) => {
      const y = top + i * rowH, g = el('g', { style: o.onClick ? 'cursor:pointer' : '' }, svg);
      txt(g, labelW - 10, y + rowH / 2 + 4, short(firstLast(r[o.label]), 24), { 'text-anchor': 'end' });
      if (o.potentialKey) el('rect', { x: labelW, y: y + 6, width: Math.max(0, x(r[o.potentialKey] || 0) - labelW), height: rowH - 12, rx: 4, fill: 'var(--c-pot)' }, g);
      let acc = 0;
      o.series.forEach(s => { const v = r[s.key] || 0; if (v > 0) el('rect', { x: x(acc), y: y + 9, width: Math.max(1, x(acc + v) - x(acc)), height: rowH - 18, rx: 3, fill: s.color }, g); acc += v; });
      if (o.potentialKey && r[o.potentialKey]) el('line', { x1: x(r[o.potentialKey]), x2: x(r[o.potentialKey]), y1: y + 3, y2: y + rowH - 3, stroke: 'var(--text)', 'stroke-width': 2 }, g);
      if (o.endLabel) txt(g, Math.min(x(acc) + 6, W - 40), y + rowH / 2 + 4, o.endLabel(r), { 'font-size': 11, fill: 'var(--text-3)' });
      el('rect', { x: 0, y, width: W, height: rowH, fill: 'transparent' }, g);
      bindTip(g, () => o.tip(r));
      if (o.onClick) g.addEventListener('click', () => o.onClick(r));
    });
  }

  // Colunas verticais empilhadas (série temporal)
  function columns(container, rows, o) {
    container.innerHTML = '';
    if (!rows.length) { container.innerHTML = '<div class="empty">Sem lançamentos no período</div>'; return; }
    const W = Math.max(container.clientWidth, 300), H = o.height || 220, L = 40, B = 24, T = 8;
    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, height: H }, container);
    const max = niceMax(Math.max(...rows.map(r => o.series.reduce((s, x) => s + (r[x.key] || 0), 0))));
    const y = v => H - B - (H - B - T) * v / max, bw = (W - L) / rows.length;
    for (let i = 0; i <= 4; i++) { const v = max * i / 4; el('line', { x1: L, x2: W, y1: y(v), y2: y(v), stroke: 'var(--border)' }, svg); txt(svg, L - 6, y(v) + 4, o.fmt(v), { 'text-anchor': 'end', 'font-size': 10.5, fill: 'var(--text-3)' }); }
    const every = Math.ceil(rows.length / Math.floor((W - L) / 46));
    rows.forEach((r, i) => {
      const g = el('g', {}, svg), x0 = L + i * bw + bw * .15, w = Math.max(2, bw * .7);
      let acc = 0;
      o.series.forEach(s => { const v = r[s.key] || 0; if (v > 0) el('rect', { x: x0, y: y(acc + v), width: w, height: y(acc) - y(acc + v), fill: s.color, rx: 2 }, g); acc += v; });
      if (i % every === 0) txt(svg, x0 + w / 2, H - 6, o.xfmt(r[o.x]), { 'text-anchor': 'middle', 'font-size': 10.5, fill: 'var(--text-3)' });
      el('rect', { x: L + i * bw, y: T, width: bw, height: H - B - T, fill: 'transparent' }, g);
      bindTip(g, () => o.tip(r));
    });
  }

  // Barras divergentes (margem positiva/negativa)
  function diverging(container, rows, o) {
    container.innerHTML = '';
    if (!rows.length) { container.innerHTML = '<div class="empty">Sem dados no filtro atual</div>'; return; }
    const W = Math.max(container.clientWidth, 300), labelW = Math.min(170, W * .32), rowH = 28, T = 6, H = T + rows.length * rowH + 22;
    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, height: H }, container);
    const m = niceMax(Math.max(1, ...rows.map(r => Math.abs(r[o.value]))));
    const lo = Math.min(0, ...rows.map(r => r[o.value])) < 0 ? -m : 0;
    const x = v => labelW + (W - labelW - 12) * (v - lo) / (m - lo);
    [lo, lo / 2, 0, m / 2, m].filter((v, i, a) => a.indexOf(v) === i).forEach(v => { el('line', { x1: x(v), x2: x(v), y1: T - 2, y2: H - 20, stroke: v === 0 ? 'var(--border-strong)' : 'var(--border)' }, svg); txt(svg, x(v), H - 4, o.fmt(v), { 'text-anchor': 'middle', 'font-size': 10.5, fill: 'var(--text-3)' }); });
    rows.forEach((r, i) => {
      const yy = T + i * rowH, v = r[o.value], g = el('g', { style: o.onClick ? 'cursor:pointer' : '' }, svg);
      txt(g, labelW - 10, yy + rowH / 2 + 4, short(firstLast(r[o.label]), 24), { 'text-anchor': 'end' });
      el('rect', { x: Math.min(x(0), x(v)), y: yy + 7, width: Math.max(1, Math.abs(x(v) - x(0))), height: rowH - 14, rx: 3, fill: v >= 0 ? 'var(--c-rev)' : 'var(--c-cost)' }, g);
      el('rect', { x: 0, y: yy, width: W, height: rowH, fill: 'transparent' }, g);
      bindTip(g, () => o.tip(r));
      if (o.onClick) g.addEventListener('click', () => o.onClick(r));
    });
  }

  // Barras agrupadas horizontais (receita x custo)
  function grouped(container, rows, o) {
    container.innerHTML = '';
    if (!rows.length) { container.innerHTML = '<div class="empty">Sem dados no filtro atual</div>'; return; }
    const W = Math.max(container.clientWidth, 300), labelW = Math.min(150, W * .3), n = o.series.length, rowH = 14 * n + 16, T = 6, H = T + rows.length * rowH + 22;
    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, height: H }, container);
    const max = niceMax(Math.max(1, ...rows.flatMap(r => o.series.map(s => r[s.key] || 0))));
    const x = v => labelW + (W - labelW - 12) * v / max;
    for (let i = 0; i <= 4; i++) { const v = max * i / 4; el('line', { x1: x(v), x2: x(v), y1: T - 2, y2: H - 20, stroke: 'var(--border)' }, svg); txt(svg, x(v), H - 4, o.fmt(v), { 'text-anchor': 'middle', 'font-size': 10.5, fill: 'var(--text-3)' }); }
    rows.forEach((r, i) => {
      const yy = T + i * rowH, g = el('g', {}, svg);
      txt(g, labelW - 10, yy + rowH / 2 + 4, short(r[o.label], 22), { 'text-anchor': 'end' });
      o.series.forEach((s, j) => el('rect', { x: labelW, y: yy + 8 + j * 14, width: Math.max(1, x(r[s.key] || 0) - labelW), height: 11, rx: 3, fill: s.color }, g));
      el('rect', { x: 0, y: yy, width: W, height: rowH, fill: 'transparent' }, g);
      bindTip(g, () => o.tip(r));
    });
  }

  function donut(container, items, o) {
    container.innerHTML = '';
    const total = items.reduce((s, i) => s + i.value, 0);
    const S = o.size || 170, R = S / 2 - 4, r = R * .64;
    const wrap = document.createElement('div'); wrap.style.cssText = 'display:flex;gap:18px;align-items:center;flex-wrap:wrap';
    container.appendChild(wrap);
    const svg = el('svg', { viewBox: `0 0 ${S} ${S}`, width: S, height: S, style: 'width:' + S + 'px;flex:none' }, wrap);
    let a = -Math.PI / 2;
    if (!total) el('circle', { cx: S / 2, cy: S / 2, r: (R + r) / 2, fill: 'none', stroke: 'var(--c-pot)', 'stroke-width': R - r }, svg);
    items.forEach(it => {
      if (!it.value) return;
      const b = a + 2 * Math.PI * it.value / total, large = b - a > Math.PI ? 1 : 0, c = S / 2;
      const p = it.value === total
        ? `M${c} ${c - R}A${R} ${R} 0 1 1 ${c - .01} ${c - R}L${c - .01} ${c - r}A${r} ${r} 0 1 0 ${c} ${c - r}Z`
        : `M${c + R * Math.cos(a)} ${c + R * Math.sin(a)}A${R} ${R} 0 ${large} 1 ${c + R * Math.cos(b)} ${c + R * Math.sin(b)}L${c + r * Math.cos(b)} ${c + r * Math.sin(b)}A${r} ${r} 0 ${large} 0 ${c + r * Math.cos(a)} ${c + r * Math.sin(a)}Z`;
      const path = el('path', { d: p, fill: it.color, stroke: 'var(--surface)', 'stroke-width': 2 }, svg);
      bindTip(path, () => `<b>${esc(it.label)}</b>${o.fmt(it.value)} · ${(100 * it.value / total).toFixed(1).replace('.', ',')}%`);
      a = b;
    });
    txt(svg, S / 2, S / 2 - 2, o.center || '', { 'text-anchor': 'middle', 'font-size': 18, 'font-weight': 650, fill: 'var(--text)' });
    txt(svg, S / 2, S / 2 + 16, o.centerSub || '', { 'text-anchor': 'middle', 'font-size': 11, fill: 'var(--text-3)' });
    const lg = document.createElement('div'); lg.style.cssText = 'display:flex;flex-direction:column;gap:8px;min-width:150px;flex:1';
    items.forEach(it => { const d = document.createElement('div'); d.style.cssText = 'display:flex;align-items:center;gap:8px;font-size:13px'; d.innerHTML = `<i style="width:10px;height:10px;border-radius:3px;background:${it.color}"></i><span style="flex:1">${esc(it.label)}</span><b style="font-variant-numeric:tabular-nums">${o.fmt(it.value)}</b>`; lg.appendChild(d); });
    wrap.appendChild(lg);
  }

  root.Charts = { hbars, columns, diverging, grouped, donut, hideTip, esc };
})(window);
