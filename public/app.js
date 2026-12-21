import { BOOK, SERVICES, TIERS, money, quote, roofArea } from '/pricing.js';
const $ = i => document.getElementById(i), esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const uid = () => [...crypto.getRandomValues(new Uint8Array(9))].map(x => x.toString(16).padStart(2, '0')).join('');
const token = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(18)))).replace(/\+/g, '-').replace(/\//g, '_');
const iso = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const plus = (s, n) => { const d = new Date(s + 'T12:00'); d.setDate(d.getDate() + n); return iso(d); };
const day = s => s ? new Date(s.length === 10 ? s + 'T12:00' : s).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }) : '';
const hour = t => t ? new Date('2020-01-01T' + t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : '';

const ST = { request: 'New request', quoted: 'Quoted', accepted: 'Accepted', scheduled: 'Scheduled', flown: 'Flown', delivered: 'Report sent', paid: 'Paid', lost: 'Lost' };
const SEV = ['Good', 'Monitor', 'Repair', 'Urgent'];
const SLOPES = ['Overview', 'Front slope', 'Right slope', 'Rear slope', 'Left slope', 'Ridge and hips', 'Valley', 'Chimney', 'Vents and pipes', 'Skylight', 'Gutters', 'Garage or shed', 'Flat section', 'Soft metals'];
const TYPES = ['Missing shingles', 'Lifted or creased shingles', 'Hail impact marks', 'Granule loss', 'Cracked pipe boot', 'Damaged flashing', 'Exposed nails', 'Ridge cap damage', 'Valley wear', 'Clogged gutter', 'Dented soft metal', 'Ponding water', 'Open seam or blister', 'Moss or debris', 'Previous repair', 'Sagging or uneven deck', 'Other'];
const CHECK = ['Property owner agreed to the flight', 'Airspace checked, LAANC approved if controlled', 'No TFRs or stadium restrictions right now', 'Remote ID broadcasting, registration number on the drone', 'Batteries, props and SD card checked', 'Return-to-home height above trees and wires', 'Takeoff area clear, people and pets away', 'Roof is dry, with no snow or frost', 'Neighbors: camera stays on this property'];
const SHOTS = ['House number or front of home', 'Four corners, wide', 'Straight down, whole roof', 'Each slope, square on', 'Each slope, close with the 70mm lens', 'Ridge and hips', 'Valleys', 'Chimney, skylights and flashing', 'Every vent and pipe boot', 'Gutters and drip edge', 'Garage and other structures'];
const STORM = ['Soft metals: vents, caps, gutters', 'Test square on each slope, with count', 'Collateral: AC fins, screens, fence', 'Fallen limbs or debris'];
const SETUP = [['Part 107 certificate', 'Done, you told me you hold it. Recurrent training is due every 24 months.', 1], ['Register the drone for Part 107', '$5 at FAADroneZone. Put the number on the outside.'], ['Liability insurance', 'About $500 to $1,500 a year. Roofers will ask for a certificate, often $1 million.'], ['Ohio LLC', '$99 to file articles of organization with the Secretary of State. Free EIN from the IRS.'], ['Business bank account', 'Keep drone income and spending separate from day one.'], ['Ask about the home inspector rule', 'Ohio licenses home inspectors. Ask the Ohio Division of Real Estate whether roof-only photo reports for homeowners need one, before you sell to them.'], ['Check city and park rules', 'Takeoff and landing rules on public land differ by city.'], ['Two sample reports', 'Fly your own roof and a friend\'s. Bring them to every sales visit.'], ['Visit 20 roofing companies', 'Offer the first inspection free or half price. Log each one under Clients.']];
const MARKET = [['Angi, Columbus drone inspection', 145, 385], ['Air Pixels, Columbus roof', 145, 385], ['Drone Launch Academy, US homes', 150, 400], ['Rotor Rate, Ohio with report', 350, 800]];
const DRONES = ['DJI Air 3', 'DJI Air 3S', 'DJI Mavic 3 Pro', 'Other'];

let D = { jobs: {}, clients: {}, expenses: {}, config: {} }, used = 0, pend = new Set(), online = true, ui = { filter: 'open', q: '', tab: 'details' }, siteInfo = {}, busy = false;
const C = () => D.config.main ||= {}, book = () => ({ ...BOOK, ...C().book });
const ls = (k, v) => { try { if (v === undefined) return JSON.parse(localStorage.getItem(k)); v === null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch { return null; } };
class Out extends Error {}
async function api(p, method = 'GET', body) {
  const r = await fetch('/api?p=' + p, { method, headers: { 'x-app': '1' }, body: body instanceof Blob ? body : body && JSON.stringify(body) });
  const d = await r.json().catch(() => ({ error: 'The server gave no answer.' }));
  if (r.status === 401) throw new Out(d.error); if (!r.ok) throw Object.assign(new Error(d.error), { status: r.status }); return d;
}
let tt; function toast(m, act, fn) { const t = $('toast'); t.textContent = m; if (act) { const b = document.createElement('button'); b.textContent = act; b.onclick = () => { t.hidden = true; fn(); }; t.append(b); } t.hidden = false; clearTimeout(tt); tt = setTimeout(() => t.hidden = true, act ? 8000 : 3500); }

// Every change is kept on this device first, then sent. Failed sends retry when the signal is back.
const keep = () => { ls('cache', D); ls('pend', [...pend]); };
function save(kind, id) { pend.add(kind + '/' + id); keep(); flush(); }
async function flush() {
  if (busy) return; busy = true;
  try {
    for (const k of [...pend]) {
      const [kind, id] = k.split('/'), d = D[kind][id], sent = JSON.stringify(d); 
      const r = d ? await api(`doc/${kind}&id=${id}`, 'PUT', d) : await api(`doc/${kind}&id=${id}`, 'DELETE');
      if (JSON.stringify(D[kind][id]) === sent) { pend.delete(k); if (d && r.data) D[kind][id] = r.data; }
    }
    online = true;
  } catch (e) { if (e instanceof Out) { busy = false; keep(); return gate({ setup: false }); } if (e.status) toast("Couldn't save: " + e.message); online = false; }
  busy = false; keep(); const s = $('sync'); if (s) s.textContent = sync();
  if (pend.size && online) setTimeout(flush, 50); // edits made while the last save was in flight
}
const sync = () => pend.size ? `${pend.size} change${pend.size > 1 ? 's' : ''} waiting to upload` : online ? '' : 'Offline';
async function pull() {
  if (pend.size) await flush(); if (pend.size) return;
  const d = await api('data'); if (pend.size) return; used = d.used; delete d.used; D = d; online = true; keep(); later();
}
setInterval(() => { if (pend.size) flush(); else if (!document.hidden && $('nav')) pull().catch(() => {}); }, 45000);
addEventListener('online', flush); document.addEventListener('visibilitychange', () => { if (!document.hidden && $('nav')) pull().catch(() => {}); });

const total = j => +j.price || quote(j, book()).total;
const who = j => D.clients[j.client]?.name || j.contact || 'No client yet';
const late = j => j.status === 'delivered' && j.due && j.due < iso();
const jobs = () => Object.entries(D.jobs).map(([id, j]) => ({ id, ...j }));
const real = () => jobs().filter(j => !j.sample);
const link = (j, k) => `${location.origin}/view#${j.token}.${k}`;
const opts = (a, v) => a.map(x => { const [k, t] = Array.isArray(x) ? x : [x, x]; return `<option value="${esc(k)}"${String(v ?? '') === String(k) ? ' selected' : ''}>${esc(t)}</option>`; }).join('');
const at = (path, o = D) => path.split('.').reduce((a, k) => a?.[k], o);
const inp = (path, label, type = 'text', x = '') => `<label>${label}<input id="${path}" data-f="${path}" type="${type}" value="${esc(at(path))}" ${type === 'number' ? 'inputmode="decimal" step="any"' : ''} ${x}></label>`;
const sel = (path, label, list, d) => `<label>${label}<select id="${path}" data-f="${path}">${opts(list, at(path) ?? d)}</select></label>`;
const area = (path, label, x = '') => `<label>${label}<textarea id="${path}" data-f="${path}" ${x}>${esc(at(path))}</textarea></label>`;
const ck = (path, label) => `<label class="ck"><input type="checkbox" id="${path}" data-f="${path}"${at(path) ? ' checked' : ''}>${esc(label)}</label>`;
const jobRow = j => `<a class="li" href="#job-${j.id}"><b>${esc(j.addr || 'No address yet')}</b><span class="st ${late(j) ? 'late' : j.status}">${late(j) ? 'Overdue' : ST[j.status]}</span><small>${esc(who(j))}${j.date ? ', ' + day(j.date) + (j.time ? ' ' + hour(j.time) : '') : ''}${j.sample ? ', sample' : ''}</small><span class="num">${money(total(j))}</span></a>`;

const verdict = h => {
  const no = [], w = []; const g = h.gust ?? 0;
  if (h.wind > 25 || g > 27) no.push('too windy for the drone'); else if (h.wind > 15 || g > 20) w.push('gusty');
  if (h.rain >= 50 || /snow|sleet|thunder|freezing/i.test(h.sky)) no.push('rain or snow likely'); else if (h.rain >= 20) w.push('some rain risk');
  if (h.temp < 14 || h.temp > 104) no.push('outside the drone\'s temperature range'); else if (h.temp <= 35) w.push('possible frost, keep batteries warm');
  if (!h.day) w.push('dark'); return no.length ? ['no', 'No-go', no] : w.length ? ['wait', 'Caution', w] : ['go', 'Good to fly', ['wind, rain and temperature are inside limits']];
};
function siteBox(j) {
  const s = siteInfo[j.id]; if (!s) return `<div class="box"><p>Check the forecast and the FAA airspace map for this address.</p><button data-a="site:${j.id}">Check this site</button></div>`;
  if (s === 1) return '<div class="box"><p>Checking…</p></div>';
  const hs = s.hours || [], t = j.date && j.time ? new Date(j.date + 'T' + j.time) : null, i = t ? hs.findIndex(h => new Date(h.t) <= t && t - new Date(h.t) < 36e5) : 0, h = hs[i], v = h && verdict(h);
  const from = i >= 0 ? Math.max(0, i - 2) : 0;
  return `<div class="box"><p class="mute">${esc(s.matched)}</p>${v ? `<p class="${v[0]}">${v[1]}: ${v[2].join(', ')}</p><p>${t ? day(j.date) + ' ' + hour(j.time) : 'Right now'}: ${esc(h.sky)}, ${h.temp}°F, wind ${h.wind} mph${h.gust != null ? ', gusts ' + h.gust : ''}, ${h.rain}% rain.</p>` : `<p>${hs.length ? 'The forecast reaches about 6 days out. Check again closer to the date.' : 'The weather service didn\'t answer. Try again shortly.'}</p>`}
  ${hs.length ? `<div class="hrs">${hs.slice(from, from + 14).map(x => `<div class="${verdict(x)[0]}">${new Date(x.t).toLocaleTimeString('en-US', { hour: 'numeric' })}<br><b>${x.wind}</b> mph<br>${x.temp}°</div>`).join('')}</div>` : ''}
  <p>${!s.air ? 'The FAA map didn\'t answer. Check airspace in your LAANC app.' : s.air.controlled ? `<b>Controlled airspace${s.air.airport ? ', ' + esc(s.air.airport) : ''}.</b> FAA grid ceiling here is ${s.air.ceiling} ft. ${s.air.ceiling ? 'Get LAANC approval before you fly.' : 'Zero-foot grid: needs further coordination, so allow extra days.'}` : '<b>No FAA grid at this address.</b> That usually means uncontrolled airspace. Confirm it, and any TFRs, in your LAANC app before takeoff.'}</p>
  <div class="row"><button class="alt" data-a="site:${j.id}">Check again</button><a href="https://tfr.faa.gov/" target="_blank" rel="noopener">FAA flight restrictions</a></div></div>`;
}

const PAGES = {
  today() {
    const R = real(), n = R.filter(j => j.status === 'request').length, up = R.filter(j => j.status === 'scheduled').sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)), m = iso().slice(0, 7);
    const owed = R.filter(j => j.status === 'delivered').reduce((a, j) => a + total(j), 0), inn = R.filter(j => (j.paid || '').startsWith(m)).reduce((a, j) => a + total(j), 0);
    const todo = [...R.filter(late).map(j => [j, 'Payment is overdue']), ...R.filter(j => j.status === 'request').map(j => [j, 'Send a quote']), ...R.filter(j => j.status === 'accepted').map(j => [j, 'Pick a date']), ...R.filter(j => j.status === 'flown').map(j => [j, 'Finish and send the report']), ...R.filter(j => j.status === 'scheduled' && j.date && j.date < iso()).map(j => [j, 'Date has passed. Flown yet?'])];
    const exp = [['exp107', 'Part 107 recurrent training'], ['expReg', 'FAA registration'], ['expIns', 'Insurance']].filter(([k]) => C()[k] && C()[k] < plus(iso(), 60));
    return ['Today', `<div class="figs"><div><b class="num">${n}</b>New requests</div><div><b class="num">${up.length}</b>Scheduled</div><div><b class="num">${money(owed)}</b>Owed to you</div><div><b class="num">${money(inn)}</b>Paid this month</div></div>
    <div class="row"><button data-a="newjob">New job</button><button class="alt" data-a="newclient">New client</button></div>
    ${exp.length ? `<section class="box"><h3>Renew soon</h3>${exp.map(([k, t]) => `<p>${t}: ${C()[k] < iso() ? 'expired' : 'due'} ${day(C()[k])}</p>`).join('')}</section>` : ''}
    ${todo.length ? `<section><h2>Needs you</h2><div>${todo.map(([j, t]) => `<a class="li" href="#job-${j.id}"><b>${t}</b><span class="num">${money(total(j))}</span><small>${esc(j.addr)}, ${esc(who(j))}</small><span></span></a>`).join('')}</div></section>` : ''}
    <section><h2>Next flights</h2>${up.length ? `<div>${up.slice(0, 6).map(jobRow).join('')}</div>` : '<p class="mute">Nothing scheduled. Accepted quotes show up under "Needs you" so you can pick a date.</p>'}</section>
    ${jobs().length ? '' : `<section class="box"><h3>See how a finished job looks</h3><p>Load a sample roof with marked photos, findings and a report. It's left out of your totals and you can delete it.</p><button data-a="sample">Load the sample job</button></section>`}
    <section><h2>Your public page</h2><p>Roofers can see prices and request an inspection at <a href="/" target="_blank">${location.host}</a>. Requests land here. There's no email alert yet, so check this page daily.</p></section>`];
  },
  jobs() {
    const F = { open: ['Open', j => !['paid', 'lost'].includes(j.status)], request: ['Requests', j => j.status === 'request'], scheduled: ['Scheduled', j => j.status === 'scheduled'], owed: ['Unpaid', j => j.status === 'delivered'], paid: ['Paid', j => j.status === 'paid'], all: ['All', () => true] };
    const q = ui.q.toLowerCase(), L = jobs().filter(F[ui.filter][1]).filter(j => !q || [j.addr, who(j), j.phone, j.email, j.notes, j.invNo].join(' ').toLowerCase().includes(q)).sort((a, b) => (b.date || b.created || '').localeCompare(a.date || a.created || ''));
    return ['Jobs', `<div class="row"><button data-a="newjob">New job</button></div><label>Search<input id="q" type="search" value="${esc(ui.q)}" placeholder="Address, client, invoice"></label><div class="chips">${Object.entries(F).map(([k, v]) => `<button data-a="filter:${k}" class="${ui.filter === k ? 'on' : ''}">${v[0]} ${jobs().filter(v[1]).length}</button>`).join('')}</div>
    ${L.length ? `<div>${L.slice(0, 200).map(jobRow).join('')}</div>` : `<p class="mute">${ui.q ? 'No jobs match that search.' : 'No jobs here yet.'}</p>`}`];
  },
  clients() {
    const L = Object.entries(D.clients).map(([id, c]) => ({ id, ...c })).sort((a, b) => (a.name || '').localeCompare(b.name || ''));
    return ['Clients', `<div class="row"><button data-a="newclient">New client</button></div>${L.length ? `<div>${L.map(c => { const J = real().filter(j => j.client === c.id); return `<a class="li" href="#client-${c.id}"><b>${esc(c.name || 'Unnamed')}</b><span class="st">${esc(c.stage || 'Prospect')}</span><small>${esc([c.person, c.phone].filter(Boolean).join(', '))}</small><span class="num">${J.length ? `${J.length} job${J.length > 1 ? 's' : ''}, ` + money(J.filter(j => j.status === 'paid').reduce((a, j) => a + total(j), 0)) : ''}</span></a>`; }).join('')}</div>` : '<p class="mute">Add each roofing company you visit, even before they book. You can set a volume rate for each one.</p>'}
    <section><h2>Messages to copy</h2>${MSG().map(([t, b], i) => `<details><summary>${t}</summary><div><p class="copy">${esc(b)}</p><div><button class="alt" data-a="msg:${i}">Copy</button></div></div></details>`).join('')}</section>`];
  },
  money() {
    const R = real().filter(j => j.paid), X = Object.entries(D.expenses).map(([id, e]) => ({ id, ...e })).sort((a, b) => (b.date || '').localeCompare(a.date || '')), months = [...Array(6)].map((_, i) => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 5 + i); return iso(d).slice(0, 7); });
    const M = months.map(m => [m, R.filter(j => j.paid.startsWith(m)).reduce((a, j) => a + total(j), 0), X.filter(e => (e.date || '').startsWith(m)).reduce((a, e) => a + (+e.amt || 0), 0)]), top = Math.max(1, ...M.flatMap(m => [m[1], m[2]])), y = iso().slice(0, 4);
    const yi = R.filter(j => j.paid.startsWith(y)).reduce((a, j) => a + total(j), 0), ye = X.filter(e => (e.date || '').startsWith(y)).reduce((a, e) => a + (+e.amt || 0), 0), g = { goal: 4000, avg: book().report, fixed: 250, each: 15, ...C().goal }, need = Math.ceil((+g.goal + +g.fixed) / Math.max(1, g.avg - g.each));
    return ['Money', `<div class="figs"><div><b class="num">${money(yi)}</b>Paid in ${y}</div><div><b class="num">${money(ye)}</b>Spent in ${y}</div><div><b class="num">${money(yi - ye)}</b>Left before tax</div><div><b class="num">${money(real().filter(j => j.status === 'delivered').reduce((a, j) => a + total(j), 0))}</b>Owed to you</div></div>
    <section><h2>Last six months</h2><p class="mute">Red is income, gray is spending.</p>${M.map(([m, a, b]) => `<div class="mon"><span>${new Date(m + '-15').toLocaleDateString('en-US', { month: 'short' })}</span><div><i style="width:${a / top * 100}%"></i><i style="width:${b / top * 100}%"></i></div><span class="num">${money(a - b)}</span></div>`).join('')}</section>
    <section class="box"><h2>What it takes</h2><p class="go" style="color:var(--ink)">${need} inspections a month, about ${Math.ceil(need / 4.33)} a week</p><div class="g2">${inp('config.main.goal.goal', 'Take home per month', 'number', `placeholder="${g.goal}"`)}${inp('config.main.goal.avg', 'Average price per job', 'number', `placeholder="${g.avg}"`)}${inp('config.main.goal.fixed', 'Fixed monthly costs', 'number', `placeholder="${g.fixed}"`)}${inp('config.main.goal.each', 'Gas and wear per job', 'number', `placeholder="${g.each}"`)}</div><p class="mute">Before income and self-employment tax. The gray numbers are starting guesses.</p></section>
    <section><h2>Expenses</h2><form id="xform" class="g2" style="align-items:end"><label>Date<input name="date" id="xd" type="date" value="${iso()}" required></label><label>What for<select name="cat" id="xc">${opts(['Mileage or gas', 'Equipment', 'Insurance', 'Software', 'Marketing', 'Licences and fees', 'Other'])}</select></label><label>Amount, $<input name="amt" id="xa" type="number" step="0.01" min="0" inputmode="decimal" required></label><label>Note<input name="note" id="xn"></label><button>Add expense</button></form>
    <div>${X.slice(0, 100).map(e => `<div class="li"><b>${esc(e.cat)}</b><span class="num">${money(+e.amt)}</span><small>${day(e.date)}${e.note ? ', ' + esc(e.note) : ''}</small><span><button class="plain" data-a="del:expenses:${e.id}">Delete</button></span></div>`).join('')}</div></section>
    <div class="row"><button class="alt" data-a="csv:jobs">Download jobs (CSV)</button><button class="alt" data-a="csv:expenses">Download expenses (CSV)</button></div>`];
  },
  more() {
    const b = book(), P = [['photo', 'Roof photo set'], ['report', 'Full roof report'], ['storm', 'Storm documentation'], ['completion', 'Completion photos'], ['tier5', 'Report, 5 to 11 a month'], ['tier12', 'Report, 12 to 24 a month'], ['tier25', 'Report, 25+ a month'], ['commRate', 'Commercial, per sq ft'], ['commMin', 'Commercial minimum'], ['included', 'Roof sq ft included'], ['per1000', 'Each extra 1,000 sq ft'], ['complex', 'Steep or cut-up roof'], ['structure', 'Extra structure'], ['rush', 'Same-day rush'], ['video', 'Edited video'], ['freeMiles', 'Miles included'], ['perMile', 'Each extra mile']];
    const done = C().setup || {};
    return ['Settings', `<section><h2>Your business</h2><div class="g2">${inp('config.main.name', 'Business name')}${inp('config.main.pilot', 'Pilot name on reports')}${inp('config.main.phone', 'Phone', 'tel')}${inp('config.main.email', 'Email', 'email')}${inp('config.main.area', 'Service area')}${sel('config.main.drone', 'Drone', DRONES)}</div>${area('config.main.pay', 'How clients pay you, shown on invoices', 'placeholder="Zelle, check, or a payment link"')}<p class="mute">Your name, phone, email and service area also show on the public page.</p></section>
    <section><h2>Your prices</h2><p>Change any number and the public page, quotes and invoices use it right away. Shown here in gray are the starting prices for Columbus.</p><div class="g2">${P.map(([k, t]) => inp('config.main.book.' + k, t, 'number', `min="0" placeholder="${BOOK[k]}"`)).join('')}</div>
    <h3>How that compares</h3><div class="mk">${[['You, photo set to storm', Math.min(b.photo, b.storm), Math.max(b.photo, b.storm)], ...MARKET].map(([t, a, z], i) => `<div><span class="row sp"><span>${t}</span><b class="num">${money(a)} to ${money(z)}</b></span><span class="b"><i style="left:${a / 8}%;width:${Math.max(1, (z - a) / 8)}%;${i ? '' : 'background:var(--brick);border-color:var(--brick)'}"></i></span></div>`).join('')}</div><p class="mute">Published price guides, read December 2026. Many Columbus roofers inspect for free to win the job, so sell the time saved, the safety and the report, not just the look.</p></section>
    <section><h2>Renewal dates</h2><div class="g2">${inp('config.main.exp107', 'Part 107 recurrent training due', 'date')}${inp('config.main.expReg', 'FAA registration expires', 'date')}${inp('config.main.expIns', 'Insurance expires', 'date')}${inp('config.main.regNo', 'FAA registration number')}</div></section>
    <section><h2>Launch checklist</h2><div>${SETUP.map(([t, n], i) => `<div style="border-top:1px solid var(--line);padding:6px 0">${ck('config.main.setup.' + i, t)}<p class="mute" style="padding-left:32px">${esc(n)}</p></div>`).join('')}</div></section>
    <section><h2>Your drone</h2><p>The Air 3's 70mm camera lets you stay back and still read shingles. DJI rates it for wind up to 12 m/s (27 mph), 14 to 104°F and 46 minutes in ideal air. Plan on 25 to 30 minutes of real work per battery. It has no thermal camera, so don't sell moisture scans with it.</p></section>
    <section><h2>Account</h2><p>Photo storage used: ${(used / 1e6).toFixed(0)} MB. The free database holds about 1,000 MB in total.</p><form id="pform" class="g2" style="align-items:end"><label>Current password<input id="po" type="password" autocomplete="current-password" required></label><label>New password<input id="pn" type="password" autocomplete="new-password" minlength="10" required></label><button class="alt">Change password</button></form><div class="row"><button class="alt" data-a="backup">Download a backup</button><button class="alt" data-a="logout">Log out</button></div></section>`];
  },
  client(id) {
    const c = D.clients[id]; if (!c) return ['Client', '<p>This client was deleted. <a href="#clients">Back to clients</a></p>'];
    const f = 'clients.' + id + '.', J = jobs().filter(j => j.client === id);
    return [esc(c.name || 'New client'), `<section><div class="g2">${inp(f + 'name', 'Company or homeowner')}${inp(f + 'person', 'Contact person')}${inp(f + 'phone', 'Phone', 'tel')}${inp(f + 'email', 'Email', 'email')}${sel(f + 'stage', 'Stage', ['Prospect', 'Contacted', 'Sample sent', 'Client', 'Not now'])}${sel(f + 'tier', 'Report rate', Object.entries(TIERS).map(([k, t]) => [k, `${t}, ${money(k === 'one' ? book().report : book()[k])}`]))}${inp(f + 'next', 'Follow up on', 'date')}${inp(f + 'addr', 'Billing address')}</div>${area(f + 'notes', 'Notes')}</section>
    <section><h2>Jobs</h2>${J.length ? `<div>${J.map(jobRow).join('')}</div>` : '<p class="mute">No jobs yet.</p>'}</section><div class="row"><button data-a="newjob:${id}">New job for this client</button><button class="plain" data-a="del:clients:${id}">Delete client</button></div>`];
  },
  job(id) {
    const j = D.jobs[id]; if (!j) return ['Job', '<p>This job was deleted. <a href="#jobs">Back to jobs</a></p>'];
    const f = 'jobs.' + id + '.', J = { id, ...j }, T = { details: 'Details', flight: 'Flight', photos: `Photos ${(j.photos || []).length || ''}`, report: 'Report', bill: 'Invoice' };
    const share = (k, flag, label) => `<div class="box"><label class="ck"><input type="checkbox" id="${f}${flag}" data-f="${f}${flag}"${j[flag] ? ' checked' : ''}>${label}</label>${j[flag] ? `<input readonly aria-label="Link" value="${esc(link(j, k))}"><div class="row"><button data-a="copylink:${id}:${k}">Copy link</button><a href="${esc(link(j, k))}" target="_blank" rel="noopener">Open it</a></div>` : `<p class="mute">Turn this on to get a link for your client. <a href="${esc(link(j, k))}" target="_blank" rel="noopener">Preview it yourself</a></p>`}</div>`;
    const V = {
      details: () => `${j.accepted ? `<p class="box"><b>Quote accepted by ${esc(j.accepted.name)}, ${day(j.accepted.at)}.</b></p>` : ''}<section><div class="g2">${inp(f + 'addr', 'Roof address')}${sel(f + 'client', 'Client', [['', 'Not linked'], ...Object.entries(D.clients).map(([k, c]) => [k, c.name || 'Unnamed'])])}${inp(f + 'contact', 'Contact')}${inp(f + 'phone', 'Phone', 'tel')}${inp(f + 'email', 'Email', 'email')}${sel(f + 'status', 'Status', Object.entries(ST))}${inp(f + 'date', 'Flight date', 'date')}${inp(f + 'time', 'Time', 'time')}</div><div class="row">${!j.client && j.contact ? `<button class="alt" data-a="mkclient:${id}">Save as a client</button>` : ''}${j.date ? `<button class="alt" data-a="ics:${id}">Add to calendar</button>` : ''}${j.addr ? `<a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(j.addr)}" target="_blank" rel="noopener">Directions</a>` : ''}</div></section>
        <section><h2>Price</h2><div class="g2">${sel(f + 'service', 'Service', Object.entries(SERVICES).map(([k, s]) => [k, s.name]), 'report')}${sel(f + 'tier', 'Volume rate', Object.entries(TIERS), 'one')}${inp(f + 'area', 'Roof size, sq ft', 'number', 'min="0" placeholder="3000"')}${inp(f + 'structures', 'Extra structures', 'number', 'min="0"')}${inp(f + 'miles', 'Miles one way', 'number', 'min="0"')}${inp(f + 'discount', 'Discount, $', 'number', 'min="0"')}${inp(f + 'price', 'Fixed price instead, $', 'number', 'min="0"')}</div><div class="row">${ck(f + 'complex', 'Steep or cut-up')}${ck(f + 'rush', 'Same-day rush')}${ck(f + 'video', 'Edited video')}</div>
        <details><summary>Work out the roof size</summary><div><p class="mute">Use the building footprint from the county auditor's property page, including overhang and garage.</p><div class="g2">${inp(f + 'foot', 'Footprint, sq ft', 'number', 'min="0"')}${sel(f + 'pitch', 'Pitch', [0, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 14].map(p => [p, p ? p + ' in 12' : 'Flat']), 6)}</div><p data-live="foot" data-id="${id}">${LIVE.foot(id)}</p><div><button class="alt" data-a="usefoot:${id}">Use this size</button></div></div></details>
        <div data-live="price" data-id="${id}">${LIVE.price(id)}</div></section>${share('quote', 'shareQuote', 'Share the quote')}<section>${area(f + 'notes', 'Private notes')}</section><div><button class="plain" data-a="del:jobs:${id}">Delete job</button></div>`,
      flight: () => `<section><h2>Weather and airspace</h2>${j.addr ? siteBox(J) : '<p class="mute">Add the roof address first.</p>'}</section><section><h2>Before takeoff</h2><div>${CHECK.map((t, i) => ck(f + 'check.' + i, t)).join('')}</div></section><section><h2>Shot list</h2><div>${[...SHOTS, ...(j.service === 'storm' ? STORM : [])].map((t, i) => ck(f + 'shots.' + i, t)).join('')}</div></section>
        <section><h2>Flight log</h2><div class="g2">${inp(f + 'flown', 'Date flown', 'date')}${inp(f + 'takeoff', 'Takeoff', 'time')}${inp(f + 'mins', 'Minutes in the air', 'number', 'min="0"')}${inp(f + 'batt', 'Batteries used', 'number', 'min="0"')}${inp(f + 'laanc', 'LAANC reference')}</div>${['request', 'quoted', 'accepted', 'scheduled'].includes(j.status) ? `<div><button data-a="flown:${id}">Mark as flown</button></div>` : ''}</section>`,
      photos: () => `<section><p>Add photos, then tap one to mark problems on it. They're shrunk to about half a megabyte each, so keep your originals.</p><div class="g2" style="align-items:end"><label>These photos show<select id="slope">${opts(SLOPES, ui.slope)}</select></label><label class="btn" for="files">Add photos<input id="files" type="file" accept="image/*" multiple hidden></label></div><p id="up" role="status">${esc(ui.up)}</p>
        <div class="thumbs">${(j.photos || []).map(p => { const n = (j.findings || []).filter(x => x.photo === p.id).length; return `<button data-a="photo:${id}:${p.id}"><img loading="lazy" src="/api?p=photo&id=${esc(p.id)}" alt="">${esc(p.slope)}${n ? `, ${n} marked` : ''}</button>`; }).join('')}</div></section>`,
      report: () => `<section><h2>Findings</h2>${(j.findings || []).length ? `<div>${j.findings.map((x, i) => `<button class="li plain" style="width:100%;text-align:left;border-radius:0;color:var(--ink);padding-inline:0" data-a="finding:${id}:${x.id}"><b>${i + 1}. ${esc(x.type)}</b><span class="st ${x.sev == 3 ? 'late' : x.sev == 2 ? 'request' : ''}">${SEV[x.sev]}</span><small>${esc(x.slope)}${x.note ? ', ' + esc(x.note) : ''}</small><span></span></button>`).join('')}</div>` : '<p class="mute">Nothing marked yet. Tap a photo to mark a problem, or add one without a photo.</p>'}<div><button class="alt" data-a="finding:${id}">Add without a photo</button></div></section>
        <section><h2>Report details</h2><div class="g2">${sel(f + 'condition', 'Overall condition', [['', 'From worst finding'], ...SEV])}${sel(f + 'material', 'Roof material', ['', 'Asphalt, 3-tab', 'Asphalt, architectural', 'Metal', 'Slate', 'Tile', 'Wood shake', 'EPDM', 'TPO or PVC', 'Modified bitumen', 'Built-up'])}${inp(f + 'age', 'Roof age, if known')}${j.service === 'storm' ? inp(f + 'stormDate', 'Storm date', 'date') + inp(f + 'hail', 'Hail size, as reported') : ''}${inp(f + 'limits', 'Anything you couldn\'t see')}</div>${area(f + 'summary', 'Summary for the client')}<div><button class="alt" data-a="summary:${id}">Write it from the findings</button></div></section>${share('report', 'shareReport', 'Share the report')}${j.status === 'flown' ? `<div><button data-a="sent:${id}">Mark report sent and start the invoice</button></div>` : ''}`,
      bill: () => `<section><div class="g2">${inp(f + 'invNo', 'Invoice number')}${inp(f + 'invDate', 'Invoice date', 'date')}${inp(f + 'due', 'Due date', 'date')}${inp(f + 'paid', 'Date paid', 'date')}</div><div class="row">${j.invNo ? '' : `<button data-a="invoice:${id}">Fill in the invoice</button>`}${j.paid ? '' : `<button class="alt" data-a="paid:${id}">Mark paid today</button>`}</div>${LIVE.price(id)}${C().pay ? '' : '<p class="err">Add how clients pay you in Settings, so it shows on the invoice.</p>'}</section>${share('invoice', 'shareInvoice', 'Share the invoice')}`
    };
    return [esc(j.addr || 'New job'), `<div class="chips">${Object.entries(T).map(([k, t]) => `<button data-a="tab:${k}" class="${ui.tab === k ? 'on' : ''}">${t}</button>`).join('')}</div>${V[ui.tab]()}`, `<a href="#jobs">All jobs</a> &nbsp; ${ST[j.status]}${j.sample ? ', sample job' : ''}`];
  }
};
const LIVE = {
  price: id => { const j = D.jobs[id], q = quote(j, book()); return `<ul class="sum">${(+j.price ? [{ t: 'Fixed price', v: +j.price }] : q.lines).map(l => `<li><span>${esc(l.t)}</span><b class="num">${money(l.v)}</b></li>`).join('')}<li class="tot"><span>Total</span><b class="num">${money(total(j))}</b></li></ul>`; },
  foot: id => { const j = D.jobs[id], a = roofArea(j.foot, j.pitch ?? 6); return a ? `About ${a.toLocaleString()} sq ft of roof, ${(a / 100).toFixed(1)} squares` : 'Enter the footprint.'; }
};
const MSG = () => { const b = C().name || '[your business]', me = C().pilot || '[your name]', ph = C().phone || '[your phone]'; return [
  ['First message to a roofing company', `Hi, I'm ${me} with ${b} here in Columbus. I fly drone roof inspections for roofing companies, so your estimators can see every slope before anyone gets on a ladder.\n\nYou get marked-up photos and a report you can show your customer. It's ${money(book().report)} per home, and less if you send several a month.\n\nWould you like to try one on a roof you're quoting this week? You can reach me at ${ph}.`],
  ['Confirming a flight', `Hi, this is ${me} with ${b}. We're set to fly your roof on [day] at [time], and it takes about 30 minutes. You don't need to be home, but please keep pets inside while the drone is up.\n\nIf wind, rain or snow gets in the way, I'll message you that morning with a new time.`],
  ['Sending the report', `Hi, your roof report is ready: [link]\n\nThe summary is at the top and each problem is numbered on the photos. You can save it as a PDF from the same page. If anything is unclear, call me at ${ph} and we can go through it together.`],
  ['Payment reminder', `Hi, I hope the report has been useful. The invoice for [address] was due on [date] and I don't see a payment yet. Here it is again: [link]\n\nCould you send it this week? If something about the bill looks wrong, tell me and I'll fix it.`],
  ['Asking a client for a referral', `Hi, thanks for sending your roofs my way. I have room for one or two more roofing companies this month. If someone you work with would find these reports useful, would you pass along my number? It's ${ph}.`]]; };

let down = false, lt; addEventListener('pointerdown', () => down = true, true); for (const x of ['pointerup', 'pointercancel']) addEventListener(x, () => down = false, true);
const typing = () => { const a = document.activeElement; return a?.closest?.('main') && (a.tagName === 'TEXTAREA' || a.tagName === 'INPUT' && !/checkbox|file/.test(a.type)); };
function later() { clearTimeout(lt); lt = setTimeout(() => down || typing() ? later() : render(), 250); }
// Prices refresh just after the tap ends, so nothing moves under a finger
function live() { setTimeout(() => down ? live() : document.querySelectorAll('[data-live]').forEach(x => D.jobs[x.dataset.id] && (x.innerHTML = LIVE[x.dataset.live](x.dataset.id))), 150); }
let lastPage = '';
function render() {
  if (!$('nav')) $('root').innerHTML = `<header class="head"><div id="head"></div></header><main id="main"></main><nav id="nav"></nav>`;
  const h = location.hash.slice(1) || 'today', [, p, id] = /^(job|client)-(.+)$/.exec(h) || [0, PAGES[h] && h.length > 3 && h !== 'client' ? h : 'today'];
  const act = document.activeElement?.id, open = [...document.querySelectorAll('main details')].map(d => d.open), y = scrollY, key = h + ui.tab;
  const [t, body, sub] = PAGES[p](id); $('head').innerHTML = `${sub ? `<p>${sub}</p>` : ''}<h1>${t}</h1><p id="sync" role="status">${sync()}</p>`; $('main').innerHTML = body;
  const on = { job: 'jobs', client: 'clients' }[p] || p;
  $('nav').innerHTML = [['today', 'Today'], ['jobs', 'Jobs'], ['clients', 'Clients'], ['money', 'Money'], ['more', 'Settings']].map(([k, n]) => `<a href="#${k}" class="${k === on ? 'on' : ''}">${n}</a>`).join('');
  if (key === lastPage) { document.querySelectorAll('main details').forEach((d, i) => d.open = open[i]); scrollTo(0, y); if (act) $(act)?.focus({ preventScroll: true }); } else scrollTo(0, 0); lastPage = key;
}
addEventListener('hashchange', () => { if (!$('nav')) return; ui.tab = 'details'; ui.up = ''; render(); });

function set(path, v) { const k = path.split('.'); let o = D; for (const x of k.slice(0, -1)) o = o[x] ||= {}; v === '' ? delete o[k.at(-1)] : o[k.at(-1)] = v; save(k[0], k[1]); }
document.addEventListener('change', async e => {
  const t = e.target;
  if (t.dataset.f) {
    const v = t.type === 'checkbox' ? t.checked : t.type === 'number' ? (t.value === '' ? '' : Math.max(0, +t.value)) : t.value; set(t.dataset.f, v);
    const [k, id, f] = t.dataset.f.split('.');
    if (k === 'jobs') { const j = D.jobs[id];
      if (f === 'client') { const c = D.clients[v]; if (c) { j.contact = [c.person, c.name].filter(Boolean).join(', '); j.phone ||= c.phone; j.email ||= c.email; j.tier = c.tier || 'one'; } }
      if (f === 'date' && v && j.status === 'accepted') j.status = 'scheduled'; if (f === 'paid' && v) j.status = 'paid'; if (f === 'shareQuote' && v && j.status === 'request') j.status = 'quoted'; if (f === 'addr' || f === 'date' || f === 'time') { if (f === 'addr') delete siteInfo[id]; }
      save('jobs', id); }
    live(); later();
  }
  if (t.id === 'slope') ui.slope = t.value;
  if (t.id === 'files') upload(location.hash.slice(5), [...t.files]);
});
document.addEventListener('input', e => { if (e.target.id === 'q') { ui.q = e.target.value; const p = e.target.selectionStart; render(); $('q').focus(); $('q').setSelectionRange(p, p); } });

async function shrink(file) {
  const b = await createImageBitmap(file, { imageOrientation: 'from-image' }), k = Math.min(1, 2000 / Math.max(b.width, b.height)), c = document.createElement('canvas'); c.width = b.width * k; c.height = b.height * k;
  c.getContext('2d').drawImage(b, 0, 0, c.width, c.height); b.close?.(); return new Promise((y, n) => c.toBlob(x => x ? y(x) : n(new Error('unreadable')), 'image/jpeg', .8));
}
async function upload(id, files) {
  const slope = ui.slope || SLOPES[0]; let ok = 0; const bad = [], say = m => { ui.up = m; const u = $('up'); if (u) u.textContent = m; };
  for (const [i, f] of files.entries()) {
    say(`Uploading ${i + 1} of ${files.length}…`);
    try { const r = await api('photo&id=' + id, 'POST', await shrink(f)); const j = D.jobs[id]; (j.photos ||= []).push({ id: r.id, slope }); save('jobs', id); ok++; } catch (e) { if (e instanceof Out) return gate({ setup: false }); bad.push(f.name); }
  }
  render(); say(bad.length ? `${ok} saved. These didn't upload, so add them again: ${bad.join(', ')}` : `${ok} photo${ok === 1 ? '' : 's'} saved.`);
}
const dlg = $('dlg'); dlg.addEventListener('close', () => { dlg.innerHTML = ''; if ($('nav')) render(); });
function showPhoto(id, pid) {
  const j = D.jobs[id], p = j.photos.find(x => x.id === pid); if (!p) return dlg.close(); const F = j.findings || [];
  dlg.innerHTML = `<div style="display:grid;gap:14px"><div class="row sp"><h2>Mark problems</h2><button class="plain" data-a="close">Done</button></div><p>Tap the spot on the photo.</p><div class="ph" data-spot="${id}:${pid}"><img src="/api?p=photo&id=${esc(pid)}" alt="Roof photo">${F.map((f, i) => f.photo === pid ? `<button class="pin" style="left:${+f.x}%;top:${+f.y}%" data-a="finding:${id}:${f.id}" aria-label="Edit ${esc(f.type)}">${i + 1}</button>` : '').join('')}</div><label>This photo shows<select id="pslope" data-photo="${id}:${pid}">${opts(SLOPES, p.slope)}</select></label><button class="plain" data-a="delphoto:${id}:${pid}">Delete photo</button></div>`;
  if (!dlg.open) dlg.showModal(); $('pslope').onchange = e => { p.slope = e.target.value; save('jobs', id); };
}
function showFinding(id, fid, at) {
  const j = D.jobs[id], f = (j.findings || []).find(x => x.id === fid) || { sev: 2, slope: at ? j.photos.find(p => p.id === at.photo)?.slope : 'Front slope', type: TYPES[0], ...at };
  dlg.innerHTML = `<form id="ff"><h2>${fid ? 'Edit finding' : 'New finding'}</h2><label>Problem<input id="ft" list="types" value="${esc(fid ? f.type : '')}" placeholder="Pick or type" required><datalist id="types">${TYPES.map(t => `<option value="${esc(t)}">`).join('')}</datalist></label><div class="chips">${TYPES.slice(0, 8).map(t => `<button type="button" data-a="type:${esc(t)}">${esc(t)}</button>`).join('')}</div><div class="g2"><label>How urgent<select id="fs">${opts(SEV.map((s, i) => [i, s]), f.sev)}</select></label><label>Where<select id="fl">${opts(SLOPES, f.slope)}</select></label>${j.service === 'storm' ? `<label>Count in test square<input id="fc" type="number" min="0" inputmode="numeric" value="${esc(f.count)}"></label>` : ''}</div><label>Note for the report<textarea id="fn">${esc(f.note)}</textarea></label><div class="row"><button>Save finding</button><button type="button" class="plain" data-a="${f.photo ? `photo:${id}:${f.photo}` : 'close'}">Cancel</button>${fid ? `<button type="button" class="plain" data-a="delfind:${id}:${fid}">Delete</button>` : ''}</div></form>`;
  if (!dlg.open) dlg.showModal();
  $('ff').onsubmit = e => { e.preventDefault(); const n = { ...f, id: f.id || uid(), type: $('ft').value.trim(), sev: +$('fs').value, slope: $('fl').value, note: $('fn').value.trim(), ...($('fc') ? { count: $('fc').value } : {}) }, L = j.findings ||= [], i = L.findIndex(x => x.id === n.id); i < 0 ? L.push(n) : L[i] = n; save('jobs', id); f.photo ? showPhoto(id, f.photo) : dlg.close(); };
}
const file = (name, data, type) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 9000); };
const copy = async t => { try { await navigator.clipboard.writeText(t); toast('Copied'); } catch { toast('Copying was blocked. Select the text instead.'); } };
const csv = rows => rows.map(r => r.map(v => { v = String(v ?? ''); if (/^[=+\-@]/.test(v) && isNaN(v)) v = "'" + v; return `"${v.replace(/"/g, '""')}"`; }).join(',')).join('\r\n');

async function sampleJob() {
  const id = uid(), J = { sample: true, addr: '123 Sample St, Columbus, OH 43215', contact: 'Sample Roofing', status: 'flown', service: 'storm', area: 3400, complex: true, date: iso(), flown: iso(), time: '10:30', created: new Date().toISOString(), token: token(), material: 'Asphalt, architectural', stormDate: plus(iso(), -6), photos: [], findings: [] };
  const draw = (seed, spots) => new Promise(y => { const c = document.createElement('canvas'); c.width = 1400; c.height = 1050; const x = c.getContext('2d'); let s = seed; const r = () => (s = s * 16807 % 2147483647) / 2147483647;
    for (let j = 0; j < 16; j++) for (let i = -1; i < 14; i++) { const w = 72 + r() * 26, l = 58 + r() * 26; x.fillStyle = `rgb(${l + 8},${l + 3},${l})`; x.fillRect(i * 110 + (j % 2) * 55, j * 68, 106, 66); x.fillStyle = 'rgba(0,0,0,.35)'; x.fillRect(i * 110 + (j % 2) * 55, j * 68 + 60, 106, 8); x.fillStyle = `rgba(255,240,220,${r() * .08})`; x.fillRect(i * 110 + (j % 2) * 55, j * 68, w, 58); }
    for (let i = 0; i < 9000; i++) { x.fillStyle = r() > .5 ? 'rgba(255,255,255,.1)' : 'rgba(0,0,0,.16)'; x.fillRect(r() * 1400, r() * 1050, 2, 2); } spots(x, r); c.toBlob(y, 'image/jpeg', .82); });
  toast('Building the sample…');
  try {
    const a = await draw(7, x => { x.fillStyle = '#9c7a58'; x.fillRect(440, 340, 212, 128); x.fillRect(550, 468, 100, 62); x.strokeStyle = '#6b513a'; x.lineWidth = 3; for (let i = 0; i < 5; i++) { x.beginPath(); x.moveTo(440, 360 + i * 24); x.lineTo(650, 360 + i * 24); x.stroke(); } x.fillStyle = '#b9b2ad'; x.beginPath(); x.ellipse(1010, 660, 74, 54, 0, 0, 7); x.fill(); x.fillStyle = '#4b4644'; x.beginPath(); x.ellipse(1010, 640, 36, 30, 0, 0, 7); x.fill(); x.strokeStyle = '#191615'; x.lineWidth = 6; x.beginPath(); x.moveTo(975, 682); x.lineTo(1010, 696); x.lineTo(1052, 676); x.stroke(); });
    const b = await draw(31, (x, r) => { for (let i = 0; i < 9; i++) { const X = 200 + r() * 1000, Y = 160 + r() * 740, g = x.createRadialGradient(X, Y, 2, X, Y, 26); g.addColorStop(0, 'rgba(18,14,12,.85)'); g.addColorStop(1, 'rgba(18,14,12,0)'); x.fillStyle = g; x.fillRect(X - 30, Y - 30, 60, 60); } });
    const p1 = (await api('photo&id=' + id, 'POST', a)).id, p2 = (await api('photo&id=' + id, 'POST', b)).id;
    J.photos = [{ id: p1, slope: 'Rear slope' }, { id: p2, slope: 'Left slope' }];
    J.findings = [{ id: uid(), photo: p1, x: 39, y: 40, type: 'Missing shingles', sev: 3, slope: 'Rear slope', note: 'Two shingles gone with decking exposed. Cover before the next rain.' }, { id: uid(), photo: p1, x: 72, y: 63, type: 'Cracked pipe boot', sev: 2, slope: 'Rear slope', note: 'Split rubber on the lower edge.' }, { id: uid(), photo: p2, x: 50, y: 50, type: 'Hail impact marks', sev: 2, slope: 'Left slope', count: '9', note: 'Round marks with granule loss across the test square.' }];
    J.summary = summarize(J); D.jobs[id] = J; save('jobs', id); ui.tab = 'report'; location.hash = 'job-' + id; setTimeout(() => { ui.tab = 'report'; render(); }, 50);
  } catch (e) { toast("The sample didn't load: " + e.message); }
}
function summarize(j) {
  const F = [...(j.findings || [])].sort((a, b) => b.sev - a.sev); if (!F.length) return 'No damage or wear needing repair was visible from the air on the day of the flight.';
  const say = (s, n) => { const L = F.filter(f => f.sev === s); return L.length ? `${n}: ${L.map(f => `${f.type.toLowerCase()} (${f.slope.toLowerCase()})`).join(', ')}.` : ''; };
  return [`${F.length} item${F.length > 1 ? 's were' : ' was'} noted from the air.`, say(3, 'Needs attention now'), say(2, 'Should be repaired'), say(1, 'Keep an eye on'), F.some(f => f.sev > 1) ? 'Have a roofer confirm the repairs on site.' : ''].filter(Boolean).join(' ');
}
const ACT = {
  filter: k => { ui.filter = k; render(); }, tab: k => { ui.tab = k; render(); }, close: () => dlg.close(),
  newjob: c => { const id = uid(), k = D.clients[c]; D.jobs[id] = { status: 'request', service: 'report', created: new Date().toISOString(), token: token(), ...(k ? { client: c, tier: k.tier || 'one', contact: [k.person, k.name].filter(Boolean).join(', '), phone: k.phone, email: k.email } : {}) }; save('jobs', id); location.hash = 'job-' + id; },
  newclient: () => { const id = uid(); D.clients[id] = { stage: 'Prospect', tier: 'one' }; save('clients', id); location.hash = 'client-' + id; },
  mkclient: id => { const j = D.jobs[id], c = uid(), [person, ...n] = j.contact.split(', '); D.clients[c] = { name: n.join(', ') || person, person, phone: j.phone, email: j.email, stage: 'Client', tier: j.tier || 'one' }; j.client = c; save('clients', c); save('jobs', id); render(); toast('Client saved'); },
  del: (k, id) => {
    const old = D[k][id];
    if (k === 'jobs' && !confirm('Delete this job and its photos? This can\'t be undone.')) return;
    delete D[k][id]; save(k, id); if (k !== 'expenses') location.hash = k; else render();
    if (k === 'jobs') toast('Deleted'); else toast('Deleted', 'Undo', () => { D[k][id] = old; save(k, id); render(); });
  },
  site: async id => { siteInfo[id] = 1; render(); try { siteInfo[id] = await api('site&addr=' + encodeURIComponent(D.jobs[id].addr)); } catch (e) { delete siteInfo[id]; toast(e.message); } later(); },
  usefoot: id => { const j = D.jobs[id], a = roofArea(j.foot, j.pitch ?? 6); if (a) { j.area = a; save('jobs', id); render(); toast('Roof size updated'); } },
  flown: id => { const j = D.jobs[id]; j.status = 'flown'; j.flown ||= iso(); save('jobs', id); render(); },
  invoice: id => { const j = D.jobs[id], y = iso().slice(0, 4); j.invNo = y + '-' + String(1 + Math.max(0, ...jobs().map(x => +(x.invNo || '').match(new RegExp('^' + y + '-(\\d+)$'))?.[1] || 0))).padStart(3, '0'); j.invDate = iso(); j.due = plus(iso(), 14); save('jobs', id); render(); },
  sent: id => { D.jobs[id].status = 'delivered'; if (!D.jobs[id].invNo) ACT.invoice(id); save('jobs', id); ui.tab = 'bill'; render(); },
  paid: id => { const j = D.jobs[id]; j.paid = iso(); j.status = 'paid'; save('jobs', id); render(); toast('Marked paid'); },
  photo: showPhoto, finding: showFinding, type: t => { $('ft').value = t; },
  delfind: (id, fid) => { const j = D.jobs[id], f = j.findings.find(x => x.id === fid); j.findings = j.findings.filter(x => x.id !== fid); save('jobs', id); f.photo ? showPhoto(id, f.photo) : dlg.close(); },
  delphoto: async (id, pid) => { if (!confirm('Delete this photo and its marks?')) return; try { await api('photo&id=' + pid, 'DELETE'); } catch { return toast("Couldn't delete it. Check your signal."); } const j = D.jobs[id]; j.photos = j.photos.filter(p => p.id !== pid); j.findings = (j.findings || []).filter(f => f.photo !== pid); save('jobs', id); dlg.close(); },
  summary: id => { const j = D.jobs[id]; if (j.summary && !confirm('Replace the summary you have now?')) return; j.summary = summarize(j); save('jobs', id); render(); },
  copylink: (id, k) => copy(link(D.jobs[id], k)), msg: i => copy(MSG()[i][1]), sample: sampleJob,
  ics: id => { const j = D.jobs[id], c = s => s.replace(/[-:]/g, ''), x = s => String(s || '').replace(/([\\;,])/g, '\\$1').replace(/\n/g, '\\n'), t = j.time || '09:00', e = new Date(j.date + 'T' + t); e.setHours(e.getHours() + 1); const end = c(iso(e)) + 'T' + String(e.getHours()).padStart(2, '0') + String(e.getMinutes()).padStart(2, '0') + '00';
    file('roof-flight.ics', ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//droneinspection//EN', 'BEGIN:VEVENT', 'UID:' + id + '@droneinspection', 'DTSTAMP:' + new Date().toISOString().replace(/[-:]|\.\d+/g, ''), 'DTSTART:' + c(j.date) + 'T' + c(t) + '00', 'DTEND:' + end, 'SUMMARY:' + x('Roof flight, ' + who(j)), 'LOCATION:' + x(j.addr), 'DESCRIPTION:' + x(j.phone), 'END:VEVENT', 'END:VCALENDAR'].join('\r\n'), 'text/calendar'); },
  csv: k => k === 'jobs' ? file('jobs.csv', csv([['Address', 'Client', 'Service', 'Status', 'Flight date', 'Minutes flown', 'Invoice', 'Total', 'Paid on'], ...real().map(j => [j.addr, who(j), SERVICES[j.service]?.name, ST[j.status], j.date, j.mins, j.invNo, total(j), j.paid])]), 'text/csv') : file('expenses.csv', csv([['Date', 'Category', 'Amount', 'Note'], ...Object.values(D.expenses).map(e => [e.date, e.cat, e.amt, e.note])]), 'text/csv'),
  backup: () => file(`inspection-backup-${iso()}.json`, JSON.stringify(D, null, 1), 'application/json'),
  logout: async () => { if (pend.size && !confirm('Some changes haven\'t uploaded yet and will be lost. Log out anyway?')) return; try { await api('logout', 'POST'); } catch { return toast("Couldn't log out. Check your signal."); } ls('cache', null); ls('pend', null); pend.clear(); D = { jobs: {}, clients: {}, expenses: {}, config: {} }; gate({ setup: false }); }
};
document.addEventListener('click', e => {
  const a = e.target.closest('[data-a]'); if (a) { const [k, ...r] = a.dataset.a.split(':'); return ACT[k](...r); }
  const s = e.target.closest('[data-spot]'); if (s) { const b = s.getBoundingClientRect(), [id, pid] = s.dataset.spot.split(':'); showFinding(id, null, { photo: pid, x: +((e.clientX - b.left) / b.width * 100).toFixed(1), y: +((e.clientY - b.top) / b.height * 100).toFixed(1) }); }
});
document.addEventListener('submit', async e => {
  if (e.target.id === 'xform') { e.preventDefault(); const id = uid(), v = Object.fromEntries(new FormData(e.target)); D.expenses[id] = { ...v, amt: +v.amt }; save('expenses', id); render(); }
  if (e.target.id === 'pform') { e.preventDefault(); try { await api('password', 'POST', { old: $('po').value, password: $('pn').value }); e.target.reset(); toast('Password changed. Other devices are logged out.'); } catch (x) { toast(x.message); } }
  if (e.target.id === 'gate') { e.preventDefault(); const b = e.target.querySelector('button'), s = !!$('gc'); b.disabled = true; try { await api(s ? 'setup' : 'login', 'POST', { password: $('gp').value, ...(s ? { code: $('gc').value.trim() } : {}) }); await start(); } catch (x) { $('ge').textContent = x.message; b.disabled = false; } }
});
function gate({ setup }) {
  if (dlg.open) dlg.close();
  $('root').innerHTML = `<div class="gate"><h1>${setup ? 'Set up your dashboard' : 'Log in'}</h1><form id="gate">${setup ? '<label>Setup code<input id="gc" required autocomplete="off"></label>' : ''}<label>${setup ? 'Choose a password, 10 characters or more' : 'Password'}<input id="gp" type="password" required ${setup ? 'minlength="10" autocomplete="new-password"' : 'autocomplete="current-password"'}></label><button>${setup ? 'Create my login' : 'Log in'}</button><p id="ge" class="err" role="alert"></p></form><a href="/">Back to the public page</a></div>`;
}
async function start() {
  try {
    const m = await api('me'); if (!m.ok) return gate(m);
    const c = ls('cache'), p = ls('pend') || []; if (p.length && c) { const d = await api('data'); used = d.used; delete d.used; for (const k of p) { const [a, b] = k.split('/'); c[a][b] ? d[a][b] = c[a][b] : delete d[a][b]; pend.add(k); } D = d; flush(); } else await pull();
    clearTimeout(lt); render();
  } catch (e) { const c = ls('cache'); if (c && !(e instanceof Out) && !e.status) { D = c; pend = new Set(ls('pend') || []); online = false; render(); toast("No signal. Showing what's saved on this device."); } else { $('root').innerHTML = '<div class="gate"><p id="gm"></p><button id="again">Try again</button></div>'; $('gm').textContent = e.message; $('again').onclick = start; } }
}
start();
