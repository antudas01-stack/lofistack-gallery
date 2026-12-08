/**
 * The "ActualText" of marked content, which pdf.js does not pass on.
 *
 * Chrome, Edge and Google Docs write Bangla (and other scripts that join or reorder letters) as
 * glyph clusters, each wrapped in `/Span <</ActualText <FEFF…>>> BDC … EMC` that holds the real
 * text; their character maps leave joined letters such as ক্ষ empty. pdf.js reads only the
 * character map, so this module reads the page's content stream itself and lists the ActualText of
 * every marked-content section in order. pdf.js reports the same sections (as marker items in the
 * text content), so the two lists line up one to one.
 *
 * Only plain files are handled: objects that sit in compressed object streams, filters other than
 * Flate, or encrypted streams make it give up (null), and the reader falls back to other means.
 */

import type { Bytes } from "./document-converter-engine";

/** One character per byte. (TextDecoder's "latin1" is really Windows-1252, which changes 0x80–0x9F.) */
function latin1(bytes: Bytes): string {
  let out = "";
  for (let k = 0; k < bytes.length; k += 8192) out += String.fromCharCode(...bytes.subarray(k, k + 8192));
  return out;
}

async function inflate(data: Bytes): Promise<Bytes> {
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Text of a PDF string: UTF-16 with a byte-order mark, UTF-8 with one, else PDFDocEncoding (close to Latin-1). */
function decodeString(bytes: number[]): string {
  if (bytes[0] === 0xfe && bytes[1] === 0xff) {
    let out = "";
    for (let k = 2; k + 1 < bytes.length; k += 2) out += String.fromCharCode((bytes[k] << 8) | bytes[k + 1]);
    return out;
  }
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) return new TextDecoder().decode(new Uint8Array(bytes.slice(3)));
  return String.fromCharCode(...bytes);
}

type Value = number | string | boolean | null | { name: string } | { str: number[] } | { ref: [number, number] } | Value[] | { dict: Map<string, Value> } | { op: string };
type Dict = Map<string, Value>;

const isOp = (v: Value | undefined, op?: string): v is { op: string } => typeof v === "object" && v !== null && "op" in v && (op === undefined || v.op === op);
const isRef = (v: Value | undefined): v is { ref: [number, number] } => typeof v === "object" && v !== null && "ref" in v;
const nameOf = (v: Value | undefined) => (typeof v === "object" && v !== null && "name" in v ? v.name : null);

const WHITE = /[\0\t\n\f\r ]/;
const DELIM = /[()<>[\]{}/%]/;

/** A small reader for content streams and object bodies: enough to find BDC / BMC, Do and their dictionaries. */
class Lexer {
  pos = 0;
  /** `refs`: read "12 0 R" as a reference (object bodies only; content streams have none). */
  constructor(
    private s: string,
    private refs = false,
  ) {}

  private skip() {
    const s = this.s;
    while (this.pos < s.length) {
      const c = s[this.pos];
      if (WHITE.test(c)) this.pos++;
      else if (c === "%") {
        while (this.pos < s.length && s[this.pos] !== "\n" && s[this.pos] !== "\r") this.pos++;
      } else break;
    }
  }

  private literal(): { str: number[] } {
    const s = this.s;
    const out: number[] = [];
    let depth = 1;
    this.pos++;
    while (this.pos < s.length) {
      const c = s[this.pos++];
      if (c === "\\") {
        const e = s[this.pos++];
        const map: Record<string, number> = { n: 10, r: 13, t: 9, b: 8, f: 12 };
        if (e in map) out.push(map[e]);
        else if (e >= "0" && e <= "7") {
          let oct = e;
          while (oct.length < 3 && s[this.pos] >= "0" && s[this.pos] <= "7") oct += s[this.pos++];
          out.push(parseInt(oct, 8) & 0xff);
        } else if (e === "\r") {
          if (s[this.pos] === "\n") this.pos++;
        } else if (e !== "\n") out.push(e.charCodeAt(0));
      } else if (c === "(") {
        depth++;
        out.push(40);
      } else if (c === ")") {
        if (--depth === 0) break;
        out.push(41);
      } else out.push(c.charCodeAt(0));
    }
    return { str: out };
  }

  private hex(): { str: number[] } {
    const end = this.s.indexOf(">", this.pos);
    const digits = this.s.slice(this.pos + 1, end < 0 ? this.s.length : end).replace(/[^0-9a-fA-F]/g, "");
    this.pos = end < 0 ? this.s.length : end + 1;
    const out: number[] = [];
    for (let k = 0; k < digits.length; k += 2) out.push(parseInt((digits[k] + (digits[k + 1] ?? "0")), 16));
    return { str: out };
  }

  /** The next value, or undefined at the end. `]` and `>>` come back as operators. */
  next(): Value | undefined {
    this.skip();
    const s = this.s;
    if (this.pos >= s.length) return undefined;
    const c = s[this.pos];
    if (c === "(") return this.literal();
    if (c === "<") {
      if (s[this.pos + 1] === "<") {
        this.pos += 2;
        const dict = new Map<string, Value>();
        for (;;) {
          const key = this.next();
          if (key === undefined || (typeof key === "object" && key !== null && "op" in key)) break;
          const value = this.next();
          if (typeof key === "object" && key !== null && "name" in key) dict.set(key.name, value ?? null);
        }
        return { dict };
      }
      return this.hex();
    }
    if (c === ">") {
      this.pos += s[this.pos + 1] === ">" ? 2 : 1;
      return { op: ">>" };
    }
    if (c === "[") {
      this.pos++;
      const list: Value[] = [];
      for (;;) {
        const item = this.next();
        if (item === undefined || (typeof item === "object" && item !== null && "op" in item && item.op === "]")) break;
        list.push(item);
      }
      return list;
    }
    if (c === "]") {
      this.pos++;
      return { op: "]" };
    }
    if (c === "/") {
      let end = this.pos + 1;
      while (end < s.length && !WHITE.test(s[end]) && !DELIM.test(s[end])) end++;
      const name = s.slice(this.pos + 1, end).replace(/#([0-9a-fA-F]{2})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16)));
      this.pos = end;
      return { name };
    }
    if (c === "{" || c === "}" || c === ")") {
      this.pos++;
      return this.next();
    }
    let end = this.pos;
    while (end < s.length && !WHITE.test(s[end]) && !DELIM.test(s[end])) end++;
    const word = s.slice(this.pos, end);
    this.pos = end;
    if (this.refs && /^\d+$/.test(word)) {
      const ref = /^\s+(\d+)\s+R(?=[\s/[\]<>()%]|$)/.exec(s.slice(end, end + 24));
      if (ref) {
        this.pos = end + ref[0].length;
        return { ref: [Number(word), Number(ref[1])] };
      }
    }
    if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(word)) return Number(word);
    if (word === "true" || word === "false") return word === "true";
    if (word === "null") return null;
    return { op: word };
  }

  /** Skips the binary data of an inline image (after its ID operator). */
  skipInlineImage() {
    const match = /[\0\t\n\f\r ]EI(?=[\0\t\n\f\r ]|$)/g;
    match.lastIndex = this.pos + 1;
    const hit = match.exec(this.s);
    this.pos = hit ? hit.index + 3 : this.s.length;
  }
}

/** Finds objects in the file by number and reads page content streams. */
export class RawPdf {
  private index: Map<string, number> | null = null;

  constructor(private bytes: Bytes) {}

  /** Byte offset just after "N G obj" for every object; later ones (incremental saves) win. Reads bytes, no big string. */
  private offsets(): Map<string, number> {
    if (this.index) return this.index;
    const b = this.bytes;
    const index = new Map<string, number>();
    const space = (c: number) => c === 0x20 || c === 0x0a || c === 0x0d || c === 0x09 || c === 0x0c || c === 0x00;
    const digit = (c: number) => c >= 0x30 && c <= 0x39;
    const number = (from: number, to: number) => String.fromCharCode(...b.subarray(from, to));
    for (let i = b.indexOf(0x6f, 1); i >= 0; i = b.indexOf(0x6f, i + 1)) {
      // "obj", then something that is not part of a longer word
      if (b[i + 1] !== 0x62 || b[i + 2] !== 0x6a || !space(b[i - 1])) continue;
      const after = b[i + 3];
      if (after !== undefined && !space(after) && after !== 0x3c && after !== 0x5b && after !== 0x2f && after !== 0x28) continue;
      let k = i - 1;
      while (k >= 0 && space(b[k])) k--;
      const genEnd = k + 1;
      while (k >= 0 && digit(b[k])) k--;
      if (k + 1 === genEnd || k < 0 || !space(b[k])) continue;
      const gen = number(k + 1, genEnd);
      while (k >= 0 && space(b[k])) k--;
      const numEnd = k + 1;
      while (k >= 0 && digit(b[k])) k--;
      if (k + 1 === numEnd || (k >= 0 && !space(b[k]) && b[k] !== 0x3e)) continue;
      index.set(`${number(k + 1, numEnd)} ${gen}`, i + 3);
    }
    this.index = index;
    return index;
  }

  /** The start of an object's body, enough for its dictionary (page, form or stream dictionaries are small). */
  private object(num: number, gen: number): { start: number; text: string } | null {
    const start = this.offsets().get(`${num} ${gen}`);
    if (start === undefined) return null;
    const text = latin1(this.bytes.subarray(start, Math.min(this.bytes.length, start + 65536)));
    const end = text.search(/\bendobj\b/);
    return { start, text: end < 0 ? text : text.slice(0, end) };
  }

  private async stream(num: number, gen: number): Promise<string | null> {
    const body = this.object(num, gen);
    const at = body?.text.search(/\bstream(\r\n|\n|\r)/) ?? -1;
    if (!body || at < 0) return null;
    const dict = body.text.slice(0, at);
    const filter = /\/Filter\s*(\[\s*)?\/(\w+)/.exec(dict)?.[2];
    if ((filter && filter !== "FlateDecode") || /\/DecodeParms/.test(dict) || /\/Filter\s*\[\s*\/\w+\s*\/\w+/.test(dict)) return null;
    const lengthRef = /\/Length\s+(\d+)\s+(\d+)\s+R/.exec(dict);
    const length = lengthRef ? Number(/^\s*(\d+)/.exec(this.object(Number(lengthRef[1]), Number(lengthRef[2]))?.text ?? "")?.[1]) : Number(/\/Length\s+(\d+)/.exec(dict)?.[1]);
    if (!Number.isFinite(length)) return null;
    const newline = /stream(\r\n|\n|\r)/.exec(body.text.slice(at))?.[1] ?? "\n";
    const begin = body.start + at + 6 + newline.length;
    const data = this.bytes.subarray(begin, begin + length);
    return latin1(filter ? await inflate(data) : data);
  }

  /** The value an object holds (for a stream, its dictionary). */
  private values = new Map<string, Value | undefined>();

  private value(ref: [number, number]): Value | undefined {
    const key = ref.join(" ");
    if (!this.values.has(key)) {
      const body = this.object(ref[0], ref[1]);
      this.values.set(key, body === null ? undefined : new Lexer(body.text, true).next());
    }
    return this.values.get(key);
  }

  private dict(v: Value | undefined): Dict | null {
    for (let hops = 0; isRef(v) && hops < 8; hops++) v = this.value(v.ref);
    return typeof v === "object" && v !== null && "dict" in v ? v.dict : null;
  }

  /**
   * Adds the ActualText (or null) of every BDC / BMC in a content stream to `out`, in order, going
   * into form XObjects where they are drawn, as pdf.js does. False if a form can't be read.
   */
  private async walk(content: string, resources: Dict | null, depth: number, out: (string | null)[], open: Set<string>): Promise<boolean> {
    const lexer = new Lexer(content);
    let operands: Value[] = [];
    for (let v = lexer.next(); v !== undefined; v = lexer.next()) {
      if (!isOp(v)) {
        operands.push(v);
        continue;
      }
      if (v.op === "BDC") {
        const props = operands[operands.length - 1];
        const actual = typeof props === "object" && props !== null && "dict" in props ? props.dict.get("ActualText") : undefined;
        out.push(typeof actual === "object" && actual !== null && "str" in actual ? decodeString(actual.str) : null);
      } else if (v.op === "BMC") out.push(null);
      else if (v.op === "ID") lexer.skipInlineImage();
      else if (v.op === "Do") {
        const name = nameOf(operands[operands.length - 1]);
        const target = name ? this.dict(resources?.get("XObject"))?.get(name) : undefined;
        const key = isRef(target) ? target.ref.join(" ") : "";
        const head = isRef(target) && !open.has(key) && depth < 12 ? this.dict(target) : null;
        if (isRef(target) && head && nameOf(head.get("Subtype")) === "Form") {
          const text = await this.stream(target.ref[0], target.ref[1]);
          if (text === null) return false;
          open.add(key);
          const ok = await this.walk(text, this.dict(head.get("Resources")) ?? resources, depth + 1, out, open);
          open.delete(key);
          if (!ok) return false;
        }
      }
      operands = [];
    }
    return true;
  }

  /** ActualText of every marked-content section on a page, or null if the page can't be read. */
  async pageMarkedContent(ref: { num: number; gen: number }): Promise<(string | null)[] | null> {
    try {
      const page = this.dict({ ref: [ref.num, ref.gen] });
      if (!page) return null;
      // Resources can be inherited from the page tree.
      let resources: Dict | null = null;
      for (let node: Dict | null = page, hops = 0; node && !resources && hops < 16; node = this.dict(node.get("Parent")), hops++) resources = this.dict(node.get("Resources"));
      const contents = page.get("Contents");
      const list = Array.isArray(contents) ? contents : [contents];
      let text = "";
      for (const part of list) {
        if (!isRef(part)) return null;
        const stream = await this.stream(part.ref[0], part.ref[1]);
        if (stream === null) return null;
        text += `${stream}\n`;
      }
      const out: (string | null)[] = [];
      return (await this.walk(text, resources, 0, out, new Set())) ? out : null;
    } catch {
      return null;
    }
  }
}
