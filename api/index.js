import { neon } from '@neondatabase/serverless';
import { scryptSync, randomBytes, createHmac, timingSafeEqual } from 'node:crypto';
import { BOOK, SERVICES, quote } from '../public/pricing.js';

let _sql, ready;
const sql = (...a) => (_sql ??= globalThis.__sql ?? neon(process.env.DATABASE_URL))(...a);
const init = () => ready ??= (async () => {
  await sql`create table if not exists docs(kind text, id text, data jsonb not null, updated_at timestamptz default now(), primary key(kind,id))`;
  await sql`create table if not exists photos(id text primary key, job text not null, mime text not null, bytes bytea not null, size int not null, created_at timestamptz default now())`;
  await sql`create table if not exists owner(id int primary key check(id=1), hash text not null, salt text not null, epoch int not null default 1)`;
  await sql`create table if not exists hits(what text, ip text, at timestamptz default now())`;
})().catch(e => { ready = null; throw e; });

const KINDS = ['jobs', 'clients', 'expenses', 'config'];
const json = (d, status = 200, headers = {}) => new Response(JSON.stringify(d), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers } });
class Fail extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const same = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && timingSafeEqual(x, y); };
const hash = (p, salt) => scryptSync(p, salt, 64).toString('hex');
const sign = v => createHmac('sha256', process.env.SESSION_SECRET).update(v).digest('hex');
const str = (v, n = 200) => String(v ?? '').trim().slice(0, n);
const DAYS = 30;

async function limit(what, ip, max, mins) {
  await sql`delete from hits where at < now() - interval '1 day'`;
  const [r] = await sql`select count(*)::int n from hits where what=${what} and ip=${ip} and at > now() - make_interval(mins => ${mins}::int)`;
  if (r.n >= max) throw new Fail(429, 'Too many tries. Wait a while and try again.');
  await sql`insert into hits(what,ip) values(${what},${ip})`;
}
async function authed(req) {
  const c = /(?:^|;\s*)sid=([^;]+)/.exec(req.headers.get('cookie') || '')?.[1]; if (!c) return false;
  const [exp, epoch, sig] = c.split('.');
  if (!sig || !same(sig, sign(exp + '.' + epoch)) || +exp < Date.now()) return false;
  const [o] = await sql`select epoch from owner where id=1`;
  return !!o && o.epoch === +epoch;
}
const session = epoch => { const v = Date.now() + DAYS * 864e5 + '.' + epoch; return { 'set-cookie': `sid=${v}.${sign(v)}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${DAYS * 86400}` }; };
const config = async () => (await sql`select data from docs where kind='config' and id='main'`)[0]?.data || {};
const publicBiz = c => ({ name: c.name || '', phone: c.phone || '', email: c.email || '', area: c.area || '', pay: c.pay || '' });

const get = async (url, headers = {}) => {
  const r = await fetch(url, { headers: { 'user-agent': 'droneinspection (github.com/AfroCreative/droneinspection)', ...headers }, signal: AbortSignal.timeout(9000) });
  if (!r.ok) throw new Error(url.split('?')[0] + ' ' + r.status); return r.json();
};
const span = v => { const [a, d] = v.validTime.split('/'), m = /P(?:(\d+)D)?(?:T(?:(\d+)H)?)?/.exec(d), s = Date.parse(a); return [s, s + ((+m[1] || 0) * 24 + (+m[2] || 0)) * 36e5]; };

// National Weather Service forecast + FAA facility map ceiling for one spot
async function site(addr) {
  let lat = 39.9612, lon = -82.9988, matched = 'Downtown Columbus';
  if (addr) {
    const g = await get('https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?benchmark=Public_AR_Current&format=json&address=' + encodeURIComponent(addr)).catch(() => null);
    const m = g?.result?.addressMatches?.[0];
    if (!m) throw new Fail(404, "That address wasn't found. Check the street, city and ZIP.");
    lat = +m.coordinates.y.toFixed(4); lon = +m.coordinates.x.toFixed(4); matched = m.matchedAddress;
  }
  const wx = (async () => {
    const p = (await get(`https://api.weather.gov/points/${lat},${lon}`)).properties;
    const [h, g] = await Promise.all([get(p.forecastHourly), get(p.forecastGridData).catch(() => null)]);
    const gusts = (g?.properties?.windGust?.values || []).map(v => [...span(v), v.value]);
    return h.properties.periods.slice(0, 156).map(x => {
      const t = Date.parse(x.startTime), gu = gusts.find(v => t >= v[0] && t < v[1]);
      return { t: x.startTime, temp: x.temperature, wind: Math.max(...(x.windSpeed.match(/\d+/g) || [0]).map(Number)), gust: gu ? Math.round(gu[2] * 0.621371) : null, rain: x.probabilityOfPrecipitation?.value ?? 0, sky: x.shortForecast, day: x.isDaytime };
    });
  })().catch(() => null);
  const air = (async () => {
    const r = await get(`https://services6.arcgis.com/ssFJjBXIUyZDrSYZ/arcgis/rest/services/FAA_UAS_FacilityMap_Data_V5/FeatureServer/0/query?geometry=${lon},${lat}&geometryType=esriGeometryPoint&inSR=4326&spatialRel=esriSpatialRelIntersects&outFields=*&returnGeometry=false&f=json`);
    if (!r.features) throw new Error('no features');
    const f = r.features.map(f => f.attributes).sort((a, b) => a.CEILING - b.CEILING)[0];
    return f ? { controlled: true, ceiling: f.CEILING, airport: f.APT1_NAME || f.APT1_FAAID || '', laanc: f.APT1_LAANC === 1 } : { controlled: false };
  })().catch(() => null);
  return { lat, lon, matched, hours: await wx, air: await air };
}

async function route(req) {
  const u = new URL(req.url), p = u.searchParams.get('p') || '', id = u.searchParams.get('id') || '', m = req.method;
  const ip = (req.headers.get('x-real-ip') || req.headers.get('x-forwarded-for') || 'local').split(',')[0].trim();
  const body = async () => { const t = await req.text(); if (t.length > 6e5) throw new Fail(413, 'Too much data in one save.'); try { return JSON.parse(t); } catch { throw new Fail(400, 'Bad request.'); } };
  const mutating = m !== 'GET';
  if (mutating && req.headers.get('x-app') !== '1') throw new Fail(403, 'Bad request.');
  await init();
  const on = (path, method) => p === path && m === method;

  if (on('public', 'GET')) { const c = await config(); return json({ biz: publicBiz(c), book: { ...BOOK, ...c.book } }); }
  if (on('today', 'GET')) { const s = await site(''); return json({ ...s, hours: s.hours?.slice(0, 48) }, 200, { 'cache-control': 'public, s-maxage=900' }); }
  if (on('request', 'POST')) {
    const b = await body(); if (b.website) return json({ ok: true });
    const r = { name: str(b.name, 100), company: str(b.company, 100), phone: str(b.phone, 40), email: str(b.email, 120), addr: str(b.addr, 200), notes: str(b.notes, 1500) };
    if (!r.name || !r.addr || !(r.phone || r.email)) throw new Fail(400, 'Add your name, the roof address and a phone or email.');
    await limit('request', ip, 6, 60);
    const c = await config(), q = { service: SERVICES[b.service] ? b.service : 'report', area: Math.min(5e6, Math.max(0, +b.area || 0)) || '', complex: !!b.complex, rush: !!b.rush, video: !!b.video };
    const job = { ...q, addr: r.addr, status: 'request', contact: [r.name, r.company].filter(Boolean).join(', '), phone: r.phone, email: r.email, notes: r.notes, date: /^\d{4}-\d\d-\d\d$/.test(b.date) ? b.date : '', created: new Date().toISOString(), web: true, token: randomBytes(18).toString('base64url') };
    await sql`insert into docs(kind,id,data) values('jobs',${'w' + randomBytes(8).toString('hex')},${JSON.stringify(job)}::jsonb)`;
    return json({ ok: true, total: quote(q, c.book).total });
  }

  if (p === 'share') {
    const [row] = id.length > 15 ? await sql`select id,data from docs where kind='jobs' and data->>'token'=${id}` : [];
    const mine = await authed(req), j = row?.data;
    if (!j || !(mine || j.shareQuote || j.shareReport || j.shareInvoice)) throw new Fail(404, "This link isn't active. Ask for a new one.");
    const c = await config(), book = { ...BOOK, ...c.book };
    if (m === 'POST') {
      if (!j.shareQuote) throw new Fail(404, "This quote isn't active.");
      const name = str((await body()).name, 100); if (!name) throw new Fail(400, 'Type your name to accept.');
      if (!j.accepted) await sql`update docs set data = data || ${JSON.stringify({ accepted: { name, at: new Date().toISOString() }, ...(['request', 'quoted'].includes(j.status) ? { status: 'accepted' } : {}) })}::jsonb, updated_at=now() where kind='jobs' and id=${row.id}`;
      return json({ ok: true });
    }
    const pick = (...k) => Object.fromEntries(k.map(x => [x, j[x]])), out = { biz: publicBiz(c), pilot: c.pilot || '', drone: c.drone || 'DJI Air 3', ...pick('addr', 'contact', 'service', 'date', 'area') };
    const q = quote({ ...j, tier: j.tier }, book), price = { lines: j.price ? [{ t: SERVICES[j.service]?.name || 'Roof inspection', v: +j.price }] : q.lines, total: +j.price || q.total };
    if (mine || j.shareQuote) out.quote = { ...price, accepted: j.accepted || null };
    if (mine || j.shareInvoice) out.invoice = { ...price, ...pick('invNo', 'invDate', 'due', 'paid') };
    if (mine || j.shareReport) out.report = pick('material', 'age', 'condition', 'summary', 'stormDate', 'hail', 'photos', 'findings', 'flown', 'limits');
    return json(out);
  }
  if (on('photo', 'GET')) {
    const [f] = await sql`select job,mime,encode(bytes,'base64') b from photos where id=${id}`; if (!f) throw new Fail(404, 'Photo not found.');
    if (!await authed(req)) { const [j] = await sql`select data->>'token' t, data->'shareReport' s from docs where kind='jobs' and id=${f.job}`; if (!j || j.s !== true || !same(j.t, u.searchParams.get('t') || '')) throw new Fail(404, 'Photo not found.'); }
    return new Response(Buffer.from(f.b, 'base64'), { headers: { 'content-type': f.mime, 'cache-control': 'private, max-age=604800' } });
  }

  if (on('me', 'GET')) { const [o] = await sql`select 1 from owner`; return json({ setup: !o, ok: await authed(req) }); }
  if (on('setup', 'POST')) {
    await limit('login', ip, 10, 15); const b = await body();
    if (!process.env.SETUP_CODE || !same(str(b.code), process.env.SETUP_CODE)) throw new Fail(403, "That setup code doesn't match.");
    if (String(b.password || '').length < 10) throw new Fail(400, 'Use at least 10 characters.');
    const salt = randomBytes(16).toString('hex');
    const r = await sql`insert into owner(id,hash,salt) values(1,${hash(b.password, salt)},${salt}) on conflict do nothing returning epoch`;
    if (!r.length) throw new Fail(409, 'Already set up. Log in instead.');
    return json({ ok: true }, 200, session(r[0].epoch));
  }
  if (on('login', 'POST')) {
    await limit('login', ip, 10, 15); const b = await body(), [o] = await sql`select * from owner where id=1`;
    if (!o || !same(hash(String(b.password || ''), o.salt), o.hash)) throw new Fail(403, 'Wrong password.');
    return json({ ok: true }, 200, session(o.epoch));
  }
  if (on('logout', 'POST')) return json({ ok: true }, 200, { 'set-cookie': 'sid=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0' });

  if (!await authed(req)) throw new Fail(401, 'Log in first.');
  if (on('password', 'POST')) {
    const b = await body(), [o] = await sql`select * from owner where id=1`;
    if (!same(hash(String(b.old || ''), o.salt), o.hash)) throw new Fail(403, 'Current password is wrong.');
    if (String(b.password || '').length < 10) throw new Fail(400, 'Use at least 10 characters.');
    const salt = randomBytes(16).toString('hex'), [r] = await sql`update owner set hash=${hash(b.password, salt)}, salt=${salt}, epoch=epoch+1 where id=1 returning epoch`;
    return json({ ok: true }, 200, session(r.epoch));
  }
  if (on('data', 'GET')) {
    const out = { jobs: {}, clients: {}, expenses: {}, config: {} };
    for (const r of await sql`select kind,id,data from docs`) if (out[r.kind]) out[r.kind][r.id] = r.data;
    const [s] = await sql`select coalesce(sum(size),0)::float8 n from photos`; return json({ ...out, used: s.n });
  }
  if (p.startsWith('doc/')) {
    const kind = p.slice(4); if (!KINDS.includes(kind) || !/^[\w-]{1,60}$/.test(id)) throw new Fail(400, 'Bad request.');
    if (m === 'PUT') {
      const d = await body(); if (!d || typeof d !== 'object' || Array.isArray(d)) throw new Fail(400, 'Bad request.');
      if (kind === 'jobs' && !d.accepted) { // a client may have accepted while this copy was open
        const [o] = await sql`select data->'accepted' a from docs where kind='jobs' and id=${id}`;
        if (o?.a) { d.accepted = o.a; if (['request', 'quoted'].includes(d.status)) d.status = 'accepted'; }
      }
      await sql`insert into docs(kind,id,data) values(${kind},${id},${JSON.stringify(d)}::jsonb) on conflict(kind,id) do update set data=excluded.data, updated_at=now()`;
      return json({ ok: true, data: d });
    }
    if (m === 'DELETE') { await sql`delete from docs where kind=${kind} and id=${id}`; if (kind === 'jobs') await sql`delete from photos where job=${id}`; return json({ ok: true }); }
  }
  if (on('photo', 'POST')) {
    const b = Buffer.from(await req.arrayBuffer());
    if (!(b[0] === 0xff && b[1] === 0xd8)) throw new Fail(400, 'Only JPEG photos can be saved.');
    if (b.length > 4e6) throw new Fail(413, 'Photo is too large.');
    const pid = randomBytes(12).toString('hex');
    await sql`insert into photos(id,job,mime,bytes,size) values(${pid},${id.slice(0, 60)},'image/jpeg',decode(${b.toString('hex')},'hex'),${b.length})`;
    return json({ id: pid });
  }
  if (on('photo', 'DELETE')) { await sql`delete from photos where id=${id}`; return json({ ok: true }); }
  if (on('site', 'GET')) return json(await site(str(u.searchParams.get('addr'))));
  throw new Fail(404, 'Not found.');
}
const handle = async req => {
  try { return await route(req); }
  catch (e) { if (!(e instanceof Fail)) console.error(e); return json({ error: e instanceof Fail ? e.message : 'Something went wrong on the server. Try again.' }, e.status || 500); }
};
export { handle as GET, handle as POST, handle as PUT, handle as DELETE };
