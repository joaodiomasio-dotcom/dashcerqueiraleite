// API do Relatório de Produtividade para Netlify Functions.
// Mesmo contrato da API .NET (backend/): /api/state, /api/dashboard, /api/cases, ... + autenticação e usuários.
// As regras de cálculo vêm do mesmo motor usado na interface (engine.cjs), validado contra o motor C#.
import crypto from 'node:crypto';
import Engine from './engine.cjs';
import SEED from './seed.mjs';

const MASTER = { email: 'joaodiomasio@marjo.com', name: 'João Diomasio', role: 'admin', master: true, active: true,
  hash: 'pbkdf2$210000$SzgQ88hCY1KKAPJJYG4dNg==$+k2MHVpaFR4nJE283QmYR7Xjosskx/zCrByBvX9R1A0=' };
const ROLES = ['admin', 'editor', 'viewer'];
const TOKEN_HOURS = 12;

const clone = o => JSON.parse(JSON.stringify(o));
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
const fail = (status, error) => json({ error }, status);
const b64u = b => Buffer.from(b).toString('base64url');
const norm = e => String(e || '').trim().toLowerCase();
const pub = u => ({ email: u.email, name: u.name, role: u.role, master: !!u.master, active: u.active !== false, lastLogin: u.lastLogin || null, createdAt: u.createdAt || null });

// ---------- senhas (PBKDF2-SHA256, mesmo formato do .NET e do protótipo) ----------
const pbkdf2 = (pw, salt, it) => new Promise((ok, ko) => crypto.pbkdf2(pw, salt, it, 32, 'sha256', (e, k) => (e ? ko(e) : ok(k))));
export async function hashPassword(pw) { const salt = crypto.randomBytes(16), it = 210000; return `pbkdf2$${it}$${salt.toString('base64')}$${(await pbkdf2(pw, salt, it)).toString('base64')}`; }
export async function verifyPassword(pw, stored) {
  const [alg, it, salt, hash] = String(stored || '').split('$'); if (alg !== 'pbkdf2') return false;
  const h = await pbkdf2(String(pw || ''), Buffer.from(salt, 'base64'), +it), ref = Buffer.from(hash, 'base64');
  return h.length === ref.length && crypto.timingSafeEqual(h, ref);
}
function validPw(p) { if (!p || String(p).length < 6) throw new HttpError(400, 'A senha deve ter pelo menos 6 caracteres.'); }
class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }

export function createApi({ store, env = process.env }) {
  // ---------- persistência ----------
  async function loadState() {
    let s = await store.getJSON('state');
    if (!s) { s = clone(SEED); }
    s.staging = s.staging === undefined ? null : s.staging; s.importHistory = s.importHistory || [];
    const changed = Engine.ensureCalendar(s) | Engine.normalizeHoursRule(s);
    if (changed) await store.setJSON('state', s);
    return s;
  }
  const saveState = s => store.setJSON('state', s);
  async function loadUsers() {
    let u = await store.getJSON('users');
    if (!Array.isArray(u) || !u.length) { u = [Object.assign({ createdAt: new Date().toISOString() }, MASTER)]; await store.setJSON('users', u); }
    return u;
  }
  async function secret() {
    if (env.AUTH_SECRET) return env.AUTH_SECRET;
    let s = await store.getJSON('secret');
    if (!s || !s.value) { s = { value: crypto.randomBytes(32).toString('hex') }; await store.setJSON('secret', s); }
    return s.value;
  }
  // ---------- tokens ----------
  async function sign(user) {
    const payload = b64u(JSON.stringify({ sub: user.email, exp: Date.now() + TOKEN_HOURS * 3600e3 }));
    return payload + '.' + b64u(crypto.createHmac('sha256', await secret()).update(payload).digest());
  }
  async function authUser(req) {
    const h = req.headers.get('authorization') || '', t = h.startsWith('Bearer ') ? h.slice(7) : '';
    const [payload, sig] = t.split('.'); if (!payload || !sig) return null;
    const exp = b64u(crypto.createHmac('sha256', await secret()).update(payload).digest());
    if (exp.length !== sig.length || !crypto.timingSafeEqual(Buffer.from(exp), Buffer.from(sig))) return null;
    let p; try { p = JSON.parse(Buffer.from(payload, 'base64url').toString()); } catch { return null; }
    if (!p.exp || p.exp < Date.now()) return null;
    const u = (await loadUsers()).find(x => x.email === p.sub && x.active !== false);
    return u || null;
  }
  const need = (u, level) => {
    if (!u) throw new HttpError(401, 'Faça login para continuar.');
    if (level === 'admin' && u.role !== 'admin') throw new HttpError(403, 'Apenas administradores podem fazer isso.');
    if (level === 'edit' && u.role === 'viewer') throw new HttpError(403, 'Seu perfil é somente leitura.');
  };

  // ---------- rotas ----------
  return async function handle(req) {
    try {
      const url = new URL(req.url), path = url.pathname.replace(/^\/\.netlify\/functions\/api/, '/api').replace(/\/+$/, '');
      const m = req.method, body = async () => { try { return await req.json(); } catch { return {}; } };
      const seg = path.split('/').filter(Boolean).slice(1); // depois de "api"
      const route = '/' + seg.join('/');

      if (route === '/health') return json({ ok: true, auth: true, backend: 'netlify', version: '1.1.0' });

      if (route === '/auth/login' && m === 'POST') {
        const { email, password } = await body(); const users = await loadUsers(); const u = users.find(x => x.email === norm(email));
        if (!u || u.active === false || !(await verifyPassword(password, u.hash))) return fail(401, 'E-mail ou senha inválidos.');
        u.lastLogin = new Date().toISOString(); await store.setJSON('users', users);
        return json({ token: await sign(u), user: pub(u) });
      }
      const user = await authUser(req);
      need(user, 'read');

      if (route === '/auth/me' && m === 'GET') return json(pub(user));
      if (route === '/auth/password' && m === 'POST') {
        const { current, next } = await body(); const users = await loadUsers(); const u = users.find(x => x.email === user.email);
        if (!(await verifyPassword(current, u.hash))) return fail(400, 'Senha atual incorreta.');
        validPw(next); u.hash = await hashPassword(next); await store.setJSON('users', users); return json({ ok: true });
      }
      // usuários (somente administradores)
      if (seg[0] === 'users') {
        need(user, 'admin');
        const users = await loadUsers();
        if (seg.length === 1 && m === 'GET') return json(users.map(pub));
        if (seg.length === 1 && m === 'POST') {
          const d = await body(), email = norm(d.email);
          if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return fail(400, 'E-mail inválido.');
          if (users.some(u => u.email === email)) return fail(409, 'Já existe um usuário com esse e-mail.');
          if (!ROLES.includes(d.role)) return fail(400, 'Perfil inválido.'); validPw(d.password);
          users.push({ email, name: String(d.name || '').trim() || email, role: d.role, active: true, hash: await hashPassword(d.password), createdAt: new Date().toISOString() });
          await store.setJSON('users', users); return json(users.map(pub), 201);
        }
        const target = users.find(u => u.email === norm(decodeURIComponent(seg[1] || '')));
        if (!target) return fail(404, 'Usuário não encontrado.');
        if (m === 'PUT') {
          const d = await body();
          if (target.master && ((d.role && d.role !== 'admin') || d.active === false)) return fail(400, 'O usuário master não pode perder o acesso de administrador.');
          if (target.email === user.email && d.active === false) return fail(400, 'Você não pode desativar o próprio usuário.');
          if (d.name != null) target.name = String(d.name).trim() || target.name;
          if (d.role) { if (!ROLES.includes(d.role)) return fail(400, 'Perfil inválido.'); target.role = d.role; }
          if (d.active != null) target.active = !!d.active;
          if (d.password) { validPw(d.password); target.hash = await hashPassword(d.password); }
          await store.setJSON('users', users); return json(users.map(pub));
        }
        if (m === 'DELETE') {
          if (target.master) return fail(400, 'O usuário master não pode ser excluído.');
          if (target.email === user.email) return fail(400, 'Você não pode excluir o próprio usuário.');
          const rest = users.filter(u => u !== target); await store.setJSON('users', rest); return json(rest.map(pub));
        }
        return fail(405, 'Método não permitido.');
      }

      // dados
      if (route === '/state' && m === 'GET') return json(await loadState());
      if (route === '/dashboard' && m === 'GET') {
        // advogado, cliente, caso, área e months aceitam vários valores (?lawyer=A&lawyer=B)
        const sp = url.searchParams, all = k => sp.getAll(k).filter(Boolean);
        return json(Engine.compute(await loadState(), { from: sp.get('from') || null, to: sp.get('to') || null, lawyer: all('lawyer'), client: all('client'), caseCode: all('caseCode'), area: all('area'), months: all('months') }));
      }
      if (route === '/imports' && m === 'GET') return json(Engine.importBatches(await loadState()));

      need(user, 'edit');
      const st = await loadState();
      const done = async (out = st) => { await saveState(st); return json(out); };

      if (seg[0] === 'cases' && seg[1] && m === 'PUT') {
        const c = await body(), code = +seg[1];
        if (+c.code !== code) return fail(400, 'Código do caso divergente.');
        if (!['CLIENTE', 'ADM'].includes(c.hourType)) return fail(400, 'Tipo de horas deve ser CLIENTE ou ADM.');
        (c.receipts || []).forEach(r => { if (!r.id) r.id = 'r' + crypto.randomBytes(4).toString('hex'); });
        const i = st.cases.findIndex(x => x.code === code); if (i >= 0) st.cases[i] = c; else { st.cases.push(c); st.cases.sort((a, b) => a.code - b.code); }
        return done();
      }
      if (route === '/lawyers' && m === 'PUT') {
        const { originalName, lawyer: l } = await body(); if (!l || !String(l.name || '').trim()) return fail(400, 'Nome obrigatório.');
        const i = originalName ? st.lawyers.findIndex(x => x.name === originalName) : -1; if (i >= 0) st.lawyers[i] = l; else st.lawyers.push(l);
        if (originalName && originalName !== l.name) {
          st.entries.forEach(e => { if (e.lawyer === originalName) e.lawyer = l.name; });
          st.cases.forEach(c => { if (c.split && c.split[originalName] != null) { c.split[l.name] = c.split[originalName]; delete c.split[originalName]; } });
        }
        return done();
      }
      if (route === '/lawyers/costs' && m === 'POST') {
        const { items } = await body(); if (!Array.isArray(items) || !items.length) return fail(400, 'Nenhum valor informado.');
        const result = Engine.applyCostItems(st, items); await saveState(st); return json({ result, state: st });
      }
      if (route === '/settings' && m === 'PUT') { st.settings = await body(); return done(); }
      if (seg[0] === 'calendar' && seg[1] && m === 'PUT') {
        if (!/^\d{4}-\d{2}$/.test(seg[1])) return fail(400, 'Mês inválido (use yyyy-MM).');
        st.calendar = st.calendar || {}; st.calendar[seg[1]] = await body(); return done();
      }
      if (route === '/import/entries' && m === 'POST') {
        const { fileName, entries } = await body();
        if (!Array.isArray(entries) || !entries.length) return fail(400, 'Nenhum lançamento válido encontrado na planilha.');
        Engine.stageImport(st, entries, String(fileName || 'timesheet.xlsx')); await saveState(st);
        return json({ staging: st.staging, state: st });
      }
      if (route === '/staging' && m === 'PUT') {
        if (!st.staging) return fail(400, 'Não há importação pendente.');
        const d = await body(); if (d.competence) st.staging.competence = d.competence;
        st.staging.cases = d.cases || {};
        // linhas excluídas levam junto seus lançamentos
        const keep = new Set(Object.keys(st.staging.cases)); const removed = [...new Set(st.staging.entries.map(e => String(e.caseCode)))].filter(k => !keep.has(k));
        const cases = st.staging.cases; Engine.removeStagingCases(st, removed); st.staging.cases = cases;
        return done();
      }
      if (route === '/staging/apply' && m === 'POST') { if (!st.staging) return fail(400, 'Não há importação pendente.'); Engine.applyStaging(st); return done(); }
      if (route === '/staging' && m === 'DELETE') { st.staging = null; return done(); }
      if (route === '/staging/reopen' && m === 'POST') {
        const d = await body();
        try { Engine.reopenConsolidation(st, String(d.id || '')); } catch (e) { return fail(400, e.message); }
        return done();
      }
      if (route === '/data/delete' && m === 'POST') {
        const d = await body();
        if (!d.all && !d.importId && !(d.from && d.to)) return fail(400, 'Informe a planilha (importId), o período (from/to) ou all=true.');
        const scope = d.all ? { all: true } : d.importId ? { importId: d.importId } : { from: d.from, to: d.to };
        const result = Engine.deleteData(st, scope, !!d.removeReceipts); await saveState(st);
        return json({ result, state: st });
      }
      if (route === '/reset' && m === 'POST') {
        need(user, 'admin');
        const s = clone(SEED); s.staging = null; s.importHistory = s.importHistory || []; Engine.ensureCalendar(s); Engine.normalizeHoursRule(s);
        await saveState(s); return json(s);
      }
      return fail(404, 'Rota não encontrada.');
    } catch (e) {
      if (e instanceof HttpError) return fail(e.status, e.message);
      console.error(e); return fail(500, 'Erro interno: ' + e.message);
    }
  };
}
