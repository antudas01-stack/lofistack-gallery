/**
 * Document Converter engine. Everything runs in the browser.
 *
 * Every input (PDF, Word .docx, Markdown, HTML, plain text, CSV) is read into one small
 * document model: headings, paragraphs, lists, tables, code, quotes and images. Every output
 * is written from that model, so any format converts to any other with no upload and no
 * size cap. PDF reading and writing live in document-converter-pdf.ts and load on demand.
 */

export type Bytes = Uint8Array<ArrayBuffer>;
export type DocFormat = "pdf" | "docx" | "md" | "html" | "txt" | "csv";

export interface TextRun {
  t: "text";
  text: string;
  b?: boolean;
  i?: boolean;
  s?: boolean;
  code?: boolean;
  href?: string;
}
export interface LineBreak {
  t: "br";
}
export type Inline = TextRun | LineBreak;

export interface DocImage {
  mime: "image/png" | "image/jpeg";
  data: Bytes;
  /** Pixel size. */
  width: number;
  height: number;
  alt: string;
  /** Width it had on the source page, in points (PDF input). */
  widthPt?: number;
  /** Where to load it from while a document is being read. */
  src?: string;
}

export type Align = "left" | "center" | "right" | null;
export interface ListItem {
  blocks: Block[];
  checked?: boolean;
}
export type Block =
  | { t: "heading"; level: number; content: Inline[] }
  | { t: "para"; content: Inline[] }
  | { t: "list"; ordered: boolean; start: number; items: ListItem[] }
  | { t: "code"; lang: string; text: string }
  | { t: "quote"; blocks: Block[] }
  | { t: "table"; rows: Inline[][][]; header: boolean; align: Align[] }
  | { t: "image"; image: DocImage }
  | { t: "rule" }
  | { t: "pagebreak" };

export interface DocModel {
  title: string;
  blocks: Block[];
  warnings: string[];
  source: DocFormat;
  /** Page count of the source file (PDF only). */
  pages?: number;
}

/** Self-hosted Tesseract files; jsDelivr is used for any left out. */
export interface OcrPaths {
  workerPath?: string;
  corePath?: string;
  langPath?: string;
}

export interface ReadOptions {
  /** Password for a protected PDF. */
  password?: string;
  signal?: AbortSignal;
  /** `label` replaces the usual "page done of total" wording, e.g. while OCR runs. */
  onProgress?: (done: number, total: number, label?: string) => void;
  /** Image files dropped next to a Markdown or HTML file, keyed by lower-case file name. */
  assets?: Map<string, Blob>;
  /**
   * Where pdf.js loads its worker and font tables from, and where Tesseract (used for Bangla text
   * a PDF stores with the wrong letters) loads from. `ocr: false` turns that OCR off.
   */
  pdf?: { workerSrc?: string; assetsUrl?: string; ocr?: false | OcrPaths };
}

export interface WriteOptions {
  pageSize?: "a4" | "letter";
  /** Markdown only: separate image files in a .zip, embedded data URLs, or no images. */
  images?: "files" | "embed" | "none";
  /** File name without extension. */
  baseName?: string;
}

export interface WriteResult {
  blob: Blob;
  fileName: string;
  /** Text of the output when it is a text format (for previews). */
  text?: string;
}

export type ConvertErrorCode = "password" | "wrong-password" | "unsupported" | "empty" | "cancelled" | "failed";

export class ConvertError extends Error {
  code: ConvertErrorCode;
  constructor(message: string, code: ConvertErrorCode = "failed") {
    super(message);
    this.name = "ConvertError";
    this.code = code;
  }
}

export const FORMATS: Record<DocFormat, { label: string; ext: string; mime: string }> = {
  pdf: { label: "PDF", ext: "pdf", mime: "application/pdf" },
  docx: {
    label: "Word",
    ext: "docx",
    mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  },
  md: { label: "Markdown", ext: "md", mime: "text/markdown;charset=utf-8" },
  html: { label: "HTML", ext: "html", mime: "text/html;charset=utf-8" },
  txt: { label: "Text", ext: "txt", mime: "text/plain;charset=utf-8" },
  csv: { label: "CSV", ext: "csv", mime: "text/csv;charset=utf-8" },
};

/* ───────────────────────────── small helpers ───────────────────────────── */

const encoder = new TextEncoder();
export const utf8 = (text: string): Bytes => encoder.encode(text);

export function decodeText(bytes: Bytes): string {
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) return new TextDecoder().decode(bytes.subarray(3));
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes.subarray(2));
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes.subarray(2));
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

function latin1(bytes: Bytes): string {
  let out = "";
  for (let i = 0; i < bytes.length; i++) out += String.fromCharCode(bytes[i]);
  return out;
}

/** Escapes text for XML and drops characters XML does not allow. */
export function escapeXml(text: string): string {
  let out = "";
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0;
    if ((code < 0x20 && code !== 9 && code !== 10 && code !== 13) || code === 0xfffe || code === 0xffff) continue;
    out += ch === "&" ? "&amp;" : ch === "<" ? "&lt;" : ch === ">" ? "&gt;" : ch === '"' ? "&quot;" : ch;
  }
  return out;
}

export function toBase64(bytes: Bytes): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

function fromBase64(text: string): Bytes {
  const binary = atob(text.replace(/\s+/g, ""));
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  copy: "©",
  reg: "®",
  trade: "™",
  mdash: "—",
  ndash: "–",
  hellip: "…",
  lsquo: "‘",
  rsquo: "’",
  ldquo: "“",
  rdquo: "”",
  laquo: "«",
  raquo: "»",
  bull: "•",
  middot: "·",
  times: "×",
  divide: "÷",
  deg: "°",
  plusmn: "±",
  euro: "€",
  pound: "£",
  yen: "¥",
  cent: "¢",
  sect: "§",
  para: "¶",
  larr: "←",
  rarr: "→",
  uarr: "↑",
  darr: "↓",
  shy: "­",
  zwj: "‍",
  zwnj: "‌",
  check: "✓",
};

export function decodeEntities(text: string): string {
  if (!text.includes("&")) return text;
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]*);/gi, (match, body: string) => {
    if (body[0] === "#") {
      const code = body[1] === "x" || body[1] === "X" ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      return code > 0 && code < 0x110000 ? String.fromCodePoint(code) : match;
    }
    return ENTITIES[body] ?? ENTITIES[body.toLowerCase()] ?? match;
  });
}

const isWordChar = (ch: string | undefined) => !!ch && /[\p{L}\p{N}]/u.test(ch);

export function plainText(inlines: Inline[]): string {
  return inlines.map((item) => (item.t === "br" ? "\n" : item.text)).join("");
}

/** Links that could run code when clicked are dropped. */
const safeHref = (href: string | undefined) => (href && !/^\s*(javascript|vbscript|data|file):/i.test(href) ? href.trim() : undefined);

function run(text: string, style: Omit<TextRun, "t" | "text"> = {}): TextRun {
  const out: TextRun = { t: "text", text };
  if (style.b) out.b = true;
  if (style.i) out.i = true;
  if (style.s) out.s = true;
  if (style.code) out.code = true;
  const href = safeHref(style.href);
  if (href) out.href = href;
  return out;
}

const sameStyle = (a: TextRun, b: TextRun) =>
  !!a.b === !!b.b && !!a.i === !!b.i && !!a.s === !!b.s && !!a.code === !!b.code && a.href === b.href;

/** Merges neighbouring runs with the same style and trims whitespace at the edges and around breaks. */
export function tidyInlines(inlines: Inline[]): Inline[] {
  const out: Inline[] = [];
  for (const item of inlines) {
    if (item.t === "br") {
      const last = out[out.length - 1];
      if (last?.t === "text" && !last.code) out[out.length - 1] = { ...last, text: last.text.replace(/[ \t]+$/, "") };
      out.push(item);
      continue;
    }
    let text = item.code ? item.text : item.text.replace(/[ \t\r\n\f]+/g, " ");
    const last = out[out.length - 1];
    if (!item.code && (!last || last.t === "br" || (last.t === "text" && !last.code && /\s$/.test(last.text)))) {
      text = text.replace(/^ +/, "");
    }
    if (!text) continue;
    if (last?.t === "text" && sameStyle(last, item)) out[out.length - 1] = { ...last, text: last.text + text };
    else out.push(run(text, item));
  }
  while (out.length && out[0].t === "br") out.shift();
  while (out.length) {
    const last = out[out.length - 1];
    if (last.t === "br") {
      out.pop();
      continue;
    }
    const trimmed = last.code ? last.text : last.text.replace(/\s+$/, "");
    if (!trimmed) {
      out.pop();
      continue;
    }
    out[out.length - 1] = { ...last, text: trimmed };
    break;
  }
  return out;
}

function tidyBlocks(blocks: Block[]): Block[] {
  const out: Block[] = [];
  for (const block of blocks) {
    switch (block.t) {
      case "heading": {
        const content = tidyInlines(block.content.map((x) => (x.t === "text" ? run(x.text, { ...x, b: false }) : x)));
        if (content.length) out.push({ t: "heading", level: Math.min(6, Math.max(1, block.level)), content });
        break;
      }
      case "para": {
        const content = tidyInlines(block.content);
        if (content.length) out.push({ t: "para", content });
        break;
      }
      case "list": {
        const items = block.items.map((item) => ({ ...item, blocks: tidyBlocks(item.blocks) }));
        if (items.length) out.push({ ...block, items });
        break;
      }
      case "quote": {
        const inner = tidyBlocks(block.blocks);
        if (inner.length) out.push({ t: "quote", blocks: inner });
        break;
      }
      case "table": {
        const rows = block.rows
          .map((row) => row.map((cell) => tidyInlines(cell)))
          .filter((row) => row.some((cell) => cell.length));
        if (!rows.length) break;
        const cols = Math.max(...rows.map((r) => r.length));
        const full = rows.map((row) => Array.from({ length: cols }, (_, c) => row[c] ?? []));
        out.push({ ...block, rows: full, align: Array.from({ length: cols }, (_, c) => block.align[c] ?? null) });
        break;
      }
      case "code":
        if (block.text.trim()) out.push({ ...block, text: block.text.replace(/\s+$/, "") });
        break;
      case "pagebreak":
        if (out.length && out[out.length - 1].t !== "pagebreak") out.push(block);
        break;
      default:
        out.push(block);
    }
  }
  while (out.length && out[out.length - 1].t === "pagebreak") out.pop();
  return out;
}

export function finishModel(
  blocks: Block[],
  source: DocFormat,
  fallbackTitle: string,
  warnings: string[],
  extra: Partial<DocModel> = {},
): DocModel {
  const tidy = tidyBlocks(blocks);
  const firstHeading = tidy.find((b): b is Extract<Block, { t: "heading" }> => b.t === "heading");
  const title = (extra.title || (firstHeading ? plainText(firstHeading.content) : "") || fallbackTitle).trim();
  return { ...extra, title: title.slice(0, 200), blocks: tidy, warnings: [...new Set(warnings)], source };
}

/** Counts what a document holds, for the file list. */
export function documentStats(model: DocModel) {
  const stats = { headings: 0, paragraphs: 0, lists: 0, tables: 0, images: 0, code: 0, words: 0 };
  const count = (inlines: Inline[]) => {
    stats.words += plainText(inlines).split(/\s+/).filter(Boolean).length;
  };
  const walk = (blocks: Block[]) => {
    for (const b of blocks) {
      if (b.t === "heading") {
        stats.headings++;
        count(b.content);
      } else if (b.t === "para") {
        stats.paragraphs++;
        count(b.content);
      } else if (b.t === "list") {
        stats.lists++;
        b.items.forEach((item) => walk(item.blocks));
      } else if (b.t === "quote") walk(b.blocks);
      else if (b.t === "table") {
        stats.tables++;
        b.rows.forEach((row) => row.forEach(count));
      } else if (b.t === "image") stats.images++;
      else if (b.t === "code") {
        stats.code++;
        stats.words += b.text.split(/\s+/).filter(Boolean).length;
      }
    }
  };
  walk(model.blocks);
  return stats;
}

/* ───────────────────────────── zip ───────────────────────────── */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(data: Bytes): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) crc = CRC_TABLE[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

async function pipeBytes(data: Bytes, stream: CompressionStream | DecompressionStream): Promise<Bytes> {
  const response = new Response(new Blob([data]).stream().pipeThrough(stream));
  return new Uint8Array(await response.arrayBuffer());
}
const deflateRaw = (data: Bytes) => pipeBytes(data, new CompressionStream("deflate-raw"));
const inflateRaw = (data: Bytes) => pipeBytes(data, new DecompressionStream("deflate-raw"));
/** zlib stream, which is what PDF's FlateDecode expects. */
export const deflateZlib = (data: Bytes) => pipeBytes(data, new CompressionStream("deflate"));

export interface ZipEntry {
  name: string;
  data: Bytes | string;
  /** Store without compressing (already-compressed images). */
  store?: boolean;
}

export async function makeZip(entries: ZipEntry[], type = "application/zip"): Promise<Blob> {
  const parts: Bytes[] = [];
  const central: Bytes[] = [];
  let offset = 0;
  const now = new Date();
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  for (const entry of entries) {
    const name = utf8(entry.name);
    const raw = typeof entry.data === "string" ? utf8(entry.data) : entry.data;
    const crc = crc32(raw);
    const packed = entry.store ? raw : await deflateRaw(raw);
    const method = entry.store || packed.length >= raw.length ? 0 : 8;
    const body = method === 0 ? raw : packed;

    const local = new Uint8Array(30 + name.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true);
    lv.setUint16(8, method, true);
    lv.setUint16(10, time, true);
    lv.setUint16(12, date, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, body.length, true);
    lv.setUint32(22, raw.length, true);
    lv.setUint16(26, name.length, true);
    local.set(name, 30);
    parts.push(local, body);

    const head = new Uint8Array(46 + name.length);
    const cv = new DataView(head.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, method, true);
    cv.setUint16(12, time, true);
    cv.setUint16(14, date, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, body.length, true);
    cv.setUint32(24, raw.length, true);
    cv.setUint16(28, name.length, true);
    cv.setUint32(42, offset, true);
    head.set(name, 46);
    central.push(head);
    offset += local.length + body.length;
  }
  const size = central.reduce((n, part) => n + part.length, 0);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, size, true);
  ev.setUint32(16, offset, true);
  return new Blob([...parts, ...central, end], { type });
}

export type ZipReader = Map<string, () => Promise<Bytes>>;

export function readZip(bytes: Bytes): ZipReader {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new ConvertError("This file looks damaged: its zip directory is missing.");
  let count = view.getUint16(eocd + 10, true);
  let pos = view.getUint32(eocd + 16, true);
  if ((pos === 0xffffffff || count === 0xffff) && eocd >= 20 && view.getUint32(eocd - 20, true) === 0x07064b50) {
    const z64 = Number(view.getBigUint64(eocd - 12, true));
    count = Number(view.getBigUint64(z64 + 32, true));
    pos = Number(view.getBigUint64(z64 + 48, true));
  }
  const entries: ZipReader = new Map();
  for (let n = 0; n < count && pos + 46 <= bytes.length; n++) {
    if (view.getUint32(pos, true) !== 0x02014b50) break;
    const method = view.getUint16(pos + 10, true);
    let packedSize = view.getUint32(pos + 20, true);
    const nameLength = view.getUint16(pos + 28, true);
    const extraLength = view.getUint16(pos + 30, true);
    const commentLength = view.getUint16(pos + 32, true);
    let localOffset = view.getUint32(pos + 42, true);
    const name = new TextDecoder()
      .decode(bytes.subarray(pos + 46, pos + 46 + nameLength))
      .replace(/\\/g, "/")
      .replace(/^\/+/, "");
    // Zip64 sizes and offsets live in the extra field.
    let extra = pos + 46 + nameLength;
    const extraEnd = extra + extraLength;
    while (extra + 4 <= extraEnd) {
      const id = view.getUint16(extra, true);
      const size = view.getUint16(extra + 2, true);
      if (id === 1) {
        let p = extra + 4;
        if (view.getUint32(pos + 24, true) === 0xffffffff) p += 8;
        if (packedSize === 0xffffffff) {
          packedSize = Number(view.getBigUint64(p, true));
          p += 8;
        }
        if (localOffset === 0xffffffff) localOffset = Number(view.getBigUint64(p, true));
      }
      extra += 4 + size;
    }
    pos = extraEnd + commentLength;
    if (name.endsWith("/")) continue;
    const at = localOffset;
    const packed = packedSize;
    entries.set(name, async () => {
      const start = at + 30 + view.getUint16(at + 26, true) + view.getUint16(at + 28, true);
      const raw = bytes.subarray(start, start + packed);
      if (method === 0) return raw.slice();
      if (method === 8) return inflateRaw(raw);
      throw new ConvertError(`"${name}" uses a compression this converter can't open.`, "unsupported");
    });
  }
  return entries;
}

/* ───────────────────────────── images ───────────────────────────── */

export function sniffImage(bytes: Bytes): string | null {
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return "image/png";
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46) return "image/gif";
  if (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[8] === 0x57 && bytes[9] === 0x45) return "image/webp";
  if (bytes[0] === 0x42 && bytes[1] === 0x4d) return "image/bmp";
  const head = latin1(bytes.subarray(0, 256)).trimStart();
  if (head.startsWith("<svg") || (head.startsWith("<?xml") && head.includes("<svg"))) return "image/svg+xml";
  return null;
}

/** Pixel size and colour channels of a JPEG, read from its frame header. */
export function jpegInfo(bytes: Bytes): { width: number; height: number; components: number } | null {
  let i = 2;
  while (i + 9 < bytes.length) {
    if (bytes[i] !== 0xff) return null;
    const marker = bytes[i + 1];
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      i += 2;
      continue;
    }
    const length = (bytes[i + 2] << 8) | bytes[i + 3];
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return {
        height: (bytes[i + 5] << 8) | bytes[i + 6],
        width: (bytes[i + 7] << 8) | bytes[i + 8],
        components: bytes[i + 9],
      };
    }
    i += 2 + length;
  }
  return null;
}

function pngSize(bytes: Bytes) {
  if (bytes.length < 24) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return { width: view.getUint32(16), height: view.getUint32(20) };
}

export function makeCanvas(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return canvas;
}

export async function canvasBytes(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Bytes> {
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
  if (!blob) throw new ConvertError("The browser could not encode an image.");
  return new Uint8Array(await blob.arrayBuffer());
}

const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];

function pngChunk(name: string, data: Bytes): Bytes {
  const chunk = new Uint8Array(12 + data.length);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) chunk[4 + i] = name.charCodeAt(i);
  chunk.set(data, 8);
  view.setUint32(8 + data.length, crc32(chunk.subarray(4, 8 + data.length)));
  return chunk;
}

/**
 * Turns canvas pixels (RGBA) into a PNG without the browser's encoder, which is held to about one
 * call a second while the window is hidden or covered. Grey and opaque pictures get smaller PNG types.
 */
export async function encodePng(rgba: Uint8ClampedArray | Uint8Array, width: number, height: number): Promise<Bytes> {
  let opaque = true;
  let grey = true;
  for (let p = 0; p < rgba.length && (opaque || grey); p += 4) {
    if (rgba[p + 3] !== 255) opaque = false;
    if (rgba[p] !== rgba[p + 1] || rgba[p] !== rgba[p + 2]) grey = false;
  }
  const channels = (grey ? 1 : 3) + (opaque ? 0 : 1);
  const colorType = grey ? (opaque ? 0 : 4) : opaque ? 2 : 6;
  const rowLength = width * channels;
  const raw = new Uint8Array((rowLength + 1) * height);
  const line = new Uint8Array(rowLength);
  const prev = new Uint8Array(rowLength);
  const sub = new Uint8Array(rowLength);
  const up = new Uint8Array(rowLength);
  const paeth = new Uint8Array(rowLength);
  for (let y = 0; y < height; y++) {
    let i = y * width * 4;
    let k = 0;
    for (let x = 0; x < width; x++, i += 4) {
      line[k++] = rgba[i];
      if (!grey) {
        line[k++] = rgba[i + 1];
        line[k++] = rgba[i + 2];
      }
      if (!opaque) line[k++] = rgba[i + 3];
    }
    // Pick the row filter (none, sub, up, Paeth) with the smallest sum, the usual PNG rule of thumb.
    // A byte d costs min(d, 256 - d), i.e. how far it is from zero as a signed value.
    let sumNone = 0;
    let sumSub = 0;
    let sumUp = 0;
    let sumPaeth = 0;
    for (let j = 0; j < rowLength; j++) {
      const v = line[j];
      const a = j >= channels ? line[j - channels] : 0;
      const b = prev[j];
      const c = j >= channels ? prev[j - channels] : 0;
      let pa = b - c;
      let pb = a - c;
      let pc = pa + pb;
      if (pa < 0) pa = -pa;
      if (pb < 0) pb = -pb;
      if (pc < 0) pc = -pc;
      const ds = (v - a) & 255;
      const du = (v - b) & 255;
      const dp = (v - (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 255;
      sub[j] = ds;
      up[j] = du;
      paeth[j] = dp;
      sumNone += v < 128 ? v : 256 - v;
      sumSub += ds < 128 ? ds : 256 - ds;
      sumUp += du < 128 ? du : 256 - du;
      sumPaeth += dp < 128 ? dp : 256 - dp;
    }
    let filter = 0;
    let row = line;
    let best = sumNone;
    if (sumSub < best) [filter, row, best] = [1, sub, sumSub];
    if (sumUp < best) [filter, row, best] = [2, up, sumUp];
    if (sumPaeth < best) [filter, row] = [4, paeth];
    const at = y * (rowLength + 1);
    raw[at] = filter;
    raw.set(row, at + 1);
    prev.set(line);
  }
  const header = new Uint8Array(13);
  const view = new DataView(header.buffer);
  view.setUint32(0, width);
  view.setUint32(4, height);
  header[8] = 8;
  header[9] = colorType;
  const parts = [new Uint8Array(PNG_SIGNATURE), pngChunk("IHDR", header), pngChunk("IDAT", await deflateZlib(raw)), pngChunk("IEND", new Uint8Array(0))];
  const out = new Uint8Array(parts.reduce((n, part) => n + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

/** Loads anything the browser can draw (including SVG) so it can be painted on a canvas. */
export async function loadDrawable(
  blob: Blob,
): Promise<{ source: CanvasImageSource; width: number; height: number; close: () => void }> {
  try {
    const bitmap = await createImageBitmap(blob);
    return { source: bitmap, width: bitmap.width, height: bitmap.height, close: () => bitmap.close() };
  } catch {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.src = url;
    try {
      await img.decode();
    } catch {
      URL.revokeObjectURL(url);
      throw new ConvertError("Image could not be decoded.");
    }
    const width = img.naturalWidth || 800;
    const height = img.naturalHeight || 600;
    return { source: img, width, height, close: () => URL.revokeObjectURL(url) };
  }
}

const MAX_IMAGE_SIDE = 4096;

/** Turns any picture into a PNG or JPEG the Word and PDF writers can embed. */
export async function makeImage(data: Bytes, mimeHint: string, alt: string): Promise<DocImage | null> {
  const mime = sniffImage(data) ?? mimeHint;
  if (mime === "image/png") {
    const size = pngSize(data);
    if (size && size.width > 0 && size.height > 0) return { mime, data, ...size, alt };
  }
  if (mime === "image/jpeg") {
    const info = jpegInfo(data);
    if (info && info.components !== 4) return { mime, data, width: info.width, height: info.height, alt };
  }
  try {
    const drawable = await loadDrawable(new Blob([data], { type: mime }));
    const scale = Math.min(1, MAX_IMAGE_SIDE / Math.max(drawable.width, drawable.height));
    const canvas = makeCanvas(drawable.width * scale, drawable.height * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(drawable.source, 0, 0, canvas.width, canvas.height);
    drawable.close();
    // CMYK JPEGs stay JPEG; everything else (GIF, WebP, BMP, SVG...) becomes a PNG.
    const asJpeg = mime === "image/jpeg";
    return {
      mime: asJpeg ? "image/jpeg" : "image/png",
      data: asJpeg
        ? await canvasBytes(canvas, "image/jpeg", 0.92)
        : await encodePng(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height),
      width: canvas.width,
      height: canvas.height,
      alt,
    };
  } catch {
    return null;
  }
}

interface ReadCtx {
  warnings: string[];
  assets?: Map<string, Blob>;
  zip?: ZipReader;
  refs: Map<string, string>;
}

async function loadImageSource(src: string, ctx: ReadCtx): Promise<{ bytes: Bytes; mime: string } | null> {
  const data = /^data:([^;,]*)(;base64)?,([\s\S]*)$/i.exec(src);
  if (data) {
    const bytes = data[2] ? fromBase64(data[3]) : utf8(decodeURIComponent(data[3]));
    return { bytes, mime: data[1] || "image/png" };
  }
  if (src.startsWith("zip:") && ctx.zip) {
    const entry = ctx.zip.get(src.slice(4));
    return entry ? { bytes: await entry(), mime: "" } : null;
  }
  let name = src.split(/[?#]/)[0];
  try {
    name = decodeURIComponent(name);
  } catch {
    // keep the raw name
  }
  const asset = ctx.assets?.get(name.split("/").pop()?.toLowerCase() ?? "");
  if (asset) return { bytes: new Uint8Array(await asset.arrayBuffer()), mime: asset.type };
  if (/^https?:\/\//i.test(src)) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    try {
      const response = await fetch(src, { signal: controller.signal });
      if (!response.ok) return null;
      return { bytes: new Uint8Array(await response.arrayBuffer()), mime: response.headers.get("content-type") ?? "" };
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }
  return null;
}

/** Loads every image a Markdown, HTML or Word file points at; ones that can't load become links. */
async function resolveImages(blocks: Block[], ctx: ReadCtx): Promise<Block[]> {
  const out: Block[] = [];
  for (const block of blocks) {
    if (block.t === "image" && block.image.src !== undefined) {
      const src = block.image.src;
      const loaded = await loadImageSource(src, ctx).catch(() => null);
      const image = loaded ? await makeImage(loaded.bytes, loaded.mime, block.image.alt) : null;
      if (image) out.push({ t: "image", image });
      else {
        const shown = src.startsWith("data:") ? "embedded image" : src.replace(/^zip:/, "");
        ctx.warnings.push(
          /^https?:/i.test(src)
            ? `An image at ${shown} could not be downloaded (the site blocks it), so it was kept as a link.`
            : `The image “${shown}” was not found. Drop the image files together with the document to include them.`,
        );
        const label = block.image.alt || shown.split("/").pop() || "image";
        out.push({ t: "para", content: [run(label, /^https?:/i.test(src) ? { href: src } : {})] });
      }
    } else if (block.t === "list") {
      const items: ListItem[] = [];
      for (const item of block.items) items.push({ ...item, blocks: await resolveImages(item.blocks, ctx) });
      out.push({ ...block, items });
    } else if (block.t === "quote") out.push({ t: "quote", blocks: await resolveImages(block.blocks, ctx) });
    else out.push(block);
  }
  return out;
}

const pendingImage = (src: string, alt: string): Block => ({
  t: "image",
  image: { mime: "image/png", data: new Uint8Array(0), width: 0, height: 0, alt, src },
});

/* ───────────────────────────── Markdown reader ───────────────────────────── */

type Tok = Inline | { t: "img"; src: string; alt: string } | { t: "pb" };

/** Removes a leading ☐ / ☑ / ☒ checkbox from a paragraph; returns whether it was ticked. */
function taskBox(tokens: Tok[]): boolean | undefined {
  const first = tokens.find((t): t is TextRun => t.t === "text" && !!t.text.trim());
  const box = first ? /^\s*([☐☑☒])\s*/.exec(first.text) : null;
  if (!first || !box) return undefined;
  first.text = first.text.slice(box[0].length);
  return box[1] !== "☐";
}

type Style = Omit<TextRun, "t" | "text">;

/** Turns a run of inline tokens into paragraphs, splitting out images and page breaks. */
function pushInline(blocks: Block[], tokens: Tok[]) {
  let current: Inline[] = [];
  const flush = () => {
    if (current.some((x) => x.t === "text" && x.text.trim())) blocks.push({ t: "para", content: current });
    current = [];
  };
  for (const tok of tokens) {
    if (tok.t === "img") {
      flush();
      blocks.push(pendingImage(tok.src, tok.alt));
    } else if (tok.t === "pb") {
      flush();
      blocks.push({ t: "pagebreak" });
    } else current.push(tok);
  }
  flush();
}

const inlineOnly = (tokens: Tok[]): Inline[] =>
  tokens.flatMap((tok): Inline[] => (tok.t === "img" ? (tok.alt ? [run(tok.alt)] : []) : tok.t === "pb" ? [] : [tok]));

const ESCAPABLE = "!\"#$%&'()*+,-./:;<=>?@[\\]^_`{|}~";
const STYLE_TAGS: Record<string, Style> = {
  b: { b: true },
  strong: { b: true },
  i: { i: true },
  em: { i: true },
  cite: { i: true },
  s: { s: true },
  del: { s: true },
  strike: { s: true },
  u: {},
  mark: {},
  span: {},
  sup: {},
  sub: {},
  small: {},
  big: {},
  abbr: {},
  ins: {},
  font: {},
  q: {},
  time: {},
  label: {},
  var: { i: true },
};
const CODE_TAGS = new Set(["code", "kbd", "samp", "tt"]);
const KNOWN_INLINE = new Set([...Object.keys(STYLE_TAGS), ...CODE_TAGS, "a", "br", "img", "wbr"]);

const runLength = (text: string, at: number, ch: string) => {
  let n = 0;
  while (text[at + n] === ch) n++;
  return n;
};

function codeClose(text: string, from: number, length: number): number {
  for (let j = from; j < text.length; ) {
    if (text[j] === "`") {
      const n = runLength(text, j, "`");
      if (n === length) return j;
      j += n;
    } else j++;
  }
  return -1;
}

const TAG_RE = /<(\/?)([a-z][a-z0-9-]*)\b((?:[^>"']|"[^"]*"|'[^']*')*)>/iy;
const AUTOLINK_RE = /<((?:https?|ftp|mailto):[^\s<>]+|[^\s<>@]+@[^\s<>@]+\.[a-z]{2,})>/iy;
const BARE_URL_RE = /(?:https?:\/\/|www\.)[^\s<]*[^\s<?!.,:;*_~'")\]]/iy;

function attr(attrs: string, name: string): string | null {
  const match = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i").exec(attrs);
  return match ? decodeEntities(match[1] ?? match[2] ?? match[3] ?? "") : null;
}

/** Finds the closing emphasis delimiter for an opener of `length` characters. */
function emphasisClose(text: string, from: number, ch: string, length: number): number {
  for (let j = from; j < text.length; ) {
    const c = text[j];
    if (c === "\\") {
      j += 2;
      continue;
    }
    if (c === "`") {
      const n = runLength(text, j, "`");
      const end = codeClose(text, j + n, n);
      j = end >= 0 ? end + n : j + n;
      continue;
    }
    if (c === "<") {
      TAG_RE.lastIndex = j;
      const tag = TAG_RE.exec(text);
      if (tag) {
        j += tag[0].length;
        continue;
      }
    }
    if (c === ch) {
      const n = runLength(text, j, ch);
      const before = text[j - 1];
      const after = text[j + n];
      const canClose = j > from && before !== undefined && !/\s/.test(before) && (ch !== "_" || !isWordChar(after));
      if (canClose) {
        if (n === length) return j;
        if (n === 3 && length < 3) return j + 3 - length;
        if (ch === "~" && n > length) return j + n - length;
      }
      j += n;
      continue;
    }
    j++;
  }
  return -1;
}

interface LinkMatch {
  text: string;
  url: string;
  end: number;
}

/** Parses `[text](url "title")`, `[text][ref]` and `[ref]` starting at `at`. */
function linkAt(text: string, at: number, ctx: ReadCtx): LinkMatch | null {
  let depth = 0;
  let close = -1;
  for (let j = at; j < text.length; j++) {
    const c = text[j];
    if (c === "\\") {
      j++;
      continue;
    }
    if (c === "`") {
      const n = runLength(text, j, "`");
      const end = codeClose(text, j + n, n);
      if (end >= 0) j = end + n - 1;
      continue;
    }
    if (c === "[") depth++;
    else if (c === "]" && --depth === 0) {
      close = j;
      break;
    }
  }
  if (close < 0) return null;
  const label = text.slice(at + 1, close);
  let p = close + 1;
  if (text[p] === "(") {
    p++;
    while (text[p] === " " || text[p] === "\n") p++;
    let url = "";
    if (text[p] === "<") {
      const end = text.indexOf(">", p);
      if (end < 0) return null;
      url = text.slice(p + 1, end);
      p = end + 1;
    } else {
      let parens = 0;
      while (p < text.length) {
        const c = text[p];
        if (c === "\\" && p + 1 < text.length) {
          url += text[p + 1];
          p += 2;
          continue;
        }
        if (/\s/.test(c)) break;
        if (c === "(") parens++;
        if (c === ")") {
          if (parens === 0) break;
          parens--;
        }
        url += c;
        p++;
      }
    }
    while (text[p] === " " || text[p] === "\n") p++;
    const quote = text[p];
    if (quote === '"' || quote === "'" || quote === "(") {
      const end = text.indexOf(quote === "(" ? ")" : quote, p + 1);
      if (end < 0) return null;
      p = end + 1;
      while (text[p] === " " || text[p] === "\n") p++;
    }
    if (text[p] !== ")") return null;
    return { text: label, url: decodeEntities(url), end: p + 1 };
  }
  if (text[p] === "[") {
    const end = text.indexOf("]", p);
    if (end > p) {
      const ref = (text.slice(p + 1, end) || label).trim().toLowerCase().replace(/\s+/g, " ");
      const url = ctx.refs.get(ref);
      if (url !== undefined) return { text: label, url, end: end + 1 };
    }
  }
  const url = ctx.refs.get(label.trim().toLowerCase().replace(/\s+/g, " "));
  return url !== undefined && !label.startsWith("^") ? { text: label, url, end: close + 1 } : null;
}

function mdInline(src: string, ctx: ReadCtx, style: Style = {}, out: Tok[] = []): Tok[] {
  let buf = "";
  const flush = () => {
    if (buf) out.push(run(decodeEntities(buf), style));
    buf = "";
  };
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (c === "\\") {
      const next = src[i + 1];
      if (next === "\n") {
        flush();
        out.push({ t: "br" });
        i += 2;
        while (src[i] === " ") i++;
        continue;
      }
      if (next && ESCAPABLE.includes(next)) {
        buf += next === "&" ? "&amp;" : next;
        i += 2;
        continue;
      }
    }
    if (c === "\n") {
      if (/ {2,}$/.test(buf)) {
        buf = buf.replace(/ +$/, "");
        flush();
        out.push({ t: "br" });
      } else buf = buf.replace(/ +$/, "") + " ";
      i++;
      while (src[i] === " " || src[i] === "\t") i++;
      continue;
    }
    if (c === "`") {
      const n = runLength(src, i, "`");
      const end = codeClose(src, i + n, n);
      if (end >= 0) {
        flush();
        let code = src.slice(i + n, end).replace(/\n/g, " ");
        if (/^ .*\S.* $/.test(code)) code = code.slice(1, -1);
        out.push(run(code, { ...style, code: true }));
        i = end + n;
        continue;
      }
      buf += src.slice(i, i + n);
      i += n;
      continue;
    }
    if (c === "!" && src[i + 1] === "[") {
      const link = linkAt(src, i + 1, ctx);
      if (link) {
        flush();
        const alt = mdInline(link.text, ctx)
          .map((tok) => (tok.t === "text" ? tok.text : ""))
          .join("");
        out.push({ t: "img", src: link.url, alt });
        i = link.end;
        continue;
      }
    }
    if (c === "[" && !style.href) {
      const link = linkAt(src, i, ctx);
      if (link) {
        flush();
        mdInline(link.text, ctx, { ...style, href: link.url }, out);
        i = link.end;
        continue;
      }
    }
    if (c === "<") {
      AUTOLINK_RE.lastIndex = i;
      const auto = AUTOLINK_RE.exec(src);
      if (auto) {
        flush();
        const url = /^[a-z]+:/i.test(auto[1]) ? auto[1] : `mailto:${auto[1]}`;
        out.push(run(auto[1], { ...style, href: style.href ?? url }));
        i += auto[0].length;
        continue;
      }
      if (src.startsWith("<!--", i)) {
        const end = src.indexOf("-->", i + 4);
        if (end >= 0) {
          if (/^<!--\s*page-?break\s*-->$/i.test(src.slice(i, end + 3))) {
            flush();
            out.push({ t: "pb" });
          }
          i = end + 3;
          continue;
        }
      }
      TAG_RE.lastIndex = i;
      const tag = TAG_RE.exec(src);
      const name = tag?.[2].toLowerCase();
      if (tag && name && KNOWN_INLINE.has(name)) {
        const after = i + tag[0].length;
        if (name === "br" || name === "wbr") {
          if (name === "br") {
            flush();
            out.push({ t: "br" });
          }
          i = after;
          continue;
        }
        if (name === "img") {
          const imgSrc = attr(tag[3], "src");
          if (imgSrc) {
            flush();
            out.push({ t: "img", src: imgSrc, alt: attr(tag[3], "alt") ?? "" });
          }
          i = after;
          continue;
        }
        if (!tag[1]) {
          const end = src.toLowerCase().indexOf(`</${name}>`, after);
          if (end >= 0) {
            flush();
            const inner = src.slice(after, end);
            if (CODE_TAGS.has(name)) out.push(run(decodeEntities(inner.replace(/<[^>]+>/g, "")), { ...style, code: true }));
            else if (name === "a") {
              const href = attr(tag[3], "href");
              mdInline(inner, ctx, href && !style.href ? { ...style, href } : style, out);
            } else mdInline(inner, ctx, { ...style, ...STYLE_TAGS[name] }, out);
            i = end + name.length + 3;
            continue;
          }
        }
        i = after;
        continue;
      }
    }
    if (c === "*" || c === "_" || (c === "~" && src[i + 1] === "~")) {
      const n = runLength(src, i, c);
      const before = src[i - 1];
      const after = src[i + n];
      const canOpen = after !== undefined && !/\s/.test(after) && (c !== "_" || !isWordChar(before));
      if (canOpen) {
        const tries = c === "~" ? [2] : n >= 3 ? [3, 2, 1] : n === 2 ? [2, 1] : [1];
        let matched = false;
        for (const k of tries) {
          const end = emphasisClose(src, i + n, c, k);
          if (end > i + n) {
            buf += c.repeat(n - k);
            flush();
            const inner = src.slice(i + n, end);
            const next: Style = { ...style };
            if (c === "~") next.s = true;
            else if (k === 3) {
              next.b = true;
              next.i = true;
            } else if (k === 2) next.b = true;
            else next.i = true;
            mdInline(inner, ctx, next, out);
            i = end + k;
            matched = true;
            break;
          }
        }
        if (matched) continue;
      }
      buf += src.slice(i, i + n);
      i += n;
      continue;
    }
    if ((c === "h" || c === "w" || c === "H" || c === "W") && !style.href && !isWordChar(src[i - 1])) {
      BARE_URL_RE.lastIndex = i;
      const url = BARE_URL_RE.exec(src);
      if (url) {
        let text = url[0];
        // Keep a closing bracket only when the URL opened one.
        while (text.endsWith(")") && (text.match(/\(/g)?.length ?? 0) < (text.match(/\)/g)?.length ?? 0)) {
          text = text.slice(0, -1);
        }
        flush();
        out.push(run(text, { ...style, href: /^www\./i.test(text) ? `https://${text}` : text }));
        i += text.length;
        continue;
      }
    }
    buf += c;
    i++;
  }
  flush();
  return out;
}

const FENCE_RE = /^ {0,3}(`{3,}|~{3,})[ \t]*([^`]*?)[ \t]*$/;
const ATX_RE = /^ {0,3}(#{1,6})(?:[ \t]+(.*?))?(?:[ \t]+#+)?[ \t]*$/;
const HR_RE = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/;
const QUOTE_RE = /^ {0,3}> ?/;
const ITEM_RE = /^( {0,3})([-+*]|\d{1,9}[.)])([ \t]+|$)/;
const DELIM_RE = /^ {0,3}\|?[ \t]*:?-+:?[ \t]*(\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*$/;
const SETEXT_RE = /^ {0,3}(=+|-+)[ \t]*$/;
const PAGEBREAK_RE =
  /^ {0,3}(<!--\s*page-?break\s*-->|\\(newpage|pagebreak|clearpage)|<div[^>]*page-break-(after|before)\s*:\s*always[^>]*>\s*<\/div>)\s*$/i;
const HTML_BLOCK_RE =
  /^ {0,3}<(\/?)(address|article|aside|blockquote|body|center|details|dialog|div|dl|figcaption|figure|footer|form|h[1-6]|header|hr|html|img|main|nav|ol|p|pre|section|summary|table|ul)(\s|\/?>|$)/i;

function expandTabs(line: string): string {
  let col = 0;
  let i = 0;
  while (i < line.length && (line[i] === " " || line[i] === "\t")) {
    col += line[i] === "\t" ? 4 - (col % 4) : 1;
    i++;
  }
  return i ? " ".repeat(col) + line.slice(i) : line;
}

const indentOf = (line: string) => line.length - line.trimStart().length;
const dedent = (line: string, n: number) => line.slice(Math.min(n, indentOf(line)));

function listMarker(line: string) {
  const m = ITEM_RE.exec(line);
  if (!m) return null;
  const marker = m[2];
  const ordered = /\d/.test(marker);
  const indent = m[1].length;
  const spaces = m[3].length;
  const rest = line.slice(m[0].length);
  const contentIndent = !rest.trim() || spaces > 4 ? indent + marker.length + 1 : indent + marker.length + spaces;
  return {
    ordered,
    delim: ordered ? marker.slice(-1) : marker,
    start: ordered ? parseInt(marker, 10) : 1,
    contentIndent,
    first: spaces > 4 ? " ".repeat(spaces - 1) + rest : rest,
    empty: !rest.trim(),
  };
}

function splitRow(line: string): string[] {
  let text = line.trim();
  if (text.startsWith("|")) text = text.slice(1);
  if (text.endsWith("|") && !text.endsWith("\\|")) text = text.slice(0, -1);
  const cells: string[] = [];
  let cell = "";
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "\\" && text[i + 1] === "|") {
      cell += "\\|";
      i++;
    } else if (text[i] === "|") {
      cells.push(cell.trim());
      cell = "";
    } else cell += text[i];
  }
  cells.push(cell.trim());
  return cells;
}

function isTableStart(line: string, next: string | undefined) {
  if (!next || !line.includes("|") || !DELIM_RE.test(next) || !next.includes("|")) return false;
  return splitRow(line).length === splitRow(next).length;
}

function startsBlock(line: string): boolean {
  if (FENCE_RE.test(line) || ATX_RE.test(line) || HR_RE.test(line) || QUOTE_RE.test(line)) return true;
  if (PAGEBREAK_RE.test(line) || HTML_BLOCK_RE.test(line)) return true;
  const item = listMarker(line);
  return !!item && !item.empty && (!item.ordered || item.start === 1);
}

function parseMdBlocks(lines: string[], ctx: ReadCtx): Block[] {
  const blocks: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i++;
      continue;
    }
    if (PAGEBREAK_RE.test(line)) {
      blocks.push({ t: "pagebreak" });
      i++;
      continue;
    }
    const fence = FENCE_RE.exec(line);
    if (fence) {
      const indent = indentOf(line);
      const closer = new RegExp(`^ {0,3}${fence[1][0] === "`" ? "`" : "~"}{${fence[1].length},}[ \\t]*$`);
      const body: string[] = [];
      i++;
      while (i < lines.length && !closer.test(lines[i])) body.push(dedent(lines[i++], indent));
      i++;
      blocks.push({ t: "code", lang: fence[2].split(/\s+/)[0] ?? "", text: body.join("\n") });
      continue;
    }
    const atx = ATX_RE.exec(line);
    if (atx) {
      blocks.push({ t: "heading", level: atx[1].length, content: inlineOnly(mdInline(atx[2] ?? "", ctx)) });
      i++;
      continue;
    }
    if (HR_RE.test(line)) {
      blocks.push({ t: "rule" });
      i++;
      continue;
    }
    if (QUOTE_RE.test(line)) {
      const inner: string[] = [];
      while (i < lines.length && lines[i].trim()) {
        const l = lines[i];
        if (QUOTE_RE.test(l)) inner.push(l.replace(QUOTE_RE, ""));
        else if (inner.length && inner[inner.length - 1].trim() && !startsBlock(l)) inner.push(l);
        else break;
        i++;
      }
      blocks.push({ t: "quote", blocks: parseMdBlocks(inner, ctx) });
      continue;
    }
    const first = listMarker(line);
    if (first) {
      const items: ListItem[] = [];
      while (i < lines.length) {
        const item = listMarker(lines[i]);
        if (!item || item.ordered !== first.ordered || item.delim !== first.delim) break;
        const body = [item.first];
        i++;
        let blank = false;
        while (i < lines.length) {
          const l = lines[i];
          if (!l.trim()) {
            body.push("");
            blank = true;
            i++;
            continue;
          }
          if (indentOf(l) >= item.contentIndent) {
            body.push(dedent(l, item.contentIndent));
            blank = false;
            i++;
            continue;
          }
          if (blank || startsBlock(l) || listMarker(l)) break;
          body.push(l.trim());
          i++;
        }
        while (body.length && !body[body.length - 1].trim()) body.pop();
        let checked: boolean | undefined;
        const task = /^\[([ xX])\](?:[ \t]+|$)/.exec(body[0] ?? "");
        if (task) {
          checked = task[1] !== " ";
          body[0] = body[0].slice(task[0].length);
        }
        items.push({ blocks: parseMdBlocks(body, ctx), checked });
        // Blank lines between items keep the list going.
        let peek = i;
        while (peek < lines.length && !lines[peek].trim()) peek++;
        const next = peek < lines.length ? listMarker(lines[peek]) : null;
        if (next && next.ordered === first.ordered && next.delim === first.delim) i = peek;
        else break;
      }
      blocks.push({ t: "list", ordered: first.ordered, start: first.start, items });
      continue;
    }
    if (indentOf(line) >= 4) {
      const body: string[] = [];
      while (i < lines.length && (!lines[i].trim() || indentOf(lines[i]) >= 4)) body.push(dedent(lines[i++], 4));
      while (body.length && !body[body.length - 1].trim()) body.pop();
      blocks.push({ t: "code", lang: "", text: body.join("\n") });
      continue;
    }
    if (line.trimStart().startsWith("<!--")) {
      while (i < lines.length && !lines[i].includes("-->")) i++;
      i++;
      continue;
    }
    if (HTML_BLOCK_RE.test(line)) {
      const html: string[] = [];
      while (i < lines.length && lines[i].trim()) html.push(lines[i++]);
      blocks.push(...htmlFragment(html.join("\n"), ctx));
      continue;
    }
    if (isTableStart(line, lines[i + 1])) {
      const header = splitRow(line);
      const align = splitRow(lines[i + 1]).map((cell): Align => {
        const left = cell.startsWith(":");
        const right = cell.endsWith(":");
        return left && right ? "center" : right ? "right" : left ? "left" : null;
      });
      const rows = [header];
      i += 2;
      while (i < lines.length && lines[i].trim() && lines[i].includes("|") && !startsBlock(lines[i])) {
        rows.push(splitRow(lines[i++]));
      }
      blocks.push({
        t: "table",
        header: true,
        align,
        rows: rows.map((row) =>
          Array.from({ length: header.length }, (_, c) => inlineOnly(mdInline(row[c] ?? "", ctx))),
        ),
      });
      continue;
    }
    const para = [line.trimStart()];
    i++;
    let heading = 0;
    while (i < lines.length) {
      const l = lines[i];
      if (!l.trim()) break;
      const setext = SETEXT_RE.exec(l);
      if (setext) {
        heading = setext[1][0] === "=" ? 1 : 2;
        i++;
        break;
      }
      if (startsBlock(l) || isTableStart(l, lines[i + 1])) break;
      para.push(l.trimStart());
      i++;
    }
    const text = para.join("\n");
    if (heading) blocks.push({ t: "heading", level: heading, content: inlineOnly(mdInline(text.trim(), ctx)) });
    else pushInline(blocks, mdInline(text.replace(/\s+$/, ""), ctx));
  }
  return blocks;
}

async function readMarkdown(text: string, ctx: ReadCtx): Promise<{ blocks: Block[]; title: string }> {
  let lines = text.replace(/\r\n?/g, "\n").split("\n").map(expandTabs);
  let title = "";
  // YAML front matter
  if (lines[0]?.trim() === "---") {
    const end = lines.findIndex((l, idx) => idx > 0 && /^(---|\.\.\.)\s*$/.test(l));
    if (end > 0 && end < 80 && lines.slice(1, end).every((l) => !l.trim() || /^[\w-]+\s*:|^\s+|^-\s/.test(l))) {
      title = lines
        .slice(1, end)
        .find((l) => /^title\s*:/i.test(l))
        ?.replace(/^title\s*:\s*/i, "")
        .replace(/^["']|["']$/g, "")
        .trim() ?? "";
      lines = lines.slice(end + 1);
    }
  }
  // Link reference definitions (outside code fences).
  let inFence = false;
  lines = lines.filter((line) => {
    if (FENCE_RE.test(line)) inFence = !inFence;
    if (inFence) return true;
    const def = /^ {0,3}\[([^\]^][^\]]*)\]:\s*<?([^\s>]+)>?(?:\s+(?:"[^"]*"|'[^']*'|\([^)]*\)))?\s*$/.exec(line);
    if (!def) return true;
    ctx.refs.set(def[1].trim().toLowerCase().replace(/\s+/g, " "), def[2]);
    return false;
  });
  const blocks = await resolveImages(parseMdBlocks(lines, ctx), ctx);
  return { blocks, title };
}

/* ───────────────────────────── HTML reader ───────────────────────────── */

const HTML_BLOCK_TAGS = new Set(
  "address article aside body center dd details dialog div dl dt fieldset figcaption figure footer form header hgroup html li main nav p section summary tbody thead tfoot tr td th".split(
    " ",
  ),
);
const HTML_SKIP = new Set(
  "script style noscript template head title meta link svg canvas iframe object embed select textarea video audio map button".split(
    " ",
  ),
);

function htmlStyle(el: Element, style: Style): Style {
  const tag = el.localName.toLowerCase();
  const next: Style = { ...style };
  if (tag === "b" || tag === "strong") next.b = true;
  if (tag === "i" || tag === "em" || tag === "cite" || tag === "dfn" || tag === "var") next.i = true;
  if (tag === "s" || tag === "del" || tag === "strike") next.s = true;
  if (CODE_TAGS.has(tag)) next.code = true;
  if (tag === "a") {
    const href = el.getAttribute("href");
    if (href && !/^\s*javascript:/i.test(href)) next.href = href;
  }
  const css = el.getAttribute("style");
  if (css) {
    const weight = /font-weight\s*:\s*([a-z0-9]+)/i.exec(css)?.[1];
    if (weight) next.b = weight === "bold" || weight === "bolder" || Number(weight) >= 600;
    const fontStyle = /font-style\s*:\s*([a-z]+)/i.exec(css)?.[1];
    if (fontStyle) next.i = fontStyle === "italic" || fontStyle === "oblique";
    if (/text-decoration[^;]*line-through/i.test(css)) next.s = true;
    if (/font-family\s*:[^;]*(monospace|courier|consolas|menlo|monaco)/i.test(css)) next.code = true;
  }
  return next;
}

function flattenCell(blocks: Block[], extra: Block[]): Inline[] {
  const out: Inline[] = [];
  const add = (inlines: Inline[]) => {
    if (out.length && inlines.length) out.push({ t: "br" });
    out.push(...inlines);
  };
  for (const block of blocks) {
    if (block.t === "heading" || block.t === "para") add(block.content.map((x) => (x.t === "text" && block.t === "heading" ? run(x.text, { ...x, b: true }) : x)));
    else if (block.t === "list") block.items.forEach((item, n) => add([run(block.ordered ? `${block.start + n}. ` : "• "), ...flattenCell(item.blocks, extra)]));
    else if (block.t === "code") add([run(block.text, { code: true })]);
    else if (block.t === "quote") add(flattenCell(block.blocks, extra));
    else if (block.t === "table") block.rows.forEach((row) => add(row.flatMap((cell, c) => (c ? [run(" · "), ...cell] : cell))));
    else if (block.t === "image") extra.push(block);
  }
  return out;
}

function htmlBlocks(root: Element, ctx: ReadCtx): Block[] {
  const out: Block[] = [];
  let line: Tok[] = [];
  const flush = () => {
    if (line.length) pushInline(out, line);
    line = [];
  };
  const visit = (node: Node, style: Style, pre: boolean) => {
    if (node.nodeType === 3) {
      const text = pre ? (node.nodeValue ?? "") : (node.nodeValue ?? "").replace(/[ \t\n\r\f]+/g, " ");
      if (text) line.push(run(text, style));
      return;
    }
    if (node.nodeType !== 1) return;
    const el = node as Element;
    const tag = el.localName.toLowerCase();
    const css = el.getAttribute("style") ?? "";
    if (HTML_SKIP.has(tag) || el.hasAttribute("hidden") || /display\s*:\s*none/i.test(css)) return;
    if (/page-break-before\s*:\s*always|break-before\s*:\s*page/i.test(css)) line.push({ t: "pb" });
    switch (tag) {
      case "br":
        line.push({ t: "br" });
        return;
      case "img": {
        const src = el.getAttribute("src");
        if (src) line.push({ t: "img", src, alt: el.getAttribute("alt") ?? "" });
        return;
      }
      case "hr":
        flush();
        out.push({ t: "rule" });
        return;
      case "h1":
      case "h2":
      case "h3":
      case "h4":
      case "h5":
      case "h6":
        flush();
        out.push({ t: "heading", level: Number(tag[1]), content: inlineOnly(htmlInline(el, ctx)) });
        return;
      case "pre": {
        flush();
        const code = el.querySelector("code");
        const cls = `${el.getAttribute("class") ?? ""} ${code?.getAttribute("class") ?? ""}`;
        const lang = /(?:language|lang)-([\w+#-]+)/.exec(cls)?.[1] ?? "";
        out.push({ t: "code", lang, text: (el.textContent ?? "").replace(/^\n/, "").replace(/\n$/, "") });
        return;
      }
      case "blockquote":
        flush();
        out.push({ t: "quote", blocks: htmlBlocks(el, ctx) });
        return;
      case "ul":
      case "ol":
        flush();
        out.push(htmlList(el, ctx));
        return;
      case "table":
        flush();
        out.push(...htmlTable(el, ctx));
        return;
      case "input":
        if (el.getAttribute("type") === "checkbox") line.push(run(el.hasAttribute("checked") ? "☑ " : "☐ "));
        return;
    }
    if (HTML_BLOCK_TAGS.has(tag)) {
      flush();
      for (const child of Array.from(el.childNodes)) visit(child, style, pre);
      flush();
      if (/page-break-after\s*:\s*always|break-after\s*:\s*page/i.test(css)) out.push({ t: "pagebreak" });
      return;
    }
    const next = htmlStyle(el, style);
    if (next.code && !style.code) {
      line.push(run((el.textContent ?? "").replace(/\s+/g, " "), next));
      return;
    }
    for (const child of Array.from(el.childNodes)) visit(child, next, pre);
  };
  for (const child of Array.from(root.childNodes)) visit(child, {}, false);
  flush();
  return out;
}

function htmlInline(el: Element, ctx: ReadCtx): Tok[] {
  const blocks = htmlBlocks(el, ctx);
  return flattenCell(blocks, []);
}

function htmlList(el: Element, ctx: ReadCtx): Block {
  const ordered = el.localName.toLowerCase() === "ol";
  const items: ListItem[] = [];
  for (const child of Array.from(el.children)) {
    const tag = child.localName.toLowerCase();
    if (tag === "ul" || tag === "ol") {
      const last = items[items.length - 1];
      if (last) last.blocks.push(htmlList(child, ctx));
      else items.push({ blocks: [htmlList(child, ctx)] });
      continue;
    }
    if (tag !== "li") continue;
    let checked: boolean | undefined;
    const box = Array.from(child.querySelectorAll("input[type=checkbox]")).find((input) => input.closest("li") === child);
    if (box) {
      checked = box.hasAttribute("checked");
      box.remove();
    }
    items.push({ blocks: htmlBlocks(child, ctx), checked });
  }
  return { t: "list", ordered, start: Number(el.getAttribute("start")) || 1, items };
}

function htmlTable(table: Element, ctx: ReadCtx): Block[] {
  const extra: Block[] = [];
  const rows: Inline[][][] = [];
  const align: Align[] = [];
  const carry: number[] = [];
  const trs = Array.from(table.querySelectorAll("tr")).filter((tr) => tr.closest("table") === table);
  let header = false;
  trs.forEach((tr, r) => {
    const row: Inline[][] = [];
    let col = 0;
    const skipCarried = () => {
      while (carry[col] > 0) {
        carry[col]--;
        row.push([]);
        col++;
      }
    };
    const cells = Array.from(tr.children).filter((c) => c.localName === "td" || c.localName === "th");
    if (r === 0) header = cells.length > 0 && (cells.every((c) => c.localName === "th") || tr.parentElement?.localName === "thead");
    for (const cell of cells) {
      skipCarried();
      row.push(flattenCell(htmlBlocks(cell, ctx), extra));
      const css = `${cell.getAttribute("style") ?? ""}`;
      const a = (cell.getAttribute("align") ?? /text-align\s*:\s*(left|center|right)/i.exec(css)?.[1] ?? "").toLowerCase();
      if (align[col] === undefined && (a === "left" || a === "center" || a === "right")) align[col] = a;
      const span = Math.max(1, Math.min(50, Number(cell.getAttribute("colspan")) || 1));
      const down = Math.max(1, Math.min(500, Number(cell.getAttribute("rowspan")) || 1));
      for (let k = 0; k < span; k++) {
        if (k) row.push([]);
        if (down > 1) carry[col] = down - 1;
        col++;
      }
    }
    skipCarried();
    rows.push(row);
  });
  if (!rows.length) return extra;
  const cols = Math.max(...rows.map((r) => r.length));
  return [
    { t: "table", rows, header, align: Array.from({ length: cols }, (_, c) => align[c] ?? null) },
    ...extra,
  ];
}

function htmlFragment(html: string, ctx: ReadCtx): Block[] {
  if (typeof DOMParser === "undefined") return [{ t: "para", content: [run(html.replace(/<[^>]+>/g, " "))] }];
  const doc = new DOMParser().parseFromString(html, "text/html");
  return htmlBlocks(doc.body, ctx);
}

async function readHtml(text: string, ctx: ReadCtx): Promise<{ blocks: Block[]; title: string }> {
  const doc = new DOMParser().parseFromString(text, "text/html");
  const root = doc.querySelector("article") ?? doc.querySelector("main") ?? doc.body;
  const blocks = await resolveImages(htmlBlocks(root, ctx), ctx);
  return { blocks, title: doc.title.trim() };
}

/* ───────────────────────────── text and CSV readers ───────────────────────────── */

const CODE_EXT: Record<string, string> = {
  json: "json",
  xml: "xml",
  yaml: "yaml",
  yml: "yaml",
  ini: "ini",
  cfg: "ini",
  conf: "ini",
  toml: "toml",
  log: "",
};
const TXT_ITEM = /^( *)([\u2022\u25e6\u25aa\u25b8\u2023*+-]|(\d{1,3})[.)])\s+(?:\[([ xX])\]\s+)?(.*)$/;

/**
 * Plain text keeps the usual plain-text conventions: underlined headings, bullet and number
 * lines, "> " quotes, 4-space code, column tables and ---- lines. Data and log files stay as code.
 */
function readPlainText(text: string, name = ""): Block[] {
  const clean = text.replace(/\r\n?/g, "\n").replace(/\t/g, "    ");
  const ext = (/\.([a-z0-9]+)$/i.exec(name)?.[1] ?? "").toLowerCase();
  if (ext in CODE_EXT) return clean.trim() ? [{ t: "code", lang: CODE_EXT[ext], text: clean.replace(/\s+$/, "") }] : [];
  const lines = clean.split("\n");
  const blocks: Block[] = [];
  let lastCode: Extract<Block, { t: "code" }> | null = null;
  let k = 0;
  while (k < lines.length) {
    if (!lines[k].trim()) {
      k++;
      continue;
    }
    const group: string[] = [];
    while (k < lines.length && lines[k].trim()) group.push(lines[k++].replace(/\s+$/, ""));
    // Code: every line indented by four spaces (blank lines between such groups stay inside).
    if (group.every((l) => l.startsWith("    "))) {
      const body = group.map((l) => l.slice(4)).join("\n");
      if (lastCode) lastCode.text += `\n\n${body}`;
      else {
        lastCode = { t: "code", lang: "", text: body };
        blocks.push(lastCode);
      }
      continue;
    }
    lastCode = null;
    blocks.push(...plainGroup(group));
  }
  return blocks;
}

function plainGroup(group: string[]): Block[] {
  const first = group[0].trim();
  const underline = group[1]?.trim() ?? "";
  if (group.length >= 2 && /^(=+|-+)$/.test(underline) && underline.length >= 3 && !TXT_ITEM.test(group[0])) {
    const heading: Block = { t: "heading", level: underline[0] === "=" ? 1 : 2, content: [run(first)] };
    return [heading, ...(group.length > 2 ? plainGroup(group.slice(2)) : [])];
  }
  if (group.length === 1 && /^([-*_=])(\s*\1){2,}$/.test(first)) return [{ t: "rule" }];
  if (group.every((l) => /^\s*>/.test(l))) {
    return [{ t: "quote", blocks: readPlainText(group.map((l) => l.replace(/^\s*> ?/, "")).join("\n")) }];
  }
  const separator = (l: string) => /^[\s|:+=-]+$/.test(l) && l.includes("-");
  if (group.length >= 2 && group.every((l) => l.includes("|") || separator(l))) {
    const sep = group.findIndex(separator);
    const rows = group
      .filter((l) => !separator(l))
      .map((l) =>
        l
          .trim()
          .replace(/^\|/, "")
          .replace(/\|$/, "")
          .split("|")
          .map((cell): Inline[] => (cell.trim() ? [run(cell.trim())] : [])),
      );
    const counts = rows.map((r) => r.length);
    if (rows.length >= 2 && Math.min(...counts) >= 2 && Math.max(...counts) - Math.min(...counts) <= 1) {
      const cols = Math.max(...counts);
      return [{ t: "table", header: sep === 1, align: Array(cols).fill(null), rows: rows.map((r) => Array.from({ length: cols }, (_, c) => r[c] ?? [])) }];
    }
  }
  if (TXT_ITEM.test(group[0])) return plainList(group);
  // Hard-wrapped prose (long lines) is one paragraph; short lines (addresses, poems, notes) keep their breaks.
  const long = group.slice(0, -1).filter((l) => l.trim().length >= 50).length;
  const wrapped = group.length > 1 && long >= (group.length - 1) * 0.8;
  const content: Inline[] = [];
  group.forEach((l, n) => {
    if (n) content.push(wrapped ? run(" ") : { t: "br" });
    content.push(run(wrapped ? l.trim() : l.replace(/^ +/, "")));
  });
  return [{ t: "para", content: tidyInlines(content) }];
}

function plainList(group: string[]): Block[] {
  type ListBlock = Extract<Block, { t: "list" }>;
  const root: ListBlock[] = [];
  const stack: { indent: number; list: ListBlock }[] = [];
  let lastPara: Extract<Block, { t: "para" }> | null = null;
  for (const line of group) {
    const m = TXT_ITEM.exec(line);
    if (!m) {
      // A wrapped line continues the item above.
      if (lastPara) lastPara.content.push(run(` ${line.trim()}`));
      continue;
    }
    const indent = m[1].length;
    const ordered = m[3] !== undefined;
    while (stack.length && stack[stack.length - 1].indent > indent) stack.pop();
    let top = stack[stack.length - 1];
    if (top && top.indent === indent && top.list.ordered !== ordered) {
      stack.pop();
      top = stack[stack.length - 1];
    }
    if (!top || top.indent < indent) {
      const list: ListBlock = { t: "list", ordered, start: ordered ? Number(m[3]) : 1, items: [] };
      const parent = top?.list.items[top.list.items.length - 1];
      if (parent) parent.blocks.push(list);
      else root.push(list);
      top = { indent, list };
      stack.push(top);
    }
    lastPara = { t: "para", content: [run(m[5])] };
    top.list.items.push({ blocks: [lastPara], ...(m[4] !== undefined ? { checked: m[4] !== " " } : {}) });
  }
  return root;
}

export function parseCsv(text: string): string[][] {
  const sample = text.slice(0, 5000);
  const counts = [",", ";", "\t", "|"].map((d) => [d, sample.split(d).length] as const).sort((a, b) => b[1] - a[1]);
  const delim = counts[0][1] > 1 ? counts[0][0] : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += c;
    } else if (c === '"' && !cell.trim()) {
      quoted = true;
      cell = "";
    } else if (c === delim) {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += c;
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((v) => v.trim()));
}

/* ───────────────────────────── Word (.docx) reader ───────────────────────────── */

const W_NS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const R_NS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const MONO_FONT = /consol|courier|mono|menlo|monaco|lucida console|source code|fira code|cascadia|inconsolata|andale/i;

const kids = (el: Element | null | undefined, name?: string) =>
  el ? Array.from(el.children).filter((c) => !name || c.localName === name) : [];
const kid = (el: Element | null | undefined, name: string) => kids(el, name)[0] ?? null;
const wAttr = (el: Element | null | undefined, name: string) =>
  el ? (el.getAttributeNS(W_NS, name) ?? el.getAttribute(`w:${name}`)) : null;
/** A Word on/off property: present means on unless its value says otherwise. */
const toggle = (el: Element | null) => {
  if (!el) return undefined;
  const value = wAttr(el, "val");
  return value === null || !/^(0|false|off|none)$/i.test(value);
};

interface WordStyle {
  name: string;
  basedOn?: string;
  heading?: number;
  title?: boolean;
  code?: boolean;
  quote?: boolean;
  b?: boolean;
  i?: boolean;
  numId?: string;
  ilvl?: number;
}

function wordStyles(doc: Document | null) {
  const raw = new Map<string, WordStyle>();
  let defaultPara = "Normal";
  for (const el of kids(doc?.documentElement, "style")) {
    const id = wAttr(el, "styleId") ?? "";
    const name = wAttr(kid(el, "name"), "val") ?? id;
    if (wAttr(el, "type") === "paragraph" && /^(1|true|on)$/i.test(wAttr(el, "default") ?? "")) defaultPara = id;
    const pPr = kid(el, "pPr");
    const rPr = kid(el, "rPr");
    const outline = wAttr(kid(pPr, "outlineLvl"), "val");
    const font = `${wAttr(kid(rPr, "rFonts"), "ascii") ?? ""} ${wAttr(kid(rPr, "rFonts"), "hAnsi") ?? ""}`;
    const heading = /^(heading|überschrift|titre|título|titolo|kop|заголовок)\s*([1-9])$/i.exec(name)?.[2];
    const numPr = kid(pPr, "numPr");
    raw.set(id, {
      name,
      basedOn: wAttr(kid(el, "basedOn"), "val") ?? undefined,
      heading: heading ? Number(heading) : outline !== null && Number(outline) < 9 ? Number(outline) + 1 : undefined,
      title: /^title$/i.test(name) || undefined,
      code: /code|source|preformat|plain text|html pre|macro/i.test(name) || MONO_FONT.test(font) || undefined,
      quote: /quot|block ?text|citation|intense/i.test(name) || undefined,
      b: toggle(kid(rPr, "b")),
      i: toggle(kid(rPr, "i")),
      numId: wAttr(kid(numPr, "numId"), "val") ?? undefined,
      ilvl: numPr ? Number(wAttr(kid(numPr, "ilvl"), "val") ?? 0) : undefined,
    });
  }
  const cache = new Map<string, WordStyle>();
  const resolve = (id: string, depth = 0): WordStyle => {
    const hit = cache.get(id);
    if (hit) return hit;
    const own = raw.get(id);
    if (!own) return { name: id };
    const parent = own.basedOn && depth < 12 ? resolve(own.basedOn, depth + 1) : { name: "" };
    const merged: WordStyle = { ...parent };
    for (const [key, value] of Object.entries(own)) if (value !== undefined) Object.assign(merged, { [key]: value });
    cache.set(id, merged);
    return merged;
  };
  return { resolve, defaultPara };
}

function wordNumbering(doc: Document | null) {
  const abstract = new Map<string, Map<number, { fmt: string; start: number }>>();
  const nums = new Map<string, { abs: string; starts: Map<number, number> }>();
  for (const el of kids(doc?.documentElement, "abstractNum")) {
    const levels = new Map<number, { fmt: string; start: number }>();
    for (const lvl of kids(el, "lvl")) {
      levels.set(Number(wAttr(lvl, "ilvl") ?? 0), {
        fmt: wAttr(kid(lvl, "numFmt"), "val") ?? "decimal",
        start: Number(wAttr(kid(lvl, "start"), "val") ?? 1),
      });
    }
    abstract.set(wAttr(el, "abstractNumId") ?? "", levels);
  }
  for (const el of kids(doc?.documentElement, "num")) {
    const starts = new Map<number, number>();
    for (const o of kids(el, "lvlOverride")) {
      const start = wAttr(kid(o, "startOverride"), "val");
      if (start !== null) starts.set(Number(wAttr(o, "ilvl") ?? 0), Number(start));
    }
    nums.set(wAttr(el, "numId") ?? "", { abs: wAttr(kid(el, "abstractNumId"), "val") ?? "", starts });
  }
  return (numId: string, ilvl: number) => {
    const num = nums.get(numId);
    if (!num || numId === "0") return null;
    const level = abstract.get(num.abs)?.get(ilvl);
    if (level?.fmt === "none") return null;
    return {
      ordered: !!level && level.fmt !== "bullet",
      start: num.starts.get(ilvl) ?? level?.start ?? 1,
      key: `${num.abs}:${ilvl}`,
    };
  };
}

async function readDocx(zip: ZipReader, ctx: ReadCtx): Promise<{ blocks: Block[]; title: string }> {
  const xml = async (path: string) => {
    const entry = zip.get(path);
    return entry ? new DOMParser().parseFromString(decodeText(await entry()), "application/xml") : null;
  };
  const doc = await xml("word/document.xml");
  const body = doc?.getElementsByTagNameNS(W_NS, "body")[0];
  if (!doc || !body) throw new ConvertError("This Word file has no readable document body.", "unsupported");
  const { resolve, defaultPara } = wordStyles(await xml("word/styles.xml"));
  const listInfo = wordNumbering(await xml("word/numbering.xml"));
  const rels = new Map<string, string>();
  for (const rel of Array.from((await xml("word/_rels/document.xml.rels"))?.documentElement.children ?? [])) {
    const target = rel.getAttribute("Target") ?? "";
    const external = rel.getAttribute("TargetMode") === "External";
    rels.set(rel.getAttribute("Id") ?? "", external ? target : target.startsWith("/") ? target.slice(1) : `word/${target}`.replace(/word\/\.\.\//, ""));
  }
  const core = await xml("docProps/core.xml");
  const title = core?.getElementsByTagName("dc:title")[0]?.textContent?.trim() ?? "";
  const usesTitle = Array.from(doc.getElementsByTagNameNS(W_NS, "pStyle")).some((s) => resolve(wAttr(s, "val") ?? "").title);
  const counters = new Map<string, number>();
  let hiddenCount = 0;

  /** Text runs, links, breaks and pictures inside a paragraph. */
  const readRuns = (el: Element, para: WordStyle, style: Style, out: Tok[], fields: { href?: string; instr: string; result: boolean }[]) => {
    for (const node of Array.from(el.children)) {
      const name = node.localName;
      if (name === "r") {
        const rPr = kid(node, "rPr");
        if (toggle(kid(rPr, "vanish"))) {
          hiddenCount++;
          continue;
        }
        const charStyle = resolve(wAttr(kid(rPr, "rStyle"), "val") ?? "");
        const fonts = kid(rPr, "rFonts");
        const font = `${wAttr(fonts, "ascii") ?? ""} ${wAttr(fonts, "hAnsi") ?? ""}`;
        const fieldHref = [...fields].reverse().find((f) => f.result && f.href)?.href;
        const runStyle: Style = {
          b: toggle(kid(rPr, "b")) ?? charStyle.b ?? para.b,
          i: toggle(kid(rPr, "i")) ?? charStyle.i ?? para.i,
          s: toggle(kid(rPr, "strike")) || toggle(kid(rPr, "dstrike")),
          code: MONO_FONT.test(font) || charStyle.code || para.code,
          href: style.href ?? fieldHref,
        };
        for (const part of Array.from(node.children)) {
          switch (part.localName) {
            case "t":
              if (!fields.some((f) => !f.result)) out.push(run(part.textContent ?? "", runStyle));
              break;
            case "tab":
              out.push(run(runStyle.code ? "    " : " ", runStyle));
              break;
            case "br":
            case "cr":
              out.push(wAttr(part, "type") === "page" ? { t: "pb" } : { t: "br" });
              break;
            case "noBreakHyphen":
              out.push(run("-", runStyle));
              break;
            case "sym": {
              const code = parseInt(wAttr(part, "char") ?? "", 16);
              if (code) out.push(run(code >= 0xf000 ? "•" : String.fromCharCode(code), runStyle));
              break;
            }
            case "fldChar": {
              const type = wAttr(part, "fldCharType");
              if (type === "begin") fields.push({ instr: "", result: false });
              else if (type === "separate" && fields.length) {
                const field = fields[fields.length - 1];
                field.result = true;
                const link = /HYPERLINK\s+"([^"]+)"/i.exec(field.instr);
                if (link) field.href = link[1];
              } else if (type === "end") fields.pop();
              break;
            }
            case "instrText":
              if (fields.length) fields[fields.length - 1].instr += part.textContent ?? "";
              break;
            case "drawing":
            case "pict":
            case "object": {
              const blip =
                Array.from(part.getElementsByTagName("*")).find((x) => x.localName === "blip" || x.localName === "imagedata") ?? null;
              const id = blip?.getAttributeNS(R_NS, "embed") ?? blip?.getAttributeNS(R_NS, "id") ?? blip?.getAttribute("r:embed") ?? blip?.getAttribute("r:id");
              const target = id ? rels.get(id) : undefined;
              const docPr = Array.from(part.getElementsByTagName("*")).find((x) => x.localName === "docPr");
              if (target) out.push({ t: "img", src: `zip:${target}`, alt: docPr?.getAttribute("descr") || docPr?.getAttribute("title") || "" });
              break;
            }
          }
        }
      } else if (name === "hyperlink") {
        const id = node.getAttributeNS(R_NS, "id") ?? node.getAttribute("r:id");
        const target = id ? rels.get(id) : undefined;
        readRuns(node, para, target && !style.href ? { ...style, href: target } : style, out, fields);
      } else if (name === "fldSimple") {
        const link = /HYPERLINK\s+"([^"]+)"/i.exec(wAttr(node, "instr") ?? "");
        readRuns(node, para, link && !style.href ? { ...style, href: link[1] } : style, out, fields);
      } else if (name === "oMath" || name === "oMathPara") {
        const text = Array.from(node.getElementsByTagName("*"))
          .filter((x) => x.localName === "t")
          .map((x) => x.textContent ?? "")
          .join("");
        if (text) out.push(run(text, { ...style, i: true }));
      } else if (["ins", "smartTag", "customXml", "sdt", "sdtContent", "moveTo", "dir", "bdo"].includes(name)) {
        readRuns(node, para, style, out, fields);
      }
    }
  };

  const readBody = (container: Element): Block[] => {
    const out: Block[] = [];
    const stack: { list: Extract<Block, { t: "list" }>; ilvl: number; key: string }[] = [];
    // Consecutive code-styled paragraphs become one code block; quote paragraphs one quote.
    const pending: { code: string[] | null; quote: Block[] | null } = { code: null, quote: null };
    const flushCode = () => {
      if (pending.code) out.push({ t: "code", lang: "", text: pending.code.join("\n") });
      pending.code = null;
    };
    const flushQuote = () => {
      if (pending.quote) out.push({ t: "quote", blocks: pending.quote });
      pending.quote = null;
    };
    const closeAll = () => {
      stack.length = 0;
      flushCode();
      flushQuote();
    };
    const flat = (el: Element): Element[] =>
      kids(el).flatMap((c) =>
        c.localName === "sdt" ? flat(kid(c, "sdtContent") ?? c) : ["customXml", "ins", "sdtContent"].includes(c.localName) ? flat(c) : [c],
      );
    for (const node of flat(container)) {
      if (node.localName === "tbl") {
        closeAll();
        out.push(...readTable(node));
        continue;
      }
      if (node.localName !== "p") continue;
      const pPr = kid(node, "pPr");
      const styleId = wAttr(kid(pPr, "pStyle"), "val") ?? defaultPara;
      const pStyle = resolve(styleId);
      if (toggle(kid(pPr, "pageBreakBefore"))) {
        closeAll();
        out.push({ t: "pagebreak" });
      }
      const numPr = kid(pPr, "numPr");
      const numId = wAttr(kid(numPr, "numId"), "val") ?? pStyle.numId;
      const ilvl = Number(wAttr(kid(numPr, "ilvl"), "val") ?? pStyle.ilvl ?? 0);
      const outline = wAttr(kid(pPr, "outlineLvl"), "val");
      const level = pStyle.title ? 1 : pStyle.heading ?? (outline !== null && Number(outline) < 9 ? Number(outline) + 1 : undefined);
      const tokens: Tok[] = [];
      readRuns(node, pStyle, {}, tokens, []);
      const hasText = tokens.some((t) => t.t === "text" && t.text.trim());
      const hasOther = tokens.some((t) => t.t === "img" || t.t === "pb");
      if (!hasText && !hasOther) {
        // An empty paragraph with only a bottom border is a horizontal line (Word makes one from ---).
        if (kid(kid(pPr, "pBdr"), "bottom") && !numId) {
          closeAll();
          out.push({ t: "rule" });
        }
        continue;
      }

      if (level !== undefined && hasText) {
        closeAll();
        const shifted = pStyle.title ? 1 : usesTitle ? level + 1 : level;
        out.push({ t: "heading", level: shifted, content: inlineOnly(tokens) });
        pushInline(out, tokens.filter((t) => t.t !== "text" && t.t !== "br"));
        continue;
      }
      if (pStyle.code && !numId) {
        flushQuote();
        stack.length = 0;
        pending.code ??= [];
        pending.code.push(plainText(inlineOnly(tokens)));
        continue;
      }
      flushCode();
      const indentLeft = Number(wAttr(kid(pPr, "ind"), "left") ?? wAttr(kid(pPr, "ind"), "start") ?? 0);
      // Checklists: a ☐ / ☒ box at the start of a list paragraph.
      const checked = taskBox(tokens);
      const numbering = numId ? listInfo(numId, ilvl) : null;
      const info = numbering ?? (checked !== undefined ? { ordered: false, start: 1, key: "task" } : null);
      const depth = numbering ? ilvl : Math.max(0, Math.round(indentLeft / 720) - 1);
      if (info) {
        flushQuote();
        while (stack.length && stack[stack.length - 1].ilvl > depth) stack.pop();
        let top = stack[stack.length - 1];
        if (top && top.ilvl === depth && top.list.ordered !== info.ordered) {
          stack.pop();
          top = stack[stack.length - 1];
        }
        if (!top || top.ilvl < depth) {
          const previous = counters.get(`${numId}:${info.key}`);
          const list: Extract<Block, { t: "list" }> = {
            t: "list",
            ordered: info.ordered,
            start: previous !== undefined ? previous + 1 : info.start,
            items: [],
          };
          if (top) {
            const parentItem = top.list.items[top.list.items.length - 1];
            if (parentItem) parentItem.blocks.push(list);
            else top.list.items.push({ blocks: [list] });
          } else out.push(list);
          top = { list, ilvl: depth, key: `${numId}:${info.key}` };
          stack.push(top);
        }
        const item: ListItem = { blocks: [] };
        if (checked !== undefined) item.checked = checked;
        pushInline(item.blocks, tokens);
        top.list.items.push(item);
        counters.set(top.key, top.list.start + top.list.items.length - 1);
        continue;
      }
      if (pStyle.quote) {
        stack.length = 0;
        pending.quote ??= [];
        pushInline(pending.quote, tokens);
        continue;
      }
      // An indented paragraph right after a list item continues that item.
      if (stack.length && indentLeft > 0) {
        const top = stack[stack.length - 1];
        const item = top.list.items[top.list.items.length - 1];
        if (item) {
          pushInline(item.blocks, tokens);
          continue;
        }
      }
      closeAll();
      pushInline(out, tokens);
    }
    closeAll();
    return out;
  };

  const readTable = (tbl: Element): Block[] => {
    const extra: Block[] = [];
    const rows: Inline[][][] = [];
    // Paragraph alignment of each cell, to keep right-aligned number columns.
    const jcs: (string | null)[][] = [];
    let header = false;
    kids(tbl, "tr").forEach((tr, r) => {
      if (r === 0) header = toggle(kid(kid(tr, "trPr"), "tblHeader")) ?? false;
      const row: Inline[][] = [];
      const rowJc: (string | null)[] = [];
      for (const tc of kids(tr, "tc")) {
        const tcPr = kid(tc, "tcPr");
        const span = Math.max(1, Number(wAttr(kid(tcPr, "gridSpan"), "val") ?? 1));
        const merge = kid(tcPr, "vMerge");
        const merged = merge !== null && wAttr(merge, "val") !== "restart";
        const cell = merged ? [] : flattenCell(readBody(tc), extra);
        row.push(cell);
        rowJc.push(cell.length ? (wAttr(kid(kid(kid(tc, "p"), "pPr"), "jc"), "val") ?? "left") : null);
        for (let k = 1; k < span; k++) {
          row.push([]);
          rowJc.push(null);
        }
      }
      rows.push(row);
      jcs.push(rowJc);
    });
    const allBold = (cells: Inline[][]) => cells.every((cell) => cell.length > 0 && cell.every((x) => x.t === "br" || !!x.b || !x.text.trim()));
    if (!header && rows.length > 1) header = allBold(rows[0]);
    // Header cells are bold anyway in Markdown, HTML and Word.
    if (header && rows[0] && allBold(rows[0])) for (const cell of rows[0]) for (const x of cell) if (x.t === "text") delete x.b;
    const cols = Math.max(0, ...rows.map((row) => row.length));
    const align: Align[] = Array.from({ length: cols }, (_, c) => {
      const values = new Set(jcs.slice(header ? 1 : 0).map((row) => row[c]).filter((v): v is string => !!v));
      if (values.size !== 1) return null;
      const [jc] = values;
      return jc === "right" || jc === "end" ? "right" : jc === "center" ? "center" : null;
    });
    return rows.length ? [{ t: "table", rows, header, align }, ...extra] : extra;
  };

  const blocks = await resolveImages(readBody(body), { ...ctx, zip });
  if (hiddenCount) ctx.warnings.push("Hidden text in the Word file was left out.");
  return { blocks, title };
}

/* ───────────────────────────── readers: entry point ───────────────────────────── */

export type InputKind = DocFormat | "zip" | "image";

export function detectFormat(name: string, head: Bytes): InputKind | null {
  const ext = (/\.([a-z0-9]+)$/i.exec(name)?.[1] ?? "").toLowerCase();
  if (latin1(head.subarray(0, 1024)).includes("%PDF-")) return "pdf";
  if (head[0] === 0x50 && head[1] === 0x4b && head[2] === 3 && head[3] === 4) return ext === "docx" || ext === "docm" ? "docx" : "zip";
  if (head[0] === 0xd0 && head[1] === 0xcf && head[2] === 0x11 && head[3] === 0xe0) {
    throw new ConvertError("Old Word files (.doc) aren't supported. Open it in Word or Google Docs and save it as .docx.", "unsupported");
  }
  if (latin1(head.subarray(0, 6)) === "{\\rtf1") {
    throw new ConvertError("RTF files aren't supported yet. Save it as .docx and try again.", "unsupported");
  }
  if (["md", "markdown", "mdown", "mkd", "mkdn", "mdx", "rmd"].includes(ext)) return "md";
  if (["html", "htm", "xhtml", "shtml"].includes(ext)) return "html";
  if (["csv", "tsv", "tab"].includes(ext)) return "csv";
  if (sniffImage(head)) return "image";
  if (["txt", "text", "log", "ini", "cfg", "conf", "json", "xml", "yaml", "yml", "srt", "vtt"].includes(ext)) return "txt";
  const text = decodeText(head.subarray(0, 2048));
  if (/^\s*<(!doctype html|html|head|body)\b/i.test(text)) return "html";
  const printable = text.replace(/[\x20-\x7e -￿\t\r\n]/g, "").length;
  return text.length && printable / text.length < 0.02 ? "txt" : null;
}

export async function readDocument(file: Blob, name: string, options: ReadOptions = {}): Promise<DocModel> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const warnings: string[] = [];
  const ctx: ReadCtx = { warnings, assets: options.assets, refs: new Map() };
  const base = name.replace(/\.[^.]+$/, "") || "document";
  if (!bytes.length) throw new ConvertError("This file is empty.", "empty");
  let kind = detectFormat(name, bytes.subarray(0, 2048));
  if (!kind) throw new ConvertError("This file type isn't supported. Try PDF, Word (.docx), Markdown, HTML, TXT or CSV.", "unsupported");
  if (kind === "image") {
    throw new ConvertError("This is a picture. Drop it next to a Markdown or HTML file that uses it, and it will be included.", "unsupported");
  }

  if (kind === "pdf") {
    const { readPdf } = await import("./document-converter-pdf");
    const result = await readPdf(bytes, options);
    return finishModel(result.blocks, "pdf", base, [...warnings, ...result.warnings], { title: result.title, pages: result.pages });
  }

  let zip: ZipReader | null = null;
  if (kind === "zip" || kind === "docx") {
    zip = readZip(bytes);
    if (zip.has("word/document.xml")) kind = "docx";
    else if (zip.has("xl/workbook.xml")) throw new ConvertError("Excel files aren't supported yet. Save the sheet as CSV.", "unsupported");
    else if (zip.has("ppt/presentation.xml")) throw new ConvertError("PowerPoint files aren't supported. Export them as PDF first.", "unsupported");
    else if (zip.has("content.xml")) throw new ConvertError("OpenDocument files aren't supported. Save it as .docx first.", "unsupported");
    else if (kind === "docx") throw new ConvertError("This .docx file is damaged.", "failed");
  }

  if (kind === "docx" && zip) {
    const result = await readDocx(zip, ctx);
    return finishModel(result.blocks, "docx", base, warnings, { title: result.title });
  }

  if (kind === "zip" && zip) {
    // A zip with one document and its images, such as Markdown exported with an images folder.
    const names = [...zip.keys()].filter((n) => !n.startsWith("__MACOSX/"));
    const main = names.find((n) => /\.(md|markdown)$/i.test(n)) ?? names.find((n) => /\.html?$/i.test(n)) ?? names.find((n) => /\.(txt|csv)$/i.test(n));
    if (!main) throw new ConvertError("This zip has no Markdown, HTML, text or CSV document inside.", "unsupported");
    const assets = new Map(options.assets);
    for (const entryName of names) {
      if (!/\.(png|jpe?g|gif|webp|svg|bmp|avif)$/i.test(entryName)) continue;
      const data = await zip.get(entryName)!();
      assets.set(entryName.split("/").pop()!.toLowerCase(), new Blob([data]));
    }
    const inner = await zip.get(main)!();
    return readDocument(new Blob([inner]), main.split("/").pop()!, { ...options, assets });
  }

  const text = decodeText(bytes);
  if (kind === "md") {
    const result = await readMarkdown(text, ctx);
    return finishModel(result.blocks, "md", base, warnings, { title: result.title });
  }
  if (kind === "html") {
    const result = await readHtml(text, ctx);
    return finishModel(result.blocks, "html", base, warnings, { title: result.title });
  }
  if (kind === "csv") {
    const rows = parseCsv(text);
    if (!rows.length) throw new ConvertError("This CSV file has no rows.", "empty");
    const cols = Math.max(...rows.map((r) => r.length));
    const table: Block = {
      t: "table",
      header: true,
      align: Array(cols).fill(null),
      rows: rows.map((row) =>
        Array.from({ length: cols }, (_, c) => {
          const parts = (row[c] ?? "").split(/\r?\n/);
          return parts.flatMap((p, n): Inline[] => (n ? [{ t: "br" }, run(p)] : [run(p)]));
        }),
      ),
    };
    return finishModel([table], "csv", base, warnings);
  }
  return finishModel(readPlainText(text, name), "txt", base, warnings);
}

/* ───────────────────────────── Markdown writer ───────────────────────────── */

interface ImageNames {
  names: Map<DocImage, string>;
}

function imageFileName(image: DocImage, state: ImageNames) {
  let name = state.names.get(image);
  if (!name) {
    name = `image-${String(state.names.size + 1).padStart(2, "0")}.${image.mime === "image/png" ? "png" : "jpg"}`;
    state.names.set(image, name);
  }
  return name;
}

function mdEscape(text: string, table: boolean): string {
  let out = "";
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === "\\" || c === "`" || c === "*" || c === "[" || c === "]") out += `\\${c}`;
    else if (c === "_") out += isWordChar(text[i - 1]) && isWordChar(text[i + 1]) ? "_" : "\\_";
    else if (c === "<" && /[A-Za-z/!?]/.test(text[i + 1] ?? "")) out += "\\<";
    else if (c === "~" && (text[i + 1] === "~" || text[i - 1] === "~")) out += "\\~";
    else if (c === "|" && table) out += "\\|";
    else if (c === "&" && /^&(#\d+|#x[0-9a-f]+|[a-z][a-z0-9]*);/i.test(text.slice(i, i + 12))) out += "&amp;";
    else out += c;
  }
  return out;
}

function mdCode(text: string) {
  const longest = Math.max(0, ...(text.match(/`+/g) ?? []).map((m) => m.length));
  const fence = "`".repeat(longest + 1);
  const pad = text.startsWith("`") || text.endsWith("`") ? " " : "";
  return `${fence}${pad}${text}${pad}${fence}`;
}

const mdUrl = (href: string) => (/[\s()<>]/.test(href) ? `<${href.replace(/</g, "%3C").replace(/>/g, "%3E")}>` : href);

type Mark = { k: "link"; href: string } | { k: "s" } | { k: "b" } | { k: "i" };

function mdInlines(inlines: Inline[], mode: { table?: boolean; heading?: boolean } = {}): string {
  const stack: Mark[] = [];
  let out = "";
  let space = "";
  const opener = (m: Mark) => (m.k === "link" ? "[" : m.k === "s" ? "~~" : m.k === "b" ? "**" : "*");
  const closer = (m: Mark) => (m.k === "link" ? `](${mdUrl(m.href)})` : opener(m));
  const same = (a: Mark, b: Mark) => a.k === b.k && (a.k !== "link" || (b.k === "link" && a.href === b.href));
  const moveTo = (want: Mark[]) => {
    let keep = 0;
    while (keep < stack.length && keep < want.length && same(stack[keep], want[keep])) keep++;
    while (stack.length > keep) out += closer(stack.pop()!);
    out += space;
    space = "";
    for (const m of want.slice(keep)) {
      out += opener(m);
      stack.push(m);
    }
  };
  for (const item of inlines) {
    if (item.t === "br") {
      moveTo([]);
      out += mode.table ? "<br>" : mode.heading ? " " : "\\\n";
      continue;
    }
    const [, lead, core, trail] = /^(\s*)([\s\S]*?)(\s*)$/.exec(item.text) ?? ["", "", item.text, ""];
    if (!core) {
      space += item.text;
      continue;
    }
    const want: Mark[] = [];
    if (item.href) want.push({ k: "link", href: item.href });
    if (item.s) want.push({ k: "s" });
    if (item.b && !mode.heading) want.push({ k: "b" });
    if (item.i) want.push({ k: "i" });
    space += lead;
    moveTo(want);
    out += item.code ? mdCode(core) : mdEscape(core, !!mode.table);
    space = trail;
  }
  moveTo([]);
  return out;
}

const escapeLineStart = (line: string) =>
  line
    .replace(/^(\s*)(#{1,6}(?=\s|$)|>|[-+](?=\s|$)|=+(?=\s*$))/, "$1\\$2")
    .replace(/^(\s*\d{1,9})([.)])(?=\s|$)/, "$1\\$2");

function mdBlock(block: Block, images: ImageNames, mode: WriteOptions["images"]): string | null {
  switch (block.t) {
    case "heading":
      return `${"#".repeat(block.level)} ${mdInlines(block.content, { heading: true }).replace(/#+$/, (m) => "\\#".repeat(m.length))}`;
    case "para":
      return mdInlines(block.content).split("\n").map(escapeLineStart).join("\n");
    case "code": {
      const longest = Math.max(2, ...(block.text.match(/^`+/gm) ?? []).map((m) => m.length));
      const fence = "`".repeat(longest + 1);
      return `${fence}${block.lang}\n${block.text}\n${fence}`;
    }
    case "quote":
      return mdBlocks(block.blocks, images, mode)
        .split("\n")
        .map((l) => (l ? `> ${l}` : ">"))
        .join("\n");
    case "list": {
      const tight = block.items.every((item) => item.blocks.filter((b) => b.t !== "list").length <= 1);
      return block.items
        .map((item, n) => {
          const marker = block.ordered ? `${block.start + n}.` : "-";
          const box = item.checked === undefined ? "" : item.checked ? "[x] " : "[ ] ";
          const body = item.blocks
            .map((b) => mdBlock(b, images, mode))
            .filter((s): s is string => s !== null)
            .join(tight ? "\n" : "\n\n");
          const pad = " ".repeat(marker.length + 1);
          const [first = "", ...rest] = body.split("\n");
          return [`${marker} ${box}${first}`.trimEnd(), ...rest.map((l) => (l ? pad + l : ""))].join("\n");
        })
        .join(tight ? "\n" : "\n\n");
    }
    case "table": {
      const cols = Math.max(...block.rows.map((r) => r.length));
      const cells = block.rows.map((row) => Array.from({ length: cols }, (_, c) => mdInlines(row[c] ?? [], { table: true })));
      const widths = Array.from({ length: cols }, (_, c) => Math.max(3, ...cells.map((row) => [...row[c]].length)));
      const padded = widths.every((w) => w <= 48);
      const line = (row: string[]) =>
        `| ${row.map((cell, c) => (padded ? cell + " ".repeat(Math.max(0, widths[c] - [...cell].length)) : cell)).join(" | ")} |`;
      const rule = widths.map((w, c) => {
        const a = block.align[c];
        const dashes = "-".repeat(padded ? Math.max(3, w - (a === "center" ? 2 : a ? 1 : 0)) : 3);
        return a === "center" ? `:${dashes}:` : a === "right" ? `${dashes}:` : a === "left" ? `:${dashes}` : dashes;
      });
      return [line(cells[0]), `| ${rule.join(" | ")} |`, ...cells.slice(1).map(line)].join("\n");
    }
    case "image": {
      if (mode === "none") return null;
      const alt = block.image.alt.replace(/[[\]\\]/g, "\\$&");
      if (mode === "embed") return `![${alt}](data:${block.image.mime};base64,${toBase64(block.image.data)})`;
      return `![${alt}](images/${imageFileName(block.image, images)})`;
    }
    case "rule":
      return "---";
    case "pagebreak":
      return "<!-- pagebreak -->";
  }
}

function mdBlocks(blocks: Block[], images: ImageNames, mode: WriteOptions["images"]): string {
  return blocks
    .map((b) => mdBlock(b, images, mode))
    .filter((s): s is string => s !== null)
    .join("\n\n");
}

export function toMarkdown(model: DocModel, mode: WriteOptions["images"] = "files") {
  const images: ImageNames = { names: new Map() };
  const text = `${mdBlocks(model.blocks, images, mode)}\n`;
  return { text, images: [...images.names].map(([image, name]) => ({ image, name })) };
}

/* ───────────────────────────── HTML writer ───────────────────────────── */

const escapeHtml = (text: string) => escapeXml(text);

function htmlInlines(inlines: Inline[]): string {
  let out = "";
  let i = 0;
  while (i < inlines.length) {
    const item = inlines[i];
    if (item.t === "br") {
      out += "<br>";
      i++;
      continue;
    }
    if (item.href) {
      const href = item.href;
      let inner = "";
      while (i < inlines.length) {
        const x = inlines[i];
        if (x.t !== "text" || x.href !== href) break;
        inner += htmlRun(x);
        i++;
      }
      out += `<a href="${escapeHtml(href)}">${inner}</a>`;
      continue;
    }
    out += htmlRun(item);
    i++;
  }
  return out;
}

function htmlRun(item: TextRun): string {
  let html = escapeHtml(item.text);
  if (item.code) html = `<code>${html}</code>`;
  if (item.i) html = `<em>${html}</em>`;
  if (item.b) html = `<strong>${html}</strong>`;
  if (item.s) html = `<s>${html}</s>`;
  return html;
}

function htmlBlock(block: Block): string {
  switch (block.t) {
    case "heading":
      return `<h${block.level}>${htmlInlines(block.content)}</h${block.level}>`;
    case "para":
      return `<p>${htmlInlines(block.content)}</p>`;
    case "code":
      return `<pre><code${block.lang ? ` class="language-${escapeHtml(block.lang)}"` : ""}>${escapeHtml(block.text)}</code></pre>`;
    case "quote":
      return `<blockquote>\n${block.blocks.map(htmlBlock).join("\n")}\n</blockquote>`;
    case "list": {
      const tag = block.ordered ? "ol" : "ul";
      const start = block.ordered && block.start !== 1 ? ` start="${block.start}"` : "";
      const tasks = block.items.some((item) => item.checked !== undefined);
      const items = block.items.map((item) => {
        const box = item.checked === undefined ? "" : `<input type="checkbox" disabled${item.checked ? " checked" : ""}> `;
        const onlyPara = item.blocks.length === 1 && item.blocks[0].t === "para";
        const inner = onlyPara
          ? htmlInlines((item.blocks[0] as Extract<Block, { t: "para" }>).content)
          : item.blocks.map(htmlBlock).join("\n");
        return `<li>${box}${inner}</li>`;
      });
      return `<${tag}${start}${tasks ? ' class="tasks"' : ""}>\n${items.join("\n")}\n</${tag}>`;
    }
    case "table": {
      const cell = (inlines: Inline[], c: number, tag: "td" | "th") => {
        const a = block.align[c];
        return `<${tag}${a ? ` style="text-align:${a}"` : ""}>${htmlInlines(inlines)}</${tag}>`;
      };
      const [first, ...rest] = block.rows;
      const head = block.header ? `<thead><tr>${first.map((c, n) => cell(c, n, "th")).join("")}</tr></thead>\n` : "";
      const bodyRows = (block.header ? rest : block.rows).map((row) => `<tr>${row.map((c, n) => cell(c, n, "td")).join("")}</tr>`);
      return `<table>\n${head}<tbody>\n${bodyRows.join("\n")}\n</tbody>\n</table>`;
    }
    case "image": {
      const { image } = block;
      const width = image.widthPt ? Math.round((image.widthPt * 96) / 72) : image.width;
      return `<figure><img src="data:${image.mime};base64,${toBase64(image.data)}" alt="${escapeHtml(image.alt)}" width="${width}"></figure>`;
    }
    case "rule":
      return "<hr>";
    case "pagebreak":
      return '<div class="page-break"></div>';
  }
}

const HTML_CSS = `:root{color-scheme:light dark}
body{margin:0;font:16px/1.65 system-ui,-apple-system,"Segoe UI",Roboto,"Noto Sans","Nirmala UI","Noto Sans Bengali",sans-serif;color:#18181b;background:#fff}
main{max-width:46rem;margin:0 auto;padding:2.5rem 1.25rem 4rem}
h1,h2,h3,h4,h5,h6{line-height:1.25;margin:2rem 0 .75rem}
h1{font-size:2rem}h2{font-size:1.5rem}h3{font-size:1.25rem}
p,ul,ol,pre,table,blockquote,figure{margin:0 0 1rem}
a{color:#2563eb}
code{font:.9em ui-monospace,SFMono-Regular,Consolas,Menlo,monospace;background:#f4f4f5;padding:.1em .35em;border-radius:4px}
pre{background:#f4f4f5;padding:1rem;border-radius:8px;overflow:auto}
pre code{background:none;padding:0}
blockquote{border-left:4px solid #d4d4d8;padding:.25rem 0 .25rem 1rem;color:#52525b}
table{border-collapse:collapse;width:100%;display:block;overflow-x:auto}
th,td{border:1px solid #d4d4d8;padding:.45rem .7rem;text-align:left;vertical-align:top}
th{background:#f4f4f5}
img{max-width:100%;height:auto}
figure{margin-left:0;margin-right:0}
ul.tasks{list-style:none;padding-left:1.25rem}
hr{border:0;border-top:1px solid #d4d4d8;margin:2rem 0}
.page-break{break-after:page}
@media (prefers-color-scheme:dark){body{color:#e4e4e7;background:#09090b}code,pre,th{background:#18181b}th,td{border-color:#3f3f46}blockquote{color:#a1a1aa;border-color:#3f3f46}a{color:#60a5fa}}
@media print{main{max-width:none;padding:0}}`;

export function toHtml(model: DocModel): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(model.title)}</title>
<style>
${HTML_CSS}
</style>
</head>
<body>
<main>
${model.blocks.map(htmlBlock).join("\n")}
</main>
</body>
</html>
`;
}

/* ───────────────────────────── text and CSV writers ───────────────────────────── */

function txtInlines(inlines: Inline[]): string {
  let out = "";
  let i = 0;
  while (i < inlines.length) {
    const item = inlines[i];
    if (item.t === "br") {
      out += "\n";
      i++;
      continue;
    }
    if (item.href) {
      let text = "";
      while (i < inlines.length) {
        const x = inlines[i];
        if (x.t !== "text" || x.href !== item.href) break;
        text += x.text;
        i++;
      }
      const url = item.href.replace(/^mailto:/, "");
      out += url === text.trim() || item.href.startsWith("#") ? text : `${text} (${url})`;
      continue;
    }
    out += item.text;
    i++;
  }
  return out;
}

const textWidth = (text: string) => [...text].length;

function txtTable(rows: Inline[][][], header: boolean): string {
  const cells = rows.map((row) => row.map((cell) => txtInlines(cell).replace(/\n/g, " / ")));
  const cols = Math.max(...cells.map((r) => r.length));
  const widths = Array.from({ length: cols }, (_, c) => Math.min(60, Math.max(1, ...cells.map((r) => textWidth(r[c] ?? "")))));
  const line = (row: string[]) =>
    widths
      .map((w, c) => {
        const cell = row[c] ?? "";
        return cell + " ".repeat(Math.max(0, w - textWidth(cell)));
      })
      .join("  |  ")
      .trimEnd();
  const out = cells.map(line);
  if (header && out.length > 1) out.splice(1, 0, widths.map((w) => "-".repeat(w)).join("--+--"));
  return out.join("\n");
}

function txtBlock(block: Block, depth: number): string {
  switch (block.t) {
    case "heading": {
      const text = txtInlines(block.content).replace(/\n/g, " ");
      if (block.level === 1) return `${text}\n${"=".repeat(Math.min(80, textWidth(text)))}`;
      if (block.level === 2) return `${text}\n${"-".repeat(Math.min(80, textWidth(text)))}`;
      return text;
    }
    case "para":
      return txtInlines(block.content);
    case "code":
      return block.text
        .split("\n")
        .map((l) => `    ${l}`)
        .join("\n");
    case "quote":
      return block.blocks
        .map((b) => txtBlock(b, depth))
        .join("\n\n")
        .split("\n")
        .map((l) => `> ${l}`.trimEnd())
        .join("\n");
    case "list":
      return block.items
        .map((item, n) => {
          const marker = block.ordered ? `${block.start + n}. ` : depth % 2 ? "◦ " : "• ";
          const box = item.checked === undefined ? "" : item.checked ? "[x] " : "[ ] ";
          const body = item.blocks.map((b) => txtBlock(b, depth + 1)).join("\n");
          const pad = " ".repeat(textWidth(marker));
          return body
            .split("\n")
            .map((l, k) => (k ? (l ? pad + l : "") : marker + box + l))
            .join("\n");
        })
        .join("\n");
    case "table":
      return txtTable(block.rows, block.header);
    case "image":
      return `[Image${block.image.alt ? `: ${block.image.alt}` : ""}]`;
    case "rule":
      return "-".repeat(40);
    case "pagebreak":
      return "";
  }
}

export function toText(model: DocModel): string {
  return `${model.blocks
    .map((b) => txtBlock(b, 0))
    .filter((s) => s !== "")
    .join("\n\n")}\n`;
}

const csvCell = (text: string) => (/[",\r\n]|^\s|\s$/.test(text) ? `"${text.replace(/"/g, '""')}"` : text);

export function tablesOf(blocks: Block[]): Extract<Block, { t: "table" }>[] {
  return blocks.flatMap((b) =>
    b.t === "table" ? [b] : b.t === "quote" ? tablesOf(b.blocks) : b.t === "list" ? b.items.flatMap((item) => tablesOf(item.blocks)) : [],
  );
}

export function toCsv(table: Extract<Block, { t: "table" }>): string {
  return `﻿${table.rows.map((row) => row.map((cell) => csvCell(txtInlines(cell))).join(",")).join("\r\n")}\r\n`;
}

/* ───────────────────────────── Word (.docx) writer ───────────────────────────── */

const DOCX_NS =
  'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
const XML_HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

function docxStyles(): string {
  const heading = (n: number) => {
    const size = [40, 32, 28, 24, 22, 22][n - 1];
    const before = [360, 320, 280, 240, 200, 200][n - 1];
    return `<w:style w:type="paragraph" w:styleId="Heading${n}"><w:name w:val="heading ${n}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:uiPriority w:val="9"/><w:qFormat/><w:pPr><w:keepNext/><w:keepLines/><w:spacing w:before="${before}" w:after="120"/><w:outlineLvl w:val="${n - 1}"/></w:pPr><w:rPr><w:b/><w:bCs/><w:color w:val="18181B"/><w:sz w:val="${size}"/><w:szCs w:val="${size}"/></w:rPr></w:style>`;
  };
  const border = (side: string) => `<w:${side} w:val="single" w:sz="4" w:space="0" w:color="D4D4D8"/>`;
  return `${XML_HEAD}<w:styles ${DOCX_NS}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:eastAsia="Calibri" w:hAnsi="Calibri" w:cs="Nirmala UI"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="en-US" w:eastAsia="en-US" w:bidi="bn-BD"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="160" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>`
    + `<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>`
    + `<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:after="240"/></w:pPr><w:rPr><w:b/><w:sz w:val="48"/><w:szCs w:val="48"/></w:rPr></w:style>`
    + [1, 2, 3, 4, 5, 6].map(heading).join("")
    + `<w:style w:type="paragraph" w:styleId="Quote"><w:name w:val="Quote"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:pBdr><w:left w:val="single" w:sz="18" w:space="8" w:color="D4D4D8"/></w:pBdr><w:ind w:left="284"/></w:pPr><w:rPr><w:color w:val="52525B"/></w:rPr></w:style>`
    + `<w:style w:type="paragraph" w:styleId="Code"><w:name w:val="Code"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:shd w:val="clear" w:color="auto" w:fill="F4F4F5"/><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr><w:rPr><w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/><w:sz w:val="19"/><w:szCs w:val="19"/></w:rPr></w:style>`
    + `<w:style w:type="paragraph" w:styleId="ListParagraph"><w:name w:val="List Paragraph"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:after="60"/><w:ind w:left="720"/><w:contextualSpacing/></w:pPr></w:style>`
    + `<w:style w:type="character" w:styleId="Hyperlink"><w:name w:val="Hyperlink"/><w:rPr><w:color w:val="2563EB"/><w:u w:val="single"/></w:rPr></w:style>`
    + `<w:style w:type="table" w:styleId="TableGrid"><w:name w:val="Table Grid"/><w:tblPr><w:tblBorders>${["top", "left", "bottom", "right", "insideH", "insideV"].map(border).join("")}</w:tblBorders><w:tblCellMar><w:left w:w="108" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>`
    + `</w:styles>`;
}

function docxNumbering(ordered: { id: number; start: number; ilvl: number }[]): string {
  const levels = (numbered: boolean) =>
    Array.from({ length: 9 }, (_, l) => {
      const ind = `<w:pPr><w:ind w:left="${720 * (l + 1)}" w:hanging="360"/></w:pPr>`;
      if (!numbered) {
        return `<w:lvl w:ilvl="${l}"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="${["•", "◦", "▪"][l % 3]}"/><w:lvlJc w:val="left"/>${ind}</w:lvl>`;
      }
      const fmt = ["decimal", "lowerLetter", "lowerRoman"][l % 3];
      return `<w:lvl w:ilvl="${l}"><w:start w:val="1"/><w:numFmt w:val="${fmt}"/><w:lvlText w:val="%${l + 1}."/><w:lvlJc w:val="left"/>${ind}</w:lvl>`;
    }).join("");
  return `${XML_HEAD}<w:numbering ${DOCX_NS}><w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="hybridMultilevel"/>${levels(false)}</w:abstractNum><w:abstractNum w:abstractNumId="1"><w:multiLevelType w:val="hybridMultilevel"/>${levels(true)}</w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>${ordered
    .map(
      (n) =>
        `<w:num w:numId="${n.id}"><w:abstractNumId w:val="1"/><w:lvlOverride w:ilvl="${n.ilvl}"><w:startOverride w:val="${n.start}"/></w:lvlOverride></w:num>`,
    )
    .join("")}</w:numbering>`;
}

export async function toDocx(model: DocModel, options: WriteOptions): Promise<Blob> {
  const page = options.pageSize === "letter" ? { w: 12240, h: 15840 } : { w: 11906, h: 16838 };
  const margin = 1440;
  const contentTwips = page.w - 2 * margin;
  const rels: string[] = [];
  const media: ZipEntry[] = [];
  const imageRel = new Map<DocImage, string>();
  const linkRel = new Map<string, string>();
  const ordered: { id: number; start: number; ilvl: number }[] = [];
  let nextRel = 10;
  let nextNum = 2;
  let drawing = 1;

  const runXml = (r: TextRun, force: Style = {}) => {
    const b = force.b ?? r.b;
    const props =
      (r.href ? '<w:rStyle w:val="Hyperlink"/>' : "") +
      (r.code ? '<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/>' : "") +
      (b ? "<w:b/><w:bCs/>" : "") +
      (r.i ? "<w:i/><w:iCs/>" : "") +
      (r.s ? "<w:strike/>" : "") +
      (r.code ? '<w:shd w:val="clear" w:color="auto" w:fill="F1F1F3"/>' : "");
    const text = r.text
      .split("\t")
      .map((part) => `<w:t xml:space="preserve">${escapeXml(part)}</w:t>`)
      .join("<w:tab/>");
    return `<w:r>${props ? `<w:rPr>${props}</w:rPr>` : ""}${text}</w:r>`;
  };
  const linkId = (href: string) => {
    let id = linkRel.get(href);
    if (!id) {
      id = `rId${nextRel++}`;
      linkRel.set(href, id);
      rels.push(
        `<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${escapeXml(href)}" TargetMode="External"/>`,
      );
    }
    return id;
  };
  const inlineXml = (inlines: Inline[], force: Style = {}) => {
    let out = "";
    let i = 0;
    while (i < inlines.length) {
      const item = inlines[i];
      if (item.t === "br") {
        out += "<w:r><w:br/></w:r>";
        i++;
        continue;
      }
      if (item.href && !item.href.startsWith("#")) {
        const href = item.href;
        let inner = "";
        while (i < inlines.length) {
          const x = inlines[i];
          if (x.t !== "text" || x.href !== href) break;
          inner += runXml(x, force);
          i++;
        }
        out += `<w:hyperlink r:id="${linkId(href)}" w:history="1">${inner}</w:hyperlink>`;
        continue;
      }
      out += runXml({ ...item, href: undefined }, force);
      i++;
    }
    return out;
  };
  const para = (content: string, pPr = "") => `<w:p>${pPr ? `<w:pPr>${pPr}</w:pPr>` : ""}${content}</w:p>`;

  const imageXml = (image: DocImage) => {
    let rel = imageRel.get(image);
    if (!rel) {
      rel = `rId${nextRel++}`;
      const name = `image${media.length + 1}.${image.mime === "image/png" ? "png" : "jpeg"}`;
      media.push({ name: `word/media/${name}`, data: image.data, store: true });
      rels.push(
        `<Relationship Id="${rel}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${name}"/>`,
      );
      imageRel.set(image, rel);
    }
    let cx = image.widthPt ? image.widthPt * 12700 : image.width * 9525;
    let cy = image.widthPt ? (image.widthPt * image.height * 12700) / image.width : image.height * 9525;
    const fit = Math.min(1, (contentTwips * 635) / cx, (8.6 * 914400) / cy);
    cx = Math.round(cx * fit);
    cy = Math.round(cy * fit);
    const id = drawing++;
    return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:docPr id="${id}" name="Picture ${id}" descr="${escapeXml(image.alt)}"/><wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${id}" name="Picture ${id}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${rel}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
  };

  const tableXml = (table: Extract<Block, { t: "table" }>) => {
    const cols = Math.max(1, ...table.rows.map((r) => r.length));
    const lengths = Array.from({ length: cols }, (_, c) =>
      Math.max(4, ...table.rows.map((row) => Math.min(48, plainText(row[c] ?? []).length))),
    );
    const total = lengths.reduce((a, b) => a + b, 0);
    const widths = lengths.map((l) => Math.round((contentTwips * l) / total));
    const rows = table.rows
      .map((row, r) => {
        const head = table.header && r === 0;
        const cells = widths
          .map((w, c) => {
            const a = table.align[c];
            const jc = a ? `<w:jc w:val="${a === "right" ? "right" : a === "center" ? "center" : "left"}"/>` : "";
            const shade = head ? '<w:shd w:val="clear" w:color="auto" w:fill="F4F4F5"/>' : "";
            return `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/>${shade}</w:tcPr><w:p><w:pPr><w:spacing w:before="40" w:after="40"/>${jc}</w:pPr>${inlineXml(row[c] ?? [], head ? { b: true } : {})}</w:p></w:tc>`;
          })
          .join("");
        return `<w:tr>${head ? "<w:trPr><w:tblHeader/></w:trPr>" : ""}${cells}</w:tr>`;
      })
      .join("");
    return `<w:tbl><w:tblPr><w:tblStyle w:val="TableGrid"/><w:tblW w:w="${contentTwips}" w:type="dxa"/><w:tblLook w:val="04A0" w:firstRow="1" w:lastRow="0" w:firstColumn="0" w:lastColumn="0" w:noHBand="0" w:noVBand="1"/></w:tblPr><w:tblGrid>${widths.map((w) => `<w:gridCol w:w="${w}"/>`).join("")}</w:tblGrid>${rows}</w:tbl>${para("", '<w:spacing w:after="0"/>')}`;
  };

  const listXml = (list: Extract<Block, { t: "list" }>, depth: number, quote: boolean): string => {
    const ilvl = Math.min(depth, 8);
    let numId = 1;
    if (list.ordered) {
      numId = nextNum++;
      ordered.push({ id: numId, start: list.start, ilvl });
    }
    const numPr = `<w:numPr><w:ilvl w:val="${ilvl}"/><w:numId w:val="${numId}"/></w:numPr>`;
    const indent = `<w:ind w:left="${720 * (depth + 1)}"/>`;
    return list.items
      .map((item) => {
        const box = item.checked === undefined ? "" : runXml(run(item.checked ? "☒ " : "☐ "));
        const [first, ...rest] = item.blocks;
        let xml = "";
        if (first?.t === "para") {
          xml += para(box + inlineXml(first.content), `<w:pStyle w:val="ListParagraph"/>${item.checked === undefined ? numPr : indent}`);
        } else {
          xml += para(box, `<w:pStyle w:val="ListParagraph"/>${item.checked === undefined ? numPr : indent}`);
          if (first) rest.unshift(first);
        }
        for (const block of rest) {
          if (block.t === "list") xml += listXml(block, depth + 1, quote);
          else if (block.t === "para") xml += para(inlineXml(block.content), `<w:pStyle w:val="ListParagraph"/>${indent}`);
          else xml += blockXml(block, depth + 1, quote);
        }
        return xml;
      })
      .join("");
  };

  const blockXml = (block: Block, depth: number, quote: boolean): string => {
    switch (block.t) {
      case "heading":
        return para(inlineXml(block.content), `<w:pStyle w:val="Heading${block.level}"/>`);
      case "para":
        return para(
          inlineXml(block.content),
          quote ? '<w:pStyle w:val="Quote"/>' : depth ? `<w:ind w:left="${720 * depth}"/>` : "",
        );
      case "code":
        return block.text
          .split("\n")
          .map((line) => para(line ? runXml(run(line.replace(/\t/g, "    "))) : "", '<w:pStyle w:val="Code"/>'))
          .join("") + para("", '<w:spacing w:after="80"/>');
      case "quote":
        return block.blocks.map((b) => blockXml(b, depth, true)).join("");
      case "list":
        return listXml(block, depth, quote);
      case "table":
        return tableXml(block);
      case "image":
        return para(imageXml(block.image), '<w:jc w:val="center"/>');
      case "rule":
        return para("", '<w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="D4D4D8"/></w:pBdr>');
      case "pagebreak":
        return '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';
    }
  };

  const body = model.blocks.map((b) => blockXml(b, 0, false)).join("");
  const document = `${XML_HEAD}<w:document ${DOCX_NS}><w:body>${body}<w:sectPr><w:pgSz w:w="${page.w}" w:h="${page.h}"/><w:pgMar w:top="${margin}" w:right="${margin}" w:bottom="${margin}" w:left="${margin}" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>`;
  const created = new Date().toISOString().replace(/\.\d+Z$/, "Z");
  const files: ZipEntry[] = [
    {
      name: "[Content_Types].xml",
      data: `${XML_HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/><Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/><Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/></Types>`,
    },
    {
      name: "_rels/.rels",
      data: `${XML_HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/></Relationships>`,
    },
    { name: "word/document.xml", data: document },
    { name: "word/styles.xml", data: docxStyles() },
    { name: "word/numbering.xml", data: docxNumbering(ordered) },
    {
      name: "word/settings.xml",
      data: `${XML_HEAD}<w:settings ${DOCX_NS}><w:defaultTabStop w:val="720"/><w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>`,
    },
    {
      name: "word/_rels/document.xml.rels",
      data: `${XML_HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/>${rels.join("")}</Relationships>`,
    },
    {
      name: "docProps/core.xml",
      data: `${XML_HEAD}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${escapeXml(model.title)}</dc:title><dc:creator>Document Converter</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${created}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${created}</dcterms:modified></cp:coreProperties>`,
    },
    {
      name: "docProps/app.xml",
      data: `${XML_HEAD}<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>Document Converter</Application></Properties>`,
    },
    ...media,
  ];
  return makeZip(files, FORMATS.docx.mime);
}

/* ───────────────────────────── writers: entry point ───────────────────────────── */

export async function writeDocument(model: DocModel, format: DocFormat, options: WriteOptions = {}): Promise<WriteResult> {
  const base = (options.baseName || model.title || "document").replace(/[\\/:*?"<>|]+/g, "-").trim() || "document";
  switch (format) {
    case "md": {
      const mode = options.images ?? "files";
      const { text, images } = toMarkdown(model, mode);
      if (mode === "files" && images.length) {
        const blob = await makeZip([
          { name: `${base}.md`, data: text },
          ...images.map(({ image, name }) => ({ name: `images/${name}`, data: image.data, store: true })),
        ]);
        return { blob, fileName: `${base}.zip`, text };
      }
      return { blob: new Blob([text], { type: FORMATS.md.mime }), fileName: `${base}.md`, text };
    }
    case "html": {
      const text = toHtml(model);
      return { blob: new Blob([text], { type: FORMATS.html.mime }), fileName: `${base}.html`, text };
    }
    case "txt": {
      const text = toText(model);
      return { blob: new Blob([text], { type: FORMATS.txt.mime }), fileName: `${base}.txt`, text };
    }
    case "csv": {
      const tables = tablesOf(model.blocks);
      if (!tables.length) throw new ConvertError("There are no tables in this file, so there is nothing to put in a CSV.", "empty");
      if (tables.length === 1) {
        const text = toCsv(tables[0]);
        return { blob: new Blob([text], { type: FORMATS.csv.mime }), fileName: `${base}.csv`, text };
      }
      const texts = tables.map(toCsv);
      const blob = await makeZip(texts.map((data, n) => ({ name: `${base}-table-${n + 1}.csv`, data })));
      return { blob, fileName: `${base}-tables.zip`, text: texts.join("\n") };
    }
    case "docx":
      return { blob: await toDocx(model, options), fileName: `${base}.docx` };
    case "pdf": {
      const { writePdf } = await import("./document-converter-pdf");
      return { blob: await writePdf(model, options), fileName: `${base}.pdf` };
    }
  }
}

/** Reads a document from pasted text: Markdown, HTML or plain text. */
export function pastedFileName(text: string): string {
  const trimmed = text.trim();
  if (/^<(!doctype|html|body|div|p|h[1-6]|table|ul|ol|section|article)\b/i.test(trimmed)) return "pasted.html";
  return "pasted.md";
}

export const SAMPLE_MARKDOWN = `# Field Notes: Solar Pump Pilot

A short report from the **Rajshahi** pilot. It is written in *Markdown*, so it can become a PDF, a Word file or a web page in one click.

## Summary

- 12 pumps installed across 4 villages
- Average water saved: **38%** per field
- Next step: train two local technicians
  - one in Charghat
  - one in Puthia

## Results by village

| Village | Pumps | Hours / day | Water saved |
| :-- | --: | --: | --: |
| Charghat | 4 | 6.5 | 41% |
| Bagha | 3 | 5.0 | 36% |
| Puthia | 3 | 7.0 | 39% |
| Durgapur | 2 | 4.5 | 33% |

## Checklist

1. [x] Survey the fields
2. [x] Install the pumps
3. [ ] Collect the monsoon data

> The pump runs all morning on sunshine alone.
> — a farmer in Bagha

## Logger code

\`\`\`python
def water_saved(before, after):
    return round((before - after) / before * 100, 1)
\`\`\`

Use \`water_saved(120, 74)\` to check a field. More at [the project page](https://example.org/solar-pump).

---

### বাংলা নোট

সৌর পাম্পে কৃষকের সেচের খরচ অনেক কমেছে।
`;
