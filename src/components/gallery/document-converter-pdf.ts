/**
 * PDF side of the Document Converter.
 *
 * Reading: pdf.js gives positioned text, fonts, links and pictures. The layout is rebuilt from
 * geometry: lines from baselines, two-column pages from the empty gutter, tables from aligned
 * gaps, then headings (bigger or bold short lines), lists (bullets and numbers), code (monospace)
 * and paragraphs (spacing, indents, hyphenation, paragraphs that run over a page break).
 *
 * Writing: a small PDF writer with the built-in Helvetica and Courier fonts, so text stays real
 * and selectable. Lines in scripts those fonts don't cover (Bangla, Chinese, emoji…) are drawn by
 * the browser, which shapes them properly, and placed as crisp images.
 */

import type { PDFPageProxy } from "pdfjs-dist/legacy/build/pdf.mjs";
import {
  ConvertError,
  canvasBytes,
  deflateZlib,
  encodePng,
  jpegInfo,
  loadDrawable,
  makeCanvas,
  plainText,
  utf8,
  type Align,
  type Block,
  type Bytes,
  type DocImage,
  type DocModel,
  type Inline,
  type ReadOptions,
  type TextRun,
  type WriteOptions,
} from "./document-converter-engine";
import { RawPdf } from "./document-converter-actualtext";
import { banglaBroken, countBangla, readBrokenText, type BanglaStats, type OcrPage } from "./document-converter-ocr";

/* ═════════════════════════════ reading ═════════════════════════════ */

interface Glyph {
  x: number;
  y: number;
  w: number;
  size: number;
  text: string;
  b: boolean;
  i: boolean;
  mono: boolean;
  s?: boolean;
  href?: string;
  /** pdf.js font id, to find text in a font whose character map is broken. */
  font?: string;
}

interface Seg {
  x0: number;
  x1: number;
  size: number;
  glyphs: Glyph[];
}

interface Line {
  page: number;
  /** 0 = whole width, 1 = left column, 2 = right column */
  col: number;
  y: number;
  x0: number;
  x1: number;
  size: number;
  segs: Seg[];
  colL: number;
  colR: number;
  pageH: number;
  /** Text beside a vertical bar, like a block quote. */
  quote?: boolean;
}

interface PageRule {
  page: number;
  col: number;
  y: number;
}

interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

interface PageImage {
  page: number;
  col: number;
  y: number;
  bottom: number;
  key: string;
  margin: boolean;
  image: DocImage;
}

type Unit = { kind: "line"; line: Line } | { kind: "image"; img: PageImage } | { kind: "rule"; rule: PageRule };

interface RawItem {
  str: string;
  transform: number[];
  width: number;
  fontName: string;
  /** Marked-content markers ("beginMarkedContentProps", "endMarkedContent"…) have a type instead of text. */
  type?: string;
  tag?: string;
}

/**
 * Text items inside a marked-content section with ActualText (Chrome, Edge and Google Docs wrap
 * every Bangla cluster that way): the first item gets the real text and the end of the section,
 * the others become empty.
 */
async function actualTextOf(page: PDFPageProxy, items: RawItem[], source: RawPdf, endOf: (item: RawItem) => number): Promise<Map<RawItem, { text: string; x1: number }>> {
  const actual = new Map<RawItem, { text: string; x1: number }>();
  const begins = items.filter((it) => it.type === "beginMarkedContentProps" || it.type === "beginMarkedContent");
  if (!page.ref || !begins.some((it) => it.tag === "Span")) return actual;
  const sections = await source.pageMarkedContent(page.ref);
  // Both lists come from the same operators in the same order; if they differ, something (a form
  // XObject, an unreadable stream) is in the way and nothing is replaced.
  if (!sections || sections.length !== begins.length || !sections.some((t) => t !== null)) return actual;
  const stack: (string | null)[] = [];
  let depth = -1;
  let text = "";
  let owner: RawItem | null = null;
  let k = 0;
  for (const it of items) {
    if (it.type === "beginMarkedContentProps" || it.type === "beginMarkedContent") {
      const real = sections[k++];
      stack.push(real);
      // The outermost ActualText replaces everything inside it.
      if (depth < 0 && real !== null) {
        depth = stack.length;
        text = real;
        owner = null;
      }
    } else if (it.type === "endMarkedContent") {
      if (stack.length === depth) depth = -1;
      stack.pop();
    } else if (depth >= 0 && typeof it.str === "string" && it.str.trim()) {
      // Spaces (pdf.js adds them for gaps) stay as they are.
      const x1 = endOf(it);
      const held = owner ? actual.get(owner) : undefined;
      if (owner && held) {
        held.x1 = Math.max(held.x1, x1);
        actual.set(it, { text: "", x1 });
      } else {
        owner = it;
        actual.set(it, { text, x1 });
      }
    }
  }
  return actual;
}

// The legacy build carries polyfills (e.g. Uint8Array.prototype.toHex), so PDFs also open in
// browsers that are a few versions behind; the modern build fails there with "toHex is not a function".
type PdfJs = typeof import("pdfjs-dist/legacy/build/pdf.mjs");
let workerPort: Worker | null = null;

async function loadPdfJs(options: ReadOptions): Promise<PdfJs> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  if (options.pdf?.workerSrc) pdfjs.GlobalWorkerOptions.workerSrc = options.pdf.workerSrc;
  else if (!workerPort) {
    workerPort = new Worker(new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs", import.meta.url), { type: "module" });
    pdfjs.GlobalWorkerOptions.workerPort = workerPort;
  }
  return pdfjs;
}

const LIGATURES: Record<string, string> = {
  "ﬀ": "ff",
  "ﬁ": "fi",
  "ﬂ": "fl",
  "ﬃ": "ffi",
  "ﬄ": "ffl",
  "ﬅ": "st",
  "ﬆ": "st",
};

/** "B U I L D" (text drawn with wide letter spacing) back to "BUILD". */
function unspace(text: string): string {
  const core = text.trim();
  const tokens = core.split(" ");
  if (tokens.length < 3 || tokens.length > 14) return text;
  // Indic scripts have many real one-letter words (Bangla ও, এ, কি…); spaced-out headings there are rare.
  if (/[\u0900-\u0dff]/.test(core)) return text;
  if (!tokens.every((t) => /^[\p{L}\p{N}&'’.-]{1,2}$/u.test(t))) return text;
  if (tokens.filter((t) => t.length === 1).length < tokens.length * 0.7) return text;
  return text.replace(core, tokens.join(""));
}

// Bengali vowel signs that are drawn before their consonant. Some PDFs store them in that drawn
// order ("িন" for "নি"); a text piece that starts with one of them is in drawn order.
const BN_CLUSTER = "[\\u0995-\\u09b9\\u09ce\\u09dc-\\u09df]\\u09bc?(?:\\u09cd[\\u0995-\\u09b9\\u09dc-\\u09df]\\u09bc?)*";
const BN_O = new RegExp(`\\u09c7(${BN_CLUSTER})\\u09be`, "g");
const BN_AU = new RegExp(`\\u09c7(${BN_CLUSTER})\\u09d7`, "g");
const BN_PRE = new RegExp(`([\\u09bf\\u09c7\\u09c8])(${BN_CLUSTER})`, "g");
const BN_DRAWN = /(^|\s)[িেৈ]/;
function logicalOrder(text: string): string {
  return text.replace(BN_O, "$1ো").replace(BN_AU, "$1ৌ").replace(BN_PRE, "$2$1");
}

// Symbol fonts (Wingdings, ZapfDingbats) draw bullets and boxes with ordinary letters.
const SYMBOL_MARKS: Record<string, string> = { o: "☐", q: "☐", "¨": "☐", "þ": "☑", "ý": "☒", x: "☒" };

const cleanText = (text: string) =>
  text
    .split("\u0000")
    .join("")
    .replace(/[ﬀ-ﬆ]/g, (m) => LIGATURES[m] ?? m)
    .replace(/ /g, " ");

const BULLET_RE = /^(?:[•◦▪▫●○■□►▸‣⁃∙·❖♦◆◇➢➤➔✓✔]|[-])\s*|^[-–—*]\s+/;
const NUMBER_RE = /^\(?(\d{1,3}|[a-z]|[ivxlc]{1,5})[.)]\s+/i;
const TASK_RE = /^(?:[☐☑☒]|\[[ xX]\])\s*/;

interface Marker {
  ordered: boolean;
  start: number;
  length: number;
  checked?: boolean;
}

function markerOf(text: string): Marker | null {
  const task = TASK_RE.exec(text);
  if (task && text.length > task[0].length) return { ordered: false, start: 1, length: task[0].trimEnd().length, checked: /[☑☒xX]/.test(task[0]) };
  const bullet = BULLET_RE.exec(text);
  if (bullet && text.length > bullet[0].length) return { ordered: false, start: 1, length: bullet[0].trimEnd().length };
  const num = NUMBER_RE.exec(text);
  if (num && text.length > num[0].length) {
    const value = /^\d+$/.test(num[1]) ? Number(num[1]) : /^[a-z]$/i.test(num[1]) ? num[1].toLowerCase().charCodeAt(0) - 96 : 1;
    return { ordered: true, start: value, length: num[0].trimEnd().length };
  }
  return null;
}

const isMarkerOnly = (text: string) => /^(?:[•◦▪▫●○■□►▸‣⁃∙·❖♦◆◇➢➤➔✓✔☐☑☒\-–*]|[-]|\(?(\d{1,3}|[a-z]|[ivxlc]{1,5})[.)])$/i.test(text.trim());

/** Joins the glyphs of one segment into styled text runs, adding spaces from the gaps. */
function segRuns(seg: Seg): TextRun[] {
  const runs: TextRun[] = [];
  let end = -Infinity;
  for (const g of seg.glyphs) {
    let text = g.text;
    const last = runs[runs.length - 1];
    if (last && g.x - end > g.size * 0.14 && !/\s$/.test(last.text) && !/^\s/.test(text)) text = ` ${text}`;
    end = Math.max(end, g.x + g.w);
    if (last && !!last.b === g.b && !!last.i === g.i && !!last.code === g.mono && !!last.s === !!g.s && last.href === g.href) {
      last.text += text;
      continue;
    }
    const next: TextRun = { t: "text", text };
    if (g.b) next.b = true;
    if (g.i) next.i = true;
    if (g.mono) next.code = true;
    if (g.s) next.s = true;
    if (g.href) next.href = g.href;
    runs.push(next);
  }
  return runs;
}

const segText = (seg: Seg) => segRuns(seg).map((r) => r.text).join("");

function lineRuns(line: Line): TextRun[] {
  const runs: TextRun[] = [];
  line.segs.forEach((seg, n) => {
    const parts = segRuns(seg);
    if (n && parts.length) parts[0] = { ...parts[0], text: ` ${parts[0].text.trimStart()}` };
    runs.push(...parts);
  });
  return runs;
}

const lineText = (line: Line) => lineRuns(line).map((r) => r.text).join("");

function lineStyle(line: Line) {
  let total = 0;
  let bold = 0;
  let mono = 0;
  const sizes = new Map<number, number>();
  for (const seg of line.segs) {
    for (const g of seg.glyphs) {
      const n = g.text.replace(/\s/g, "").length;
      total += n;
      if (g.b) bold += n;
      if (g.mono) mono += n;
      const key = Math.round(g.size * 2) / 2;
      sizes.set(key, (sizes.get(key) ?? 0) + n);
    }
  }
  const size = [...sizes].sort((a, b) => b[1] - a[1])[0]?.[0] ?? line.size;
  return { bold: total > 0 && bold / total >= 0.6, mono: total > 0 && mono / total >= 0.8, size, chars: total };
}

/** Groups glyphs into baseline rows, then splits each row at wide gaps into segments. */
function rowsOf(glyphs: Glyph[]): { y: number; size: number; segs: Seg[] }[] {
  const sorted = [...glyphs].sort((a, b) => a.y - b.y || a.x - b.x);
  const rows: { y: number; size: number; glyphs: Glyph[] }[] = [];
  for (const g of sorted) {
    const row = rows[rows.length - 1];
    // Same row: baselines close for both sizes, so small text under a huge title stays its own line,
    // while superscripts and mixed sizes on one baseline still join.
    if (row && Math.abs(g.y - row.y) <= Math.min(0.5 * Math.max(g.size, row.size), 0.8 * Math.min(g.size, row.size))) {
      row.glyphs.push(g);
      if (g.size > row.size * 1.05 && g.text.trim()) {
        row.size = g.size;
        row.y = g.y;
      }
    } else rows.push({ y: g.y, size: g.size, glyphs: [g] });
  }
  return rows.map((row) => {
    const segs: Seg[] = [];
    for (const g of row.glyphs.sort((a, b) => a.x - b.x)) {
      const seg = segs[segs.length - 1];
      const last = seg?.glyphs[seg.glyphs.length - 1];
      if (seg && last) {
        // Fake bold: the same text drawn twice a hair apart.
        if (g.text === last.text && Math.abs(g.x - last.x) < 1.5 && Math.abs(g.y - last.y) < 1.5) {
          last.b = true;
          continue;
        }
        if (g.x - seg.x1 <= 1.4 * Math.max(g.size, seg.size)) {
          seg.glyphs.push(g);
          seg.x1 = Math.max(seg.x1, g.x + g.w);
          seg.size = Math.max(seg.size, g.size);
          continue;
        }
      }
      segs.push({ x0: g.x, x1: g.x + g.w, size: g.size, glyphs: [g] });
    }
    // A bullet or number that sits far from its text belongs to that text.
    if (segs.length >= 2 && isMarkerOnly(segText(segs[0])) && segs[1].x0 - segs[0].x1 < 6 * segs[0].size) {
      const [marker, next] = segs.splice(0, 2);
      segs.unshift({ x0: marker.x0, x1: next.x1, size: Math.max(marker.size, next.size), glyphs: [...marker.glyphs, ...next.glyphs] });
    }
    return { y: row.y, size: row.size, segs };
  });
}

/** Finds the empty vertical channel between two text columns, if the page has one. */
function findGutter(segs: Seg[]): number | null {
  if (segs.length < 12) return null;
  const lo = Math.min(...segs.map((s) => s.x0));
  const hi = Math.max(...segs.map((s) => s.x1));
  const width = hi - lo;
  if (width < 200) return null;
  const narrow = segs.filter((s) => s.x1 - s.x0 < 0.62 * width);
  if (narrow.length < 10) return null;
  const bins = new Uint16Array(Math.ceil(width) + 2);
  for (const s of narrow) for (let x = Math.floor(s.x0 - lo); x <= Math.ceil(s.x1 - lo); x++) bins[x]++;
  const allowed = Math.max(1, Math.floor(narrow.length * 0.03));
  let best: [number, number] | null = null;
  let start = -1;
  for (let x = Math.floor(width * 0.25); x <= Math.ceil(width * 0.75); x++) {
    if (bins[x] <= allowed) {
      if (start < 0) start = x;
    } else if (start >= 0) {
      if (!best || x - start > best[1] - best[0]) best = [start, x];
      start = -1;
    }
  }
  if (start >= 0 && (!best || width * 0.75 - start > best[1] - best[0])) best = [start, Math.ceil(width * 0.75)];
  if (!best || best[1] - best[0] < 7) return null;
  const gutter = lo + (best[0] + best[1]) / 2;
  const left = narrow.filter((s) => s.x1 <= gutter);
  const right = narrow.filter((s) => s.x0 >= gutter);
  if (left.length < 5 || right.length < 5) return null;
  const median = (xs: number[]) => xs.sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? 0;
  // Real columns are filled with prose lines; tables leave short cells.
  const leftFill = median(left.map((s) => s.x1 - s.x0)) / (gutter - lo);
  const rightFill = median(right.map((s) => s.x1 - s.x0)) / (hi - gutter);
  return leftFill > 0.5 && rightFill > 0.5 ? gutter : null;
}

/** Part of a page (from y0 to y1) read as two columns split at x. */
interface Zone {
  y0: number;
  y1: number;
  x: number;
}

type Row = { y: number; size: number; segs: Seg[] };

/**
 * Side-by-side blocks on a page without a page-long gutter (a big title beside a card, text beside a
 * sidebar): a group of rows with an empty vertical channel whose two sides rarely share a baseline.
 * Table rows share their baselines across the channel, so tables are left alone.
 */
function findSideZones(rows: Row[]): Zone[] {
  const segs = rows.flatMap((r) => r.segs);
  if (segs.length < 6) return [];
  const lo = Math.min(...segs.map((s) => s.x0));
  const hi = Math.max(...segs.map((s) => s.x1));
  const width = hi - lo;
  if (width < 200) return [];
  const zones: Zone[] = [];
  // Try a group of rows; if it is not side by side, cut it at its widest vertical gap and try both parts.
  const tryRows = (band: Row[]) => {
    if (band.length < 6) return;
    const zone = sideBySide(band);
    if (zone) {
      zones.push(zone);
      return;
    }
    let at = -1;
    let widest = 0;
    for (let i = 1; i < band.length; i++) {
      const gap = band[i].y - band[i].size - band[i - 1].y;
      if (gap > widest) [at, widest] = [i, gap];
    }
    if (at < 0) return;
    tryRows(band.slice(0, at));
    tryRows(band.slice(at));
  };
  const sideBySide = (band: Row[]): Zone | null => {
    const covered = new Uint8Array(Math.ceil(width) + 1);
    for (const row of band) {
      for (const s of row.segs) {
        const end = Math.min(covered.length - 1, Math.ceil(s.x1 - lo) + 4);
        for (let x = Math.max(0, Math.floor(s.x0 - lo) - 4); x <= end; x++) covered[x] = 1;
      }
    }
    let best: [number, number] | null = null;
    let start = -1;
    const to = Math.ceil(width * 0.85);
    for (let x = Math.floor(width * 0.15); x <= to + 1; x++) {
      if (x <= to && !covered[x]) {
        if (start < 0) start = x;
      } else if (start >= 0) {
        if (!best || x - start > best[1] - best[0]) best = [start, x];
        start = -1;
      }
    }
    if (!best || best[1] - best[0] < 6) return null;
    const x = lo + (best[0] + best[1]) / 2;
    const hasLeft = (r: Row) => r.segs.some((s) => s.x1 <= x);
    const hasRight = (r: Row) => r.segs.some((s) => s.x0 >= x);
    const left = band.filter(hasLeft).length;
    const right = band.filter(hasRight).length;
    const both = band.filter((r) => hasLeft(r) && hasRight(r)).length;
    if (left < 3 || right < 3 || both > 0.4 * Math.min(left, right)) return null;
    // Each side should read as plain lines; several cells per row on a side means a table.
    const cells = (r: Row) => Math.max(r.segs.filter((s) => s.x1 <= x).length, r.segs.filter((s) => s.x0 >= x).length);
    if (band.filter((r) => cells(r) > 1).length > band.length * 0.2) return null;
    const last = band[band.length - 1];
    return { y0: band[0].y - band[0].size, y1: last.y + last.size * 0.3, x };
  };
  tryRows(rows);
  return zones;
}

interface PageResult {
  units: Unit[];
  glyphs: Glyph[];
  chars: number;
  rotated: number;
}

interface FontInfo extends BanglaStats {
  b: boolean;
  i: boolean;
  mono: boolean;
  /** Wingdings and friends. */
  sym: boolean;
  /** Stores Bengali vowel signs in drawn order. */
  visual: boolean;
}

async function readPage(
  page: PDFPageProxy,
  pdfjs: PdfJs,
  n: number,
  fonts: Map<string, FontInfo>,
  shared: Map<string, DocImage | null>,
  photos: PhotoQueue,
  source: RawPdf,
): Promise<PageResult> {
  const viewport = page.getViewport({ scale: 1 });
  const { Util, OPS } = pdfjs;
  const ops = await page.getOperatorList();
  // Marked-content markers come along so ActualText can be matched to the text items.
  const content = await page.getTextContent({ includeMarkedContent: true });
  const annotations = await page.getAnnotations().catch(() => []);

  const links: { x0: number; y0: number; x1: number; y1: number; url: string }[] = [];
  for (const a of annotations as { subtype?: string; url?: string; unsafeUrl?: string; rect?: number[] }[]) {
    const url = a.url ?? a.unsafeUrl;
    if (a.subtype !== "Link" || !url || !a.rect) continue;
    const [x0, y0] = viewport.convertToViewportPoint(a.rect[0], a.rect[1]) as number[];
    const [x1, y1] = viewport.convertToViewportPoint(a.rect[2], a.rect[3]) as number[];
    links.push({ x0: Math.min(x0, x1) - 1, x1: Math.max(x0, x1) + 1, y0: Math.min(y0, y1) - 1, y1: Math.max(y0, y1) + 1, url });
  }

  const fontOf = (name: string) => {
    let info = fonts.get(name);
    if (!info) {
      info = { b: false, i: false, mono: content.styles[name]?.fontFamily === "monospace", sym: false, visual: false, bn: 0, bad: 0, ikar: 0 };
      try {
        if (page.commonObjs.has(name)) {
          const font = page.commonObjs.get(name) as { bold?: boolean; black?: boolean; italic?: boolean; fallbackName?: string; name?: string; isType3Font?: boolean };
          // Most fonts only say their style in the name, e.g. "ABCDEF+Arial-BoldItalicMT".
          const fontName = (font.name ?? "").replace(/^[A-Z]{6}\+/, "");
          const cjk = /gothic|mincho|ming|song|hei|kai|batang|gulim|dotum|meiryo|hiragino|yu(goth|min)|cjk/i.test(fontName);
          info = {
            ...info,
            sym: /dingbat|wingding|webding/i.test(fontName),
            b: !!(font.bold || font.black) || /bold|black|heavy|demi|[-,]bd?$|cmbx|cmssbx|cmb\d/i.test(fontName),
            i: !!font.italic || /italic|oblique|kursiv|[-,]it$|[-,]ital|cmti|cmsl|cmssi/i.test(fontName),
            // Type 3 fonts often have equal widths, which pdf.js reports as monospace; trust only the name there.
            mono: /courier|mono|consol|menlo|inconsolata|cmtt|typewriter|fixed/i.test(fontName) || (!cjk && !font.isType3Font && (info.mono || font.fallbackName === "monospace")),
          };
        }
      } catch {
        // Font not loaded: keep the plain style.
      }
      fonts.set(name, info);
    }
    return info;
  };

  // Drawn shapes: thin bars mark quotes, long thin lines are rules, short ones strike text through.
  const placements: { key: string | null; inline: unknown; box: [number, number, number, number] }[] = [];
  const shapes: Box[] = [];
  let ctm = [1, 0, 0, 1, 0, 0];
  let lineWidth = 1;
  const saved: { ctm: number[]; lineWidth: number }[] = [];
  const boxOf = (m: number[], x0: number, y0: number, x1: number, y1: number): Box => {
    const pts = [
      [x0, y0],
      [x1, y1],
      [x0, y1],
      [x1, y0],
    ].map(([px, py]) => [m[0] * px + m[2] * py + m[4], m[1] * px + m[3] * py + m[5]]);
    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
  };
  for (let k = 0; k < ops.fnArray.length; k++) {
    const fn = ops.fnArray[k];
    const args = ops.argsArray[k] as unknown[];
    if (fn === OPS.save) saved.push({ ctm, lineWidth });
    else if (fn === OPS.restore) ({ ctm, lineWidth } = saved.pop() ?? { ctm, lineWidth });
    else if (fn === OPS.transform) ctm = Util.transform(ctm, args as number[]);
    else if (fn === OPS.setLineWidth) lineWidth = Number(args[0]) || 0.5;
    else if (fn === OPS.paintFormXObjectBegin) {
      saved.push({ ctm, lineWidth });
      if (Array.isArray(args[0])) ctm = Util.transform(ctm, args[0] as number[]);
    } else if (fn === OPS.paintFormXObjectEnd) ({ ctm, lineWidth } = saved.pop() ?? { ctm, lineWidth });
    else if (fn === OPS.constructPath) {
      const [op, , minMax] = args as [number, unknown, ArrayLike<number> | null | undefined];
      if (op === OPS.endPath || !minMax || minMax.length < 4 || shapes.length >= 4000) continue;
      const m = Util.transform(viewport.transform, ctm);
      const box = boxOf(m, minMax[0], minMax[1], minMax[2], minMax[3]);
      if (op !== OPS.fill && op !== OPS.eoFill) {
        const half = (lineWidth * Math.hypot(m[0], m[1])) / 2;
        box.x0 -= half;
        box.x1 += half;
        box.y0 -= half;
        box.y1 += half;
      }
      shapes.push(box);
    } else if (fn === OPS.paintImageXObject || fn === OPS.paintInlineImageXObject) {
      const box = boxOf(Util.transform(viewport.transform, ctm), 0, 0, 1, 1);
      placements.push({
        key: fn === OPS.paintImageXObject ? String(args[0]) : null,
        inline: fn === OPS.paintInlineImageXObject ? args[0] : null,
        box: [box.x0, box.y0, box.x1, box.y1],
      });
    }
  }
  const vbars = shapes.filter((s) => s.x1 - s.x0 <= 4.5 && s.y1 - s.y0 >= 8);
  const hlines = shapes.filter((s) => s.y1 - s.y0 <= 2.5 && s.x1 - s.x0 >= 4);

  const glyphs: Glyph[] = [];
  let rotated = 0;
  let chars = 0;
  // Last piece of text per font, so a word split over two pieces is checked as one.
  const tails = new Map<string, { x: number; y: number; text: string }>();
  const items = content.items as unknown as RawItem[];
  const actual = await actualTextOf(page, items, source, (item) => {
    const m = Util.transform(viewport.transform, item.transform);
    return m[4] + item.width * (viewport.scale || 1);
  });
  for (const raw of items) {
    // A piece that starts with a Bengali vowel sign means the font stores them in drawn order.
    if (typeof raw.str === "string" && !actual.has(raw) && BN_DRAWN.test(raw.str.split("\u0000").join(""))) fontOf(raw.fontName).visual = true;
  }
  for (const raw of items) {
    if (typeof raw.str !== "string" || !raw.str) continue;
    const m = Util.transform(viewport.transform, raw.transform);
    if (Math.abs(m[1]) > Math.abs(m[0]) * 0.05 || m[0] <= 0) {
      if (raw.str.trim()) rotated++;
      continue;
    }
    const size = Math.hypot(m[2], m[3]);
    if (size < 1) continue;
    const font = fontOf(raw.fontName);
    const real = actual.get(raw);
    let text = cleanText(real ? real.text : raw.str);
    // Spaces are worked out from the gaps; a space item can be as wide as a whole table column.
    if (!text.trim()) continue;
    if (font.sym && text.trim().length === 1) text = SYMBOL_MARKS[text.trim()] ?? "•";
    else if (!font.mono) text = unspace(font.visual && !real ? logicalOrder(text) : text);
    const x = m[4];
    const y = m[5];
    const w = Math.max(raw.width * (viewport.scale || 1), real ? real.x1 - x : 0);
    chars += text.trim().length;
    const tail = tails.get(raw.fontName);
    countBangla(font, text, tail && Math.abs(tail.y - y) < size * 0.3 && Math.abs(x - tail.x) < size * 0.4 ? tail.text : " ");
    tails.set(raw.fontName, { x: x + w, y, text });
    const cy = y - size * 0.35;
    const hits = links.filter((l) => cy >= l.y0 && cy <= l.y1 && l.x1 > x && l.x0 < x + w);
    const strikes = hlines.filter((h) => h.y1 - h.y0 <= 1.6 && (h.y0 + h.y1) / 2 > y - size * 0.5 && (h.y0 + h.y1) / 2 < y - size * 0.12 && h.x1 > x && h.x0 < x + w);
    if (!hits.length && !strikes.length) {
      glyphs.push({ x, y, w, size, text, b: font.b, i: font.i, mono: font.mono, font: raw.fontName });
      continue;
    }
    // Part of this text is a link or struck through: guess where each character sits and split it.
    const letters = Array.from(text);
    const widths = letters.map((ch) => {
      const code = winCode(ch.codePointAt(0) ?? 0);
      return code >= 32 ? HELVETICA[code - 32] : 556;
    });
    const scale = w / Math.max(1, widths.reduce((a, b) => a + b, 0));
    let cx = x;
    const pieces: Glyph[] = [];
    for (let k = 0; k < letters.length; k++) {
      const cw = widths[k] * scale;
      const mid = cx + cw / 2;
      const href = hits.find((l) => mid >= l.x0 && mid <= l.x1)?.url;
      const s = strikes.some((h) => mid >= h.x0 && mid <= h.x1);
      const piece = pieces[pieces.length - 1];
      if (piece && piece.href === href && !!piece.s === s) {
        piece.text += letters[k];
        piece.w += cw;
      } else {
        const next: Glyph = { x: cx, y, w: cw, size, text: letters[k], b: font.b, i: font.i, mono: font.mono, font: raw.fontName };
        if (href) next.href = href;
        if (s) next.s = true;
        pieces.push(next);
      }
      cx += cw;
    }
    glyphs.push(...pieces.filter((piece) => piece.text.trim()));
  }

  const pageW = viewport.width;
  const pageH = viewport.height;
  const images: (Omit<PageImage, "col"> & { x0: number; x1: number })[] = [];
  for (const p of placements.slice(0, 60)) {
    const [x0, y0, x1, y1] = p.box;
    const w = x1 - x0;
    const h = y1 - y0;
    if (w < 18 || h < 18) continue;
    if (w * h > pageW * pageH * 0.85 && chars >= 5) continue; // a background behind real text
    // A picture of a line of text with the real text laid over it (OCR, or our own Bangla lines).
    const over = glyphs.filter((g) => g.x + g.w / 2 > x0 && g.x + g.w / 2 < x1 && g.y - g.size * 0.4 > y0 && g.y - g.size * 0.4 < y1);
    if (over.length && h <= 3.5 * Math.max(...over.map((g) => g.size))) continue;
    // Pictures used on many pages (logos, slide backgrounds) are decoded once.
    const sharedKey = p.key?.startsWith("g_") ? p.key : null;
    let image = sharedKey ? shared.get(sharedKey) : undefined;
    if (image === undefined) {
      const obj = p.key ? await pageObject(page, p.key) : p.inline;
      image = await toDocImage(obj, w, photos);
      if (sharedKey) shared.set(sharedKey, image);
    }
    if (!image) continue;
    const margin = y1 < pageH * 0.12 || y0 > pageH * 0.88;
    images.push({ page: n, y: y0, bottom: y1, key: `${Math.round(x0)}:${Math.round(y0)}:${Math.round(w)}`, margin, image, x0, x1 });
  }

  // Rows → (maybe) columns → lines in reading order.
  const rows = rowsOf(glyphs);
  const gutter = findGutter(rows.flatMap((r) => r.segs));
  const zones: Zone[] = gutter === null ? findSideZones(rows) : [{ y0: -Infinity, y1: Infinity, x: gutter }];
  const zoneAt = (y: number) => zones.findIndex((z) => y >= z.y0 && y <= z.y1);
  const colIn = (x0: number, x1: number, y: number) => {
    const z = zones[zoneAt(y)];
    return !z || (x0 < z.x - 1 && x1 > z.x + 1) ? 0 : (x0 + x1) / 2 < z.x ? 1 : 2;
  };
  const lines: Line[] = [];
  for (const row of rows) {
    const groups: Record<number, Seg[]> = {};
    for (const seg of row.segs) (groups[colIn(seg.x0, seg.x1, row.y)] ??= []).push(seg);
    for (const [col, segs] of Object.entries(groups)) {
      lines.push({
        page: n,
        col: Number(col),
        y: row.y,
        x0: Math.min(...segs.map((s) => s.x0)),
        x1: Math.max(...segs.map((s) => s.x1)),
        size: Math.max(...segs.map((s) => s.size)),
        segs,
        colL: 0,
        colR: 0,
        pageH,
      });
    }
  }
  const columns = new Map<string, Line[]>();
  for (const l of lines) {
    const key = `${l.col === 0 ? -1 : zoneAt(l.y)}:${l.col}`;
    columns.set(key, [...(columns.get(key) ?? []), l]);
  }
  for (const inCol of columns.values()) {
    const colL = Math.min(...inCol.map((l) => l.x0));
    const colR = Math.max(...inCol.map((l) => l.x1));
    for (const l of inCol) {
      l.colL = colL;
      l.colR = colR;
    }
  }

  // Block quotes: lines with a thin bar just to their left (and no box edge to their right).
  const overlapsLine = (b: Box, l: Line) => b.y0 <= l.y + l.size * 0.25 && b.y1 >= l.y - l.size;
  const quoted = new Map<Box, Line[]>();
  for (const l of lines) {
    if (l.segs.length > 1) continue;
    const bar = vbars.find((b) => overlapsLine(b, l) && l.x0 - b.x1 >= 1.5 && l.x0 - b.x1 <= 30);
    if (!bar || vbars.some((b) => b !== bar && b.x0 > l.x0 && b.x0 < l.colR + 12 && overlapsLine(b, l))) continue;
    quoted.set(bar, [...(quoted.get(bar) ?? []), l]);
  }
  for (const marked of quoted.values()) {
    // A bar beside most of the page is a page decoration, not a quote.
    if (lines.length > 8 && marked.length > lines.length * 0.7) continue;
    for (const l of marked) l.quote = true;
  }

  // Horizontal rules: long lines with clear space around them, not part of a table.
  const rules: { y: number; x0: number; x1: number }[] = [];
  if (lines.length) {
    const textW = Math.max(...lines.map((l) => l.x1)) - Math.min(...lines.map((l) => l.x0));
    for (const h of hlines) {
      const mid = (h.y0 + h.y1) / 2;
      if (h.x1 - h.x0 < textW * 0.4 || rules.some((r) => Math.abs(r.y - mid) < 3)) continue;
      const across = lines.filter((l) => l.x1 > h.x0 && l.x0 < h.x1);
      if (across.some((l) => mid > l.y - l.size - 5 && mid < l.y + l.size * 0.3 + 5)) continue;
      if (vbars.some((b) => b.x1 >= h.x0 - 1 && b.x0 <= h.x1 + 1 && b.y0 <= mid + 1 && b.y1 >= mid - 1)) continue;
      const above = across.filter((l) => l.y < mid).sort((a, b) => b.y - a.y)[0];
      const below = across.filter((l) => l.y > mid).sort((a, b) => a.y - b.y)[0];
      const tableRow = (l: Line | undefined) => !!l && l.segs.length > 1 && Math.abs(l.y - mid) < 3 * l.size;
      if (tableRow(above) || tableRow(below)) continue;
      if (mid < pageH * 0.08 || mid > pageH * 0.92) continue;
      rules.push({ y: mid, x0: h.x0, x1: h.x1 });
    }
  }

  const placed: Unit[] = [
    ...lines.map((line): Unit => ({ kind: "line", line })),
    ...images.map((img): Unit => ({
      kind: "image",
      img: { page: img.page, col: colIn(img.x0, img.x1, (img.y + img.bottom) / 2), y: img.y, bottom: img.bottom, key: img.key, margin: img.margin, image: img.image },
    })),
    ...rules.map((r): Unit => ({ kind: "rule", rule: { page: n, col: colIn(r.x0, r.x1, r.y), y: r.y } })),
  ];
  const yOf = (u: Unit) => (u.kind === "line" ? u.line.y - u.line.size : u.kind === "image" ? u.img.y : u.rule.y);
  const colOf = (u: Unit) => (u.kind === "line" ? u.line.col : u.kind === "image" ? u.img.col : u.rule.col);
  const zoneOf = (u: Unit) => zoneAt(u.kind === "line" ? u.line.y : u.kind === "image" ? (u.img.y + u.img.bottom) / 2 : u.rule.y);
  const byY = placed.sort((a, b) => yOf(a) - yOf(b));
  const units: Unit[] = [];
  const read = new Set<number>();
  for (const u of byY) {
    const zone = zoneOf(u);
    if (zone < 0) {
      units.push(u);
      continue;
    }
    if (read.has(zone)) continue;
    read.add(zone);
    // Whole-width lines split a zone into bands; inside a band read the left column, then the right.
    const inZone = byY.filter((v) => zoneOf(v) === zone);
    let from = -Infinity;
    for (const full of [...inZone.filter((v) => colOf(v) === 0), null]) {
      const to = full ? yOf(full) : Infinity;
      for (const col of [1, 2]) units.push(...inZone.filter((v) => colOf(v) === col && yOf(v) >= from && yOf(v) < to));
      if (full) units.push(full);
      from = to;
    }
  }
  return { units, glyphs, chars, rotated };
}

function pageObject(page: PDFPageProxy, key: string): Promise<unknown> {
  for (const pool of [page.objs, page.commonObjs]) {
    try {
      if (pool.has(key)) return Promise.resolve(pool.get(key));
    } catch {
      // try the next pool
    }
  }
  const pool = key.startsWith("g_") ? page.commonObjs : page.objs;
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), 4000);
    try {
      pool.get(key, (data: unknown) => {
        clearTimeout(timer);
        resolve(data);
      });
    } catch {
      clearTimeout(timer);
      resolve(null);
    }
  });
}

/**
 * Photos turned into JPEG by the browser. Its encoder is slow while the window is hidden or covered
 * (about a second a call) but runs many calls at once, so encodes are started here and collected later.
 */
class PhotoQueue {
  private running: Promise<void>[] = [];

  async add(job: Promise<void>) {
    this.running.push(job);
    // Each waiting photo holds a full canvas, so only a few run at a time.
    if (this.running.length >= 8) await this.running.shift();
  }

  async done() {
    await Promise.all(this.running.splice(0));
  }
}

/** Copies a decoded pdf.js picture into a PNG (or JPEG for big photos). */
async function toDocImage(obj: unknown, widthPt: number, photos: PhotoQueue): Promise<DocImage | null> {
  const img = obj as { bitmap?: CanvasImageSource; data?: Uint8Array | Uint8ClampedArray; kind?: number; width?: number; height?: number } | null;
  if (!img?.width || !img.height) return null;
  const scale = Math.min(1, 2400 / Math.max(img.width, img.height));
  const canvas = makeCanvas(img.width * scale, img.height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  if (img.bitmap) ctx.drawImage(img.bitmap, 0, 0, canvas.width, canvas.height);
  else if (img.data) {
    const full = scale === 1 ? canvas : makeCanvas(img.width, img.height);
    const fctx = full.getContext("2d");
    if (!fctx) return null;
    const out = fctx.createImageData(img.width, img.height);
    const dst = out.data;
    const src = img.data;
    const px = img.width * img.height;
    if (img.kind === 1) {
      const stride = (img.width + 7) >> 3;
      for (let y = 0; y < img.height; y++) {
        for (let x = 0; x < img.width; x++) {
          const on = (src[y * stride + (x >> 3)] >> (7 - (x & 7))) & 1;
          const p = (y * img.width + x) * 4;
          dst[p] = dst[p + 1] = dst[p + 2] = on ? 255 : 0;
          dst[p + 3] = 255;
        }
      }
    } else if (img.kind === 2) {
      for (let p = 0; p < px; p++) {
        dst[p * 4] = src[p * 3];
        dst[p * 4 + 1] = src[p * 3 + 1];
        dst[p * 4 + 2] = src[p * 3 + 2];
        dst[p * 4 + 3] = 255;
      }
    } else dst.set(src.subarray(0, dst.length));
    fctx.putImageData(out, 0, 0);
    if (full !== canvas) ctx.drawImage(full, 0, 0, canvas.width, canvas.height);
  } else return null;
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  let alpha = false;
  for (let p = 3; p < pixels.length; p += 4) {
    if (pixels[p] < 250) {
      alpha = true;
      break;
    }
  }
  const { width, height } = canvas;
  if (alpha || width * height <= 160000) {
    return { mime: "image/png", data: await encodePng(pixels, width, height), width, height, alt: "", widthPt };
  }
  // A big opaque picture is most likely a photo: JPEG keeps it small. The bytes are filled in when ready.
  const image: DocImage = { mime: "image/jpeg", data: new Uint8Array(0), width, height, alt: "", widthPt };
  await photos.add(
    canvasBytes(canvas, "image/jpeg", 0.9).then(
      (data) => {
        image.data = data;
      },
      async () => {
        image.mime = "image/png";
        image.data = await encodePng(pixels, width, height);
      },
    ),
  );
  return image;
}

/** Text that repeats at the top or bottom of most pages (running headers, footers, page numbers). */
function removeRunningLines(pages: Unit[][]): Unit[][] {
  const key = (line: Line) =>
    lineText(line)
      .replace(/\d+/g, "#")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();
  const zone = (line: Line) => line.y < line.pageH * 0.1 || line.y - line.size > line.pageH * 0.9;
  const pageNumber = /^(page\s*)?[-–—]?\s*(\d{1,4}|[ivxlc]{1,6})\s*[-–—]?(\s*(of|\/)\s*\d{1,4})?$/i;
  const seen = new Map<string, Set<number>>();
  pages.forEach((units, p) => {
    for (const u of units) {
      if (u.kind === "line" && zone(u.line)) {
        const k = key(u.line);
        if (!seen.has(k)) seen.set(k, new Set());
        seen.get(k)!.add(p);
      }
    }
  });
  // A logo in the same spot of the header or footer on several pages.
  const imageSeen = new Map<string, number>();
  for (const units of pages) {
    for (const u of units) if (u.kind === "image" && u.img.margin) imageSeen.set(u.img.key, (imageSeen.get(u.img.key) ?? 0) + 1);
  }
  // The same picture in the same spot on most pages is template decoration (slide backgrounds, corner shapes).
  const sig = (img: PageImage) => `${img.key}|${img.image.width}x${img.image.height}|${img.image.data.length}`;
  const repeated = new Map<string, number>();
  for (const units of pages) {
    const onPage = new Set<string>();
    for (const u of units) if (u.kind === "image") onPage.add(sig(u.img));
    for (const s of onPage) repeated.set(s, (repeated.get(s) ?? 0) + 1);
  }
  const decoration = pages.length >= 4 ? Math.ceil(pages.length * 0.5) : Infinity;
  const needed = Math.max(2, Math.ceil(pages.length * 0.4));
  return pages.map((units) =>
    units.filter((u) => {
      if (u.kind === "image") {
        if (u.img.margin && (imageSeen.get(u.img.key) ?? 0) >= 2) return false;
        return (repeated.get(sig(u.img)) ?? 0) < decoration;
      }
      if (u.kind === "rule") return true;
      if (!zone(u.line)) return true;
      const text = lineText(u.line).trim();
      if (pageNumber.test(text)) return false;
      return !(pages.length >= 2 && (seen.get(key(u.line))?.size ?? 0) >= needed);
    }),
  );
}

interface Draft {
  kind: "text" | "item" | "code";
  lines: Line[];
  size: number;
  bold: boolean;
  textX: number;
  marker?: Marker & { x: number };
  breaks: boolean[];
  quote: boolean;
}

const SENTENCE_END = /[.!?:;।]["'”’)\]]*$/;

function buildBlocks(units: Unit[], body: number, ratio: number): Block[] {
  type Piece =
    | { kind: "draft"; draft: Draft }
    | { kind: "table"; rows: Inline[][][]; align: Align[] }
    | { kind: "image"; image: DocImage }
    | { kind: "rule" };
  const pieces: Piece[] = [];
  let draft: Draft | null = null;
  const close = () => {
    if (draft) pieces.push({ kind: "draft", draft });
    draft = null;
  };
  const lines = units.map((u) => (u.kind === "line" ? u.line : null));

  // Tables: runs of lines with several aligned segments in the same column.
  const tableEnd = (start: number): number => {
    const first = lines[start];
    if (!first || first.segs.length < 2) return start;
    let end = start;
    let multi = 0;
    let k = start;
    while (k < lines.length) {
      const l = lines[k];
      const prev = lines[k - 1];
      if (!l || l.page !== first.page || l.col !== first.col) break;
      if (k > start && prev && l.y - prev.y > 3.2 * l.size) break;
      if (l.segs.length >= 2) {
        multi++;
        end = k + 1;
      } else {
        const next = lines[k + 1];
        const wraps = prev && l.y - prev.y <= 1.6 * l.size && l.x0 > first.x0 + 2 * l.size;
        if (!(wraps || (next && next.segs.length >= 2 && next.page === l.page && next.y - l.y <= 2.5 * l.size))) break;
        if (wraps) end = k + 1;
      }
      k++;
    }
    const cols = Math.max(...lines.slice(start, end).map((l) => l?.segs.length ?? 0));
    return multi >= 3 || (multi >= 2 && cols >= 3) ? end : start;
  };

  for (let k = 0; k < units.length; k++) {
    const unit = units[k];
    if (unit.kind === "image") {
      close();
      pieces.push({ kind: "image", image: unit.img.image });
      continue;
    }
    if (unit.kind === "rule") {
      close();
      pieces.push({ kind: "rule" });
      continue;
    }
    const end = tableEnd(k);
    if (end > k) {
      close();
      pieces.push({ kind: "table", ...tableRows(lines.slice(k, end) as Line[]) });
      k = end - 1;
      continue;
    }
    const line = unit.line;
    const style = lineStyle(line);
    const text = lineText(line).trim();
    if (!text) continue;
    const marker = style.mono ? null : markerOf(text);
    if (draft && continues(draft, line, style, text, !!marker, body, ratio)) {
      const prev = draft.lines[draft.lines.length - 1];
      const prevText = lineText(prev).trim();
      const width = prev.colR - prev.colL;
      draft.breaks.push(
        draft.kind !== "code" && prev.x1 - prev.colL < width * 0.6 && !/[-­]$/.test(prevText) && !SENTENCE_END.test(prevText) && line.x1 - line.colL < width * 0.6,
      );
      draft.lines.push(line);
      continue;
    }
    close();
    let textX = line.x0;
    if (marker) {
      let count = 0;
      for (const g of line.segs[0].glyphs) {
        if (count >= marker.length) {
          textX = g.x;
          break;
        }
        count += g.text.length;
        textX = g.x + (g.w * Math.min(1, (marker.length - count + g.text.length) / Math.max(1, g.text.length)));
      }
    }
    draft = {
      kind: style.mono ? "code" : marker ? "item" : "text",
      lines: [line],
      size: style.size,
      bold: style.bold,
      textX,
      marker: marker ? { ...marker, x: line.x0 } : undefined,
      breaks: [],
      quote: !!line.quote,
    };
  }
  close();
  return assemble(pieces, body);
}

function continues(draft: Draft, line: Line, style: ReturnType<typeof lineStyle>, text: string, marker: boolean, body: number, ratio: number) {
  const prev = draft.lines[draft.lines.length - 1];
  if (line.page !== prev.page || line.col !== prev.col || !!line.quote !== draft.quote) return false;
  const gap = line.y - prev.y;
  if (gap <= 0) return false;
  const pitch = draft.size * ratio;
  if ((draft.kind === "code") !== style.mono) return false;
  if (draft.kind === "code") return gap <= pitch * 2.6;
  if (marker) return false;
  if (Math.abs(style.size - draft.size) > Math.max(0.8, draft.size * 0.08)) return false;
  if (gap > Math.max(pitch * 1.3, draft.size * 1.45)) return false;
  const width = line.colR - line.colL;
  const prevText = lineText(prev).trim();
  const prevShort = prev.x1 < line.colR - Math.max(4 * draft.size, width * 0.12);
  const lineShort = line.x1 < line.colR - Math.max(4 * draft.size, width * 0.12);
  if (style.bold !== draft.bold && (prevShort || lineShort || draft.lines.length === 1)) return false;
  if (draft.kind === "item") {
    if (line.x0 < draft.textX - 3 || line.x0 > draft.textX + 3 * draft.size) return false;
  } else {
    const left = draft.lines.length > 1 ? Math.min(...draft.lines.slice(1).map((l) => l.x0)) : line.colL;
    if (line.x0 - left > 0.9 * draft.size && Math.abs(prev.x0 - left) < 2 && !prevShort) return false;
  }
  const widest = Math.max(...draft.lines.map((l) => l.x1));
  if (SENTENCE_END.test(prevText) && prev.x1 < widest - Math.max(5 * draft.size, width * 0.15)) return false;
  return !!text;
}

function tableRows(lines: Line[]): { rows: Inline[][][]; align: Align[] } {
  const maxSegs = Math.max(...lines.map((l) => l.segs.length));
  const ranges = lines
    .filter((l) => l.segs.length === maxSegs)
    .flatMap((l) => l.segs.map((s) => [s.x0, s.x1] as [number, number]))
    .sort((a, b) => a[0] - b[0]);
  const cols: [number, number][] = [];
  for (const r of ranges) {
    const last = cols[cols.length - 1];
    if (last && r[0] <= last[1] + 2) last[1] = Math.max(last[1], r[1]);
    else cols.push([...r]);
  }
  const colOf = (seg: Seg) => {
    let best = 0;
    let bestScore = -Infinity;
    cols.forEach(([a, b], c) => {
      const overlap = Math.min(b, seg.x1) - Math.max(a, seg.x0);
      const score = overlap > 0 ? overlap : -Math.abs((a + b) / 2 - (seg.x0 + seg.x1) / 2);
      if (score > bestScore) {
        bestScore = score;
        best = c;
      }
    });
    return best;
  };
  const rows: Inline[][][] = [];
  // Where each cell's text starts and ends, per row and column, to tell right / centre alignment.
  const edges: [number, number][][][] = [];
  let prev: Line | null = null;
  for (const line of lines) {
    const cells: Inline[][] = cols.map(() => []);
    const spans: [number, number][][] = cols.map(() => []);
    for (const seg of line.segs) {
      const c = colOf(seg);
      if (cells[c].length) cells[c].push({ t: "text", text: " " });
      cells[c].push(...segRuns(seg));
      spans[c].push([seg.x0, seg.x1]);
    }
    const last = rows[rows.length - 1];
    // A wrapped cell continues the row above when the first column is empty.
    if (last && prev && !cells[0].length && line.y - prev.y <= 1.6 * line.size) {
      cells.forEach((cell, c) => {
        if (!cell.length) return;
        if (last[c].length) last[c].push({ t: "text", text: " " });
        last[c].push(...cell);
      });
    } else {
      rows.push(cells);
      edges.push(spans);
    }
    prev = line;
  }
  // The header row is usually bold already; Markdown and Word make header cells bold anyway.
  const head = rows[0]?.flat().filter((r): r is TextRun => r.t === "text" && !!r.text.trim()) ?? [];
  if (head.length && head.every((r) => r.b)) {
    for (const cell of rows[0]) for (const run of cell) if (run.t === "text") delete run.b;
  }
  const align: Align[] = cols.map((_, c) => {
    // Header included: numbers of the same width only show their alignment against the header.
    const body = edges.map((row) => row[c]).filter((spans) => spans.length === 1).map((spans) => spans[0]);
    if (body.length < 2) return null;
    const spread = (values: number[]) => Math.max(...values) - Math.min(...values);
    const left = spread(body.map((b) => b[0]));
    if (left <= 1.5) return null;
    if (spread(body.map((b) => b[1])) <= 1.5) return "right";
    if (spread(body.map((b) => (b[0] + b[1]) / 2)) <= 1.5) return "center";
    return null;
  });
  return { rows, align };
}

function joinLines(draft: Draft): Inline[] {
  const out: Inline[] = [];
  draft.lines.forEach((line, n) => {
    const runs = lineRuns(line).map((r) => ({ ...r }));
    if (n === 0 && draft.marker) {
      // drop the bullet or number itself
      let cut = draft.marker.length;
      while (cut > 0 && runs.length) {
        const first = runs[0];
        const trimmed = first.text.trimStart();
        const take = Math.min(trimmed.length, cut);
        first.text = trimmed.slice(take);
        cut -= take;
        if (!first.text.trim()) runs.shift();
      }
      if (runs[0]) runs[0].text = runs[0].text.trimStart();
    }
    if (n > 0) {
      const last = out[out.length - 1];
      const nextText = runs.map((r) => r.text).join("").trimStart();
      if (last?.t === "text") {
        const trimmed = last.text.replace(/\s+$/, "");
        const hyphen = /[\p{L}]-$/u.test(trimmed) && /^\p{Ll}/u.test(nextText);
        const soft = /­$/.test(trimmed);
        const cjk = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]$/u.test(trimmed) && /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(nextText);
        if (hyphen || soft) last.text = trimmed.slice(0, -1);
        else if (draft.breaks[n - 1]) {
          last.text = trimmed;
          out.push({ t: "br" });
        } else last.text = cjk ? trimmed : `${trimmed} `;
      }
      if (runs[0]) runs[0].text = runs[0].text.trimStart();
    }
    out.push(...runs);
  });
  return out;
}

function codeText(draft: Draft): string {
  const glyphs = draft.lines.flatMap((l) => l.segs.flatMap((s) => s.glyphs));
  const charW = glyphs.reduce((sum, g) => sum + g.w, 0) / Math.max(1, glyphs.reduce((sum, g) => sum + g.text.length, 0)) || draft.size * 0.6;
  const left = Math.min(...draft.lines.map((l) => l.x0));
  const pitch = draft.size * 1.2;
  const out: string[] = [];
  draft.lines.forEach((line, n) => {
    if (n) {
      const blank = Math.round((line.y - draft.lines[n - 1].y) / pitch) - 1;
      for (let b = 0; b < Math.min(2, blank); b++) out.push("");
    }
    let text = "";
    let cursor = left;
    for (const g of line.segs.flatMap((s) => s.glyphs)) {
      const spaces = Math.round((g.x - cursor) / charW);
      if (spaces > 0 && !text.endsWith(" ")) text += " ".repeat(spaces);
      text += g.text;
      cursor = g.x + g.w;
    }
    out.push(text.replace(/\s+$/, ""));
  });
  return out.join("\n");
}

function assemble(
  pieces: ({ kind: "draft"; draft: Draft } | { kind: "table"; rows: Inline[][][]; align: Align[] } | { kind: "image"; image: DocImage } | { kind: "rule" })[],
  body: number,
): Block[] {
  // Heading sizes become levels: the biggest is level 1.
  const isHeading = (d: Draft, prev: Draft | null) => {
    if (d.kind === "code" || d.quote) return false;
    const text = d.lines.map(lineText).join(" ").trim();
    if (!/\p{L}/u.test(text)) return false;
    if (d.size >= body * 1.15 && text.length <= 250) return true;
    const prevEnded = !prev || prev.kind !== "text" || SENTENCE_END.test(lineText(prev.lines[prev.lines.length - 1]).trim()) || prev.bold;
    return d.bold && d.size >= body * 0.9 && text.length <= 120 && d.lines.length <= 2 && !/[.,;]$/.test(text) && prevEnded;
  };
  const drafts = pieces.flatMap((p) => (p.kind === "draft" ? [p.draft] : []));
  const headingSet = new Set<Draft>();
  drafts.forEach((d, n) => {
    if (isHeading(d, drafts[n - 1] ?? null)) headingSet.add(d);
  });
  const sizes = [...new Set([...headingSet].filter((d) => d.size >= body * 1.15).map((d) => Math.round(d.size)))].sort((a, b) => b - a);
  const levelOf = (d: Draft) => {
    const rank = sizes.indexOf(Math.round(d.size));
    return Math.min(6, rank >= 0 ? rank + 1 : sizes.length + 1);
  };

  const blocks: Block[] = [];
  type ListBlock = Extract<Block, { t: "list" }>;
  let lists: { x: number; list: ListBlock }[] = [];
  let lastItem: { draft: Draft; blocks: Block[] } | null = null;
  let lastPara: { draft: Draft; block: Extract<Block, { t: "para" }> } | null = null;
  let lastHeading: { draft: Draft; block: Extract<Block, { t: "heading" }> } | null = null;
  let quote: { blocks: Block[]; last: Line } | null = null;

  for (const piece of pieces) {
    if (piece.kind !== "draft" || !piece.draft.quote) quote = null;
    if (piece.kind === "rule") {
      lists = [];
      lastItem = lastPara = lastHeading = null;
      blocks.push({ t: "rule" });
      continue;
    }
    if (piece.kind === "image") {
      lists = [];
      lastItem = lastPara = lastHeading = null;
      blocks.push({ t: "image", image: piece.image });
      continue;
    }
    if (piece.kind === "table") {
      lists = [];
      lastItem = lastPara = lastHeading = null;
      blocks.push({ t: "table", rows: piece.rows, header: true, align: piece.align });
      continue;
    }
    const d = piece.draft;
    const first = d.lines[0];
    if (d.quote) {
      lists = [];
      lastItem = lastPara = lastHeading = null;
      // Quote lines next to each other (or across a page break) make one quote.
      if (!quote || (first.page === quote.last.page && first.y - quote.last.y > 4 * d.size)) {
        const block: Extract<Block, { t: "quote" }> = { t: "quote", blocks: [] };
        blocks.push(block);
        quote = { blocks: block.blocks, last: first };
      }
      const content = joinLines(d);
      const inner = quote.blocks[quote.blocks.length - 1];
      if (d.marker) {
        const item = { blocks: [{ t: "para", content } as Block], ...(d.marker.checked !== undefined ? { checked: d.marker.checked } : {}) };
        if (inner?.t === "list" && inner.ordered === d.marker.ordered) inner.items.push(item);
        else quote.blocks.push({ t: "list", ordered: d.marker.ordered, start: d.marker.start, items: [item] });
      } else if (d.kind === "code") quote.blocks.push({ t: "code", lang: "", text: codeText(d) });
      else quote.blocks.push({ t: "para", content });
      quote.last = d.lines[d.lines.length - 1];
      continue;
    }
    if (d.kind === "code") {
      lists = [];
      lastItem = lastPara = lastHeading = null;
      blocks.push({ t: "code", lang: "", text: codeText(d) });
      continue;
    }
    if (headingSet.has(d)) {
      const level = levelOf(d);
      const prevLine = lastHeading?.draft.lines[lastHeading.draft.lines.length - 1];
      // A title broken over several lines is one heading.
      if (lastHeading && prevLine && levelOf(lastHeading.draft) === level && prevLine.page === first.page && first.y - prevLine.y <= 1.7 * d.size) {
        lastHeading.block.content.push({ t: "text", text: " " }, ...joinLines(d));
        lastHeading.draft = d;
        continue;
      }
      lists = [];
      lastItem = lastPara = null;
      const block: Extract<Block, { t: "heading" }> = { t: "heading", level, content: joinLines(d) };
      blocks.push(block);
      lastHeading = { draft: d, block };
      continue;
    }
    lastHeading = null;
    if (d.kind === "item" && d.marker) {
      const x = d.marker.x;
      while (lists.length && lists[lists.length - 1].x > x + 3) lists.pop();
      let top = lists[lists.length - 1];
      if (top && Math.abs(top.x - x) <= 3 && top.list.ordered !== d.marker.ordered) {
        lists.pop();
        top = lists[lists.length - 1];
      }
      if (!top || x > top.x + 3) {
        const list: ListBlock = { t: "list", ordered: d.marker.ordered, start: d.marker.start, items: [] };
        const parent = top?.list.items[top.list.items.length - 1];
        if (parent) parent.blocks.push(list);
        else blocks.push(list);
        top = { x, list };
        lists.push(top);
      }
      const item = { blocks: [{ t: "para", content: joinLines(d) } as Block], ...(d.marker.checked !== undefined ? { checked: d.marker.checked } : {}) };
      top.list.items.push(item);
      lastItem = { draft: d, blocks: item.blocks };
      lastPara = null;
      continue;
    }
    // A paragraph indented under a list item belongs to that item.
    const anchor = lastItem?.draft;
    if (anchor && first.page === anchor.lines[anchor.lines.length - 1].page && first.col === anchor.lines[0].col && Math.abs(first.x0 - anchor.textX) <= 4) {
      lastItem!.blocks.push({ t: "para", content: joinLines(d) });
      continue;
    }
    lists = [];
    lastItem = null;
    // A paragraph cut by a page or column break continues on the next page.
    if (lastPara) {
      const prev = lastPara.draft;
      const prevLast = prev.lines[prev.lines.length - 1];
      const prevText = lineText(prevLast).trim();
      const nextText = lineText(first).trim();
      const moved = first.page !== prevLast.page || first.col !== prevLast.col;
      // A paragraph cut by the break fills its last line; a short last line means it ended there.
      const full = prevLast.x1 >= prevLast.colR - Math.max(4 * prev.size, (prevLast.colR - prevLast.colL) * 0.15);
      if (moved && full && Math.abs(prev.size - d.size) < 0.6 && prev.bold === d.bold && !SENTENCE_END.test(prevText) && (/^\p{Ll}/u.test(nextText) || /[\p{L},\-]$/u.test(prevText))) {
        const merged = joinLines({ ...d, lines: [prevLast, ...d.lines], breaks: [false, ...d.breaks] });
        const own = lineRuns(prevLast).length;
        lastPara.block.content = [...lastPara.block.content.slice(0, lastPara.block.content.length - own), ...merged];
        lastPara.draft = { ...d, lines: [...prev.lines, ...d.lines] };
        continue;
      }
    }
    const block: Extract<Block, { t: "para" }> = { t: "para", content: joinLines(d) };
    blocks.push(block);
    lastPara = { draft: d, block };
  }
  return blocks;
}

export async function readPdf(bytes: Bytes, options: ReadOptions): Promise<{ title: string; blocks: Block[]; warnings: string[]; pages: number }> {
  const pdfjs = await loadPdfJs(options);
  const base = options.pdf?.assetsUrl ?? `https://cdn.jsdelivr.net/npm/pdfjs-dist@${pdfjs.version}/`;
  const task = pdfjs.getDocument({
    data: bytes.slice(),
    password: options.password,
    cMapUrl: `${base}cmaps/`,
    cMapPacked: true,
    standardFontDataUrl: `${base}standard_fonts/`,
    wasmUrl: `${base}wasm/`,
    iccUrl: `${base}iccs/`,
    isEvalSupported: false,
    disableFontFace: true,
    // Keeps each font's real name, which is where "Bold" and "Italic" are written.
    fontExtraProperties: true,
    enableXfa: false,
    verbosity: 0,
  } as Parameters<PdfJs["getDocument"]>[0]);
  const abort = () => void task.destroy();
  options.signal?.addEventListener("abort", abort);
  let doc: Awaited<typeof task.promise>;
  try {
    doc = await task.promise;
  } catch (error) {
    options.signal?.removeEventListener("abort", abort);
    const e = error as { name?: string; code?: number; message?: string };
    if (options.signal?.aborted) throw new ConvertError("Cancelled.", "cancelled");
    if (e?.name === "PasswordException") {
      throw e.code === 2
        ? new ConvertError("That password is not right. Try again.", "wrong-password")
        : new ConvertError("This PDF is locked with a password.", "password");
    }
    throw new ConvertError(e?.name === "InvalidPDFException" ? "This PDF is damaged or not really a PDF." : `The PDF could not be opened (${e?.message ?? "unknown error"}).`);
  }
  const warnings: string[] = [];
  try {
    const fonts = new Map<string, FontInfo>();
    const shared = new Map<string, DocImage | null>();
    const photos = new PhotoQueue();
    const source = new RawPdf(bytes);
    const pages: Unit[][] = [];
    const pageGlyphs: Glyph[][] = [];
    const scanned: number[] = [];
    let rotated = 0;
    for (let n = 1; n <= doc.numPages; n++) {
      if (options.signal?.aborted) throw new ConvertError("Cancelled.", "cancelled");
      const page = await doc.getPage(n);
      const result = await readPage(page, pdfjs, n, fonts, shared, photos, source);
      if (result.chars < 5) scanned.push(n);
      rotated += result.rotated;
      pages.push(result.units);
      pageGlyphs.push(result.glyphs);
      page.cleanup();
      options.onProgress?.(n, doc.numPages);
    }
    await photos.done();

    // Bangla text the PDF stores with the wrong letters is read again from the page image.
    const broken = new Set([...fonts].filter(([, info]) => banglaBroken(info)).map(([name]) => name));
    if (broken.size) {
      const jobs: OcrPage[] = pageGlyphs
        .map((glyphs, k) => ({ n: k + 1, glyphs, broken: new Set<Glyph>(glyphs.filter((g) => g.font && broken.has(g.font))) }))
        .filter((job) => job.broken.size);
      const where = jobs.length === doc.numPages ? "" : ` on page${jobs.length > 1 ? "s" : ""} ${shortList(jobs.map((j) => j.n))}`;
      const cause = `The Bangla text${where} is stored with the wrong letters inside this PDF (the program that made it saved a broken character map)`;
      if (options.pdf?.ocr === false) warnings.push(`${cause}, so it may come out garbled. Turn OCR on to read it from the page image instead.`);
      else {
        try {
          await readBrokenText(doc, jobs, options);
          warnings.push(`${cause}, so it was read from the page image instead (OCR). OCR can get a letter or number wrong, so check names and figures.`);
        } catch (error) {
          if (options.signal?.aborted || (error instanceof ConvertError && error.code === "cancelled")) throw new ConvertError("Cancelled.", "cancelled");
          warnings.push(`${cause}, and the text reader (OCR) could not run (it loads from the internet the first time), so it may come out garbled.`);
        }
        // Pieces whose text moved into a neighbour are empty now.
        for (const units of pages) {
          for (const u of units) {
            if (u.kind !== "line") continue;
            for (const seg of u.line.segs) seg.glyphs = seg.glyphs.filter((g) => g.text);
            u.line.segs = u.line.segs.filter((seg) => seg.glyphs.length);
          }
          const kept = units.filter((u) => u.kind !== "line" || u.line.segs.length);
          units.splice(0, units.length, ...kept);
        }
      }
    }
    const clean = removeRunningLines(pages);
    const all = clean.flat();

    // The most common text size is the body size; its line spacing tells paragraphs apart.
    const sizes = new Map<number, number>();
    for (const u of all) {
      if (u.kind !== "line") continue;
      for (const s of u.line.segs) for (const g of s.glyphs) sizes.set(Math.round(g.size * 2) / 2, (sizes.get(Math.round(g.size * 2) / 2) ?? 0) + g.text.length);
    }
    const body = [...sizes].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 11;
    const gaps: number[] = [];
    for (let k = 1; k < all.length; k++) {
      const a = all[k - 1];
      const b = all[k];
      if (a.kind === "line" && b.kind === "line" && a.line.page === b.line.page && a.line.col === b.line.col && Math.abs(a.line.size - body) < 0.6 && Math.abs(b.line.size - body) < 0.6) {
        const gap = b.line.y - a.line.y;
        if (gap > body * 0.9 && gap < body * 2.2) gaps.push(gap);
      }
    }
    gaps.sort((a, b) => a - b);
    const ratio = gaps.length ? gaps[Math.floor(gaps.length * 0.3)] / body : 1.2;

    const blocks = buildBlocks(all, body, ratio);
    if (scanned.length === doc.numPages) {
      warnings.push("This PDF has no text layer (it is a scan or photos of pages). The pages were kept as images; run OCR first to get editable text.");
    } else if (scanned.length) {
      warnings.push(`Page${scanned.length > 1 ? "s" : ""} ${shortList(scanned)} ha${scanned.length > 1 ? "ve" : "s"} no text layer (scanned), so only ${scanned.length > 1 ? "their" : "its"} images were kept.`);
    }
    if (rotated > 3) warnings.push("Some sideways or rotated text (stamps, margin notes) was left out.");
    const meta = await doc.getMetadata().catch(() => null);
    const metaTitle = ((meta?.info as { Title?: string } | undefined)?.Title ?? "").trim();
    const title = metaTitle && !/^(untitled|microsoft word|document\d*)/i.test(metaTitle) && !/\.(docx?|pdf)$/i.test(metaTitle) ? metaTitle : "";
    return { title, blocks, warnings, pages: doc.numPages };
  } finally {
    options.signal?.removeEventListener("abort", abort);
    await task.destroy().catch(() => undefined);
  }
}

function shortList(pages: number[]): string {
  if (pages.length <= 6) return pages.join(", ");
  return `${pages.slice(0, 5).join(", ")} and ${pages.length - 5} more`;
}

/* ═════════════════════════════ writing ═════════════════════════════ */

// Helvetica and Helvetica-Bold advance widths for WinAnsi codes 32–255 (from the standard AFM metrics).
const HELVETICA = decodeWidths(
  "7q,7q,9v,fg,fg,op,ij,5b,99,99,at,g8,7q,99,7q,7q,fg,fg,fg,fg,fg,fg,fg,fg,fg,fg,7q,7q,g8,g8,g8,fg,s7,ij,ij,k2,k2,ij,gz,lm,k2,7q,dw,ij,fg,n5,k2,lm,ij,lm,k2,ij,gz,k2,ij,q8,ij,ij,gz,7q,7q,7q,d1,fg,99,fg,fg,dw,fg,fg,7q,fg,fg,66,66,dw,66,n5,fg,fg,fg,fg,99,dw,7q,fg,dw,k2,dw,dw,dw,9a,78,9a,g8,9q,fg,9q,66,fg,99,rs,fg,fg,99,rs,ij,99,rs,9q,gz,9q,9q,66,66,99,99,9q,fg,rs,99,rs,dw,99,q8,9q,dw,ij,7q,99,fg,fg,fg,fg,78,fg,99,kh,aa,fg,g8,99,kh,99,b4,g8,99,99,99,fg,ex,7q,99,99,a5,fg,n6,n6,n6,gz,ij,ij,ij,ij,ij,ij,rs,k2,ij,ij,ij,ij,7q,7q,7q,7q,k2,k2,lm,lm,lm,lm,lm,g8,lm,k2,k2,k2,k2,ij,ij,gz,fg,fg,fg,fg,fg,fg,op,dw,fg,fg,fg,fg,7q,7q,7q,7q,fg,fg,fg,fg,fg,fg,fg,g8,gz,fg,fg,fg,fg,dw,fg,dw",
);
const HELVETICA_BOLD = decodeWidths(
  "7q,99,d6,fg,fg,op,k2,6m,99,99,at,g8,7q,99,7q,7q,fg,fg,fg,fg,fg,fg,fg,fg,fg,fg,99,99,g8,g8,g8,gz,r3,k2,k2,k2,k2,ij,gz,lm,k2,7q,fg,k2,gz,n5,k2,lm,ij,lm,k2,ij,gz,k2,ij,q8,ij,ij,gz,99,7q,99,g8,fg,99,fg,gz,fg,gz,fg,99,gz,gz,7q,7q,fg,7q,op,gz,gz,gz,gz,at,fg,99,gz,fg,lm,fg,fg,dw,at,7s,at,g8,9q,fg,9q,7q,fg,dw,rs,fg,fg,99,rs,ij,99,rs,9q,gz,9q,9q,7q,7q,dw,dw,9q,fg,rs,99,rs,fg,99,q8,9q,dw,ij,7q,99,fg,fg,fg,fg,7s,fg,99,kh,aa,fg,g8,99,kh,99,b4,g8,99,99,99,gz,fg,7q,99,99,a5,fg,n6,n6,n6,gz,k2,k2,k2,k2,k2,k2,rs,k2,ij,ij,ij,ij,7q,7q,7q,7q,k2,k2,lm,lm,lm,lm,lm,g8,lm,k2,k2,k2,k2,ij,ij,gz,fg,fg,fg,fg,fg,fg,op,fg,fg,fg,fg,fg,7q,7q,7q,7q,gz,gz,gz,gz,gz,gz,gz,g8,gz,gz,gz,gz,gz,fg,gz,fg",
);

function decodeWidths(packed: string): Uint16Array {
  return Uint16Array.from(packed.split(","), (n) => parseInt(n, 36));
}

const WIN_EXTRA: Record<number, number> = {
  0x20ac: 0x80, 0x201a: 0x82, 0x0192: 0x83, 0x201e: 0x84, 0x2026: 0x85, 0x2020: 0x86, 0x2021: 0x87, 0x02c6: 0x88,
  0x2030: 0x89, 0x0160: 0x8a, 0x2039: 0x8b, 0x0152: 0x8c, 0x017d: 0x8e, 0x2018: 0x91, 0x2019: 0x92, 0x201c: 0x93,
  0x201d: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97, 0x02dc: 0x98, 0x2122: 0x99, 0x0161: 0x9a, 0x203a: 0x9b,
  0x0153: 0x9c, 0x017e: 0x9e, 0x0178: 0x9f,
};

function winCode(cp: number): number {
  if ((cp >= 0x20 && cp < 0x7f) || (cp >= 0xa0 && cp <= 0xff)) return cp;
  return WIN_EXTRA[cp] ?? -1;
}

/** Swaps look-alike characters for ones the built-in fonts have. */
function pdfText(text: string): string {
  return text
    .replace(/\t/g, "    ")
    .replace(/[­​‌‍⁠﻿]/g, "")
    .replace(/[‐‑‒−]/g, "-")
    .replace(/[ -   　]/g, " ")
    .replace(/′/g, "'")
    .replace(/″/g, '"')
    .replace(/[ﬀ-ﬆ]/g, (m) => LIGATURES[m] ?? m);
}

const fitsWinAnsi = (text: string) => {
  for (const ch of text) if (winCode(ch.codePointAt(0) ?? 0) < 0) return false;
  return true;
};

type RGB = readonly [number, number, number];
const INK: RGB = [0.094, 0.094, 0.106];
const MUTED: RGB = [0.32, 0.32, 0.36];
const LINK: RGB = [0.145, 0.388, 0.922];
const BORDER: RGB = [0.83, 0.83, 0.85];
const SHADE: RGB = [0.957, 0.957, 0.961];
const WHITE: RGB = [1, 1, 1];
const GREY: RGB = [0.55, 0.55, 0.58];

interface TStyle {
  size: number;
  b?: boolean;
  i?: boolean;
  code?: boolean;
  s?: boolean;
  href?: string;
  color: RGB;
}

interface Piece {
  text: string;
  style: TStyle;
  x: number;
  w: number;
}

interface TLine {
  pieces: Piece[];
  width: number;
  size: number;
  leading: number;
  raster: boolean;
}

const SANS = `"Helvetica Neue", Helvetica, Arial, "Nirmala UI", "Noto Sans Bengali", "Kohinoor Bangla", "Bangla Sangam MN", Vrinda, "Noto Sans", "Segoe UI", "Noto Sans CJK SC", "Microsoft YaHei", "PingFang SC", "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif`;
const MONO = `"Courier New", Courier, "Nirmala UI", "Noto Sans Mono", monospace`;
const cssFont = (style: TStyle, size: number) => `${style.i ? "italic " : ""}${style.b ? "bold " : ""}${size}px ${style.code ? MONO : SANS}`;

let measurer: CanvasRenderingContext2D | null = null;
function canvasWidth(text: string, style: TStyle): number {
  measurer ??= makeCanvas(8, 8).getContext("2d");
  if (!measurer) return text.length * style.size * 0.55;
  measurer.font = cssFont(style, style.size * 10);
  return measurer.measureText(text).width / 10;
}

function afmWidth(text: string, style: TStyle): number {
  if (style.code) return [...text].length * 0.6 * style.size;
  const table = style.b ? HELVETICA_BOLD : HELVETICA;
  let w = 0;
  for (const ch of text) {
    const code = winCode(ch.codePointAt(0) ?? 0);
    w += code >= 32 ? table[code - 32] : 556;
  }
  return (w * style.size) / 1000;
}

const segmenter = typeof Intl !== "undefined" && "Segmenter" in Intl ? new Intl.Segmenter(undefined, { granularity: "grapheme" }) : null;
const graphemes = (text: string) => (segmenter ? Array.from(segmenter.segment(text), (s) => s.segment) : Array.from(text));

const sameLook = (a: TStyle, b: TStyle) =>
  a.size === b.size && !!a.b === !!b.b && !!a.i === !!b.i && !!a.code === !!b.code && !!a.s === !!b.s && a.href === b.href && a.color === b.color;

/** Breaks styled text into lines that fit `maxWidth`. */
function layoutText(inlines: Inline[], maxWidth: number, base: TStyle, leadingRatio: number): TLine[] {
  const raster = !inlines.every((x) => x.t === "br" || fitsWinAnsi(pdfText(x.text)));
  const measure = raster ? canvasWidth : afmWidth;
  const lines: TLine[] = [];
  let pieces: Piece[] = [];
  let x = 0;
  let space: { text: string; style: TStyle; w: number } | null = null;
  const finish = () => {
    lines.push({ pieces, width: x, size: base.size, leading: base.size * leadingRatio, raster });
    pieces = [];
    x = 0;
    space = null;
  };
  const add = (text: string, style: TStyle, w: number) => {
    const last = pieces[pieces.length - 1];
    if (last && sameLook(last.style, style)) {
      last.text += text;
      last.w += w;
    } else pieces.push({ text, style, x, w });
    x += w;
  };
  for (const item of inlines) {
    if (item.t === "br") {
      finish();
      continue;
    }
    const style: TStyle = {
      size: item.code ? base.size * 0.92 : base.size,
      b: base.b || item.b,
      i: base.i || item.i,
      code: base.code || item.code,
      s: item.s,
      href: item.href,
      color: item.href ? LINK : base.color,
    };
    const text = raster ? item.text.replace(/\t/g, "    ") : pdfText(item.text);
    for (const token of text.split(/( +)/)) {
      if (!token) continue;
      if (token[0] === " ") {
        if (x > 0) space = { text: token, style, w: measure(token, style) };
        continue;
      }
      const w = measure(token, style);
      if (x > 0 && x + (space?.w ?? 0) + w > maxWidth) finish();
      else if (space) add(space.text, space.style, space.w);
      space = null;
      if (w <= maxWidth) {
        add(token, style, w);
        continue;
      }
      // A word longer than the line: break it between characters.
      let chunk = "";
      let chunkW = 0;
      for (const ch of graphemes(token)) {
        const cw = measure(ch, style);
        if (x + chunkW + cw > maxWidth && chunk) {
          add(chunk, style, chunkW);
          finish();
          chunk = "";
          chunkW = 0;
        }
        chunk += ch;
        chunkW += cw;
      }
      if (chunk) add(chunk, style, chunkW);
    }
  }
  if (pieces.length || !lines.length) finish();
  return lines;
}

/** Code keeps its spaces and wraps long lines at the character. */
function layoutCode(text: string, maxWidth: number, style: TStyle, leadingRatio: number): TLine[] {
  const lines: TLine[] = [];
  for (const source of text.split("\n")) {
    const raster = !fitsWinAnsi(pdfText(source));
    const measure = raster ? canvasWidth : afmWidth;
    const clean = raster ? source.replace(/\t/g, "    ") : pdfText(source);
    let chunk = "";
    let w = 0;
    const push = () => {
      lines.push({ pieces: chunk ? [{ text: chunk, style, x: 0, w }] : [], width: w, size: style.size, leading: style.size * leadingRatio, raster });
      chunk = "";
      w = 0;
    };
    for (const ch of graphemes(clean)) {
      const cw = measure(ch, style);
      if (w + cw > maxWidth && chunk) push();
      chunk += ch;
      w += cw;
    }
    push();
  }
  return lines;
}

const fmt = (n: number) => (Math.round(n * 100) / 100).toString();
const rgb = (c: RGB) => c.map((v) => fmt(v)).join(" ");
const hexWin = (text: string) => {
  let out = "";
  for (const ch of text) {
    const code = winCode(ch.codePointAt(0) ?? 0);
    out += (code < 0 ? 0x3f : code).toString(16).padStart(2, "0");
  }
  return out;
};
const hexUtf16 = (text: string) => {
  let out = "feff";
  for (let i = 0; i < text.length; i++) out += text.charCodeAt(i).toString(16).padStart(4, "0");
  return out;
};

class PdfObjects {
  private objects: Bytes[][] = [];
  alloc(): number {
    this.objects.push([]);
    return this.objects.length;
  }
  set(num: number, ...parts: (string | Bytes)[]) {
    this.objects[num - 1] = parts.map((p) => (typeof p === "string" ? utf8(p) : p));
  }
  add(...parts: (string | Bytes)[]): number {
    const num = this.alloc();
    this.set(num, ...parts);
    return num;
  }
  async stream(dict: string, data: Bytes, compress = true): Promise<number> {
    const body = compress ? await deflateZlib(data) : data;
    return this.add(`<< ${dict}${compress ? " /Filter /FlateDecode" : ""} /Length ${body.length} >>\nstream\n`, body, "\nendstream");
  }
  build(root: number, info: number): Blob {
    const parts: Bytes[] = [utf8("%PDF-1.7\n"), new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a])];
    let offset = parts.reduce((n, p) => n + p.length, 0);
    const offsets: number[] = [];
    this.objects.forEach((chunks, k) => {
      offsets.push(offset);
      const head = utf8(`${k + 1} 0 obj\n`);
      const tail = utf8("\nendobj\n");
      parts.push(head, ...chunks, tail);
      offset += head.length + chunks.reduce((n, c) => n + c.length, 0) + tail.length;
    });
    const xref = [`xref\n0 ${this.objects.length + 1}\n0000000000 65535 f \n`, ...offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`)].join("");
    parts.push(utf8(`${xref}trailer\n<< /Size ${this.objects.length + 1} /Root ${root} 0 R /Info ${info} 0 R >>\nstartxref\n${offset}\n%%EOF\n`));
    return new Blob(parts, { type: "application/pdf" });
  }
}

/**
 * Invisible text laid over pictures of text (Bangla lines, checkboxes) so the PDF can still be
 * searched, copied and converted back. It uses Type 3 fonts whose glyphs draw nothing, with a
 * ToUnicode map that says which character each code stands for.
 */
class HiddenText {
  private codes = new Map<string, { font: number; code: number }>();
  readonly chunks: string[][] = [];

  encode(text: string): { font: number; hex: string; count: number }[] {
    const runs: { font: number; hex: string; count: number }[] = [];
    for (const ch of text) {
      let entry = this.codes.get(ch);
      if (!entry) {
        let chunk = this.chunks[this.chunks.length - 1];
        if (!chunk || chunk.length >= 255) {
          chunk = [];
          this.chunks.push(chunk);
        }
        chunk.push(ch);
        entry = { font: this.chunks.length - 1, code: chunk.length };
        this.codes.set(ch, entry);
      }
      const hex = entry.code.toString(16).padStart(2, "0");
      const last = runs[runs.length - 1];
      if (last?.font === entry.font) {
        last.hex += hex;
        last.count++;
      } else runs.push({ font: entry.font, hex, count: 1 });
    }
    return runs;
  }

  /** Content-stream operators that place `text` invisibly over a box `width` wide. */
  ops(text: string, x: number, pdfBaseline: number, width: number, style: { size: number; b?: boolean; i?: boolean }): string {
    const runs = this.encode(text);
    const count = runs.reduce((n, r) => n + r.count, 0);
    if (!count || width <= 0) return "";
    const variant = (style.b ? 1 : 0) + (style.i ? 2 : 0);
    const stretch = (100 * width) / (count * 0.5 * style.size);
    const shows = runs.map((r) => `/H${r.font}v${variant} ${fmt(style.size)} Tf <${r.hex}> Tj`).join(" ");
    // q/Q: the invisible mode and the stretch are graphics state and must not leak into later text.
    return `q BT 3 Tr ${fmt(stretch)} Tz 1 0 0 1 ${fmt(x)} ${fmt(pdfBaseline)} Tm ${shows} ET Q`;
  }

  /** Writes the fonts; returns the entries for each page's /Font resources. */
  async write(pdf: PdfObjects): Promise<string[]> {
    if (!this.chunks.length) return [];
    const entries: string[] = [];
    const proc = await pdf.stream("", utf8("500 0 d0"), false);
    const descriptors = HIDDEN_VARIANTS.map((v) =>
      pdf.add(`<< /Type /FontDescriptor /FontName /DCHidden${v} /Flags 32 /ItalicAngle 0 /FontBBox [0 0 0 0] /Ascent 0 /Descent 0 /CapHeight 0 /StemV 0 >>`),
    );
    for (const [f, chunk] of this.chunks.entries()) {
      const maps: string[] = [];
      for (let k = 0; k < chunk.length; k += 100) {
        const part = chunk.slice(k, k + 100);
        maps.push(`${part.length} beginbfchar\n${part.map((ch, j) => `<${(k + j + 1).toString(16).padStart(2, "0")}> <${hexUtf16(ch).slice(4)}>`).join("\n")}\nendbfchar`);
      }
      const cmap = `/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<00> <FF>\nendcodespacerange\n${maps.join("\n")}\nendcmap\nCMapName currentdict /CMap defineresource pop\nend\nend`;
      const toUnicode = await pdf.stream("", utf8(cmap));
      const common = `/Type /Font /Subtype /Type3 /FontBBox [0 0 0 0] /FontMatrix [0.001 0 0 0.001 0 0] /CharProcs << /g ${proc} 0 R >> /Encoding << /Type /Encoding /Differences [1 ${chunk.map(() => "/g").join(" ")}] >> /FirstChar 1 /LastChar ${chunk.length} /Widths [${chunk.map(() => "500").join(" ")}] /ToUnicode ${toUnicode} 0 R /Resources << >>`;
      descriptors.forEach((descriptor, v) => entries.push(`/H${f}v${v} ${pdf.add(`<< ${common} /FontDescriptor ${descriptor} 0 R >>`)} 0 R`));
    }
    return entries;
  }
}

const HIDDEN_VARIANTS = ["", "-Bold", "-Italic", "-BoldItalic"];

interface LPage {
  ops: string[];
  xobjects: Map<string, number>;
  links: { x: number; y: number; w: number; h: number; url: string }[];
}

const H_SIZE = [22, 17, 14, 12.5, 11.5, 11];
const H_BEFORE = [6, 16, 13, 11, 9, 9];
const BODY = 11;
const BODY_LEADING = 1.5;
const GAP = 7;

const FONT_NAMES = ["Helvetica", "Helvetica-Bold", "Helvetica-Oblique", "Helvetica-BoldOblique", "Courier", "Courier-Bold", "Courier-Oblique", "Courier-BoldOblique"];
const fontId = (s: TStyle) => `F${(s.code ? 5 : 1) + (s.b ? 1 : 0) + (s.i ? 2 : 0)}`;

class PdfLayout {
  pages: LPage[] = [];
  y = 0;
  marker: { draw: (baseline: number) => void } | null = null;
  outline: { title: string; level: number; page: number; y: number }[] = [];
  noBreak = false;
  readonly hidden = new HiddenText();
  private images = new Map<DocImage, number>();
  constructor(
    private pdf: PdfObjects,
    readonly W: number,
    readonly H: number,
    readonly margin = { t: 64, r: 62, b: 66, l: 62 },
  ) {
    this.newPage();
  }
  get page() {
    return this.pages[this.pages.length - 1];
  }
  get bottom() {
    return this.H - this.margin.b;
  }
  get atTop() {
    return this.y <= this.margin.t + 0.5;
  }
  newPage() {
    this.pages.push({ ops: [], xobjects: new Map(), links: [] });
    this.y = this.margin.t;
  }
  ensure(h: number) {
    if (!this.noBreak && this.y + h > this.bottom && !this.atTop) this.newPage();
  }
  pdfY(top: number) {
    return this.H - top;
  }
  rect(x: number, top: number, w: number, h: number, color: RGB) {
    this.page.ops.push(`${rgb(color)} rg ${fmt(x)} ${fmt(this.pdfY(top + h))} ${fmt(w)} ${fmt(h)} re f`);
  }
  rule(x1: number, y1: number, x2: number, y2: number, color: RGB, width = 0.6) {
    this.page.ops.push(`${rgb(color)} RG ${fmt(width)} w ${fmt(x1)} ${fmt(this.pdfY(y1))} m ${fmt(x2)} ${fmt(this.pdfY(y2))} l S`);
  }
  text(text: string, x: number, baseline: number, style: TStyle) {
    if (!text) return;
    this.page.ops.push(`BT /${fontId(style)} ${fmt(style.size)} Tf ${rgb(style.color)} rg 1 0 0 1 ${fmt(x)} ${fmt(this.pdfY(baseline))} Tm <${hexWin(text)}> Tj ET`);
  }
  async xobject(num: number, x: number, top: number, w: number, h: number) {
    const name = `Im${num}`;
    this.page.xobjects.set(name, num);
    this.page.ops.push(`q ${fmt(w)} 0 0 ${fmt(h)} ${fmt(x)} ${fmt(this.pdfY(top + h))} cm /${name} Do Q`);
  }

  /** Draws one laid-out line at the cursor and moves down. */
  async line(line: TLine, x: number, bg: RGB = WHITE) {
    this.ensure(line.leading);
    const top = this.y;
    const baseline = top + (line.leading - line.size) / 2 + line.size * 0.8;
    this.marker?.draw(baseline);
    this.marker = null;
    if (line.raster) {
      if (line.pieces.length) {
        const num = await this.rasterLine(line, bg);
        await this.xobject(num, x, top, Math.ceil(line.width) + 1, line.leading);
        for (const p of line.pieces) this.page.ops.push(this.hidden.ops(p.text, x + p.x, this.pdfY(baseline), p.w, p.style));
      }
    } else {
      for (const p of line.pieces) {
        if (p.style.code && !bg.every((v, k) => v === SHADE[k])) this.rect(x + p.x - 1, baseline - p.style.size * 0.82, p.w + 2, p.style.size * 1.08, SHADE);
        this.text(p.text, x + p.x, baseline, p.style);
        if (p.style.href) this.rule(x + p.x, baseline + 1.4, x + p.x + p.w, baseline + 1.4, LINK, 0.5);
        if (p.style.s) this.rule(x + p.x, baseline - p.style.size * 0.3, x + p.x + p.w, baseline - p.style.size * 0.3, p.style.color, 0.6);
      }
    }
    for (const p of line.pieces) {
      if (p.style.href && !p.style.href.startsWith("#") && p.text.trim()) this.page.links.push({ x: x + p.x, y: top, w: p.w, h: line.leading, url: p.style.href });
    }
    this.y += line.leading;
  }

  private async rasterLine(line: TLine, bg: RGB): Promise<number> {
    const S = 3;
    const canvas = makeCanvas(Math.ceil(line.width + 1) * S, Math.ceil(line.leading * S));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new ConvertError("Canvas is not available in this browser.");
    ctx.fillStyle = `rgb(${bg.map((v) => Math.round(v * 255)).join(",")})`;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const baseline = ((line.leading - line.size) / 2 + line.size * 0.8) * S;
    for (const p of line.pieces) {
      const color = `rgb(${p.style.color.map((v) => Math.round(v * 255)).join(",")})`;
      ctx.font = cssFont(p.style, p.style.size * S);
      ctx.fillStyle = color;
      ctx.textBaseline = "alphabetic";
      ctx.fillText(p.text, p.x * S, baseline);
      if (p.style.href || p.style.s) {
        ctx.fillRect(p.x * S, p.style.s ? baseline - p.style.size * 0.3 * S : baseline + 1.4 * S, p.w * S, 0.6 * S);
      }
    }
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    let gray = true;
    for (let k = 0; k < pixels.length; k += 4) {
      if (pixels[k] !== pixels[k + 1] || pixels[k] !== pixels[k + 2]) {
        gray = false;
        break;
      }
    }
    const px = canvas.width * canvas.height;
    const data = new Uint8Array(gray ? px : px * 3);
    for (let k = 0; k < px; k++) {
      if (gray) data[k] = pixels[k * 4];
      else {
        data[k * 3] = pixels[k * 4];
        data[k * 3 + 1] = pixels[k * 4 + 1];
        data[k * 3 + 2] = pixels[k * 4 + 2];
      }
    }
    return this.pdf.stream(
      `/Type /XObject /Subtype /Image /Width ${canvas.width} /Height ${canvas.height} /ColorSpace /${gray ? "DeviceGray" : "DeviceRGB"} /BitsPerComponent 8`,
      data,
    );
  }

  async imageObject(image: DocImage): Promise<number> {
    const known = this.images.get(image);
    if (known) return known;
    let num: number;
    const jpeg = image.mime === "image/jpeg" ? jpegInfo(image.data) : null;
    if (jpeg && (jpeg.components === 1 || jpeg.components === 3)) {
      num = await this.pdf.stream(
        `/Type /XObject /Subtype /Image /Width ${jpeg.width} /Height ${jpeg.height} /ColorSpace /${jpeg.components === 1 ? "DeviceGray" : "DeviceRGB"} /BitsPerComponent 8 /Filter /DCTDecode`,
        image.data,
        false,
      );
    } else {
      const drawable = await loadDrawable(new Blob([image.data], { type: image.mime }));
      const canvas = makeCanvas(drawable.width, drawable.height);
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new ConvertError("Canvas is not available in this browser.");
      ctx.drawImage(drawable.source, 0, 0);
      drawable.close();
      const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      const px = canvas.width * canvas.height;
      const color = new Uint8Array(px * 3);
      const alpha = new Uint8Array(px);
      let transparent = false;
      for (let k = 0; k < px; k++) {
        color[k * 3] = pixels[k * 4];
        color[k * 3 + 1] = pixels[k * 4 + 1];
        color[k * 3 + 2] = pixels[k * 4 + 2];
        alpha[k] = pixels[k * 4 + 3];
        if (alpha[k] < 255) transparent = true;
      }
      const mask = transparent
        ? await this.pdf.stream(`/Type /XObject /Subtype /Image /Width ${canvas.width} /Height ${canvas.height} /ColorSpace /DeviceGray /BitsPerComponent 8`, alpha)
        : 0;
      num = await this.pdf.stream(
        `/Type /XObject /Subtype /Image /Width ${canvas.width} /Height ${canvas.height} /ColorSpace /DeviceRGB /BitsPerComponent 8${mask ? ` /SMask ${mask} 0 R` : ""}`,
        color,
      );
    }
    this.images.set(image, num);
    return num;
  }

  async blocks(blocks: Block[], x: number, width: number, quote: number, tight = false) {
    for (const block of blocks) await this.block(block, x, width, quote, tight);
  }

  async block(block: Block, x: number, width: number, quote: number, tight: boolean) {
    const gap = tight ? 3 : GAP;
    const color = quote ? MUTED : INK;
    switch (block.t) {
      case "heading": {
        const size = H_SIZE[block.level - 1];
        const lines = layoutText(block.content, width, { size, b: true, color }, 1.25);
        const before = this.atTop ? 0 : H_BEFORE[block.level - 1];
        this.ensure(before + lines.length * size * 1.25 + BODY * BODY_LEADING * 2);
        if (!this.atTop) this.y += before;
        this.outline.push({ title: plainText(block.content).replace(/\s+/g, " ").trim(), level: block.level, page: this.pages.length - 1, y: this.y });
        for (const line of lines) await this.line(line, x);
        this.y += block.level <= 2 ? 6 : 4;
        break;
      }
      case "para": {
        for (const line of layoutText(block.content, width, { size: BODY, color }, BODY_LEADING)) await this.line(line, x);
        this.y += gap;
        break;
      }
      case "list": {
        for (const [n, item] of block.items.entries()) {
          const indent = 20;
          const label = block.ordered ? `${block.start + n}.` : quote % 2 ? "–" : "•";
          const style: TStyle = { size: BODY, color };
          const checked = item.checked;
          const markX = x + indent;
          this.marker = {
            draw: (baseline) => {
              if (checked !== undefined) {
                const s = 7.5;
                const top = baseline - s - 0.5;
                this.page.ops.push(`${rgb(MUTED)} RG 0.8 w ${fmt(markX - 13)} ${fmt(this.pdfY(top + s))} ${fmt(s)} ${fmt(s)} re S`);
                if (checked) this.page.ops.push(`${rgb(INK)} RG 1.2 w ${fmt(markX - 11.5)} ${fmt(this.pdfY(top + 4))} m ${fmt(markX - 9.6)} ${fmt(this.pdfY(top + 6))} l ${fmt(markX - 6.6)} ${fmt(this.pdfY(top + 1.6))} l S`);
                // So the box reads as ☑ / ☐ when the text is copied or converted back.
                this.page.ops.push(this.hidden.ops(checked ? "☑" : "☐", markX - 13, this.pdfY(baseline), s, style));
              } else this.text(label, markX - 6 - afmWidth(label, style), baseline, style);
            },
          };
          if (!item.blocks.length) await this.line({ pieces: [], width: 0, size: BODY, leading: BODY * BODY_LEADING, raster: false }, markX);
          await this.blocks(item.blocks, markX, width - indent, quote, true);
          this.marker = null;
        }
        if (!tight) this.y += GAP - 3;
        break;
      }
      case "code": {
        const pad = 7;
        const lines = layoutCode(block.text, width - pad * 2, { size: 9, code: true, color: INK }, 1.4);
        this.ensure(pad + lines[0].leading);
        this.rect(x, this.y, width, pad, SHADE);
        this.y += pad;
        for (const line of lines) {
          this.ensure(line.leading);
          this.rect(x, this.y, width, line.leading, SHADE);
          await this.line(line, x + pad, SHADE);
        }
        this.rect(x, this.y, width, pad, SHADE);
        this.y += pad + gap;
        break;
      }
      case "quote": {
        const startPage = this.pages.length - 1;
        const startY = this.y;
        await this.blocks(block.blocks, x + 14, width - 14, quote + 1, tight);
        const endY = this.y - gap;
        for (let p = startPage; p < this.pages.length; p++) {
          const y0 = p === startPage ? startY : this.margin.t;
          const y1 = p === this.pages.length - 1 ? endY : this.bottom;
          if (y1 > y0) this.pages[p].ops.push(`${rgb(BORDER)} rg ${fmt(x + 1)} ${fmt(this.pdfY(y1))} 2.5 ${fmt(y1 - y0)} re f`);
        }
        break;
      }
      case "table":
        await this.table(block, x, width);
        break;
      case "image": {
        const { image } = block;
        let w = Math.min(width, image.widthPt ?? image.width * 0.75);
        let h = (w * image.height) / image.width;
        const maxH = this.bottom - this.margin.t;
        if (h > maxH) {
          h = maxH;
          w = (h * image.width) / image.height;
        }
        this.ensure(h);
        this.marker?.draw(this.y + BODY);
        this.marker = null;
        const num = await this.imageObject(image);
        await this.xobject(num, x + (width - w) / 2, this.y, w, h);
        this.y += h + gap;
        break;
      }
      case "rule":
        this.ensure(18);
        this.y += 7;
        this.rule(x, this.y, x + width, this.y, BORDER, 0.8);
        this.y += 11;
        break;
      case "pagebreak":
        if (!this.atTop) this.newPage();
        break;
    }
  }

  async table(table: Extract<Block, { t: "table" }>, x: number, width: number) {
    const cols = Math.max(1, ...table.rows.map((r) => r.length));
    const padX = 5;
    const padY = 4;
    const size = 9.5;
    const leading = 1.35;
    const styleOf = (r: number): TStyle => ({ size, b: table.header && r === 0, color: INK });
    const natural = Array<number>(cols).fill(18);
    const minimum = Array<number>(cols).fill(18);
    table.rows.forEach((row, r) => {
      row.forEach((cell, c) => {
        const text = plainText(cell);
        const measure = fitsWinAnsi(pdfText(text)) ? afmWidth : canvasWidth;
        const style = styleOf(r);
        const lines = text.split("\n");
        natural[c] = Math.max(natural[c], ...lines.map((l) => measure(pdfText(l), style) + padX * 2 + 1));
        minimum[c] = Math.max(minimum[c], ...text.split(/\s+/).map((word) => Math.min(width / cols, measure(pdfText(word), style) + padX * 2 + 1)));
      });
    });
    const sumNatural = natural.reduce((a, b) => a + b, 0);
    const sumMin = minimum.reduce((a, b) => a + b, 0);
    let widths: number[];
    if (sumNatural <= width) widths = natural.map((w) => (w * width) / sumNatural);
    else if (sumMin >= width) widths = minimum.map((w) => (w * width) / sumMin);
    else {
      const k = (width - sumMin) / (sumNatural - sumMin);
      widths = minimum.map((m, c) => m + (natural[c] - m) * k);
    }
    const laid = table.rows.map((row, r) =>
      Array.from({ length: cols }, (_, c) => layoutText(row[c] ?? [], widths[c] - padX * 2, styleOf(r), leading)),
    );
    const heights = laid.map((row) => Math.max(...row.map((lines) => lines.length * size * leading)) + padY * 2);
    const drawRow = async (r: number) => {
      const top = this.y;
      const h = heights[r];
      const head = table.header && r === 0;
      if (head) this.rect(x, top, width, h, SHADE);
      this.noBreak = true;
      let cx = x;
      for (let c = 0; c < cols; c++) {
        this.y = top + padY;
        for (const line of laid[r][c]) {
          const a = table.align[c];
          const room = widths[c] - padX * 2 - line.width;
          await this.line(line, cx + padX + (a === "right" ? room : a === "center" ? room / 2 : 0), head ? SHADE : WHITE);
        }
        cx += widths[c];
      }
      this.noBreak = false;
      this.rule(x, top, x + width, top, BORDER);
      this.rule(x, top + h, x + width, top + h, BORDER);
      let vx = x;
      for (let c = 0; c <= cols; c++) {
        this.rule(vx, top, vx, top + h, BORDER);
        vx += widths[c] ?? 0;
      }
      this.y = top + h;
    };
    for (let r = 0; r < table.rows.length; r++) {
      if (this.y + heights[r] > this.bottom && !this.atTop) {
        this.newPage();
        if (table.header && r > 0) await drawRow(0);
      }
      await drawRow(r);
    }
    this.y += GAP + 2;
  }
}

export async function writePdf(model: DocModel, options: WriteOptions): Promise<Blob> {
  const [W, H] = options.pageSize === "letter" ? [612, 792] : [595.28, 841.89];
  const pdf = new PdfObjects();
  const catalog = pdf.alloc();
  const pagesRoot = pdf.alloc();
  const fonts = FONT_NAMES.map((name) => pdf.add(`<< /Type /Font /Subtype /Type1 /BaseFont /${name} /Encoding /WinAnsiEncoding >>`));
  const layout = new PdfLayout(pdf, W, H);
  const width = W - layout.margin.l - layout.margin.r;
  await layout.blocks(model.blocks, layout.margin.l, width, 0);
  if (!model.blocks.length) layout.text("(This document is empty.)", layout.margin.l, layout.margin.t + 12, { size: BODY, color: GREY });

  const hiddenFonts = await layout.hidden.write(pdf);
  const total = layout.pages.length;
  const pageNums: number[] = [];
  for (const [n, page] of layout.pages.entries()) {
    if (total > 1) {
      const label = `${n + 1} / ${total}`;
      const style: TStyle = { size: 8.5, color: GREY };
      page.ops.push(`BT /F1 8.5 Tf ${rgb(GREY)} rg 1 0 0 1 ${fmt((W - afmWidth(label, style)) / 2)} 32 Tm <${hexWin(label)}> Tj ET`);
    }
    const content = await pdf.stream("", utf8(page.ops.join("\n")));
    const pageNum = pdf.alloc();
    const annots = page.links.map((l) => {
      let uri = l.url;
      try {
        uri = encodeURI(decodeURI(l.url));
      } catch {
        uri = encodeURI(l.url);
      }
      uri = uri.replace(/[\\()]/g, "\\$&");
      return pdf.add(
        `<< /Type /Annot /Subtype /Link /Rect [${fmt(l.x)} ${fmt(H - l.y - l.h)} ${fmt(l.x + l.w)} ${fmt(H - l.y)}] /Border [0 0 0] /A << /Type /Action /S /URI /URI (${uri}) >> >>`,
      );
    });
    const xobjects = [...page.xobjects].map(([name, num]) => `/${name} ${num} 0 R`).join(" ");
    pdf.set(
      pageNum,
      `<< /Type /Page /Parent ${pagesRoot} 0 R /MediaBox [0 0 ${fmt(W)} ${fmt(H)}] /Resources << /Font << ${[...fonts.map((f, k) => `/F${k + 1} ${f} 0 R`), ...hiddenFonts].join(" ")} >>${xobjects ? ` /XObject << ${xobjects} >>` : ""} >> /Contents ${content} 0 R${annots.length ? ` /Annots [${annots.map((a) => `${a} 0 R`).join(" ")}]` : ""} >>`,
    );
    pageNums.push(pageNum);
  }
  pdf.set(pagesRoot, `<< /Type /Pages /Kids [${pageNums.map((p) => `${p} 0 R`).join(" ")}] /Count ${pageNums.length} >>`);

  // Bookmarks from the headings.
  let outlines = 0;
  if (layout.outline.length) {
    type Node = { title: string; level: number; page: number; y: number; children: Node[]; num: number };
    const root: Node = { title: "", level: 0, page: 0, y: 0, children: [], num: pdf.alloc() };
    const stack: Node[] = [root];
    for (const h of layout.outline) {
      while (stack.length > 1 && stack[stack.length - 1].level >= h.level) stack.pop();
      const node: Node = { ...h, children: [], num: pdf.alloc() };
      stack[stack.length - 1].children.push(node);
      stack.push(node);
    }
    const count = (node: Node): number => node.children.reduce((n, c) => n + 1 + count(c), 0);
    const write = (node: Node, parent: Node) => {
      const siblings = parent.children;
      const k = siblings.indexOf(node);
      const parts = [
        `/Title <${hexUtf16(node.title.slice(0, 200))}>`,
        `/Parent ${parent.num} 0 R`,
        k > 0 ? `/Prev ${siblings[k - 1].num} 0 R` : "",
        k < siblings.length - 1 ? `/Next ${siblings[k + 1].num} 0 R` : "",
        node.children.length ? `/First ${node.children[0].num} 0 R /Last ${node.children[node.children.length - 1].num} 0 R /Count ${count(node)}` : "",
        `/Dest [${pageNums[node.page]} 0 R /XYZ 0 ${fmt(H - node.y + 4)} null]`,
      ];
      pdf.set(node.num, `<< ${parts.filter(Boolean).join(" ")} >>`);
      node.children.forEach((child) => write(child, node));
    };
    root.children.forEach((child) => write(child, root));
    pdf.set(root.num, `<< /Type /Outlines /First ${root.children[0].num} 0 R /Last ${root.children[root.children.length - 1].num} 0 R /Count ${count(root)} >>`);
    outlines = root.num;
  }
  pdf.set(
    catalog,
    `<< /Type /Catalog /Pages ${pagesRoot} 0 R /ViewerPreferences << /DisplayDocTitle true >>${outlines ? ` /Outlines ${outlines} 0 R /PageMode /UseOutlines` : ""} >>`,
  );
  const stamp = new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14);
  const info = pdf.add(`<< /Title <${hexUtf16(model.title)}> /Producer (Document Converter) /Creator (LofiStack Gallery) /CreationDate (D:${stamp}Z) >>`);
  return pdf.build(catalog, info);
}
