"use client";

import { useId, useRef, useState, type DragEvent } from "react";
import { IMPORT_ACCEPT, readFileText, readResults, readScale, tidyGrades } from "./cgpa-planner-import";
import type { ImportedResults } from "./cgpa-planner-import";
import { formatGpa, parseGpa, type GradeScale } from "./cgpa-planner-plan";

export interface CgpaUploadProps {
  /** A university's grading list, or the student's own results. */
  kind: "scale" | "results";
  /** The scale used to read letter grades in results. */
  scale: GradeScale;
  /** Text to start with, as if it had been pasted. */
  initialText?: string;
  onScale: (scale: GradeScale) => void;
  onResults: (results: ImportedResults) => void;
  onClose: () => void;
}

interface Row {
  id: number;
  letter: string;
  point: string;
}

const field =
  "rounded-lg border border-zinc-200 bg-white px-2 py-1 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-zinc-700 dark:bg-zinc-950";
const small = "text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400";

const toRows = (text: string, photo: boolean): Row[] => readScale(text, photo).map((g, id) => ({ id, letter: g.letter, point: g.point.toFixed(2) }));

export function CgpaUpload({ kind, scale, initialText = "", onScale, onResults, onClose }: CgpaUploadProps) {
  const uid = useId();
  const picker = useRef<HTMLInputElement>(null);
  const job = useRef(0);
  const [text, setText] = useState(initialText);
  const [rows, setRows] = useState<Row[]>(() => (kind === "scale" ? toRows(initialText, false) : []));
  const [results, setResults] = useState<ImportedResults | null>(() => (kind === "results" && initialText ? readResults(initialText, scale) : null));
  const [name, setName] = useState("");
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [over, setOver] = useState(false);

  const read = (next: string, photo: boolean, source: string) => {
    setText(next);
    setStatus("");
    if (kind === "scale") {
      const found = toRows(next, photo);
      setRows(found);
      setError(found.length || !next.trim() ? "" : `No grades found in ${source}. It needs a letter and a grade point on each row, like "A− 3.50".`);
    } else {
      const found = readResults(next, scale);
      setResults(found);
      setError(found.semesters.length || !next.trim() ? "" : `No results found in ${source}. Use rows like "Semester 1, 3.45, 20" or "CSE 101, 3, A−".`);
    }
  };

  const open = async (file: File | undefined) => {
    if (!file) return;
    const mine = ++job.current;
    setError("");
    try {
      const got = await readFileText(file, (s) => mine === job.current && setStatus(s));
      if (mine === job.current) read(got.text.trim(), got.photo, `"${file.name}"`);
    } catch (e) {
      if (mine !== job.current) return;
      setStatus("");
      setError(e instanceof Error && e.message ? e.message : "This file couldn't be read. Try a screenshot, or paste the table.");
    }
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    void open(e.dataTransfer.files[0]);
  };

  const grades = tidyGrades(rows.map((r) => ({ letter: r.letter, point: parseGpa(r.point) ?? 0 })));
  const change = (id: number, part: Partial<Row>) => setRows((all) => all.map((r) => (r.id === id ? { ...r, ...part } : r)));
  const isScale = kind === "scale";

  return (
    <section aria-labelledby={`${uid}-title`} className="mt-3 rounded-2xl border border-blue-200 bg-blue-50/60 p-4 dark:border-blue-900/60 dark:bg-blue-950/20">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 id={`${uid}-title`} className="text-sm font-semibold">
            {isScale ? "Your university's grading list" : "Your results"}
          </h3>
          <p className={small}>
            {isScale
              ? "Upload the grading table from your university's website, prospectus or transcript. Check what was read, then use it."
              : "Upload a result sheet, or paste it: one semester a row (GPA and credits), or one course a row (credit and grade)."}
          </p>
        </div>
        <button type="button" onClick={onClose} aria-label="Close" className="-m-1 grid size-7 shrink-0 place-items-center rounded-full text-zinc-500 hover:bg-white hover:text-zinc-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:hover:bg-zinc-800 dark:hover:text-zinc-100">
          <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </div>

      <div className="mt-3 grid gap-3 @2xl:grid-cols-2">
        <div>
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setOver(true);
            }}
            onDragLeave={() => setOver(false)}
            onDrop={onDrop}
            className={`rounded-xl border border-dashed p-3 text-center transition ${over ? "border-blue-500 bg-blue-100/60 dark:bg-blue-900/30" : "border-zinc-300 bg-white dark:border-zinc-700 dark:bg-zinc-900"}`}
          >
            <button
              type="button"
              onClick={() => picker.current?.click()}
              className="rounded-full bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-zinc-900"
            >
              Choose a file
            </button>
            <input ref={picker} type="file" accept={IMPORT_ACCEPT} className="sr-only" tabIndex={-1} aria-label={isScale ? "Grading list file" : "Results file"} onChange={(e) => {
              void open(e.target.files?.[0]);
              e.target.value = "";
            }} />
            <p className={`mt-1.5 ${small}`}>or drop it here. Photo, screenshot, PDF, Word, Excel, CSV</p>
          </div>
          <label htmlFor={`${uid}-text`} className="mt-3 block text-xs font-medium">
            Or paste the table (text or a screenshot)
          </label>
          <textarea
            id={`${uid}-text`}
            value={text}
            rows={6}
            spellCheck={false}
            placeholder={isScale ? "80-100   A+   4.00\n75-79    A    3.75\n70-74    A-   3.50" : "Semester 1, 3.45, 20\nSemester 2, 3.60, 19"}
            onChange={(e) => {
              job.current++;
              read(e.target.value, false, "that text");
            }}
            onPaste={(e) => {
              const file = e.clipboardData.files[0];
              if (!file) return;
              e.preventDefault();
              void open(file);
            }}
            className={`mt-1 w-full resize-y font-mono text-xs ${field}`}
          />
          <p role="status" className={`${small} min-h-4`}>
            {status}
          </p>
          {error && (
            <p role="alert" className="text-xs font-medium text-amber-700 dark:text-amber-300">
              {error}
            </p>
          )}
        </div>

        {isScale ? (
          <div>
            <p className="text-xs font-medium">{rows.length ? `Read ${rows.length} grades. Correct anything that's off:` : "Grades will show here"}</p>
            <ul className="mt-1.5 grid grid-cols-2 gap-1.5 @md:grid-cols-3 @2xl:grid-cols-2">
              {rows.map((r) => {
                const bad = !r.letter.trim() || !((parseGpa(r.point) ?? 0) > 0) || (parseGpa(r.point) ?? 0) > 10;
                return (
                  <li key={r.id} className="flex items-center gap-1">
                    <input value={r.letter} maxLength={4} aria-label="Letter grade" onChange={(e) => change(r.id, { letter: e.target.value })} className={`w-12 min-w-0 text-center font-semibold ${field}`} />
                    <input value={r.point} inputMode="decimal" aria-label={`Grade point of ${r.letter || "this grade"}`} aria-invalid={bad} onChange={(e) => change(r.id, { point: e.target.value })} className={`w-full min-w-0 text-right tabular-nums ${field} ${bad ? "border-amber-500! dark:border-amber-500!" : ""}`} />
                    <button type="button" aria-label={`Remove ${r.letter || "this grade"}`} onClick={() => setRows((all) => all.filter((o) => o.id !== r.id))} className="shrink-0 rounded px-1 text-zinc-400 hover:text-rose-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500">
                      ×
                    </button>
                  </li>
                );
              })}
            </ul>
            <button type="button" onClick={() => setRows((all) => [...all, { id: Math.max(-1, ...all.map((r) => r.id)) + 1, letter: "", point: "" }])} className="mt-2 rounded text-xs font-medium text-blue-700 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:text-blue-300">
              + Add a grade
            </button>
            <div className="mt-3 flex flex-wrap items-end gap-2">
              <label className="min-w-36 flex-1 text-xs font-medium">
                University
                <input value={name} maxLength={40} placeholder="My university" onChange={(e) => setName(e.target.value)} className={`mt-1 w-full font-normal ${field}`} />
              </label>
              <button
                type="button"
                disabled={grades.length < 2}
                onClick={() => onScale({ id: "mine", name: name.trim() || "My university", grades })}
                className="rounded-full bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 disabled:bg-zinc-300 disabled:text-zinc-500 dark:focus-visible:ring-offset-zinc-900 dark:disabled:bg-zinc-800"
              >
                Use this scale
              </button>
            </div>
          </div>
        ) : (
          <div>
            <p className="text-xs font-medium">
              {results?.semesters.length
                ? `Read ${results.combined ? "all your courses as one result" : `${results.semesters.length} semester${results.semesters.length > 1 ? "s" : ""}`}${results.courses ? ` from ${results.courses} courses` : ""}:`
                : "Semesters will show here"}
            </p>
            <ul className="mt-1.5 divide-y divide-zinc-200 text-xs dark:divide-zinc-800">
              {results?.semesters.map((s, i) => (
                <li key={i} className="flex items-baseline gap-2 py-1.5">
                  <span className="min-w-0 flex-1 truncate">{/^\d+$/.test(s.label) ? `Semester ${s.label}` : s.label}</span>
                  <span className={small}>{s.credits === null ? "credits not given" : `${s.credits} credits`}</span>
                  <span className="font-semibold tabular-nums">{formatGpa(s.gpa)}</span>
                </li>
              ))}
            </ul>
            {results && results.unknown.length > 0 && (
              <p className="mt-1 text-xs font-medium text-amber-700 dark:text-amber-300">
                Left out: {results.unknown.join(", ")}. The {scale.name} scale has no such grade.
              </p>
            )}
            {results && results.courses > 0 && <p className={`mt-1 ${small}`}>Letter grades use the {scale.name} scale.</p>}
            <button
              type="button"
              disabled={!results?.semesters.length}
              onClick={() => results && onResults(results)}
              className="mt-3 rounded-full bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 disabled:bg-zinc-300 disabled:text-zinc-500 dark:focus-visible:ring-offset-zinc-900 dark:disabled:bg-zinc-800"
            >
              Use these results
            </button>
          </div>
        )}
      </div>
      <p className={`mt-2 ${small}`}>Files are read on this device and never uploaded.</p>
    </section>
  );
}
