import { BOOK, SERVICES, TIERS, money, quote } from '/pricing.js';
const $ = i => document.getElementById(i), f = $('form'); let book = BOOK;
const val = () => ({ service: $('service').value, area: $('area').value, complex: $('complex').checked, rush: $('rush').checked, video: $('video').checked });
const el = (t, x, c) => { const e = document.createElement(t); if (x != null) e.textContent = x; if (c) e.className = c; return e; };
function total() {
  const q = quote(val(), book); $('total').textContent = money(q.total);
  $('lines').replaceChildren(...q.lines.map(l => { const li = el('li'); li.append(el('span', l.t), el('b', money(l.v))); return li; }));
}
function draw() {
  document.querySelector('[data-m]').textContent = money(book.photo); $('inc').textContent = book.included.toLocaleString(); $('fm').textContent = book.freeMiles;
  $('svc').replaceChildren(...Object.entries(SERVICES).map(([k, s]) => { const d = el('div'), p = el('strong', k === 'commercial' ? '$' + book.commRate : money(book[k])); p.append(el('small', k === 'commercial' ? `per sq ft, ${money(book.commMin)} minimum` : 'per home')); d.append(el('h3', s.name), el('p', s.what + '.'), p); return d; }));
  $('rates').replaceChildren(...[['one', book.report], ['tier5', book.tier5], ['tier12', book.tier12], ['tier25', book.tier25]].map(([k, v]) => { const d = el('div'), i = el('i', money(v)); i.style.width = v / book.report * 100 + '%'; d.append(el('span', TIERS[k]), i); return d; }));
  total();
}
$('service').append(...Object.entries(SERVICES).map(([k, s]) => new Option(s.name, k))); $('service').value = 'report';
f.addEventListener('input', total); draw();
f.addEventListener('submit', async e => {
  e.preventDefault(); const b = f.querySelector('button'), m = $('msg');
  if (!$('phone').value && !$('email').value) { m.className = 'err'; m.textContent = 'Add a phone number or an email so we can reply.'; return; }
  b.disabled = true; m.className = ''; m.textContent = 'Sending…';
  try {
    const r = await fetch('/api?p=request', { method: 'POST', headers: { 'x-app': '1' }, body: JSON.stringify({ ...Object.fromEntries(new FormData(f)), ...val() }) }), d = await r.json();
    if (!r.ok) throw new Error(d.error); f.reset(); $('service').value = 'report'; total(); m.textContent = "Request sent. We'll get back to you to confirm the price and a time.";
  } catch (x) { m.className = 'err'; m.textContent = x.message || "That didn't send. Check your connection and try again."; }
  b.disabled = false;
});
fetch('/api?p=public').then(r => r.json()).then(d => {
  if (!d.book) return; book = d.book; draw(); const b = d.biz;
  if (b.name) { $('brand').textContent = b.name; document.title = b.name + ', drone roof inspections in Columbus, Ohio'; }
  $('foot').textContent = [b.name, 'FAA Part 107 certified pilot', b.area || 'Columbus, Ohio', b.phone, b.email].filter(Boolean).join(' · ');
}).catch(() => {});
fetch('/api?p=today').then(r => r.json()).then(d => {
  const h = d.hours?.find(x => new Date(x.t).getTime() + 36e5 > Date.now() && x.day); if (!h) return;
  const bad = h.wind > 25 || (h.gust ?? 0) > 27 || h.rain >= 50 || h.temp < 14, day = new Date(h.t).toDateString() === new Date().toDateString() ? 'today' : 'tomorrow';
  $('wxv').textContent = bad ? `Not flying ${day === 'today' ? 'right now' : 'first thing tomorrow'}` : `Flyable ${day === 'today' ? 'right now' : 'tomorrow morning'}`;
  $('wxt').textContent = `Downtown Columbus: ${h.sky.toLowerCase()}, ${h.temp}°F, wind ${h.wind} mph. National Weather Service.`; $('wx').hidden = false;
}).catch(() => {});
