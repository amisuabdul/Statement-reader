// Reads a PalmPay statement and works everything out in this browser tab.
// Nothing here sends, saves or logs anything.

const DAY = 86400000;
const r2 = (v) => Math.round(v * 100) / 100;
const sum = (rows, f) => r2(rows.reduce((t, r) => t + f(r), 0));
export const addDays = (iso, n) => new Date(Date.parse(iso + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10);
export const daysBetween = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / DAY) + 1;

// ---------------------------------------------------------------- 1. PDF to rows

// PalmPay's page is 595pt wide. Columns, as a share of that width:
const COL = { detail: 0.2, moneyIn: 0.41, moneyOut: 0.61, id: 0.79 };
const WHEN = /^(\d{2})\/(\d{2})\/(\d{4}) (\d{2}):(\d{2}):(\d{2}) ([AP]M)$/;
const AMOUNT = /^[+-]?[\d,]+\.\d{2}$/;
const money = (s) => Number(String(s).replace(/[₦,\s+]/g, ''));

export async function readPdf(bytes, onPage) {
  const pdfjs = await import('./vendor/pdf.min.js');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('./vendor/pdf.worker.min.js', import.meta.url).href;
  const task = pdfjs.getDocument({ verbosity: 0, data: bytes, isEvalSupported: false, disableFontFace: true, useSystemFonts: false });
  let doc;
  try { doc = await task.promise; } catch (e) {
    throw { code: e?.name === 'PasswordException' ? 'locked' : 'not-pdf' };
  }
  try {
    const pages = doc.numPages, found = new Array(pages);
    let head = null, next = 1, done = 0;
    const readOne = async () => {
      while (next <= pages) {
        const n = next++;
        const page = await doc.getPage(n), view = page.getViewport({ scale: 1 });
        const items = (await page.getTextContent()).items.filter((i) => i.str && i.str.trim())
          .map((i) => ({ x: i.transform[4] / view.width, y: view.height - i.transform[5], s: i.str.trim() }));
        if (n === 1) {
          head = readHead(items);
          if (!head) throw { code: 'not-palmpay' };
        }
        found[n - 1] = readRows(items, n);
        page.cleanup();
        onPage?.(++done, pages);
      }
    };
    await readOne();
    const rows = found.flat();
    if (!rows.length) throw { code: 'empty' };
    return { head: { ...head, pages }, rows: rows.reverse() };   // the statement is newest first
  } finally { task.destroy(); }
}

function readHead(items) {
  const beside = (label) => {
    const at = items.find((i) => i.s === label);
    if (!at) return '';
    return items.filter((i) => i !== at && i.x > at.x && i.x < (at.x < 0.5 ? 0.55 : 1) && Math.abs(i.y - at.y) < 7)
      .sort((a, b) => a.y - b.y || a.x - b.x).map((i) => i.s).join(' ');
  };
  const totalIn = beside('Total Money In'), totalOut = beside('Total Money Out');
  if (!totalIn || !totalOut || !items.some((i) => i.s === 'Transaction ID')) return null;
  return { holder: beside('Name'), totalIn: money(totalIn), totalOut: money(totalOut) };
}

function readRows(items, page) {
  const out = [];
  for (const a of items) {
    const m = a.x < 0.1 && a.s.match(WHEN);
    if (!m) continue;
    const near = items.filter((i) => Math.abs(i.y - a.y) < 12.4);
    const text = (from, to) => near.filter((i) => i.x >= from && i.x < to).sort((p, q) => p.y - q.y || p.x - q.x).map((i) => i.s).join(' ');
    const cell = near.find((i) => i.x >= COL.moneyIn && i.x < COL.id && AMOUNT.test(i.s));
    let amt = cell ? money(cell.s) : 0;
    if (cell && amt > 0 && !/^[+-]/.test(cell.s) && cell.x >= COL.moneyOut) amt = -amt;
    const hour = (Number(m[4]) % 12) + (m[7] === 'PM' ? 12 : 0);
    out.push({ date: `${m[3]}-${m[1]}-${m[2]}`, time: `${String(hour).padStart(2, '0')}:${m[5]}:${m[6]}`, detail: text(COL.detail, COL.moneyIn), amt, page });
  }
  return out;
}

// ---------------------------------------------------------------- 2. Names

const TRADE = /\b(LTD|LIMITED|PLC|COMPANY|VENTURES?|ENTERPRISES?|STORES?|SHOP|MART|SUPERMARKET|PHARMACY|HOSPITAL|CLINIC|SCHOOL|COLLEGE|UNIVERSITY|FOODS?|BAKERY|CAKES|RESTAURANT|KITCHEN|YUMS|HOTEL|TELECOMS?|OIL|GAS|FILLING|MOTORS|RIDE|TRANSPORT|LOGISTICS|SERVICES?|GLOBAL|HUB|TECHNOLOG(Y|IES)|FASHION|BOUTIQUE|SALON|BEAUTY|GLAMOURS|APPLIANCES|FOUNDATION|ASSOCIAT?I?TION|CHURCH|MOSQUE|CHECKOUT|PAYSTACK|FLUTTERWAVE|MONNIFY|SQUAD|CARDTONIC|CONCEPT|AGRICULTUR\w*|PRINT\w*|POS)\b/;
const SMALL = new Set(['and', 'of', 'the', 'for']);
const nice = (s) => s.toLowerCase().replace(/[a-z0-9']+/g, (w, i) => SMALL.has(w) && i ? w : /^(ltd|nig|plc)$/.test(w) ? w[0].toUpperCase() + w.slice(1) : /^[^aeiouy]{2,3}$/.test(w) ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1));
const tokens = (s) => [...new Set(s.toUpperCase().split(/[^A-Z0-9']+/).filter((w) => w.length > 1))];

// "ADA OKAFOR" and "OKAFOR ADA GRACE" are one person: the same words, or some of them, with at least two shared
function mergeNames(counts) {
  const all = [...counts.keys()].map((raw) => ({ raw, t: tokens(raw), n: counts.get(raw) })).sort((a, b) => b.t.length - a.t.length || b.n - a.n);
  const groups = [];
  for (const one of all) {
    const fits = one.t.length < 2 ? [] : groups.filter((g) => one.t.every((w) => g.words.has(w)));
    if (fits.length === 1) fits[0].names.push(one);
    else groups.push({ words: new Set(one.t), names: [one] });
  }
  const to = new Map();
  for (const g of groups) {
    const best = g.names.reduce((a, b) => (b.n > a.n ? b : a));
    const clean = best.raw.replace(/\s*-\s*$/, '').replace(/^(.{6,}?)\s+-\s+\1.*$/, '$1');
    for (const one of g.names) to.set(one.raw, nice(clean));
  }
  return to;
}

// ---------------------------------------------------------------- 3. Sorting each line

const partyOf = (detail) => {
  const m = detail.match(/^(Send to|Received from)\s+(.*)$/i);
  return m ? m[2].replace(/^POS Transfer\s*-?\s*/i, '').replace(/\s+/g, ' ').trim() : '';
};
function kindOf(detail) {
  if (/^(Send to|Received from)\b/i.test(detail)) return 'real';
  if (/Interest\b|^CashBox .*(Reward|Bonus)/i.test(detail)) return 'earned';
  if (/^CashBox\b/i.test(detail)) return 'sweep';
  if (/^Spend ?& ?Save\b/i.test(detail)) return 'spendsave';
  if (/\bSavings?\b|^Mutual Funds?\b|^Fund\b/i.test(detail)) return 'lock';
  return 'real';
}
function labelOf(detail, way) {
  if (/airtime/i.test(detail)) return ['Airtime top-up', 'airtime'];
  if (/\bdata\b/i.test(detail)) return ['Data bundle', 'airtime'];
  if (/levy|stamp duty|charge|\bfee\b|\bvat\b/i.test(detail)) return ['Levies and charges', 'bills'];
  if (way === 'in' && /interbank/i.test(detail)) return ['Bank transfer, sender not named', 'unnamed'];
  return [detail.replace(/\s+/g, ' ') || 'Not named', 'bills'];
}

export function analyse({ head, rows }) {
  const counts = new Map();
  for (const r of rows) { const p = partyOf(r.detail); if (p) counts.set(p, (counts.get(p) || 0) + 1); }
  const names = mergeNames(counts), holder = tokens(head.holder || '');
  const list = rows.map((r, i) => {
    const kind = kindOf(r.detail), way = r.amt > 0 ? 'in' : 'out', raw = partyOf(r.detail);
    const at = Date.parse(`${r.date}T${r.time}Z`);
    let name = '', group = '';
    if (kind === 'real') {
      if (raw) {
        name = names.get(raw);
        const t = tokens(raw);
        group = holder.length > 1 && t.length > 1 && t.every((w) => holder.includes(w)) ? 'own' : TRADE.test(raw.toUpperCase()) ? 'shop' : 'person';
        if (group === 'own') name = 'Own account elsewhere';
      } else [name, group] = labelOf(r.detail, way);
    }
    return { ...r, i, at, kind, way, name, group, back: false };
  });

  // Payments that look sent twice or more: same name, same amount, within ten minutes
  const sets = [];
  const pays = list.filter((r) => r.kind === 'real' && r.amt < 0 && (r.group === 'person' || r.group === 'shop'));
  pays.forEach((p, k) => {
    const last = sets.find((s) => s.at(-1).name === p.name && s.at(-1).amt === p.amt && p.at - s.at(-1).at <= 600000 && p.at >= s.at(-1).at);
    if (last) last.push(p); else sets.push([p]);
  });
  const repeats = sets.filter((s) => s.length > 1), inSet = new Map(repeats.flatMap((s) => s.map((p) => [p, s])));
  // PalmPay sets money aside right after a payment that worked, before the next one
  const savedAfter = (p) => {
    for (const n of list.slice(p.i + 1, p.i + 6)) {
      if (n.kind === 'real' && n.group !== 'bills' || n.at - p.at > 90000) return false;
      if (n.kind === 'spendsave' && n.amt < 0) return n.amt / p.amt > 0.04 && n.amt / p.amt < 0.6;
    }
    return false;
  };

  // Walk the balance. The statement prints none, so start at zero and raise the start only when nothing else explains a dip.
  let open = 0, now = 0, calm = 0;
  const lift = [];
  for (const r of list) {
    if (r.kind === 'sweep') { r.free = now; continue; }                       // CashBox money is still spendable
    const set = (inSet.get(r) || []).filter((p) => Math.abs(p.at - r.at) <= 180000);
    if (set.length > 1) {
      const proof = set.some(savedAfter) && !savedAfter(r) && now + r.amt >= -0.2 * r.amt;   // the others triggered Spend & Save, this one didn't
      const short = calm >= 30 && now + r.amt < -0.005;                                      // there wasn't enough money for it
      if ((proof || short) && set.filter((p) => !p.back).length > 1) r.back = true;
    }
    if (!r.back) now = r2(now + r.amt);
    if (now < -0.005) { open = r2(open - now); lift.push([r.i, -now]); now = 0; calm = 0; } else calm++;
    r.free = now;
  }
  let raise = 0; const later = lift.reverse();
  for (let i = list.length - 1, k = 0; i >= 0; i--) { list[i].free = r2(list[i].free + raise); while (k < later.length && later[k][0] === i) raise = r2(raise + later[k++][1]); }

  // Savings still held, by product
  let ss = 0, held = [];
  for (const r of list) {
    if (r.kind === 'spendsave') ss = Math.max(0, r2(ss - r.amt));
    if (r.kind === 'lock') {
      const pot = r.detail.match(/Fixed|Target|Fund/i)?.[0].toLowerCase() || 'other';
      if (r.amt < 0) held.push({ pot, amt: -r.amt, on: r.date });
      else {
        const same = held.filter((h) => h.pot === pot), hit = same.find((h) => Math.abs(h.amt - r.amt) <= 0.03 * h.amt);
        if (hit) { r.cost = r2(hit.amt - r.amt); r.put = hit.amt; held = held.filter((h) => h !== hit); }
        else held = held.filter((h) => h.pot !== pot);
      }
    }
    r.held = r2(ss + held.reduce((t, h) => t + h.amt, 0));
  }

  const entries = list.filter((r) => r.kind === 'real' && !r.back && r.amt).map((r, id) => ({ id, date: r.date, time: r.time.slice(0, 5), at: r.at, name: r.name, group: r.group, way: r.way, amount: r2(Math.abs(r.amt)), page: r.page }));
  const first = list[0].date, last = list.reduce((m, r) => (r.date > m ? r.date : m), first);
  const perDay = new Map();
  for (let d = first; d <= last; d = addDays(d, 1)) perDay.set(d, { date: d, ssIn: 0, ssOut: 0, sweep: 0, locked: 0, refunded: 0, free: null, left: null });
  for (const r of list) {
    const d = perDay.get(r.date);
    if (!d) continue;
    if (r.kind === 'spendsave') { if (r.amt < 0) d.ssIn = r2(d.ssIn - r.amt); else d.ssOut = r2(d.ssOut + r.amt); }
    if (r.kind === 'sweep' && r.amt < 0) d.sweep = r2(d.sweep - r.amt);
    if (r.kind === 'lock' && r.amt < 0) d.locked = r2(d.locked - r.amt);
    if (r.back) d.refunded = r2(d.refunded - r.amt);
    d.free = r.free; d.left = r2(r.free + r.held);
  }
  const days = [...perDay.values()];
  days.forEach((d, i) => { if (d.free === null) { d.free = i ? days[i - 1].free : 0; d.left = i ? days[i - 1].left : 0; } });

  // How long money stays: spend the oldest deposit first
  const stay = [], queue = [];
  for (const e of entries) {
    if (e.way === 'in') { queue.push({ at: e.at, date: e.date, n: e.amount }); continue; }
    let need = e.amount;
    while (need > 0.001 && queue.length) {
      const q = queue[0], take = Math.min(q.n, need);
      stay.push({ date: q.date, h: Math.max(0, (e.at - q.at) / 3600000), n: take });
      q.n -= take; need -= take;
      if (q.n < 0.001) queue.shift();
    }
  }

  const times = new Map();
  for (const e of entries) if (e.way === 'out') times.set(e.name, (times.get(e.name) || 0) + 1);
  const model = { head, first, last, entries, days, stay, times, open, lines: list.length,
    ties: Math.abs(sum(rows.filter((r) => r.amt > 0), (r) => r.amt) - head.totalIn) < 0.01 && Math.abs(-sum(rows.filter((r) => r.amt < 0), (r) => r.amt) - head.totalOut) < 0.01 };
  model.flags = flagsOf(list, repeats, entries, times);
  return model;
}

// ---------------------------------------------------------------- 4. Things worth checking

const naira = (v) => (v < 0 ? '−₦' : '₦') + Math.round(Math.abs(v)).toLocaleString('en-NG');
const span = (ms) => { const s = Math.round(ms / 1000); return s < 100 ? `${s} seconds` : s < 5400 ? `${Math.round(s / 60)} minutes` : `${Math.round(s / 3600)} hours`; };
const COUNT = ['no', 'once', 'twice', 'three times', 'four times', 'five times', 'six times'];
const many = (n) => COUNT[n] || `${n} times`;

function flagsOf(list, repeats, entries, times) {
  const out = [];
  for (const s of repeats) {
    const back = s.filter((p) => p.back).length, amt = -s[0].amt, took = span(s.at(-1).at - s[0].at);
    if (back) out.push({ kind: 'refund', date: s[0].date, amount: back * amt, title: `${naira(amt)} to ${s[0].name}, sent ${many(s.length)} in ${took}`, names: [s[0].name],
      text: `${s.length - back === 1 ? 'Only one seems' : `Only ${s.length - back} seem`} to have gone through. ${back === 1 ? 'The other looks' : 'The others look'} refunded, though the statement shows no refund, so ${back === 1 ? 'it is' : 'they are'} left out of the totals here.` });
    else if (amt >= 500) out.push({ kind: 'twice', date: s[0].date, amount: amt, title: `${naira(amt)} to ${s[0].name}, paid ${many(s.length)} in ${took}`, names: [s[0].name], text: `${s.length === 2 ? 'Both' : 'All of them'} went through. Check that each one was meant.` });
  }
  const big = entries.filter((e) => e.amount >= 10000 && (e.group === 'person' || e.group === 'shop')), used = new Set();
  big.forEach((a, k) => {
    for (const b of big.slice(k + 1)) {
      if (b.at - a.at > DAY) break;
      if (used.has(a) || used.has(b) || a.name !== b.name || a.way === b.way || Math.min(a.amount, b.amount) / Math.max(a.amount, b.amount) < 0.8) continue;
      used.add(a); used.add(b);
      out.push({ kind: 'round', date: a.date, amount: Math.min(a.amount, b.amount), names: [a.name], title: a.way === 'in' ? `${naira(a.amount)} came from ${a.name}, and ${naira(b.amount)} went back` : `${naira(a.amount)} went to ${a.name}, and ${naira(b.amount)} came back`,
        text: `It turned round in ${span(b.at - a.at)}. It makes both money in and paid out look bigger for these dates.` });
    }
  });
  for (const r of list) if (r.kind === 'lock' && r.cost > 0.5) out.push({ kind: 'early', date: r.date, amount: r.cost, names: [], title: `${r.detail.match(/Fixed|Target/i)?.[0] || ''} savings opened early`.trim(), text: `${naira(r.put)} went in and ${naira(r.put - r.cost)} came back, so it cost ${naira(r.cost)}.` });
  for (const e of entries) if (e.way === 'out' && e.amount >= 10000 && (e.group === 'person' || e.group === 'shop') && times.get(e.name) <= 2) out.push({ kind: 'oneoff', date: e.date, amount: e.amount, name: e.name, names: [e.name], page: e.page });
  return out;
}

// ---------------------------------------------------------------- 5. One set of dates

export function look(model, from, to) {
  const inside = (d) => d.date >= from && d.date <= to;
  const entries = model.entries.filter(inside), days = model.days.filter(inside), n = days.length || 1;
  const got = entries.filter((e) => e.way === 'in'), paid = entries.filter((e) => e.way === 'out');
  const air = paid.filter((e) => e.group === 'airtime'), out = sum(paid, (e) => e.amount);
  const rank = (rows) => {
    const by = new Map();
    for (const e of rows) { const k = e.group === 'airtime' ? 'Airtime and data' : e.name, r = by.get(k) || { name: k, group: e.group, amount: 0, times: 0 }; r.amount = r2(r.amount + e.amount); r.times++; by.set(k, r); }
    return [...by.values()].sort((a, b) => b.amount - a.amount);
  };
  const stay = model.stay.filter(inside).sort((a, b) => a.h - b.h), all = stay.reduce((t, s) => t + s.n, 0);
  let run = 0, half = null;
  for (const s of stay) { run += s.n; if (run >= all / 2) { half = s.h; break; } }
  const unit = n <= 31 ? 'day' : n <= 183 ? 'week' : 'month', bars = [], byDate = new Map();
  days.forEach((d, i) => {
    const key = unit === 'day' ? d.date : unit === 'week' ? Math.floor(i / 7) : d.date.slice(0, 7);
    if (!bars.length || bars.at(-1).key !== key) bars.push({ key, unit, start: d.date, end: d.date, moneyIn: 0, paidOut: 0, left: 0 });
    const b = bars.at(-1); b.end = d.date; b.left = d.left; byDate.set(d.date, b);
  });
  for (const e of entries) { const b = byDate.get(e.date); if (e.way === 'in') b.moneyIn = r2(b.moneyIn + e.amount); else b.paidOut = r2(b.paidOut + e.amount); }
  return {
    from, to, unit, bars, entries, days: n,
    moneyIn: sum(got, (e) => e.amount), deposits: got.length, paidOut: out, payments: paid.length, perDay: out / n, left: days.at(-1)?.left || 0,
    airtime: sum(air, (e) => e.amount), airtimeTimes: air.length, ssIn: sum(days, (d) => d.ssIn), ssOut: sum(days, (d) => d.ssOut),
    sweep: sum(days, (d) => d.sweep), locked: sum(days, (d) => d.locked), refunded: sum(days, (d) => d.refunded),
    unnamed: sum(got.filter((e) => e.group === 'unnamed'), (e) => e.amount),
    paidTo: rank(paid), paidBy: rank(got), half, low: days.filter((d) => d.free < 1000).length / n,
    flags: model.flags.filter(inside),
  };
}

const MONTH = (m, year = true) => new Date(m + '-01T00:00:00Z').toLocaleDateString('en-GB', { month: 'long', ...(year ? { year: 'numeric' } : {}), timeZone: 'UTC' });
export const dayText = (iso, long) => new Date(iso + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: long ? 'long' : 'short', year: 'numeric', timeZone: 'UTC' });
const pct = (v) => Math.round(v * 100) + '%';
const plural = (n, one, more = one + 's') => `${n.toLocaleString('en-NG')} ${n === 1 ? one : more}`;

// The plain-word explanations. Each is worked out from the figures, with no AI.
export function explain(model, v) {
  const out = [], put = (title, text) => out.push({ title, text });
  if (!v.payments && !v.deposits) return [{ title: 'Nothing here', text: 'The statement has no payments or deposits in these dates.' }];
  const byMonth = new Map();
  model.days.filter((d) => d.date >= v.from && d.date <= v.to).forEach((d) => { const k = d.date.slice(0, 7); byMonth.set(k, (byMonth.get(k) || 0) + 1); });
  const full = [...byMonth].filter(([, n]) => n >= 25).map(([m]) => m), paidIn = (m) => sum(v.entries.filter((e) => e.way === 'out' && e.date.startsWith(m)), (e) => e.amount);
  if (full.length >= 4) {
    const k = Math.min(6, Math.floor(full.length / 2)), now = full.slice(-k), yearAgo = now.map((m) => `${m.slice(0, 4) - 1}${m.slice(4)}`);
    const sameMonths = yearAgo.every((m) => full.includes(m)), then = sameMonths ? yearAgo : full.slice(-2 * k, -k);
    const a = now.reduce((t, m) => t + paidIn(m), 0) / k, b = then.reduce((t, m) => t + paidIn(m), 0) / k, r = b ? a / b : 0;
    const word = r >= 1.8 && r < 2.25 ? 'Payments have doubled' : r > 1.1 ? 'Payments have gone up' : r < 0.9 ? 'Payments have come down' : 'Payments are steady';
    if (b) put(word, `They averaged ${naira(a)} a month from ${MONTH(now[0], now[0].slice(0, 4) !== now.at(-1).slice(0, 4))} to ${MONTH(now.at(-1))}, against ${naira(b)} in ${sameMonths ? 'the same months a year earlier' : `the ${k} months before`}.`);
  } else {
    const back = addDays(v.from, -v.days);
    if (back >= model.first) {
      const was = look(model, back, addDays(v.from, -1)), d = was.paidOut ? v.paidOut / was.paidOut - 1 : null;
      if (d !== null) put(Math.abs(d) < 0.05 ? 'About the same as before' : d > 0 ? 'More than before' : 'Less than before', `You paid out ${naira(v.paidOut)} in ${v.days === 1 ? 'this one day' : `these ${v.days} days`}, against ${naira(was.paidOut)} in the ${v.days === 1 ? 'day' : `${v.days} days`} before.`);
    }
  }
  const printed = r2(v.paidOut + v.sweep + v.ssIn + v.locked + v.refunded), top = v.paidTo[0];
  if (printed > v.paidOut * 1.1) put('PalmPay’s own total looks bigger', `It counts ${naira(printed)} as money out for these dates. ${naira(printed - v.paidOut)} of that only moved into the account’s own savings${v.refunded ? ' or was refunded' : ''}.`);
  if (top) {
    const five = v.paidTo.slice(0, 5).reduce((t, r) => t + r.amount, 0);
    put('Where most of it went', `${top.name} got the most: ${naira(top.amount)} over ${plural(top.times, 'payment')}.${v.paidTo.length > 7 ? ` The top five took ${pct(five / v.paidOut)}, and the rest is spread over ${plural(v.paidTo.length - 5, 'other name')}.` : ''}`);
  }
  if (v.airtimeTimes && top?.name !== 'Airtime and data') put('Airtime and data', `${naira(v.airtime)} over ${plural(v.airtimeTimes, 'top-up')}, which is ${pct(v.airtime / v.paidOut)} of everything paid out.`);
  if (v.ssIn > 0) put(v.ssOut >= 0.9 * v.ssIn ? 'Spend & Save isn’t building up' : 'Spend & Save', `${naira(v.ssIn)} went in and ${naira(v.ssOut)} came back out.`);
  if (v.half !== null && v.deposits > 2) put('How long money stays', `Half of what came in was spent within ${v.half < 1 ? 'an hour' : v.half < 48 ? plural(Math.round(v.half), 'hour') : plural(Math.round(v.half / 24), 'day')}.${v.low > 0.2 && v.days > 6 ? ` On ${pct(v.low)} of days, under ₦1,000 was left to spend at midnight.` : ''}`);
  if (v.unnamed > 0) put('Deposits with no name', `${naira(v.unnamed)} came in marked only “Interbank transfer”, so the statement doesn’t say who sent it. That is ${pct(v.unnamed / v.moneyIn)} of money in.`);
  return out;
}

// What makes up PalmPay's own "money out" for these dates
export const pockets = (v) => [
  { name: 'Paid out', amount: v.paidOut, text: 'Went to other people, shops, airtime and charges', real: true },
  { name: 'CashBox auto-saves', amount: v.sweep, text: 'Deposits swept into CashBox, then spent from there' },
  { name: 'Spend & Save', amount: v.ssIn, text: 'A slice of each payment, set aside' },
  { name: 'Fixed, target and fund savings', amount: v.locked, text: 'Locked for a while, then paid back' },
  { name: 'Refunded transfers', amount: v.refunded, text: 'Failed payments the statement still counts' },
].filter((p) => p.amount > 0);

// ---------------------------------------------------------------- 6. Quick answers

const when = (from, to) => from === to ? dayText(from) : `${dayText(from)} to ${dayText(to)}`;
const share = (a, b) => b ? pct(a / b) : '0%';

// Each answer is one or two sentences and up to seven lines: { text, rows: [{ name, amount, note, sign }] }
export const ANSWERS = [
  ['What changed from before?', (model, v) => {
    // The same number of days just before, or the last stretch of these dates against the one before it
    const whole = addDays(v.from, -v.days) >= model.first, n = whole ? v.days : Math.min(30, Math.floor(v.days / 2));
    if (n < 1) return { text: 'There are no earlier dates in this statement to compare with.', rows: [] };
    const now = look(model, addDays(v.to, 1 - n), v.to), was = look(model, addDays(now.from, -n), addDays(now.from, -1)), more = now.paidOut - was.paidOut;
    const names = new Map([...was.paidTo.map((r) => [r.name, [0, r.amount]])]);
    for (const r of now.paidTo) names.set(r.name, [r.amount, names.get(r.name)?.[1] || 0]);
    const rows = [...names].map(([name, [a, b]]) => ({ name, amount: r2(a - b), sign: true, note: `${naira(a)} now, ${naira(b)} before` })).filter((r) => r.amount).sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount)).slice(0, 7);
    return { text: `From ${when(now.from, now.to)} you paid out ${naira(now.paidOut)}. ${Math.abs(more) < 1 ? 'That is the same as' : `That is ${naira(Math.abs(more))} ${more > 0 ? 'more' : 'less'} than`} in the ${n === 1 ? 'day' : `${n} days`} before, when it was ${naira(was.paidOut)}.${rows.length ? ' These names moved the most.' : ''}`, rows };
  }],
  ['Which small payments add up?', (model, v) => {
    const small = v.entries.filter((e) => e.way === 'out' && e.amount <= 1000), total = sum(small, (e) => e.amount), by = new Map();
    if (!small.length) return { text: 'There are no payments of ₦1,000 or less in these dates.', rows: [] };
    for (const e of small) { const r = by.get(e.name) || { name: e.name, amount: 0, n: 0 }; r.amount = r2(r.amount + e.amount); r.n++; by.set(e.name, r); }
    return { text: `${plural(small.length, 'payment')} of ₦1,000 or less ${small.length === 1 ? 'comes' : 'add up'} to ${naira(total)}. That is ${share(small.length, v.payments)} of your payments and ${share(total, v.paidOut)} of the money.`,
      rows: [...by.values()].sort((a, b) => b.amount - a.amount).slice(0, 7).map((r) => ({ ...r, note: `${plural(r.n, 'payment')}, about ${naira(r.amount / r.n)} each` })) };
  }],
  ['Who do I pay every month?', (model, v) => {
    const months = new Set(model.days.filter((d) => d.date >= v.from && d.date <= v.to).map((d) => d.date.slice(0, 7))).size, by = new Map();
    if (months < 3) return { text: 'Pick at least three months of dates to see who you pay regularly.', rows: [] };
    for (const e of v.entries) if (e.way === 'out') { const k = e.group === 'airtime' ? 'Airtime and data' : e.name, r = by.get(k) || { name: k, amount: 0, in: new Set() }; r.amount = r2(r.amount + e.amount); r.in.add(e.date.slice(0, 7)); by.set(k, r); }
    const steady = [...by.values()].filter((r) => r.in.size >= Math.max(3, months / 2)), total = sum(steady, (r) => r.amount);
    if (!steady.length) return { text: 'Nobody was paid in at least half of these months.', rows: [] };
    return { text: `You paid ${plural(steady.length, 'name')} in at least half of the ${months} months. Together that is ${naira(total)}, or ${share(total, v.paidOut)} of everything paid out. The figures below are for an average month they were paid in.`,
      rows: steady.map((r) => ({ name: r.name, amount: r.amount / r.in.size, note: `Paid in ${r.in.size} of ${months} months, ${naira(r.amount)} in all` })).sort((a, b) => b.amount - a.amount).slice(0, 7) };
  }],
  ['When do I spend the most?', (model, v) => {
    const NAMES = ['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays'], days = NAMES.map((name) => ({ name, total: 0, n: 0, days: 0 })), of = (iso) => new Date(iso + 'T00:00:00Z').getUTCDay();
    const PARTS = [['in the morning', 5, 12], ['in the afternoon', 12, 17], ['in the evening', 17, 21], ['at night', 21, 29]], paid = v.entries.filter((e) => e.way === 'out');
    if (!paid.length) return { text: 'Nothing was paid out in these dates.', rows: [] };
    for (const d of model.days) if (d.date >= v.from && d.date <= v.to) days[of(d.date)].days++;
    for (const e of paid) { const d = days[of(e.date)]; d.total += e.amount; d.n++; }
    const rows = [1, 2, 3, 4, 5, 6, 0].map((i) => days[i]).filter((d) => d.days).map((d) => ({ name: d.name, amount: d.total / d.days, note: `${plural(d.n, 'payment')} over ${plural(d.days, 'day')}` })), top = [...rows].sort((a, b) => b.amount - a.amount)[0];
    const parts = PARTS.map(([name, a, b]) => [name, paid.filter((e) => { const h = Number(e.time.slice(0, 2)), t = h < 5 ? h + 24 : h; return t >= a && t < b; }).length]).sort((a, b) => b[1] - a[1])[0];
    return { text: `${top.name} cost the most, about ${naira(top.amount)} each. More payments are made ${parts[0]} than at any other time: ${share(parts[1], paid.length)} of them.`, rows };
  }],
  ['What were my biggest days?', (model, v) => {
    const by = new Map();
    for (const e of v.entries) if (e.way === 'out') { const d = by.get(e.date) || { date: e.date, amount: 0, top: e }; d.amount = r2(d.amount + e.amount); if (e.amount > d.top.amount) d.top = e; by.set(e.date, d); }
    const top = [...by.values()].sort((a, b) => b.amount - a.amount).slice(0, 5), total = sum(top, (d) => d.amount);
    if (!top.length) return { text: 'Nothing was paid out in these dates.', rows: [] };
    return { text: top.length === 1 ? `Everything was paid out on ${dayText(top[0].date)}.` : `Your ${COUNT_WORD[top.length]} biggest days took ${naira(total)}, which is ${share(total, v.paidOut)} of everything paid out in these dates.`,
      rows: top.map((d) => ({ name: dayText(d.date), amount: d.amount, note: `Largest: ${naira(d.top.amount)} to ${d.top.name}` })) };
  }],
];
const COUNT_WORD = ['', 'one', 'two', 'three', 'four', 'five'];
