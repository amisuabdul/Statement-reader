// Checks on the sums, using the made-up sample and a few made-up lines. Never put real statements here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { analyse, look, pockets, explain, ANSWERS } from '../statement.js';
import { sampleStatement } from '../sample.js';

const line = (date, time, detail, amt) => ({ date, time, detail, amt, page: 1 });
const statement = (rows) => ({ head: { holder: 'ADA GRACE OKAFOR', totalIn: rows.reduce((t, r) => t + Math.max(0, r.amt), 0), totalOut: -rows.reduce((t, r) => t + Math.min(0, r.amt), 0), pages: 1 }, rows });
const near = (a, b) => assert.ok(Math.abs(a - b) < 0.01, `${a} should be ${b}`);

test('every line of the sample is counted, and the parts add up to the printed total', () => {
  const raw = sampleStatement(), model = analyse(raw), all = look(model, model.first, model.last);
  assert.equal(model.proof, 'totals');
  near(pockets(model, all).reduce((t, p) => t + p.amount, 0), raw.head.totalOut);
  near(all.moneyIn - all.paidOut - 80, all.left);           // 80 is the charge for opening savings early
});

test('moves into the account’s own savings are not spending', () => {
  const m = analyse(statement([
    line('2026-01-01', '09:00:00', 'Received from TOBI SAMPLE', 5000), line('2026-01-01', '09:00:05', 'CashBox Auto Save', -5000),
    line('2026-01-01', '10:00:00', 'Send to CORNER FOODS', -1000), line('2026-01-01', '10:00:05', 'Spend & Save Deposit', -100),
  ])), v = look(m, m.first, m.last);
  assert.equal(v.paidOut, 1000); assert.equal(v.moneyIn, 5000); assert.equal(v.left, 4000);
});

test('a repeated payment that failed is left out of the totals', () => {
  const m = analyse(statement([
    line('2026-01-01', '09:00:00', 'Received from TOBI SAMPLE', 9000),
    line('2026-01-01', '10:00:00', 'Send to CORNER FOODS', -700), line('2026-01-01', '10:00:08', 'Send to CORNER FOODS', -700), line('2026-01-01', '10:00:14', 'Spend & Save Deposit', -70),
  ])), v = look(m, m.first, m.last);
  assert.equal(v.paidOut, 700); assert.equal(v.refunded, 700); assert.equal(m.flags[0].kind, 'refund');
});

test('spellings of one name are merged, and the holder’s own account is recognised', () => {
  const m = analyse(statement([
    line('2026-01-01', '09:00:00', 'Received from OKAFOR ADA', 9000),
    line('2026-01-01', '10:00:00', 'Send to TOBI SAMPLE', -500), line('2026-01-02', '10:00:00', 'Send to SAMPLE TOBI JOHN', -500), line('2026-01-03', '10:00:00', 'Send to POS Transfer-TOBI SAMPLE', -500),
  ])), v = look(m, m.first, m.last);
  assert.equal(v.paidTo.length, 1); assert.equal(v.paidTo[0].amount, 1500); assert.equal(v.paidBy[0].name, 'Own account elsewhere');
});

test('explanations and quick answers work for any span of dates', () => {
  const m = analyse(sampleStatement());
  for (const [from, to] of [[m.first, m.last], ['2026-10-01', '2026-10-31'], ['2026-08-19', '2026-08-19'], [m.first, m.first]]) {
    const v = look(m, from, to);
    for (const text of [...explain(m, v).map((n) => n.text), ...ANSWERS.map(([, answer]) => answer(m, v).text)]) assert.doesNotMatch(text, /NaN|undefined|Infinity|null/);
  }
});
