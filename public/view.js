import { SERVICES, money } from '/pricing.js';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';'), $ = i => document.getElementById(i);
const day = s => s ? new Date(s.length === 10 ? s + 'T12:00' : s).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }) : '';
const SEV = ['Good', 'Monitor', 'Repair', 'Urgent'], [tok, want] = location.hash.slice(1).split('.'); let d, tab;
const lines = q => `<ul class="sum">${q.lines.map(l => `<li><span>${esc(l.t)}</span><b class="num">${money(l.v)}</b></li>`).join('')}<li class="tot"><span>Total</span><b class="num">${money(q.total)}</b></li></ul>`;
const contact = b => [b.phone, b.email].filter(Boolean).map(esc).join(' · ');
const views = {
  quote: q => `<section><h2>Quote</h2>${lines(q)}<p class="mute">Date depends on weather and airspace approval. A visual inspection of the roof exterior by drone. The person accepting confirms the property owner agrees to the flight.</p>
    ${q.accepted ? `<p class="done">Accepted by ${esc(q.accepted.name)} on ${day(q.accepted.at)}</p>` : `<form id="ac" class="np g2" style="align-items:end"><label>Type your name to accept<input id="an" required autocomplete="name"></label><button>Accept this quote</button></form><p id="am" class="err" role="status"></p>`}</section>`,
  invoice: q => `<section><h2>Invoice ${esc(q.invNo)}</h2><dl class="facts"><div><dt>Invoice date</dt><dd>${day(q.invDate) || 'Not set'}</dd></div><div><dt>Due</dt><dd>${day(q.due) || 'On receipt'}</dd></div><div><dt>Bill to</dt><dd>${esc(d.contact)}</dd></div></dl>${lines(q)}
    ${q.paid ? `<p class="done">Paid ${day(q.paid)}. Thank you.</p>` : d.biz.pay ? `<div><h3>How to pay</h3><p style="white-space:pre-line">${esc(d.biz.pay)}</p></div>` : ''}</section>`,
  report: r => {
    const F = r.findings || [], P = r.photos || [], n = f => F.indexOf(f) + 1, by = [...F].sort((a, b) => b.sev - a.sev);
    return `<section><div class="cond"><strong>${esc(r.condition || SEV[Math.max(0, ...F.map(f => +f.sev))])}</strong><p>${esc(r.summary || (F.length ? `${F.length} item${F.length > 1 ? 's' : ''} noted.` : 'No problems were visible from the air.'))}</p></div>
    <dl class="facts">${[['Inspected', day(r.flown || d.date)], ['Type', SERVICES[d.service]?.name], ['Roof material', r.material], ['Approx. roof age', r.age], ['Roof size', d.area ? (+d.area).toLocaleString() + ' sq ft' : ''], ['Storm date', day(r.stormDate)], ['Reported hail size', r.hail], ['Aircraft', d.drone], ['Pilot', d.pilot ? d.pilot + ', FAA Part 107' : 'FAA Part 107 certified']].filter(x => x[1]).map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl></section>
    ${F.length ? `<section><h2>What we found</h2><div>${by.map(f => `<div class="find"><div class="row"><b>${n(f)}. ${esc(f.type)}</b><span class="sev s${+f.sev}">${SEV[+f.sev]}</span><span class="mute">${esc(f.slope)}${f.count ? ', count ' + esc(f.count) : ''}</span></div>${f.note ? `<p>${esc(f.note)}</p>` : ''}</div>`).join('')}</div></section>` : ''}
    ${P.length ? `<section><h2>Photos</h2><div class="shots">${P.map(p => { const pins = F.filter(f => f.photo === p.id); return `<figure class="${pins.length ? 'w' : ''}"><div class="ph"><img src="/api?p=photo&id=${encodeURIComponent(p.id)}&t=${encodeURIComponent(tok)}" alt="${esc(p.slope || 'Roof')} photo">${pins.map(f => `<span class="pin" style="left:${+f.x}%;top:${+f.y}%">${n(f)}</span>`).join('')}</div><figcaption>${esc(p.slope || 'Roof')}${pins.length ? ': ' + pins.map(f => n(f) + ' ' + esc(f.type)).join(', ') : ''}</figcaption></figure>`; }).join('')}</div></section>` : ''}
    <section class="fine"><p>${r.limits ? esc(r.limits) + ' ' : ''}This is a visual, exterior inspection from drone photos taken on the date shown. It doesn't cover hidden damage, decking, attic or interior leaks, and it isn't a home inspection, an engineering opinion, a roof certification or an insurance coverage decision. Have a roofing contractor confirm measurements and repairs on site.</p></section>`;
  }
};
function draw() {
  const have = ['report', 'quote', 'invoice'].filter(k => d[k]); tab = have.includes(tab) ? tab : have[0];
  $('biz').textContent = d.biz.name || 'Drone Roof Inspections Columbus'; $('h').textContent = d.addr || 'Roof inspection'; $('sub').textContent = [d.contact && 'Prepared for ' + d.contact, d.biz.phone, d.biz.email].filter(Boolean).join(' · ');
  document.title = `${tab[0].toUpperCase() + tab.slice(1)}, ${d.addr || 'roof inspection'}`;
  $('m').innerHTML = `<div class="tabs np">${have.length > 1 ? have.map(k => `<button data-t="${k}" class="${k === tab ? '' : 'alt'}">${k[0].toUpperCase() + k.slice(1)}</button>`).join('') : ''}<button class="alt" id="pr">Print or save as PDF</button></div>` + views[tab](d[tab]);
}
async function load() { const r = await fetch('/api?p=share&id=' + encodeURIComponent(tok)); const x = await r.json(); if (!r.ok) throw new Error(x.error); d = x; draw(); }
document.addEventListener('click', e => { const t = e.target.closest('[data-t]'); if (t) { tab = t.dataset.t; draw(); } if (e.target.id === 'pr') print(); });
document.addEventListener('submit', async e => { e.preventDefault(); const b = e.target.querySelector('button'); b.disabled = true; try { const r = await fetch('/api?p=share&id=' + encodeURIComponent(tok), { method: 'POST', headers: { 'x-app': '1' }, body: JSON.stringify({ name: $('an').value }) }), x = await r.json(); if (!r.ok) throw new Error(x.error); tab = 'quote'; await load(); } catch (x) { $('am').textContent = x.message; b.disabled = false; } });
tab = want; load().catch(e => { $('h').textContent = 'Nothing to show'; $('m').textContent = e.message; });
