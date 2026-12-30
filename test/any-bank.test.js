// The reader for banks with no rules of their own. It must be right, or refuse.
import test from 'node:test';
import assert from 'node:assert/strict';
import { read } from '../banks/any.js';
import { pick } from '../read.js';
import { analyse, look, explain, ANSWERS } from '../statement.js';
import { scramble, toPdf, fakeText } from '../scramble.js';
import { entries, money, day, draw } from './layouts.js';

const out = (r) => (r.amt < 0 ? money(-r.amt) : ''), into = (r) => (r.amt > 0 ? money(r.amt) : ''), bal = (r) => money(r.bal), words = (r) => r.text;
const plain = (how, extra = []) => [['Date', 30, 80, 'l', (r) => day(r.at, how)], ['Narration', 95, 300, 'l', words], ...extra, ['Debit', 330, 400, 'r', out], ['Credit', 410, 480, 'r', into], ['Balance', 490, 565, 'r', bal]];
const agrees = (raw, rows) => {
  assert.equal(raw.rows.length, rows.length);
  raw.rows.forEach((r, i) => { assert.equal(r.amt, rows[i].amt); assert.equal(r.date, day(rows[i].at, 'iso')); });
};
const refuses = (pages) => assert.throws(() => read(pages), (e) => e.code === 'new-bank');

test('debit, credit and balance columns, with every style of date', () => {
  const rows = entries(60);
  for (const how of ['dmy', 'mdy', 'mon', 'short', 'iso']) agrees(read(draw(plain(how), rows)), rows);
});

test('newest first comes out oldest first', () => { const rows = entries(60); agrees(read(draw(plain('mon'), [...rows].reverse())), rows); });

test('headings on the first page only, and headings on two levels', () => {
  const rows = entries(60);
  agrees(read(draw(plain('dmy'), rows, { headings: 'first' })), rows);
  agrees(read(draw([[['Trans', 'Date'], 30, 80, 'l', (r) => day(r.at, 'mon')], [['Value', 'Date'], 90, 140, 'l', (r) => day(r.at, 'mon')], ['Narration', 150, 320, 'l', words], ['Withdrawals', 330, 400, 'r', out], ['Lodgements', 410, 480, 'r', into], ['Balance', 490, 565, 'r', bal]], rows)), rows);
});

test('one amount column: signed, marked DR or CR, or with a type beside it', () => {
  const rows = entries(60), lead = plain('dmy').slice(0, 2), last = ['Balance', 490, 565, 'r', bal];
  agrees(read(draw([...lead, ['Debit/Credit(₦)', 380, 470, 'r', (r) => (r.amt > 0 ? '+' : '-') + money(Math.abs(r.amt))], last], rows)), rows);
  agrees(read(draw([...lead, ['Amount', 380, 470, 'r', (r) => money(Math.abs(r.amt)) + (r.amt > 0 ? 'CR' : 'DR')], last], rows)), rows);
  agrees(read(draw([...lead, ['Type', 340, 370, 'l', (r) => (r.amt > 0 ? 'Credit' : 'Debit')], ['Amount', 390, 470, 'r', (r) => money(Math.abs(r.amt))], last], rows)), rows);
  agrees(read(draw([...lead, ['Amount', 390, 470, 'r', (r) => money(Math.abs(r.amt))], last], rows)), rows);   // nothing says which way, so the balances do
});

test('wrapped names stay with their own line', () => {
  const rows = entries(40), raw = read(draw([['Date', 30, 80, 'l', (r) => day(r.at, 'dmy')], ['Narration', 95, 300, 'l', (r) => r.text.split(/ (?=[A-Z]+$)/)], ...plain('dmy').slice(2)], rows, { gap: 30 }));
  raw.rows.forEach((r, i) => assert.equal(r.detail, rows[i].text));
});

test('without balances, the printed totals must match', () => {
  const rows = entries(30), cols = plain('dmy').slice(0, 4), sum = (f) => rows.reduce((t, r) => t + Math.max(0, f * r.amt), 0);
  const top = (a, b) => [['Total Credits', 30, 60], [money(a), 130, 60], ['Total Debits', 30, 75], [money(b), 130, 75]];
  const raw = read(draw(cols, rows, { top: top(sum(1), sum(-1)) })); agrees(raw, rows); assert.equal(raw.proof, 'totals');
  refuses(draw(cols, rows)); refuses(draw(cols, rows, { top: top(sum(1) + 5, sum(-1)) }));
});

test('a changed, missing or repeated line is refused, never shown', () => {
  const rows = entries(60);
  for (const k of [1, 17, 30, 58]) {
    refuses(draw(plain('dmy'), rows.map((r, i) => (i === k ? { ...r, amt: r.amt - 100 } : r))));
    refuses(draw(plain('dmy'), rows.filter((_, i) => i !== k)));
    refuses(draw(plain('dmy'), rows.flatMap((r, i) => (i === k ? [r, r] : [r]))));
  }
});

test('a page with no table, and a picture of one, are told apart', () => {
  const letter = [{ width: 595, height: 842, items: Array.from({ length: 20 }, (_, i) => ({ x0: 50, x1: 300, y: 60 + i * 15, h: 8, s: 'Thank you for your payment of 5,000.00 on 29/12/2026.' })) }];
  assert.throws(() => pick(letter), (e) => e.code === 'new-bank'); assert.throws(() => pick([{ width: 595, height: 842, items: [] }]), (e) => e.code === 'scan');
});

test('the bank is named from the top of the page, not from its transactions', () => {
  const rows = entries(30).map((r) => ({ ...r, text: r.text + ' OPAY' }));
  assert.equal(read(draw(plain('dmy'), rows, { top: [['Zenith Bank Plc', 30, 40]] })).bank.name, 'Zenith Bank'); assert.equal(read(draw(plain('dmy'), rows)).bank.name, '');
});

test('explanations use the printed balance and never mention PalmPay', () => {
  const rows = entries(120), m = analyse(read(draw(plain('dmy'), rows))), v = look(m, m.first, m.last);
  assert.equal(v.left, rows.at(-1).bal);
  for (const text of [...explain(m, v).flatMap((n) => [n.title, n.text]), ...ANSWERS.map(([, answer]) => answer(m, v).text)]) assert.doesNotMatch(text, /NaN|undefined|Infinity|null|PalmPay/);
});

test('a reversed payment cancels out', () => {
  let left = 20000; const rows = entries(20).map((r, i) => { const amt = i === 8 ? -3000 : i === 11 ? 3000 : r.amt; left = Math.round((left + amt) * 100) / 100; return { ...r, amt, bal: left, text: i === 11 ? 'REVERSAL OF TRANSFER' : r.text }; });
  const m = analyse(read(draw(plain('dmy'), rows))), v = look(m, m.first, m.last);
  assert.equal(v.refunded, 3000); assert.equal(v.payments + v.deposits, 18);
});

test('the scrambled copy keeps the layout and nothing personal', () => {
  const pages = draw(plain('dmy'), entries(30), { top: [['Zenith Bank Plc', 30, 40], ['Account Name: ZARA FAKENAME', 30, 60], ['0123456789', 30, 75]] });
  for (let k = 0; k < 20; k++) {
    const text = scramble(pages).flatMap((p) => p.items.map((i) => i.s)).join('\n');
    assert.doesNotMatch(text, /ZARA|FAKENAME|TOBI|MADEUP|EXAMPLE|KOLA|0123456789/); assert.match(text, /Zenith Bank/); assert.match(text, /Narration/);
  }
  assert.equal(fakeText('0.00'), '0.00'); assert.doesNotMatch(fakeText('JUNE OKORO'), /JUNE|OKORO/); assert.match(fakeText('29-Dec-2026'), /^\d\d-Dec-2026$/);
  const pdf = new TextDecoder('latin1').decode(toPdf(scramble(pages))); assert.match(pdf, /^%PDF-1\.4/); assert.match(pdf, /%%EOF$/);
});
