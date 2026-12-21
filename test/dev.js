// Local copy of the hosted app with an in-memory database: npm run dev
import { PGlite } from '@electric-sql/pglite';
import http from 'node:http'; import { readFile } from 'node:fs/promises';
const db = new PGlite(); globalThis.__sql = async (s, ...v) => (await db.sql(s, ...v)).rows;
process.env.SESSION_SECRET ??= 'dev'; process.env.SETUP_CODE ??= 'devcode';
const api = await import('../api/index.js');
const types = { html: 'text/html', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml' };
export const server = http.createServer(async (q, r) => {
  const u = new URL(q.url, 'http://localhost');
  if (u.pathname === '/api') {
    const chunks = []; for await (const c of q) chunks.push(c);
    const a = await api[q.method](new Request(u, { method: q.method, headers: q.headers, body: chunks.length ? Buffer.concat(chunks) : undefined }));
    r.writeHead(a.status, Object.fromEntries(a.headers)); return r.end(Buffer.from(await a.arrayBuffer()));
  }
  let f = u.pathname === '/' ? '/index.html' : u.pathname; if (!/\.\w+$/.test(f)) f += '.html';
  try { const b = await readFile(new URL('../public' + f, import.meta.url)); r.writeHead(200, { 'content-type': types[f.split('.').pop()] || 'application/octet-stream' }); r.end(b); }
  catch { r.writeHead(404); r.end('Not found'); }
}).listen(process.env.PORT || 3000, () => console.log('http://localhost:' + (process.env.PORT || 3000)));
