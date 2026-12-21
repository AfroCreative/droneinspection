// One price book and one quote function, used by the public site, the dashboard and the server.
export const BOOK = {
  photo: 149, report: 249, storm: 349, completion: 99,   // flat price per home
  included: 3000, per1000: 25,                           // roof sq ft included, then each extra 1,000
  commRate: 0.05, commMin: 495,                          // flat commercial roofs, per sq ft
  complex: 50, structure: 40, rush: 75, video: 75,
  freeMiles: 25, perMile: 1,
  tier5: 219, tier12: 189, tier25: 159                   // full-report price at monthly volume
};
export const SERVICES = {
  photo: { name: 'Roof photo set', for: 'Quick look before you quote', what: 'Labelled wide and close photos of every slope' },
  report: { name: 'Full roof report', for: 'Estimates, sales and maintenance', what: 'Photos plus marked-up findings by slope, condition rating and a shareable report' },
  storm: { name: 'Storm documentation', for: 'After hail or high wind', what: 'Full report plus storm date, slope-by-slope damage counts, soft metals and collateral' },
  completion: { name: 'Completion photos', for: 'Proof of finished work', what: 'After photos for your customer, your warranty file and your marketing' },
  commercial: { name: 'Commercial flat roof', for: 'Property managers and commercial roofers', what: 'Grid coverage of membrane, seams, drains, curbs and parapets with a full report' }
};
export const TIERS = { one: '1 to 4 a month', tier5: '5 to 11 a month', tier12: '12 to 24 a month', tier25: '25 or more a month' };
export const money = n => (n < 0 ? '-' : '') + '$' + Math.abs(+n || 0).toLocaleString('en-US', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });

export function quote(q, book = BOOK) {
  const b = { ...BOOK, ...book }, n = k => Math.max(0, +q[k] || 0), s = SERVICES[q.service] ? q.service : 'report';
  const area = n('area') || b.included, lines = [], add = (t, v) => v && lines.push({ t, v: Math.round(v * 100) / 100 });
  if (s === 'commercial') {
    const v = area * b.commRate;
    add(v > b.commMin ? `Commercial roof, ${area.toLocaleString('en-US')} sq ft at $${b.commRate} each` : 'Commercial roof, minimum charge', Math.max(v, b.commMin));
  } else {
    const t = s === 'report' && b[q.tier];
    add(SERVICES[s].name + (t ? `, volume rate (${TIERS[q.tier]})` : ''), t || b[s]);
    const extra = Math.ceil(Math.max(0, area - b.included) / 1000);
    add(`Larger roof, ${extra} x 1,000 sq ft over ${b.included.toLocaleString('en-US')}`, extra * b.per1000);
    if (q.complex) add('Steep or cut-up roof', b.complex);
  }
  add(`Extra structures (${n('structures')})`, n('structures') * b.structure);
  if (q.rush) add('Same-day rush', b.rush);
  if (q.video) add('Edited video walk-around', b.video);
  const far = Math.max(0, n('miles') - b.freeMiles);
  add(`Travel, ${far} miles past the first ${b.freeMiles}`, far * b.perMile);
  if (n('discount')) add('Discount', -n('discount'));
  return { lines, total: Math.max(0, lines.reduce((a, l) => a + l.v, 0)) };
}
// Roof surface from the footprint on the county auditor's page and the pitch (rise in 12)
export const roofArea = (footprint, pitch) => Math.round((+footprint || 0) * Math.sqrt(1 + ((+pitch || 0) / 12) ** 2) / 10) * 10;
