/* Autenticação e usuários.
 * - Modo servidor (Netlify ou .NET): o backend valida a senha (PBKDF2) e emite um token assinado (HMAC).
 * - Modo protótipo (sem servidor): usuários ficam neste navegador; serve só para demonstração. */
(function (root) {
  'use strict';
  const MASTER = { email: 'joaodiomasio@marjo.com', name: 'João Diomasio', role: 'admin', master: true, active: true,
    hash: 'pbkdf2$210000$SzgQ88hCY1KKAPJJYG4dNg==$+k2MHVpaFR4nJE283QmYR7Xjosskx/zCrByBvX9R1A0=' };
  const ROLES = { admin: 'Administrador', editor: 'Editor', viewer: 'Somente leitura' };
  const b64 = { dec: s => Uint8Array.from(atob(s), c => c.charCodeAt(0)), enc: u => btoa(String.fromCharCode(...new Uint8Array(u))) };
  async function pbkdf2(pw, salt, it) {
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveBits']);
    return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: it }, key, 256));
  }
  async function hashPassword(pw) { const salt = crypto.getRandomValues(new Uint8Array(16)), it = 210000; return 'pbkdf2$' + it + '$' + b64.enc(salt) + '$' + b64.enc(await pbkdf2(pw, salt, it)); }
  async function verify(pw, stored) {
    const [alg, it, salt, hash] = String(stored || '').split('$'); if (alg !== 'pbkdf2') return false;
    const h = await pbkdf2(pw, b64.dec(salt), +it), ref = b64.dec(hash); if (h.length !== ref.length) return false;
    let d = 0; for (let i = 0; i < h.length; i++) d |= h[i] ^ ref[i]; return d === 0;
  }
  const pub = u => ({ email: u.email, name: u.name, role: u.role, master: !!u.master, active: u.active !== false, lastLogin: u.lastLogin || null, createdAt: u.createdAt || null });
  const norm = e => String(e || '').trim().toLowerCase();
  function validPw(p) { if (!p || p.length < 6) throw new Error('A senha deve ter pelo menos 6 caracteres.'); }

  // armazenamento local (protótipo)
  const LKEY = 'cl-users-v1', SKEY = 'cl-session-v1';
  const ls = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }, del(k) { try { localStorage.removeItem(k); } catch (e) {} } };
  const loadLocal = () => { let u = null; try { u = JSON.parse(ls.get(LKEY) || 'null'); } catch (e) {} if (!Array.isArray(u) || !u.length) u = [Object.assign({ createdAt: new Date().toISOString() }, MASTER)]; return u; };
  const saveLocal = u => ls.set(LKEY, JSON.stringify(u));

  const Auth = {
    api: null, user: null, token: ls.get('cl-token'),
    ROLES,
    can(action) { const r = this.user && this.user.role; if (!r) return false; if (action === 'users') return r === 'admin'; if (action === 'edit') return r === 'admin' || r === 'editor'; return true; },
    headers() { return this.api && this.token ? { Authorization: 'Bearer ' + this.token } : {}; },
    async call(method, path, body) {
      const r = await fetch(this.api + path, { method, headers: Object.assign({ 'Content-Type': 'application/json' }, this.headers()), body: body ? JSON.stringify(body) : undefined });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw Object.assign(new Error(j.error || ('Erro ' + r.status)), { status: r.status });
      return j;
    },
    async init(api) {
      this.api = api;
      if (api) {
        if (!this.token) return null;
        try { this.user = await this.call('GET', '/auth/me'); } catch (e) { this.token = null; ls.del('cl-token'); this.user = null; }
        return this.user;
      }
      const email = ls.get(SKEY); const u = email && loadLocal().find(x => x.email === email && x.active !== false);
      this.user = u ? pub(u) : null; return this.user;
    },
    async login(email, password) {
      email = norm(email);
      if (this.api) {
        const r = await this.call('POST', '/auth/login', { email, password });
        this.token = r.token; ls.set('cl-token', r.token); this.user = r.user; return r.user;
      }
      const users = loadLocal(), u = users.find(x => x.email === email);
      if (!u || u.active === false || !(await verify(password, u.hash))) throw new Error('E-mail ou senha inválidos.');
      u.lastLogin = new Date().toISOString(); saveLocal(users); ls.set(SKEY, email); this.user = pub(u); return this.user;
    },
    logout() { this.user = null; this.token = null; ls.del('cl-token'); ls.del(SKEY); },
    async listUsers() { if (this.api) return this.call('GET', '/users'); return loadLocal().map(pub); },
    async createUser(d) {
      if (this.api) return this.call('POST', '/users', d);
      const users = loadLocal(), email = norm(d.email);
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error('E-mail inválido.');
      if (users.some(u => u.email === email)) throw new Error('Já existe um usuário com esse e-mail.');
      if (!ROLES[d.role]) throw new Error('Perfil inválido.'); validPw(d.password);
      users.push({ email, name: (d.name || '').trim() || email, role: d.role, active: true, hash: await hashPassword(d.password), createdAt: new Date().toISOString() }); saveLocal(users); return users.map(pub);
    },
    async updateUser(email, d) {
      if (this.api) return this.call('PUT', '/users/' + encodeURIComponent(email), d);
      const users = loadLocal(), u = users.find(x => x.email === email); if (!u) throw new Error('Usuário não encontrado.');
      if (u.master && (d.role && d.role !== 'admin' || d.active === false)) throw new Error('O usuário master não pode perder o acesso de administrador.');
      if (d.name != null) u.name = d.name.trim() || u.name; if (d.role && ROLES[d.role]) u.role = d.role; if (d.active != null) u.active = !!d.active;
      if (d.password) { validPw(d.password); u.hash = await hashPassword(d.password); }
      saveLocal(users); return users.map(pub);
    },
    async deleteUser(email) {
      if (this.api) return this.call('DELETE', '/users/' + encodeURIComponent(email));
      const users = loadLocal(), u = users.find(x => x.email === email); if (!u) throw new Error('Usuário não encontrado.');
      if (u.master) throw new Error('O usuário master não pode ser excluído.'); if (this.user && u.email === this.user.email) throw new Error('Você não pode excluir o próprio usuário.');
      const rest = users.filter(x => x.email !== email); saveLocal(rest); return rest.map(pub);
    },
    async changePassword(current, next) {
      if (this.api) return this.call('POST', '/auth/password', { current, next });
      const users = loadLocal(), u = users.find(x => x.email === this.user.email);
      if (!u || !(await verify(current, u.hash))) throw new Error('Senha atual incorreta.'); validPw(next);
      u.hash = await hashPassword(next); saveLocal(users); return { ok: true };
    }
  };
  root.Auth = Auth;
})(window);
