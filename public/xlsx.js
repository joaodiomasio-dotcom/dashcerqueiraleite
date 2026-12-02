/* Leitor .xlsx mínimo (sem dependências): unzip via DecompressionStream + parse XML.
 * Retorna a primeira planilha como matriz de valores crus (string | number). */
(function (root) {
  'use strict';
  async function inflateRaw(bytes) {
    const ds = new DecompressionStream('deflate-raw');
    const stream = new Blob([bytes]).stream().pipeThrough(ds);
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }
  async function unzip(buf) {
    const u8 = new Uint8Array(buf), dv = new DataView(buf);
    let eocd = -1;
    for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) throw new Error('Arquivo não é um .xlsx válido');
    const count = dv.getUint16(eocd + 10, true); let p = dv.getUint32(eocd + 16, true);
    const files = {}, dec = new TextDecoder();
    for (let n = 0; n < count; n++) {
      const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true);
      const nlen = dv.getUint16(p + 28, true), elen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true);
      const off = dv.getUint32(p + 42, true), name = dec.decode(u8.subarray(p + 46, p + 46 + nlen));
      files[name] = { method, csize, off };
      p += 46 + nlen + elen + clen;
    }
    return {
      has: n => !!files[n],
      async text(n) {
        const f = files[n]; if (!f) return null;
        const lnl = dv.getUint16(f.off + 26, true), lel = dv.getUint16(f.off + 28, true);
        const data = u8.subarray(f.off + 30 + lnl + lel, f.off + 30 + lnl + lel + f.csize);
        return dec.decode(f.method === 0 ? data : await inflateRaw(data));
      }
    };
  }
  const xml = s => new DOMParser().parseFromString(s, 'application/xml');
  const byTag = (node, tag) => Array.from(node.getElementsByTagNameNS('*', tag));
  function colIdx(ref) { let n = 0; for (const ch of ref.replace(/\d+/g, '')) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; }

  const XESC = s => s == null ? s : String(s).replace(/_x([0-9A-Fa-f]{4})_/g, (m, h) => { const c = parseInt(h, 16); return c === 0x96 ? '–' : c === 0x97 ? '—' : c < 32 ? ' ' : String.fromCharCode(c); });
  async function readFirstSheet(arrayBuffer) {
    const z = await unzip(arrayBuffer);
    let sheetPath = 'xl/worksheets/sheet1.xml';
    const wb = await z.text('xl/workbook.xml'), rels = await z.text('xl/_rels/workbook.xml.rels');
    if (wb && rels) {
      const first = byTag(xml(wb), 'sheet')[0];
      const rid = first && (first.getAttribute('r:id') || first.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id'));
      const rel = byTag(xml(rels), 'Relationship').find(r => r.getAttribute('Id') === rid);
      if (rel) { const t = rel.getAttribute('Target'); sheetPath = t.startsWith('/') ? t.slice(1) : 'xl/' + t.replace(/^\.\//, ''); }
    }
    const ss = [];
    const sst = await z.text('xl/sharedStrings.xml');
    if (sst) for (const si of byTag(xml(sst), 'si')) ss.push(byTag(si, 't').map(t => t.textContent).join(''));
    const sheet = await z.text(sheetPath);
    if (!sheet) throw new Error('Planilha não encontrada no arquivo');
    const grid = [];
    for (const row of byTag(xml(sheet), 'row')) {
      const r = +row.getAttribute('r') - 1, arr = [];
      for (const c of byTag(row, 'c')) {
        const t = c.getAttribute('t'), v = byTag(c, 'v')[0];
        let val = null;
        if (t === 's') val = v ? XESC(ss[+v.textContent]) : null;
        else if (t === 'inlineStr') val = XESC(byTag(c, 't').map(x => x.textContent).join(''));
        else if (t === 'str' || t === 'b' || t === 'e') val = v ? v.textContent : null;
        else if (v) val = Number(v.textContent);
        arr[colIdx(c.getAttribute('r'))] = val;
      }
      grid[r] = arr;
    }
    return Array.from(grid, x => x || []);
  }
  root.XLSX_LITE = { readFirstSheet };
})(window);
