// Draws made-up statements as pieces of text on pages, the way read.js hands them to a bank's reader.
// Every name and amount is invented. Never put anything from a real statement here.
const PEOPLE = ['TOBI SAMPLE', 'ADA MADEUP', 'BISI EXAMPLE', 'KOLA TESTER'];
export function entries(count, { start = Date.UTC(2026, 8, 3, 8), opening = 25000, step = 11 } = {}) {
  let left = opening, at = start;
  return Array.from({ length: count }, (_, i) => {
    at += step * 3600000 + i * 60000;
    const who = PEOPLE[(i * 3) % 4], into = i % 5 === 0, amt = into ? 7500 + 250 * i : i % 7 === 3 ? -10.75 : -(400 + 35.5 * i);
    left = Math.round((left + amt) * 100) / 100;
    return { at, who, amt, bal: left, text: into ? `Transfer from ${who}` : i % 7 === 3 ? 'SMS ALERT CHARGES' : `Transfer to ${who}` };
  });
}
export const money = (v) => v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const day = (t, how) => { const [y, m, d] = new Date(t).toISOString().slice(0, 10).split('-'), mon = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m - 1]; return { dmy: `${d}/${m}/${y}`, mdy: `${m}/${d}/${y}`, mon: `${d}-${mon}-${y}`, short: `${d}-${mon.toUpperCase()}-${y.slice(2)}`, iso: `${y}-${m}-${d}` }[how]; };

// cols: [heading, left, right, 'l' or 'r', entry => text]. A text may be a list, one item for each level it is wrapped over.
export function draw(cols, rows, { top = [], perPage = 25, gap = 20, headings = 'all', h = 8 } = {}) {
  const pages = [];
  for (let from = 0; from < rows.length; from += perPage) {
    const items = [], put = (s, left, right, side, y) => { if (!s) return; const w = s.length * h * 0.5, x0 = side === 'r' ? right - w : left; items.push({ x0, x1: x0 + w, y, h, s }); };
    if (!from) top.forEach(([s, x, y]) => put(s, x, x, 'l', y));
    let y = 150;
    if (!from || headings === 'all') for (const [name, left, right, side] of cols) [].concat(name).forEach((s, k, all) => put(s, left, right, side, y - (all.length - 1 - k) * 9.5));
    for (const row of rows.slice(from, from + perPage)) { y += gap; for (const [, left, right, side, take] of cols) [].concat(take(row)).forEach((s, k) => put(s, left, right, side, y + k * 9.5)); }
    pages.push({ width: 595, height: 842, items });
  }
  return pages;
}
