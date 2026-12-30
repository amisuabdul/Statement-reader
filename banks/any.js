// Reads a statement from a bank that has no rules of its own here. No AI is involved.
//  1. Find the row of headings (Date, Debit, Credit, Balance and so on) and the empty gaps between the columns.
//  2. Read every line that holds an amount, with the date and the words that sit beside it.
//  3. Prove it. Each printed balance must follow from the one before, or the entries must add up to the printed totals.
// If nothing proves it, no figures are shown. A wrong figure is worse than none.
export const id = 'any', name = '';

const r2 = (v) => Math.round(v * 100) / 100;
const same = (a, b) => Math.abs(a - b) < 0.006;
const sum = (rows, f) => r2(rows.reduce((t, r) => t + f(r), 0));

export function read(pages) {
  const sheets = pages.map((page) => ({ ...page, words: wordsOf(page.items) }));
  const layout = layOut(sheets);
  if (!layout) throw { code: 'new-bank', why: 'headings', bank: bankName(sheets, [{ top: sheets[0].height * 0.25 }]) };
  const printed = summary(sheets, layout), attempt = (bareToo) => settle(sheets.flatMap((sheet, n) => rowsOf(sheet, layout[n], n + 1, bareToo)), printed);
  const found = attempt(false) || attempt(true);
  if (!found) throw { code: 'new-bank', why: 'sums', bank: bankName(sheets, layout) };
  return { bank: { id, name: bankName(sheets, layout) }, ...found, head: { ...found.head, holder: holder(sheets[0]), pages: pages.length } };
}

// ---------------------------------------------------------------- 1. Words

const MONEY = /^[(+-]{0,2}(?:(?:NGN|[₦N#])[+-]?\d[\d,]*(?:\.\d{1,2})?|[+-]?(?:\d{1,3}(?:,\d{2,3})+(?:\.\d{1,2})?|\d+\.\d{2}))\)?-?(?:CR|DR)?$/i;
const NUMBER = /^[(+-]{0,2}\d+(?:\.\d)?\)?-?(?:CR|DR)?$/i;                         // "500", read as money only if nothing else proves the statement
const plain = (s) => s.replace(/[−–—]/g, '-');

// One entry for each word. A PDF often stores a whole phrase as one piece, so a word's place inside it is worked out.
export function wordsOf(items) {
  const out = [];
  items.forEach((i, piece) => {
    const w = (i.x1 - i.x0) / i.s.length;
    let end = -9;
    for (const m of plain(i.s).matchAll(/\S+/g)) {
      const at = (k) => i.x0 + (m.index + k) * w, follows = m.index - end === 1;   // one space after the word before it, in the same piece
      end = m.index + m[0].length;
      // An amount and a date printed touching each other: "5,000.0029/12/2026"
      const stuck = m[0].match(/^(.*\d\.\d{2})(\d{1,2}[/-](?:\d{1,2}|[A-Za-z]{3})[/-]\d{2,4})$/);
      const cut = stuck ? [[0, stuck[1].length], [stuck[1].length, m[0].length]] : [[0, m[0].length]];
      for (const [a, b] of cut) out.push({ s: m[0].slice(a, b), x0: at(a), x1: at(b), y: i.y, h: i.h || 8, piece, follows: follows && !a });
    }
  });
  out.sort((a, b) => a.y - b.y || a.x0 - b.x0);
  // Pieces of one word stored apart: "1,000" and ".00", or a minus sign and its number
  const joined = [];
  for (const line of linesOf(out)) {
    let last = null;
    for (const w of line.words) {
      const gap = last ? w.x0 - last.x1 : 99, sign = last && /^[(+-]$|^(?:NGN|[₦N#])$/.test(last.s) && /^[₦N#\d]/.test(w.s);
      if (gap > -1 && (gap < 0.08 * w.h && /[\d.,]$/.test(last.s) && /^[\d.,]/.test(w.s) && !MONEY.test(last.s) || sign && gap < 0.45 * w.h)) { last.s += w.s; last.x1 = w.x1; } else joined.push(last = { ...w });
    }
  }
  return joined;
}

// Words on one level, read left to right
function linesOf(words) {
  const lines = [];
  for (const w of [...words].sort((a, b) => a.y - b.y)) {
    const l = lines.at(-1);
    if (l && w.y - l.y <= Math.max(1.6, 0.3 * Math.min(w.h, l.h))) l.words.push(w); else lines.push({ y: w.y, h: w.h, words: [w] });
  }
  for (const l of lines) l.words.sort((a, b) => a.x0 - b.x0);
  return lines;
}

function amount(s, bareToo) {
  const t = plain(s), v = Number(t.replace(/[^\d.]/g, ''));
  if (!MONEY.test(t) && !(bareToo && NUMBER.test(t)) || !Number.isFinite(v)) return null;
  return { v, minus: /^[^\d]*[-(]|-(?:CR|DR)?$/i.test(t), plus: /^[^\d]*\+/.test(t), mark: (t.match(/(CR|DR)$/i)?.[1] || '').toUpperCase() };
}

// ---------------------------------------------------------------- 2. Dates

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const FULL = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december', 'sept'];
const month = (s) => { const t = s.toLowerCase(); return MONTHS.includes(t) || FULL.includes(t) ? MONTHS.indexOf(t.slice(0, 3)) + 1 : 0; };
const SHAPES = [
  [/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})(?!\d)/, (m) => ({ a: +m[1], b: +m[2], y: +m[3] })],
  [/^(\d{4})[/.-](\d{1,2})[/.-](\d{1,2})(?!\d)/, (m) => ({ y: +m[1], m: +m[2], d: +m[3] })],
  [/^(\d{1,2})[\s/.-]*([A-Za-z]{3,9})[\s/.,-]*(\d{4}|\d{2})(?!\d)/, (m) => ({ d: +m[1], m: month(m[2]), y: +m[3] })],
  [/^([A-Za-z]{3,9})[\s.-]*(\d{1,2})(?:st|nd|rd|th)?[\s,-]+(\d{4})(?!\d)/, (m) => ({ d: +m[2], m: month(m[1]), y: +m[3] })],
  [/^(\d{4})[\s/.-]*([A-Za-z]{3,9})[\s/.-]*(\d{1,2})(?!\d)/, (m) => ({ y: +m[1], m: month(m[2]), d: +m[3] })],
];
const CLOCK = /^[T\s,-]*(\d{1,2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?\s*(?:([AP])\.?M\.?)?\s*Z?$/i;

function clock(s) {
  const m = s.match(CLOCK);
  if (!m || +m[1] > 23 || +m[2] > 59) return null;
  const hour = m[4] ? (+m[1] % 12) + (/p/i.test(m[4]) ? 12 : 0) : +m[1];
  return `${String(hour).padStart(2, '0')}:${m[2]}:${m[3] || '00'}`;
}

export function dateIn(text) {
  const s = plain(text).trim().replace(/^(mon|tue|wed|thu|fri|sat|sun)[a-z]*[\s,]+/i, '');
  for (const [shape, take] of SHAPES) {
    const m = s.match(shape);
    if (!m) continue;
    const d = take(m), rest = s.slice(m[0].length).trim(), time = rest ? clock(rest) : '';
    if (time === null) continue;
    if (d.y < 100) d.y += 2000;
    if (d.y < 1990 || d.y > 2100) continue;
    if (d.a ? d.a > 31 || d.b > 31 || !d.b || (d.a > 12 && d.b > 12) : !d.m || d.m > 12 || !d.d || d.d > 31) continue;
    return { ...d, time };
  }
  return null;
}

// 03/04/2026 can be 3 April or March 4. The whole statement decides: a number over 12 is a day, and dates run in order.
function dayFirst(dates) {
  const loose = dates.filter((d) => d.a);
  if (loose.some((d) => d.a > 12)) return true;
  if (loose.some((d) => d.b > 12)) return false;
  const turns = (key) => { let up = 0, down = 0; loose.forEach((d, i) => { if (!i) return; const step = key(d) - key(loose[i - 1]); if (step > 0) up++; if (step < 0) down++; }); return Math.min(up, down); };
  return turns((d) => d.y * 400 + d.b * 32 + d.a) <= turns((d) => d.y * 400 + d.a * 32 + d.b);
}
const iso = (d, dmy) => { const [m, day] = d.a ? (dmy ? [d.b, d.a] : [d.a, d.b]) : [d.m, d.d]; return `${d.y}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`; };

// ---------------------------------------------------------------- 3. Headings and columns

const HEADING = /^(trans(action)?s?|txn|tran|trxn?|value|val|post(ed|ing)?|effective|entry|book(ing)?|create[d]?|date|time|debits?|credits?|dr|cr|withdrawals?|deposits?|lodge?ments?|money|paid|pay|in|out|inflow|outflow|amounts?|amt|balance|bal|running|available|ledger|closing|after|before|description|descriptions|desc|details?|narrations?|remarks?|particulars?|memo|purpose|reference|ref|no|number|id|cheque|chq|check|instrument|code|branch|originating|channel|category|type|status|to|from|beneficiary|counterparty|counter|party|sender|recipient|institution|bank|source|session|charges?|fees?|settlement|currency|ccy|ngn|naira|merchant|terminal|location|mode|payment|s\/?n|sn)$/;
const bare = (s) => s.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().replace(/\(?(?:ngn|₦|=n=)\)?|\(n\)|[₦()*:.#]/g, '');
const isHeading = (w) => { const parts = bare(w.s).split(/[/ ]/).filter(Boolean); return parts.every((p) => HEADING.test(p)); };

export function roleOf(text) {
  const t = text.replace(/\s+/g, ' ').trim();
  if (/\bbal(ance)?\b/.test(t)) return /before|opening/.test(t) ? 'other' : 'bal';
  if (/\b(value|val|effective) (date|time)\b/.test(t)) return 'date2';
  if (/\bdate\b|\btime\b/.test(t)) return /\bdate\b/.test(t) || /trans|txn/.test(t) ? 'date' : 'time';
  if (/(debit|dr)s? ?\/ ?(credit|cr)|(credit|cr)s? ?\/ ?(debit|dr)/.test(t)) return 'both';
  if (/\b(debits?|dr|withdrawals?|money out|paid out|pay out|outflow|amount out)\b/.test(t)) return 'out';
  if (/\b(credits?|cr|deposits?|lodge?ments?|money in|paid in|pay in|inflow|amount in)\b/.test(t)) return 'in';
  if (/\b(amount|amt)\b/.test(t)) return 'amount';
  if (/\btype\b/.test(t)) return 'type';
  if (/institution|bank/.test(t)) return 'other';
  if (/benefi|counter ?party|\bto ?\/? ?from\b|\bfrom ?\/? ?to\b|recipient|sender|merchant/.test(t)) return 'who';
  if (/\bref|\bid\b|cheque|chq|check|instrument|session/.test(t)) return 'ref';
  if (/desc|narrat|detail|particular|remark|memo|purpose/.test(t)) return 'detail';
  return 'other';
}
const NUMERIC = ['in', 'out', 'amount', 'both', 'bal'];

// "CREDITVALUE" is two headings printed touching each other
function unstick(w) {
  if (isHeading(w) || !/^[A-Za-z]{7,24}$/.test(w.s)) return [w];
  for (let k = 3; k <= w.s.length - 3; k++) {
    const x = w.x0 + (w.x1 - w.x0) * k / w.s.length, a = { ...w, s: w.s.slice(0, k), x1: x }, b = { ...w, s: w.s.slice(k), x0: x, follows: false };
    if (isHeading(a) && isHeading(b)) return [a, b];
  }
  return [w];
}

// Two headings that ended up in one group, such as "Debit Credit", come apart where each side means something of its own
function apart(words) {
  const role = (ws) => roleOf(ws.map((w) => bare(w.s)).join(' ')), one = { words, x0: Math.min(...words.map((w) => w.x0)), x1: Math.max(...words.map((w) => w.x1)), role: role(words) };
  if (words.some((w) => Math.abs(w.y - words[0].y) > 0.5 * w.h)) return [one];
  for (let k = 1; k < words.length; k++) {
    const a = role(words.slice(0, k)), b = role(words.slice(k));
    if (a !== 'other' && b !== 'other' && a !== b && !/^(amount|amt|after|before|type|no|number|id)$/.test(bare(words[k].s))) return [...apart(words.slice(0, k)), ...apart(words.slice(k))];
  }
  return [one];
}

// The headings on one page, if it has them: a level where nearly every word is a heading, plus wrapped words above or below
function headOf(sheet) {
  let best = null;
  const lines = linesOf(sheet.words).map((l) => ({ ...l, words: l.words.filter(isHeading).length > 1 ? l.words.flatMap(unstick) : l.words }));
  lines.forEach((line, k) => {
    if (line.words.length < 3 || line.words.filter(isHeading).length < 0.8 * line.words.length) return;
    const near = [line];
    for (const step of [-1, 1]) for (let j = k + step, y = line.y; lines[j] && Math.abs(lines[j].y - y) <= 1.75 * line.h && lines[j].words.every(isHeading); j += step) { near.push(lines[j]); y = lines[j].y; }
    // Words side by side on the main level make one heading, then the levels above and below join the heading they sit over
    const groups = [], beside = (o, w) => w.follows && w.piece === o.piece || w.x0 - o.x1 < 0.45 * w.h && w.x0 - o.x1 > -1;
    for (const l of near) {
      const level = [];
      for (const w of l.words) { const g = level.at(-1); if (g && beside(g.at(-1), w)) g.push(w); else level.push([w]); }
      for (const ws of level.flatMap((g) => apart(g).map((c) => c.words))) {
        const x0 = ws[0].x0, x1 = ws.at(-1).x1, over = l === line ? null : groups.map((g) => [Math.min(g.x1, x1) - Math.max(g.x0, x0), g]).sort((a, b) => b[0] - a[0])[0];
        if (over && over[0] > 0.3 * Math.min(x1 - x0, over[1].x1 - over[1].x0)) { const g = over[1]; g.words.push(...ws); g.x0 = Math.min(g.x0, x0); g.x1 = Math.max(g.x1, x1); } else groups.push({ words: [...ws], x0, x1 });
      }
    }
    const cells = groups.map((g) => ({ ...g, role: roleOf(g.words.sort((a, b) => a.y - b.y || a.x0 - b.x0).map((w) => bare(w.s)).join(' ')) })).sort((a, b) => a.x0 - b.x0);
    const has = (...r) => cells.some((c) => r.includes(c.role));
    if (!has('date', 'date2') || !(has('in') && has('out') || has('amount', 'both') || has('bal') && has('in', 'out'))) return;
    const score = new Set(cells.map((c) => c.role)).size + near.length / 10;
    if (!best || score > best.score) best = { score, cells, top: Math.min(...near.map((l) => l.y)), y: Math.max(...near.map((l) => l.y)), h: line.h };
  });
  return best;
}

// Columns for every page. A page with no headings uses the ones before it. Pages laid out alike are measured together.
function layOut(sheets) {
  const heads = sheets.map(headOf), start = heads.findIndex(Boolean);
  if (start < 0) return null;
  let head = heads[start];
  const groups = [];
  const layout = sheets.map((sheet, n) => {
    const own = heads[n];
    if (n < start) return { group: { cells: [], cuts: [] }, from: Infinity, top: Infinity };   // a cover or summary page
    if (own) head = own;
    const from = own ? own.y + 0.6 * own.h : -Infinity;
    let g = groups.find((q) => q.width === sheet.width && q.cells.length === head.cells.length && q.cells.every((c, i) => c.role === head.cells[i].role && Math.abs(c.x0 - head.cells[i].x0) < 2 && Math.abs(c.x1 - head.cells[i].x1) < 2));
    if (!g) groups.push(g = { width: sheet.width, cells: head.cells, words: [] });
    g.words.push(...sheet.words.filter((w) => w.y > from));
    return { group: g, from, top: own ? own.top : -Infinity };
  });
  for (const g of groups) g.cuts = cutsOf(g);
  return layout.map((l) => ({ ...l, cells: l.group.cells, cuts: l.group.cuts }));
}

// Where one column ends and the next begins: the emptiest strip between the middles of two headings
function cutsOf({ cells, words, width }) {
  const cover = new Float64Array(Math.ceil(width) + 2);
  for (const w of words) for (let x = Math.max(0, Math.floor(w.x0)); x < Math.min(width, w.x1); x++) cover[x]++;
  return cells.slice(1).map((b, k) => {
    const a = cells[k], lo = Math.round((a.x0 + a.x1) / 2), hi = Math.max(lo + 1, Math.round((b.x0 + b.x1) / 2));
    let low = Infinity;
    for (let x = lo; x <= hi; x++) low = Math.min(low, cover[x]);
    const strips = [];
    for (let x = lo; x <= hi; x++) if (cover[x] <= low + 0.004 * words.length / cells.length) { const s = strips.at(-1); if (s && s[1] === x - 1) s[1] = x; else strips.push([x, x]); }
    const s = strips.reduce((p, q) => (q[1] - q[0] > p[1] - p[0] ? q : p));
    return (s[0] + s[1] + 1) / 2;
  });
}

// ---------------------------------------------------------------- 4. Rows

const MARKER = /^(?:sub ?|grand )?totals?\b|\b(?:opening|closing) bal|\bbal(?:ance)? ?(?:b|c)\/?f\b|(?:brought|carried) (?:forward|down)|^b\/?f\b|^c\/?f\b/i;
const FOOTER = /\bpage \d+( of \d+)?\b|computer generated|generated (on|by)|disclaimer|customer care|©/i;

function rowsOf(sheet, { cells, cuts, from }, page, bareToo) {
  if (!cells.length) return [];
  const inside = sheet.words.filter((w) => w.y > from);
  const cellOf = (w) => { const mid = (w.x0 + w.x1) / 2; let k = 0; while (k < cuts.length && mid > cuts[k]) k++; return cells[k]; };
  const by = new Map(cells.map((c) => [c, []]));
  for (const w of inside) by.get(cellOf(w)).push(w);

  // A row is a level that holds an amount in one of the money columns
  const rows = [];
  const cash = cells.filter((c) => NUMERIC.includes(c.role)).flatMap((c) => by.get(c).map((w) => ({ ...w, role: c.role, amt: amount(w.s, bareToo) }))).filter((w) => w.amt).sort((a, b) => a.y - b.y);
  for (const w of cash) {
    const last = rows.at(-1);
    const row = last && w.y - last.y <= Math.max(3, 0.45 * w.h) && !last[w.role] ? last : null;
    if (row) row[w.role] = w.amt; else rows.push({ page, y: w.y, h: w.h, [w.role]: w.amt, words: { detail: [], who: [], type: [], other: [] } });
  }
  if (!rows.length) return rows;

  // Dates, some of them wrapped over several levels: "29-Dec-" above "2026", or the time under the date
  const dates = [], col = cells.find((c) => c.role === 'date') || cells.find((c) => c.role === 'date2'), time = cells.find((c) => c.role === 'time');
  const bits = linesOf(by.get(col)).map((l) => ({ y: l.y, h: l.h, s: l.words.map((w) => w.s).join(' ') }));
  for (let i = 0; i < bits.length; i++) {
    let hit = null;
    for (let j = i, a = '', b = ''; j < Math.min(bits.length, i + 5) && (j === i || bits[j].y - bits[j - 1].y <= 2.1 * bits[j].h); j++) {
      a += (a && ' ') + bits[j].s; b += bits[j].s;
      const d = dateIn(a) || dateIn(b);
      if (d) hit = { d, j };
    }
    if (hit) { dates.push({ ...hit.d, top: bits[i].y, end: bits[hit.j].y }); i = hit.j; }
  }
  for (const r of rows) {
    const far = (d) => Math.max(d.top - r.y, r.y - d.end, 0), near = dates.filter((d) => !d.used && far(d) <= Math.max(4, 0.6 * r.h)).sort((a, b) => far(a) - far(b))[0];
    if (near) { near.used = true; r.when = near; }
  }
  if (time) for (const l of linesOf(by.get(time))) { const t = clock(l.words.map((w) => w.s).join(' ')), r = t && nearest(rows, l.y); if (r?.when) r.when.time ||= t; }

  // Words belong to the row they sit with. Between two rows, the widest gap says where one ends and the next begins.
  const spot = { detail: 'detail', who: 'who', type: 'type', both: 'type' };
  const texts = linesOf(cells.filter((c) => !['date', 'date2', 'time', 'ref', ...NUMERIC.filter((r) => r !== 'both')].includes(c.role)).flatMap((c) => by.get(c).map((w) => ({ ...w, to: spot[c.role] || 'other', c })))).filter((l) => !FOOTER.test(l.words.map((w) => w.s).join(' ')));
  const give = (r, l) => { for (const w of l.words) r.words[w.to].push(w); };
  const level = (l) => rows.find((r) => Math.abs(r.y - l.y) <= Math.max(2.5, 0.35 * r.h));
  const loose = texts.filter((l) => { const r = level(l); if (r) give(r, l); return !r; });
  let above = 0, below = 0;
  rows.forEach((r, i) => {
    const next = rows[i + 1]; if (!next) return;
    const mid = loose.filter((l) => l.y > r.y && l.y < next.y);
    if (!mid.length) return;
    const ys = [r.y, ...mid.map((l) => l.y), next.y], gaps = ys.slice(1).map((y, k) => y - ys[k]), most = Math.max(...gaps), rest = gaps.filter((g) => g < most - 0.5);
    const cut = rest.length && most > 1.2 * Math.max(...rest) ? gaps.lastIndexOf(most) : mid.length;
    mid.forEach((l, k) => { give(k < cut ? r : next, l); if (k < cut) below++; else above++; });
  });
  const last = rows.at(-1), step = Math.max(...rows.map((r) => r.h)) * 1.7;
  let y = last.y;
  for (const l of loose.filter((q) => q.y > last.y)) { if (l.y - y > step) break; give(last, l); below++; y = l.y; }
  // Words above the first row are its own if they almost touch it, or if other rows hang both ways. Otherwise they end the last row of the page before.
  const head = loose.filter((l) => l.y < rows[0].y && l.y > from);
  if (head.length) { if (rows[0].y - head.at(-1).y < 0.9 * rows[0].h || above > 0.25 * (above + below)) head.forEach((l) => give(rows[0], l)); else rows[0].before = head; }
  for (const r of rows) for (const k of Object.keys(r.words)) r[k === 'other' ? 'more' : k === 'type' ? 'kind' : k] = phrase(r.words[k]);
  return rows;
}
const nearest = (rows, y) => rows.reduce((p, r) => (Math.abs(r.y - y) < Math.abs(p.y - y) ? r : p));
const phrase = (words) => words.filter((w) => !/^-+$/.test(w.s)).sort((a, b) => a.y - b.y || a.x0 - b.x0).map((w) => w.s).join(' ');

// ---------------------------------------------------------------- 5. Proof

const signed = (a) => (a ? (a.minus || a.mark === 'DR' ? -a.v : a.v) : 0);

// Different ways to read the money columns. The right one is the one whose balances follow from each other.
const WAYS = [
  (r) => (r.in ? r.in.v : 0) - (r.out ? r.out.v : 0),
  (r) => signed(r.in) - signed(r.out),
  (r) => signed(r.in) + signed(r.out),
  (r) => { const a = r.amount || r.both; if (!a) return NaN; const word = `${a.mark} ${r.kind}`; return /\b(DR|debit|out(ward|flow)?|sent)\b/i.test(word) ? -a.v : /\b(CR|credit|in(ward|flow)?|received)\b/i.test(word) ? a.v : NaN; },
  (r) => { const a = r.amount || r.both; return a ? signed(a) : NaN; },
];

function settle(lines, printed) {
  // The end of a row that ran on to the next page
  lines.forEach((r, i) => { if (r.before && i) { const p = lines[i - 1]; p.detail = [p.detail, phrase(r.before.flatMap((l) => l.words.filter((w) => w.to === 'detail')))].filter(Boolean).join(' '); } });
  const marker = (r) => MARKER.test(r.detail) || MARKER.test(r.more) || !r.when && MARKER.test([r.who, r.kind].join(' '));
  const rows = lines.filter((r) => !marker(r) && (r.in || r.out || r.amount || r.both));
  const at = (what) => { const r = lines.find((q) => marker(q) && what.test([q.detail, q.more].join(' ')) && q.bal); return r ? signed(r.bal) : null; };
  const open = at(/open|b\/?f|brought/i) ?? printed.open, close = at(/clos|c\/?f|carried/i) ?? printed.close;
  // A dated line with a balance but no amount is a line that was not fully read
  if (lines.some((r) => r.when && r.bal && !marker(r) && !(r.in || r.out || r.amount || r.both))) return null;
  if (!rows.length) return null;

  // A line with no date of its own takes the one above it
  let date = null;
  for (const r of rows) { if (r.when) date = r.when; else if (date) r.when = { ...date, time: '' }; }
  const dated = rows.filter((r) => r.when);
  if (dated.length < rows.length * 0.98) return null;
  const dmy = dayFirst(dated.map((r) => r.when));
  for (const r of dated) { r.date = iso(r.when, dmy); r.time = r.when.time; }

  const parts = accounts(dated);
  let best = null;
  for (const way of WAYS) {
    const amts = parts[0].map((r) => r2(way(r)));
    if (amts.some((v) => !Number.isFinite(v))) continue;
    const got = prove(parts[0], amts, printed);
    if (got && (!best || got.rank > best.rank)) best = { ...got, amts };
  }
  best ||= fromBalances(parts[0], open);
  if (!best) return null;
  const list = parts[0].map((r, i) => ({ date: r.date, time: r.time || '00:00:00', timed: Boolean(r.time), detail: r.detail || r.more || '', who: r.who || '', amt: best.amts[i], bal: r.bal ? signed(r.bal) : null, page: r.page }));
  if (best.newest) list.reverse();
  const kept = list.filter((r) => r.amt), got = { totalIn: sum(kept, (r) => Math.max(0, r.amt)), totalOut: sum(kept, (r) => Math.max(0, -r.amt)) };
  const kin = best.newest ? [...parts[0]].reverse() : parts[0], amtOf = new Map(parts[0].map((r, i) => [r, best.amts[i]]));
  const began = kin[0].bal ? r2(signed(kin[0].bal) - amtOf.get(kin[0])) : null, ended = kin.at(-1).bal ? signed(kin.at(-1).bal) : null;
  if (best.proof === 'balance' && parts.length === 1 && (open !== null && began !== null && !same(open, began) || close !== null && ended !== null && !same(close, ended))) return null;
  const off = printed.totalIn !== null && printed.totalOut !== null && !(same(got.totalIn, printed.totalIn) && same(got.totalOut, printed.totalOut)) && parts.length === 1;
  return { head: got, rows: kept, proof: best.proof, printed: off ? printed : null, timed: kept.filter((r) => r.timed).length > 0.9 * kept.length, others: parts.length - 1 };
}

// Some files hold a second account, such as savings, after the first. Its dates start again, which is how it is told apart.
function accounts(rows) {
  let up = 0, down = 0;
  rows.forEach((r, i) => { if (i) { if (r.date > rows[i - 1].date) up++; if (r.date < rows[i - 1].date) down++; } });
  const parts = [[]], back = (a, b) => (up >= down ? b.date < a.date : b.date > a.date);
  rows.forEach((r, i) => { if (i && back(rows[i - 1], r) && Math.abs(Date.parse(r.date) - Date.parse(rows[i - 1].date)) > 2 * 864e5 && r.page > parts.at(-1)[0].page && parts.at(-1).length > 4) parts.push([]); parts.at(-1).push(r); });
  return parts;
}

// Balance less everything so far stays the same all the way down if every line was read. A line missed or misread moves it for good.
function prove(rows, amts, printed) {
  let best = null;
  if (rows.length === 1 && rows[0].bal && printed.open !== null && same(printed.open + amts[0], signed(rows[0].bal))) return { rank: 2, newest: false, proof: 'balance' };
  const held = rows.filter((r) => r.bal).length;
  if (held >= 0.9 * rows.length && !(rows[0].bal && rows.at(-1).bal)) return null;         // the first or last line can only be checked by its own balance
  if (held >= Math.max(2, 0.5 * rows.length)) {
    for (const newest of [false, true]) {
      const order = rows.map((r, i) => i); if (newest) order.reverse();
      let run = 0; const base = [];
      for (const i of order) { run = r2(run + amts[i]); if (rows[i].bal) base.push(r2(signed(rows[i].bal) - run)); }
      const agree = base.filter((b) => same(b, base[0])).length / base.length;
      if (same(base[0], base.at(-1)) && agree >= 0.9 && base.length > 1) if (!best || agree > best.rank) best = { rank: agree + 1, newest, proof: 'balance' };
    }
  }
  if (!best && printed.totalIn !== null && printed.totalOut !== null && printed.totalIn + printed.totalOut > 0) {
    const ins = r2(amts.reduce((t, v) => t + Math.max(0, v), 0)), outs = r2(amts.reduce((t, v) => t + Math.max(0, -v), 0));
    if (same(ins, printed.totalIn) && same(outs, printed.totalOut)) best = { rank: 0.5, newest: rows[0].date > rows.at(-1).date, proof: 'totals' };
  }
  return best;
}

// One column of amounts with no plus, minus or word to say which way: the balances say it instead
function fromBalances(rows, open) {
  if (!rows.every((r) => r.bal && (r.amount || r.both)) || rows.length < 3) return null;
  for (const newest of [false, true]) {
    const order = rows.map((r, i) => i), amts = []; if (newest) order.reverse();
    let ok = true;
    order.forEach((i, k) => {
      const v = (rows[i].amount || rows[i].both).v;
      if (!k) { amts[i] = null; return; }
      const step = r2(signed(rows[i].bal) - signed(rows[order[k - 1]].bal));
      if (same(Math.abs(step), v)) amts[i] = step; else ok = false;
    });
    if (!ok) continue;
    const first = order[0], v = (rows[first].amount || rows[first].both).v, left = signed(rows[first].bal);
    const out = /\b(?:to|airtime|data|charges?|levy|fees?|vat|purchase|pos|withdrawal|payment|bill)\b/i, into = /\b(?:from|frm|deposit|credit|salary|interest|reversal)\b/i;
    amts[first] = open !== null && same(Math.abs(left - open), v) ? r2(left - open) : into.test(rows[first].detail) ? v : out.test(rows[first].detail) || left < v ? -v : v;   // nothing comes before it, so the opening balance or its words decide
    return { rank: 1, newest, proof: 'balance', amts };
  }
  return null;
}

// ---------------------------------------------------------------- 6. What else the first page says

// Totals and balances printed outside the table, beside their labels or under them
const LABELS = {
  totalIn: /^(?:total )?(?:credits?|deposits?|lodge?ments?|money in|in ?flow|paid in|pay in|amount in)(?: total| amount)?$/,
  totalOut: /^(?:total )?(?:debits?|withdrawals?|money out|out ?flow|paid out|pay out|amount out)(?: total| amount)?$/,
  open: /^opening bal(?:ance)?$/, close: /^closing bal(?:ance)?$/,
};
function summary(sheets, layout) {
  const out = { totalIn: null, totalOut: null, open: null, close: null };
  sheets.forEach((sheet, n) => {
    if (n && n < sheets.length - 1) return;
    const { top } = layout[n], lines = linesOf(sheet.words.filter((w) => n || w.y < top));
    lines.forEach((l, k) => {
      for (let i = 0; i < l.words.length; i++) for (let j = Math.min(l.words.length, i + 3); j > i; j--) {
        const ws = l.words.slice(i, j), text = ws.map((w) => bare(w.s)).join(' ').trim(), key = Object.keys(LABELS).find((q) => LABELS[q].test(text));
        if (!key || out[key] !== null || ws.some((w, q) => q && w.x0 - ws[q - 1].x1 > 1.2 * w.h && !w.follows)) continue;
        const full = /total|balance/.test(text), next = l.words[j], end = ws.at(-1).x1, start = ws[0].x0;
        if (/^(count|number|no\.?|transactions?)$/i.test(next?.s || '')) break;
        const right = next && amount(next.s) ? next : null;
        const under = lines.slice(k + 1, k + 3).filter((q) => q.y - l.y < 3.2 * l.h).flatMap((q) => q.words).find((w) => amount(w.s) && w.x0 < Math.max(end, start + 40) && w.x1 > start - 3);
        const hit = right || under;
        if (hit && (full || n === 0 && k < lines.length)) { out[key] = signed(amount(hit.s)); i = j - 1; }
        break;
      }
    });
  });
  return out;
}

function holder(sheet) {
  for (const l of linesOf(sheet.words)) {
    const m = l.words.map((w) => w.s).join(' ').match(/\b(?:account|customer|business)?\s*(?:name|holder)\s*:?\s+([A-Za-z][A-Za-z .,'-]{4,60})/i);
    if (m) return m[1].split(/\s+(?:account|currency|address|statement|period|branch|opening|closing|phone|bvn)\b/i)[0].trim();
  }
  return '';
}

const NAMES = [
  ['OPay', /\bopay\b/i], ['Kuda', /\bkuda\b/i], ['Moniepoint', /\bmoniepoint\b/i], ['PalmPay', /\bpalmpay\b/i], ['GTBank', /\bgt ?bank\b|\bguaranty trust\b|\bgtworld\b/i], ['Access Bank', /\baccess ?bank\b|\baccessbankplc\b/i],
  ['Zenith Bank', /\bzenith\b/i], ['UBA', /\bunited bank for africa\b|\buba\b/i], ['First Bank', /\bfirst ?bank\b/i], ['FCMB', /\bfcmb\b|\bfirst city monument\b/i], ['Fidelity Bank', /\bfidelity\b/i], ['Sterling Bank', /\bsterling\b/i],
  ['Stanbic IBTC', /\bstanbic\b/i], ['Wema Bank', /\bwema\b|\balat\b/i], ['Union Bank', /\bunion ?bank\b/i], ['Ecobank', /\becobank\b/i], ['Polaris Bank', /\bpolaris\b/i], ['Keystone Bank', /\bkeystone\b/i], ['Providus Bank', /\bprovidus\b/i],
  ['Jaiz Bank', /\bjaiz\b/i], ['Lotus Bank', /\blotus ?bank\b/i], ['TAJBank', /\btaj ?bank\b/i], ['Unity Bank', /\bunity bank\b/i], ['FairMoney', /\bfairmoney\b/i], ['Carbon', /\bcarbon\b/i], ['VBank', /\bvbank\b|\bvfd\b/i], ['Globus Bank', /\bglobus\b/i],
];
// Only the space around the table is searched, since the entries themselves name plenty of other banks
function bankName(sheets, layout) {
  const text = sheets[0].words.filter((w) => w.y < layout[0].top).map((w) => w.s).join(' ');
  return NAMES.find(([, r]) => r.test(text))?.[0] || '';
}

// ---------------------------------------------------------------- 7. What a line means

const CHARGE = /\b(charges?|levy|stamp ?duty|vat|fees?|commission|cot|maintenance|emtl?|sms alerts?)\b/i;
const OWN = /\bowealth\b|\bauto-?save\b|\bsafe ?box\b|\bspend ?(?:&|and|\+) ?save\b|\b(?:to|from|into) (?:my |your |own )?(?:fixed |target )?(?:savings?|pocket|stash)\b|\b(?:fixed|target|flex) (?:savings?|deposit)\b/i;

export function kindOf({ detail }) {
  if (OWN.test(detail) && !/interest/i.test(detail)) return 'sweep';
  return 'real';
}

export function labelOf({ detail, who }, way) {
  const t = `${detail} ${who}`;
  if (/airtime|\brecharge\b|\bvtu\b/i.test(t)) return ['Airtime top-up', 'airtime'];
  if (/\b(?:mobile )?data\b(?! ?(?:entry|centre|center))/i.test(t)) return ['Data bundle', 'airtime'];
  if (CHARGE.test(detail)) return ['Levies and charges', 'bills'];
  if (/\binterest\b/i.test(detail)) return ['Interest', 'bills'];
  if (/electric|\b(?:ikedc|ekedc|aedc|ibedc|phed|kedco|eedc|bedc|jedc|phcn)\b/i.test(t)) return ['Electricity', 'bills'];
  if (/\b(?:dstv|gotv|startimes|multichoice)\b/i.test(t)) return ['TV subscription', 'bills'];
  if (/\batm\b|\bcash withdrawal\b/i.test(detail)) return ['Cash withdrawal', 'bills'];
  const words = detail.replace(/[A-Z]*\d[\w-]*/g, ' ').replace(/[^A-Za-z&' ]+/g, ' ').replace(/\s+/g, ' ').trim().split(' ').slice(0, 6).join(' ');
  return [words || (way === 'in' ? 'Deposit, sender not named' : 'Payment, not named'), way === 'in' && !words ? 'unnamed' : 'bills'];
}

// The name in a line such as "NIP/GTB/ADA OKAFOR/rent" or "Transfer to TOBI SAMPLE | OPay | 081 | food"
const DULL = /^(?:nip|nibss|neft|rtgs|trf|tnf|trsf|transfer|payment|pymt|pmt|pos|web|purchase|pur|mobile|mob|app|ussd|instant|outward|inward|outflow|inflow|cr|dr|credit|debit|bank|banks?|mfb|microfinance|plc|limited|ltd|to|from|frm|for|of|by|via|the|and|between|customers?|gtworld|fbnmobile|firstmobile|fip|utu|uto|online|internet|banking|ref|reference|no|txn|transaction|local|cash|deposit|withdrawal|send|sent|received|money|being|order|ift|own|account|acct|others?|nigeria|digital|services|reversal|reversed|rvsl|opay|palmpay|kuda|moniepoint|gtb|gtbank|guaranty|trust|access|zenith|uba|united|africa|first|fbn|fcmb|fidelity|sterling|stanbic|ibtc|wema|alat|union|ecobank|polaris|keystone|providus|jaiz|unity|paycom)$/i;
export function partyOf(row, way) {
  const { detail, who } = row;
  if (CHARGE.test(detail) && !who || /airtime|\bdata\b|\brecharge\b/i.test(detail)) return '';
  const tidy = (s) => s.replace(/\b(?:REF|RRN|STAN)\b.*$/i, ' ').replace(/\S*[\d@#*]\S*/g, ' ').replace(/[^A-Za-z&'. -]+/g, ' ').replace(/(^|\s)[-'.]+(?=\s|$)/g, ' ').replace(/\s+/g, ' ').trim();
  const lead = (s) => { const w = s.split(' '); while (w.length && DULL.test(w[0].replace(/\W/g, ''))) w.shift(); while (w.length && DULL.test(w.at(-1).replace(/\W/g, '')) && !/^(?:ltd|limited|plc)$/i.test(w.at(-1))) w.pop(); return w.join(' '); };
  if (who) { const n = lead(tidy(who.split(/[/|]/)[0])) || lead(tidy(who)); if (n.length > 2) return n; }
  const text = detail.replace(/\s+/g, ' ');
  const named = [];
  const side = way === 'in' ? /\b(?:from|frm|b\/o|by order of)[:\s]+(.+?)(?=\s+to[:\s]|$)/i : /\b(?:to|tto)[:\s]+(.+)$/i, m = text.match(side);
  if (m) named.push(...m[1].split(/[/|:;,_]+|\s-+\s?|-(?=[A-Z]{2,}\b.*\d)/));
  named.push(...text.split(/[/|:;,_]+|\s-+\s?|\bfrom\b|\bfrm\b|\bto\b|\bvia\b/i));
  const names = named.map((s) => lead(tidy(s))).filter((s) => s.length > 3 && s.split(' ').filter((w) => /^[A-Za-z'.&-]{2,}$/.test(w)).length >= 2 && s.split(' ').length <= 7);
  return names.find((s) => s === s.toUpperCase()) || names[0] || '';
}
