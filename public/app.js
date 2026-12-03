/* Relatório de Produtividade – Cerqueira Leite Advogados Associados
 * SPA única: roda sozinha (modo local, dados no navegador) ou contra a API .NET (via frontend Go). */
(function () {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clone = o => JSON.parse(JSON.stringify(o));
  const LS_KEY = 'cl-produtividade-v4', THEME_KEY = 'cl-theme';
  const ls = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} } };

  // ---------- formatação ----------
  const nf = (d) => new Intl.NumberFormat('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
  const brl = v => (v == null || isNaN(v) ? '—' : new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v));
  const brlK = v => { const a = Math.abs(v); return (v < 0 ? '-' : '') + 'R$ ' + (a >= 1e6 ? nf(1).format(a / 1e6) + ' mi' : a >= 1e3 ? nf(0).format(a / 1e3) + ' mil' : nf(0).format(a)); };
  const hrs = v => (v == null ? '—' : nf(1).format(v) + ' h');
  const hnum = v => nf(1).format(v || 0);
  const pct = v => (v == null || !isFinite(v) ? '—' : nf(1).format(v * 100) + '%');
  const dmy = s => (s ? s.slice(8, 10) + '/' + s.slice(5, 7) + '/' + s.slice(0, 4) : '');
  const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  const mlabel = m => MONTHS[+m.slice(5, 7) - 1] + '/' + m.slice(2, 4);
  const pill = (v, kind) => {
    if (v == null || !isFinite(v)) return '<span class="pill na">—</span>';
    let c = 'na';
    if (kind === 'util') c = v >= .5 ? 'good' : 'bad';
    else if (kind === 'cost') c = v <= .5 ? 'good' : v <= 1 ? 'warn' : 'bad';
    else if (kind === 'margin') c = v >= .5 ? 'good' : v >= 0 ? 'warn' : 'bad';
    else if (kind === 'adm') c = v <= .2 ? 'good' : v <= .35 ? 'warn' : 'bad';
    return `<span class="pill ${c}">${pct(v)}</span>`;
  };
  const money = v => `<span class="${v < 0 ? 'neg' : ''}">${brl(v)}</span>`;
  const AREA_FALLBACK = ['#b08d57', '#d6588a', '#14a3a3', '#8a6d3b', '#6b7fd7'];
  const areaColor = a => { if (a === 'Receita Escritório') return getComputedStyle(document.documentElement).getPropertyValue('--c-office').trim() || '#8a6d3b'; const v = getComputedStyle(document.documentElement).getPropertyValue('--a-' + a).trim(); if (v) return v; let h = 0; for (const c of a || '') h = (h * 31 + c.charCodeAt(0)) >>> 0; return AREA_FALLBACK[h % AREA_FALLBACK.length]; };
  const areaTag = a => a === 'Receita Escritório' ? `<span class="tag office"><span class="dot" style="background:var(--c-office)"></span>Receita Escritório</span>` : (!a || a === 'A definir') ? '<span class="tag miss">A definir</span>' : `<span class="tag"><span class="dot" style="background:${areaColor(a)}"></span>${esc(a)}</span>`;
  const areasTag = list => (list && list.length ? list.map(a => areaTag(a)).join(' ') : areaTag('A definir'));
  // seletor de várias áreas (tags + adicionar)
  function areaPicker(key, list, opts) {
    opts = opts || {};
    const have = new Set(list || []);
    const avail = allAreas().filter(a => !have.has(a) && (opts.allowAdm || a !== 'Administrativo'));
    return `<div class="apick${opts.warn ? ' warn' : ''}" data-ap="${esc(key)}">${(list || []).map(a => `<span class="tag"><span class="dot" style="background:${areaColor(a)}"></span>${esc(a)}${opts.disabled ? '' : `<button type="button" class="x" data-aprm="${esc(a)}" title="Remover área">×</button>`}</span>`).join('')}${opts.disabled ? '' : `<select class="inp apadd" data-apadd><option value="">${(list || []).length ? '+' : '+ área'}</option>${avail.map(a => `<option>${esc(a)}</option>`).join('')}<option value="__new">Nova área…</option></select>`}</div>`;
  }
  function bindAreaPicker(root, key, get, set) {
    const el = root.querySelector(`[data-ap="${CSS.escape(String(key))}"]`); if (!el) return;
    el.querySelectorAll('[data-aprm]').forEach(b => b.onclick = e => { e.stopPropagation(); set(get().filter(a => a !== b.dataset.aprm)); });
    const sel = el.querySelector('[data-apadd]'); if (!sel) return;
    sel.onchange = () => {
      if (sel.value === '__new') {
        const inp = document.createElement('input'); inp.className = 'inp apadd'; inp.placeholder = 'Nome da área'; sel.replaceWith(inp); inp.focus();
        const done = () => { const v = inp.value.trim(); if (v) set([...new Set([...get(), v])]); else set(get()); };
        inp.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); inp.blur(); } if (e.key === 'Escape') { inp.value = ''; inp.blur(); } };
        inp.onblur = done; return;
      }
      if (sel.value) set([...new Set([...get(), sel.value])]);
    };
  }
  const typeTag = t => t === 'ADM' ? '<span class="tag adm">ADM · interno</span>' : '<span class="tag cli">Cliente</span>';
  const initials = n => n.split(/\s+/).filter(Boolean).map(p => p[0]).filter((c, i, a) => i === 0 || i === a.length - 1).join('').toUpperCase();
  const avColor = n => { let h = 0; for (const c of n) h = (h * 33 + c.charCodeAt(0)) >>> 0; return `hsl(${h % 360} 45% 45%)`; };
  const norm = s => String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const firstLast = s => { const p = (s || '').split(/\s+/); return p.length > 2 ? p[0] + ' ' + p[p.length - 1] : s; };
  function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('on'), 2600); }

  // ---------- armazenamento: local (navegador) ou servidor (.NET via Go) ----------
  const API = window.CL_API || null;
  const Store = {
    mode: 'local', state: null,
    // descobre se há servidor (API) disponível
    async detect() {
      if (!API) return false;
      try { const r = await fetch(API + '/health', { cache: 'no-store' }); if (r.ok) { this.mode = 'server'; try { this.backend = (await r.json()).backend || 'dotnet'; } catch (e) { this.backend = 'dotnet'; } return true; } } catch (e) { console.warn('API indisponível, usando modo local', e); }
      return false;
    },
    async init() {
      if (this.mode === 'server') { this.state = await this.req('GET', '/state'); return; }
      const saved = ls.get(LS_KEY);
      this.state = saved ? JSON.parse(saved) : clone(window.SEED || { entries: [], lawyers: [], cases: [], settings: {} });
      if (this.state.staging === undefined) this.state.staging = null;
      this.state.importHistory = this.state.importHistory || [];
      const c1 = Engine.ensureCalendar(this.state), c2 = Engine.normalizeHoursRule(this.state);
      if (c1 || c2) this.persist();
    },
    persist() { if (this.mode === 'local') ls.set(LS_KEY, JSON.stringify(this.state)); },
    async req(method, path, body) {
      const h = Object.assign(body && !(body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}, Auth.headers());
      const send = () => fetch(API + path, { method, headers: h, cache: 'no-store', body: body instanceof FormData ? body : body ? JSON.stringify(body) : undefined });
      let r = await send();
      // falha momentânea do servidor (ex.: armazenamento indisponível): leituras tentam de novo até 2 vezes antes de mostrar erro
      for (let i = 0; i < 2 && method === 'GET' && r.status >= 500; i++) { await new Promise(ok => setTimeout(ok, 400 * (i + 1))); r = await send(); }
      const j = await r.json().catch(() => ({}));
      if (r.status === 401) { Auth.logout(); showLogin('Sua sessão expirou. Entre novamente.'); throw new Error('Sessão expirada'); }
      if (r.status === 403) throw new Error(j.error || 'Seu perfil não tem permissão para esta ação.');
      if (!r.ok) throw new Error(j.error || ('Erro ' + r.status));
      return j;
    },
    async compute(f) {
      if (this.mode === 'server') {
        const q = new URLSearchParams();
        for (const [k, v] of Object.entries(f)) (Array.isArray(v) ? v : [v]).forEach(x => { if (x != null && x !== '') q.append(k, x); });
        return this.req('GET', '/dashboard?' + q);
      }
      return Engine.compute(this.state, f);
    },
    async saveCase(c) {
      if (this.mode === 'server') { this.state = await this.req('PUT', '/cases/' + encodeURIComponent(c.code), c); return; }
      const i = this.state.cases.findIndex(x => String(x.code) === String(c.code));
      if (i >= 0) this.state.cases[i] = c; else this.state.cases.push(c);
      this.persist();
    },
    async saveLawyer(l, originalName) {
      if (this.mode === 'server') { this.state = await this.req('PUT', '/lawyers', { originalName, lawyer: l }); return; }
      const i = this.state.lawyers.findIndex(x => x.name === originalName);
      if (i >= 0) this.state.lawyers[i] = l; else this.state.lawyers.push(l);
      if (originalName && originalName !== l.name) {
        this.state.entries.forEach(e => { if (e.lawyer === originalName) e.lawyer = l.name; });
        this.state.cases.forEach(c => { if (c.split && c.split[originalName] != null) { c.split[l.name] = c.split[originalName]; delete c.split[originalName]; } });
      }
      this.persist();
    },
    async saveCosts(items) {
      if (this.mode === 'server') { const r = await this.req('POST', '/lawyers/costs', { items }); this.state = r.state; return r.result; }
      const r = Engine.applyCostItems(this.state, items); this.persist(); return r;
    },
    async saveCalendarMonth(m, cfg) {
      if (this.mode === 'server') { this.state = await this.req('PUT', '/calendar/' + m, cfg); return; }
      this.state.calendar = this.state.calendar || {}; this.state.calendar[m] = cfg; this.persist();
    },
    async saveSettings(s) {
      if (this.mode === 'server') { this.state = await this.req('PUT', '/settings', s); return; }
      this.state.settings = s; this.persist();
    },
    // importação vai para a área de Consolidação (não altera o sistema até "Calcular")
    async importFile(file) {
      const grid = await XLSX_LITE.readFirstSheet(await file.arrayBuffer());
      const entries = Engine.entriesFromGrid(grid);
      if (!entries.length) throw new Error('Nenhum lançamento válido encontrado na planilha.');
      if (this.mode === 'server') { const r = await this.req('POST', '/import/entries', { fileName: file.name, entries }); this.state = r.state; return this.state.staging; }
      const st = Engine.stageImport(this.state, entries, file.name);
      this.persist(); return st;
    },
    async saveStaging() {
      const st = this.state.staging; if (!st) return;
      if (this.mode === 'server') { await this.req('PUT', '/staging', { competence: st.competence, cases: st.cases }); return; }
      this.persist();
    },
    async applyStaging() {
      if (this.mode === 'server') { this.state = await this.req('POST', '/staging/apply'); return; }
      Engine.applyStaging(this.state); this.persist();
    },
    async deleteData(scope, removeReceipts) {
      if (this.mode === 'server') { const r = await this.req('POST', '/data/delete', Object.assign({ removeReceipts: !!removeReceipts }, scope)); this.state = r.state; return r.result; }
      const p = Engine.deleteData(this.state, scope, removeReceipts); this.persist(); return p;
    },
    async reopenStaging(id) {
      if (this.mode === 'server') { this.state = await this.req('POST', '/staging/reopen', { id }); return this.state.staging; }
      Engine.reopenConsolidation(this.state, id); this.persist(); return this.state.staging;
    },
    async discardStaging() {
      if (this.mode === 'server') { this.state = await this.req('DELETE', '/staging'); return; }
      this.state.staging = null; this.persist();
    },
    async reset() {
      if (this.mode === 'server') { this.state = await this.req('POST', '/reset'); return; }
      this.state = clone(window.SEED); this.persist();
    }
  };

  // ---------- estado de UI ----------
  const VIEWS = [
    { id: 'overview', name: 'Visão geral', icon: '<path d="M3 13h8V3H3zM13 21h8V11h-8zM3 21h8v-6H3zM13 3v6h8V3z"/>' },
    { id: 'hours', name: 'Produtividade (horas)', icon: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>' },
    { id: 'finance', name: 'Saúde financeira', icon: '<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>' },
    { id: 'cases', name: 'Casos', icon: '<path d="M4 7h16v12H4z"/><path d="M9 7V5h6v2"/>' },
    { id: 'clients', name: 'Clientes', icon: '<path d="M3 21V7l9-4 9 4v14"/><path d="M9 21v-6h6v6"/><path d="M8 10h.01M12 10h.01M16 10h.01"/>' },
    { id: 'lawyers', name: 'Advogados', icon: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.5 3.4-5.5 6.5-5.5s5.7 2 6.5 5.5"/><circle cx="17.5" cy="9" r="2.5"/><path d="M16.5 14.6c2.6.2 4.4 2 5 4.9"/>' },
    { id: 'consolidation', name: 'Consolidação', icon: '<path d="M4 5h16M4 12h10M4 19h6"/><path d="M15 16l2.5 2.5L22 14"/>' },
    { id: 'settings', name: 'Configurações', icon: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>' }
  ];
  const ui = { view: 'overview', f: { from: '', to: '', area: [], lawyer: [], client: [], caseCode: [], months: null }, ym: null, preset: 'month', caseChip: 'all', caseSearch: '', caseSort: { k: 'revenue', d: -1 }, R: null };

  function dataBounds() {
    const ds = Store.state.entries.map(e => e.date).sort();
    const last = ds[ds.length - 1] || new Date().toISOString().slice(0, 10);
    return { first: ds[0] || last, last };
  }
  const monthEnd = m => { const [y, mo] = m.split('-').map(Number); return new Date(Date.UTC(y, mo, 0)).toISOString().slice(0, 10); };
  function applyPreset(p) {
    const { first, last } = dataBounds(); const m = last.slice(0, 7); ui.preset = p; ui.f.months = null; ui.ym = null;
    if (p === 'month') { ui.f.from = m + '-01'; ui.f.to = monthEnd(m); }
    else if (p === 'quarter') { const d = new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7) - 3, 1)); ui.f.from = d.toISOString().slice(0, 10); ui.f.to = monthEnd(m); }
    else if (p === 'year') { ui.f.from = m.slice(0, 4) + '-01-01'; ui.f.to = monthEnd(m); }
    else { ui.f.from = first.slice(0, 7) + '-01'; ui.f.to = monthEnd(m); }
  }

  // ---------- filtro de Ano / Mês (atalhos para o período de datas) ----------
  const MONTH_NAMES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
  const pad2 = n => String(n).padStart(2, '0');
  const nextYM = m => { const [y, mo] = m.split('-').map(Number); return mo === 12 ? (y + 1) + '-01' : y + '-' + pad2(mo + 1); };
  const todayYM = () => { const d = new Date(); return d.getFullYear() + '-' + pad2(d.getMonth() + 1); };
  function dataYears() {
    const ys = new Set(Store.state.entries.map(e => e.date.slice(0, 4)));
    Store.state.cases.forEach(c => (c.receipts || []).forEach(r => r.competence && ys.add(r.competence.slice(0, 4))));
    ys.add(todayYM().slice(0, 4));
    return [...ys].sort().reverse();
  }
  // fim do "ano inteiro": até o último mês com dados (ou o mês atual) quando o ano não terminou
  function yearEnd(y) {
    const { last } = dataBounds(), cur = todayYM();
    if (last.slice(0, 4) === y && Store.state.entries.length) return monthEnd(last.slice(0, 7));
    if (cur.slice(0, 4) === y) return monthEnd(cur);
    return y + '-12-31';
  }
  function rangeYM(from, to) { // lê o período atual como ano/mês, se corresponder
    if (!from || !to) return { y: '', m: '' };
    const y = from.slice(0, 4);
    if (from.slice(8) === '01' && to === monthEnd(from.slice(0, 7))) return { y, m: from.slice(5, 7) };
    if (from === y + '-01-01' && to.slice(0, 4) === y && to === monthEnd(to.slice(0, 7))) return { y, m: '' };
    return { y: '', m: '' };
  }
  function setYM(y, m) {
    if (!y) return;
    ui.f.months = null; ui.ym = null;
    ui.preset = m ? 'month' : 'year';
    if (m) { ui.f.from = y + '-' + m + '-01'; ui.f.to = monthEnd(y + '-' + m); }
    else { ui.f.from = y + '-01-01'; ui.f.to = yearEnd(y); }
  }
  function ymSelectHTML(idY, idM, ym) {
    const ys = dataYears(); if (ym.y && !ys.includes(ym.y)) ys.unshift(ym.y);
    return { years: (ym.y ? '' : '<option value="" selected>—</option>') + ys.map(y => `<option value="${y}"${y === ym.y ? ' selected' : ''}>${y}</option>`).join(''),
      months: `<option value=""${ym.y && !ym.m ? ' selected' : ''}>Ano inteiro</option>` + MONTH_NAMES.map((n, i) => `<option value="${pad2(i + 1)}"${ym.m === pad2(i + 1) ? ' selected' : ''}>${n}</option>`).join('') + (ym.y ? '' : '<option value="" selected hidden>—</option>') };
  }
  // padrão ao abrir: ano atual e o mês mais recente com dados nesse ano (ou o mês atual)
  function defaultPeriod() {
    const cur = todayYM(), y = cur.slice(0, 4);
    const ms = Store.state.entries.map(e => e.date.slice(0, 7)).filter(m => m.startsWith(y)).sort();
    const m = ms.length ? ms[ms.length - 1] : (Store.state.entries.length ? null : cur);
    if (m) setYM(y, m.slice(5, 7)); else applyPreset('month');
  }

  // ---------- shell ----------
  function svgIcon(p) { return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`; }
  function renderNav() {
    const pend = Store.state.cases.filter(c => c.hourType !== 'ADM' && (!c.area || c.area === 'A definir')).length;
    const stg = Store.state.staging;
    const visible = v => (v.id !== 'users' || Auth.can('users')) && (!['consolidation', 'data', 'settings'].includes(v.id) || Auth.can('edit'));
    document.body.classList.toggle('ro', !Auth.can('edit')); document.body.classList.toggle('nl', Store.backend === 'netlify');
    $('#nav').innerHTML = VIEWS.filter(visible).map(v => `<button data-v="${v.id}" class="${ui.view === v.id ? 'on' : ''}">${svgIcon(v.icon)}<span>${v.name}</span>${v.id === 'cases' && pend ? `<span class="count" title="Casos sem área definida">${pend}</span>` : ''}${v.id === 'consolidation' && stg ? '<span class="count" style="background:var(--warn-bg);color:var(--warn)" title="Importação aguardando cálculo">1</span>' : ''}</button>`).join('');
    $('#mnav').innerHTML = VIEWS.filter(visible).map(v => `<button data-v="${v.id}" class="${ui.view === v.id ? 'on' : ''}">${v.name}</button>`).join('');
    $$('#nav button, #mnav button').forEach(b => b.onclick = () => go(b.dataset.v));
    $('#mode').innerHTML = Store.mode === 'server' ? (Store.backend === 'netlify' ? '<i></i> Conectado ao servidor (Netlify)' : '<i></i> Conectado à API .NET') : '<i style="background:var(--accent)"></i> Protótipo · dados no navegador';
    const { first, last } = dataBounds();
    $('#dataInfo').textContent = `${Store.state.entries.length} lançamentos · ${dmy(first)} a ${dmy(last)}`;
    const u = Auth.user;
    $('#userBox').innerHTML = u ? `<div style="display:flex;gap:8px;align-items:center"><span class="av" style="width:30px;height:30px;background:${avColor(u.name || u.email)}">${esc(initials(u.name || u.email))}</span><div style="min-width:0;flex:1"><div style="font-weight:600;color:var(--text);font-size:12.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(u.name || u.email)}</div><div style="font-size:11.5px">${esc(Auth.ROLES[u.role] || u.role)}${u.master ? ' · master' : ''}</div></div></div><div style="display:flex;gap:6px;margin-top:8px"><button class="btn" id="btnPwd" style="height:28px;font-size:12px;padding:0 8px">Alterar senha</button><button class="btn" id="btnLogout" style="height:28px;font-size:12px;padding:0 8px">Sair</button></div>` : '';
    if ($('#btnLogout')) $('#btnLogout').onclick = () => { Auth.logout(); location.hash = ''; location.reload(); };
    if ($('#btnPwd')) $('#btnPwd').onclick = openChangePassword;
  }
  function go(v) { if (v === 'data' || v === 'users') { ui.setTab = v; v = 'settings'; } if ((v === 'users' && !Auth.can('users')) || (['consolidation', 'data', 'settings'].includes(v) && !Auth.can('edit'))) v = 'overview'; ui.view = v; location.hash = v; renderNav(); refresh(); }

  // ---------- filtros de seleção múltipla (como o autofiltro do Excel) ----------
  const OFFICE = 'Receita Escritório';
  const MS = {};
  function mselSet(id, options, sel, allLabel, onApply, emptyLabel) {
    MS[id] = { options, sel: sel || [], allLabel, onApply, emptyLabel };
    const b = $('#' + id); if (!b) return;
    const lab = v => (options.find(o => o.v === v) || { t: v }).t;
    const txt = emptyLabel != null ? emptyLabel : !MS[id].sel.length ? allLabel : lab(MS[id].sel[0]);
    b.innerHTML = `<span>${esc(txt)}</span>${MS[id].sel.length > 1 && emptyLabel == null ? `<span class="n">+${MS[id].sel.length - 1}</span>` : ''}`;
    b.title = MS[id].sel.length ? MS[id].sel.map(lab).join(', ') : allLabel;
    b.classList.toggle('act', MS[id].sel.length > 0);
  }
  function mselClose() { const p = $('#mselPop'); if (p) p.remove(); document.removeEventListener('mousedown', mselOutside, true); }
  function mselOutside(e) { const p = $('#mselPop'); if (p && !p.contains(e.target) && !e.target.closest('.msel-btn')) mselClose(); }
  function mselOpen(id) {
    const cur = $('#mselPop'); const was = cur && cur.dataset.id; mselClose(); if (was === id) return;
    const m = MS[id]; if (!m) return;
    const all = m.options.map(o => o.v);
    const tmp = new Set(m.sel.length ? m.sel.filter(v => all.includes(v)) : all);
    let q = '';
    const pop = document.createElement('div'); pop.className = 'msel-pop'; pop.id = 'mselPop'; pop.dataset.id = id;
    pop.innerHTML = `${m.options.length > 12 ? '<input class="inp" data-q placeholder="Pesquisar…">' : ''}<div class="msel-list" data-l></div><div class="msel-foot"><button type="button" class="btn ghost" data-clr>Limpar filtro</button><div style="display:flex;gap:6px"><button type="button" class="btn" data-x>Cancelar</button><button type="button" class="btn primary" data-ok>OK</button></div></div>`;
    document.body.appendChild(pop);
    const r = $('#' + id).getBoundingClientRect();
    pop.style.top = Math.min(r.bottom + 4, innerHeight - pop.offsetHeight - 8) + 'px'; pop.style.left = Math.max(8, Math.min(r.left, innerWidth - 300)) + 'px';
    const vis = () => m.options.filter(o => !q || norm(o.t).includes(norm(q)));
    const draw = () => {
      const V = vis(), allOn = V.length && V.every(o => tmp.has(o.v));
      $('[data-l]', pop).innerHTML = `<label class="all"><input type="checkbox" data-all ${allOn ? 'checked' : ''}> (Selecionar tudo${q ? ' — resultados' : ''})</label>` +
        V.map(o => `<label class="${o.sp ? 'sp' : ''}"><input type="checkbox" data-v="${esc(o.v)}" ${tmp.has(o.v) ? 'checked' : ''}> ${esc(o.t)}</label>`).join('') + (V.length ? '' : '<div class="muted" style="padding:6px">Nada encontrado</div>');
      $('[data-ok]', pop).disabled = !tmp.size;
      $('[data-all]', pop).onchange = e => { V.forEach(o => e.target.checked ? tmp.add(o.v) : tmp.delete(o.v)); draw(); };
      $$('[data-v]', pop).forEach(c => c.onchange = () => { c.checked ? tmp.add(c.dataset.v) : tmp.delete(c.dataset.v); draw(); });
    };
    draw();
    if ($('[data-q]', pop)) { $('[data-q]', pop).oninput = e => { q = e.target.value; draw(); }; $('[data-q]', pop).focus(); }
    $('[data-x]', pop).onclick = mselClose;
    $('[data-clr]', pop).onclick = () => { mselClose(); m.onApply([]); };
    $('[data-ok]', pop).onclick = () => { mselClose(); const out = [...tmp]; m.onApply(out.length === all.length ? [] : out.sort((a, b) => all.indexOf(a) - all.indexOf(b))); };
    pop.onkeydown = e => { if (e.key === 'Escape') mselClose(); if (e.key === 'Enter') $('[data-ok]', pop).click(); };
    setTimeout(() => document.addEventListener('mousedown', mselOutside, true), 0);
  }
  // Ano(s) × Mês(es) -> lista de meses do filtro
  function applyYMSel(years, months) {
    const ys = (years.length ? years : dataYears()).slice().sort();
    const out = [];
    for (const y of ys) {
      if (months.length) months.forEach(m => out.push(y + '-' + m));
      else { const lim = yearEnd(y).slice(0, 7); for (let i = 1; i <= 12; i++) { const k = y + '-' + pad2(i); if (k <= lim) out.push(k); } }
    }
    out.sort();
    if (!out.length) return;
    ui.ym = { years: years.slice(), months: months.slice() };
    ui.f.months = out; ui.f.from = out[0] + '-01'; ui.f.to = monthEnd(out[out.length - 1]);
    const ym = years.length === 1 && months.length <= 1;
    ui.preset = ym ? (months.length ? 'month' : 'year') : '';
  }
  const asArr = v => Array.isArray(v) ? v : v ? [v] : [];
  function fillFilters() {
    const st = Store.state;
    ['area', 'lawyer', 'client', 'caseCode'].forEach(k => ui.f[k] = asArr(ui.f[k]));
    const areas = [...new Set([...st.lawyers.filter(l => l.includeInReports !== false).map(l => l.area), ...st.cases.flatMap(c => Engine.caseAreas(c))].filter(a => a && a !== 'A definir'))].sort();
    const FA = ui.f.area.filter(a => a !== OFFICE);
    const lawyers = st.lawyers.filter(l => l.includeInReports !== false && (!FA.length || FA.includes(l.area))).map(l => l.name).sort();
    const clients = new Map();
    st.cases.forEach(c => { if (c.clientName) clients.set(c.clientName, c.clientCode); });
    const cases = st.cases.filter(c => !ui.f.client.length || ui.f.client.includes(c.clientName));
    const opts = list => list.map(v => ({ v: String(v), t: String(v) }));
    mselSet('fArea', [...opts(areas), { v: OFFICE, t: OFFICE, sp: 1 }], ui.f.area, 'Todas', v => { ui.f.area = v; refresh(); });
    mselSet('fLawyer', [...opts(lawyers), { v: OFFICE, t: OFFICE + ' (sem advogado)', sp: 1 }], ui.f.lawyer, 'Todos', v => { ui.f.lawyer = v; refresh(); });
    mselSet('fClient', opts([...clients.keys()].sort((a, b) => a.localeCompare(b))), ui.f.client, 'Todos', v => { ui.f.client = v; ui.f.caseCode = ui.f.caseCode.filter(k => { const c = st.cases.find(x => String(x.code) === k); return !v.length || (c && v.includes(c.clientName)); }); refresh(); });
    mselSet('fCase', cases.map(c => ({ v: String(c.code), t: c.code + ' · ' + c.title })), ui.f.caseCode, 'Todos', v => { ui.f.caseCode = v; refresh(); });
    $('#fFrom').value = ui.f.from; $('#fTo').value = ui.f.to;
    $$('#presets button').forEach(b => b.classList.toggle('on', b.dataset.p === ui.preset));
    // ano/mês: seleção múltipla; quando o período veio de datas livres, mostra o ano/mês correspondente (ou —)
    let ysel = [], msel = [], free = false;
    if (ui.ym) { ysel = ui.ym.years; msel = ui.ym.months; }
    else { const ym = rangeYM(ui.f.from, ui.f.to); if (ym.y) { ysel = [ym.y]; msel = ym.m ? [ym.m] : []; } else free = true; }
    const ys = dataYears(); ysel.forEach(y => { if (!ys.includes(y)) ys.unshift(y); });
    const ymApply = (y, m) => { applyYMSel(y, m); refresh(); };
    mselSet('fYear', ys.map(y => ({ v: y, t: y })), ysel, 'Todos', v => ymApply(v, free ? [] : msel), free ? '—' : null);
    mselSet('fMonth', MONTH_NAMES.map((n, i) => ({ v: pad2(i + 1), t: n })), msel, 'Ano inteiro', v => ymApply(free ? [todayYM().slice(0, 4)] : ysel, v), free ? '—' : null);
  }
  function bindFilters() {
    $$('#presets button').forEach(b => b.onclick = () => { applyPreset(b.dataset.p); refresh(); });
    ['fYear', 'fMonth', 'fArea', 'fLawyer', 'fClient', 'fCase'].forEach(id => $('#' + id).onclick = () => mselOpen(id));
    $('#fFrom').onchange = e => { ui.f.from = e.target.value; ui.f.months = null; ui.ym = null; ui.preset = ''; refresh(); };
    $('#fTo').onchange = e => { ui.f.to = e.target.value; ui.f.months = null; ui.ym = null; ui.preset = ''; refresh(); };
    $('#fClear').onclick = () => { Object.assign(ui.f, { area: [], lawyer: [], client: [], caseCode: [] }); ui.caseChip = 'all'; ui.caseSearch = ''; defaultPeriod(); refresh(); };
  }
  function setTheme(t) {
    document.documentElement.dataset.theme = t; ls.set(THEME_KEY, t);
    $('#themeBtn').innerHTML = t === 'dark' ? svgIcon('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>') : svgIcon('<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>');
    $('#themeBtn').title = t === 'dark' ? 'Mudar para modo claro' : 'Mudar para modo escuro';
    if (ui.R) render();
  }

  let refreshing = 0;
  async function refresh() {
    fillFilters();
    const my = ++refreshing;
    try { const R = await Store.compute(ui.f); if (my !== refreshing) return; ui.R = R; render(); }
    catch (e) { $('#view').innerHTML = `<div class="note warn">Não foi possível calcular: ${esc(e.message)}</div>`; }
  }
  function render() {
    const v = VIEWS.find(x => x.id === ui.view);
    $('#title').textContent = v.name;
    const R = ui.R, sum = (lab, a) => { a = asArr(a); return !a.length ? '' : a.length <= 2 ? a.join(', ') : `${lab}: ${a.length} selecionados`; };
    const act = [sum('Áreas', ui.f.area), sum('Advogados', ui.f.lawyer), sum('Clientes', ui.f.client), asArr(ui.f.caseCode).length ? (asArr(ui.f.caseCode).length <= 2 ? 'Caso ' + asArr(ui.f.caseCode).join(', ') : `Casos: ${asArr(ui.f.caseCode).length} selecionados`) : ''].filter(Boolean);
    const ms = R.period.months.slice().sort(), contig = ms.every((m, i) => !i || nextYM(ms[i - 1]) === m);
    const per = !contig && ms.length ? ms.map(mlabel).join(', ') : `${dmy(R.period.from)} a ${dmy(R.period.to)}`;
    $('#subtitle').textContent = `${per} · ${R.kpis.businessDays} dias úteis` + (act.length ? ' · ' + act.join(' · ') : '');
    $('#filters').style.display = ['consolidation', 'data', 'settings', 'users'].includes(ui.view) ? 'none' : '';
    if (['consolidation', 'data', 'settings', 'users'].includes(ui.view)) $('#subtitle').textContent = '';
    const stg = Store.state.staging;
    $('#pendingBar').innerHTML = stg && ui.view !== 'consolidation' ? `<div class="note warn" style="margin-top:10px;display:flex;gap:10px;align-items:center;flex-wrap:wrap"><span>${stg.reopenOf ? `<b>Consolidação em revisão:</b> ${esc(stg.fileName)} (${mlabel(stg.competence)}). Os números abaixo ainda mostram o cálculo anterior até você recalcular.` : `<b>Importação pendente:</b> ${esc(stg.fileName)} (${dmy(stg.from)} a ${dmy(stg.to)}). Os números abaixo ainda <b>não</b> incluem esses lançamentos.`}</span><button class="btn" id="goCons" style="margin-left:auto">Ir para a consolidação →</button></div>` : '';
    if ($('#goCons')) $('#goCons').onclick = () => go('consolidation');
    Charts.hideTip();
    ({ users: vUsers, settings: vSettings, clients: vClients, data: vData, consolidation: vConsolidation, overview: vOverview, hours: vHours, finance: vFinance, cases: vCases, lawyers: vLawyers })[ui.view](R);
  }
  let rT; addEventListener('resize', () => { clearTimeout(rT); rT = setTimeout(() => ui.R && render(), 150); });

  // ---------- componentes ----------
  const kpi = (l, v, s, barPct) => `<div class="kpi"><div class="l">${l}</div><div class="v">${v}</div>${s ? `<div class="s">${s}</div>` : ''}${barPct != null ? `<div class="bar"><i style="width:${Math.min(100, Math.max(0, barPct * 100))}%"></i></div>` : ''}</div>`;
  const card = (id, title, hint, body, extra) => `<div class="card" id="${id}"><div class="card-h"><h3>${title}</h3>${hint ? `<span class="hint">${hint}</span>` : ''}<div class="spacer"></div>${extra || ''}</div><div class="card-b">${body}</div></div>`;
  const legend = items => `<div class="legend">${items.map(([c, t]) => `<span><i style="background:${c}"></i>${t}</span>`).join('')}</div>`;
  const tipLawyer = r => `<b>${esc(r.name)}</b>Potencial: ${hrs(r.potential)}<br>Clientes: ${hrs(r.clientHours)} · ADM: ${hrs(r.admHours)}<br>Aproveitamento: ${pct(r.utilization)}`;

  // ---------- Visão geral ----------
  function vOverview(R) {
    const k = R.kpis;
    const CL = clientRowsUI(R).filter(x => x.health !== 'none');
    const alertCli = CL.filter(x => x.health === 'crit' || x.health === 'norev').sort((a, b) => (a.health === 'crit' ? a.margin : 0) - (b.health === 'crit' ? b.margin : 0) || b.hours - a.hours).slice(0, 5);
    const unN = R.unallocated.filter(u => !u.explicit);
    const un = R.unallocated.length ? `<div class="note ${unN.length ? 'warn' : ''}" id="unallocNote"><b>Receita Escritório:</b> ${brl(k.officeRevenue)} em ${R.unallocated.length} recebimento(s) que não vão para nenhum advogado — entram no faturamento, na margem do mês e na saúde dos casos e clientes.${unN.length ? ` ${unN.length} deles ficaram assim por não ter horas lançadas no mês (${brl(unN.reduce((a, u) => a + u.amount, 0))}).` : ''} <a href="#finance" id="goUnalloc" style="color:inherit;font-weight:600">Ver detalhes →</a></div>` : '';
    $('#view').innerHTML = `
      <div class="kpis">
        ${kpi('Faturamento recebido', brl(k.revenue), `${brl(k.allocatedRevenue)} rateado entre advogados${k.officeRevenue ? ' · ' + brl(k.officeRevenue) + ' receita escritório' : ''}`)}
        ${kpi('Custo fixo dos advogados', brl(k.cost), `Custo/hora médio ${brl(k.costPerHour)}`)}
        ${kpi('Margem', `<span class="${k.margin < 0 ? 'neg' : ''}">${brl(k.margin)}</span>`, `Margem ${pct(k.marginPct)} · custo ${pct(k.costPct)} da receita`)}
        ${kpi('Horas lançadas', hrs(k.totalHours), `de ${hrs(k.potential)} potenciais`, k.utilization)}
        ${kpi('Aproveitamento', pct(k.utilization), `Horas recebidas: ${pct(k.receivedUtilization)} das lançadas`)}
        ${kpi('Horas ADM (internas)', pct(k.admShare), `${hrs(k.admHours)} em casos internos`)}
        ${kpi('Receita por hora (clientes)', brl(k.revenuePerHour), `${k.paidCases} de ${k.cases} casos com recebimento`)}
      </div>
      ${un}
      <div class="grid g3">
        ${card('cHoursLawyer', 'Horas lançadas × potencial do mês', 'por advogado', `${legend([['var(--c-client)', 'Horas clientes'], ['var(--c-adm)', 'Horas ADM'], ['var(--c-pot)', 'Potencial'], ['var(--text)', 'Linha = 100% do potencial']])}<div class="chart" id="chHours" style="margin-top:10px"></div>`)}
        ${card('cMix', 'Distribuição das horas', '', '<div class="chart" id="chMix"></div><div style="height:16px"></div><div class="chart" id="chAreaH"></div>')}
      </div>
      <div class="grid g2">
        ${card('cAreaFin', 'Receita × custo por área', '', `${legend([['var(--c-rev)', 'Receita'], ['var(--c-cost)', 'Custo']])}<div class="chart" id="chArea" style="margin-top:10px"></div>`)}
        ${card('cMargin', 'Margem por advogado', 'receita rateada − custo fixo · inclui a Receita Escritório', '<div class="chart" id="chMargin"></div>')}
      </div>
      <div class="grid g2">
        ${card('cDaily', 'Lançamentos por dia', '', `${legend([['var(--c-client)', 'Clientes'], ['var(--c-adm)', 'ADM']])}<div class="chart" id="chDaily" style="margin-top:10px"></div>`)}
        ${card('cTopCases', 'Casos com maior faturamento', '', topCasesTable(R.cases.filter(c => c.revenue > 0).slice(0, 7)), `<button class="btn ghost" id="seeCases">Ver todos →</button>`)}
      </div>
      <div class="grid g3">
        ${card('cTopClients', 'Clientes com maior faturamento', '', topClientsTable(CL.filter(x => x.revenue > 0).sort((a, b) => b.revenue - a.revenue).slice(0, 7)), `<button class="btn ghost" id="seeClients">Ver todos →</button>`)}
        ${card('cCliHealth', 'Saúde dos clientes', 'no período', `<div class="chart" id="chCliHealth"></div>${alertCli.length ? `<div class="sec" style="margin-top:14px"><h4>Pedem atenção</h4><div class="tbl-wrap"><table class="t"><tbody>${alertCli.map(x => `<tr class="clickable" data-cli="${esc(x.clientName)}"><td class="l wrap">${esc(x.clientName)}</td><td>${x.revenue ? money(x.margin) : hrs(x.hours)}</td><td>${healthPill(x.health)}</td></tr>`).join('')}</tbody></table></div></div>` : ''}`)}
      </div>`;
    $('#seeClients').onclick = () => go('clients');
    $$('#cTopClients tr[data-cli], #cCliHealth tr[data-cli]').forEach(tr => tr.onclick = () => openClient(tr.dataset.cli));
    { const order = ['ok', 'warn', 'crit', 'norev', 'int'], col = { ok: 'var(--c-rev)', warn: 'var(--c-adm)', crit: 'var(--c-cost)', norev: '#b86b9b', int: 'var(--a-Administrativo)' };
      Charts.donut($('#chCliHealth'), order.map(h => ({ label: HEALTH[h][0], value: CL.filter(x => x.health === h).length, color: col[h] })).filter(i => i.value), { fmt: v => nf(0).format(v) + ' cliente(s)', center: CL.filter(x => x.health !== 'none').length, centerSub: 'clientes', size: 150 }); }
    if ($('#goUnalloc')) $('#goUnalloc').onclick = e => { e.preventDefault(); go('finance'); setTimeout(() => { const t = $('#tUn'); if (t) t.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 120); };
    $('#seeCases').onclick = () => go('cases');
    $$('#cTopCases tr[data-code]').forEach(tr => tr.onclick = () => openCase(tr.dataset.code));
    const L = R.lawyers;
    Charts.hbars($('#chHours'), L, { label: 'name', potentialKey: 'potential', series: [{ key: 'clientHours', color: 'var(--c-client)' }, { key: 'admHours', color: 'var(--c-adm)' }], fmt: v => nf(0).format(v) + 'h', endLabel: r => pct(r.utilization), tip: tipLawyer, onClick: r => openLawyer(r.name) });
    Charts.donut($('#chMix'), [{ label: 'Horas clientes', value: R.kpis.clientHours, color: 'var(--c-client)' }, { label: 'Horas ADM (internas)', value: R.kpis.admHours, color: 'var(--c-adm)' }], { fmt: hrs, center: hnum(R.kpis.totalHours), centerSub: 'horas', size: 150 });
    Charts.donut($('#chAreaH'), R.areas.filter(a => !a.office).map(a => ({ label: a.area, value: a.totalHours, color: areaColor(a.area) })), { fmt: hrs, center: R.areas.filter(a => !a.office).length, centerSub: 'áreas', size: 150 });
    Charts.grouped($('#chArea'), R.areas, { label: 'area', series: [{ key: 'revenue', color: 'var(--c-rev)' }, { key: 'cost', color: 'var(--c-cost)' }], fmt: brlK, tip: a => `<b>${esc(a.area)}</b>Receita: ${brl(a.revenue)}<br>Custo: ${brl(a.cost)}<br>Margem: ${brl(a.margin)} (${pct(a.marginPct)})` });
    const LM = [...L].concat(k.officeRevenue ? [{ name: OFFICE, revenue: k.officeRevenue, cost: 0, margin: k.officeRevenue, marginPct: 1, office: true }] : []);
    Charts.diverging($('#chMargin'), LM.sort((a, b) => b.margin - a.margin), { label: 'name', value: 'margin', fmt: brlK, tip: r => `<b>${esc(r.name)}</b>${r.office ? 'Recebimentos sem advogado<br>' : ''}Receita: ${brl(r.revenue)}<br>Custo: ${brl(r.cost)}<br>Margem: ${brl(r.margin)} (${pct(r.marginPct)})`, onClick: r => r.office ? go('finance') : openLawyer(r.name) });
    Charts.columns($('#chDaily'), R.daily, { x: 'date', series: [{ key: 'client', color: 'var(--c-client)' }, { key: 'adm', color: 'var(--c-adm)' }], fmt: v => nf(0).format(v) + 'h', xfmt: d => d.slice(8, 10) + '/' + d.slice(5, 7), tip: d => `<b>${dmy(d.date)}</b>Clientes: ${hrs(d.client)}<br>ADM: ${hrs(d.adm)}` });
  }
  function topClientsTable(rows) {
    if (!rows.length) return '<div class="empty">Nenhum recebimento no período</div>';
    return `<div class="tbl-wrap"><table class="t"><thead><tr><th class="l">Cliente</th><th>Casos</th><th>Horas</th><th>Recebido</th><th>Margem</th><th class="l">Saúde</th></tr></thead><tbody>${rows.map(x => `<tr class="clickable" data-cli="${esc(x.clientName)}"><td class="l wrap"><div class="name">${esc(x.clientName)}</div><div class="muted" style="font-size:12px">${x.areas.join(' · ') || '—'}</div></td><td>${x.cases}</td><td>${hnum(x.hours)}</td><td>${brl(x.revenue)}</td><td>${pill(x.marginPct, 'margin')}</td><td class="l">${healthPill(x.health)}</td></tr>`).join('')}</tbody></table></div>`;
  }
  function topCasesTable(rows) {
    if (!rows.length) return '<div class="empty">Nenhum recebimento no período</div>';
    return `<div class="tbl-wrap"><table class="t"><thead><tr><th class="l">Caso</th><th>Horas</th><th>Recebido</th><th>Margem</th></tr></thead><tbody>${rows.map(c => `<tr class="clickable" data-code="${esc(c.code)}"><td class="l wrap"><div class="name">${esc(c.code)} · ${esc(c.title)}</div><div class="muted" style="font-size:12px">${esc(c.clientName)}</div></td><td>${hnum(c.hours)}</td><td>${brl(c.revenue)}</td><td>${pill(c.marginPct, 'margin')}</td></tr>`).join('')}</tbody></table></div>`;
  }

  // ---------- Produtividade (horas) ----------
  function groupedRows(rows, cols, areaKey = 'area') {
    let out = '', cur = null;
    for (const r of rows) {
      if (r[areaKey] !== cur) { cur = r[areaKey]; out += `<tr class="group"><td class="l" colspan="${cols}"><span class="tag" style="background:transparent;border:none;padding:0"><span class="dot" style="background:${areaColor(cur)}"></span>${esc(cur)}</span></td></tr>`; }
      out += r.__html;
    }
    return out;
  }
  function vHours(R) {
    const k = R.kpis, L = R.lawyers;
    const rows = L.map(r => Object.assign({}, r, { __html: `<tr class="clickable" data-l="${esc(r.name)}"><td class="l name">${esc(r.name)}</td><td>${nf(0).format(r.dailyHours)}</td><td>${hnum(r.days)}</td><td>${hnum(r.potential)}</td><td>${hnum(r.clientHours)}</td><td>${hnum(r.admHours)}</td><td><b>${hnum(r.totalHours)}</b></td><td>${pill(r.utilization, 'util')}</td><td>${hnum(r.receivedHours)}</td><td>${pill(r.receivedUtilization, 'util')}</td><td>${pill(r.admShare, 'adm')}</td></tr>` }));
    $('#view').innerHTML = `
      <div class="kpis">
        ${kpi('Potencial de horas', hrs(k.potential), `${k.businessDays} dias úteis no período`)}
        ${kpi('Horas lançadas', hrs(k.totalHours), `Clientes ${hrs(k.clientHours)} · ADM ${hrs(k.admHours)}`, k.utilization)}
        ${kpi('Aproveitamento', pct(k.utilization), 'lançadas ÷ potencial')}
        ${kpi('Horas recebidas', hrs(k.receivedHours), `${pct(k.receivedUtilization)} das lançadas`)}
        ${kpi('Horas ADM', pct(k.admShare), 'tempo em casos internos')}
      </div>
      ${card('tHours', 'Produtividade por hora trabalhada', 'clique em um advogado para detalhes e férias', `<div class="tbl-wrap"><table class="t"><thead><tr><th class="l">Advogado</th><th>Pot. diário</th><th>Dias úteis</th><th>Potencial</th><th>Horas clientes</th><th>Horas ADM</th><th>Total</th><th>Aproveitamento</th><th>Horas recebidas</th><th>Aprov. recebidas</th><th>% ADM</th></tr></thead>
        <tbody>${groupedRows(rows, 11)}</tbody>
        <tfoot><tr><td class="l">Total geral</td><td></td><td></td><td>${hnum(k.potential)}</td><td>${hnum(k.clientHours)}</td><td>${hnum(k.admHours)}</td><td>${hnum(k.totalHours)}</td><td>${pill(k.utilization, 'util')}</td><td>${hnum(k.receivedHours)}</td><td>${pill(k.receivedUtilization, 'util')}</td><td>${pill(k.admShare, 'adm')}</td></tr></tfoot></table></div>`)}
      <div class="grid g2">
        ${card('cHours2', 'Horas por advogado', '', `${legend([['var(--c-client)', 'Clientes'], ['var(--c-adm)', 'ADM'], ['var(--c-pot)', 'Potencial']])}<div class="chart" id="chHours" style="margin-top:10px"></div>`)}
        ${card('cAreaHours', 'Por área', '', `<div class="tbl-wrap"><table class="t"><thead><tr><th class="l">Área</th><th>Advogados</th><th>Potencial</th><th>Lançadas</th><th>Aproveit.</th><th>% ADM</th></tr></thead><tbody>${R.areas.filter(a => !a.office).map(a => `<tr><td class="l">${areaTag(a.area)}</td><td>${a.lawyers}</td><td>${hnum(a.potential)}</td><td>${hnum(a.totalHours)}</td><td>${pill(a.utilization, 'util')}</td><td>${pill(a.totalHours ? a.admHours / a.totalHours : null, 'adm')}</td></tr>`).join('')}</tbody></table></div><div style="height:14px"></div><div class="chart" id="chDaily"></div>`)}
      </div>
      <div class="note">Potencial = horas/dia × dias úteis do <b>Calendário de horas</b> (regra macro do mês: feriados, dias úteis e horas/dia), respeitando entrada/saída. Férias e particularidades: ajuste as horas do mês na ficha do advogado. Horas recebidas = horas em casos que tiveram recebimento na competência. Lançamentos com “feriado” no complemento são desconsiderados.</div>`;
    $$('#tHours tr[data-l]').forEach(tr => tr.onclick = () => openLawyer(tr.dataset.l));
    Charts.hbars($('#chHours'), L, { label: 'name', potentialKey: 'potential', series: [{ key: 'clientHours', color: 'var(--c-client)' }, { key: 'admHours', color: 'var(--c-adm)' }], fmt: v => nf(0).format(v) + 'h', endLabel: r => pct(r.utilization), tip: tipLawyer, onClick: r => openLawyer(r.name) });
    Charts.columns($('#chDaily'), R.daily, { height: 170, x: 'date', series: [{ key: 'client', color: 'var(--c-client)' }, { key: 'adm', color: 'var(--c-adm)' }], fmt: v => nf(0).format(v) + 'h', xfmt: d => d.slice(8, 10) + '/' + d.slice(5, 7), tip: d => `<b>${dmy(d.date)}</b>Clientes: ${hrs(d.client)}<br>ADM: ${hrs(d.adm)}` });
  }

  // ---------- Saúde financeira ----------
  function vFinance(R) {
    const k = R.kpis;
    const rows = R.lawyers.map(r => Object.assign({}, r, { __html: `<tr class="clickable" data-l="${esc(r.name)}"><td class="l name">${esc(r.name)}</td><td>${brl(r.revenue)}</td><td>${brl(r.cost)}</td><td>${money(r.margin)}</td><td>${pill(r.costPct, 'cost')}</td><td>${pill(r.marginPct, 'margin')}</td><td>${brl(r.revenuePerHour)}</td><td>${brl(r.costPerHour)}</td></tr>` }));
    const topClients = R.clients.filter(c => c.revenue > 0 || c.cost > 0).slice(0, 10);
    $('#view').innerHTML = `
      <div class="kpis">
        ${kpi('Faturamento', brl(k.revenue), `${brl(k.allocatedRevenue)} rateado entre advogados · ${brl(k.officeRevenue)} receita escritório`)}
        ${kpi('Custo fixo', brl(k.cost), 'valores fixos mensais dos advogados')}
        ${kpi('Margem', `<span class="${k.margin < 0 ? 'neg' : ''}">${brl(k.margin)}</span>`, `margem ${pct(k.marginPct)}`)}
        ${kpi('Custo sobre receita', pct(k.costPct), `${k.negativeCases} caso(s) com margem negativa`)}
      </div>
      ${card('tFin', 'Produtividade financeira por advogado', 'receita = recebimento do caso rateado pelas horas de cada advogado', `<div class="tbl-wrap"><table class="t"><thead><tr><th class="l">Profissional</th><th>Receita</th><th>Custo</th><th>Margem</th><th>Custo %</th><th>Margem %</th><th>Receita/h</th><th>Custo/h</th></tr></thead><tbody>${groupedRows(rows, 8)}${k.officeRevenue ? `<tr class="group"><td class="l" colspan="8">${areaTag('Receita Escritório')}</td></tr><tr class="clickable" id="officeRow" title="Recebimentos que não vão para nenhum advogado"><td class="l name">Receita Escritório <span class="muted" style="font-weight:400;font-size:12px">· sem advogado</span></td><td>${brl(k.officeRevenue)}</td><td>${brl(0)}</td><td>${money(k.officeRevenue)}</td><td>—</td><td>—</td><td>—</td><td>—</td></tr>` : ''}</tbody>
        <tfoot><tr><td class="l">Total</td><td>${brl(R.lawyers.reduce((s, r) => s + r.revenue, 0) + (k.officeRevenue || 0))}</td><td>${brl(k.cost)}</td><td>${money(R.lawyers.reduce((s, r) => s + r.margin, 0) + (k.officeRevenue || 0))}</td><td></td><td></td><td></td><td></td></tr></tfoot></table></div>`)}
      <div class="grid g2">
        ${card('tArea', 'Resultado por área', '', `<div class="tbl-wrap"><table class="t"><thead><tr><th class="l">Área</th><th>Receita</th><th>Custo</th><th>Margem</th><th>Custo %</th><th>Margem %</th></tr></thead><tbody>${R.areas.map(a => `<tr><td class="l">${areaTag(a.area)}</td><td>${brl(a.revenue)}</td><td>${brl(a.cost)}</td><td>${money(a.margin)}</td><td>${pill(a.costPct, 'cost')}</td><td>${pill(a.marginPct, 'margin')}</td></tr>`).join('')}</tbody></table></div><div style="height:14px"></div>${legend([['var(--c-rev)', 'Receita'], ['var(--c-cost)', 'Custo']])}<div class="chart" id="chArea" style="margin-top:8px"></div>`)}
        ${card('cClients', 'Faturamento × custo por cliente', 'top 10', `${legend([['var(--c-rev)', 'Recebido'], ['var(--c-cost)', 'Custo das horas']])}<div class="chart" id="chClients" style="margin-top:10px"></div>`)}
      </div>
      ${card('tCaseFin', 'Saúde financeira por caso', 'custo do caso = horas × custo/hora do advogado no mês', caseFinTable(R.cases.filter(c => c.revenue > 0 || c.cost > 0).slice(0, 25)), '<button class="btn ghost" id="seeCases">Gerenciar casos →</button>')}
      ${R.unallocated.length ? card('tUn', 'Receita Escritório', 'recebimentos que não vão para nenhum advogado — entram no faturamento, na margem do mês e na saúde dos casos e clientes', `<div class="tbl-wrap"><table class="t"><thead><tr><th class="l">Caso</th><th class="l">Cliente</th><th>Competência</th><th class="l">Origem</th><th>Valor</th></tr></thead><tbody>${R.unallocated.map(u => `<tr class="clickable" data-code="${esc(u.caseCode)}"><td class="l">${esc(u.caseCode)} · ${esc(u.title)}</td><td class="l">${esc(u.clientName)}</td><td>${mlabel(u.competence)}</td><td class="l">${u.explicit ? '<span class="tag office">Definido na consolidação</span>' : '<span class="tag miss">Sem horas no mês</span>'}</td><td>${brl(u.amount)}</td></tr>`).join('')}</tbody><tfoot><tr><td class="l">Total</td><td></td><td></td><td></td><td>${brl(k.officeRevenue)}</td></tr></tfoot></table></div><div class="note" style="margin-top:10px">Para atribuir algum desses valores a advogados, use <b>Editar e revisar</b> na consolidação do mês (ou abra o caso e defina um <b>rateio manual</b>).</div>`) : ''}`;
    $$('#tFin tr[data-l]').forEach(tr => tr.onclick = () => openLawyer(tr.dataset.l));
    if ($('#officeRow')) $('#officeRow').onclick = () => { const t = $('#tUn'); if (t) t.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
    $$('#tCaseFin tr[data-code], #tUn tr[data-code]').forEach(tr => tr.onclick = () => openCase(tr.dataset.code));
    $('#seeCases').onclick = () => go('cases');
    Charts.grouped($('#chArea'), R.areas, { label: 'area', series: [{ key: 'revenue', color: 'var(--c-rev)' }, { key: 'cost', color: 'var(--c-cost)' }], fmt: brlK, tip: a => `<b>${esc(a.area)}</b>Receita: ${brl(a.revenue)}<br>Custo: ${brl(a.cost)}` });
    Charts.grouped($('#chClients'), topClients, { label: 'clientName', series: [{ key: 'revenue', color: 'var(--c-rev)' }, { key: 'cost', color: 'var(--c-cost)' }], fmt: brlK, tip: c => `<b>${esc(c.clientName)}</b>Recebido: ${brl(c.revenue)}<br>Custo das horas: ${brl(c.cost)}<br>Horas: ${hrs(c.hours)} · ${c.cases} caso(s)` });
  }
  function caseFinTable(rows) {
    if (!rows.length) return '<div class="empty">Sem casos no filtro atual</div>';
    return `<div class="tbl-wrap"><table class="t"><thead><tr><th class="l">Caso</th><th class="l">Área</th><th>Horas</th><th>Recebido</th><th>Custo</th><th>Margem</th><th>Margem %</th><th>Receita/h</th></tr></thead><tbody>${rows.map(c => `<tr class="clickable" data-code="${esc(c.code)}"><td class="l wrap" style="min-width:200px"><div class="name">${esc(c.code)} · ${esc(c.title)}</div><div class="muted" style="font-size:12px">${esc(c.clientName)}</div></td><td class="l">${areasTag(c.areas)}</td><td>${hnum(c.hours)}</td><td>${brl(c.revenue)}</td><td>${brl(c.cost)}</td><td>${money(c.margin)}</td><td>${pill(c.marginPct, 'margin')}</td><td>${brl(c.revenuePerHour)}</td></tr>`).join('')}</tbody></table></div>`;
  }

  // ---------- Clientes: saúde do cliente e todos os seus casos ----------
  // Saúde: Crítico = margem negativa; Sem receita = horas no período sem recebimento; Atenção = margem até 30%; Saudável = margem ≥ 30%
  function clientHealth(c) {
    if (c.revenue > 0) return c.margin < 0 ? 'crit' : (c.marginPct || 0) < .3 ? 'warn' : 'ok';
    if (c.hours > 0 && c.admHours >= c.hours - 1e-9) return 'int';
    return c.hours > 0 ? 'norev' : 'none';
  }
  const HEALTH = { ok: ['Saudável', 'good'], warn: ['Atenção', 'warn'], crit: ['Crítico', 'bad'], norev: ['Sem receita', 'bad'], none: ['Sem atividade', 'na'], int: ['Interno (ADM)', 'na'] };
  const healthPill = h => `<span class="pill ${HEALTH[h][1]}" style="min-width:96px">${HEALTH[h][0]}</span>`;
  function clientRowsUI(R) {
    const st = Store.state, map = new Map();
    for (const c of R.cases) {
      const k = c.clientName || '—';
      const x = map.get(k) || { clientName: k, clientCode: c.clientCode, hours: 0, revenue: 0, cost: 0, cases: 0, admHours: 0, areas: new Set(), lawyers: {} };
      x.hours += c.hours; x.revenue += c.revenue; x.cost += c.cost; x.cases++;
      if (c.hourType === 'ADM') x.admHours += c.hours;
      if (c.area && c.area !== 'A definir') x.areas.add(c.area);
      for (const [n, h] of Object.entries(c.lawyers)) x.lawyers[n] = (x.lawyers[n] || 0) + h;
      map.set(k, x);
    }
    return [...map.values()].map(x => Object.assign(x, {
      margin: x.revenue - x.cost, marginPct: x.revenue ? (x.revenue - x.cost) / x.revenue : null, revenuePerHour: x.hours ? x.revenue / x.hours : null,
      totalCases: st.cases.filter(c => (c.clientName || '—') === x.clientName).length, areas: [...x.areas]
    })).map(x => Object.assign(x, { health: clientHealth(x) }));
  }
  function vClients(R) {
    const all = clientRowsUI(R);
    ui.cliChip = ui.cliChip || 'all'; ui.cliSearch = ui.cliSearch || ''; ui.cliSort = ui.cliSort || { k: 'revenue', d: -1 };
    const chips = [['all', 'Todos', () => true], ['ok', 'Saudável', x => x.health === 'ok'], ['warn', 'Atenção', x => x.health === 'warn'], ['crit', 'Crítico', x => x.health === 'crit'], ['norev', 'Sem receita', x => x.health === 'norev']];
    const qt = norm(ui.cliSearch).split(/\s+/).filter(Boolean);
    const fn = (chips.find(c => c[0] === ui.cliChip) || chips[0])[2];
    const s = ui.cliSort;
    const rows = all.filter(fn).filter(x => { if (!qt.length) return true; const w = norm(x.clientName + ' ' + (x.clientCode || '') + ' ' + x.areas.join(' ')).split(/[^a-z0-9]+/); return qt.every(t => w.some(y => y.startsWith(t))); })
      .sort((a, b) => { const p = a[s.k], q = b[s.k]; return (typeof p === 'string' ? p.localeCompare(q) : (p == null ? -1e18 : p) - (q == null ? -1e18 : q)) * s.d; });
    const tot = k => all.reduce((a, x) => a + (x[k] || 0), 0);
    const n = h => all.filter(x => x.health === h).length;
    const th = (k, t, cls) => `<th class="${cls || ''}" data-k="${k}">${t}${s.k === k ? (s.d > 0 ? ' ↑' : ' ↓') : ''}</th>`;
    $('#view').innerHTML = `
      <div class="kpis">
        ${kpi('Clientes atendidos', all.filter(x => x.hours > 0).length, `${all.filter(x => x.revenue > 0).length} com recebimento no período`)}
        ${kpi('Faturamento', brl(tot('revenue')), `receita/hora ${brl(tot('hours') ? tot('revenue') / tot('hours') : null)}`)}
        ${kpi('Saudáveis', `<span class="pos">${n('ok')}</span>`, 'margem de 30% ou mais')}
        ${kpi('Atenção', `<span style="color:var(--warn)">${n('warn')}</span>`, 'margem entre 0 e 30%')}
        ${kpi('Críticos / sem receita', `<span class="neg">${n('crit') + n('norev')}</span>`, `${n('crit')} com prejuízo · ${n('norev')} sem recebimento`)}
      </div>
      <div class="grid g2">
        ${card('cCliTop', 'Faturamento × custo por cliente', 'top 10 do período', `${legend([['var(--c-rev)', 'Recebido'], ['var(--c-cost)', 'Custo das horas']])}<div class="chart" id="chCli" style="margin-top:10px"></div>`)}
        ${card('cCliMargin', 'Margem por cliente', 'maiores e menores', '<div class="chart" id="chCliM"></div>')}
      </div>
      <div class="card" id="cliCard">
        <div class="toolbar">
          <div class="search">${svgIcon('<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>')}<input class="inp" id="cliSearch" placeholder="Buscar cliente" value="${esc(ui.cliSearch)}"></div>
          <div class="chips">${chips.map(([id, t, f]) => `<button class="chip ${ui.cliChip === id ? 'on' : ''}" data-c="${id}">${t}<span class="n">${all.filter(f).length}</span></button>`).join('')}</div>
        </div>
        ${rows.length ? `<div class="tbl-wrap"><table class="t" id="cliTbl"><thead><tr>${th('clientName', 'Cliente', 'l')}<th class="l">Áreas</th>${th('cases', 'Casos')}${th('hours', 'Horas')}${th('revenue', 'Recebido')}${th('cost', 'Custo')}${th('margin', 'Margem')}${th('marginPct', 'Margem %')}${th('revenuePerHour', 'Receita/h')}<th class="l">Saúde</th></tr></thead>
        <tbody>${rows.map(x => `<tr class="clickable" data-cli="${esc(x.clientName)}"><td class="l wrap" style="min-width:220px"><div class="name">${esc(x.clientName)}</div><div class="muted" style="font-size:12px">${x.clientCode != null ? 'cód. ' + esc(x.clientCode) + ' · ' : ''}${Object.keys(x.lawyers).length} advogado(s)</div></td><td class="l wrap">${x.areas.map(areaTag).join(' ') || '<span class="muted">—</span>'}</td><td>${x.cases}<span class="muted"> / ${x.totalCases}</span></td><td>${hnum(x.hours)}</td><td>${x.revenue ? brl(x.revenue) : '<span class="muted">—</span>'}</td><td>${brl(x.cost)}</td><td>${x.revenue ? money(x.margin) : '<span class="muted">—</span>'}</td><td>${x.revenue ? pill(x.marginPct, 'margin') : pill(null)}</td><td>${brl(x.revenuePerHour)}</td><td class="l">${healthPill(x.health)}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">Nenhum cliente com esses critérios no período.</div>'}
      </div>
      <div class="note"><b>Saúde do cliente</b> no período filtrado: <b>Saudável</b> = margem ≥ 30% · <b>Atenção</b> = margem entre 0% e 30% · <b>Crítico</b> = custo das horas maior que o recebido · <b>Sem receita</b> = houve horas, mas nenhum recebimento na competência. Casos: ativos no período / cadastrados.</div>`;
    $('#cliSearch').oninput = e => { ui.cliSearch = e.target.value; const p = e.target.selectionStart; vClients(R); const i = $('#cliSearch'); i.focus(); i.setSelectionRange(p, p); };
    $$('#cliCard .chip').forEach(b => b.onclick = () => { ui.cliChip = b.dataset.c; vClients(R); });
    $$('#cliTbl th[data-k]').forEach(h => h.onclick = () => { const k = h.dataset.k; ui.cliSort = { k, d: ui.cliSort.k === k ? -ui.cliSort.d : -1 }; vClients(R); });
    $$('#cliTbl tr[data-cli]').forEach(tr => tr.onclick = () => openClient(tr.dataset.cli));
    const top = all.filter(x => x.revenue > 0 || x.cost > 0).sort((a, b) => b.revenue - a.revenue).slice(0, 10);
    Charts.grouped($('#chCli'), top, { label: 'clientName', series: [{ key: 'revenue', color: 'var(--c-rev)' }, { key: 'cost', color: 'var(--c-cost)' }], fmt: brlK, tip: c => `<b>${esc(c.clientName)}</b>Recebido: ${brl(c.revenue)}<br>Custo: ${brl(c.cost)}<br>Margem: ${brl(c.margin)} (${pct(c.marginPct)})` });
    const mm = all.filter(x => x.revenue > 0 || x.cost > 0).sort((a, b) => b.margin - a.margin);
    const pick = mm.length > 12 ? mm.slice(0, 6).concat(mm.slice(-6)) : mm;
    Charts.diverging($('#chCliM'), pick, { label: 'clientName', value: 'margin', fmt: brlK, tip: c => `<b>${esc(c.clientName)}</b>Margem: ${brl(c.margin)} (${pct(c.marginPct)})<br>${HEALTH[c.health][0]}`, onClick: c => openClient(c.clientName) });
  }
  function openClient(name) {
    const st = Store.state, R = ui.R;
    const x = clientRowsUI(R).find(c => c.clientName === name) || { clientName: name, admHours: 0, hours: 0, revenue: 0, cost: 0, margin: 0, marginPct: null, revenuePerHour: null, cases: 0, lawyers: {}, health: 'none', areas: [] };
    const reg = st.cases.filter(c => (c.clientName || '—') === name);
    const per = new Map(R.cases.filter(c => (c.clientName || '—') === name).map(c => [String(c.code), c]));
    const codes = new Set(reg.map(c => String(c.code)));
    const ents = st.entries.filter(e => codes.has(String(e.caseCode)));
    const last = {}; ents.forEach(e => { const k = String(e.caseCode); if (!last[k] || e.date > last[k]) last[k] = e.date; });
    // histórico mensal (todo o período)
    const months = {};
    ents.forEach(e => { const m = e.date.slice(0, 7); (months[m] = months[m] || { m, hours: 0, rev: 0 }).hours += e.hours; });
    reg.forEach(c => (c.receipts || []).forEach(r => { (months[r.competence] = months[r.competence] || { m: r.competence, hours: 0, rev: 0 }).rev += +r.amount || 0; }));
    const hist = Object.values(months).sort((a, b) => (a.m < b.m ? -1 : 1));
    const caseRows = reg.map(c => { const p = per.get(String(c.code)) || { hours: 0, revenue: 0, cost: 0, margin: 0, marginPct: null }; return { c, p, total: (c.receipts || []).reduce((a, r) => a + (+r.amount || 0), 0), last: last[String(c.code)] }; })
      .sort((a, b) => b.p.revenue - a.p.revenue || b.p.hours - a.p.hours || (b.last || '').localeCompare(a.last || ''));
    const lw = Object.entries(x.lawyers).sort((a, b) => b[1] - a[1]), maxH = lw.length ? lw[0][1] : 1;
    openDrawer(`
      <div class="dh"><div style="flex:1"><h2>${esc(name)}</h2><div class="sub">${x.clientCode != null ? 'Cliente ' + esc(x.clientCode) + ' · ' : ''}${reg.length} caso(s) cadastrado(s) · período ${dmy(R.period.from)} a ${dmy(R.period.to)}</div></div>${healthPill(x.health)}${closeX}</div>
      <div class="db">
        <div class="stat-row"><div class="stat"><div class="l">Horas</div><div class="v">${hrs(x.hours)}</div></div><div class="stat"><div class="l">Recebido</div><div class="v">${brl(x.revenue)}</div></div><div class="stat"><div class="l">Custo</div><div class="v">${brl(x.cost)}</div></div><div class="stat"><div class="l">Margem</div><div class="v ${x.margin < 0 ? 'neg' : ''}">${x.revenue ? pct(x.marginPct) : '—'}</div></div></div>
        <div class="stat-row"><div class="stat"><div class="l">Margem (R$)</div><div class="v ${x.margin < 0 ? 'neg' : ''}">${brl(x.margin)}</div></div><div class="stat"><div class="l">Receita por hora</div><div class="v">${brl(x.revenuePerHour)}</div></div><div class="stat"><div class="l">Casos ativos</div><div class="v">${x.cases} / ${reg.length}</div></div><div class="stat"><div class="l">Advogados</div><div class="v">${lw.length}</div></div></div>
        <div class="sec"><h4>Todos os casos do cliente</h4><div class="tbl-wrap"><table class="t" id="cliCases"><thead><tr><th class="l">Caso</th><th class="l">Área</th><th class="l">Tipo</th><th>Horas (período)</th><th>Recebido (período)</th><th>Custo</th><th>Margem %</th><th>Recebido total</th><th>Último lançamento</th></tr></thead><tbody>
          ${caseRows.map(({ c, p, total, last }) => `<tr class="clickable" data-code="${esc(c.code)}"><td class="l wrap" style="min-width:190px"><div class="name">${esc(c.code)} · ${esc(c.title)}</div></td><td class="l wrap">${areasTag(Engine.caseAreas(c))}</td><td class="l">${typeTag(c.hourType)}</td><td>${p.hours ? hnum(p.hours) : '<span class="muted">—</span>'}</td><td>${p.revenue ? brl(p.revenue) : '<span class="muted">—</span>'}</td><td>${p.cost ? brl(p.cost) : '<span class="muted">—</span>'}</td><td>${p.revenue ? pill(p.marginPct, 'margin') : pill(null)}</td><td>${total ? brl(total) : '<span class="muted">—</span>'}</td><td class="muted">${last ? dmy(last) : '—'}</td></tr>`).join('') || '<tr><td class="l muted" colspan="9">Nenhum caso cadastrado.</td></tr>'}
        </tbody></table></div></div>
        ${lw.length ? `<div class="sec"><h4>Advogados no período</h4><div class="tbl-wrap"><table class="t"><tbody>${lw.map(([n, h]) => `<tr><td class="l">${esc(n)}</td><td>${hrs(h)}<span class="minibar"><i style="width:${100 * h / maxH}%;background:var(--c-client)"></i></span></td></tr>`).join('')}</tbody></table></div></div>` : ''}
        ${hist.length ? `<div class="sec"><h4>Histórico mensal (todos os meses)</h4><div class="tbl-wrap"><table class="t"><thead><tr><th class="l">Mês</th><th>Horas lançadas</th><th>Recebido (competência)</th><th>Receita/h</th></tr></thead><tbody>${hist.map(h => `<tr><td class="l">${mlabel(h.m)}</td><td>${hnum(h.hours)}</td><td>${h.rev ? brl(h.rev) : '<span class="muted">—</span>'}</td><td>${brl(h.hours ? h.rev / h.hours : null)}</td></tr>`).join('')}</tbody></table></div></div>` : ''}
      </div>
      <div class="df"><button class="btn" id="cliFilter">Filtrar o sistema por este cliente</button><div class="spacer"></div><button class="btn" data-close>Fechar</button></div>`, d => {
      d.style.width = 'min(980px,100vw)';
      $$('#cliCases tr[data-code]', d).forEach(tr => tr.onclick = () => openCase(tr.dataset.code));
      $('#cliFilter', d).onclick = () => { ui.f.client = [name]; ui.f.caseCode = []; closeDrawer(); go('overview'); };
    });
  }

  // ---------- Casos ----------
  function vCases(R) {
    const caseState = new Map(Store.state.cases.map(c => [String(c.code), c]));
    const unCodes = new Set(R.unallocated.map(u => String(u.caseCode)));
    const all = R.cases.map(c => Object.assign({}, c, { unalloc: unCodes.has(String(c.code)), split: (caseState.get(String(c.code)) || {}).split }));
    const chips = [
      ['all', 'Todos', () => true], ['client', 'Clientes', c => c.hourType !== 'ADM'], ['adm', 'ADM (internos)', c => c.hourType === 'ADM'],
      ['paid', 'Com recebimento', c => c.revenue > 0], ['unpaid', 'Sem recebimento', c => c.hourType !== 'ADM' && !c.revenue],
      ['noarea', 'Área a definir', c => c.hourType !== 'ADM' && (!c.area || c.area === 'A definir')], ['neg', 'Margem negativa', c => c.revenue > 0 && c.margin < 0],
      ['nohours', 'Receita Escritório', c => c.unalloc]
    ];
    const qt = norm(ui.caseSearch).split(/\s+/).filter(Boolean);
    const fn = (chips.find(x => x[0] === ui.caseChip) || chips[0])[2];
    const hit = c => { if (!qt.length) return true; const words = norm(c.code + ' ' + c.title + ' ' + c.clientName + ' ' + c.area + ' ' + Object.keys(c.lawyers).join(' ')).split(/[^a-z0-9]+/); return qt.every(t => words.some(w => w.startsWith(t))); };
    let rows = all.filter(fn).filter(hit);
    const s = ui.caseSort;
    rows.sort((a, b) => { const x = a[s.k], y = b[s.k]; return (typeof x === 'string' ? x.localeCompare(y) : (x || 0) - (y || 0)) * s.d; });
    const th = (k, t, cls) => `<th class="${cls || ''}" data-k="${k}">${t}${s.k === k ? (s.d > 0 ? ' ↑' : ' ↓') : ''}</th>`;
    $('#view').innerHTML = `
      <div class="card" id="casesCard">
        <div class="toolbar">
          <div class="search">${svgIcon('<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>')}<input class="inp" id="cSearch" placeholder="Buscar caso, cliente ou advogado" value="${esc(ui.caseSearch)}"></div>
          <div class="chips">${chips.map(([id, t, f]) => `<button class="chip ${ui.caseChip === id ? 'on' : ''}" data-c="${id}">${t}<span class="n">${all.filter(f).length}</span></button>`).join('')}</div>
          <div class="spacer"></div><button class="btn" id="newCase">+ Novo caso</button>
        </div>
        ${rows.length ? `<div class="tbl-wrap"><table class="t" id="casesTbl"><thead><tr>${th('code', 'Caso', 'l')}${th('clientName', 'Cliente', 'l')}${th('area', 'Área', 'l')}${th('hourType', 'Tipo de horas', 'l')}${th('hours', 'Horas')}<th class="l">Advogados</th>${th('revenue', 'Recebido')}${th('cost', 'Custo')}${th('margin', 'Margem')}${th('marginPct', 'Margem %')}</tr></thead>
        <tbody>${rows.map(c => `<tr class="clickable" data-code="${esc(c.code)}"><td class="l" style="white-space:normal;min-width:220px"><div class="name">${esc(c.code)} · ${esc(c.title)}</div>${c.unalloc ? '<div style="font-size:11.5px;color:var(--c-office)">Receita Escritório (sem advogado)</div>' : c.split ? '<div style="font-size:11.5px;color:var(--text-3)">Rateio manual</div>' : ''}</td><td class="l" style="white-space:normal;min-width:160px">${esc(c.clientName)}</td><td class="l wrap">${areasTag(c.areas)}</td><td class="l">${typeTag(c.hourType)}</td><td>${hnum(c.hours)}</td><td class="l"><span class="avs">${Object.keys(c.lawyers).slice(0, 5).map(n => `<span class="av" title="${esc(n)} · ${hrs(c.lawyers[n])}" style="background:${avColor(n)}">${esc(initials(n))}</span>`).join('')}</span></td><td>${c.revenue ? brl(c.revenue) : '<span class="muted">—</span>'}</td><td>${brl(c.cost)}</td><td>${c.revenue ? money(c.margin) : '<span class="muted">—</span>'}</td><td>${c.revenue ? pill(c.marginPct, 'margin') : pill(null)}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">Nenhum caso encontrado com esses critérios.</div>'}
      </div>
      <div class="note">O <b>caso</b> é o centro do sistema: nele ficam vinculadas as horas lançadas, o cliente, a área, os advogados e os valores pagos. Clique em um caso para editar área, tipo de horas (cliente ou ADM), recebimentos e regra de rateio.</div>`;
    $('#cSearch').oninput = e => { ui.caseSearch = e.target.value; const p = e.target.selectionStart; vCases(R); const i = $('#cSearch'); i.focus(); i.setSelectionRange(p, p); };
    $$('#casesCard .chip').forEach(b => b.onclick = () => { ui.caseChip = b.dataset.c; vCases(R); });
    $$('#casesTbl th[data-k]').forEach(h => h.onclick = () => { const k = h.dataset.k; ui.caseSort = { k, d: ui.caseSort.k === k ? -ui.caseSort.d : -1 }; vCases(R); });
    $$('#casesTbl tr[data-code]').forEach(tr => tr.onclick = () => openCase(tr.dataset.code));
    $('#newCase').onclick = () => openCase(null);
  }

  // ---------- drawer ----------
  function openDrawer(html, onReady) {
    clearTimeout(closeDrawer.t); const d = $('#drawer'); d.style.width = ''; d.innerHTML = html; d.classList.add('on'); d.setAttribute('aria-hidden', 'false'); $('#scrim').classList.add('on');
    $$('[data-close]', d).forEach(b => b.onclick = closeDrawer);
    onReady && onReady(d);
  }
  function closeDrawer() { const dr = $('#drawer'); clearTimeout(closeDrawer.t); closeDrawer.t = setTimeout(() => { if (!dr.classList.contains('on')) dr.innerHTML = ''; }, 260); $('#drawer').classList.remove('on'); $('#drawer').setAttribute('aria-hidden', 'true'); $('#scrim').classList.remove('on'); }
  $('#scrim').onclick = closeDrawer;
  addEventListener('keydown', e => { if (e.key === 'Escape') closeDrawer(); });
  const closeX = `<button class="btn ghost icon-btn" data-close aria-label="Fechar">${svgIcon('<path d="M6 6l12 12M18 6L6 18"/>')}</button>`;
  const allAreas = () => [...new Set([...Store.state.lawyers.map(l => l.area), ...Store.state.cases.flatMap(c => Engine.caseAreas(c)), 'Contencioso', 'Societário', 'Tributário', 'Administrativo'].filter(a => a && a !== 'A definir'))].sort();

  function openCase(code) {
    const st = Store.state, isNew = code == null;
    const c = isNew ? { code: '', title: '', clientCode: null, clientName: '', area: 'A definir', hourType: 'CLIENTE', receipts: [], split: null, notes: '' } : clone(st.cases.find(x => String(x.code) === String(code)));
    if (!c) return;
    const R = ui.R.cases.find(x => String(x.code) === String(code)) || { hours: 0, revenue: 0, cost: 0, margin: 0, lawyers: {} };
    const entries = isNew ? [] : st.entries.filter(e => String(e.caseCode) === String(code)).sort((a, b) => (a.date < b.date ? 1 : -1));
    const hoursAll = {}; entries.forEach(e => hoursAll[e.lawyer] = (hoursAll[e.lawyer] || 0) + e.hours);
    let caseAreasLocal = Engine.caseAreas(c);
    let receipts = c.receipts.map(r => Object.assign({}, r));
    let splitOn = !!(c.split && Object.keys(c.split).length);
    let split = Object.assign({}, c.split || {});
    const months = [...new Set(entries.map(e => e.date.slice(0, 7)))];
    const recRow = (r, i) => `<div class="rec" data-i="${i}"><input class="inp" type="month" data-f="competence" value="${esc(r.competence)}" title="Competência (mês das horas)"><input class="inp" type="date" data-f="paidOn" value="${esc(r.paidOn || '')}" title="Data do pagamento"><input class="inp" type="number" step="0.01" min="0" data-f="amount" value="${r.amount}" placeholder="Valor R$"><input class="inp" data-f="note" value="${esc(r.note || '')}" placeholder="Observação"><label class="recoff" title="Receita Escritório: este pagamento não vai para nenhum advogado"><input type="checkbox" data-f="office" ${r.office ? 'checked' : ''}> Escritório</label><button class="btn ghost icon-btn danger" data-del="${i}" title="Remover">${svgIcon('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>')}</button></div>`;
    const splitRows = () => {
      const names = [...new Set([...Object.keys(hoursAll), ...Object.keys(split)])];
      const tot = Object.values(split).reduce((a, b) => a + (+b || 0), 0);
      return `<div class="tbl-wrap"><table class="t"><thead><tr><th class="l">Advogado</th><th>Horas (total)</th><th>Participação %</th></tr></thead><tbody>${names.map(n => `<tr><td class="l">${esc(n)}</td><td>${hnum(hoursAll[n] || 0)}</td><td><input class="inp" type="number" min="0" max="100" step="0.1" style="width:90px;text-align:right" data-split="${esc(n)}" value="${split[n] != null ? split[n] : ''}"></td></tr>`).join('')}</tbody><tfoot><tr><td class="l">Total</td><td></td><td class="${Math.abs(tot - 100) > .05 && tot ? 'neg' : ''}">${nf(1).format(tot)}%</td></tr></tfoot></table></div>
        <div style="display:flex;gap:8px;margin-top:8px"><select class="inp" id="addSplitL" style="flex:1"><option value="">Adicionar advogado ao rateio…</option>${st.lawyers.filter(l => !names.includes(l.name)).map(l => `<option>${esc(l.name)}</option>`).join('')}</select><button class="btn" id="fillHours" type="button">Preencher pelas horas</button></div>`;
    };
    openDrawer(`
      <div class="dh"><div style="flex:1"><h2>${isNew ? 'Novo caso' : esc(c.code) + ' · ' + esc(c.title)}</h2><div class="sub">${isNew ? 'Cadastre um caso que ainda não apareceu no Time Sheet' : esc(c.clientName) + (c.clientCode != null ? ' · cliente ' + esc(c.clientCode) : '')}</div></div>${closeX}</div>
      <div class="db">
        ${isNew ? '' : `<div class="stat-row"><div class="stat"><div class="l">Horas no período</div><div class="v">${hrs(R.hours)}</div></div><div class="stat"><div class="l">Recebido</div><div class="v">${brl(R.revenue)}</div></div><div class="stat"><div class="l">Custo</div><div class="v">${brl(R.cost)}</div></div><div class="stat"><div class="l">Margem</div><div class="v ${R.margin < 0 ? 'neg' : ''}">${R.revenue ? pct(R.marginPct) : '—'}</div></div></div>`}
        <div class="sec"><h4>Classificação</h4><div class="form">
          ${isNew ? `<div class="fld"><label>Código do caso</label><input class="inp" id="cCode" type="number" required></div><div class="fld"><label>Título</label><input class="inp" id="cTitle"></div>` : ''}
          <div class="fld full"><label>Cliente</label><input class="inp" id="cCliName" list="dlClients" value="${esc(c.clientName || '')}" placeholder="Escolha um cliente cadastrado ou digite um novo"><datalist id="dlClients">${[...new Set(st.cases.filter(x => x.clientCode != null).map(x => x.clientName))].sort((a, b) => a.localeCompare(b)).map(n => `<option value="${esc(n)}">`).join('')}</datalist></div>
          <div class="fld"><label>Áreas do caso</label><div id="cAreaBox"></div></div>
          <div class="fld"><label>Tipo de horas</label><div class="toggle" id="cType"><button type="button" data-t="CLIENTE" class="${c.hourType !== 'ADM' ? 'on' : ''}">Horas de clientes</button><button type="button" data-t="ADM" class="${c.hourType === 'ADM' ? 'on' : ''}">Horas ADM</button></div></div>
        </div></div>
        <div class="sec"><h4>Valores recebidos</h4>
          <div class="rec" style="font-size:11.5px;color:var(--text-3);margin-bottom:4px"><span>Competência</span><span>Pago em</span><span>Valor (R$)</span><span>Observação</span><span>Sem advogado</span><span></span></div>
          <div id="recs">${receipts.map(recRow).join('')}</div>
          <button class="btn" id="addRec" type="button">+ Adicionar recebimento</button>
          <div class="note" style="margin-top:10px">A <b>competência</b> é o mês das horas a que o pagamento se refere (ex.: pago em maio pelas horas de abril). O valor é rateado entre os advogados pelas horas lançadas no caso naquele mês.</div>
        </div>
        <div class="sec"><h4>Regra de rateio do faturamento</h4>
          <div class="toggle" id="splitMode"><button type="button" data-s="0" class="${!splitOn ? 'on' : ''}">Proporcional às horas</button><button type="button" data-s="1" class="${splitOn ? 'on' : ''}">Manual (%)</button></div>
          <div id="splitBox" style="margin-top:10px;${splitOn ? '' : 'display:none'}">${splitRows()}</div>
        </div>
        ${isNew ? '' : `<div class="sec"><h4>Horas por advogado (todo o histórico)</h4>${Object.keys(hoursAll).length ? `<div class="tbl-wrap"><table class="t"><tbody>${Object.entries(hoursAll).sort((a, b) => b[1] - a[1]).map(([n, h]) => `<tr><td class="l">${esc(n)}</td><td>${hrs(h)}<span class="minibar"><i style="width:${100 * h / Math.max(...Object.values(hoursAll))}%;background:var(--c-client)"></i></span></td></tr>`).join('')}</tbody></table></div>` : '<div class="muted">Sem horas lançadas.</div>'}</div>
        <div class="sec"><h4>Lançamentos (${entries.length})</h4><div class="entries"><table class="t"><tbody>${entries.map(e => `<tr><td class="l muted" style="width:84px">${dmy(e.date)}</td><td class="l" style="width:130px">${esc(firstLast(e.lawyer))}</td><td style="width:60px">${hnum(e.hours)}h</td><td class="l" style="font-size:12.5px;color:var(--text-2)">${esc(e.note)}</td></tr>`).join('')}</tbody></table></div></div>`}
        <div class="sec"><h4>Observações</h4><textarea class="inp" id="cNotes" style="width:100%" placeholder="Histórico, particularidades do contrato…">${esc(c.notes || '')}</textarea></div>
      </div>
      <div class="df"><button class="btn" data-close>Cancelar</button><button class="btn primary" id="saveCase">Salvar caso</button></div>`, d => {
      const drawAreas = () => { $('#cAreaBox', d).innerHTML = areaPicker('drawer', caseAreasLocal); bindAreaPicker(d, 'drawer', () => caseAreasLocal, list => { caseAreasLocal = list; drawAreas(); }); };
      drawAreas();
      const readRecs = () => { $$('.rec[data-i]', d).forEach(row => { const r = receipts[+row.dataset.i]; $$('[data-f]', row).forEach(inp => { if (inp.dataset.f === 'office') { if (inp.checked) r.office = true; else delete r.office; } else r[inp.dataset.f] = inp.dataset.f === 'amount' ? parseFloat(inp.value) || 0 : inp.value; }); }); };
      const drawRecs = () => { $('#recs', d).innerHTML = receipts.map(recRow).join(''); $$('[data-del]', d).forEach(b => b.onclick = () => { readRecs(); receipts.splice(+b.dataset.del, 1); drawRecs(); }); };
      drawRecs();
      $('#addRec', d).onclick = () => { readRecs(); receipts.push({ id: 'r' + Date.now(), competence: months[months.length - 1] || (ui.f.from || '').slice(0, 7), paidOn: '', amount: 0, note: '' }); drawRecs(); };
      $$('#cType button', d).forEach(b => b.onclick = () => { $$('#cType button', d).forEach(x => x.classList.toggle('on', x === b)); });
      const readSplit = () => $$('[data-split]', d).forEach(i => { if (i.value === '') delete split[i.dataset.split]; else split[i.dataset.split] = parseFloat(i.value) || 0; });
      const drawSplit = () => {
        $('#splitBox', d).innerHTML = splitRows();
        $$('[data-split]', d).forEach(i => i.onchange = () => { readSplit(); drawSplit(); });
        $('#addSplitL', d).onchange = e => { if (e.target.value) { readSplit(); split[e.target.value] = 0; drawSplit(); } };
        $('#fillHours', d).onclick = () => { const t = Object.values(hoursAll).reduce((a, b) => a + b, 0) || 1; split = {}; Object.entries(hoursAll).forEach(([n, h]) => split[n] = Math.round(1000 * h / t) / 10); drawSplit(); };
      };
      drawSplit();
      $$('#splitMode button', d).forEach(b => b.onclick = () => { splitOn = b.dataset.s === '1'; $$('#splitMode button', d).forEach(x => x.classList.toggle('on', x === b)); $('#splitBox', d).style.display = splitOn ? '' : 'none'; });
      $('#saveCase', d).onclick = async () => {
        readRecs(); readSplit();
        if (isNew) {
          const cc = parseInt($('#cCode', d).value, 10);
          if (!cc) { toast('Informe o código do caso'); return; }
          if (st.cases.some(x => x.code === cc)) { toast('Já existe um caso com esse código'); return; }
          c.code = cc; c.title = $('#cTitle', d).value.trim() || 'Caso ' + cc;
        }
        const cn = $('#cCliName', d).value.trim();
        if (cn !== (c.clientName || '')) { const known = st.cases.find(x => x.clientName === cn && x.clientCode != null); c.clientName = cn; c.clientCode = known ? known.clientCode : null; }
        c.areas = caseAreasLocal.slice(); c.area = c.areas[0] || 'A definir';
        c.hourType = $('#cType button.on', d).dataset.t;
        c.receipts = receipts.filter(r => r.amount > 0 && r.competence);
        const sp = {}; Object.entries(split).forEach(([k, v]) => { if (v > 0) sp[k] = v; });
        c.split = splitOn && Object.keys(sp).length ? sp : null;
        c.notes = $('#cNotes', d).value;
        try { await Store.saveCase(c); closeDrawer(); toast('Caso ' + c.code + ' salvo'); renderNav(); refresh(); } catch (e) { toast('Erro ao salvar: ' + e.message); }
      };
    });
  }

  // ---------- Consolidação (importação → revisão → calcular) ----------
  const splitSum = d => d.split && Object.keys(d.split).length ? Object.values(d.split).reduce((a, b) => a + (+b || 0), 0) : null;
  // o rateio manual tem de fechar exatamente o valor recebido (tolerância de meio centavo)
  const splitOff = (sum, value) => value > 0 && Math.abs(value * (sum - 100) / 100) >= 0.005;
  const splitBad = d => { const t = splitSum(d); return t != null && splitOff(t, recSum(d)); };
  const consComplete = d => d.include === false || (!splitBad(d) && (d.hourType === 'ADM' || d.hourType === 'ADM' || (Engine.caseAreas(d).length > 0 && !d.areaSuggested)));
  let consSaveT;
  async function reopenCons(id) {
    if (Store.state.staging) { toast(Store.state.staging.reopenOf ? 'Já existe uma consolidação em revisão. Recalcule ou descarte antes de abrir outra.' : 'Há uma importação aguardando cálculo. Calcule ou descarte antes de revisar outra consolidação.'); go('consolidation'); return; }
    try { await Store.reopenStaging(id); ui.consChip = 'all'; ui.consSearch = ''; ui.consSel = new Set(); ui.consOpen = new Set(); toast('Consolidação reaberta para revisão'); renderNav(); go('consolidation'); }
    catch (e) { toast('Erro ao reabrir: ' + e.message); }
  }
  function consSave() { clearTimeout(consSaveT); consSaveT = setTimeout(() => Store.saveStaging().catch(e => toast('Erro ao salvar rascunho: ' + e.message)), 400); }
  function vConsolidation() {
    const st = Store.state.staging;
    if (!st) {
      const H = Store.state.importHistory || [];
      $('#view').innerHTML = `
        ${card('cNoStg', 'Nenhuma importação aguardando consolidação', '', `
          <div class="drop" id="drop">${svgIcon('<path d="M12 16V4"/><path d="M7 9l5-5 5 5"/><path d="M4 16v4h16v-4"/>')}<div style="font-weight:600;margin-top:8px">Arraste a planilha do Time Sheet (.xlsx) para iniciar</div><div class="muted" style="font-size:13px">ou clique para selecionar</div></div>
          <div id="impResult" style="margin-top:12px"></div>
          <div class="steps" style="margin-top:14px"><span><i>1</i>Importar a planilha</span><span><i>2</i>Informar área, tipo de horas e valores recebidos por caso</span><span><i>3</i>Calcular e atualizar o sistema</span></div><div class="muted" style="font-size:12.5px;margin-top:10px">Regras de consolidação, calendário de horas e valores fixos dos advogados ficam em <a href="#settings" id="goSet">Configurações</a>.</div>`)}

        ${card('cHist', 'Histórico de cálculos', '', H.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th class="l">Arquivo</th><th class="l">Período</th><th>Competência</th><th>Lançamentos</th><th>Novos</th><th>Casos</th><th>Calculado em</th><th></th></tr></thead><tbody>${H.map(h => `<tr><td class="l">${esc(h.fileName)}</td><td class="l">${dmy(h.from)} a ${dmy(h.to)}</td><td>${mlabel(h.competence)}</td><td>${h.rows}</td><td>${h.added}</td><td>${h.cases}</td><td>${new Date(h.appliedAt).toLocaleString('pt-BR')}</td><td><button class="btn" data-reopen="${esc(h.id)}" title="Reabrir esta consolidação para editar e revisar. O sistema só muda quando você recalcular.">${svgIcon('<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4z"/>')}Editar e revisar</button></td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">Os cálculos feitos a partir das importações aparecerão aqui.</div>')}`;
      $$('[data-reopen]').forEach(b => b.onclick = () => reopenCons(b.dataset.reopen));
      bindDrop(); if ($('#goSet')) $('#goSet').onclick = e => { e.preventDefault(); ui.setTab = 'rules'; go('settings'); };
      return;
    }
    const lawyersByCase = {}, hoursByCase = {};
    st.entries.forEach(e => { const k = String(e.caseCode); (lawyersByCase[k] = lawyersByCase[k] || {})[e.lawyer] = (lawyersByCase[k][e.lawyer] || 0) + e.hours; hoursByCase[k] = (hoursByCase[k] || 0) + e.hours; });
    const kw = (Store.state.settings.excludeKeyword || '').toLowerCase();
    const totalH = st.entries.filter(e => !(kw && (e.note || '').toLowerCase().includes(kw))).reduce((a, e) => a + e.hours, 0);
    const all = Object.values(st.cases).map(d => { const L = Engine.stagingLines(Store.state, st, d).filter(l => !l.removed && (l.hours > 0 || (d.split && d.split[l.name] != null))); const lw = {}; L.forEach(l => lw[l.name] = l.hours); return Object.assign({}, d, { hours: L.reduce((a, l) => a + l.hours, 0), lawyers: lw, office: !L.length && !(d.split && Object.keys(d.split).length) }); });
    ui.consOpen = ui.consOpen || new Set();
    const chips = [
      ['all', 'Todos', () => true], ['pend', 'Pendentes', d => !consComplete(d)], ['off', 'Não considerados', d => d.include === false], ['new', 'Casos novos', d => d.isNew], ['client', 'Clientes', d => d.hourType !== 'ADM'], ['adm', 'ADM', d => d.hourType === 'ADM'], ['paid', 'Com valor recebido', d => recSum(d) > 0]
    ];
    ui.consChip = ui.consChip || 'all'; ui.consSearch = ui.consSearch || '';
    const qt = norm(ui.consSearch).split(/\s+/).filter(Boolean);
    const fn = (chips.find(x => x[0] === ui.consChip) || chips[0])[2];
    const rows = all.filter(fn).filter(d => { if (!qt.length) return true; const w = norm(d.code + ' ' + d.title + ' ' + d.clientName + ' ' + Object.keys(d.lawyers).join(' ')).split(/[^a-z0-9]+/); return qt.every(t => w.some(x => x.startsWith(t))); })
      .sort((a, b) => (consComplete(a) - consComplete(b)) || b.hours - a.hours);
    const pend = all.filter(d => !consComplete(d)).length, recTotal = all.filter(d => d.include !== false).reduce((a, d) => a + recSum(d), 0);
    const offN = all.filter(d => d.include === false).length;
    ui.consSel = ui.consSel || new Set();
    for (const k of [...ui.consSel]) if (!st.cases[k]) ui.consSel.delete(k);
    const selN = ui.consSel.size, allSel = rows.length > 0 && rows.every(d => ui.consSel.has(String(d.code)));
    const areas = allAreas();
    const find = code => st.cases[String(code)];
    const areaSel = d => areaPicker('c' + d.code, Engine.caseAreas(d), { disabled: d.hourType === 'ADM', warn: d.areaSuggested && d.hourType !== 'ADM' });
    const calcLbl = st.reopenOf ? 'Recalcular e atualizar o sistema' : 'Calcular e atualizar o sistema', discLbl = st.reopenOf ? 'Descartar alterações' : 'Descartar importação';
    const recCell = d => `<span style="display:inline-flex;gap:4px;align-items:center"><input class="inp cons-money" type="number" min="0" step="0.01" data-amt="${esc(d.code)}" value="${Math.round(recSum(d) * 100) / 100 || ''}" placeholder="R$ 0,00" title="${(d.receipts || []).length > 1 ? d.receipts.length + ' pagamentos — alterar aqui substitui pelo valor total; use + para detalhar' : 'Valor cheio recebido do caso na competência'}">${(d.receipts || []).length > 1 ? `<span class="muted" style="font-size:11.5px">(${d.receipts.length})</span>` : ''}${splitBad(d) ? `<span class="tag miss" title="O rateio manual precisa somar 100%">rateio ${nf(2).format(splitSum(d))}%</span>` : ''}<button class="btn ghost icon-btn" data-recs="${esc(d.code)}" title="Detalhar pagamentos">${svgIcon('<path d="M12 5v14M5 12h14"/>')}</button></span>`;
    $('#view').innerHTML = `
      <div class="card"><div class="card-b" style="padding-top:16px">
        <div style="display:flex;gap:16px;align-items:flex-start;flex-wrap:wrap">
          <div style="flex:1;min-width:260px"><div style="font-weight:650;font-size:15px">${esc(st.fileName)}</div>
            <div class="muted" style="font-size:12.5px">Importado em ${new Date(st.importedAt).toLocaleString('pt-BR')} · lançamentos de ${dmy(st.from)} a ${dmy(st.to)}</div>
            ${st.reopenOf ? `<div class="note warn" style="margin-top:10px"><b>Revisando consolidação já calculada</b>${st.appliedAt ? ' em ' + new Date(st.appliedAt).toLocaleString('pt-BR') : ''}. O sistema continua com os valores atuais até você clicar em <b>Recalcular e atualizar o sistema</b>. Para sair sem mudar nada, use <b>Descartar alterações</b>.</div>` : ''}
            <div class="steps" style="margin-top:10px"><span class="ok"><i>✓</i>${st.reopenOf ? 'Consolidação reaberta' : 'Planilha importada'}</span><span class="${pend ? '' : 'ok'}"><i>${pend ? '2' : '✓'}</i>Área, tipo de horas e recebimentos</span><span><i>3</i>Calcular</span></div></div>
          ${st.reopenOf ? '' : '<div class="f"><label>&nbsp;</label><button class="btn" id="consNewFile" title="Substituir esta consolidação por outra planilha">Importar outra planilha</button></div>'}
          <div class="f"><label>Competência dos recebimentos</label><input type="month" class="inp" id="consComp" value="${esc(st.competence)}"><span class="muted" style="font-size:11.5px;margin-top:2px">mês das horas a que os pagamentos se referem</span></div>
        </div>
        <div class="kpis" style="margin-top:14px">
          ${kpi('Lançamentos', nf(0).format(st.summary.rows), `${st.summary.added} novos · ${st.summary.updated} já existentes`)}
          ${kpi('Horas consideradas', hrs(all.filter(d => d.include !== false).reduce((x, d) => x + d.hours, 0)), `${new Set(all.filter(d => d.include !== false).flatMap(d => Object.keys(d.lawyers))).size} advogados${offN ? ' · ' + offN + ' caso(s) fora' : ''}`)}
          ${kpi('Casos', all.length, `${st.summary.newCases.length} novo(s)`)}
          ${kpi('Pendentes', `<span class="${pend ? 'neg' : 'pos'}">${pend}</span>`, pend ? 'casos sem área confirmada' : 'tudo pronto para calcular')}
          ${kpi('Valores recebidos', brl(recTotal), 'informados nesta consolidação')}
        </div>
        ${Engine.monthsIn(st.from, st.to).map(m => { const c = Engine.calendarMonth(Store.state, m); return `<div class="note ${c.reviewed ? '' : 'warn'}" style="margin-top:12px;display:flex;gap:10px;align-items:center;flex-wrap:wrap"><span><b>Calendário de horas · ${mlabel(m)}:</b> ${nf(1).format(c.days)} dias úteis × ${nf(1).format(c.dailyHours)} h = <b>${hnum(c.potential)} h</b> por advogado${c.holidays.filter(h => h.weekday && !h.removed).length ? ' · feriados: ' + c.holidays.filter(h => h.weekday && !h.removed).map(h => dmy(h.date).slice(0, 5)).join(', ') : ''}</span>${c.reviewed ? '<span class="pill good">Revisado</span>' : '<span class="pill warn">A revisar</span>'}<button class="btn" data-calchk="${m}" style="margin-left:auto">Conferir</button></div>`; }).join('')}
        ${st.summary.newLawyers.length ? `<div class="note warn" style="margin-top:12px">Advogado(s) novo(s) na planilha: <b>${esc(st.summary.newLawyers.join(', '))}</b>. Depois de calcular, cadastre área e custo fixo em <a href="#lawyers" id="goLaw" style="color:inherit;font-weight:600">Advogados</a>.</div>` : ''}
      </div></div>
      <div class="card" id="consCard">
        <div class="toolbar">
          <div class="search">${svgIcon('<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>')}<input class="inp" id="consSearch" placeholder="Buscar caso, cliente ou advogado" value="${esc(ui.consSearch)}"></div>
          <div class="chips">${chips.map(([id, t, f]) => `<button class="chip ${ui.consChip === id ? 'on' : ''}" data-c="${id}">${t}<span class="n">${all.filter(f).length}</span></button>`).join('')}</div>
          <div class="spacer"></div><button class="btn" id="consAdd">+ Recebimento de caso sem horas</button>
        </div>
        ${selN ? `<div class="toolbar" style="background:var(--surface-2)"><b>${selN} linha(s) selecionada(s)</b><button class="btn" id="selYes">Considerar: SIM</button><button class="btn" id="selNo">Considerar: NÃO</button><button class="btn danger" id="selDel">Excluir da consolidação</button><button class="btn ghost" id="selClear">Limpar seleção</button></div>` : ''}
        <datalist id="dlConsAreas">${areas.filter(a => a !== 'Administrativo').map(a => `<option value="${esc(a)}">`).join('')}</datalist>
        ${rows.length ? `<div class="tbl-wrap"><table class="t" id="consTbl"><thead><tr><th class="l" style="width:34px"><input type="checkbox" id="selAll" title="Selecionar todas as linhas visíveis" ${allSel ? 'checked' : ''}></th><th class="l">Caso</th><th class="l">Considerar no dashboard</th><th class="l">Advogados</th><th>Horas</th><th class="l">Tipo de horas</th><th class="l">Área</th><th>Valor recebido (${mlabel(st.competence)})</th><th></th></tr></thead><tbody>
          ${rows.map(d => `<tr class="${d.include === false ? 'rowoff' : consComplete(d) ? 'rowdone' : 'rowpend'}" data-code="${esc(d.code)}">
            <td class="l"><input type="checkbox" data-sel="${esc(d.code)}" ${ui.consSel.has(String(d.code)) ? 'checked' : ''}></td>
            <td class="l wrap" style="min-width:230px"><div class="name">${esc(d.code)} · ${esc(d.title)} ${d.isNew ? '<span class="tag cli" style="margin-left:4px">novo</span>' : ''}</div><div class="muted" style="font-size:12px">${esc(d.clientName)}</div>${d.office && recSum(d) > 0 ? '<span class="tag office" style="margin-top:4px" title="Sem advogados com horas: o valor não vai para nenhum advogado">Receita Escritório</span>' : ''}</td>
            <td class="l"><div class="seg sm" data-inc="${esc(d.code)}"><button type="button" data-v="1" class="${d.include !== false ? 'on' : ''}">SIM</button><button type="button" data-v="0" class="${d.include === false ? 'on off' : ''}">NÃO</button></div></td>
            <td class="l"><button class="btn ghost" data-open="${esc(d.code)}" title="Incluir/remover advogados, ajustar horas e ver o rateio" style="padding:0 6px"><span class="avs">${Object.entries(d.lawyers).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([n, h]) => `<span class="av" title="${esc(n)} · ${hrs(h)}" style="background:${avColor(n)}">${esc(initials(n))}</span>`).join('')}</span><span style="margin-left:6px;font-size:12.5px">${Object.keys(d.lawyers).length || 'Nenhum'} ${ui.consOpen.has(String(d.code)) ? '▴' : '▾'}</span></button></td>
            <td><b>${hnum(d.hours)}</b></td>
            <td class="l"><div class="seg sm" data-type="${esc(d.code)}"><button type="button" data-t="CLIENTE" class="${d.hourType !== 'ADM' ? 'on' : ''}">Cliente</button><button type="button" data-t="ADM" class="${d.hourType === 'ADM' ? 'on' : ''}">ADM</button></div></td>
            <td class="l">${areaSel(d)}</td>
            <td>${recCell(d)}</td>
            <td><button class="btn ghost icon-btn danger" data-rmrow="${esc(d.code)}" title="Excluir esta linha da consolidação">${svgIcon('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>')}</button></td></tr>${ui.consOpen.has(String(d.code)) ? `<tr class="detail" data-detail="${esc(d.code)}"><td colspan="9" style="background:var(--surface-2);white-space:normal;padding:12px 16px">${consDetail(st, find(d.code))}</td></tr>` : ''}`).join('')}
        </tbody></table></div>` : '<div class="empty">Nenhum caso com esses critérios.</div>'}
      </div>
      <div class="cbar">
        <div class="meta"><span>Casos: <b>${all.length}</b></span><span>Pendentes: <b class="${pend ? 'neg' : ''}">${pend}</b></span><span>Recebido informado: <b>${brl(recTotal)}</b></span>${offN ? `<span>Não considerados: <b>${offN}</b></span>` : ''}<span class="muted">Rascunho salvo automaticamente</span></div>
        <div class="cbar-mid"><button class="btn danger" id="consDiscard">${st.reopenOf ? 'Descartar alterações' : 'Descartar importação'}</button></div>
        <div class="cbar-end"><button class="btn primary" id="consCalc">${svgIcon('<path d="M5 12l5 5L20 7"/>')}${calcLbl}</button></div>
      </div>`;
    $$('[data-calchk]').forEach(b => b.onclick = () => openCalMonth(b.dataset.calchk, () => vConsolidation()));
    if ($('#consNewFile')) $('#consNewFile').onclick = () => { const fi = $('#fileInput'); fi.onchange = () => { if (fi.files[0]) doImport(fi.files[0]); fi.value = ''; }; fi.click(); };
    $('#consComp').onchange = e => { if (!e.target.value) return; st.competence = e.target.value; consSave(); vConsolidation(); };
    if ($('#goLaw')) $('#goLaw').onclick = e => { e.preventDefault(); go('lawyers'); };
    $('#consSearch').oninput = e => { ui.consSearch = e.target.value; const p = e.target.selectionStart; vConsolidation(); const i = $('#consSearch'); i.focus(); i.setSelectionRange(p, p); };
    $$('#consCard .chip').forEach(b => b.onclick = () => { ui.consChip = b.dataset.c; vConsolidation(); });
    $$('#consTbl [data-type] button').forEach(b => b.onclick = () => {
      const d = find(b.parentElement.dataset.type); d.hourType = b.dataset.t;
      if (d.hourType === 'ADM') { d.area = 'Administrativo'; d.areas = ['Administrativo']; d.areaSuggested = false; } else if (Engine.caseAreas(d).includes('Administrativo')) { d.areas = Engine.caseAreas(d).filter(a => a !== 'Administrativo'); d.area = d.areas[0] || 'A definir'; }
      consSave(); vConsolidation();
    });
    rows.forEach(r => bindAreaPicker($('#consTbl') || document, 'c' + r.code, () => Engine.caseAreas(find(r.code)), list => { const d = find(r.code); d.areas = list; d.area = list[0] || 'A definir'; d.areaSuggested = false; consSave(); vConsolidation(); }));
    $$('#consTbl [data-area]').forEach(i => i.onchange = () => { const d = find(i.dataset.area); d.area = i.value.trim() || 'A definir'; d.areaSuggested = false; consSave(); const tr = i.closest('tr'); tr.className = consComplete(d) ? 'rowdone' : 'rowpend'; i.style.cssText = ''; updateBar(); });
    $$('#consTbl [data-amt]').forEach(i => i.onchange = () => {
      const d = find(i.dataset.amt), v = parseFloat(i.value) || 0;
      const r0 = (d.receipts || [])[0];
      d.receipts = v > 0 ? [Object.assign({ id: '', paidOn: '', note: '' }, r0 || {}, { amount: v, competence: st.competence })] : [];
      consSave(); updateBar(); refreshDetail(d.code);
    });
    $$('#consTbl [data-recs]').forEach(b => b.onclick = () => openConsReceipts(b.dataset.recs));
    $$('#consTbl [data-inc] button').forEach(b => b.onclick = () => { find(b.parentElement.dataset.inc).include = b.dataset.v === '1'; consSave(); vConsolidation(); });
    $$('#consTbl [data-sel]').forEach(c => c.onchange = () => { c.checked ? ui.consSel.add(c.dataset.sel) : ui.consSel.delete(c.dataset.sel); vConsolidation(); });
    if ($('#selAll')) $('#selAll').onchange = e => { rows.forEach(d => e.target.checked ? ui.consSel.add(String(d.code)) : ui.consSel.delete(String(d.code))); vConsolidation(); };
    const setInc = v => { ui.consSel.forEach(k => { if (st.cases[k]) st.cases[k].include = v; }); consSave(); vConsolidation(); };
    if ($('#selYes')) $('#selYes').onclick = () => setInc(true);
    if ($('#selNo')) $('#selNo').onclick = () => setInc(false);
    if ($('#selClear')) $('#selClear').onclick = () => { ui.consSel.clear(); vConsolidation(); };
    const removeRows = async codes => { Engine.removeStagingCases(Store.state, codes); codes.forEach(k => { ui.consSel.delete(String(k)); ui.consOpen.delete(String(k)); }); clearTimeout(consSaveT); await Store.saveStaging(); toast(codes.length + ' linha(s) excluída(s) da consolidação'); vConsolidation(); };
    if ($('#selDel')) $('#selDel').onclick = () => armed($('#selDel'), `Excluir ${selN} linha(s)? Clique de novo`, () => removeRows([...ui.consSel]));
    $$('#consTbl [data-rmrow]').forEach(b => b.onclick = () => armed(b, 'Excluir?', () => removeRows([b.dataset.rmrow])));
    $$('#consTbl [data-open]').forEach(b => b.onclick = () => { const k = b.dataset.open; ui.consOpen.has(k) ? ui.consOpen.delete(k) : ui.consOpen.add(k); vConsolidation(); });
    $$('#consTbl [data-detail]').forEach(tr => bindDetail(st, tr.dataset.detail));
    function refreshDetail(code) { const tr = $(`#consTbl [data-detail="${code}"] td`); if (tr) { tr.innerHTML = consDetail(st, find(code)); bindDetail(st, String(code)); } }
    $('#consAdd').onclick = () => openConsReceipts(null);
    $('#consDiscard').onclick = () => {
      const b = $('#consDiscard');
      if (!b.dataset.armed) { b.dataset.armed = 1; b.textContent = 'Clique de novo para descartar'; setTimeout(() => { if ($('#consDiscard')) { delete b.dataset.armed; b.textContent = discLbl; } }, 4000); return; }
      Store.discardStaging().then(() => { toast(st.reopenOf ? 'Alterações descartadas — o sistema continua como estava' : 'Importação descartada'); renderNav(); vConsolidation(); }).catch(e => toast('Erro: ' + e.message));
    };
    $('#consCalc').onclick = async () => {
      const b = $('#consCalc'), p = Object.values(st.cases).filter(d => !consComplete(d)).length, off = Object.values(st.cases).filter(d => d.include === false).length;
      if (!Object.values(st.cases).some(d => d.include !== false)) { toast('Nenhuma linha marcada como SIM para considerar no dashboard'); return; }
      // pergunta se o calendário de horas do mês foi conferido
      const unrev = Engine.monthsIn(st.from, st.to).find(m => !Engine.calendarMonth(Store.state, m).reviewed);
      if (unrev) {
        openCalMonth(unrev, null, {
          title: 'Antes de calcular: você conferiu as horas de ' + MONTH_NAMES[+unrev.slice(5) - 1].toLowerCase() + '/' + unrev.slice(0, 4) + '?',
          sub: 'O potencial de horas dos advogados usa este calendário. Confira os feriados e o número de dias úteis.',
          footer: '<button class="btn" data-close>Cancelar</button><button class="btn" id="calGoTab">Abrir Calendário de horas</button><button class="btn primary" id="calOk">Sim, conferido — continuar o cálculo</button>',
          bind: (d, persist) => {
            $('#calGoTab', d).onclick = () => { closeDrawer(); ui.calYear = unrev.slice(0, 4); ui.setTab = 'calendar'; go('settings'); };
            $('#calOk', d).onclick = async () => { try { await persist(true); closeDrawer(); vConsolidation(); setTimeout(() => $('#consCalc') && $('#consCalc').click(), 50); } catch (e) { toast('Erro: ' + e.message); } };
          }
        });
        return;
      }
      const bad = Object.values(st.cases).filter(d => d.include !== false && splitBad(d));
      if (bad.length) { bad.forEach(d => ui.consOpen.add(String(d.code))); if (ui.consChip !== 'all') ui.consChip = 'all'; vConsolidation(); const tr = $(`#consTbl tr[data-code="${bad[0].code}"]`); if (tr) tr.scrollIntoView({ block: 'center' }); toast(`Rateio manual não fecha 100% em ${bad.length} caso(s): ${bad.map(d => d.code).join(', ')}. Ajuste antes de calcular.`); return; }
      if (off && !b.dataset.armedOff) { b.dataset.armedOff = 1; b.innerHTML = `${off} caso(s) marcados NÃO não entrarão no sistema — clique de novo`; setTimeout(() => { if ($('#consCalc')) { delete b.dataset.armedOff; b.innerHTML = calcLbl; } }, 5000); return; }
      if (p && !b.dataset.armed) { b.dataset.armed = 1; b.innerHTML = `${p} caso(s) sem área confirmada — clique de novo para calcular assim mesmo`; setTimeout(() => { if ($('#consCalc')) { delete b.dataset.armed; b.innerHTML = calcLbl; } }, 5000); return; }
      b.disabled = true; b.textContent = 'Calculando…';
      try {
        clearTimeout(consSaveT); await Store.saveStaging();
        const comp = st.competence;
        await Store.applyStaging();
        ui.preset = 'month'; ui.f.from = comp + '-01'; ui.f.to = monthEnd(comp);
        Object.assign(ui.f, { area: [], lawyer: [], client: [], caseCode: [], months: null }); ui.ym = null;
        toast((st.reopenOf ? 'Consolidação revisada e recalculada · ' : 'Sistema atualizado com a consolidação de ') + mlabel(comp));
        renderNav(); go('overview');
      } catch (e) { toast('Erro ao calcular: ' + e.message); b.disabled = false; b.textContent = calcLbl; }
    };
    function updateBar() {
      const all2 = Object.values(st.cases).filter(d => d.include !== false), p = all2.filter(d => !consComplete(d)).length;
      const m = $('.cbar .meta'); if (m) m.innerHTML = `<span>Casos: <b>${all2.length}</b></span><span>Pendentes: <b class="${p ? 'neg' : ''}">${p}</b></span><span>Recebido informado: <b>${brl(all2.reduce((a, d) => a + recSum(d), 0))}</b></span><span class="muted">Rascunho salvo automaticamente</span>`;
    }
  }
  const recSum = d => (d.receipts || []).reduce((a, r) => a + (+r.amount || 0), 0);
  // painel de advogados do caso na consolidação: incluir/remover, horas, área do advogado no caso e rateio do valor recebido
  function consDetail(st, d) {
    const lines = Engine.stagingLines(Store.state, st, d);
    const active = lines.filter(l => !l.removed && l.hours > 0), total = active.reduce((a, l) => a + l.hours, 0);
    const value = recSum(d), isAdm = d.hourType === 'ADM';
    const sys = Store.state.cases.find(c => String(c.code) === String(d.code));
    const caseSplit = !d.split && sys && sys.split && Object.keys(sys.split).length ? sys.split : null;
    const manual = !!(d.split && Object.keys(d.split).length);
    const split = manual ? d.split : caseSplit;
    const splitTot = split ? Object.values(split).reduce((a, b) => a + (+b || 0), 0) : 0;
    // manual: cada advogado fica exatamente com o % informado (não redistribui os demais)
    const share = n => manual ? (+d.split[n] || 0) / 100 : split ? (splitTot ? (+split[n] || 0) / splitTot : 0) : (total ? ((active.find(l => l.name === n) || {}).hours || 0) / total : 0);
    const used = new Set(lines.filter(l => !l.removed).map(l => l.name));
    const options = Store.state.lawyers.filter(l => !used.has(l.name)).sort((a, b) => a.name.localeCompare(b.name));
    const home = n => (Store.state.lawyers.find(l => l.name === n) || {}).area || '';
    const la = d.lawyerAreas || {};
    const areaOpts = allAreas();
    const pctSum = manual ? Object.values(d.split).reduce((a, b) => a + (+b || 0), 0) : 100;
    return `
      <div style="display:flex;gap:10px;align-items:center;margin-bottom:10px;flex-wrap:wrap"><b>Advogados do caso ${esc(d.code)}</b>
        ${isAdm ? '<span class="tag adm">Caso ADM</span>' : ''}${`
        <span class="muted" style="font-size:12.5px">Rateio do valor recebido:</span>
        <div class="toggle" data-smode><button type="button" data-s="auto" class="${manual ? '' : 'on'}">Automático (por horas)</button><button type="button" data-s="man" class="${manual ? 'on' : ''}">Manual</button></div>
        <span class="muted" style="font-size:12.5px">${manual ? 'Participação definida manualmente (% ou R$) — o total deve somar 100%.' : caseSplit ? 'O caso tem <b>rateio manual</b> na ficha do caso; ele prevalece sobre as horas.' : value && !active.length ? 'Sem advogados com horas — o valor vai para a <b>Receita Escritório</b>.' : value ? `${brl(value)} rateado pelas horas consideradas.` : 'Informe o valor recebido para ver o rateio.'}</span>`}</div>
      <table class="t" style="background:var(--surface);border:1px solid var(--border);border-radius:10px">
        <thead><tr><th class="l">Advogado</th><th class="l">Área no caso</th><th>Horas na planilha</th><th>Horas consideradas</th><th>Participação (%)</th><th>Valor rateado (R$)</th><th></th></tr></thead>
        <tbody>${lines.map(l => `<tr style="${l.removed ? 'opacity:.55' : ''}">
          <td class="l"><span class="av" style="background:${avColor(l.name)};display:inline-grid;margin-right:8px;vertical-align:middle">${esc(initials(l.name))}</span>${l.removed ? `<s>${esc(l.name)}</s> <span class="tag miss">removido</span>` : `<select class="inp" data-ln="${esc(l.name)}" style="min-width:210px;max-width:260px" title="Trocar o advogado desta linha"><option selected>${esc(l.name)}</option>${options.map(o => `<option>${esc(o.name)}</option>`).join('')}</select>`}${l.added ? ' <span class="tag cli">incluído</span>' : ''}${!l.removed && !l.added && Math.abs(l.hours - l.sheet) > 1e-6 ? ' <span class="tag adm">horas ajustadas</span>' : ''}</td>
          <td class="l">${l.removed ? '—' : `<select class="inp" data-la="${esc(l.name)}" style="min-width:150px"><option value="">${esc(home(l.name) || 'Área do cadastro')} (cadastro)</option>${areaOpts.filter(a => a !== home(l.name)).map(a => `<option ${la[l.name] === a ? 'selected' : ''}>${esc(a)}</option>`).join('')}</select>`}</td>
          <td>${l.added ? '—' : hnum(l.sheet)}</td>
          <td>${l.removed ? '—' : `<input class="inp" type="number" min="0" step="0.25" style="width:90px;text-align:right" data-lh="${esc(l.name)}" value="${Math.round(l.hours * 100) / 100}">`}</td>
          <td>${l.removed ? '—' : `<input class="inp" type="number" min="0" max="100" step="0.01" style="width:86px;text-align:right" data-sp="${esc(l.name)}" value="${manual ? (d.split[l.name] != null ? Math.round(d.split[l.name] * 100) / 100 : '') : Math.round(share(l.name) * 10000) / 100}" title="${manual && d.split[l.name] != null ? nf(4).format(d.split[l.name]) + '%' : ''}">`}</td>
          <td>${l.removed ? '—' : `<input class="inp" type="number" min="0" step="0.01" style="width:120px;text-align:right" data-sv="${esc(l.name)}" value="${Math.round(value * share(l.name) * 100) / 100 || ''}" placeholder="R$ 0,00">`}</td>
          <td>${l.removed ? `<button class="btn" data-restore="${esc(l.name)}">Restaurar</button>` : `<button class="btn ghost danger" data-rm="${esc(l.name)}" title="Remover advogado deste caso">${svgIcon('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>')}Remover</button>`}</td></tr>`).join('') || `<tr><td class="l muted" colspan="7">Nenhum advogado neste caso.</td></tr>`}</tbody>
        <tfoot><tr><td class="l">Total</td><td></td><td>${hnum(lines.reduce((a, l) => a + (l.added ? 0 : l.sheet), 0))}</td><td>${hnum(total)}</td><td class="${manual && splitOff(pctSum, value) ? 'neg' : ''}">${manual ? nf(2).format(pctSum) + '%' : active.length || split ? '100,00%' : '—'}</td><td class="${manual && splitOff(pctSum, value) ? 'neg' : ''}">${brl(manual ? value * pctSum / 100 : active.length || split ? value : 0)}</td><td></td></tr></tfoot>
      </table>
      ${manual && splitOff(pctSum, value) ? `<div class="note warn" style="margin-top:8px;color:var(--bad);background:var(--bad-bg)"><b>O rateio precisa fechar 100%.</b> A soma está em ${nf(2).format(pctSum)}% (${brl(value * pctSum / 100)} de ${brl(value)}) — ${pctSum < 100 ? 'faltam' : 'sobram'} <b>${nf(2).format(Math.abs(100 - pctSum))}%</b> (${brl(Math.abs(value * (100 - pctSum) / 100))}). Ajuste a participação dos advogados; os demais valores não são alterados automaticamente. O cálculo fica bloqueado para este caso até fechar 100%.</div>` : ''}
      <div style="display:flex;gap:8px;align-items:center;margin-top:10px;flex-wrap:wrap">
        <select class="inp" data-addl style="min-width:240px"><option value="">Incluir advogado…</option>${options.map(l => `<option value="${esc(l.name)}">${esc(l.name)}${l.area ? ' · ' + esc(l.area) : ''}</option>`).join('')}</select>
        <select class="inp" data-adda style="min-width:150px"><option value="">Área (cadastro)</option>${areaOpts.map(a => `<option>${esc(a)}</option>`).join('')}</select>
        <input class="inp" type="number" min="0" step="0.25" data-addh placeholder="Horas" style="width:90px;text-align:right">
        <button class="btn" data-addgo>+ Incluir</button>
        ${manual ? '<button class="btn ghost" data-fillh>Voltar ao rateio pelas horas</button>' : ''}
      </div>
      <div class="muted" style="font-size:12px;margin-top:6px">A área escolhida para o advogado vale só neste caso e é usada nos números por área. Ajustes de horas viram lançamentos “Ajuste manual na consolidação”.</div>
      ${value && !active.length && !split ? `<div class="note" style="margin-top:10px;display:flex;gap:10px;align-items:center;flex-wrap:wrap"><span>${areaTag('Receita Escritório')} Sem advogados com horas: ${brl(value)} vai para a <b>Receita Escritório</b> (não vai para nenhum advogado, mas entra no faturamento e na saúde do caso, do cliente e do mês).</span><button class="btn" data-assign style="margin-left:auto">Atribuir a advogado…</button></div>` : ''}`;
  }
  function bindDetail(st, code) {
    const d = st.cases[String(code)], root = $(`#consTbl [data-detail="${code}"]`); if (!root || !d) return;
    const lines = () => Engine.stagingLines(Store.state, st, d);
    const done = () => { consSave(); vConsolidation(); };
    const addCaseArea = a => { if (a && d.hourType !== 'ADM') { const ar = Engine.caseAreas(d); if (!ar.includes(a)) { d.areas = [...ar, a]; d.area = d.areas[0]; } } };
    const hoursSplit = () => {
      const act = lines().filter(l => !l.removed && l.hours > 0).sort((a, b) => b.hours - a.hours), t = act.reduce((a, l) => a + l.hours, 0) || 1, o = {};
      act.forEach(l => o[l.name] = Math.round(1e6 * l.hours / t) / 1e4);
      if (act.length) { const diff = Math.round((100 - Object.values(o).reduce((a, b) => a + b, 0)) * 1e4) / 1e4; o[act[0].name] = Math.round((o[act[0].name] + diff) * 1e4) / 1e4; }
      return o;
    };
    $$('[data-lh]', root).forEach(i => i.onchange = () => {
      const name = i.dataset.lh, v = Math.max(0, parseFloat(String(i.value).replace(',', '.')) || 0), l = lines().find(x => x.name === name);
      d.hours = d.hours || {};
      if (l && !l.added && Math.abs(v - l.sheet) < 1e-6) delete d.hours[name]; else d.hours[name] = v;
      done();
    });
    $$('[data-la]', root).forEach(sl => sl.onchange = () => { d.lawyerAreas = d.lawyerAreas || {}; if (sl.value) { d.lawyerAreas[sl.dataset.la] = sl.value; addCaseArea(sl.value); } else delete d.lawyerAreas[sl.dataset.la]; done(); });
    $$('[data-smode] button', root).forEach(b => b.onclick = () => { d.split = b.dataset.s === 'man' ? (d.split && Object.keys(d.split).length ? d.split : hoursSplit()) : null; done(); });
    const toManual = () => { if (!(d.split && Object.keys(d.split).length)) d.split = hoursSplit(); };
    const num = v => Math.max(0, parseFloat(String(v).replace(',', '.')) || 0);
    $$('[data-sp]', root).forEach(i => i.onchange = () => { toManual(); d.split[i.dataset.sp] = num(i.value); done(); });
    $$('[data-sv]', root).forEach(i => i.onchange = () => {
      const v = recSum(d);
      if (!(v > 0)) { toast('Informe primeiro o valor recebido do caso'); done(); return; }
      toManual();
      d.split[i.dataset.sv] = Math.round(1e8 * num(i.value) / v) / 1e6; // % com precisão para manter o R$ digitado
      done();
    });
    $$('[data-ln]', root).forEach(sl => sl.onchange = () => {
      const from = sl.dataset.ln, to = sl.value; if (!to || to === from) return;
      const l = lines().find(x => x.name === from); if (!l) return;
      d.hours = d.hours || {}; d.lawyerAreas = d.lawyerAreas || {};
      d.removed = (d.removed || []).filter(n => n !== to);
      if (!l.added) d.removed = [...new Set([...d.removed, from])];
      d.hours[to] = l.hours; delete d.hours[from];
      if (d.lawyerAreas[from]) { d.lawyerAreas[to] = d.lawyerAreas[from]; delete d.lawyerAreas[from]; }
      if (d.split && d.split[from] != null) { d.split[to] = d.split[from]; delete d.split[from]; }
      done();
    });
    if ($('[data-assign]', root)) $('[data-assign]', root).onclick = () => openConsReceipts(code);
    if ($('[data-fillh]', root)) $('[data-fillh]', root).onclick = () => { d.split = hoursSplit(); done(); };
    $$('[data-rm]', root).forEach(b => b.onclick = () => {
      const name = b.dataset.rm, l = lines().find(x => x.name === name);
      d.hours = d.hours || {};
      if (l && l.added) delete d.hours[name]; else { d.removed = [...new Set([...(d.removed || []), name])]; delete d.hours[name]; }
      if (d.split) delete d.split[name];
      done();
    });
    $$('[data-restore]', root).forEach(b => b.onclick = () => { d.removed = (d.removed || []).filter(n => n !== b.dataset.restore); done(); });
    $('[data-addgo]', root).onclick = () => {
      const name = $('[data-addl]', root).value, h = Math.max(0, parseFloat(String($('[data-addh]', root).value).replace(',', '.')) || 0), ar = $('[data-adda]', root).value;
      if (!name) { toast('Escolha o advogado'); return; }
      if (!h && !(d.split && Object.keys(d.split).length)) { toast('Informe as horas trabalhadas no caso'); return; }
      d.removed = (d.removed || []).filter(n => n !== name);
      d.hours = d.hours || {}; d.hours[name] = h;
      if (ar) { d.lawyerAreas = d.lawyerAreas || {}; d.lawyerAreas[name] = ar; addCaseArea(ar); }
      if (d.split) d.split[name] = d.split[name] || 0;
      done();
    };
  }
  function bindDrop() {
    const drop = $('#drop'), fi = $('#fileInput'); if (!drop) return;
    drop.onclick = () => fi.click();
    fi.onchange = () => { if (fi.files[0]) doImport(fi.files[0]); fi.value = ''; };
    drop.ondragover = e => { e.preventDefault(); drop.classList.add('over'); };
    drop.ondragleave = () => drop.classList.remove('over');
    drop.ondrop = e => { e.preventDefault(); drop.classList.remove('over'); const f = e.dataTransfer.files[0]; if (f) doImport(f); };
  }
  // pagamentos detalhados de um caso na consolidação (ou inclusão de caso sem horas)
  function openConsReceipts(code) {
    const st = Store.state.staging, isNew = code == null;
    const d = isNew ? { code: '', title: '', clientName: '', clientCode: null, hourType: 'CLIENTE', area: 'A definir', receipts: [], manual: true } : st.cases[String(code)];
    let recs = (d.receipts || []).map(r => Object.assign({}, r));
    if (!recs.length) recs.push({ id: '', paidOn: '', amount: 0, note: '', competence: st.competence });
    const row = (r, i) => `<div class="rec" data-i="${i}" style="grid-template-columns:130px 1fr 1.4fr 32px"><input class="inp" type="date" data-f="paidOn" value="${esc(r.paidOn || '')}" title="Pago em"><input class="inp" type="number" step="0.01" min="0" data-f="amount" value="${r.amount || ''}" placeholder="Valor R$"><input class="inp" data-f="note" value="${esc(r.note || '')}" placeholder="Observação (ex.: extrato Itaú)"><button class="btn ghost icon-btn danger" data-del="${i}">${svgIcon('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>')}</button></div>`;
    const known = Store.state.cases;
    // caso sem advogados com horas: o valor vai para a Receita Escritório ou para advogado(s) escolhido(s)
    const noLaw = isNew || (!Engine.stagingLines(Store.state, st, d).some(l => !l.removed && l.hours > 0) && !(d.hourType === 'ADM'));
    let law = d.split && Object.keys(d.split).length ? Object.entries(d.split).map(([name, pct]) => ({ name, pct: +pct || 0 })) : [];
    const destLaw = law.length > 0;
    if (!law.length) law = [{ name: '', pct: 100 }];
    const lawOpts = Store.state.lawyers.slice().sort((a, b) => a.name.localeCompare(b.name));
    openDrawer(`
      <div class="dh"><div style="flex:1"><h2>${isNew ? 'Recebimento de caso sem horas' : esc(d.code) + ' · ' + esc(d.title)}</h2><div class="sub">Competência ${mlabel(st.competence)}${isNew ? ' · para pagamentos de casos que não aparecem nesta planilha' : ' · ' + esc(d.clientName)}</div></div>${closeX}</div>
      <div class="db">
        ${isNew ? `<div class="sec"><h4>Caso</h4><div class="form"><div class="fld full"><label>Caso</label><input class="inp" id="rcCase" list="dlAllCases" placeholder="Código do caso (ex.: 6466)"><datalist id="dlAllCases">${known.map(c => `<option value="${esc(c.code)}">${esc(c.code + ' · ' + c.title + ' · ' + c.clientName)}</option>`).join('')}</datalist></div><div class="fld"><label>Título (se for caso novo)</label><input class="inp" id="rcTitle"></div><div class="fld"><label>Cliente (se for caso novo)</label><input class="inp" id="rcClient" list="dlCli2"><datalist id="dlCli2">${[...new Set(known.filter(x => x.clientCode != null).map(x => x.clientName))].sort().map(n => `<option value="${esc(n)}">`).join('')}</datalist></div></div></div>` : ''}
        <div class="sec"><h4>Pagamentos</h4><div id="rcRows">${recs.map(row).join('')}</div><button class="btn" id="rcAdd" type="button">+ Outro pagamento</button></div>
        ${noLaw ? `<div class="sec" id="rcDestSec"><h4>Para quem vai este valor?</h4>
          <div class="muted" style="font-size:12.5px;margin-bottom:10px">${isNew ? 'Casos sem horas na planilha não têm advogados para ratear o valor.' : 'Este caso não tem advogados com horas nesta competência.'} Escolha o destino do recebimento:</div>
          <label class="dest"><input type="radio" name="rcDest" value="office" ${destLaw ? '' : 'checked'}><span><b>Receita Escritório</b><br><span class="muted">Não vai para nenhum advogado. Entra no faturamento e na margem do mês e na saúde financeira do caso e do cliente.</span></span></label>
          <label class="dest"><input type="radio" name="rcDest" value="law" ${destLaw ? 'checked' : ''}><span><b>Atribuir a advogado(s)</b><br><span class="muted">O valor entra na receita do(s) advogado(s) escolhido(s), pelo percentual informado.</span></span></label>
          <div id="rcLaw" style="margin-top:10px${destLaw ? '' : ';display:none'}"><div id="rcLawRows"></div>
            <div style="display:flex;gap:8px;align-items:center;margin-top:8px;flex-wrap:wrap"><button class="btn" type="button" id="rcLawAdd">+ Advogado</button><span id="rcLawSum" class="muted" style="font-size:12.5px"></span></div></div>
        </div>` : ''}
      </div>
      <div class="df"><button class="btn" data-close>Cancelar</button><button class="btn primary" id="rcSave">Aplicar</button></div>`, dr => {
      const read = () => $$('.rec[data-i]', dr).forEach(el => { const r = recs[+el.dataset.i]; $$('[data-f]', el).forEach(i => r[i.dataset.f] = i.dataset.f === 'amount' ? parseFloat(i.value) || 0 : i.value); });
      const draw = () => { $('#rcRows', dr).innerHTML = recs.map(row).join(''); $$('[data-del]', dr).forEach(b => b.onclick = () => { read(); recs.splice(+b.dataset.del, 1); draw(); }); };
      draw();
      $('#rcAdd', dr).onclick = () => { read(); recs.push({ id: '', paidOn: '', amount: 0, note: '', competence: st.competence }); draw(); };
      const lawSum = () => law.reduce((a, x) => a + (+x.pct || 0), 0);
      const drawLaw = () => {
        if (!$('#rcLawRows', dr)) return;
        $('#rcLawRows', dr).innerHTML = law.map((x, i) => `<div style="display:flex;gap:8px;align-items:center;margin-bottom:6px" data-li="${i}"><select class="inp" data-lw style="flex:1;min-width:200px"><option value="">Escolha o advogado…</option>${lawOpts.map(l => `<option value="${esc(l.name)}" ${l.name === x.name ? 'selected' : ''}>${esc(l.name)}${l.area ? ' · ' + esc(l.area) : ''}</option>`).join('')}</select><input class="inp" type="number" min="0" max="100" step="0.01" data-lp value="${x.pct}" style="width:90px;text-align:right"><span class="muted">%</span><button class="btn ghost icon-btn danger" type="button" data-lx title="Remover">${svgIcon('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>')}</button></div>`).join('');
        const t = lawSum(), off = Math.abs(t - 100) > 0.01;
        $('#rcLawSum', dr).innerHTML = `Total: <b class="${off ? 'neg' : 'pos'}">${nf(2).format(t)}%</b>${off ? ' — precisa somar 100%' : ''}`;
        $$('[data-li]', dr).forEach(el => {
          const x = law[+el.dataset.li];
          $('[data-lw]', el).onchange = e => { x.name = e.target.value; };
          $('[data-lp]', el).oninput = e => { x.pct = Math.max(0, parseFloat(String(e.target.value).replace(',', '.')) || 0); const t2 = lawSum(), off2 = Math.abs(t2 - 100) > 0.01; $('#rcLawSum', dr).innerHTML = `Total: <b class="${off2 ? 'neg' : 'pos'}">${nf(2).format(t2)}%</b>${off2 ? ' — precisa somar 100%' : ''}`; };
          $('[data-lx]', el).onclick = () => { law.splice(+el.dataset.li, 1); if (!law.length) law.push({ name: '', pct: 100 }); drawLaw(); };
        });
      };
      drawLaw();
      $$('input[name=rcDest]', dr).forEach(r => r.onchange = () => { $('#rcLaw', dr).style.display = $('input[name=rcDest]:checked', dr).value === 'law' ? '' : 'none'; });
      if ($('#rcLawAdd', dr)) $('#rcLawAdd', dr).onclick = () => { const rest = Math.max(0, Math.round((100 - lawSum()) * 100) / 100); law.push({ name: '', pct: rest }); drawLaw(); };
      // aplica o destino escolhido ao caso da consolidação
      const applyDest = t => {
        if (!noLaw || !$('#rcDestSec', dr)) return true;
        if (Engine.stagingLines(Store.state, st, t).some(l => !l.removed && l.hours > 0)) return true; // caso já tem advogados com horas: rateio normal
        const dest = $('input[name=rcDest]:checked', dr).value;
        const addedZero = Engine.stagingLines(Store.state, st, t).filter(l => l.added && !l.hours).map(l => l.name);
        if (dest === 'office') {
          t.office = true; t.split = null;
          if (t.hours) addedZero.forEach(n => delete t.hours[n]);
          return true;
        }
        const rows = law.filter(x => x.name);
        if (!rows.length) { toast('Escolha o advogado que vai receber o valor'); return false; }
        if (new Set(rows.map(x => x.name)).size !== rows.length) { toast('O mesmo advogado aparece duas vezes'); return false; }
        if (Math.abs(rows.reduce((a, x) => a + x.pct, 0) - 100) > 0.01) { toast('A participação dos advogados precisa somar 100%'); return false; }
        t.office = false; t.split = {}; t.hours = t.hours || {};
        if (t.hours) addedZero.filter(n => !rows.some(x => x.name === n)).forEach(n => delete t.hours[n]);
        t.removed = (t.removed || []).filter(n => !rows.some(x => x.name === n));
        rows.forEach(x => { t.split[x.name] = x.pct; if (t.hours[x.name] == null) t.hours[x.name] = 0; });
        return true;
      };
      $('#rcSave', dr).onclick = () => {
        read();
        const clean = recs.filter(r => r.amount > 0).map(r => Object.assign(r, { competence: st.competence }));
        if (isNew) {
          const cc = parseInt($('#rcCase', dr).value, 10);
          if (!cc) { toast('Informe o código do caso'); return; }
          if (st.cases[String(cc)]) { if (!applyDest(st.cases[String(cc)])) return; st.cases[String(cc)].receipts = clean; }
          else {
            const ex = known.find(c => c.code === cc);
            const cn = ex ? ex.clientName : $('#rcClient', dr).value.trim(), kc = known.find(c => c.clientName === cn && c.clientCode != null);
            st.cases[String(cc)] = { code: cc, title: ex ? ex.title : ($('#rcTitle', dr).value.trim() || 'Caso ' + cc), clientName: cn, clientCode: ex ? ex.clientCode : (kc ? kc.clientCode : null),
              hourType: ex ? ex.hourType : 'CLIENTE', area: ex ? ex.area : 'A definir', areas: ex ? Engine.caseAreas(ex) : [], lawyerAreas: Object.assign({}, (ex && ex.lawyerAreas) || {}), areaSuggested: false, isNew: !ex, manual: true, receipts: clean,
              reviewed: false };
            if (!applyDest(st.cases[String(cc)])) { delete st.cases[String(cc)]; return; }
          }
        } else { if (!applyDest(d)) return; d.receipts = clean; }
        consSave(); closeDrawer(); vConsolidation();
      };
    });
  }

  // ---------- Baixar a planilha importada (.xlsx no layout do Time Sheet, pode ser reimportada) ----------
  function saveBlob(blob, name) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  }
  function downloadBatch(id) {
    const st = Store.state, isStg = id === '__staging';
    const b = isStg ? null : Engine.importBatches(st).find(x => x.id === id);
    const list = (isStg ? st.staging.entries : Engine.batchEntries(st, id)).slice().sort((a, c) => (a.date < c.date ? -1 : a.date > c.date ? 1 : String(a.id).localeCompare(String(c.id))));
    const fileName = isStg ? st.staging.fileName : b ? b.fileName : 'timesheet.xlsx';
    const ym = d => d.slice(5, 7) + '/' + d.slice(0, 4);
    const sheet = list.filter(e => !e.manual), adj = list.filter(e => e.manual);
    const cols = [{ header: 'Código', width: 12, type: 'number' }, { header: 'Data', width: 12, type: 'date' }, { header: 'Nome Prof. Real', width: 34 }, { header: 'Cliente', width: 10, type: 'number' },
      { header: 'Razão Social', width: 36 }, { header: 'Caso', width: 9, type: 'number' }, { header: 'Caso Real', width: 40 }, { header: 'Complemento', width: 50 }, { header: 'Ano-Mês', width: 10 },
      { header: 'Tempo Real', width: 11, type: 'time' }, { header: 'Horas (decimal)', width: 14, type: 'number' }];
    const row = e => [/^\d+$/.test(String(e.id)) ? +e.id : String(e.id), e.date, e.lawyer, e.clientCode, e.clientName, e.caseCode, e.caseTitle, e.note || '', ym(e.date), e.hours, Math.round(e.hours * 100) / 100];
    const sheets = [{ name: 'Lançamentos', columns: cols, rows: sheet.map(row) }];
    if (adj.length) sheets.push({ name: 'Ajustes da consolidação', columns: [{ header: 'Data', width: 12, type: 'date' }, { header: 'Advogado', width: 34 }, { header: 'Caso', width: 9, type: 'number' }, { header: 'Caso Real', width: 40 }, { header: 'Cliente', width: 36 }, { header: 'Horas ajustadas (+/-)', width: 18, type: 'number' }, { header: 'Observação', width: 34 }],
      rows: adj.map(e => [e.date, e.lawyer, e.caseCode, e.caseTitle, e.clientName, Math.round(e.hours * 100) / 100, e.note || 'Ajuste manual na consolidação']) });
    const base = fileName.replace(/\.xlsx?$/i, '');
    const comp = isStg ? st.staging.competence : b && b.competence;
    try { saveBlob(XLSX_LITE.writeWorkbook(sheets), `${base}${comp ? ' - ' + comp : ''}.xlsx`); toast('Planilha baixada (' + nf(0).format(sheet.length) + ' lançamentos)'); }
    catch (e) { toast('Não foi possível gerar a planilha: ' + e.message); }
  }

  // ---------- Exportar em PDF (impressão da tela atual, sem menus e botões) ----------
  function exportPDF() {
    const v = VIEWS.find(x => x.id === ui.view) || { name: 'Relatório' };
    const tabName = ui.view === 'settings' ? (($('#setTabs button.on') || {}).textContent || '') : '';
    const title = v.name + (tabName ? ' · ' + tabName : '');
    const sub = $('#subtitle').textContent;
    const logo = ($('.brand-logo img') || {}).src || '';
    const who = Auth.user ? Auth.user.name || Auth.user.email : '';
    $('#printHead').innerHTML = `<div class="ph-row">${logo ? `<div class="ph-logo"><img src="${logo}" alt=""></div>` : ''}<div style="flex:1"><div class="ph-title">${esc(title)}</div><div class="ph-sub">${esc(sub || '')}</div></div><div class="ph-meta">Relatório de Produtividade<br>Gerado em ${new Date().toLocaleString('pt-BR')}${who ? '<br>por ' + esc(who) : ''}</div></div>`;
    const prevTitle = document.title, prevTheme = document.documentElement.dataset.theme;
    const per = sub ? ' - ' + sub.split(' · ')[0].replace(/\//g, '-') : '';
    document.title = `Cerqueira Leite - ${title.replace(/ · /g, ' - ')}${per}`;
    closeDrawer();
    if (prevTheme === 'dark') { document.documentElement.dataset.theme = 'light'; if (ui.R) render(); }
    const restore = () => { window.removeEventListener('afterprint', restore); document.title = prevTitle; if (prevTheme === 'dark') { document.documentElement.dataset.theme = 'dark'; if (ui.R) render(); } };
    window.addEventListener('afterprint', restore);
    setTimeout(() => { try { window.print(); } catch (e) { toast('Não foi possível abrir a impressão: ' + e.message); restore(); } }, 350);
  }

  // ---------- Dados importados (ver planilhas e excluir/limpar) ----------
  function vData() {
    const st = Store.state, B = Engine.importBatches(st), stg = st.staging;
    const totalH = st.entries.reduce((a, e) => a + e.hours, 0);
    const nRec = st.cases.reduce((n, c) => n + (c.receipts || []).length, 0);
    const { first, last } = dataBounds();
    ($('#setBody') || $('#view')).innerHTML = `
      <div class="kpis">
        ${kpi('Lançamentos no sistema', nf(0).format(st.entries.length), st.entries.length ? `${dmy(first)} a ${dmy(last)}` : 'nenhum')}
        ${kpi('Horas', hrs(totalH), `${new Set(st.entries.map(e => e.lawyer)).size} advogados`)}
        ${kpi('Planilhas', B.length, stg ? '+ 1 aguardando cálculo' : 'calculadas')}
        ${kpi('Casos cadastrados', st.cases.length, `${nRec} recebimento(s)`)}
      </div>
      ${card('cBatches', 'Planilhas importadas', 'cada importação calculada vira um lote de lançamentos', `
        ${B.length || stg ? `<div class="tbl-wrap"><table class="t" id="batchTbl"><thead><tr><th class="l">Planilha</th><th class="l">Período dos lançamentos</th><th>Competência</th><th>Lançamentos</th><th>Horas</th><th>Advogados</th><th>Casos</th><th class="l">Situação</th><th></th></tr></thead><tbody>
          ${stg ? `<tr><td class="l wrap"><div class="name">${esc(stg.fileName)}</div><div class="muted" style="font-size:12px">importada em ${new Date(stg.importedAt).toLocaleString('pt-BR')}</div></td><td class="l">${dmy(stg.from)} a ${dmy(stg.to)}</td><td>${mlabel(stg.competence)}</td><td>${nf(0).format(stg.entries.length)}</td><td>${hnum(stg.entries.reduce((a, e) => a + e.hours, 0))}</td><td>${new Set(stg.entries.map(e => e.lawyer)).size}</td><td>${Object.keys(stg.cases).length}</td><td class="l"><span class="tag adm">${stg.reopenOf ? 'Em revisão' : 'Aguardando cálculo'}</span></td><td><button class="btn" data-view="__staging">Ver</button> <button class="btn" data-dl="__staging" title="Baixar a planilha importada (.xlsx)">Baixar</button> <button class="btn" id="openCons">Consolidar</button> <button class="btn danger" id="dropStg">Descartar</button></td></tr>` : ''}
          ${B.map(b => `<tr><td class="l wrap"><div class="name">${esc(b.fileName)}</div><div class="muted" style="font-size:12px">${b.appliedAt ? 'calculada em ' + new Date(b.appliedAt).toLocaleString('pt-BR') : 'importada antes do registro de lotes'}</div></td><td class="l">${dmy(b.from)} a ${dmy(b.to)}</td><td>${b.competence ? mlabel(b.competence) : '—'}</td><td>${nf(0).format(b.entries)}</td><td>${hnum(b.hours)}</td><td>${b.lawyers}</td><td>${b.cases}</td><td class="l"><span class="tag cli">No sistema</span></td><td><button class="btn" data-view="${esc(b.id)}">Ver</button> <button class="btn" data-dl="${esc(b.id)}" title="Baixar a planilha importada (.xlsx)">${svgIcon('<path d="M12 4v11"/><path d="M7 10l5 5 5-5"/><path d="M5 20h14"/>')}Baixar</button> ${b.legacy ? '' : `<button class="btn" data-reopen="${esc(b.id)}" title="Reabrir a consolidação desta planilha para editar e revisar">Editar e revisar</button> `}<button class="btn danger" data-del="${esc(b.id)}">Excluir</button></td></tr>`).join('')}
        </tbody></table></div>` : '<div class="empty">Nenhuma planilha importada. Use a <b>Consolidação</b> para importar a planilha do Time Sheet.</div>'}
        <div class="note" style="margin-top:12px">Ao reimportar uma planilha, lançamentos com o mesmo Código são atualizados e passam para o lote mais recente — nada é duplicado.</div>`)}
      ${card('cClear', 'Limpar dados', '', `
        <div class="grid g2" style="gap:14px">
          <div class="note" style="background:var(--surface)"><div style="font-weight:600;margin-bottom:8px;color:var(--text)">Excluir lançamentos de um período</div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:flex-end"><div class="f"><label>Ano</label><select class="inp" id="clrYear"></select></div><div class="f"><label>Mês</label><select class="inp" id="clrMonth"></select></div><div class="f"><label>De</label><input type="date" class="inp" id="clrFrom"></div><div class="f"><label>Até</label><input type="date" class="inp" id="clrTo"></div></div>
            <label style="display:flex;gap:8px;align-items:center;margin-top:10px"><input type="checkbox" id="clrRec"> Excluir também os valores recebidos das competências do período</label>
            <div id="clrPrev" class="muted" style="margin-top:8px;font-size:12.5px"></div>
            <button class="btn danger" id="clrPeriod" style="margin-top:10px" disabled>Excluir lançamentos do período</button></div>
          <div class="note" style="background:var(--surface)"><div style="font-weight:600;margin-bottom:8px;color:var(--text)">Apagar todos os dados</div>
            Remove todos os lançamentos, casos, valores recebidos, histórico e importação pendente. <b>Mantém</b> o cadastro de advogados (custos, áreas) e as regras de consolidação.
            <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px"><button class="btn danger" id="clrAll">Apagar todos os dados</button><button class="btn" id="resetData2">Restaurar base inicial (sem dados)</button><button class="btn" id="exportJson">${Store.mode === 'local' ? 'Copiar backup (JSON)' : 'Exportar backup (JSON)'}</button></div></div>
        </div>
        <div class="note warn" style="margin-top:12px">A exclusão não pode ser desfeita. ${Store.mode === 'local' ? 'Se quiser, copie um backup antes (botão ao lado de Restaurar).' : 'Se quiser, exporte um backup antes (botão ao lado de Restaurar).'}</div>`)}`;
    $$('#batchTbl [data-view]').forEach(b => b.onclick = () => openBatch(b.dataset.view));
    $$('#batchTbl [data-dl]').forEach(b => b.onclick = () => downloadBatch(b.dataset.dl));
    $$('#batchTbl [data-reopen]').forEach(b => b.onclick = () => reopenCons(b.dataset.reopen));
    $$('#batchTbl [data-del]').forEach(b => b.onclick = () => openDelete({ importId: b.dataset.del }, B.find(x => x.id === b.dataset.del).fileName));
    if ($('#openCons')) $('#openCons').onclick = () => go('consolidation');
    if ($('#dropStg')) $('#dropStg').onclick = () => armed($('#dropStg'), 'Clique de novo para descartar', async () => { await Store.discardStaging(); toast('Importação descartada'); renderNav(); vData(); });
    const prevP = () => {
      const f = $('#clrFrom').value, t = $('#clrTo').value, ok = f && t && f <= t;
      $('#clrPeriod').disabled = !ok;
      if (!ok) { $('#clrPrev').textContent = f && t ? 'A data inicial deve ser anterior à final.' : 'Escolha o período.'; return; }
      const p = Engine.deletePreview(Store.state, { from: f, to: t }, $('#clrRec').checked);
      $('#clrPrev').innerHTML = `Serão excluídos <b>${nf(0).format(p.entries)}</b> lançamentos (${hrs(p.hours)})${$('#clrRec').checked ? ` e <b>${p.receipts}</b> recebimento(s) somando <b>${brl(p.amount)}</b> (${p.months.map(mlabel).join(', ')})` : ''}.`;
    };
    const drawYM = () => { const h = ymSelectHTML('clrYear', 'clrMonth', rangeYM($('#clrFrom').value, $('#clrTo').value)); $('#clrYear').innerHTML = h.years; $('#clrMonth').innerHTML = h.months; };
    const pickYM = (y, m) => { if (!y) return; if (m) { $('#clrFrom').value = y + '-' + m + '-01'; $('#clrTo').value = monthEnd(y + '-' + m); } else { $('#clrFrom').value = y + '-01-01'; $('#clrTo').value = y + '-12-31'; } drawYM(); prevP(); };
    $('#clrYear').onchange = e => pickYM(e.target.value, $('#clrMonth').value);
    $('#clrMonth').onchange = e => pickYM($('#clrYear').value || todayYM().slice(0, 4), e.target.value);
    ['clrFrom', 'clrTo'].forEach(id => $('#' + id).onchange = () => { drawYM(); prevP(); });
    $('#clrRec').onchange = prevP;
    drawYM(); prevP();
    $('#clrPeriod').onclick = () => armed($('#clrPeriod'), 'Clique de novo para confirmar a exclusão', () => runDelete({ from: $('#clrFrom').value, to: $('#clrTo').value }, $('#clrRec').checked));
    $('#clrAll').onclick = () => armed($('#clrAll'), 'Tem certeza? Clique de novo para apagar tudo', () => runDelete({ all: true }, true));
    $('#exportJson').onclick = exportBackup;
    $('#resetData2').onclick = () => armed($('#resetData2'), 'Clique de novo para restaurar', async () => { await Store.reset(); applyPreset('month'); toast('Dados iniciais restaurados'); renderNav(); refresh(); });
  }
  function armed(btn, msg, fn) {
    if (!btn.dataset.armed) { const orig = btn.innerHTML; btn.dataset.armed = 1; btn.textContent = msg; setTimeout(() => { if (document.body.contains(btn)) { delete btn.dataset.armed; btn.innerHTML = orig; } }, 4000); return; }
    delete btn.dataset.armed; btn.disabled = true;
    Promise.resolve(fn()).catch(e => { toast('Erro: ' + e.message); btn.disabled = false; });
  }
  async function runDelete(scope, removeReceipts) {
    const p = await Store.deleteData(scope, removeReceipts);
    closeDrawer();
    toast(`${nf(0).format(p.entries)} lançamento(s) excluído(s)` + (removeReceipts && p.receipts ? ` e ${p.receipts} recebimento(s)` : ''));
    applyPreset('month'); renderNav(); refresh();
  }
  function openBatch(id) {
    const st = Store.state, isStg = id === '__staging';
    const list = (isStg ? st.staging.entries : Engine.batchEntries(st, id)).slice().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    const title = isStg ? st.staging.fileName : (Engine.importBatches(st).find(b => b.id === id) || {}).fileName;
    let q = '';
    const LIMIT = 400;
    openDrawer(`
      <div class="dh"><div style="flex:1"><h2>${esc(title)}</h2><div class="sub">${nf(0).format(list.length)} lançamentos · ${hrs(list.reduce((a, e) => a + e.hours, 0))}${isStg ? ' · ainda não calculada' : ''}</div></div>${closeX}</div>
      <div class="db">
        <div class="search" style="max-width:none">${svgIcon('<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>')}<input class="inp" id="bSearch" placeholder="Filtrar por advogado, cliente, caso ou complemento"></div>
        <div id="bInfo" class="muted" style="font-size:12.5px"></div>
        <div class="entries" style="max-height:none;flex:1"><table class="t"><thead><tr><th class="l">Data</th><th class="l">Advogado</th><th class="l">Cliente</th><th class="l">Caso</th><th>Horas</th><th class="l">Complemento</th></tr></thead><tbody id="bRows"></tbody></table></div>
      </div>
      <div class="df">${isStg ? '' : `<button class="btn danger" id="bDel">Excluir esta planilha…</button><div class="spacer"></div>`}<button class="btn" id="bDl">${svgIcon('<path d="M12 4v11"/><path d="M7 10l5 5 5-5"/><path d="M5 20h14"/>')}Baixar planilha (.xlsx)</button><button class="btn" data-close>Fechar</button></div>`, d => {
      $('#bDl', d).onclick = () => downloadBatch(id);
      d.style.width = 'min(1000px,100vw)';
      const draw = () => {
        const qt = norm(q).split(/\s+/).filter(Boolean);
        const rows = list.filter(e => { if (!qt.length) return true; const h = norm([e.lawyer, e.clientName, e.caseCode, e.caseTitle, e.note, dmy(e.date)].join(' ')); return qt.every(t => h.includes(t)); });
        $('#bInfo', d).textContent = rows.length > LIMIT ? `Mostrando ${LIMIT} de ${nf(0).format(rows.length)} lançamentos — refine a busca para ver os demais.` : `${nf(0).format(rows.length)} lançamento(s) · ${hrs(rows.reduce((a, e) => a + e.hours, 0))}`;
        $('#bRows', d).innerHTML = rows.slice(0, LIMIT).map(e => `<tr><td class="l muted">${dmy(e.date)}</td><td class="l">${esc(firstLast(e.lawyer))}</td><td class="l wrap" style="min-width:140px">${esc(e.clientName)}</td><td class="l wrap" style="min-width:160px">${esc(e.caseCode)} · ${esc(e.caseTitle)}</td><td>${hnum(e.hours)}</td><td class="l" style="white-space:normal;font-size:12.5px;color:var(--text-2);min-width:260px">${esc(e.note)}</td></tr>`).join('');
      };
      draw();
      let t; $('#bSearch', d).oninput = e => { q = e.target.value; clearTimeout(t); t = setTimeout(draw, 120); };
      if ($('#bDel', d)) $('#bDel', d).onclick = () => openDelete({ importId: id }, title);
    });
  }
  function openDelete(scope, title) {
    const h = (Store.state.importHistory || []).find(x => x.id === scope.importId);
    const comp = h ? h.competence : scope.importId && scope.importId.startsWith('sem-registro-') ? scope.importId.slice(13) : null;
    openDrawer(`
      <div class="dh"><div style="flex:1"><h2>Excluir planilha</h2><div class="sub">${esc(title)}</div></div>${closeX}</div>
      <div class="db">
        <div id="delPrev"></div>
        ${comp ? `<label style="display:flex;gap:8px;align-items:flex-start"><input type="checkbox" id="delRec" style="margin-top:3px"><span>Excluir também os <b>valores recebidos</b> da competência ${mlabel(comp)} (todos os casos)</span></label>` : ''}
        <div class="note">Os lançamentos desta planilha saem do sistema e todos os indicadores são recalculados. O cadastro dos casos (área, tipo de horas, rateio) e dos advogados é mantido, para facilitar uma reimportação.</div>
      </div>
      <div class="df"><button class="btn" data-close>Cancelar</button><button class="btn danger" id="delGo">Excluir</button></div>`, d => {
      const prev = () => { const p = Engine.deletePreview(Store.state, scope, !!($('#delRec', d) || {}).checked); $('#delPrev', d).innerHTML = `<div class="stat-row"><div class="stat"><div class="l">Lançamentos</div><div class="v">${nf(0).format(p.entries)}</div></div><div class="stat"><div class="l">Horas</div><div class="v">${hrs(p.hours)}</div></div><div class="stat"><div class="l">Recebimentos</div><div class="v">${p.receipts}</div></div><div class="stat"><div class="l">Valor</div><div class="v">${brl(p.amount)}</div></div></div>`; };
      prev(); if ($('#delRec', d)) $('#delRec', d).onchange = prev;
      $('#delGo', d).onclick = () => armed($('#delGo', d), 'Clique de novo para confirmar', () => runDelete(scope, !!($('#delRec', d) || {}).checked));
    });
  }

  // ---------- Configurações: Calendário de horas · Valores fixos dos advogados · Regras ----------
  function vSettings() {
    ui.setTab = ui.setTab || 'calendar';
    const tabs = [['calendar', 'Calendário de horas'], ['costs', 'Valores fixos dos advogados'], ['rules', 'Regras de consolidação'], ['data', 'Dados importados']].concat(Auth.can('users') ? [['users', 'Usuários']] : []);
    if (ui.setTab === 'users' && !Auth.can('users')) ui.setTab = 'calendar';
    $('#view').innerHTML = `<div class="toggle" id="setTabs" style="align-self:flex-start">${tabs.map(([k, t]) => `<button type="button" data-t="${k}" class="${ui.setTab === k ? 'on' : ''}">${t}</button>`).join('')}</div><div id="setBody" style="display:flex;flex-direction:column;gap:18px"></div>`;
    $$('#setTabs button').forEach(b => b.onclick = () => { ui.setTab = b.dataset.t; vSettings(); });
    if (ui.setTab === 'calendar') vCalendar();
    else if (ui.setTab === 'costs') vCosts();
    else if (ui.setTab === 'data') vData();
    else if (ui.setTab === 'users') vUsers();
    else { $('#setBody').innerHTML = rulesCard(); bindRules(); }
  }

  // ----- Valores fixos dos advogados (pagamentos mensais) -----
  const lawyerActiveIn = (l, m) => (!l.start || l.start <= monthEnd(m)) && (!l.end || l.end >= m + '-01');
  function vCosts() {
    const st = Store.state;
    ui.costYear = ui.costYear || (ui.f.to || todayYM()).slice(0, 4);
    const y = ui.costYear, years = dataYears(); if (!years.includes(y)) years.unshift(y);
    const nY = String(+years[0] + 1); if (!years.includes(nY)) years.unshift(nY);
    const months = Array.from({ length: 12 }, (_, i) => y + '-' + pad2(i + 1));
    const rows = [...st.lawyers].sort((a, b) => (a.area || '').localeCompare(b.area || '') || a.name.localeCompare(b.name));
    Engine.useCalendar(st);
    const eff = (l, m) => Engine.lawyerCost(l, m + '-01', monthEnd(m));
    const colTot = months.map(m => rows.reduce((a, l) => a + eff(l, m), 0));
    const host = $('#setBody') || $('#view');
    host.innerHTML = `
      <div class="card"><div class="card-b" style="padding-top:16px;display:flex;gap:16px;flex-wrap:wrap;align-items:flex-end">
        <div style="flex:1;min-width:300px"><div style="font-weight:650;font-size:15px">Valores fixos pagos a cada advogado, mês a mês</div><div class="muted" style="font-size:13px">É o custo usado nos cálculos de custo dos casos e margem. Meses em branco usam o <b>custo mensal padrão</b> do advogado (em cinza). Meses antes da entrada ou depois da saída não têm custo (—); no mês de entrada/saída, o custo padrão é proporcional aos dias úteis trabalhados.</div></div>
        <div class="f"><label>Ano</label><select class="inp" id="costYear">${years.map(v => `<option${v === y ? ' selected' : ''}>${v}</option>`).join('')}</select></div>
        <div class="f"><label>&nbsp;</label><button class="btn" id="costImport">Importar planilha de pagamentos</button></div>
        <div class="f"><label>&nbsp;</label><button class="btn primary" id="costAdd">+ Adicionar pagamento</button></div>
        <div class="f"><label>&nbsp;</label><button class="btn danger" id="costClear" title="Zera o custo padrão e os valores de todos os meses de todos os advogados">Limpar todos os valores</button></div>
      </div></div>
      <div class="card"><div class="tbl-wrap"><table class="t" id="costTbl" style="font-size:13px"><thead><tr><th class="l" style="position:sticky;left:0;z-index:2">Advogado</th><th>Custo padrão</th>${months.map(m => `<th>${MONTHS[+m.slice(5) - 1]}</th>`).join('')}<th>Total ${y}</th></tr></thead><tbody>
        ${rows.map(l => `<tr data-l="${esc(l.name)}"><td class="l" style="position:sticky;left:0;background:var(--surface);z-index:1;min-width:190px"><div class="name">${esc(l.name)}</div><div class="muted" style="font-size:11.5px">${esc(l.area || '')}${l.start ? ' · desde ' + dmy(l.start) : ''}${l.end ? ' · até ' + dmy(l.end) : ''}</div></td>
          <td><input class="inp" type="number" min="0" step="0.01" style="width:104px;text-align:right" data-def="1" value="${+l.monthlyCost || ''}" placeholder="0,00"></td>
          ${months.map(m => { const has = l.costByMonth && l.costByMonth[m] != null, act = lawyerActiveIn(l, m), note = (l.costNotes || {})[m];
            return `<td>${act || has ? `<input class="inp" type="number" min="0" step="0.01" style="width:96px;text-align:right;${has ? 'font-weight:650' : ''}" data-m="${m}" value="${has ? l.costByMonth[m] : ''}" placeholder="${nf(2).format(+l.monthlyCost || 0)}" title="${esc(note || (has ? 'Valor do mês' : 'Em branco = custo padrão'))}">` : '<span class="muted" title="fora do período de atuação">—</span>'}</td>`; }).join('')}
          <td><b>${brl(months.reduce((a, m) => a + eff(l, m), 0))}</b></td></tr>`).join('')}
      </tbody><tfoot><tr><td class="l" style="position:sticky;left:0;background:var(--surface)">Total do escritório</td><td></td>${colTot.map(v => `<td>${brl(v)}</td>`).join('')}<td>${brl(colTot.reduce((a, b) => a + b, 0))}</td></tr></tfoot></table></div></div>
      <div class="note">Os valores ficam vinculados ao cadastro de cada advogado (aba <b>Advogados</b>, ficha → "Custo do mês"). Valor em negrito = pagamento informado para o mês; em branco = custo padrão. Para voltar ao padrão, apague o valor do mês. O total considera entrada/saída e o Calendário de horas.</div>`;
    $('#costYear').onchange = e => { ui.costYear = e.target.value; vCosts(); };
    $('#costAdd').onclick = () => openPayment();
    $('#costClear').onclick = () => armed($('#costClear'), 'Clique de novo para zerar tudo', async () => {
      const items = []; Store.state.lawyers.forEach(l => Object.keys(l.costByMonth || {}).forEach(m => items.push({ name: l.name, month: m, value: null })));
      if (items.length) await Store.saveCosts(items);
      for (const l of Store.state.lawyers.filter(x => +x.monthlyCost)) await Store.saveLawyer(Object.assign(clone(l), { monthlyCost: 0 }), l.name);
      toast('Valores dos advogados zerados'); vCosts();
    });
    $('#costImport').onclick = () => { const fi = $('#fileInput'); fi.onchange = () => { if (fi.files[0]) importCosts(fi.files[0]); fi.value = ''; }; fi.click(); };
    $$('#costTbl [data-m]').forEach(i => i.onchange = async () => {
      const name = i.closest('tr').dataset.l;
      try { await Store.saveCosts([{ name, month: i.dataset.m, value: i.value === '' ? null : Math.max(0, parseFloat(i.value) || 0) }]); toast('Valor salvo'); vCosts(); } catch (e) { toast('Erro: ' + e.message); }
    });
    $$('#costTbl [data-def]').forEach(i => i.onchange = async () => {
      const l = clone(Store.state.lawyers.find(x => x.name === i.closest('tr').dataset.l)); l.monthlyCost = Math.max(0, parseFloat(i.value) || 0);
      try { await Store.saveLawyer(l, l.name); toast('Custo padrão salvo'); vCosts(); } catch (e) { toast('Erro: ' + e.message); }
    });
  }
  // pagamento manual (um mês ou um intervalo de meses)
  function openPayment(pre) {
    pre = pre || {};
    const st = Store.state, m0 = pre.month || (ui.costYear || todayYM().slice(0, 4)) + '-' + (ui.f.to || todayYM()).slice(5, 7);
    openDrawer(`<div class="dh"><div style="flex:1"><h2>Adicionar pagamento</h2><div class="sub">Valor fixo pago ao advogado no(s) mês(es)</div></div>${closeX}</div>
      <div class="db"><div class="form">
        <div class="fld full"><label>Advogado</label><select class="inp" id="pyL">${[...st.lawyers].sort((a, b) => a.name.localeCompare(b.name)).map(l => `<option${pre.name === l.name ? ' selected' : ''}>${esc(l.name)}</option>`).join('')}</select></div>
        <div class="fld"><label>Mês</label><input class="inp" type="month" id="pyFrom" value="${m0}"></div>
        <div class="fld"><label>Até o mês (opcional)</label><input class="inp" type="month" id="pyTo" placeholder="mesmo mês"></div>
        <div class="fld"><label>Valor (R$)</label><input class="inp" type="number" min="0" step="0.01" id="pyVal"></div>
        <div class="fld"><label>Composição / observação</label><input class="inp" id="pyNote" placeholder="Ex.: 18.000 + seguro 412,80 + OAB 104,87"></div>
      </div><div class="note">Informe um intervalo para repetir o mesmo valor em vários meses (ex.: reajuste a partir de junho). O valor substitui o custo padrão nesses meses.</div><div id="pyPrev" class="muted" style="font-size:12.5px"></div></div>
      <div class="df"><button class="btn" data-close>Cancelar</button><button class="btn primary" id="pySave">Salvar pagamento</button></div>`, d => {
      $('#pySave', d).onclick = async () => {
        const from = $('#pyFrom', d).value, to = $('#pyTo', d).value || from, v = parseFloat($('#pyVal', d).value);
        if (!from || isNaN(v) || v < 0) { toast('Informe o mês e o valor'); return; }
        if (to < from) { toast('O mês final deve ser depois do inicial'); return; }
        const items = Engine.monthsIn(from + '-01', to + '-01').map(m => ({ name: $('#pyL', d).value, month: m, value: v, note: $('#pyNote', d).value }));
        try { await Store.saveCosts(items); closeDrawer(); toast(items.length + ' mês(es) atualizado(s)'); ui.costYear = from.slice(0, 4); vSettings(); } catch (e) { toast('Erro: ' + e.message); }
      };
    });
  }
  // ----- importação da planilha de pagamentos com vínculo ao cadastro de advogados -----
  const PT_MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  function headerMonth(h) {
    if (h == null || h === '') return null;
    if (typeof h === 'number' && h > 30000 && h < 80000) { const d = new Date(Date.UTC(1899, 11, 30) + h * 86400000); return { m: d.getUTCMonth() + 1, y: d.getUTCFullYear() }; }
    const t = norm(h).replace(/[^a-z0-9/ -]/g, ' ').trim();
    let x = t.match(/^(\d{1,2})[/-](\d{4})$/); if (x) return { m: +x[1], y: +x[2] };
    x = t.match(/^(\d{4})[/-](\d{1,2})$/); if (x) return { m: +x[2], y: +x[1] };
    const i = PT_MONTHS.findIndex(p => t.startsWith(p)); if (i >= 0) { const yy = t.match(/(\d{4})|\b(\d{2})\b/); return { m: i + 1, y: yy ? (yy[1] ? +yy[1] : 2000 + +yy[2]) : null }; }
    return null;
  }
  function lev(a, b) { const d = Array.from({ length: a.length + 1 }, (_, i) => [i]); for (let j = 1; j <= b.length; j++) d[0][j] = j; for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return d[a.length][b.length]; }
  function matchLawyer(raw) {
    const toks = norm(String(raw || '').replace(/^\s*(dra?|sra?)\.?\s*/i, '')).replace(/[^a-z ]/g, ' ').split(/\s+/).filter(t => t.length > 2 && !['dra', 'dr', 'sr', 'sra', 'adv'].includes(t));
    if (!toks.length) return '';
    let best = '', bestS = 0, tie = false;
    for (const l of Store.state.lawyers) {
      const lt = norm(l.name).split(/\s+/); let sc = 0;
      for (const t of toks) { if (lt.includes(t)) sc += 2; else if (lt.some(w => w.length > 3 && t.length > 3 && (w.startsWith(t) || lev(w, t) <= 1))) sc += 1; }
      if (sc > bestS) { best = l.name; bestS = sc; tie = false; } else if (sc && sc === bestS) tie = true;
    }
    return bestS && !tie ? best : '';
  }
  async function importCosts(file) {
    let grid;
    try { grid = await XLSX_LITE.readFirstSheet(await file.arrayBuffer()); } catch (e) { toast('Não foi possível ler a planilha: ' + e.message); return; }
    grid = grid.filter(r => r && r.some(v => v != null && v !== ''));
    if (!grid.length) { toast('Planilha vazia'); return; }
    const width = Math.max(...grid.map(r => r.length));
    const isNum = v => typeof v === 'number' || (typeof v === 'string' && /^\s*-?[\d.]+(,\d+)?\s*$/.test(v));
    const toNum = v => typeof v === 'number' ? v : parseFloat(String(v).replace(/\./g, '').replace(',', '.'));
    // cabeçalho = primeira linha com algum mês reconhecido (ou a primeira linha)
    let hIdx = grid.findIndex(r => r.some(v => headerMonth(v))); if (hIdx < 0) hIdx = 0;
    const header = grid[hIdx] || [];
    const headTxt = header.map(v => norm(v));
    // formato "longo": Advogado | Mês | Valor
    const cName = headTxt.findIndex(h => /advogad|nome|profissional/.test(h)), cMonth = headTxt.findIndex(h => /^mes|^mês|compet|referenc|data/.test(h)), cVal = headTxt.findIndex(h => /valor|custo|pagamento|total|salari/.test(h));
    const year = (ui.costYear || todayYM().slice(0, 4));
    let model;
    if (cName >= 0 && cMonth >= 0 && cVal >= 0) {
      const cNote = headTxt.findIndex(h => /obs|compos|descri/.test(h));
      model = { kind: 'long', rows: grid.slice(hIdx + 1).map(r => { const hm = headerMonth(r[cMonth]); return { raw: String(r[cName] || '').trim(), lawyer: matchLawyer(r[cName]), month: hm ? (hm.y || year) + '-' + pad2(hm.m) : '', value: isNum(r[cVal]) ? toNum(r[cVal]) : null, note: cNote >= 0 && r[cNote] != null ? String(r[cNote]) : '' }; }).filter(r => r.raw && r.value != null) };
    } else {
      // formato "largo": uma linha por advogado, uma coluna por mês
      let nameCol = 0, bestTxt = -1;
      for (let c = 0; c < width; c++) { const n = grid.slice(hIdx + 1).filter(r => typeof r[c] === 'string' && /[a-z]/i.test(r[c]) && !isNum(r[c])).length; if (n > bestTxt) { bestTxt = n; nameCol = c; } }
      const body = grid.slice(hIdx + 1).filter(r => typeof r[nameCol] === 'string' && r[nameCol].trim());
      const cols = [];
      for (let c = 0; c < width; c++) {
        if (c === nameCol) continue;
        const nums = body.filter(r => isNum(r[c])).length; if (!nums) continue;
        const hm = headerMonth(header[c]);
        cols.push({ c, label: header[c] != null && header[c] !== '' ? String(header[c]) : 'Coluna ' + String.fromCharCode(65 + (c % 26)) + ' (sem título)', month: hm ? (hm.y || year) + '-' + pad2(hm.m) : '', guess: !!hm });
      }
      const total = /^(total|tributario|societario|civil|contencioso|trabalhista|soma)/;
      model = { kind: 'wide', cols, rows: body.map(r => ({ raw: r[nameCol].trim(), lawyer: total.test(norm(r[nameCol]).trim()) ? '' : matchLawyer(r[nameCol]), note: '', vals: cols.map(k => isNum(r[k.c]) ? toNum(r[k.c]) : null), noteCells: cols.map(() => null), comp: r.filter((v, i) => i !== nameCol && typeof v === 'string' && /[+=]/.test(v)).join(' ') })) };
    }
    openCostImport(file.name, model);
  }
  function openCostImport(fileName, model) {
    const lawOpts = sel => `<option value="">— ignorar linha —</option>${[...Store.state.lawyers].sort((a, b) => a.name.localeCompare(b.name)).map(l => `<option${l.name === sel ? ' selected' : ''}>${esc(l.name)}</option>`).join('')}`;
    const draw = d => {
      const W = model.kind === 'wide';
      const items = collect();
      $('#ciBody', d).innerHTML = `
        <div class="note">${W ? 'Planilha com <b>um advogado por linha e um mês por coluna</b>. Confira o mês de cada coluna e o advogado de cada linha.' : 'Planilha com colunas <b>Advogado, Mês e Valor</b>. Confira o advogado de cada linha.'} Os valores serão gravados como <b>custo do mês</b> no cadastro do advogado.</div>
        ${W ? `<div class="sec"><h4>Colunas → mês</h4><div style="display:flex;flex-wrap:wrap;gap:10px">${model.cols.map((k, i) => `<div class="f"><label title="${esc(k.label)}">${esc(k.label.length > 22 ? k.label.slice(0, 21) + '…' : k.label)}</label><input class="inp" type="month" data-col="${i}" value="${k.month}" style="${k.month ? '' : 'border-style:dashed'}" title="Em branco = ignorar coluna"></div>`).join('')}</div><div class="muted" style="font-size:12px;margin-top:6px">Coluna sem mês = ignorada. Colunas sem título normalmente são valores-base; associe a um mês se fizer sentido.</div></div>` : ''}
        <div class="sec"><h4>Linhas → advogado</h4><div class="tbl-wrap"><table class="t" style="font-size:12.5px"><thead><tr><th class="l">Na planilha</th><th class="l">Advogado no cadastro</th>${W ? model.cols.map(k => `<th>${k.month ? mlabel(k.month) : '<span class="muted">ignorar</span>'}</th>`).join('') : '<th>Mês</th><th>Valor</th>'}</tr></thead><tbody>
          ${model.rows.map((r, i) => `<tr style="${r.lawyer ? '' : 'opacity:.6'}"><td class="l wrap" style="min-width:150px">${esc(r.raw)}${r.comp ? `<div class="muted" style="font-size:11px">${esc(r.comp.slice(0, 80))}</div>` : ''}</td><td class="l"><select class="inp" data-row="${i}" style="min-width:200px">${lawOpts(r.lawyer)}</select></td>
            ${W ? r.vals.map((v, j) => `<td class="${model.cols[j].month ? '' : 'muted'}">${v == null ? '—' : nf(2).format(v)}</td>`).join('') : `<td>${r.month ? mlabel(r.month) : '<span class="neg">?</span>'}</td><td>${nf(2).format(r.value)}</td>`}</tr>`).join('')}
        </tbody></table></div></div>
        <div class="note ${items.length ? '' : 'warn'}"><b>${items.length}</b> valor(es) serão gravados em <b>${new Set(items.map(x => x.name)).size}</b> advogado(s)${items.length ? ': ' + [...new Set(items.map(x => x.month))].sort().map(mlabel).join(', ') : ''}.</div>`;
      $$('[data-col]', d).forEach(i => i.onchange = () => { model.cols[+i.dataset.col].month = i.value; draw(d); });
      $$('[data-row]', d).forEach(s2 => s2.onchange = () => { model.rows[+s2.dataset.row].lawyer = s2.value; draw(d); });
    };
    const collect = () => {
      const out = [];
      if (model.kind === 'wide') model.rows.forEach(r => { if (!r.lawyer) return; r.vals.forEach((v, j) => { const m = model.cols[j].month; if (m && v != null) out.push({ name: r.lawyer, month: m, value: v, note: r.comp ? r.comp.slice(0, 200) : 'Importado de ' + fileName }); }); });
      else model.rows.forEach(r => { if (r.lawyer && r.month && r.value != null) out.push({ name: r.lawyer, month: r.month, value: r.value, note: r.note || 'Importado de ' + fileName }); });
      // último valor vence se repetido
      const map = new Map(); out.forEach(x => map.set(x.name + '|' + x.month, x)); return [...map.values()];
    };
    openDrawer(`<div class="dh"><div style="flex:1"><h2>Importar planilha de pagamentos</h2><div class="sub">${esc(fileName)}</div></div>${closeX}</div>
      <div class="db" id="ciBody"></div>
      <div class="df"><button class="btn" data-close>Cancelar</button><button class="btn primary" id="ciSave">Gravar valores</button></div>`, d => {
      d.style.width = 'min(1100px,100vw)';
      draw(d);
      $('#ciSave', d).onclick = async () => {
        const items = collect(); if (!items.length) { toast('Nenhum valor para gravar — vincule linhas e meses'); return; }
        try { await Store.saveCosts(items); closeDrawer(); toast(items.length + ' valor(es) gravado(s)'); ui.costYear = items.map(x => x.month).sort()[0].slice(0, 4); vSettings(); } catch (e) { toast('Erro: ' + e.message); }
      };
    });
  }

  // ---------- Calendário de horas: regra macro de cada mês ----------
  const calCfg = m => Object.assign({ dailyHours: (Store.state.settings || {}).defaultDailyHours || 6, workdays: null, holidaysAdded: [], holidaysRemoved: [], reviewed: false, reviewedAt: null }, clone((Store.state.calendar || {})[m] || {}));
  const WEEK = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
  const wdName = s => WEEK[new Date(s + 'T12:00:00Z').getUTCDay()];
  function vCalendar() {
    ui.calYear = ui.calYear || (ui.f.to || todayYM()).slice(0, 4);
    const y = ui.calYear, years = dataYears(); if (!years.includes(y)) years.unshift(y);
    const nY = String(+years[0] + 1); if (!years.includes(nY)) years.unshift(nY);
    const months = Array.from({ length: 12 }, (_, i) => y + '-' + pad2(i + 1));
    const C = months.map(m => Engine.calendarMonth(Store.state, m));
    const activeLaw = Store.state.lawyers.filter(l => l.includeInReports !== false);
    const pendN = C.filter(c => !c.reviewed).length;
    ($('#setBody') || $('#view')).innerHTML = `
      <div class="card"><div class="card-b" style="padding-top:16px;display:flex;gap:16px;flex-wrap:wrap;align-items:flex-end">
        <div style="flex:1;min-width:280px"><div style="font-weight:650;font-size:15px">Regra macro de horas por mês</div><div class="muted" style="font-size:13px">Horas/dia é fixa para todos (${nf(0).format((Store.state.settings || {}).defaultDailyHours || 6)} h); o que muda é o número de dias úteis. Dias úteis = dias de semana − feriados (nacionais já incluídos; adicione os locais, pontes e recessos ou desconsidere algum). Potencial do advogado no mês = dias úteis × horas/dia, salvo férias informadas na ficha do advogado.</div></div>
        <div class="f"><label>Ano</label><select class="inp" id="calYear">${years.map(v => `<option${v === y ? ' selected' : ''}>${v}</option>`).join('')}</select></div>
        <div class="f"><label>&nbsp;</label><button class="btn" id="calReviewAll">Marcar ${y} como revisado</button></div>
      </div></div>
      <div class="card" id="calCard"><div class="tbl-wrap"><table class="t" id="calTbl"><thead><tr><th class="l">Mês</th><th>Dias de semana</th><th class="l">Feriados em dias úteis</th><th>Dias úteis (calculado)</th><th>Dias úteis considerados</th><th>Potencial por advogado (× ${nf(0).format((Store.state.settings || {}).defaultDailyHours || 6)} h)</th><th>Advogados no mês</th><th>Potencial do escritório</th><th class="l">Situação</th><th></th></tr></thead><tbody>
        ${C.map(c => { const hol = c.holidays.filter(h => h.weekday && !h.removed);
          const per = activeLaw.map(l => { const lm = Engine.lawyerMonth(Store.state, l, c.month); return { l, lm }; }).filter(x => x.lm.hours > 0 || x.lm.override != null);
          const office = per.reduce((a, x) => a + x.lm.hours, 0);
          const partial = per.filter(x => x.lm.hours < c.potential - 0.01);
          const why = x => x.lm.override != null ? 'férias/ajuste' : (x.l.start && x.l.start > c.month + '-01' ? 'entrada em ' + dmy(x.l.start) : x.l.end && x.l.end < monthEnd(c.month) ? 'saída em ' + dmy(x.l.end) : '');
          const tip = per.map(x => `${x.l.name}: ${nf(1).format(x.lm.days)} dias · ${hnum(x.lm.hours)} h${why(x) ? ' (' + why(x) + ')' : ''}`).join('\n');
          const open = (ui.calOpen || new Set()).has(c.month);
          return `<tr data-m="${c.month}">
          <td class="l"><b>${MONTH_NAMES[+c.month.slice(5) - 1]}</b></td><td>${c.weekdays}</td>
          <td class="l wrap" style="min-width:200px;font-size:12.5px">${hol.length ? hol.map(h => `${dmy(h.date).slice(0, 5)} ${esc(h.name || '')}${h.kind === 'adicional' ? ' <span class="tag cli">adicional</span>' : ''}`).join('<br>') : '<span class="muted">—</span>'}${c.holidays.some(h => h.removed) ? `<div class="muted">${c.holidays.filter(h => h.removed).length} desconsiderado(s)</div>` : ''}</td>
          <td>${c.autoDays}</td>
          <td><input class="inp" style="width:80px;text-align:right" type="number" min="0" max="31" step="0.5" data-wd="${c.month}" value="${c.workdays != null ? c.workdays : ''}" placeholder="${c.autoDays}"></td>
          <td><b>${hnum(c.potential)} h</b></td>
          <td><button class="btn ghost" data-advs="${c.month}" title="${esc(tip)}" style="padding:0 8px"><b>${per.length}</b>${partial.length ? ` <span class="muted" style="font-size:12px">(${partial.length} parcial)</span>` : ''} ${open ? '▴' : '▾'}</button></td>
          <td>${hnum(office)} h</td>
          <td class="l">${c.reviewed ? `<span class="pill good" title="${c.reviewedAt ? 'revisado em ' + new Date(c.reviewedAt).toLocaleString('pt-BR') : ''}">Revisado</span>` : '<span class="pill warn">A revisar</span>'}</td>
          <td><button class="btn" data-calopen="${c.month}">Feriados e detalhes</button></td></tr>${open ? `<tr class="detail"><td colspan="10" style="background:var(--surface-2);white-space:normal;padding:10px 16px;text-align:left">
            <div style="font-size:12.5px;margin-bottom:6px"><b>${MONTH_NAMES[+c.month.slice(5) - 1]}:</b> ${per.length} advogado(s) considerados · ${nf(1).format(c.days)} dias úteis × ${nf(0).format(c.dailyHours)} h = ${hnum(c.potential)} h por advogado em mês completo</div>
            <table class="t" style="width:auto;min-width:min(640px,100%);background:var(--surface);border:1px solid var(--border);border-radius:10px;font-size:12.5px"><thead><tr><th class="l">Advogado</th><th class="l">Área</th><th>Dias úteis</th><th>Horas úteis</th><th class="l">Observação</th></tr></thead><tbody>
            ${per.map(x => `<tr><td class="l">${esc(x.l.name)}</td><td class="l">${esc(x.l.area || '')}</td>
              <td><input class="inp" type="number" min="0" max="31" step="0.5" style="width:84px;text-align:right" data-ld="${esc(x.l.name)}" data-mm="${c.month}" value="${x.lm.override != null ? x.lm.override : ''}" placeholder="${nf(1).format(x.lm.autoDays)}" title="Dias úteis do advogado no mês (em branco = automático: ${nf(1).format(x.lm.autoDays)})"></td>
              <td><input class="inp" type="number" min="0" step="0.5" style="width:90px;text-align:right;font-weight:650" data-lhh="${esc(x.l.name)}" data-mm="${c.month}" value="${x.lm.override != null ? Math.round(x.lm.hours * 100) / 100 : ''}" placeholder="${nf(1).format(x.lm.autoHours)}" title="Horas úteis do mês = dias × ${nf(0).format(c.dailyHours)} h"></td>
              <td class="l muted">${why(x) || 'mês completo'}${x.lm.override != null ? ` <button class="btn ghost" data-lreset="${esc(x.l.name)}" data-mm="${c.month}" style="height:24px;padding:0 6px;font-size:12px" title="Voltar ao cálculo automático">↺ automático</button>` : ''}</td></tr>`).join('')}
            </tbody><tfoot><tr><td class="l">Total do escritório</td><td></td><td></td><td>${hnum(office)} h</td><td></td></tr></tfoot></table>
            <div class="muted" style="font-size:12px;margin-top:6px">Edite os <b>dias úteis</b> ou as <b>horas úteis</b> de um advogado neste mês (férias, ausências, meio período). Em branco = automático pelo calendário e pelas datas de entrada/saída. O ajuste também aparece na ficha do advogado.</div>
            ${(() => { const out = activeLaw.filter(l => !per.some(x => x.l === l)); return out.length ? `<div class="muted" style="font-size:12px;margin-top:6px">Fora deste mês (antes da entrada ou depois da saída): ${out.map(l => esc(l.name.split(' ')[0])).join(', ')}.</div>` : ''; })()}
          </td></tr>` : ''}`; }).join('')}
      </tbody></table></div></div>
      <div class="note">Os meses já vêm pré-preenchidos com os feriados nacionais. Ajuste o que for preciso (feriados municipais, pontes, recesso) e marque como revisado — ao calcular uma nova consolidação o sistema pergunta se o calendário do mês foi conferido.${pendN ? ` <b>${pendN} mês(es) de ${y} ainda não revisado(s).</b>` : ''}</div>`;
    $('#calYear').onchange = e => { ui.calYear = e.target.value; vCalendar(); };
    const save = async (m, mut) => { const cfg = calCfg(m); mut(cfg); cfg.reviewed = cfg.reviewed || false; try { await Store.saveCalendarMonth(m, cfg); vCalendar(); if (ui.R) Store.compute(ui.f).then(R => { ui.R = R; }); } catch (e) { toast('Erro: ' + e.message); } };
    $$('#calTbl [data-wd]').forEach(i => i.onchange = () => save(i.dataset.wd, c => { c.workdays = i.value === '' ? null : Math.max(0, parseFloat(i.value) || 0); }));
    const setLawDays = async (name, m, days) => {
      const l = clone(Store.state.lawyers.find(x => x.name === name)); if (!l) return;
      l.daysOverride = l.daysOverride || {};
      if (days == null) delete l.daysOverride[m]; else l.daysOverride[m] = Math.round(Math.max(0, days) * 100) / 100;
      try { await Store.saveLawyer(l, name); toast('Horas de ' + name.split(' ')[0] + ' atualizadas'); vCalendar(); if (ui.R) Store.compute(ui.f).then(R => { ui.R = R; }); } catch (e) { toast('Erro: ' + e.message); }
    };
    const dailyH = (Store.state.settings || {}).defaultDailyHours || 6;
    $$('#calTbl [data-ld]').forEach(i => i.onchange = () => setLawDays(i.dataset.ld, i.dataset.mm, i.value === '' ? null : parseFloat(i.value) || 0));
    $$('#calTbl [data-lhh]').forEach(i => i.onchange = () => setLawDays(i.dataset.lhh, i.dataset.mm, i.value === '' ? null : (parseFloat(i.value) || 0) / dailyH));
    $$('#calTbl [data-lreset]').forEach(b => b.onclick = () => setLawDays(b.dataset.lreset, b.dataset.mm, null));
    $$('#calTbl [data-advs]').forEach(b => b.onclick = () => { ui.calOpen = ui.calOpen || new Set(); const k = b.dataset.advs; ui.calOpen.has(k) ? ui.calOpen.delete(k) : ui.calOpen.add(k); vCalendar(); });
    $$('#calTbl [data-calopen]').forEach(b => b.onclick = () => openCalMonth(b.dataset.calopen, () => vCalendar()));
    $('#calReviewAll').onclick = () => armed($('#calReviewAll'), 'Clique de novo para confirmar', async () => { for (const m of months) { const c = calCfg(m); if (!c.reviewed) { c.reviewed = true; c.reviewedAt = new Date().toISOString(); await Store.saveCalendarMonth(m, c); } } toast('Calendário de ' + y + ' marcado como revisado'); vCalendar(); });
  }
  // detalhes do mês: feriados (desconsiderar/adicionar), dias úteis, horas/dia e revisão
  function openCalMonth(m, after, opts) {
    opts = opts || {};
    let cfg = calCfg(m);
    const draw = d => {
      Store.state.calendar = Store.state.calendar || {};
      const preview = Engine.calendarMonth(Object.assign({}, Store.state, { calendar: Object.assign({}, Store.state.calendar, { [m]: cfg }) }), m);
      $('#calBody', d).innerHTML = `
        <div class="stat-row"><div class="stat"><div class="l">Dias de semana</div><div class="v">${preview.weekdays}</div></div><div class="stat"><div class="l">Feriados em dias úteis</div><div class="v">${preview.holidays.filter(h => h.weekday && !h.removed).length}</div></div><div class="stat"><div class="l">Dias úteis</div><div class="v">${nf(1).format(preview.days)}</div></div><div class="stat"><div class="l">Potencial por advogado</div><div class="v">${hnum(preview.potential)} h</div></div></div>
        <div class="sec"><h4>Feriados do mês</h4><div class="tbl-wrap"><table class="t"><thead><tr><th class="l">Data</th><th class="l">Feriado</th><th class="l">Tipo</th><th class="l">Considerar</th></tr></thead><tbody>
          ${preview.holidays.map(h => `<tr style="${h.removed ? 'opacity:.55' : ''}"><td class="l">${dmy(h.date)} <span class="muted">${wdName(h.date)}</span></td><td class="l">${esc(h.name || '')}${h.weekday ? '' : ' <span class="muted">(fim de semana)</span>'}</td><td class="l">${h.kind === 'nacional' ? '<span class="tag">Nacional</span>' : '<span class="tag cli">Adicional</span>'}</td>
            <td class="l">${h.kind === 'nacional' ? `<div class="seg sm" data-hn="${h.date}"><button type="button" data-v="1" class="${h.removed ? '' : 'on'}">Sim</button><button type="button" data-v="0" class="${h.removed ? 'on off' : ''}">Não</button></div>` : `<button class="btn ghost danger" data-hdel="${h.date}">Remover</button>`}</td></tr>`).join('') || '<tr><td class="l muted" colspan="4">Nenhum feriado nacional neste mês.</td></tr>'}
        </tbody></table></div>
        <div style="display:flex;gap:8px;align-items:flex-end;margin-top:10px;flex-wrap:wrap"><div class="f"><label>Data</label><input class="inp" type="date" id="hNewD" min="${m}-01" max="${monthEnd(m)}"></div><div class="f" style="flex:1;min-width:180px"><label>Descrição</label><input class="inp" id="hNewN" placeholder="Ex.: Aniversário da cidade, ponte, recesso"></div><button class="btn" id="hAdd">+ Adicionar feriado</button></div></div>
        <div class="sec"><h4>Regra do mês</h4><div class="form">
          <div class="fld"><label>Dias úteis considerados</label><input class="inp" type="number" min="0" max="31" step="0.5" id="cWd" value="${cfg.workdays != null ? cfg.workdays : ''}" placeholder="${preview.autoDays} (calculado)"><span class="muted" style="font-size:12px">Em branco = calculado pelos feriados acima.</span></div>
          <div class="fld"><label>Horas/dia</label><input class="inp" disabled value="${nf(0).format(preview.dailyHours)} h (fixo para todos)"></div>
        </div></div>
        <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="cRev" ${cfg.reviewed ? 'checked' : ''}> Calendário deste mês revisado</label>`;
      $$('[data-hn]', d).forEach(g => g.querySelectorAll('button').forEach(b => b.onclick = () => { const dt = g.dataset.hn; cfg.holidaysRemoved = (cfg.holidaysRemoved || []).filter(x => x !== dt); if (b.dataset.v === '0') cfg.holidaysRemoved.push(dt); draw(d); }));
      $$('[data-hdel]', d).forEach(b => b.onclick = () => { cfg.holidaysAdded = (cfg.holidaysAdded || []).filter(h => h.date !== b.dataset.hdel); draw(d); });
      $('#hAdd', d).onclick = () => { const dt = $('#hNewD', d).value; if (!dt || !dt.startsWith(m)) { toast('Escolha uma data dentro do mês'); return; } cfg.holidaysAdded = (cfg.holidaysAdded || []).filter(h => h.date !== dt).concat([{ date: dt, name: $('#hNewN', d).value.trim() || 'Feriado adicional' }]); draw(d); };
      $('#cWd', d).onchange = e => { cfg.workdays = e.target.value === '' ? null : Math.max(0, parseFloat(e.target.value) || 0); draw(d); };
      $('#cRev', d).onchange = e => { cfg.reviewed = e.target.checked; };
    };
    openDrawer(`
      <div class="dh"><div style="flex:1"><h2>${opts.title || 'Calendário de horas · ' + MONTH_NAMES[+m.slice(5) - 1] + ' de ' + m.slice(0, 4)}</h2><div class="sub">${opts.sub || 'Feriados e dias úteis do mês'}</div></div>${closeX}</div>
      <div class="db" id="calBody"></div>
      <div class="df">${opts.footer || `<button class="btn" data-close>Cancelar</button><button class="btn primary" id="calSave">Salvar</button>`}</div>`, d => {
      draw(d);
      const persist = async markReviewed => { if (markReviewed) { cfg.reviewed = true; } if (cfg.reviewed && !cfg.reviewedAt) cfg.reviewedAt = new Date().toISOString(); if (!cfg.reviewed) cfg.reviewedAt = null; await Store.saveCalendarMonth(m, cfg); };
      if ($('#calSave', d)) $('#calSave', d).onclick = async () => { try { await persist(false); closeDrawer(); toast('Calendário salvo'); after && after(); } catch (e) { toast('Erro: ' + e.message); } };
      if (opts.bind) opts.bind(d, persist);
    });
  }

  // ---------- Advogados ----------
  function vLawyers(R) {
    const st = Store.state, byName = new Map(R.lawyers.map(r => [r.name, r]));
    const from = R.period.from, to = R.period.to, months = Engine.monthsIn(from, to), single = months.length === 1;
    const plabel = single ? mlabel(months[0]) : `${mlabel(months[0])} a ${mlabel(months[months.length - 1])}`;
    Engine.useCalendar(st);
    const calDays = Engine.businessDays(from, to), daily = (st.settings || {}).defaultDailyHours || 6;
    const rows = [...st.lawyers].sort((a, b) => (a.area || '').localeCompare(b.area || '') || a.name.localeCompare(b.name));
    $('#view').innerHTML = `
      ${card('tLaw', 'Cadastro de advogados', `${single ? '' : 'período '}${plabel}: ${nf(1).format(calDays)} dias úteis × ${nf(0).format(daily)} h/dia (Calendário de horas)`, `<div class="tbl-wrap"><table class="t"><thead><tr><th class="l">Advogado</th><th class="l">Área</th><th>Dias úteis (${plabel})</th><th>Horas ${single ? 'do mês' : 'do período'}</th><th>Custo mensal padrão</th><th>Custo ${single ? 'em ' + plabel : 'no período'}</th><th class="l">Atuação</th><th>Lançadas no período</th></tr></thead><tbody>${rows.map(l => {
        const r = byName.get(l.name);
        Engine.useCalendar(st);
        const lp = Engine.lawyerPotential(l, from, to), cost = Engine.lawyerCost(l, from, to);
        const adj = months.some(m => l.daysOverride && l.daysOverride[m] != null && l.daysOverride[m] !== '');
        const costSpecific = months.some(m => l.costByMonth && l.costByMonth[m] != null);
        return `<tr class="clickable" data-l="${esc(l.name)}"><td class="l"><span class="av" style="background:${avColor(l.name)};display:inline-grid;margin-right:8px;vertical-align:middle">${esc(initials(l.name))}</span><span class="name">${esc(l.name)}</span>${l.includeInReports === false ? ' <span class="tag">fora dos relatórios</span>' : ''}</td><td class="l">${areaTag(l.area)}</td>
          <td>${nf(1).format(lp.days)}${adj ? ' <span class="tag adm" title="dias ajustados na ficha (férias/ausência)">férias/ajuste</span>' : ''}</td><td>${hnum(lp.potential)} h</td>
          <td>${brl(+l.monthlyCost || 0)}</td><td>${brl(cost)}${costSpecific ? ' <span class="muted" title="há valor específico de mês no período">●</span>' : ''}</td>
          <td class="l muted">${l.start ? 'desde ' + dmy(l.start) : ''}${l.start && l.end ? ' · ' : ''}${l.end ? 'até ' + dmy(l.end) : ''}${!l.start && !l.end ? '—' : ''}</td><td>${r ? hrs(r.totalHours) + ' · ' + pct(r.utilization) : '<span class="muted">inativo</span>'}</td></tr>`;
      }).join('')}</tbody></table></div>`, '<button class="btn" id="newLawyer">+ Novo advogado</button>')}
      <div class="note">A tabela segue o <b>filtro de período</b> do topo (por padrão, o mês vigente); com mais de um mês, dias úteis, horas e custo somam o período inteiro. Horas = <b>dias úteis × ${nf(0).format(daily)} h</b>; os dias úteis vêm do <b>Calendário de horas</b> e das datas de entrada/saída, e as férias são informadas na ficha do advogado (mês a mês, conforme o período filtrado).</div>`;
    $$('#tLaw tr[data-l]').forEach(tr => tr.onclick = () => openLawyer(tr.dataset.l));
    $('#newLawyer').onclick = () => openLawyer(null);
  }

  function lawyerMonthRow(l, m) {
    const lm = Engine.lawyerMonth(Store.state, l, m), cal = Engine.calendarMonth(Store.state, m);
    return `<tr><td class="l">${mlabel(m)}</td><td class="muted">${nf(1).format(cal.days)}</td>
      <td><input class="inp" style="width:90px;text-align:right" type="number" step="0.5" min="0" max="31" data-days="${m}" value="${lm.override != null ? lm.override : ''}" placeholder="${nf(1).format(lm.autoDays)}"></td>
      <td data-hrs="${m}"><b>${hnum(lm.hours)} h</b></td>
      <td><input class="inp" style="width:130px;text-align:right" type="number" step="0.01" min="0" data-cost="${m}" value="${l.costByMonth[m] != null ? l.costByMonth[m] : ''}" placeholder="${nf(2).format(+l.monthlyCost || 0)}"></td>
      <td class="l muted" style="font-size:12px">${lm.override != null ? 'férias/ausência' : 'automático'}</td></tr>`;
  }
  // meses exibidos na ficha do advogado = meses do filtro de período (por padrão, o mês vigente)
  function lawyerMonths() {
    const from = ui.f.from || todayYM() + '-01', to = ui.f.to || monthEnd(todayYM());
    return Engine.monthsIn(from, to);
  }
  function openLawyer(name) {
    const st = Store.state, isNew = name == null;
    const l = isNew ? { name: '', area: '', dailyHours: null, monthHours: {}, monthlyCost: 0, costByMonth: {}, start: null, end: null, daysOverride: {}, includeInReports: true } : clone(st.lawyers.find(x => x.name === name));
    if (!l) return;
    l.costByMonth = l.costByMonth || {}; l.daysOverride = l.daysOverride || {}; l.monthHours = l.monthHours || {};

    const R = (ui.R.lawyers || []).find(x => x.name === name);
    const months = lawyerMonths();
    const cases = isNew ? [] : ui.R.cases.filter(c => c.lawyers[name]).map(c => ({ c, h: c.lawyers[name] })).sort((a, b) => b.h - a.h);
    openDrawer(`
      <div class="dh"><span class="av" style="width:40px;height:40px;font-size:14px;background:${avColor(l.name || '?')}">${esc(initials(l.name || '?'))}</span><div style="flex:1"><h2>${isNew ? 'Novo advogado' : esc(l.name)}</h2><div class="sub">${esc(l.area || '')}</div></div>${closeX}</div>
      <div class="db">
        ${R ? `<div class="stat-row"><div class="stat"><div class="l">Horas lançadas</div><div class="v">${hrs(R.totalHours)}</div></div><div class="stat"><div class="l">Aproveitamento</div><div class="v">${pct(R.utilization)}</div></div><div class="stat"><div class="l">Receita rateada</div><div class="v">${brl(R.revenue)}</div></div><div class="stat"><div class="l">Margem</div><div class="v ${R.margin < 0 ? 'neg' : ''}">${brl(R.margin)}</div></div></div>` : ''}
        <div class="sec"><h4>Dados</h4><div class="form">
          <div class="fld full"><label>Nome (igual ao Time Sheet)</label><input class="inp" id="lName" value="${esc(l.name)}"></div>
          <div class="fld"><label>Área</label><input class="inp" id="lArea" list="dlAreas2" value="${esc(l.area || '')}"><datalist id="dlAreas2">${allAreas().map(a => `<option value="${esc(a)}">`).join('')}</datalist></div>
          <div class="fld"><label>Horas por dia</label><input class="inp" disabled value="${nf(0).format((st.settings || {}).defaultDailyHours || 6)} h (regra do escritório)"></div>
          <div class="fld"><label>Custo mensal padrão (R$)</label><input class="inp" id="lCost" type="number" step="0.01" min="0" value="${l.monthlyCost || 0}"></div>
          <div class="fld"><label>Incluir nos relatórios</label><div class="toggle" id="lInc"><button type="button" data-v="1" class="${l.includeInReports !== false ? 'on' : ''}">Sim</button><button type="button" data-v="0" class="${l.includeInReports === false ? 'on' : ''}">Não (ex.: sócio)</button></div></div>
          <div class="fld"><label>Início</label><input class="inp" id="lStart" type="date" value="${esc(l.start || '')}"></div>
          <div class="fld"><label>Saída</label><input class="inp" id="lEnd" type="date" value="${esc(l.end || '')}"></div>
        </div></div>
        <div class="sec"><h4>Horas e custo por mês · ${months.length > 1 ? mlabel(months[0]) + ' a ' + mlabel(months[months.length - 1]) : mlabel(months[0])} <span style="text-transform:none;letter-spacing:0;font-weight:400">(segue o filtro de período)</span></h4>
          <div class="tbl-wrap"><table class="t" id="lMonths"><thead><tr><th class="l">Mês</th><th>Dias úteis do calendário</th><th>Dias úteis do advogado</th><th>Horas do mês</th><th>Custo do mês (R$)</th><th class="l">Regra</th></tr></thead><tbody>${months.map(m => lawyerMonthRow(l, m)).join('')}</tbody>${months.length > 1 ? `<tfoot><tr><td class="l">Total do período</td><td data-tcal></td><td data-tdays></td><td data-thrs></td><td data-tcost></td><td></td></tr></tfoot>` : ''}</table></div>
          <div class="note" style="margin-top:10px">Os custos do mês também podem ser lançados em <b>Configurações › Valores fixos dos advogados</b> (inclusive por planilha). <b>Horas do mês = dias úteis do advogado × ${nf(0).format((st.settings || {}).defaultDailyHours || 6)} h</b>. Os dias úteis vêm do Calendário de horas, respeitando início/saída. Em caso de <b>férias</b> ou ausência, informe os dias úteis que o advogado efetivamente terá no mês. Em branco = automático.</div>
        </div>
        ${cases.length ? `<div class="sec"><h4>Casos no período</h4><div class="tbl-wrap"><table class="t"><thead><tr><th class="l">Caso</th><th>Horas</th><th>Tipo</th></tr></thead><tbody>${cases.map(({ c, h }) => `<tr class="clickable" data-code="${esc(c.code)}"><td class="l" style="white-space:normal">${esc(c.code)} · ${esc(c.title)}<div class="muted" style="font-size:12px">${esc(c.clientName)}</div></td><td>${hrs(h)}</td><td>${typeTag(c.hourType)}</td></tr>`).join('')}</tbody></table></div></div>` : ''}
      </div>
      <div class="df"><button class="btn" data-close>Cancelar</button><button class="btn primary" id="saveLawyer">Salvar</button></div>`, d => {
      const redraw = () => {
        const tmp = Object.assign({}, l, { daysOverride: {}, start: $('#lStart', d).value || null, end: $('#lEnd', d).value || null });
        $$('#lMonths [data-days]', d).forEach(i => { if (i.value !== '') tmp.daysOverride[i.dataset.days] = parseFloat(i.value) || 0; });
        let tc = 0, td2 = 0, th = 0, tco = 0;
        months.forEach(m => { const lm = Engine.lawyerMonth(Store.state, tmp, m), cal = Engine.calendarMonth(Store.state, m), td = $(`#lMonths [data-hrs="${m}"]`, d), inp = $(`#lMonths [data-days="${m}"]`, d); if (td) td.innerHTML = `<b>${hnum(lm.hours)} h</b>`; if (inp) inp.placeholder = nf(1).format(lm.autoDays);
          const ci = $(`#lMonths [data-cost="${m}"]`, d); tc += cal.days; td2 += lm.days; th += lm.hours; tmp.costByMonth = tmp.costByMonth === l.costByMonth ? Object.assign({}, l.costByMonth) : tmp.costByMonth; if (ci) { if (ci.value !== '') tmp.costByMonth[m] = +ci.value; else delete tmp.costByMonth[m]; } });
        Engine.useCalendar(Store.state); tco = Engine.lawyerCost(tmp, months[0] + '-01', monthEnd(months[months.length - 1]));
        const T = k => $(`#lMonths tfoot [${k}]`, d);
        if (T('data-tcal')) { T('data-tcal').textContent = nf(1).format(tc); T('data-tdays').textContent = nf(1).format(td2); T('data-thrs').innerHTML = `<b>${hnum(th)} h</b>`; T('data-tcost').textContent = brl(tco); }
      };
      $$('#lMonths [data-cost]', d).forEach(i => i.addEventListener('input', redraw));
      redraw();
      ['lStart', 'lEnd'].forEach(id => $('#' + id, d).addEventListener('change', redraw));
      $$('#lMonths [data-days]', d).forEach(i => i.addEventListener('input', redraw));
      $$('#lInc button', d).forEach(b => b.onclick = () => $$('#lInc button', d).forEach(x => x.classList.toggle('on', x === b)));
      $$('tr[data-code]', d).forEach(tr => tr.onclick = () => openCase(tr.dataset.code));
      $('#saveLawyer', d).onclick = async () => {
        const nn = $('#lName', d).value.trim();
        if (!nn) { toast('Informe o nome'); return; }
        if (nn !== name && st.lawyers.some(x => x.name === nn)) { toast('Já existe um advogado com esse nome'); return; }
        const out = Object.assign({}, l, { name: nn, area: $('#lArea', d).value.trim() || 'A definir', dailyHours: null, monthlyCost: parseFloat($('#lCost', d).value) || 0,
          start: $('#lStart', d).value || null, end: $('#lEnd', d).value || null, includeInReports: $('#lInc button.on', d).dataset.v === '1', costByMonth: {}, daysOverride: {}, monthHours: {} });
        // preserva meses fora da grade
        Object.entries(l.costByMonth).forEach(([m, v]) => { if (!months.includes(m)) out.costByMonth[m] = v; });
        Object.entries(l.daysOverride).forEach(([m, v]) => { if (!months.includes(m)) out.daysOverride[m] = v; });
        $$('[data-cost]', d).forEach(i => { if (i.value !== '') out.costByMonth[i.dataset.cost] = parseFloat(i.value) || 0; });
        $$('[data-days]', d).forEach(i => { if (i.value !== '') out.daysOverride[i.dataset.days] = parseFloat(i.value) || 0; });
        try { await Store.saveLawyer(out, isNew ? null : name); closeDrawer(); toast('Advogado salvo'); ui.f.lawyer = asArr(ui.f.lawyer).map(x => x === name ? nn : x); refresh(); } catch (e) { toast('Erro ao salvar: ' + e.message); }
      };
    });
  }

  // ---------- Regras de consolidação e backup (usados na Consolidação e em Dados importados) ----------
  function rulesCard() {
    const S = Store.state.settings || {};
    return card('cSet', 'Regras de consolidação', '', `
      <div class="form">
        <div class="fld full"><label>Códigos de clientes internos (horas ADM)</label><input class="inp" id="sAdm" value="${esc((S.admClients || []).join(', '))}"><span class="muted" style="font-size:12px">Casos desses clientes chegam como Horas ADM na consolidação.</span></div>
        <div class="fld"><label>Desconsiderar lançamentos cujo complemento contém</label><input class="inp" id="sKw" value="${esc(S.excludeKeyword || '')}"></div>
        <div class="fld"><label>Horas por dia (todos os advogados)</label><input class="inp" id="sDaily" type="number" step="0.5" value="${S.defaultDailyHours || 6}"></div>
      </div>
      <div style="display:flex;gap:8px;margin-top:14px;flex-wrap:wrap"><button class="btn primary" id="saveSet">Salvar regras</button></div>
      <div class="sec" style="margin-top:14px"><h4>O que a importação faz</h4><ul class="list">
        <li>Lê as colunas <b>B</b> Data, <b>D</b> Nome Prof. Real, <b>G</b> Cliente, <b>H</b> Razão Social, <b>I</b> Caso, <b>J</b> Caso Real e <b>AE</b> Tempo Real (além do Código e do Complemento).</li>
        <li>Lançamentos já importados (mesmo Código) são atualizados, sem duplicar. Corrige datas que o Excel inverteu (dia/mês).</li>
        <li>Nada muda no sistema até você clicar em <b>Calcular</b>.</li>
      </ul></div>`);
  }
  function bindRules() {
    if (!$('#saveSet')) return;
    $('#saveSet').onclick = async () => {
      const S = Store.state.settings || {};
      const s = Object.assign({}, S, { admClients: $('#sAdm').value.split(/[,;\s]+/).map(x => parseInt(x, 10)).filter(x => !isNaN(x)), excludeKeyword: $('#sKw').value.trim(), defaultDailyHours: parseFloat($('#sDaily').value) || 6 });
      try { await Store.saveSettings(s); toast('Regras salvas'); } catch (e) { toast('Erro: ' + e.message); }
    };
  }
  async function exportBackup() {
    const txt = JSON.stringify(Store.state);
    if (Store.mode === 'local') { try { await navigator.clipboard.writeText(txt); toast('Backup copiado para a área de transferência'); } catch (e) { toast('Não foi possível copiar neste navegador'); } return; }
    const b = new Blob([txt], { type: 'application/json' }); const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'produtividade-backup.json'; document.body.appendChild(a); a.click(); a.remove();
  }
  async function doImport(file) {
    const out = $('#impResult') || { set innerHTML(v) { const t = document.createElement('div'); t.innerHTML = v; toast(t.textContent.trim()); } };
    out.innerHTML = '<div class="note">Lendo e consolidando…</div>';
    try {
      if (Store.state.staging && !doImport.confirmed) {
        out.innerHTML = `<div class="note warn">Já existe uma importação aguardando cálculo (${esc(Store.state.staging.fileName)}). <button class="btn" id="replaceStg" style="margin-left:8px">Substituir pela nova planilha</button></div>`;
        if ($('#replaceStg')) $('#replaceStg').onclick = () => { doImport.confirmed = true; doImport(file).finally(() => { doImport.confirmed = false; }); };
        return;
      }
      await Store.importFile(file);
      ui.consChip = 'all'; ui.consSearch = '';
      toast('Planilha lida. Revise a consolidação e clique em Calcular.');
      renderNav(); go('consolidation');
    } catch (e) { out.innerHTML = `<div class="note warn">Não foi possível importar: ${esc(e.message)}</div>`; }
  }

  // ---------- login, usuários ----------
  async function startApp() {
    $('#login').hidden = true; document.querySelector('.app').style.visibility = '';
    try { await Store.init(); } catch (e) { if (!Auth.user) return; $('#view').innerHTML = `<div class="note warn">Não foi possível carregar os dados: ${esc(e.message)}</div>`; return; }
    const h0 = location.hash.slice(1); if (['calendar', 'data', 'users'].includes(h0)) ui.setTab = h0; const h = h0 === 'import' ? 'consolidation' : ['calendar', 'data', 'users'].includes(h0) ? 'settings' : h0; if (VIEWS.some(v => v.id === h)) ui.view = h;
    if ((ui.view === 'users' && !Auth.can('users')) || (['consolidation', 'data', 'settings'].includes(ui.view) && !Auth.can('edit'))) ui.view = 'overview';
    defaultPeriod(); bindFilters(); renderNav(); refresh();
  }
  function showLogin(msg) {
    closeDrawer && closeDrawer();
    document.querySelector('.app').style.visibility = 'hidden';
    const L = $('#login'); L.hidden = false;
    $('#loginMsg').textContent = msg || ''; $('#loginMode').textContent = Store.mode === 'server' ? '' : 'Protótipo: os usuários ficam salvos apenas neste navegador.';
    const f = $('#loginForm'); $('#lgPass').value = '';
    setTimeout(() => ($('#lgEmail').value ? $('#lgPass') : $('#lgEmail')).focus(), 50);
    f.onsubmit = async e => {
      e.preventDefault(); const b = $('#lgBtn'); b.disabled = true; b.textContent = 'Entrando…'; $('#loginMsg').textContent = '';
      try { await Auth.login($('#lgEmail').value, $('#lgPass').value); await startApp(); }
      catch (err) { $('#loginMsg').textContent = err.message || 'Não foi possível entrar.'; }
      finally { b.disabled = false; b.textContent = 'Entrar'; }
    };
  }
  function openChangePassword() {
    openDrawer(`<div class="dh"><div style="flex:1"><h2>Alterar senha</h2><div class="sub">${esc(Auth.user.email)}</div></div>${closeX}</div>
      <div class="db"><div class="form"><div class="fld full"><label>Senha atual</label><input class="inp" type="password" id="pwCur" autocomplete="current-password"></div><div class="fld"><label>Nova senha</label><input class="inp" type="password" id="pwNew" autocomplete="new-password"></div><div class="fld"><label>Repita a nova senha</label><input class="inp" type="password" id="pwNew2" autocomplete="new-password"></div></div><div class="muted" style="font-size:12.5px">Mínimo de 6 caracteres.</div></div>
      <div class="df"><button class="btn" data-close>Cancelar</button><button class="btn primary" id="pwSave">Salvar nova senha</button></div>`, d => {
      $('#pwSave', d).onclick = async () => {
        if ($('#pwNew', d).value !== $('#pwNew2', d).value) { toast('As senhas não conferem'); return; }
        try { await Auth.changePassword($('#pwCur', d).value, $('#pwNew', d).value); closeDrawer(); toast('Senha alterada'); } catch (e) { toast(e.message); }
      };
    });
  }
  async function vUsers() {
    ($('#setBody') || $('#view')).innerHTML = '<div class="empty">Carregando usuários…</div>';
    let list; try { list = await Auth.listUsers(); } catch (e) { ($('#setBody') || $('#view')).innerHTML = `<div class="note warn">${esc(e.message)}</div>`; return; }
    ($('#setBody') || $('#view')).innerHTML = `
      ${card('cUsers', 'Usuários do sistema', 'quem pode acessar e o que pode fazer', `<div class="tbl-wrap"><table class="t" id="usrTbl"><thead><tr><th class="l">Usuário</th><th class="l">E-mail</th><th class="l">Perfil</th><th class="l">Situação</th><th>Último acesso</th></tr></thead><tbody>
        ${list.map(u => `<tr class="clickable" data-u="${esc(u.email)}"><td class="l"><span class="av" style="background:${avColor(u.name || u.email)};display:inline-grid;margin-right:8px;vertical-align:middle">${esc(initials(u.name || u.email))}</span><span class="name">${esc(u.name || u.email)}</span>${u.master ? ' <span class="tag cli">master</span>' : ''}${Auth.user && u.email === Auth.user.email ? ' <span class="tag">você</span>' : ''}</td><td class="l">${esc(u.email)}</td><td class="l">${esc(Auth.ROLES[u.role] || u.role)}</td><td class="l">${u.active ? '<span class="pill good">Ativo</span>' : '<span class="pill na">Inativo</span>'}</td><td class="muted">${u.lastLogin ? new Date(u.lastLogin).toLocaleString('pt-BR') : '—'}</td></tr>`).join('')}
      </tbody></table></div>`, '<button class="btn primary" id="newUser">+ Novo usuário</button>')}
      <div class="note"><b>Perfis:</b> <b>Administrador</b> — faz tudo, inclusive gerenciar usuários · <b>Editor</b> — consolida planilhas, edita casos, advogados e calendário, exclui dados · <b>Somente leitura</b> — vê dashboards e relatórios, sem alterar nada. O usuário <b>master</b> não pode ser excluído nem perder o perfil de administrador.${Store.mode === 'server' ? '' : ' <i>Protótipo: usuários salvos apenas neste navegador.</i>'}</div>`;
    $('#newUser').onclick = () => openUser(null);
    $$('#usrTbl tr[data-u]').forEach(tr => tr.onclick = () => openUser(list.find(u => u.email === tr.dataset.u)));
  }
  function openUser(u) {
    const isNew = !u; u = u || { email: '', name: '', role: 'viewer', active: true };
    const roleOpts = Object.entries(Auth.ROLES).map(([k, v]) => `<option value="${k}"${u.role === k ? ' selected' : ''}>${v}</option>`).join('');
    const self = Auth.user && u.email === Auth.user.email;
    openDrawer(`<div class="dh"><div style="flex:1"><h2>${isNew ? 'Novo usuário' : esc(u.name || u.email)}</h2><div class="sub">${isNew ? 'O usuário entra com o e-mail e a senha definidos aqui' : esc(u.email)}${u.master ? ' · master' : ''}</div></div>${closeX}</div>
      <div class="db"><div class="form">
        <div class="fld"><label>Nome</label><input class="inp" id="uName" value="${esc(u.name || '')}"></div>
        <div class="fld"><label>E-mail (login)</label><input class="inp" id="uEmail" type="email" value="${esc(u.email)}" ${isNew ? '' : 'disabled'}></div>
        <div class="fld"><label>Perfil</label><select class="inp" id="uRole" ${u.master ? 'disabled' : ''}>${roleOpts}</select></div>
        <div class="fld"><label>Situação</label><select class="inp" id="uActive" ${u.master || self ? 'disabled' : ''}><option value="1"${u.active ? ' selected' : ''}>Ativo</option><option value="0"${u.active ? '' : ' selected'}>Inativo (sem acesso)</option></select></div>
        <div class="fld full"><label>${isNew ? 'Senha inicial' : 'Redefinir senha (opcional)'}</label><input class="inp" id="uPass" type="password" autocomplete="new-password" placeholder="${isNew ? 'mínimo 6 caracteres' : 'deixe em branco para manter'}"></div>
      </div></div>
      <div class="df">${!isNew && !u.master && !self ? '<button class="btn danger" id="uDel">Excluir usuário</button><div class="spacer"></div>' : ''}<button class="btn" data-close>Cancelar</button><button class="btn primary" id="uSave">${isNew ? 'Criar usuário' : 'Salvar'}</button></div>`, d => {
      $('#uSave', d).onclick = async () => {
        const data = { name: $('#uName', d).value.trim(), role: $('#uRole', d).value, active: $('#uActive', d).value === '1' };
        const pw = $('#uPass', d).value; if (pw) data.password = pw;
        try {
          if (isNew) { data.email = $('#uEmail', d).value.trim(); if (!pw) { toast('Informe a senha inicial'); return; } await Auth.createUser(data); }
          else await Auth.updateUser(u.email, data);
          closeDrawer(); toast(isNew ? 'Usuário criado' : 'Usuário atualizado'); vUsers();
        } catch (e) { toast(e.message); }
      };
      if ($('#uDel', d)) $('#uDel', d).onclick = () => armed($('#uDel', d), 'Clique de novo para excluir', async () => { await Auth.deleteUser(u.email); closeDrawer(); toast('Usuário excluído'); vUsers(); });
    });
  }

  // ---------- boot ----------
  (async function boot() {
    setTheme(ls.get(THEME_KEY) || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
    $('#pdfBtn').onclick = exportPDF;
    $('#themeBtn').onclick = () => setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
    await Store.detect();
    const user = await Auth.init(Store.mode === 'server' ? API : null);
    if (!user) { showLogin(); return; }
    await startApp();
  })();
})();
