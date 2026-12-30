// Makes a copy of a few pages with the same layout and made-up contents, so a new bank can be added without anyone sharing a real statement.
// It all happens on the person's device. Letters, digits, dates and amounts are replaced at random. Only words that any statement uses are kept.

const MONTH = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const KEEP = new Set(`account accounts acct statement statements of for the and to from by no number name customer holder address branch currency period date time value trans transaction transactions txn posted posting post
 opening closing balance bal available ledger running total totals debit debits credit credits withdrawal withdrawals deposit deposits lodgement lodgements money in out paid pay amount amt description narration narrations details detail
 remarks particulars reference ref type status channel category beneficiary counterparty sender recipient institution source before after page summary savings current wallet nigeria naira ngn n limited plc bank microfinance mfb digital
 services transfer trf nip pos web atm ussd mobile app purchase payment airtime data charge charges fee fees levy vat stamp duty sms alert alerts interest reversal reversed cash electronic inward outward instant cr dr am pm generated
 computer this is a cheque chq originating settlement terminal session id brought carried forward t z`.split(/\s+/));

const dice = (n) => { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] % n; };
const between = (a, b) => a + dice(b - a + 1);
const digits = (s) => s.replace(/\d/g, () => dice(10));
const pad = (n, like) => (like.length === 2 ? String(n).padStart(2, '0') : String(n));
// A small number stays in its own range, so a made-up day is still a day and a made-up month still a month
const small = (s) => { const n = Number(s); return pad(n === 0 ? 0 : n <= 12 ? between(1, 12) : n <= 31 ? between(13, 28) : n <= 59 ? between(32, 59) : between(60, 99), s); };
const letters = (s) => s.replace(/[a-z]/g, () => 'abcdefghijklmnopqrstuvwxyz'[dice(26)]).replace(/\p{Lu}/gu, () => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'[dice(26)]).replace(/[^\x20-\x7e₦–—−]/g, 'x');

const BANK = '\\b(?:(?:access|zenith|first|union|unity|sterling|fidelity|keystone|polaris|lotus|providus|globus|wema|jaiz) ?bank|guaranty trust(?: bank)?|united bank for africa|first city monument bank|gt ?bank|gtb|gtworld|uba|fcmb|stanbic(?: ibtc)?|alat|ecobank|taj ?bank|opay|owealth|paycom|palmpay|kuda|moniepoint|fairmoney|vbank|vfd)\\b';
const PIECE = new RegExp([
  `(?<bank>${BANK})`,
  '(?<d1>\\d{1,2})(?<g1>[/.-])(?<d2>\\d{1,2})(?<g2>[/.-])(?<y1>\\d{4}|\\d{2})(?!\\d)',                 // 29/12/2026
  '(?<y2>(?:19|20)\\d{2})(?<g3>[/.-])(?<m2>\\d{1,2})(?<g4>[/.-])(?<d3>\\d{1,2})(?!\\d)',             // 2026-12-29
  '(?<h>\\d{1,2}):(?<mi>\\d{2})(?::(?<se>\\d{2}))?',
  '(?<amount>[+-]?\\d[\\d,]*\\.\\d{1,2}|\\d{1,3}(?:,\\d{3})+)',
  '(?<number>\\d+)',
  `(?<month>${MONTH})(?![a-z])`,
  '(?<word>\\p{L}+)',
].join('|'), 'giu');

export function fakeText(s) {
  const dated = /\d/.test(s) || /^\W*[a-z]{3}\W*$/i.test(s);                 // "29 Dec" is a date. "JUNE OKORO" is somebody's name.
  return s.replace(PIECE, (...all) => {
    const g = all.at(-1);
    if (g.bank) return g.bank;
    if (g.d1) return small(g.d1) + g.g1 + small(g.d2) + g.g2 + g.y1;
    if (g.y2) return g.y2 + g.g3 + small(g.m2) + g.g4 + small(g.d3);
    if (g.h) return `${pad(Number(g.h) > 12 ? between(13, 23) : between(1, 12), g.h)}:${pad(between(0, 59), g.mi)}${g.se ? ':' + pad(between(0, 59), g.se) : ''}`;
    if (g.amount) return Number(g.amount.replace(/[^\d.]/g, '')) === 0 ? g.amount : digits(g.amount).replace(/^([+-]?)0/, (q, sign) => sign + between(1, 9));
    if (g.number) return /^(19|20)\d{2}$/.test(g.number) ? g.number : g.number.length <= 2 ? small(g.number) : digits(g.number);
    if (g.month && dated) return g.month;
    const word = g.month || g.word;
    return KEEP.has(word.toLowerCase()) ? word : letters(word);
  });
}

export const scramble = (pages) => pages.map((p) => ({ width: p.width, height: p.height, items: p.items.map((i) => ({ x0: i.x0, x1: i.x1, y: i.y, h: i.h, s: fakeText(i.s) })) }));

// ---- The copy as a small PDF, with every piece of text where it was

const WIDTHS = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584];
export function toPdf(pages) {
  const ascii = (s) => s.replace(/₦/g, 'N').replace(/[–—−]/g, '-').replace(/[^\x20-\x7e]/g, '?'), n = (v) => v.toFixed(2);
  const parts = [], add = (body) => parts.push(body), kids = pages.map((_, k) => `${4 + 2 * k} 0 R`);
  add('<</Type/Catalog/Pages 2 0 R>>'); add(`<</Type/Pages/Kids[${kids.join(' ')}]/Count ${pages.length}>>`); add('<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>');
  pages.forEach((p, k) => {
    const text = p.items.map((i) => {
      const s = ascii(i.s), wide = [...s].reduce((t, c) => t + WIDTHS[c.charCodeAt(0) - 32], 0) / 1000 * i.h, squeeze = wide ? Math.max(20, Math.min(300, (i.x1 - i.x0) / wide * 100)) : 100;
      return `BT /F1 ${n(i.h)} Tf ${n(squeeze)} Tz 1 0 0 1 ${n(i.x0)} ${n(p.height - i.y)} Tm (${s.replace(/[\\()]/g, '\\$&')}) Tj ET`;
    }).join('\n');
    add(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${n(p.width)} ${n(p.height)}]/Contents ${5 + 2 * k} 0 R/Resources<</Font<</F1 3 0 R>>>>>>`);
    add(`<</Length ${text.length}>>stream\n${text}\nendstream`);
  });
  let out = '%PDF-1.4\n'; const at = [];
  parts.forEach((body, k) => { at.push(out.length); out += `${k + 1} 0 obj${body}endobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${parts.length + 1}\n0000000000 65535 f \n${at.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('')}trailer<</Size ${parts.length + 1}/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF`;
  return Uint8Array.from(out, (c) => c.charCodeAt(0));
}
