// Netlify Function (v2): atende /api/* usando Netlify Blobs como armazenamento.
import { getStore } from '@netlify/blobs';
import { createApi } from './lib/app.mjs';

let api;
export default async (req) => {
  if (!api) {
    const blobs = getStore({ name: 'produtividade', consistency: 'strong' });
    api = createApi({ store: { getJSON: k => blobs.get(k, { type: 'json' }), setJSON: (k, v) => blobs.setJSON(k, v) } });
  }
  return api(req);
};

export const config = { path: '/api/*' };
