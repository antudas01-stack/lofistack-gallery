/**
 * Bangla text that a PDF stores with the wrong letters, read again from the page image.
 *
 * Some programs (Microsoft Word's "Save as PDF" among them) write a wrong character map for
 * Bangla fonts: vowel signs and joined letters come out as other letters, boxes or digits. The
 * fonts they embed carry no table that could repair the map, so what the page looks like is the
 * only reliable source left. Such pages are drawn and read with Tesseract (Bangla + English); each
 * recognised letter goes back into the text piece it sits on, so the layout and styles stay.
 */

import type { PDFDocumentProxy } from "pdfjs-dist/legacy/build/pdf.mjs";
import { ConvertError, makeCanvas, type ReadOptions } from "./document-converter-engine";

/** Running count of what one font's text looks like. */
export interface BanglaStats {
  /** Bangla characters. */
  bn: number;
  /** Characters that can't be right: signs with no letter to sit on, junk, digits inside words. */
  bad: number;
  /** ি and ী, the most common vowel signs. A long text without any is a sign of a broken map. */
  ikar: number;
}

const isBangla = (c: number) => c >= 0x980 && c <= 0x9ff;
// Letters a vowel sign, hasanta or nukta can sit on (and the joiners in র‍্য).
const isBase = (c: number) => (c >= 0x995 && c <= 0x9b9) || c === 0x9bc || c === 0x9ce || (c >= 0x9dc && c <= 0x9df) || c === 0x200c || c === 0x200d;
const isSign = (c: number) => c === 0x9bc || (c >= 0x9be && c <= 0x9c4) || c === 0x9c7 || c === 0x9c8 || c === 0x9cb || c === 0x9cc || c === 0x9cd || c === 0x9d7 || c === 0x9e2 || c === 0x9e3;
const UNASSIGNED = new Set([
  0x984, 0x98d, 0x98e, 0x991, 0x992, 0x9a9, 0x9b1, 0x9b3, 0x9b4, 0x9b5, 0x9ba, 0x9bb, 0x9c5, 0x9c6, 0x9c9, 0x9ca, 0x9cf, 0x9d0, 0x9d1, 0x9d2, 0x9d3, 0x9d4, 0x9d5,
  0x9d6, 0x9d8, 0x9d9, 0x9da, 0x9db, 0x9de, 0x9e4, 0x9e5,
]);
// What a Bangla font's text may hold besides Bangla: ASCII, Latin-1 signs, Greek (math), dandas,
// punctuation, currency, arrows and math symbols, circles.
const isFine = (c: number) =>
  (c >= 0x20 && c <= 0x7e) || (c >= 0xa0 && c <= 0xbf) || c === 0xd7 || c === 0xf7 || (c >= 0x370 && c <= 0x3ff) || c === 0x964 || c === 0x965 || (c >= 0x2000 && c <= 0x22ff) || c === 0x25cb || c === 0x25cf;
// ASCII that turns up inside Bangla words when glyph numbers leak through as characters.
const isLeak = (c: number) => (c >= 0x30 && c <= 0x39) || (c >= 0x41 && c <= 0x5a) || (c >= 0x61 && c <= 0x7a) || c === 0x22 || c === 0x27 || c === 0x5c || c === 0x5e || c === 0x60 || c === 0x7c || c === 0x7e;

/** Adds one text piece to a font's counts. `before` is the character just before it in the same word, if any. */
export function countBangla(stats: BanglaStats, text: string, before = " "): void {
  let prev = before.codePointAt(before.length - 1) ?? 0x20;
  let leak = 0;
  let afterBangla = isBangla(prev);
  for (const ch of text.normalize("NFC")) {
    const c = ch.codePointAt(0) ?? 0x20;
    if (isBangla(c)) {
      stats.bn++;
      if (c === 0x9bf || c === 0x9c0) stats.ikar++;
      if (UNASSIGNED.has(c) || (isSign(c) && !isBase(prev))) stats.bad++;
      if (leak && afterBangla) stats.bad++;
      afterBangla = true;
      leak = 0;
    } else if (isLeak(c)) leak++;
    else {
      if (!isFine(c) && !/\s/.test(ch)) stats.bad++;
      afterBangla = false;
      leak = 0;
    }
    prev = c;
  }
}

/** True when a font's Bangla text is too wrong to be a few typos. */
export function banglaBroken(stats: BanglaStats): boolean {
  if (stats.bn < 8) return false;
  if (stats.bad >= 3 && stats.bad >= stats.bn * 0.012) return true;
  return stats.bn >= 250 && stats.ikar === 0;
}

export interface OcrGlyph {
  x: number;
  /** Baseline. */
  y: number;
  w: number;
  size: number;
  text: string;
  b?: boolean;
  i?: boolean;
  s?: boolean;
  href?: string;
}

export interface OcrPage {
  /** Page number, from 1. */
  n: number;
  /** Every text piece on the page, so letters that belong to good text are left alone. */
  glyphs: OcrGlyph[];
  /** The pieces to read again. */
  broken: Set<OcrGlyph>;
}

type Tesseract = typeof import("tesseract.js");
type OcrWorker = Awaited<ReturnType<Tesseract["createWorker"]>>;
type OcrResult = Awaited<ReturnType<OcrWorker["recognize"]>>["data"];
type Bbox = { x0: number; y0: number; x1: number; y1: number };

interface Region {
  canvas: HTMLCanvasElement;
  x0: number;
  y0: number;
  scale: number;
}

/** Draws the part of a page that holds the broken text, big enough for OCR. */
async function drawRegion(doc: PDFDocumentProxy, job: OcrPage): Promise<Region> {
  const page = await doc.getPage(job.n);
  try {
    const full = page.getViewport({ scale: 1 });
    const pieces = [...job.broken];
    const sizes = pieces.map((g) => g.size).sort((a, b) => a - b);
    const size = sizes[Math.floor(sizes.length / 2)] ?? 12;
    const pad = size;
    const x0 = Math.max(0, Math.min(...pieces.map((g) => g.x)) - pad);
    const x1 = Math.min(full.width, Math.max(...pieces.map((g) => g.x + g.w)) + pad);
    const y0 = Math.max(0, Math.min(...pieces.map((g) => g.y - g.size * 1.2)) - pad);
    const y1 = Math.min(full.height, Math.max(...pieces.map((g) => g.y + g.size * 0.5)) + pad);
    // Tesseract reads Bangla best at about 40 px per em; stay under 16 megapixels.
    const scale = Math.min(Math.max(2.5, Math.min(5, 40 / size)), Math.sqrt(16e6 / Math.max(1, (x1 - x0) * (y1 - y0))));
    const canvas = makeCanvas((x1 - x0) * scale, (y1 - y0) * scale);
    const viewport = page.getViewport({ scale, offsetX: -x0 * scale, offsetY: -y0 * scale });
    await page.render({ canvas, viewport, background: "#ffffff" }).promise;
    return { canvas, x0, y0, scale };
  } finally {
    page.cleanup();
  }
}

/** Neighbouring broken pieces on one line with the same style; a word can be split over them. */
interface Group {
  pieces: OcrGlyph[];
  x0: number;
  x1: number;
  y: number;
  size: number;
}

function groupsOf(job: OcrPage): { boxes: Group[]; groups: Group[] } {
  const rows: OcrGlyph[][] = [];
  for (const g of [...job.glyphs].sort((a, b) => a.y - b.y || a.x - b.x)) {
    const row = rows[rows.length - 1];
    if (row && Math.abs(g.y - row[0].y) <= 0.5 * Math.min(g.size, row[0].size)) row.push(g);
    else rows.push([g]);
  }
  const boxes: Group[] = [];
  const groups: Group[] = [];
  const same = (a: OcrGlyph, b: OcrGlyph) => !!a.b === !!b.b && !!a.i === !!b.i && !!a.s === !!b.s && a.href === b.href;
  for (const row of rows) {
    let open: Group | null = null;
    for (const g of row.sort((a, b) => a.x - b.x)) {
      const box: Group = { pieces: [g], x0: g.x, x1: g.x + g.w, y: g.y, size: g.size };
      if (!job.broken.has(g)) {
        boxes.push(box);
        open = null;
      } else if (open && same(open.pieces[open.pieces.length - 1], g) && g.x - open.x1 <= Math.max(open.size, g.size)) {
        open.pieces.push(g);
        open.x1 = Math.max(open.x1, g.x + g.w);
        open.size = Math.max(open.size, g.size);
      } else {
        open = box;
        boxes.push(box);
        groups.push(box);
      }
    }
  }
  return { boxes, groups };
}

/** Puts the recognised words back into the broken pieces they sit on. */
function placeText(job: OcrPage, region: Region, data: OcrResult): void {
  const { boxes, groups } = groupsOf(job);
  const isGroup = new Set(groups);
  const toPage = (b: Bbox) => ({ x: region.x0 + (b.x0 + b.x1) / 2 / region.scale, y: region.y0 + (b.y0 + b.y1) / 2 / region.scale });
  const owner = (b: Bbox): Group | undefined => {
    const { x, y } = toPage(b);
    const onRow = (g: Group) => y >= g.y - g.size * 1.1 && y <= g.y + g.size * 0.45;
    const mid = (g: Group) => Math.abs(y - (g.y - g.size * 0.35));
    const inside = boxes.filter((g) => onRow(g) && x >= g.x0 && x <= g.x1).sort((a, b) => mid(a) - mid(b));
    if (inside.length) return inside[0];
    // Just outside a piece (a sign that sticks out past its advance): the nearest piece on that row.
    const gap = (g: Group) => (x < g.x0 ? g.x0 - x : x - g.x1);
    return boxes.filter((g) => onRow(g) && gap(g) <= g.size * 0.4).sort((a, b) => gap(a) - gap(b))[0];
  };
  const words = (data.blocks ?? []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines.flatMap((l) => l.words)));
  const found = new Map<Group, { x: number; text: string }[]>();
  const add = (g: Group, x: number, text: string) => {
    if (!text) return;
    const list = found.get(g) ?? [];
    list.push({ x, text });
    found.set(g, list);
  };
  const touched = new Set<Group>();
  for (const word of words) {
    const letters = word.symbols?.length ? word.symbols : [word];
    const owners = letters.map((l) => owner(l.bbox));
    const hit = [...new Set(owners.filter((o): o is Group => !!o))];
    if (!hit.some((o) => isGroup.has(o))) continue;
    hit.forEach((o) => touched.add(o));
    // A word over one broken piece, or split over several (letters the PDF maps to nothing leave
    // gaps between pieces): the whole word goes to the first.
    if (hit.every((o) => isGroup.has(o))) {
      add(hit.sort((a, b) => a.x0 - b.x0)[0], word.bbox.x0, word.text.trim());
      continue;
    }
    // A word over broken and good text: each part goes to its own piece. Letters outside every
    // piece go with the letter before them.
    let last: Group | undefined;
    let part = "";
    let partX = word.bbox.x0;
    letters.forEach((l, k) => {
      const o = owners[k] ?? last;
      if (o !== last && last) {
        if (isGroup.has(last)) add(last, partX, part);
        part = "";
        partX = l.bbox.x0;
      }
      last = o;
      part += l.text;
    });
    if (last && isGroup.has(last)) add(last, partX, part);
  }
  // Pieces whose letters all went into a word of an earlier piece have nothing left to say.
  for (const g of touched) if (isGroup.has(g) && !found.has(g)) for (const piece of g.pieces) piece.text = "";
  for (const [g, parts] of found) {
    // Words left to right; the letters inside a word stay in the order OCR gives them (vowel
    // signs drawn before their letter still come after it in the text).
    const text = parts
      .sort((a, b) => a.x - b.x)
      .map((p) => p.text)
      .join(" ")
      // No Bangla word starts with a sign, and the danda follows its word: OCR sometimes splits them off.
      .replace(/ +([\u0981-\u0983\u09bc\u09be-\u09cd\u09d7])/g, "$1")
      .replace(/ +([\u0964\u0965])/g, "$1")
      .trim();
    if (!text) continue;
    const [first, ...rest] = g.pieces;
    const lead = /^\s*/.exec(first.text)?.[0] ?? "";
    const trail = /\s*$/.exec(g.pieces[g.pieces.length - 1].text)?.[0] ?? "";
    first.text = `${lead}${text}${trail}`;
    first.w = g.x1 - first.x;
    // The rest of the group is now part of the first piece; empty pieces are dropped by the reader.
    for (const piece of rest) piece.text = "";
  }
}

/**
 * Reads the broken pieces of the given pages from the page images and replaces their text.
 * Throws a "cancelled" ConvertError when cancelled; any other error means OCR could not run.
 */
export async function readBrokenText(doc: PDFDocumentProxy, jobs: OcrPage[], options: ReadOptions): Promise<void> {
  if (!jobs.length) return;
  const signal = options.signal;
  const cancelled = () => new ConvertError("Cancelled.", "cancelled");
  const report = options.onProgress;
  const total = jobs.length;
  let finished = 0;
  const running = new Map<string, number>();
  let loaded = false;
  const step = () => {
    const part = [...running.values()].reduce((a, b) => a + b, 0);
    report?.(Math.round((finished + Math.min(part, total - finished)) * 100), total * 100, `Reading the Bangla text from the page image${total > 1 ? "s" : ""} (OCR), ${finished} of ${total} page${total > 1 ? "s" : ""} done…`);
  };

  const mod = await import("tesseract.js");
  const T = ((mod as unknown as { default?: Tesseract }).default ?? mod) as Tesseract;
  const paths = options.pdf?.ocr || {};
  const workerOptions = {
    ...(paths.workerPath ? { workerPath: paths.workerPath } : {}),
    ...(paths.corePath ? { corePath: paths.corePath } : {}),
    ...(paths.langPath ? { langPath: paths.langPath } : {}),
    logger: (m: { status: string; progress: number; workerId: string }) => {
      if (m.status === "recognizing text") {
        running.set(m.workerId, m.progress);
        step();
      } else if (m.status.includes("loading") && !loaded) {
        report?.(Math.round(m.progress * 100), 100, "Loading the Bangla text reader (downloaded once, then kept by the browser)…");
      }
    },
  };
  report?.(0, 100, "Loading the Bangla text reader (downloaded once, then kept by the browser)…");

  const scheduler = T.createScheduler();
  const extra: Promise<unknown>[] = [];
  try {
    // The first reader downloads the language data; more readers then load it from the browser cache.
    const first = await T.createWorker(["ben", "eng"], 1, workerOptions);
    scheduler.addWorker(first);
    loaded = true;
    if (signal?.aborted) throw cancelled();
    const cores = typeof navigator !== "undefined" ? navigator.hardwareConcurrency || 2 : 2;
    const memory = typeof navigator !== "undefined" ? (navigator as { deviceMemory?: number }).deviceMemory : undefined;
    const readers = Math.min(total, memory !== undefined && memory < 4 ? 1 : cores >= 8 ? 3 : 2);
    for (let k = 1; k < readers; k++) {
      extra.push(
        T.createWorker(["ben", "eng"], 1, workerOptions).then(
          async (w): Promise<void> => {
            if (signal?.aborted) await w.terminate();
            else scheduler.addWorker(w);
          },
          () => undefined,
        ),
      );
    }
    step();

    // Draw one page ahead of the readers so they never wait.
    let next = 0;
    const lane = async () => {
      while (next < jobs.length) {
        if (signal?.aborted) throw cancelled();
        const job = jobs[next++];
        const region = await drawRegion(doc, job);
        if (signal?.aborted) throw cancelled();
        const { data } = await scheduler.addJob("recognize", region.canvas, {}, { blocks: true, text: false });
        region.canvas.width = region.canvas.height = 1;
        placeText(job, region, data);
        finished++;
        running.clear();
        step();
      }
    };
    await Promise.all(Array.from({ length: readers + 1 }, lane));
  } finally {
    await Promise.allSettled(extra);
    await scheduler.terminate().catch(() => undefined);
  }
  if (signal?.aborted) throw cancelled();
}
