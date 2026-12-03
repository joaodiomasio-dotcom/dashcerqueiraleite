// Netlify Function (v2): atende /api/* usando Netlify Blobs como armazenamento.
//
// Importante: o acesso ao Netlify Blobs usa uma credencial (token) que vale só para a requisição atual.
// Por isso getStore() é chamado a cada operação, dentro do handler, e nunca guardado entre requisições:
// uma instância "quente" da função reaproveitada horas depois teria um token vencido
// ("Failed to decode token: Token expired").
import { getStore } from '@netlify/blobs';
import { createApi } from './lib/app.mjs';

const STORE = { name: 'produtividade', consistency: 'strong' };
const expired = e => /token expired|failed to decode token|401|403/i.test(String((e && e.message) || e));

// cada chamada pega um store novo (credencial da requisição em andamento); se a credencial vier vencida, tenta de novo uma vez
async function withStore(fn) {
  try { return await fn(getStore(STORE)); }
  catch (e) { if (!expired(e)) throw e; return fn(getStore(STORE)); }
}
const store = {
  getJSON: k => withStore(b => b.get(k, { type: 'json' })),
  setJSON: (k, v) => withStore(b => b.setJSON(k, v))
};

export default async (req) => createApi({ store, env: process.env })(req);

export const config = { path: '/api/*' };
