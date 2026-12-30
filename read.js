// Opens the PDF, works out which bank it is from, and hands its text to that bank's reader.
// Nothing here sends, saves or logs anything.
import * as palmpay from './banks/palmpay.js';
import * as any from './banks/any.js';

// Banks with rules of their own. To add one, write banks/<name>.js the way palmpay.js is written and list it here.
const BANKS = [palmpay];
const RULES = Object.fromEntries([...BANKS, any].map((b) => [b.id, b]));
export const rulesFor = (id) => RULES[id] || any;

export async function readPdf(bytes, { onPage, password } = {}) {
  const pdfjs = await import('./vendor/pdf.min.js');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('./vendor/pdf.worker.min.js', import.meta.url).href;
  const task = pdfjs.getDocument({ verbosity: 0, data: bytes, password, isEvalSupported: false, disableFontFace: true, useSystemFonts: false });
  let doc;
  try { doc = await task.promise; } catch (e) {
    throw { code: e?.name !== 'PasswordException' ? 'not-pdf' : e.code === 2 ? 'wrong-password' : 'locked' };
  }
  try {
    const pages = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      pages.push(textOf(page.getViewport({ scale: 1 }), (await page.getTextContent()).items, pdfjs.Util.transform));
      page.cleanup();
      onPage?.(n, doc.numPages);
    }
    try { return pick(pages); } catch (e) { if (e?.code === 'new-bank') e.pages = pages.filter((_, n) => n < 2 || n === pages.length - 1); throw e; }
  } finally { task.destroy(); }
}

// Every piece of text with its place on the page. If most of a page runs sideways, it is turned upright first.
export function textOf(view, items, transform) {
  const all = [];
  for (const i of items) {
    if (!i.str || !i.str.trim()) continue;
    const [a, b, , , x, y] = transform(view.transform, i.transform), turn = Math.atan2(b, a) / (Math.PI / 2);
    if (Math.abs(turn - Math.round(turn)) > 0.03) continue;                  // watermarks and other slanted text
    all.push({ way: (Math.round(turn) + 4) % 4, x, y, w: i.width, h: i.height || Math.hypot(a, b), s: i.str });
  }
  const count = [0, 0, 0, 0]; for (const i of all) count[i.way] += i.s.length;
  const way = count.indexOf(Math.max(...count)), W = view.width, H = view.height;
  const place = [(i) => [i.x, i.y], (i) => [i.y, W - i.x], (i) => [W - i.x, H - i.y], (i) => [H - i.y, i.x]][way];
  return { width: way % 2 ? H : W, height: way % 2 ? W : H, items: all.filter((i) => i.way === way).map((i) => { const [x, y] = place(i); return { x0: x, x1: x + i.w, y, h: i.h, s: i.s }; }) };
}

export function pick(pages) {
  if (pages.reduce((t, p) => t + p.items.length, 0) < 12) throw { code: 'scan' };
  const bank = BANKS.find((b) => b.is(pages[0]));
  return (bank || any).read(pages);
}
