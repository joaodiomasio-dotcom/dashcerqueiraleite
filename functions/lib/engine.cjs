/* Motor de consolidação – Relatório de Produtividade (Cerqueira Leite)
 * Mesmas regras implementadas em C# (backend/Engine.cs). Mantenha os dois em sincronia.
 */
(function (root) {
  'use strict';

  // ---------- Datas e dias úteis ----------
  const pad = n => String(n).padStart(2, '0');
  const iso = d => d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
  const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };
  const addDays = (d, n) => new Date(d.getTime() + n * 86400000);
  const monthKey = s => s.slice(0, 7);
  const monthStart = m => m + '-01';
  const monthEnd = m => { const [y, mo] = m.split('-').map(Number); return iso(new Date(Date.UTC(y, mo, 0))); };
  const nextMonth = m => { const [y, mo] = m.split('-').map(Number); return mo === 12 ? (y + 1) + '-01' : y + '-' + String(mo + 1).padStart(2, '0'); };
  const maxS = (a, b) => (a > b ? a : b);
  const minS = (a, b) => (a < b ? a : b);

  function easter(y) { // algoritmo de Meeus
    const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4,
      f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30,
      i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451),
      month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
    return new Date(Date.UTC(y, month - 1, day));
  }
  // ---------- Calendário de horas (regra macro do mês) ----------
  // state.calendar['YYYY-MM'] = { dailyHours, workdays (ajuste manual), holidaysAdded: [{date,name}], holidaysRemoved: [date], reviewed }
  const HOLIDAY_NAMES = { '01-01': 'Confraternização Universal', '04-21': 'Tiradentes', '05-01': 'Dia do Trabalho', '09-07': 'Independência do Brasil',
    '10-12': 'Nossa Senhora Aparecida', '11-02': 'Finados', '11-15': 'Proclamação da República', '11-20': 'Dia da Consciência Negra', '12-25': 'Natal' };
  const holidayCache = {};
  function nationalHolidays(y) {
    if (holidayCache[y]) return holidayCache[y];
    const list = Object.entries(HOLIDAY_NAMES).map(([md, name]) => ({ date: y + '-' + md, name }));
    const e = easter(y);
    [[-48, 'Carnaval (segunda)'], [-47, 'Carnaval (terça)'], [-2, 'Sexta-feira Santa'], [60, 'Corpus Christi']].forEach(([n, name]) => list.push({ date: iso(addDays(e, n)), name }));
    list.sort((a, b) => (a.date < b.date ? -1 : 1));
    return (holidayCache[y] = list);
  }
  function holidays(y) { return new Set(nationalHolidays(y).map(h => h.date)); }
  let CAL = { months: {}, defDaily: 6, sets: new Map(), auto: new Map() };
  function useCalendar(state) {
    CAL = { months: (state && state.calendar) || {}, defDaily: +(((state && state.settings) || {}).defaultDailyHours) || 6, sets: new Map(), auto: new Map() };
  }
  const monthCfg = m => CAL.months[m] || {};
  const has = v => v != null && v !== '';
  function monthHolidaySet(m) {
    if (CAL.sets.has(m)) return CAL.sets.get(m);
    const cfg = monthCfg(m), rm = new Set(cfg.holidaysRemoved || []);
    const set = new Set(nationalHolidays(+m.slice(0, 4)).filter(h => h.date.startsWith(m) && !rm.has(h.date)).map(h => h.date));
    (cfg.holidaysAdded || []).forEach(h => { if (h && h.date && h.date.startsWith(m)) set.add(h.date); });
    CAL.sets.set(m, set); return set;
  }
  function isBusinessDay(s) {
    const d = parse(s), wd = d.getUTCDay();
    return wd !== 0 && wd !== 6 && !monthHolidaySet(s.slice(0, 7)).has(s);
  }
  function rawBD(from, to) {
    if (!from || !to || from > to) return 0;
    let n = 0;
    for (let d = parse(from), end = parse(to); d <= end; d = addDays(d, 1)) if (isBusinessDay(iso(d))) n++;
    return n;
  }
  function autoMonthDays(m) { if (!CAL.auto.has(m)) CAL.auto.set(m, rawBD(m + '-01', monthEnd(m))); return CAL.auto.get(m); }
  function monthDays(m) { const w = monthCfg(m).workdays; return has(w) ? +w : autoMonthDays(m); }
  // dias úteis de um trecho dentro de um mês, respeitando o ajuste manual de dias úteis do mês
  function scaledDays(a, b) {
    const m = a.slice(0, 7), w = monthCfg(m).workdays, raw = rawBD(a, b);
    if (!has(w)) return raw;
    const auto = autoMonthDays(m);
    return auto ? raw * (+w) / auto : 0;
  }
  function businessDays(from, to) {
    if (!from || !to || from > to) return 0;
    let n = 0;
    for (const m of monthsIn(from, to)) { const a = maxS(from, m + '-01'), b = minS(to, monthEnd(m)); if (a <= b) n += scaledDays(a, b); }
    return n;
  }
  function monthDaily(m) { const d = monthCfg(m).dailyHours; return has(d) ? +d : CAL.defDaily; }
  function lawyerDaily(l, m) { return has(l.dailyHours) ? +l.dailyHours : monthDaily(m); }
  function monthsIn(from, to) {
    const out = []; let m = monthKey(from);
    while (m <= monthKey(to)) {
      out.push(m);
      let [y, mo] = m.split('-').map(Number); mo++; if (mo > 12) { mo = 1; y++; }
      m = y + '-' + pad(mo);
    }
    return out;
  }

  // áreas do caso (um caso pode ter mais de uma área)
  function caseAreas(c) {
    const list = c && Array.isArray(c.areas) && c.areas.length ? c.areas : (c && c.area ? [c.area] : []);
    return [...new Set(list.filter(a => a && a !== 'A definir'))];
  }

  // ---------- Regras por advogado ----------
  function costForMonth(l, m) {
    if (l.costByMonth && l.costByMonth[m] != null) return { value: +l.costByMonth[m], explicit: true };
    return { value: +l.monthlyCost || 0, explicit: false };
  }
  // custo do advogado no intervalo (rateado por dias úteis do mês)
  function lawyerCost(l, from, to) {
    let total = 0;
    for (const m of monthsIn(from, to)) {
      const ms = monthStart(m), me = monthEnd(m);
      const c = costForMonth(l, m);
      if (!c.value) continue;
      const bdMonth = monthDays(m) || 1;
      let a = maxS(from, ms), b = minS(to, me);
      if (!c.explicit) { if (l.start) a = maxS(a, l.start); if (l.end) b = minS(b, l.end); }
      if (a > b) continue;
      total += c.value * scaledDays(a, b) / bdMonth;
    }
    return total;
  }
  // potencial do advogado: horas do mês informadas na ficha (férias etc.) ou horas/dia × dias úteis do calendário do mês
  function lawyerPotential(l, from, to) {
    let days = 0, potential = 0;
    for (const m of monthsIn(from, to)) {
      const ms = monthStart(m), me = monthEnd(m), a0 = maxS(from, ms), b0 = minS(to, me);
      if (a0 > b0) continue;
      const md = monthDays(m) || 1;
      const mh = l.monthHours && l.monthHours[m];
      if (has(mh)) { const d = scaledDays(a0, b0); days += d; potential += +mh * d / md; continue; }
      const ov = l.daysOverride && l.daysOverride[m];
      let d;
      if (has(ov)) d = +ov * scaledDays(a0, b0) / md;
      else { let a = a0, b = b0; if (l.start) a = maxS(a, l.start); if (l.end) b = minS(b, l.end); d = a <= b ? scaledDays(a, b) : 0; }
      days += d; potential += d * lawyerDaily(l, m);
    }
    return { days, potential };
  }
  function lawyerDays(l, from, to) { return lawyerPotential(l, from, to).days; }
  function lawyerActive(l, from, to) {
    return (!l.start || l.start <= to) && (!l.end || l.end >= from);
  }

  const ratio = (a, b) => (b ? a / b : null);
  const round2 = x => Math.round(x * 100) / 100;

  // ---------- Consolidação principal ----------
  const OFFICE = 'Receita Escritório';
  function compute(state, f) {
    useCalendar(state);
    f = Object.assign({ from: null, to: null, lawyer: '', client: '', caseCode: '', area: '', months: null }, f || {});
    // filtros de seleção múltipla (como no Excel): aceitam um valor ou uma lista
    const arr = v => v == null || v === '' ? [] : (Array.isArray(v) ? v : [v]).map(String).filter(x => x !== '');
    const FL = arr(f.lawyer), FA = arr(f.area), FC = arr(f.client), FK = arr(f.caseCode);
    const FM = arr(f.months).filter(m => /^\d{4}-\d{2}$/.test(m)).sort();
    const S = state.settings || {};
    const kw = (S.excludeKeyword || '').toLowerCase();
    const lawyersByName = new Map(state.lawyers.map(l => [l.name, l]));
    const casesByCode = new Map(state.cases.map(c => [String(c.code), c]));
    const inReports = name => { const l = lawyersByName.get(name); return !l || l.includeInReports !== false; };
    const areaOf = name => (lawyersByName.get(name) || {}).area || 'Sem área';
    // área do advogado NAQUELE caso (definida na consolidação); senão, a área de cadastro do advogado
    const effArea = (code, name) => { const c = casesByCode.get(String(code)); return (c && c.lawyerAreas && c.lawyerAreas[name]) || areaOf(name); };
    const clientOk = c0 => !FC.length || FC.includes(String(c0.clientCode)) || FC.includes(c0.clientName);

    const valid = state.entries.filter(e => !(kw && (e.note || '').toLowerCase().includes(kw)) && inReports(e.lawyer));
    const dates = valid.map(e => e.date).sort();
    let from = f.from || dates[0] || iso(new Date()), to = f.to || dates[dates.length - 1] || from;
    // meses escolhidos (podem ser alternados, ex.: jan e mar): o período vai do primeiro ao último e só esses meses contam
    if (FM.length) { from = FM[0] + '-01'; to = monthEnd(FM[FM.length - 1]); }
    const months = new Set(FM.length ? FM : monthsIn(from, to));
    // trechos contínuos de meses (custo, potencial e dias úteis somados por trecho)
    const segs = [];
    if (FM.length) { for (const m of FM) { const last = segs[segs.length - 1]; if (last && nextMonth(last.m) === m) { last.to = monthEnd(m); last.m = m; } else segs.push({ from: m + '-01', to: monthEnd(m), m }); } }
    else segs.push({ from, to });
    const inMonths = d => !FM.length || months.has(monthKey(d));

    // custo/hora por advogado e mês = custo do mês / horas lançadas no mês (custeio por absorção)
    const hoursLM = new Map();
    for (const e of valid) { const k = e.lawyer + '|' + monthKey(e.date); hoursLM.set(k, (hoursLM.get(k) || 0) + e.hours); }
    const hourly = (name, m) => {
      const l = lawyersByName.get(name); if (!l) return 0;
      const h = hoursLM.get(name + '|' + m) || 0; if (!h) return 0;
      const c = costForMonth(l, m); let v = c.value;
      if (!c.explicit && (l.start || l.end)) {
        const ms = monthStart(m), me = monthEnd(m);
        const a = maxS(ms, l.start || ms), b = minS(me, l.end || me);
        v = a > b ? 0 : v * scaledDays(a, b) / (monthDays(m) || 1);
      }
      return v / h;
    };
    const caseType = code => ((casesByCode.get(String(code)) || {}).hourType || 'CLIENTE');

    // cliente do lançamento = cliente do caso (o cadastro do caso prevalece)
    const clientOf = e => { const c = casesByCode.get(String(e.caseCode)); return c ? { code: c.clientCode, name: c.clientName } : { code: e.clientCode, name: e.clientName }; };
    const matchCaseEntry = e => {
      const cl = clientOf(e);
      return (!FL.length || FL.includes(e.lawyer)) &&
        (!FC.length || FC.includes(String(cl.code)) || FC.includes(cl.name)) &&
        (!FK.length || FK.includes(String(e.caseCode)));
    };
    const matchEntry = e => matchCaseEntry(e) && (!FA.length || FA.includes(effArea(e.caseCode, e.lawyer)));

    const inRange = valid.filter(e => e.date >= from && e.date <= to && inMonths(e.date));
    const fe = inRange.filter(matchEntry);       // visão por advogado: área = área do advogado
    const feCase = inRange.filter(matchCaseEntry); // visão por caso: área = área do caso

    // horas do caso por mês (todos os advogados) – base do rateio
    const caseMonthHours = new Map(), caseMonthLawyer = new Map();
    for (const e of valid) {
      const m = monthKey(e.date), k = e.caseCode + '|' + m;
      caseMonthHours.set(k, (caseMonthHours.get(k) || 0) + e.hours);
      const kl = k + '|' + e.lawyer;
      caseMonthLawyer.set(kl, (caseMonthLawyer.get(kl) || 0) + e.hours);
    }

    // rateio dos recebimentos
    const alloc = []; // {caseCode, lawyer, amount, month}
    const unallocated = [];
    const caseRevenue = new Map();
    for (const c of state.cases) {
      for (const r of c.receipts || []) {
        if (!months.has(r.competence)) continue;
        const amt = +r.amount || 0;
        caseRevenue.set(String(c.code), (caseRevenue.get(String(c.code)) || 0) + amt);
        // Receita Escritório: valor que não vai para nenhum advogado (escolhido na consolidação)
        if (r.office) { unallocated.push({ caseCode: c.code, title: c.title, clientName: c.clientName, amount: amt, competence: r.competence, explicit: true }); continue; }
        // rateio manual do pagamento (definido na consolidação) > rateio manual do caso > proporcional às horas
        const split = r.split && Object.keys(r.split).length ? r.split : c.split && Object.keys(c.split).length ? c.split : null;
        if (split) {
          const tot = Object.values(split).reduce((a, b) => a + (+b || 0), 0) || 1;
          for (const [name, p] of Object.entries(split)) alloc.push({ caseCode: c.code, lawyer: name, amount: amt * (+p || 0) / tot, month: r.competence });
          continue;
        }
        const k = c.code + '|' + r.competence, tot = caseMonthHours.get(k) || 0;
        if (!tot) { unallocated.push({ caseCode: c.code, title: c.title, clientName: c.clientName, amount: amt, competence: r.competence, explicit: false }); continue; }
        for (const [kl, h] of caseMonthLawyer) if (kl.startsWith(k + '|')) alloc.push({ caseCode: c.code, lawyer: kl.slice(k.length + 1), amount: amt * h / tot, month: r.competence });
      }
    }
    const matchAllocCase = a => {
      const c = casesByCode.get(String(a.caseCode)) || {};
      return (!FL.length || FL.includes(a.lawyer)) &&
        (!FK.length || FK.includes(String(a.caseCode))) && clientOk(c);
    };
    const faCase = alloc.filter(matchAllocCase);
    const fa = faCase.filter(a => !FA.length || FA.includes(effArea(a.caseCode, a.lawyer)));
    // Receita Escritório (sem advogado) que passa nos filtros: advogado vazio ou "Receita Escritório";
    // área vazia, "Receita Escritório" ou uma das áreas do caso
    const officeIn = u => {
      const c0 = casesByCode.get(String(u.caseCode)) || {};
      return (!FL.length || FL.includes(OFFICE)) && (!FK.length || FK.includes(String(u.caseCode))) && clientOk(c0) &&
        (!FA.length || FA.includes(OFFICE) || caseAreas(c0).some(a => FA.includes(a)));
    };
    const unalloc = unallocated.filter(officeIn);
    const caseOffice = new Map(); unalloc.forEach(u => caseOffice.set(String(u.caseCode), (caseOffice.get(String(u.caseCode)) || 0) + u.amount));
    const paidCases = new Set([...caseRevenue.keys()]);

    // ---------- Advogados ----------
    const narrowed = !!(FC.length || FK.length);
    const lawyerRows = [];
    for (const l of state.lawyers) {
      if (l.includeInReports === false) continue;
      if (FL.length && !FL.includes(l.name)) continue;
      const mine = fe.filter(e => e.lawyer === l.name);
      const guest = !!(FA.length && !FA.includes(l.area)); // advogado de outra área atuando nas áreas filtradas em algum caso
      if (guest && !mine.length && !fa.some(a => a.lawyer === l.name)) continue;
      if (!segs.some(g => lawyerActive(l, g.from, g.to)) && !mine.length) continue;
      if (narrowed && !mine.length) continue;
      let ch = 0, ah = 0, rh = 0;
      for (const e of mine) {
        if (caseType(e.caseCode) === 'ADM') ah += e.hours; else { ch += e.hours; if (paidCases.has(String(e.caseCode))) rh += e.hours; }
      }
      const lp = guest ? { days: 0, potential: 0 } : segs.reduce((acc, g) => { const x = lawyerPotential(l, g.from, g.to); return { days: acc.days + x.days, potential: acc.potential + x.potential }; }, { days: 0, potential: 0 }), days = lp.days, potential = lp.potential;
      const revenue = fa.filter(a => a.lawyer === l.name).reduce((s, a) => s + a.amount, 0);
      const cost = narrowed || guest ? mine.reduce((s, e) => s + e.hours * hourly(l.name, monthKey(e.date)), 0) : segs.reduce((s, g) => s + lawyerCost(l, g.from, g.to), 0);
      const total = ch + ah;
      const gArea = guest ? (FA.find(a => mine.some(e => effArea(e.caseCode, e.lawyer) === a) || fa.some(x => x.lawyer === l.name && effArea(x.caseCode, x.lawyer) === a)) || FA[0]) : l.area;
      lawyerRows.push({
        name: l.name, area: gArea, homeArea: l.area, dailyHours: lawyerDaily(l, monthKey(to)), days: round2(days), potential: round2(potential),
        clientHours: ch, admHours: ah, totalHours: total, utilization: ratio(total, potential),
        receivedHours: rh, receivedUtilization: ratio(rh, total), admShare: ratio(ah, total),
        revenue, cost, margin: revenue - cost, costPct: ratio(cost, revenue), marginPct: ratio(revenue - cost, revenue),
        revenuePerHour: ratio(revenue, total), costPerHour: ratio(cost, total)
      });
    }
    const areaOrder = [...new Set(state.lawyers.map(l => l.area))];
    lawyerRows.sort((a, b) => areaOrder.indexOf(a.area) - areaOrder.indexOf(b.area) || b.totalHours - a.totalHours);

    // ---------- Áreas ----------
    // horas e receita pela área efetiva (advogado no caso); custo e potencial pela área de cadastro do advogado
    const areas = new Map();
    const A = name => { if (!areas.has(name)) areas.set(name, { area: name, revenue: 0, cost: 0, potential: 0, clientHours: 0, admHours: 0, totalHours: 0, receivedHours: 0, lawyers: 0 }); return areas.get(name); };
    const inRows = new Set(lawyerRows.map(r => r.name));
    for (const r of lawyerRows) { const a = A(r.area); a.cost += r.cost; a.potential += r.potential; a.lawyers++; }
    for (const e of fe) {
      if (!inRows.has(e.lawyer)) continue;
      const a = A(effArea(e.caseCode, e.lawyer));
      if (caseType(e.caseCode) === 'ADM') a.admHours += e.hours; else { a.clientHours += e.hours; if (paidCases.has(String(e.caseCode))) a.receivedHours += e.hours; }
      a.totalHours += e.hours;
    }
    for (const x of fa) { if (inRows.has(x.lawyer)) A(effArea(x.caseCode, x.lawyer)).revenue += x.amount; }
    const areaRows = [...areas.values()].map(a => Object.assign(a, {
      margin: a.revenue - a.cost, costPct: ratio(a.cost, a.revenue), marginPct: ratio(a.revenue - a.cost, a.revenue), utilization: ratio(a.totalHours, a.potential)
    }));

    // ---------- Casos ----------
    const caseAgg = new Map();
    const getCase = code => {
      const key = String(code);
      if (!caseAgg.has(key)) {
        const c = casesByCode.get(key) || { code, title: '', clientName: '' };
        const ar = caseAreas(c);
        caseAgg.set(key, { code: c.code, title: c.title, clientCode: c.clientCode, clientName: c.clientName, area: ar[0] || 'A definir', areas: ar, hourType: c.hourType || 'CLIENTE',
          hours: 0, cost: 0, revenue: 0, allocated: 0, lawyers: {}, entries: 0, lastDate: null });
      }
      return caseAgg.get(key);
    };
    for (const e of feCase) {
      const c = getCase(e.caseCode);
      c.hours += e.hours; c.entries++; c.cost += e.hours * hourly(e.lawyer, monthKey(e.date));
      c.lawyers[e.lawyer] = (c.lawyers[e.lawyer] || 0) + e.hours;
      if (!c.lastDate || e.date > c.lastDate) c.lastDate = e.date;
    }
    const lawyerFilterOn = !!(FL.length || FA.length);
    for (const a of faCase) { const c = getCase(a.caseCode); c.allocated += a.amount; }
    for (const [code, amt] of caseRevenue) {
      const c0 = casesByCode.get(code) || {};
      const ok = (!FK.length || FK.includes(code)) && clientOk(c0);
      if (!ok) continue;
      if (FL.length) { const off = caseOffice.get(code) || 0; if (caseAgg.has(code) || off) { const c = getCase(code); c.revenue = c.allocated + off; } }
      else getCase(code).revenue = amt;
    }
    const caseRows = [...caseAgg.values()].map(c => Object.assign(c, {
      margin: c.revenue - c.cost, marginPct: ratio(c.revenue - c.cost, c.revenue), costPct: ratio(c.cost, c.revenue),
      lawyerCount: Object.keys(c.lawyers).length, revenuePerHour: ratio(c.revenue, c.hours)
    })).filter(c => !FA.length || c.areas.some(a => FA.includes(a)) || (FA.includes(OFFICE) && caseOffice.has(String(c.code)))).sort((a, b) => b.revenue - a.revenue || b.hours - a.hours);

    // ---------- Clientes ----------
    const clients = new Map();
    for (const c of caseRows) {
      const k = c.clientName || '—';
      const x = clients.get(k) || { clientName: k, clientCode: c.clientCode, hours: 0, revenue: 0, cost: 0, cases: 0 };
      x.hours += c.hours; x.revenue += c.revenue; x.cost += c.cost; x.cases++; clients.set(k, x);
    }
    const clientRows = [...clients.values()].map(x => Object.assign(x, { margin: x.revenue - x.cost, marginPct: ratio(x.revenue - x.cost, x.revenue) }))
      .sort((a, b) => b.revenue - a.revenue || b.hours - a.hours);

    // ---------- Série diária ----------
    const daily = new Map();
    for (const e of fe) {
      const d = daily.get(e.date) || { date: e.date, client: 0, adm: 0 };
      if (caseType(e.caseCode) === 'ADM') d.adm += e.hours; else d.client += e.hours;
      daily.set(e.date, d);
    }
    const dailyRows = [...daily.values()].sort((a, b) => (a.date < b.date ? -1 : 1));

    // ---------- Totais ----------
    const sum = (arr, k) => arr.reduce((s, x) => s + (x[k] || 0), 0);
    // Receita Escritório: entra no faturamento do mês, do caso e do cliente, mas em nenhum advogado
    const officeRevenue = sum(unalloc, 'amount');
    const revenueTotal = lawyerFilterOn ? sum(fa, 'amount') + officeRevenue : sum(caseRows, 'revenue');
    const cost = sum(lawyerRows, 'cost'), potential = sum(lawyerRows, 'potential'), total = sum(lawyerRows, 'totalHours');
    if (officeRevenue > 0) areaRows.push({ area: OFFICE, revenue: officeRevenue, cost: 0, potential: 0, clientHours: 0, admHours: 0, totalHours: 0, receivedHours: 0, lawyers: 0,
      margin: officeRevenue, costPct: 0, marginPct: 1, utilization: null, office: true });
    const kpis = {
      revenue: revenueTotal, allocatedRevenue: sum(fa, 'amount'), unallocatedRevenue: officeRevenue, officeRevenue,
      cost, margin: revenueTotal - cost, marginPct: ratio(revenueTotal - cost, revenueTotal), costPct: ratio(cost, revenueTotal),
      potential, totalHours: total, clientHours: sum(lawyerRows, 'clientHours'), admHours: sum(lawyerRows, 'admHours'),
      receivedHours: sum(lawyerRows, 'receivedHours'), utilization: ratio(total, potential),
      receivedUtilization: ratio(sum(lawyerRows, 'receivedHours'), total), admShare: ratio(sum(lawyerRows, 'admHours'), total),
      revenuePerHour: ratio(revenueTotal, sum(lawyerRows, 'clientHours')), costPerHour: ratio(cost, total),
      cases: caseRows.filter(c => c.hours > 0).length, paidCases: caseRows.filter(c => c.revenue > 0).length,
      negativeCases: caseRows.filter(c => c.revenue > 0 && c.margin < 0).length, businessDays: segs.reduce((s, g) => s + businessDays(g.from, g.to), 0)
    };
    return { period: { from, to, months: [...months] }, kpis, lawyers: lawyerRows, areas: areaRows, cases: caseRows, clients: clientRows, daily: dailyRows, unallocated: unalloc, allocations: fa };
  }

  // ---------- Importação: linhas cruas do timesheet -> lançamentos ----------
  // Colunas usadas (letras da planilha original): A Código, B Data, D Nome Prof. Real, G Cliente, H Razão Social,
  // I Caso, J Caso Real, R Complemento, Z Ano-Mês, AE Tempo Real
  const COLS = { id: 'A', date: 'B', lawyer: 'D', clientCode: 'G', clientName: 'H', caseCode: 'I', caseTitle: 'J', note: 'R', yearMonth: 'Z', hours: 'AE' };
  const HEAD = { id: 'Código', date: 'Data', lawyer: 'Nome Prof. Real', clientCode: 'Cliente', clientName: 'Razão Social', caseCode: 'Caso', caseTitle: 'Caso Real', note: 'Complemento', yearMonth: 'Ano-Mês', hours: 'Tempo Real' };
  function colIndex(letters) { let n = 0; for (const ch of letters) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; }
  const excelDate = n => iso(new Date(Date.UTC(1899, 11, 30) + Math.round(n * 86400000)));

  // grid: array de linhas (arrays) com valores crus: string | number (datas/horas como serial Excel)
  function entriesFromGrid(grid) {
    if (!grid.length) throw new Error('Planilha vazia');
    const header = grid[0].map(x => String(x == null ? '' : x).trim());
    const idx = {};
    for (const k of Object.keys(COLS)) { const h = header.indexOf(HEAD[k]); idx[k] = h >= 0 ? h : colIndex(COLS[k]); }
    if (header.indexOf('Tempo Real') < 0 && header.indexOf('Nome Prof. Real') < 0) throw new Error('Não parece uma exportação do Time Sheet (colunas "Nome Prof. Real"/"Tempo Real" não encontradas).');
    const out = [];
    grid.slice(1).forEach((r, i) => {
      const g = k => r[idx[k]];
      const lawyer = String(g('lawyer') || '').trim(); if (!lawyer) return;
      let date = parseDate(g('date'), g('yearMonth')); if (!date) return;
      const hours = parseHours(g('hours')); if (!hours) return;
      out.push({
        id: String(g('id') != null && g('id') !== '' ? Math.round(+g('id')) || g('id') : 'L' + (i + 2)),
        date, lawyer, clientCode: toInt(g('clientCode')), clientName: String(g('clientName') || '').trim(),
        caseCode: toInt(g('caseCode')), caseTitle: String(g('caseTitle') || '').trim(), hours: Math.round(hours * 1e6) / 1e6, note: String(g('note') || '')
      });
    });
    return out;
  }
  const toInt = v => { const n = parseInt(String(v).replace(/\D.*$/, ''), 10); return isNaN(n) ? null : n; };
  function parseDate(v, ym) {
    if (v == null || v === '') return null;
    if (typeof v === 'number') {
      let s = excelDate(v);
      // Excel às vezes interpreta dd/mm como mm/dd: corrige usando a coluna Ano-Mês
      const ref = typeof ym === 'number' ? excelDate(ym) : (typeof ym === 'string' && /\d{2}\/\d{4}/.test(ym) ? ym.slice(-4) + '-' + ym.slice(-7, -5) + '-01' : null);
      if (ref) {
        const [y, m, d] = s.split('-').map(Number), rm = +ref.slice(5, 7);
        if (m !== rm && d === rm && m <= 31) s = y + '-' + pad(d) + '-' + pad(m);
      }
      return s;
    }
    const t = String(v).trim();
    let m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/); if (m) return m[3] + '-' + pad(+m[2]) + '-' + pad(+m[1]);
    m = t.match(/^(\d{4})-(\d{2})-(\d{2})/); if (m) return m[1] + '-' + m[2] + '-' + m[3];
    return null;
  }
  function parseHours(v) {
    if (v == null || v === '') return 0;
    if (typeof v === 'number') return v < 2 ? v * 24 : v; // fração de dia (hh:mm) ou horas decimais
    const t = String(v).trim();
    const m = t.match(/^(\d+):(\d{2})(?::(\d{2}))?$/); if (m) return +m[1] + +m[2] / 60 + (+(m[3] || 0)) / 3600;
    const n = parseFloat(t.replace(',', '.')); return isNaN(n) ? 0 : n;
  }

  // mescla lançamentos importados no estado (upsert por Código) e cria casos/advogados novos
  function mergeEntries(state, incoming) {
    const S = state.settings || {}, adm = new Set((S.admClients || []).map(String));
    const byId = new Map(state.entries.map(e => [e.id, e]));
    let added = 0, updated = 0;
    for (const e of incoming) { if (byId.has(e.id)) updated++; else added++; byId.set(e.id, e); }
    state.entries = [...byId.values()].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    const lawyers = new Map(state.lawyers.map(l => [l.name, l]));
    const newLawyers = [], newCases = [];
    for (const e of incoming) if (!lawyers.has(e.lawyer)) {
      const l = { name: e.lawyer, area: 'A definir', dailyHours: null, monthHours: {}, monthlyCost: 0, costByMonth: {}, start: null, end: null, daysOverride: {}, includeInReports: true };
      lawyers.set(e.lawyer, l); state.lawyers.push(l); newLawyers.push(l.name);
    }
    const cases = new Map(state.cases.map(c => [String(c.code), c]));
    const tally = new Map();
    for (const e of incoming) {
      const k = String(e.caseCode);
      if (!cases.has(k)) {
        const c = { code: e.caseCode, title: e.caseTitle, clientCode: e.clientCode, clientName: e.clientName, area: null,
          hourType: adm.has(String(e.clientCode)) ? 'ADM' : 'CLIENTE', receipts: [], split: null, notes: '' };
        cases.set(k, c); state.cases.push(c); newCases.push(c.code);
      }
      const c = cases.get(k);
      if (c.clientCode == null) { c.clientCode = e.clientCode; c.clientName = c.clientName || e.clientName; }
      if (!c.area) { const t = tally.get(k) || {}; const a = (lawyers.get(e.lawyer) || {}).area || 'A definir'; t[a] = (t[a] || 0) + e.hours; tally.set(k, t); }
    }
    for (const [k, t] of tally) {
      const c = cases.get(k);
      c.area = c.hourType === 'ADM' ? 'Administrativo' : Object.entries(t).sort((a, b) => b[1] - a[1])[0][0];
      c.areas = c.area && c.area !== 'A definir' ? [c.area] : [];
    }
    state.cases.sort((a, b) => a.code - b.code);
    return { added, updated, newLawyers, newCases };
  }


  // ---------- Consolidação (área de preparação antes do cálculo) ----------
  // A importação NÃO altera o sistema: os lançamentos ficam em state.staging até o usuário clicar em "Calcular".
  function suggestArea(state, entries) {
    const la = new Map(state.lawyers.map(l => [l.name, l.area]));
    const t = {};
    for (const e of entries) { const a = la.get(e.lawyer) || 'A definir'; t[a] = (t[a] || 0) + e.hours; }
    const best = Object.entries(t).sort((a, b) => b[1] - a[1])[0];
    return best ? best[0] : 'A definir';
  }
  function stageImport(state, incoming, fileName, importedAt, forceCompetence) {
    const S = state.settings || {}, adm = new Set((S.admClients || []).map(String));
    const existingIds = new Set(state.entries.map(e => e.id));
    const dates = incoming.map(e => e.date).sort();
    const mcount = {};
    incoming.forEach(e => { const m = e.date.slice(0, 7); mcount[m] = (mcount[m] || 0) + 1; });
    const competence = forceCompetence || Object.entries(mcount).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? 1 : -1))[0][0];
    const byCase = new Map();
    for (const e of incoming) { const k = String(e.caseCode); if (!byCase.has(k)) byCase.set(k, []); byCase.get(k).push(e); }
    const cases = {};
    for (const [k, es] of byCase) {
      const c = state.cases.find(x => String(x.code) === k);
      const first = es[0];
      const isAdm = c ? c.hourType === 'ADM' : adm.has(String(first.clientCode));
      const known = c ? caseAreas(c) : [];
      const areas = known.length ? known : [isAdm ? 'Administrativo' : suggestArea(state, es)].filter(a => a && a !== 'A definir');
      const area = areas[0] || 'A definir';
      const rs = c ? (c.receipts || []).filter(r => r.competence === competence) : [];
      const rsplit = rs.find(r => r.split && Object.keys(r.split).length);
      cases[k] = {
        code: first.caseCode, title: c ? c.title : first.caseTitle,
        clientCode: c && c.clientCode != null ? c.clientCode : first.clientCode, clientName: c && c.clientName ? c.clientName : first.clientName,
        hourType: isAdm ? 'ADM' : 'CLIENTE', area, areas, isNew: !c, areaSuggested: !known.length && !isAdm,
        lawyerAreas: Object.assign({}, (c && c.lawyerAreas) || {}), split: rsplit ? Object.assign({}, rsplit.split) : null,
        receipts: rs.map(r => Object.assign({}, r)),
        reviewed: false
      };
    }
    // casos que já têm recebimento nesta competência, mesmo sem horas na planilha
    for (const c of state.cases) {
      const k = String(c.code);
      if (cases[k] || !(c.receipts || []).some(r => r.competence === competence)) continue;
      const rs = c.receipts.filter(r => r.competence === competence), rsplit = rs.find(r => r.split && Object.keys(r.split).length);
      cases[k] = { code: c.code, title: c.title, clientCode: c.clientCode, clientName: c.clientName, hourType: c.hourType || 'CLIENTE', area: caseAreas(c)[0] || 'A definir', areas: caseAreas(c),
        lawyerAreas: Object.assign({}, c.lawyerAreas || {}), split: rsplit ? Object.assign({}, rsplit.split) : null, isNew: false, areaSuggested: false, manual: true, receipts: c.receipts.filter(r => r.competence === competence).map(r => Object.assign({}, r)), reviewed: false };
    }
    const knownLawyers = new Set(state.lawyers.map(l => l.name));
    state.staging = {
      id: 'imp' + Date.now(), fileName: fileName || 'timesheet.xlsx', importedAt: importedAt || new Date().toISOString(),
      from: dates[0], to: dates[dates.length - 1], competence, entries: incoming, cases,
      summary: {
        rows: incoming.length, added: incoming.filter(e => !existingIds.has(e.id)).length, updated: incoming.filter(e => existingIds.has(e.id)).length,
        newLawyers: [...new Set(incoming.map(e => e.lawyer).filter(n => !knownLawyers.has(n)))],
        newCases: Object.values(cases).filter(c => c.isNew).map(c => c.code)
      }
    };
    return state.staging;
  }

  // remove casos (linhas) da consolidação, com seus lançamentos
  function removeStagingCases(state, codes) {
    const st = state.staging; if (!st) return;
    const rm = new Set(codes.map(String));
    for (const k of rm) delete st.cases[k];
    st.entries = st.entries.filter(e => !rm.has(String(e.caseCode)));
    const existing = new Set(state.entries.map(e => e.id));
    st.summary.rows = st.entries.length;
    st.summary.added = st.entries.filter(e => !existing.has(e.id)).length;
    st.summary.updated = st.entries.length - st.summary.added;
    st.summary.newCases = Object.values(st.cases).filter(c => c.isNew).map(c => c.code);
    const lw = new Set(state.lawyers.map(l => l.name));
    st.summary.newLawyers = [...new Set(st.entries.map(e => e.lawyer).filter(n => !lw.has(n)))];
  }
  // advogados de um caso na consolidação: horas da planilha + ajustes (incluir, remover, alterar horas)
  function stagingLines(state, st, d) {
    const kw = ((state.settings || {}).excludeKeyword || '').toLowerCase();
    const orig = {};
    for (const e of st.entries) if (String(e.caseCode) === String(d.code) && !(kw && (e.note || '').toLowerCase().includes(kw))) orig[e.lawyer] = (orig[e.lawyer] || 0) + e.hours;
    const removed = new Set(d.removed || []), adj = d.hours || {};
    const names = [...new Set([...Object.keys(orig), ...Object.keys(adj)])];
    return names.map(n => ({ name: n, sheet: orig[n] || 0, added: !(n in orig), removed: removed.has(n), hours: removed.has(n) ? 0 : (adj[n] != null ? +adj[n] : (orig[n] || 0)) }))
      .sort((a, b) => b.hours - a.hours || a.name.localeCompare(b.name));
  }
  const slug = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-');
  // aplica a consolidação: grava lançamentos, casos (área, tipo, cliente) e recebimentos da competência
  function applyStaging(state, appliedAt) {
    const st = state.staging;
    if (!st) throw new Error('Não há importação pendente.');
    // guarda a consolidação como foi preparada, para poder reabrir e revisar depois
    const snap = JSON.parse(JSON.stringify(st)); delete snap.reopenOf; delete snap.reopenedAt;
    // revisão de uma consolidação já calculada: desfaz o cálculo anterior antes de aplicar o novo
    if (st.reopenOf) { revertConsolidation(state, st.reopenOf); st.id = st.reopenOf; snap.id = st.id; }
    // linhas marcadas como "Considerar no dashboard: NÃO" não sobem para o sistema
    const skipped = Object.values(st.cases).filter(d => d.include === false);
    const skip = new Set(skipped.map(d => String(d.code)));
    st.entries = st.entries.filter(e => !skip.has(String(e.caseCode)));
    for (const k of skip) delete st.cases[k];
    // ajustes de advogados/horas feitos na consolidação
    const dropIds = new Set(), extra = [];
    for (const d of Object.values(st.cases)) {
      const es = st.entries.filter(e => String(e.caseCode) === String(d.code));
      const removed = new Set(d.removed || []);
      es.forEach(e => { if (removed.has(e.lawyer)) dropIds.add(e.id); });
      const lastDate = es.length ? es.map(e => e.date).sort().pop() : (st.to.slice(0, 7) === st.competence ? st.to : monthEnd(st.competence));
      for (const l of stagingLines(state, st, d)) {
        if (l.removed) continue;
        const delta = Math.round((l.hours - l.sheet) * 1e6) / 1e6;
        if (Math.abs(delta) < 1e-6) continue;
        const ref = es[0] || {};
        extra.push({ id: 'aj-' + st.id + '-' + d.code + '-' + slug(l.name), date: lastDate, lawyer: l.name, clientCode: d.clientCode != null ? d.clientCode : ref.clientCode,
          clientName: d.clientName || ref.clientName || '', caseCode: +d.code, caseTitle: d.title || ref.caseTitle || '', hours: delta, note: 'Ajuste manual na consolidação', manual: true });
      }
    }
    st.entries = st.entries.filter(e => !dropIds.has(e.id)).concat(extra);
    state.entries = state.entries.filter(e => !dropIds.has(e.id));
    st.entries.forEach(e => { e.importId = st.id; });
    { const ex = new Set(state.entries.map(e => e.id)); st.summary.added = st.entries.filter(e => !ex.has(e.id)).length; st.summary.updated = st.entries.length - st.summary.added; }
    mergeEntries(state, st.entries);
    const months = new Set([st.competence]);
    for (const d of Object.values(st.cases)) {
      let c = state.cases.find(x => String(x.code) === String(d.code));
      if (!c) { // caso incluído manualmente na consolidação (recebimento sem horas)
        c = { code: +d.code, title: d.title || ('Caso ' + d.code), clientCode: d.clientCode != null ? d.clientCode : null, clientName: d.clientName || '', area: 'A definir', hourType: 'CLIENTE', receipts: [], split: null, notes: '' };
        state.cases.push(c); state.cases.sort((x, y) => x.code - y.code);
      }
      const ar = caseAreas(d);
      c.areas = ar; c.area = ar[0] || 'A definir'; c.hourType = d.hourType === 'ADM' ? 'ADM' : 'CLIENTE';
      const la = Object.assign({}, c.lawyerAreas || {}, d.lawyerAreas || {});
      Object.keys(la).forEach(n => { if (!la[n]) delete la[n]; });
      c.lawyerAreas = la;
      const sp = d.split && Object.keys(d.split).length ? Object.assign({}, d.split) : null;
      if (d.clientName) { c.clientName = d.clientName; c.clientCode = d.clientCode != null ? d.clientCode : c.clientCode; }
      const keep = (c.receipts || []).filter(r => !months.has(r.competence));
      const office = !!d.office && !sp && !stagingLines(state, st, d).some(l => !l.removed && l.hours > 0);
      const add = (d.receipts || []).filter(r => +r.amount > 0).map((r, i) => Object.assign({ id: r.id || (st.id + '-' + d.code + '-' + i), competence: st.competence, paidOn: r.paidOn || null, amount: +r.amount, note: r.note || '', split: sp }, office ? { office: true } : {}));
      c.receipts = keep.concat(add);
    }
    state.importHistory = state.importHistory || [];
    state.importHistory.unshift({ id: st.id, fileName: st.fileName, importedAt: st.importedAt, appliedAt: appliedAt || new Date().toISOString(),
      from: st.from, to: st.to, competence: st.competence, rows: st.entries.length, added: st.summary.added, updated: st.summary.updated, cases: Object.keys(st.cases).length, skipped: skipped.length });
    state.consolidations = state.consolidations || {};
    state.consolidations[st.id] = snap;
    state.staging = null;
    return state;
  }
  // remove do sistema o que uma consolidação calculada gravou (lançamentos, recebimentos da competência e histórico)
  function revertConsolidation(state, id) {
    const h = (state.importHistory || []).find(x => x.id === id), snap = (state.consolidations || {})[id];
    const codes = new Set(state.entries.filter(e => e.importId === id).map(e => String(e.caseCode)));
    if (snap) Object.values(snap.cases || {}).forEach(d => { if (d.include !== false) codes.add(String(d.code)); });
    state.entries = state.entries.filter(e => e.importId !== id);
    const comp = h ? h.competence : snap && snap.competence;
    if (comp) state.cases.forEach(c => { if (codes.has(String(c.code))) c.receipts = (c.receipts || []).filter(r => r.competence !== comp); });
    state.importHistory = (state.importHistory || []).filter(x => x.id !== id);
  }
  // reabre uma consolidação já calculada para editar e revisar. O sistema só muda ao recalcular.
  function reopenConsolidation(state, id, reopenedAt) {
    if (state.staging) throw new Error('Já existe uma consolidação em andamento. Calcule ou descarte antes de reabrir outra.');
    const h = (state.importHistory || []).find(x => x.id === id);
    if (!h) throw new Error('Consolidação não encontrada.');
    const snap = (state.consolidations || {})[id];
    const others = state.entries.filter(e => e.importId !== id);
    let st;
    if (snap) st = JSON.parse(JSON.stringify(snap));
    else { // consolidações calculadas antes desta versão: reconstrói a partir do que foi gravado
      const batch = state.entries.filter(e => e.importId === id);
      const sheet = batch.filter(e => !e.manual).map(e => { const x = Object.assign({}, e); delete x.importId; return x; });
      if (!sheet.length) throw new Error('Esta consolidação não tem lançamentos da planilha para revisar.');
      st = stageImport(Object.assign({}, state, { entries: others, staging: null }), sheet, h.fileName, h.importedAt, h.competence);
      const kw = ((state.settings || {}).excludeKeyword || '').toLowerCase();
      for (const a of batch.filter(e => e.manual)) {
        const d = st.cases[String(a.caseCode)]; if (!d) continue;
        const base = sheet.filter(e => String(e.caseCode) === String(a.caseCode) && e.lawyer === a.lawyer && !(kw && (e.note || '').toLowerCase().includes(kw))).reduce((x, e) => x + e.hours, 0);
        d.hours = d.hours || {}; d.hours[a.lawyer] = Math.round(((d.hours[a.lawyer] != null ? +d.hours[a.lawyer] : base) + a.hours) * 1e6) / 1e6;
      }
    }
    st.id = id;
    // traz as alterações feitas depois do cálculo (área, tipo de horas, recebimentos editados em Casos)
    for (const d of Object.values(st.cases)) {
      const c = state.cases.find(x => String(x.code) === String(d.code)); if (!c) continue;
      const ar = caseAreas(c);
      d.areas = ar; d.area = ar[0] || 'A definir'; d.hourType = c.hourType === 'ADM' ? 'ADM' : 'CLIENTE';
      d.lawyerAreas = Object.assign({}, c.lawyerAreas || {}); d.title = c.title || d.title; d.isNew = false; d.areaSuggested = false;
      if (d.include !== false) {
        const rs = (c.receipts || []).filter(r => r.competence === st.competence), sp = rs.find(r => r.split && Object.keys(r.split).length);
        d.receipts = rs.map(r => Object.assign({}, r)); d.split = sp ? Object.assign({}, sp.split) : null; d.office = rs.some(r => r.office);
      }
    }
    const ex = new Set(others.map(e => e.id)), lw = new Set(state.lawyers.map(l => l.name));
    st.summary = { rows: st.entries.length, added: st.entries.filter(e => !ex.has(e.id)).length, updated: st.entries.filter(e => ex.has(e.id)).length,
      newLawyers: [...new Set(st.entries.map(e => e.lawyer).filter(n => !lw.has(n)))], newCases: Object.values(st.cases).filter(c => c.isNew).map(c => c.code) };
    st.reopenOf = id; st.reopenedAt = reopenedAt || new Date().toISOString(); st.appliedAt = h.appliedAt;
    state.staging = st;
    return st;
  }


  // ---------- Dados importados: lotes e exclusão ----------
  const MN = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  const batchKey = e => e.importId || ('sem-registro-' + e.date.slice(0, 7));
  function importBatches(state) {
    const hist = new Map((state.importHistory || []).map(h => [h.id, h]));
    const map = new Map();
    for (const e of state.entries) {
      const k = batchKey(e);
      let b = map.get(k);
      if (!b) { b = { id: k, entries: 0, hours: 0, from: e.date, to: e.date, lawyers: new Set(), cases: new Set() }; map.set(k, b); }
      b.entries++; b.hours += e.hours; b.lawyers.add(e.lawyer); b.cases.add(e.caseCode);
      if (e.date < b.from) b.from = e.date; if (e.date > b.to) b.to = e.date;
    }
    const out = [...map.values()].map(b => {
      const h = hist.get(b.id), m = b.id.startsWith('sem-registro-') ? b.id.slice(13) : null;
      return { id: b.id, fileName: h ? h.fileName : 'Lançamentos sem registro de importação · ' + MN[+m.slice(5, 7) - 1] + '/' + m.slice(2, 4),
        legacy: !h, appliedAt: h ? h.appliedAt : null, importedAt: h ? h.importedAt : null, competence: h ? h.competence : m,
        from: b.from, to: b.to, entries: b.entries, hours: b.hours, lawyers: b.lawyers.size, cases: b.cases.size, status: 'calculado' };
    });
    out.sort((a, b) => (b.appliedAt || b.to).localeCompare(a.appliedAt || a.to));
    return out;
  }
  function batchEntries(state, id) { return state.entries.filter(e => batchKey(e) === id); }
  // prévia/execução de exclusão. scope: {importId} | {from,to} | {all:true}
  function selectForDelete(state, scope) {
    if (scope.all) return state.entries.slice();
    if (scope.importId) return state.entries.filter(e => batchKey(e) === scope.importId);
    return state.entries.filter(e => (!scope.from || e.date >= scope.from) && (!scope.to || e.date <= scope.to));
  }
  function deletePreview(state, scope, removeReceipts) {
    const del = selectForDelete(state, scope);
    const months = receiptMonths(state, scope, del);
    const receipts = removeReceipts ? state.cases.reduce((n, c) => n + (c.receipts || []).filter(r => months.has(r.competence)).length, 0) : 0;
    const amount = removeReceipts ? state.cases.reduce((n, c) => n + (c.receipts || []).filter(r => months.has(r.competence)).reduce((a, r) => a + (+r.amount || 0), 0), 0) : 0;
    return { entries: del.length, hours: del.reduce((a, e) => a + e.hours, 0), receipts, amount, months: [...months].sort() };
  }
  function receiptMonths(state, scope, del) {
    if (scope.all) return new Set(state.cases.flatMap(c => (c.receipts || []).map(r => r.competence)));
    if (scope.importId) {
      const h = (state.importHistory || []).find(x => x.id === scope.importId);
      return new Set(h ? [h.competence] : scope.importId.startsWith('sem-registro-') ? [scope.importId.slice(13)] : []);
    }
    return new Set(scope.from && scope.to ? monthsIn(scope.from, scope.to) : del.map(e => e.date.slice(0, 7)));
  }
  function deleteData(state, scope, removeReceipts) {
    const prev = deletePreview(state, scope, removeReceipts);
    const del = new Set(selectForDelete(state, scope).map(e => e.id));
    const months = new Set(prev.months);
    state.entries = state.entries.filter(e => !del.has(e.id));
    if (removeReceipts) state.cases.forEach(c => { c.receipts = (c.receipts || []).filter(r => !months.has(r.competence)); });
    if (scope.importId) state.importHistory = (state.importHistory || []).filter(h => h.id !== scope.importId);
    if (scope.importId && state.consolidations) delete state.consolidations[scope.importId];
    if (scope.all) { state.cases = []; state.importHistory = []; state.staging = null; state.consolidations = {}; }
    else {
      // histórico: remove lotes que ficaram sem lançamentos
      const alive = new Set(state.entries.map(batchKey));
      state.importHistory = (state.importHistory || []).filter(h => alive.has(h.id));
      if (state.consolidations) { const keep = new Set(state.importHistory.map(h => h.id)); Object.keys(state.consolidations).forEach(k => { if (!keep.has(k)) delete state.consolidations[k]; }); }
    }
    return prev;
  }

  // cria o calendário dos meses (anos com dados + ano atual) e passa os advogados com o padrão a seguir a regra do mês
  function ensureCalendar(state, todayYear) {
    if (state.calendar && Object.keys(state.calendar).length) return false;
    const def = +((state.settings || {}).defaultDailyHours) || 6, cal = {};
    const years = new Set(state.entries.map(e => e.date.slice(0, 4))); years.add(String(todayYear || new Date().getFullYear()));
    const withData = new Set(state.entries.map(e => e.date.slice(0, 7)));
    [...years].sort().forEach(y => { for (let i = 1; i <= 12; i++) { const m = y + '-' + pad(i); cal[m] = { dailyHours: null, workdays: null, holidaysAdded: [], holidaysRemoved: [], reviewed: withData.has(m), reviewedAt: withData.has(m) ? new Date().toISOString() : null }; } });
    state.calendar = cal;
    (state.lawyers || []).forEach(l => { if (has(l.dailyHours) && +l.dailyHours === def) l.dailyHours = null; l.monthHours = l.monthHours || {}; });
    return true;
  }
  // regra do escritório: horas/dia é sempre a mesma (padrão, 6 h); o que muda é o nº de dias úteis
  // (do mês, no Calendário de horas, ou do advogado no mês, em caso de férias). Idempotente.
  function normalizeHoursRule(state) {
    let changed = false;
    const def = +((state.settings || {}).defaultDailyHours) || 6;
    Object.values(state.calendar || {}).forEach(c => { if (c && has(c.dailyHours)) { c.dailyHours = null; changed = true; } });
    (state.lawyers || []).forEach(l => {
      if (has(l.dailyHours)) { l.dailyHours = null; changed = true; }
      Object.entries(l.monthHours || {}).forEach(([m, h]) => { l.daysOverride = l.daysOverride || {}; if (!has(l.daysOverride[m])) l.daysOverride[m] = Math.round(+h / def * 100) / 100; changed = true; });
      if (l.monthHours && Object.keys(l.monthHours).length) l.monthHours = {};
    });
    return changed;
  }
  // valores fixos (pagamentos) dos advogados: items = [{ name, month: 'YYYY-MM', value (null = volta ao padrão), note }]
  function applyCostItems(state, items) {
    const byName = new Map((state.lawyers || []).map(l => [l.name, l]));
    let applied = 0; const missing = [];
    for (const it of items || []) {
      const l = byName.get(it.name);
      if (!l) { missing.push(it.name); continue; }
      if (!/^\d{4}-\d{2}$/.test(String(it.month || ''))) continue;
      l.costByMonth = l.costByMonth || {}; l.costNotes = l.costNotes || {};
      if (it.value == null || it.value === '') { delete l.costByMonth[it.month]; delete l.costNotes[it.month]; }
      else { l.costByMonth[it.month] = Math.round(+it.value * 100) / 100; if (it.note != null) { if (String(it.note).trim()) l.costNotes[it.month] = String(it.note).trim(); else delete l.costNotes[it.month]; } }
      applied++;
    }
    return { applied, missing: [...new Set(missing)] };
  }
  // resumo do calendário de um mês (para a tela Calendário de horas)
  function calendarMonth(state, m) {
    useCalendar(state);
    const cfg = monthCfg(m), y = +m.slice(0, 4), rm = new Set(cfg.holidaysRemoved || []);
    let weekdays = 0; for (let d = parse(m + '-01'), end = parse(monthEnd(m)); d <= end; d = addDays(d, 1)) { const w = d.getUTCDay(); if (w && w !== 6) weekdays++; }
    const wd = s => { const w = parse(s).getUTCDay(); return w !== 0 && w !== 6; };
    const national = nationalHolidays(y).filter(h => h.date.startsWith(m)).map(h => Object.assign({}, h, { weekday: wd(h.date), removed: rm.has(h.date), kind: 'nacional' }));
    const added = (cfg.holidaysAdded || []).filter(h => h && h.date && h.date.startsWith(m)).map(h => Object.assign({}, h, { weekday: wd(h.date), removed: false, kind: 'adicional' }));
    const auto = autoMonthDays(m), days = monthDays(m), daily = monthDaily(m);
    return { month: m, weekdays, holidays: national.concat(added).sort((a, b) => (a.date < b.date ? -1 : 1)), autoDays: auto, workdays: has(cfg.workdays) ? +cfg.workdays : null,
      days, dailyHours: daily, dailyCustom: has(cfg.dailyHours), potential: days * daily, reviewed: !!cfg.reviewed, reviewedAt: cfg.reviewedAt || null };
  }
  // dias e horas do advogado num mês: automático (calendário + entrada/saída) e o considerado (com ajuste de férias da ficha)
  function lawyerMonth(state, l, m) {
    useCalendar(state);
    const ms = m + '-01', me = monthEnd(m);
    const auto = lawyerPotential(Object.assign({}, l, { monthHours: {}, daysOverride: {} }), ms, me), cur = lawyerPotential(l, ms, me);
    const ov = l.daysOverride && has(l.daysOverride[m]) ? +l.daysOverride[m] : null;
    return { daily: lawyerDaily(l, m), autoDays: auto.days, autoHours: auto.potential, days: ov != null ? ov : auto.days, hours: cur.potential, override: ov };
  }

  const api = { OFFICE, applyCostItems, normalizeHoursRule, ensureCalendar, useCalendar, calendarMonth, lawyerMonth, lawyerPotential, nationalHolidays, caseAreas, removeStagingCases, stagingLines, importBatches, batchEntries, deletePreview, deleteData, stageImport, applyStaging, reopenConsolidation, revertConsolidation, compute, entriesFromGrid, mergeEntries, businessDays, holidays, monthsIn, lawyerCost, lawyerDays, parseDate, parseHours };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Engine = api;
})(typeof window !== 'undefined' ? window : globalThis);
