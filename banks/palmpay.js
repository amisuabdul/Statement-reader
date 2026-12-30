// PalmPay's rules: how its page is laid out, and what its lines mean.
export const id = 'palmpay', name = 'PalmPay';

// The page is 595pt wide. Columns, as a share of that width:
const COL = { detail: 0.2, moneyIn: 0.41, moneyOut: 0.61, id: 0.79 };
const WHEN = /^(\d{2})\/(\d{2})\/(\d{4}) (\d{2}):(\d{2}):(\d{2}) ([AP]M)$/;
const AMOUNT = /^[+-]?[\d,]+\.\d{2}$/;
const money = (s) => Number(String(s).replace(/[₦,\s+]/g, ''));
const share = (page) => page.items.map((i) => ({ x: i.x0 / page.width, y: i.y, s: i.s.trim() }));

export const is = (page) => Boolean(readHead(share(page)));

export function read(pages) {
  const head = readHead(share(pages[0]));
  const rows = pages.flatMap((page, n) => readRows(share(page), n + 1)).reverse();   // the statement is newest first
  if (!rows.length) throw { code: 'empty' };
  const add = (sign) => Math.round(rows.reduce((t, r) => t + Math.max(0, r.amt * sign), 0) * 100) / 100;
  const ties = Math.abs(add(1) - head.totalIn) < 0.01 && Math.abs(add(-1) - head.totalOut) < 0.01;
  return { bank: { id, name }, head: { ...head, pages: pages.length }, rows, proof: ties ? 'totals' : null };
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

// ---- What a line means

export const partyOf = ({ detail }) => {
  const m = detail.match(/^(Send to|Received from)\s+(.*)$/i);
  return m ? m[2].replace(/^POS Transfer\s*-?\s*/i, '').replace(/\s+/g, ' ').trim() : '';
};

// real: money in or out. sweep, spendsave, lock: moves into the account's own savings. earned: interest and rewards.
export function kindOf({ detail }) {
  if (/^(Send to|Received from)\b/i.test(detail)) return 'real';
  if (/Interest\b|^CashBox .*(Reward|Bonus)/i.test(detail)) return 'earned';
  if (/^CashBox\b/i.test(detail)) return 'sweep';
  if (/^Spend ?& ?Save\b/i.test(detail)) return 'spendsave';
  if (/\bSavings?\b|^Mutual Funds?\b|^Fund\b/i.test(detail)) return 'lock';
  return 'real';
}

export function labelOf({ detail }, way) {
  if (/airtime/i.test(detail)) return ['Airtime top-up', 'airtime'];
  if (/\bdata\b/i.test(detail)) return ['Data bundle', 'airtime'];
  if (/levy|stamp duty|charge|\bfee\b|\bvat\b/i.test(detail)) return ['Levies and charges', 'bills'];
  if (way === 'in' && /interbank/i.test(detail)) return ['Bank transfer, sender not named', 'unnamed'];
  return [detail.replace(/\s+/g, ' ') || 'Not named', 'bills'];
}
