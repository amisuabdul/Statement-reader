// A made-up statement, so the page shows how it works before anyone opens a file.
// Every name, date and amount below is invented. The mix is drawn from a fixed seed.
export function sampleStatement() {
  let seed = 20261230;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
  const pick = (a) => a[Math.floor(rnd() * a.length)], between = (a, b, step = 50) => Math.round((a + rnd() * (b - a)) / step) * step;
  const rows = [], two = (n) => String(n).padStart(2, '0');
  let free = 0, pot = 0, date = '', clock = 0;
  const line = (detail, amt) => { clock += 4 + Math.floor(rnd() * 5); rows.push({ date, time: `${two(Math.floor(clock / 3600))}:${two(Math.floor(clock / 60) % 60)}:${two(clock % 60)}`, detail, amt, page: 1 }); };
  const deposit = (detail, amt) => { line(detail, amt); line('CashBox Auto Save', -amt); free += amt; };
  const pay = (detail, amt, fails) => {
    if (amt > free && pot) { line('Spend & Save Withdraw', pot); free += pot; pot = 0; }
    if (amt > free) return;
    line(detail, -amt);
    if (fails) return;                                   // counted by the statement, but refunded with no line of its own
    free -= amt;
    const slice = Math.round(amt * 0.1);
    if (slice && slice <= free) { line('Spend & Save Deposit', -slice); free -= slice; pot += slice; }
  };
  const daily = [['Send to MAMA TEE FOODS', 700, 1800], ['Send to FRESH LOAF BAKERY', 500, 1500], ['Send to GREENLINE TRANSPORT', 300, 900], ['Send to POS Transfer-CHIKA NWOSU', 500, 2500], ['Send to CAMPUS PRINT HUB', 200, 1200], ['Send to TOSIN AKANDE', 500, 3000], ['Send to HAUWA LAWAL', 500, 2500], ['Send to EBUKA IWU', 400, 2000], ['Send to CITY GATE SUPERMARKET', 1500, 6500]];
  const first = Date.UTC(2026, 4, 1), last = Date.UTC(2026, 11, 29);
  for (let t = first; t <= last; t += 86400000) {
    const d = new Date(t), day = d.getUTCDate(), month = d.getUTCMonth(), week = d.getUTCDay();
    date = d.toISOString().slice(0, 10); clock = 7 * 3600 + Math.floor(rnd() * 5400);
    if (week === 1) deposit(month < 6 ? 'Interbank transfer' : 'Received from NGOZI UMEH', between(9000, 15000, 500) + (month > 8 ? 4000 : 0));
    if (date === '2026-10-05') line('Fixed Savings Invest', -8000), free -= 8000;
    if (day === 28) deposit('Received from LEARNWELL TUTORS LTD', 38000);
    for (let k = 0, n = 1 + Math.floor(rnd() * (month > 8 ? 4 : 3)); k < n; k++) { clock += Math.floor(rnd() * 12000); const [who, a, b] = pick(daily); pay(who, between(a, b)); }
    if (week === 5 || day === 12) pay('Top up Airtime', pick([980, 1470, 1960]));
    if (day === 3) pay('Electricity', 4000);
    if (date === '2026-08-19') { pay('Send to SEGUN ADIGUN', 1500, true); pay('Send to SEGUN ADIGUN', 1500); }
    if (date === '2026-09-29') pay('Send to IFEOMA DURU', 18500);
    if (date === '2026-10-19') line('Fixed Savings Payout', 7920), free += 7920;
    if (date === '2026-10-28') { deposit('Received from YAKUBU SANI', 20000); clock += 5400; pay('Send to YAKUBU SANI', 18000); }
    if (date === '2026-11-30') pay('Send to SUNRISE PHARMACY', 12400);
  }
  const total = (s) => Math.round(rows.reduce((n, r) => n + (r.amt * s > 0 ? Math.abs(r.amt) : 0), 0) * 100) / 100;
  return { head: { holder: '', totalIn: total(1), totalOut: total(-1), pages: 0 }, rows };
}
