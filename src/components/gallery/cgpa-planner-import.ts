/**
 * Reading a university's grading list, or a student's results, from a file or pasted text.
 *
 * Every university in Bangladesh prints its grading table a little differently, so nothing here
 * depends on column order: marks ranges and percentages are taken out first, and what is left
 * beside a letter grade is its grade point. The planner shows what was read, ready to correct,
 * before using it.
 *
 * Files are read in the browser and never uploaded. PDF, Word, web pages, text and CSV go through
 * the Document Converter's reader, Excel through the small one below, and photos through
 * Tesseract, which downloads its English data once.
 */

import type { Grade, GradeScale } from "./cgpa-planner-plan";

export const IMPORT_ACCEPT = ".csv,.txt,.tsv,.md,.html,.htm,.pdf,.docx,.xlsx,image/*";

const BANGLA = "০১২৩৪৫৬৭৮৯";
const MAX_POINT = 10;

/** One kind of dash, plain digits and plain spaces, so the patterns below stay short. */
const tidy = (text: string) =>
  text
    .replace(/[০-৯]/g, (d) => String(BANGLA.indexOf(d)))
    .replace(/[\u2010-\u2015\u2212\uFE63\uFF0D]/g, "-")
    .replace(/[\u00A0\u2007\u202F]/g, " ")
    .replace(/\uFEFF/g, "")
    .replace(/\r\n?/g, "\n");

/** "A", "A+", "A-", "A Plus", "B (Minus)". A dash glued to a number is a range, not a minus. */
const LETTER = /(?<![A-Za-z0-9+])([A-FS])(?:([+-])(?![\d+])|\s?(-)(?=\s*(?:$|[|,;)\n]))|\s?\(?(plus|minus)\b\)?)?(?![A-Za-z0-9])/gi;

interface LetterHit {
  letter: string;
  start: number;
  end: number;
}

function lettersIn(text: string): LetterHit[] {
  const hits: LetterHit[] = [];
  for (const m of text.matchAll(LETTER)) {
    // The pattern ignores case for "Plus" and "Minus" only; a small "a" is a word.
    if (m[1] !== m[1].toUpperCase()) continue;
    const word = m[4]?.toLowerCase();
    const sign = m[2] === "+" || word === "plus" ? "+" : m[2] === "-" || m[3] || word === "minus" ? "−" : "";
    hits.push({ letter: m[1] + sign, start: m.index, end: m.index + m[0].length });
  }
  return hits;
}

/** Takes out marks: "80-100", "85 to <90", "80%", "< 40", "80 and above". */
const withoutMarks = (text: string) =>
  text
    .replace(/\d+(?:\.\d+)?\s*%?\s*(?:-|to)\s*(?:<|≤|less than|below)?\s*\d+(?:\.\d+)?\s*%?/gi, " ")
    .replace(/(?:<|>|≤|≥|below|under|above|over|less than|more than)\s*\d+(?:\.\d+)?\s*%?/gi, " ")
    .replace(/\d+(?:\.\d+)?\s*%/g, " ")
    .replace(/\d+(?:\.\d+)?\s*(?:and|&|or)\s*(?:above|over|more|below|less)/gi, " ");

/** The grade point in the text beside a letter: a number with decimals first, then a small whole one. */
function pointIn(text: string, photo: boolean): number | null {
  const left = withoutMarks(text);
  const numbers = left.match(/(?<![\d.])\d+(?:\.\d+)?(?![\d.])/g) ?? [];
  const fits = (n: string) => Number(n) <= MAX_POINT;
  const found = numbers.find((n) => n.includes(".") && fits(n)) ?? numbers.find((n) => !n.includes(".") && Number(n) <= 5);
  if (found !== undefined) return Number(found);
  // A photo can lose the dot: "375" is 3.75.
  const lost = photo ? numbers.find((n) => /^[0-5]\d\d$/.test(n)) : undefined;
  return lost ? Number(lost) / 100 : null;
}

/** Pairs every letter with the point after it, or (for tables with the point first) before it. */
function gradesIn(text: string, side: "after" | "before", photo: boolean): Grade[] {
  const hits = lettersIn(text);
  return hits.flatMap((hit, i) => {
    const beside = side === "after" ? text.slice(hit.end, hits[i + 1]?.start ?? text.length) : text.slice(hits[i - 1]?.end ?? 0, hit.start);
    const point = pointIn(beside, photo);
    return point === null ? [] : [{ letter: hit.letter, point }];
  });
}

/** Best first, one row a letter, without F or zero. */
export function tidyGrades(grades: Grade[]): Grade[] {
  const seen = new Map<string, Grade>();
  for (const g of grades) {
    const letter = g.letter.trim();
    if (letter && letter !== "F" && g.point > 0 && g.point <= MAX_POINT && !seen.has(letter)) seen.set(letter, { letter, point: g.point });
  }
  return [...seen.values()].sort((a, b) => b.point - a.point);
}

/** Reads a grading list from text. Empty when fewer than two grades are found. */
export function readScale(text: string, photo = false): Grade[] {
  let clean = tidy(text);
  // OCR often sees the plus sign as t, * or a dagger.
  if (photo) clean = clean.replace(/(?<![A-Za-z0-9])([A-F])[t*†‡](?![A-Za-z0-9])/g, "$1+");
  // Row by row first; tables copied from a web page can put every cell on its own line. Read the
  // wrong way round, a table always loses its first or last grade, so the longest reading is right.
  const lines = clean.split("\n");
  const whole = [clean.replace(/\n/g, " ")];
  let best: Grade[] = [];
  for (const part of [lines, whole]) {
    for (const side of ["after", "before"] as const) {
      const grades = part.flatMap((line) => gradesIn(line, side, photo));
      if (grades.length > best.length) best = grades;
    }
  }
  const tidied = tidyGrades(best);
  return tidied.length >= 2 ? tidied : [];
}

/* ───────────────────────────── results ───────────────────────────── */

export interface ImportedSemester {
  label: string;
  gpa: number;
  /** Null when the list doesn't say. */
  credits: number | null;
  courses: number;
}

export interface ImportedResults {
  semesters: ImportedSemester[];
  /** Courses read, when the list goes course by course. */
  courses: number;
  /** No semester names were found, so everything was added up as one result. */
  combined: boolean;
  /** Letter grades the chosen scale doesn't have. */
  unknown: string[];
}

const NTH = "\\d(?:st|nd|rd|th)?|first|second|third|fourth|fifth|sixth|seventh|eighth|[ivx]+";
const SEMESTER = new RegExp(
  `(?:(?:${NTH})[\\s-]*(?:year|level)[\\s,-]*)?(?:(?:${NTH})[\\s-]*(?:semester|trimester|term)|(?:semester|trimester|term|sem)[\\s.:#-]*(?:\\d{1,2}|[ivx]+)\\b)|(?:level|year)[\\s-]*\\d[\\s,-]*(?:term|semester)[\\s-]*\\d|(?:spring|summer|fall|autumn|winter)[\\s,'-]*(?:20)?\\d{2}`,
  "i",
);

const cellsOf = (line: string) => {
  const cells = /[|\t;]/.test(line) ? line.split(/\s*[|\t;]\s*/) : line.includes(",") ? line.split(/\s*,\s*/) : line.split(/\s{2,}/);
  return cells.map((c) => c.trim().replace(/^"|"$/g, "")).filter((c, i, all) => c !== "" || (i > 0 && i < all.length - 1));
};

type Column = "semester" | "course" | "credit" | "grade" | "gpa" | "other";
const columnOf = (name: string): Column | null => {
  const n = name.toLowerCase();
  if (/cgpa|cumulative/.test(n)) return "other";
  if (/\b[st]?gpa\b/.test(n)) return "gpa";
  if (/point|total|marks?|%/.test(n)) return "other";
  if (/credit|\bcr\b|\bch\b/.test(n)) return "credit";
  if (/grade|letter/.test(n)) return "grade";
  if (/semester|trimester|\bterm\b|\bsem\b/.test(n)) return "semester";
  if (/course|subject|code|title/.test(n)) return "course";
  return null;
};

const numbersIn = (text: string) => (text.match(/(?<![\w.])\d+(?:\.\d+)?(?![\w.])/g) ?? []).map(Number);

/** Reads results, course by course or semester by semester, using `scale` for the letter grades. */
export function readResults(text: string, scale: GradeScale): ImportedResults {
  const top = scale.grades[0].point;
  const pointOf = new Map(scale.grades.map((g) => [g.letter.replace("-", "−"), g.point]));
  pointOf.set("F", 0);
  const groups = new Map<string, { points: number; credits: number; courses: number }>();
  const direct: ImportedSemester[] = [];
  const unknown = new Set<string>();
  let label = "";
  let columns: (Column | null)[] | null = null;

  const addCourse = (semester: string, letter: string, credits: number) => {
    const point = pointOf.get(letter);
    if (point === undefined) {
      unknown.add(letter);
      return;
    }
    const group = groups.get(semester) ?? { points: 0, credits: 0, courses: 0 };
    group.points += point * credits;
    group.credits += credits;
    group.courses++;
    groups.set(semester, group);
  };
  const wholeLetter = (cell: string) => {
    const hits = lettersIn(cell);
    return hits.length === 1 && hits[0].start === 0 && hits[0].end === cell.length ? hits[0].letter : null;
  };

  for (const raw of tidy(text).split("\n")) {
    const line = raw.trim();
    if (!line || /^[-=+|\s]+$/.test(line)) continue;
    const cells = cellsOf(line);

    const names = cells.map(columnOf);
    const known = new Set(names.filter((n) => n && n !== "other"));
    if (known.size >= 2 && !numbersIn(line).length) {
      columns = names;
      continue;
    }

    if (columns && cells.length >= columns.length - 1 && cells.length > 1) {
      const at = (c: Column) => {
        const i = columns?.indexOf(c) ?? -1;
        return i >= 0 ? cells[i] : undefined;
      };
      const semester = at("semester") || label;
      const letter = wholeLetter(at("grade") ?? "");
      const credit = numbersIn(at("credit") ?? "")[0];
      if (letter && credit !== undefined && credit <= 12) {
        addCourse(semester, letter, credit);
        continue;
      }
      const gpa = numbersIn(at("gpa") ?? "")[0];
      if (gpa !== undefined && gpa <= top) {
        direct.push({ label: semester || `Semester ${direct.length + 1}`, gpa, credits: credit !== undefined && credit > 0 ? credit : null, courses: 0 });
        continue;
      }
    }

    const name = SEMESTER.exec(line)?.[0];
    const rest = name ? line.replace(name, " ") : line;
    const letterCell = cells.map(wholeLetter).filter((l) => l !== null).at(-1);
    const letter = letterCell ?? (/\s([A-F][+-]?)$/.test(line) ? lettersIn(line).at(-1)?.letter : undefined);
    if (letter) {
      // "CSE 101, 3.00, A-, 3.50": take the grade's own point out; the last small number left is the credit.
      const point = pointOf.get(letter);
      const small = numbersIn(rest).filter((n) => n >= 0.5 && n <= 6);
      const own = small.lastIndexOf(point ?? -1);
      if (own >= 0 && small.length > 1) small.splice(own, 1);
      const credit = small.at(-1);
      if (credit !== undefined) {
        addCourse(name ?? label, letter, credit);
        continue;
      }
    }
    if (name) {
      const numbers = numbersIn(rest.replace(/c\.?g\.?p\.?a\.?[\s:=]*\d+(?:\.\d+)?/gi, " "));
      const gpa = numbers.find((n) => n <= top && n > 0 && !Number.isInteger(n)) ?? numbers.find((n) => n <= top && n >= 1 && numbers.length <= 2);
      if (gpa !== undefined) {
        const credits = numbers.find((n) => n !== gpa && n >= 1 && n <= 40);
        direct.push({ label: name.trim(), gpa, credits: credits ?? null, courses: 0 });
      } else label = name.trim();
    }
  }

  const courses = [...groups.values()].reduce((s, g) => s + g.courses, 0);
  if (courses) {
    const semesters = [...groups].map(([name, g]) => ({ label: name || "All courses", gpa: g.points / g.credits, credits: g.credits, courses: g.courses }));
    return { semesters, courses, combined: groups.size === 1 && groups.has(""), unknown: [...unknown] };
  }
  return { semesters: direct, courses: 0, combined: false, unknown: [...unknown] };
}

/* ───────────────────────────── files ───────────────────────────── */

export interface FileText {
  text: string;
  /** Read from a picture, so letters may be off. */
  photo: boolean;
}

async function readExcel(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const { readZip } = await import("./document-converter-engine");
  const zip = readZip(bytes);
  const xml = async (name: string) => {
    const read = zip.get(name);
    return read ? new DOMParser().parseFromString(new TextDecoder().decode(await read()), "application/xml") : null;
  };
  const strings = Array.from((await xml("xl/sharedStrings.xml"))?.getElementsByTagName("si") ?? [], (si) =>
    Array.from(si.getElementsByTagName("t"), (t) => t.textContent ?? "").join(""),
  );
  const sheets = [...zip.keys()].filter((n) => /^xl\/worksheets\/sheet\d+\.xml$/.test(n)).sort();
  const lines: string[] = [];
  for (const name of sheets) {
    const doc = await xml(name);
    for (const row of Array.from(doc?.getElementsByTagName("row") ?? [])) {
      const cells: string[] = [];
      for (const c of Array.from(row.getElementsByTagName("c"))) {
        const value = c.getElementsByTagName("v")[0]?.textContent ?? c.getElementsByTagName("t")[0]?.textContent ?? "";
        const ref = /^[A-Z]+/.exec(c.getAttribute("r") ?? "")?.[0] ?? "";
        const column = [...ref].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
        cells[column >= 0 ? column : cells.length] = c.getAttribute("t") === "s" ? (strings[Number(value)] ?? "") : value;
      }
      lines.push(Array.from(cells, (c) => (c ?? "").replace(/\s+/g, " ")).join("\t"));
    }
  }
  return lines.join("\n");
}

async function readPhoto(file: Blob, onStatus: (text: string) => void): Promise<string> {
  onStatus("Loading the photo reader (downloaded once)…");
  const mod = await import("tesseract.js");
  const T = ((mod as unknown as { default?: typeof mod }).default ?? mod) as typeof mod;
  const picture = await createImageBitmap(file);
  // Small screenshots read better enlarged; big photos don't need every pixel.
  const scale = Math.min(3, Math.max(0.2, 2000 / picture.width));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(picture.width * scale);
  canvas.height = Math.round(picture.height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This browser can't open the photo.");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(picture, 0, 0, canvas.width, canvas.height);
  picture.close();
  const worker = await T.createWorker("eng", 1, {
    logger: (m: { status: string; progress: number }) => {
      if (m.status === "recognizing text") onStatus(`Reading the photo… ${Math.round(m.progress * 100)}%`);
    },
  });
  try {
    // One block of rows: keeps each table row on one line.
    await worker.setParameters({ tessedit_pageseg_mode: T.PSM.SINGLE_BLOCK, preserve_interword_spaces: "1" });
    const { data } = await worker.recognize(canvas);
    return data.text;
  } finally {
    await worker.terminate();
  }
}

/** The text of a dropped or chosen file. Throws an Error with a message fit to show. */
export async function readFileText(file: File, onStatus: (text: string) => void = () => {}): Promise<FileText> {
  const name = file.name.toLowerCase();
  if (file.size > 25 * 1024 * 1024) throw new Error("This file is over 25 MB. A screenshot of the table is enough.");
  if (file.type.startsWith("image/") || /\.(png|jpe?g|webp|bmp|gif)$/.test(name)) {
    return { text: await readPhoto(file, onStatus), photo: true };
  }
  onStatus("Reading the file…");
  if (name.endsWith(".xlsx")) return { text: await readExcel(new Uint8Array(await file.arrayBuffer())), photo: false };
  if (/\.(csv|txt|tsv)$/.test(name) || file.type === "text/plain") return { text: await file.text(), photo: false };
  const { readDocument, toText } = await import("./document-converter-engine");
  const text = toText(await readDocument(file, file.name));
  if (name.endsWith(".pdf") && text.replace(/\[Image[^\]]*\]|\s/g, "").length < 10) {
    throw new Error("This PDF is a scan with no text in it. Upload a photo or screenshot of the table instead.");
  }
  return { text, photo: false };
}
