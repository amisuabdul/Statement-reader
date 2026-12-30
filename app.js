// The page itself: opening a file, the date filter, drawing, search and saving.
import { readPdf } from './read.js';
import { analyse, look, explain, pockets, ANSWERS, dayText, addDays } from './statement.js';
import { sampleStatement } from './sample.js';

const $ = (id) => document.getElementById(id);
const N = (v) => (v < 0 ? '−₦' : '₦') + Math.round(Math.abs(v)).toLocaleString('en-NG');
const count = (n, one, more = one + 's') => `${n.toLocaleString('en-NG')} ${n === 1 ? one : more}`;
const el = (tag, cls, ...kids) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...kids.filter((k) => k !== null)); return e; };
const tr = (...cells) => el('tr', '', ...cells.map((c) => el('td', c[1] || '', c[0])));

// Everything lives in these variables and nowhere else. A reload or Clear wipes it, on purpose.
let model, view, isSample = true, q = '', kind = 'names', shown = 12, asked = 0;

// ---- Opening a file
const SAMPLE = 'You’re looking at a made-up sample. Open your own bank statement (PDF) to see yours. It’s read on this device and never uploaded.';
const say = (text, bad) => { $('status').textContent = text; $('status').className = bad ? 'bad' : ''; };
const WHY = {
  'locked': 'That PDF is locked. Type its password to open it. The password stays on this device too.',
  'wrong-password': 'That password didn’t open it. Banks often use part of your account number, phone number or date of birth. Check the message the statement came with.',
  'not-pdf': 'That file isn’t a PDF this page can read. Download the statement from your bank again and try once more.',
  'scan': 'That PDF is a picture of a statement, so there’s no text in it to read. Download the statement from your bank’s app instead of scanning it.',
  'empty': 'No transactions were found in that PDF. Pick a longer period in your bank’s app and download it again.',
};
// What proves the figures: PalmPay prints totals, most banks print a balance on every line
const PROOF = (m, bank) => m.printed ? 'Every balance follows from the one before, but the totals printed on it are different, so treat the figures as a guide.'
  : m.proof === 'balance' ? 'Every balance on it checks out.' : m.proof === 'totals' ? `They add up to the totals ${bank || 'the bank'} printed.` : `They don’t add up to the totals ${bank || 'the bank'} printed, so some may be missing. Treat the figures as a guide.`;
let locked = null, strange = null, copy = null;                                             // a file waiting for its password, and pages of a bank this app can't read yet
async function open(file, password) {
  if (!file) return;
  forget(); $('bar').hidden = false; $('bar').value = 0; say('Opening the PDF…');
  try {
    const raw = await readPdf(new Uint8Array(await file.arrayBuffer()), { password, onPage: (n, all) => { $('bar').value = n / all; say(`Reading page ${n} of ${all}…`); } });
    use(analyse(raw), false);
    const { name } = model.bank;
    say(`${count(model.lines, 'entry', 'entries')} read from ${count(raw.head.pages, 'page')}${model.bank.id !== 'palmpay' && name ? ` of your ${name} statement` : ''}. ${PROOF(model, name)}${model.others ? ' The file holds another account as well. Only the first is shown.' : ''}`, !model.proof || model.printed);
  } catch (e) {
    if (e?.code === 'locked' || e?.code === 'wrong-password') { locked = file; $('lock').hidden = false; }
    if (e?.code === 'new-bank') { strange = e.pages; $('new-bank').hidden = $('clear').hidden = false; $('main').hidden = true; $('new-title').textContent = e.bank ? `${e.bank} isn’t here yet` : 'This bank isn’t here yet'; }
    say(e?.code === 'new-bank' ? `This page can’t read ${e.bank ? `${e.bank}’s` : 'that bank’s'} layout well enough to be sure of the figures, so it isn’t showing any.` : WHY[e?.code] || 'Something went wrong while reading that PDF. Nothing was sent anywhere. Please try again.', true);
    if (locked) $('pass').focus();
  }
  $('bar').hidden = true; $('file').value = '';
}
function forget() { locked = strange = null; $('pass').value = ''; $('paper').replaceChildren(); for (const id of ['lock', 'new-bank', 'copy']) $(id).hidden = true; $('main').hidden = false; $('fake').textContent = 'Make a scrambled copy'; copy = null; }
$('lock').onsubmit = (e) => { e.preventDefault(); if ($('pass').value) open(locked, $('pass').value); };
function use(next, sampleData) {
  model = next; isSample = sampleData; q = ''; $('find').value = ''; $('clear').hidden = sampleData;
  for (const id of ['from', 'to']) { $(id).min = model.first; $(id).max = model.last; }
  const years = [...new Set([model.first, model.last].map((d) => d.slice(0, 4)))];
  const spans = [['All dates', model.first, model.last], ...(years.length > 1 ? years.map((y) => [y, y + '-01-01', y + '-12-31']) : []), ...[90, 30, 7].map((n) => [`Last ${n} days`, addDays(model.last, 1 - n), model.last]).filter((s) => s[1] > model.first)];
  $('quick').replaceChildren(...spans.map(([name, a, b]) => {
    const c = el('button', 'chip', name); c.type = 'button'; c.dataset.from = a < model.first ? model.first : a; c.dataset.to = b > model.last ? model.last : b;
    c.onclick = () => dates(c.dataset.from, c.dataset.to); return c;
  }));
  dates(model.first, model.last);
}
$('file').onchange = (e) => open(e.target.files[0]);
$('clear').onclick = () => { forget(); use(analyse(sampleStatement()), true); say('Your statement is cleared. ' + SAMPLE); };
let inside = 0;
const hasFile = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
addEventListener('dragenter', (e) => { if (hasFile(e)) { inside++; document.body.classList.add('drop'); } });
addEventListener('dragleave', (e) => { if (hasFile(e) && --inside <= 0) { inside = 0; document.body.classList.remove('drop'); } });
addEventListener('dragover', (e) => { if (hasFile(e)) e.preventDefault(); });
addEventListener('drop', (e) => { if (!hasFile(e)) return; e.preventDefault(); inside = 0; document.body.classList.remove('drop'); open(e.dataTransfer.files[0]); });

// ---- Dates. Moving one past the other takes the other with it.
function dates(from, to) { view = look(model, from, to); shown = 12; draw(); }
const whole = (e) => e.value && e.validity.valid;
const showDates = () => { for (const id of ['from', 'to']) if ($(id) !== document.activeElement) $(id).value = view[id]; };
$('from').onchange = (e) => { if (whole(e.target)) dates(e.target.value, e.target.value > view.to ? e.target.value : view.to); };
$('to').onchange = (e) => { if (whole(e.target)) dates(e.target.value < view.from ? e.target.value : view.from, e.target.value); };
$('from').onblur = $('to').onblur = () => setTimeout(showDates);

// ---- Drawing
const period = (b) => b.start === b.end ? dayText(b.end) : b.unit === 'month' && b.start.endsWith('-01') && addDays(b.end, 1).endsWith('-01') ? new Date(b.start + 'T00:00:00Z').toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' }) : `${dayText(b.start).replace(b.start.slice(0, 4) === b.end.slice(0, 4) ? / \d{4}$/ : /$^/, '')} – ${dayText(b.end)}`;
function draw() {
  const v = view;
  showDates();
  for (const c of $('quick').children) c.setAttribute('aria-pressed', String(c.dataset.from === v.from && c.dataset.to === v.to));
  $('finding').replaceChildren(el('span', '', `${N(v.moneyIn)} came in.`), el('span', '', `${N(v.paidOut)} went out.`));
  $('when').textContent = (v.from === v.to ? dayText(v.from, true) : `${dayText(v.from, true)} to ${dayText(v.to, true)}`) + (isSample ? ' (sample)' : '');
  $('chart-name').textContent = { day: 'Day by day', week: 'Week by week', month: 'Month by month' }[v.unit];
  $('chart-rows').replaceChildren(...v.bars.map((b) => tr([period(b)], [N(b.moneyIn), 'r num'], [N(b.paidOut), 'r num'], [N(b.left), 'r num'])));
  $('figs').replaceChildren(...[
    ['Paid out a day', N(v.perDay), `Over ${count(v.days, 'day')}`],
    ['Payments', v.payments.toLocaleString('en-NG'), `To ${count(v.paidTo.length, 'name')}`],
    ['Airtime and data', N(v.airtime), v.paidOut ? `${Math.round(v.airtime / v.paidOut * 100)}% of what was paid out` : 'Nothing paid out'],
    [`Left on ${dayText(v.to)}`, N(v.left), model.balances ? `The balance your bank printed${model.saves ? ', without savings' : ''}` : model.open > 0 ? 'At least this much, by our sums' : 'Our estimate, savings included'],
  ].map(([a, b, c]) => el('div', '', el('dt', '', a), el('dd', 'num', b), el('dd', '', c))));
  $('notes').replaceChildren(...explain(model, v).map((n) => el('article', '', el('h3', '', n.title), el('p', '', n.text))));
  rank($('paid-to'), v.paidTo, v.paidOut, 'payment', 'var(--ink)');
  rank($('paid-by'), v.paidBy, v.moneyIn, 'transfer', 'var(--green)');
  const p = pockets(model, v), top = Math.max(1, ...p.map((x) => x.amount)), palmpay = model.bank.id === 'palmpay';
  for (const e of document.querySelectorAll('[data-for]')) e.hidden = (e.dataset.for === 'palmpay') !== palmpay;
  $('counted').hidden = !palmpay && p.length < 2;
  $('pockets').replaceChildren(...p.map((x) => barRow(x.name, x.amount, x.text, x.amount / top, x.real ? 'var(--ink)' : 'var(--line)')));
  const flags = v.flags.filter((f) => f.kind !== 'oneoff').sort((a, b) => b.amount - a.amount), ones = v.flags.filter((f) => f.kind === 'oneoff').sort((a, b) => b.amount - a.amount);
  $('checks').replaceChildren(...(flags.length ? flags.slice(0, 10).map((f) => el('li', '', el('h3', '', f.title), el('p', '', f.text), el('p', 'small soft', dayText(f.date)))) : [el('li', '', 'Nothing odd turned up in these dates.')]));
  $('oneoffs').hidden = !ones.length;
  $('oneoff-rows').replaceChildren(...ones.slice(0, 15).map((f) => tr([dayText(f.date), 'num'], [f.name], [N(f.amount), 'r num'])));
  chart(); answer(); table();
}
const barRow = (name, amount, note, share, color) => { const f = el('div', 'fill'); f.style.width = `${Math.max(0, share * 100)}%`; f.style.background = color; return el('div', '', el('div', 'line', el('span', '', name), el('span', 'num', N(amount))), share === null ? null : f, el('div', 'small soft', note)); };
function rank(box, rows, total, one, color) {
  if (!rows.length) { box.replaceChildren(el('p', 'soft', 'Nothing in these dates.')); return; }
  const rest = rows.slice(7), top = rows.slice(0, rest.length > 1 ? 7 : 8), most = top[0].amount;
  const note = (r) => `${(r.amount / total * 100).toFixed(1)}% · ${count(r.times, one)}`;
  box.replaceChildren(...top.map((r) => barRow(r.name, r.amount, note(r), r.amount / most, color)));
  if (rest.length > 1) { const o = { amount: rest.reduce((t, r) => t + r.amount, 0), times: rest.reduce((t, r) => t + r.times, 0) }; box.append(barRow(count(rest.length, 'other'), o.amount, note(o), null)); }
}

const svg = (tag, at, text) => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const k in at) e.setAttribute(k, at[k]); if (text != null) e.textContent = text; return e; };
function chart() {
  const box = $('chart'), bars = view.bars, W = box.clientWidth || 320, H = W < 560 ? 250 : 330, most = Math.max(1000, ...bars.flatMap((b) => [b.moneyIn, b.paidOut]));
  const raw = most / 4, mag = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw), high = Math.ceil(most / step) * step;
  const tick = (t) => t >= 1e6 ? `₦${+(t / 1e6).toFixed(2)}M` : t >= 1000 ? `₦${+(t / 1000).toFixed(1)}K` : `₦${t}`;
  const left = 14 + Math.max(...[high, step].map((t) => tick(t).length)) * 9, base = H - 26, y = (v) => base - v / high * (base - 10), slot = (W - left) / bars.length;
  const gap = slot < 12 ? 1 : 2, w = Math.max(1.5, Math.min(22, slot * 0.36)), mid = (i) => left + slot * (i + 0.5);
  const s = svg('svg', { width: W, height: H, role: 'img', 'aria-label': `Money in and paid out for each ${view.unit}, ${dayText(view.from)} to ${dayText(view.to)}. Every figure is in the table below.` });
  for (let t = 0; t <= high + 0.01; t += step) { const l = svg('line', { x1: left, x2: W, y1: y(t), y2: y(t) }); l.style.stroke = t ? 'var(--line)' : 'var(--ink)'; s.append(l, svg('text', { x: left - 10, y: y(t) + 4, 'text-anchor': 'end' }, tick(t))); }
  const hot = svg('rect', { y: 10, height: base - 10, width: slot, opacity: 0 }); hot.style.fill = 'var(--mist)'; s.append(hot);
  const column = (x, v, color) => { if (v <= 0) return; const top = y(v), r = Math.min(4, w / 2, base - top); const p = svg('path', { d: `M${x},${base}V${top + r}Q${x},${top} ${x + r},${top}H${x + w - r}Q${x + w},${top} ${x + w},${top + r}V${base}Z` }); p.style.fill = color; s.append(p); };
  bars.forEach((b, i) => { column(mid(i) - gap / 2 - w, b.moneyIn, 'var(--green)'); column(mid(i) + gap / 2, b.paidOut, 'var(--ink)'); });
  const every = Math.ceil(bars.length / Math.max(2, Math.floor((W - left) / 70)));
  bars.forEach((b, i) => { if (i % every) return; const d = new Date(b.start + 'T00:00:00Z'), name = d.toLocaleDateString('en-GB', view.unit === 'month' ? { month: 'short', year: '2-digit', timeZone: 'UTC' } : { day: 'numeric', month: 'short', timeZone: 'UTC' }), end = W - mid(i) < 26; s.append(svg('text', { x: end ? W : mid(i), y: H - 6, 'text-anchor': end ? 'end' : 'middle' }, name)); });
  const tip = el('div', 'tip'); tip.hidden = true;
  const show = (e) => {
    const i = Math.max(0, Math.min(bars.length - 1, Math.floor((e.clientX - s.getBoundingClientRect().left - left) / slot))), b = bars[i];
    hot.setAttribute('x', left + slot * i); hot.setAttribute('opacity', 1);
    tip.replaceChildren(el('strong', '', period(b)), ...[['Money in', b.moneyIn], ['Paid out', b.paidOut], ['Difference', b.moneyIn - b.paidOut]].map(([k, v]) => el('div', '', el('span', '', k), el('span', 'num', N(v)))));
    tip.hidden = false; tip.style.left = Math.max(0, Math.min(W - tip.offsetWidth, mid(i) > W / 2 ? mid(i) - tip.offsetWidth - 16 : mid(i) + 16)) + 'px';
  };
  s.addEventListener('pointermove', show); s.addEventListener('pointerdown', show);
  s.addEventListener('pointerleave', () => { tip.hidden = true; hot.setAttribute('opacity', 0); });
  box.replaceChildren(s, tip);
}
let wide = 0; const watch = new ResizeObserver(([e]) => { if (view && Math.abs(e.contentRect.width - wide) > 1) { wide = e.contentRect.width; chart(); } }); watch.observe($('chart'));

// ---- Look-up
const ORDER = { names: [['sent', 'Most paid to them'], ['got', 'Most received from them'], ['last', 'Most recent'], ['name', 'Name']], entries: [['new', 'Newest first'], ['old', 'Oldest first'], ['big', 'Largest first']] };
const orders = () => $('order').replaceChildren(...ORDER[kind].map(([v, t]) => new Option(t, v)));
const matching = () => { const words = q.toLowerCase().split(/\s+/).filter(Boolean); return view.entries.filter((e) => words.every((w) => e.name.toLowerCase().includes(w))); };
function table() {
  const hit = matching(), out = hit.filter((e) => e.way === 'out').reduce((t, e) => t + e.amount, 0), got = hit.filter((e) => e.way === 'in').reduce((t, e) => t + e.amount, 0), by = $('order').value;
  $('found').replaceChildren('In these dates: ', el('strong', 'num', N(out)), ' paid out and ', el('strong', 'num', N(got)), ` received, over ${count(hit.length, 'transaction')}.`);
  let rows;
  if (kind === 'names') {
    const m = new Map();
    for (const e of hit) { const r = m.get(e.name) || { name: e.name, sent: 0, got: 0, last: e.date }; if (e.way === 'in') r.got += e.amount; else r.sent += e.amount; if (e.date > r.last) r.last = e.date; m.set(e.name, r); }
    rows = [...m.values()].sort((a, b) => by === 'name' ? a.name.localeCompare(b.name) : by === 'last' ? b.last.localeCompare(a.last) : b[by] - a[by] || b.got - a.got);
    $('rows-head').replaceChildren(el('tr', '', el('th', '', 'Name'), el('th', 'r', 'Paid to them'), el('th', 'r', 'Received')));
    $('rows-body').replaceChildren(...rows.slice(0, shown).map((r) => tr([r.name], [N(r.sent), 'r num'], [N(r.got), 'r num'])));
  } else {
    rows = by === 'old' ? hit : by === 'big' ? [...hit].sort((a, b) => b.amount - a.amount) : [...hit].reverse();
    $('rows-head').replaceChildren(el('tr', '', el('th', '', 'Date'), el('th', '', 'Who or what'), el('th', 'r', 'Amount')));
    $('rows-body').replaceChildren(...rows.slice(0, shown).map((e) => { const day = el('span', '', dayText(e.date), el('br'), el('span', 'small soft', e.time)); return tr([day], [e.name], [(e.way === 'in' ? '+' : '−') + N(e.amount), 'r num']); }));
  }
  $('rows').className = kind;
  if (!rows.length) { const c = el('td', 'soft', 'Nothing matches in these dates.'); c.colSpan = 3; $('rows-body').replaceChildren(el('tr', '', c)); }
  $('more').hidden = rows.length <= shown;
}
let wait; $('find').oninput = (e) => { clearTimeout(wait); wait = setTimeout(() => { q = e.target.value; shown = 12; table(); }, 120); };
$('order').onchange = table; $('more').onclick = () => { shown += 50; table(); };
for (const b of document.querySelectorAll('[data-view]')) b.onclick = () => { kind = b.dataset.view; shown = 12; for (const o of document.querySelectorAll('[data-view]')) o.setAttribute('aria-pressed', String(o === b)); orders(); table(); };
$('csv').onclick = () => {
  const safe = (s) => `"${String(s).replace(/^([=+\-@])/, "'$1").replace(/"/g, '""')}"`;
  const data = '\ufeff' + [['Date', 'Time', 'Name', 'Money in', 'Paid out'].join(','), ...matching().map((e) => [e.date, e.time, safe(e.name), e.way === 'in' ? e.amount : '', e.way === 'out' ? e.amount : ''].join(','))].join('\r\n');
  save(new Blob([data], { type: 'text/csv;charset=utf-8' }), `statement ${view.from} to ${view.to}.csv`);
};

// Puts a file in the person's own downloads
function save(blob, name) {
  const link = el('a'); link.href = URL.createObjectURL(blob); link.download = name;
  document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(link.href), 10000);
}

// ---- A bank this app can't read yet: a copy with the same layout and nothing real in it
$('fake').onclick = async () => {
  const { scramble, toPdf } = await import('./scramble.js');
  if (!strange) return;
  const pages = scramble(strange); copy = toPdf(pages);
  $('paper').replaceChildren(...pages.map((p, n) => {
    const s = svg('svg', { viewBox: `0 0 ${p.width} ${p.height}`, role: 'img', 'aria-label': `Scrambled page ${n + 1} of ${pages.length}` });
    s.append(...p.items.map((i) => svg('text', { x: i.x0, y: i.y, 'font-size': i.h, textLength: Math.max(1, i.x1 - i.x0), lengthAdjust: 'spacingAndGlyphs' }, i.s))); return s;
  }));
  $('copy').hidden = false; $('fake').textContent = 'Scramble it again';
};
$('save-copy').onclick = () => { if (copy) save(new Blob([copy], { type: 'application/pdf' }), 'scrambled statement.pdf'); };

// ---- Quick answers, worked out here
function answer() {
  const { text, rows } = ANSWERS[asked][1](model, view), most = Math.max(1, ...rows.map((r) => Math.abs(r.amount)));
  [...$('ideas').children].forEach((c, i) => c.setAttribute('aria-pressed', String(i === asked)));
  const list = el('div', 'rank', ...rows.map((r) => { const line = barRow(r.name, r.amount, r.note, Math.abs(r.amount) / most, r.sign && r.amount < 0 ? 'var(--soft)' : 'var(--ink)'); if (r.sign && r.amount > 0) line.querySelector('.num').prepend('+'); return line; }));
  $('answer').replaceChildren(el('p', '', text), ...(rows.length ? [list] : []));
}
$('ideas').append(...ANSWERS.map(([name], i) => { const c = el('button', 'chip', name); c.type = 'button'; c.onclick = () => { asked = i; answer(); }; return c; }));

orders(); use(analyse(sampleStatement()), true);
