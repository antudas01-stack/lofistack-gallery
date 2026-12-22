"use client";

import { useEffect, useId, useMemo, useState } from "react";
import { CgpaChart } from "./cgpa-planner-chart";
import type { ImportedResults } from "./cgpa-planner-import";
import {
  floor2,
  formatGpa,
  gradeMix,
  parseGpa,
  passPoint,
  planCgpa,
  planToText,
  runningCgpa,
  SCALES,
  toBanglaDigits,
  topPoint,
  type CgpaPlan,
  type FutureSemester,
  type GradeScale,
  type PastResult,
} from "./cgpa-planner-plan";
import { CgpaUpload } from "./cgpa-planner-upload";

export type { CgpaPlan, GradeScale, PastResult, PlanStatus } from "./cgpa-planner-plan";
export { gradeMix, planCgpa, SCALES } from "./cgpa-planner-plan";
export { readResults, readScale } from "./cgpa-planner-import";

export interface CgpaPlannerProps {
  title?: string;
  /** Results so far, one a semester. */
  defaultResults?: { gpa: number; credits?: number }[];
  /** Semesters in the whole degree. */
  defaultSemesters?: number;
  defaultTarget?: number;
  /** Credits in a semester, unless one says otherwise. */
  defaultCredits?: number;
  /** GPAs already decided for semesters to come, by semester number. */
  defaultFixed?: Record<number, number>;
  /** Start from the CGPA alone instead of semester by semester. */
  defaultKnown?: { cgpa: number; credits: number; semesters: number };
  /** Courses in a semester, for the grades needed. */
  defaultCourses?: number;
  scales?: GradeScale[];
  defaultScale?: string;
  /** Opens the upload panel with this text already pasted. */
  defaultUpload?: { kind: "scale" | "results"; text: string };
  /** Quick targets. */
  targets?: number[];
  onChange?: (plan: CgpaPlan) => void;
  className?: string;
}

const SERIF = { fontFamily: 'var(--inv-font-serif, "Cormorant Garamond"), Georgia, "Times New Roman", serif' } as const;
const MAX_SEMESTERS = 16;

function cn(...classes: Array<string | false | null | undefined>) {
  return classes.filter(Boolean).join(" ");
}

const focus = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500";
const field = `rounded-lg border border-zinc-200 bg-white px-2 py-1 text-sm tabular-nums ${focus} dark:border-zinc-700 dark:bg-zinc-950`;
const link = `rounded text-xs font-medium text-blue-700 hover:underline dark:text-blue-300 ${focus}`;
const card = "rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900";
const muted = "text-zinc-500 dark:text-zinc-400";

function Stepper({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (n: number) => void }) {
  const button = `grid size-7 place-items-center rounded-md text-base leading-none hover:bg-zinc-100 disabled:opacity-30 dark:hover:bg-zinc-800 ${focus}`;
  return (
    <div role="group" aria-label={label} className="flex items-center justify-between gap-2">
      <span className="text-xs font-medium">{label}</span>
      <span className="flex items-center rounded-lg border border-zinc-200 bg-white dark:border-zinc-700 dark:bg-zinc-950">
        <button type="button" aria-label={`Fewer: ${label}`} disabled={value <= min} onClick={() => onChange(value - 1)} className={button}>
          −
        </button>
        <output className="w-7 text-center text-sm font-semibold tabular-nums">{value}</output>
        <button type="button" aria-label={`More: ${label}`} disabled={value >= max} onClick={() => onChange(value + 1)} className={button}>
          +
        </button>
      </span>
    </div>
  );
}

export function CgpaPlanner({
  title = "CGPA target planner",
  defaultResults = [],
  defaultSemesters = 8,
  defaultTarget = 3.5,
  defaultCredits = 20,
  defaultFixed = {},
  defaultKnown,
  defaultCourses = 5,
  scales = SCALES,
  defaultScale,
  defaultUpload,
  targets = [3, 3.25, 3.5, 3.75],
  onChange,
  className,
}: CgpaPlannerProps) {
  const uid = useId();
  const [mode, setMode] = useState<"semesters" | "cgpa">(defaultKnown ? "cgpa" : "semesters");
  const [total, setTotal] = useState(Math.min(MAX_SEMESTERS, Math.max(1, defaultSemesters)));
  const [done, setDone] = useState(Math.min(total, defaultKnown?.semesters ?? defaultResults.length));
  /** GPA typed for each semester: a result for a finished one, a fixed GPA for one to come. */
  const [cells, setCells] = useState<Record<number, string>>(() => ({
    ...Object.fromEntries(defaultResults.map((r, i) => [i + 1, r.gpa.toFixed(2)])),
    ...Object.fromEntries(Object.entries(defaultFixed).map(([n, gpa]) => [n, gpa.toFixed(2)])),
  }));
  const [creditCells, setCreditCells] = useState<Record<number, string>>(() =>
    Object.fromEntries(defaultResults.flatMap((r, i) => (r.credits ? [[i + 1, String(r.credits)]] : []))),
  );
  const [creditText, setCreditText] = useState(String(defaultCredits));
  const [cgpaText, setCgpaText] = useState(defaultKnown ? defaultKnown.cgpa.toFixed(2) : "");
  const [doneCredits, setDoneCredits] = useState(defaultKnown ? String(defaultKnown.credits) : "");
  const [targetText, setTargetText] = useState(defaultTarget.toFixed(2));
  const [courses, setCourses] = useState(defaultCourses);
  const [mine, setMine] = useState<GradeScale | null>(null);
  const [scaleId, setScaleId] = useState(defaultScale ?? scales[0].id);
  const [upload, setUpload] = useState<"scale" | "results" | null>(defaultUpload?.kind ?? null);
  const [copied, setCopied] = useState(false);

  const list = mine ? [...scales, mine] : scales;
  const scale = list.find((s) => s.id === scaleId) ?? list[0];
  const top = topPoint(scale);
  const pass = passPoint(scale);

  const model = useMemo(() => {
    const usual = parseGpa(creditText);
    const usualCredits = usual && usual > 0 && usual <= 60 ? usual : 20;
    const creditsOf = (n: number) => {
      const own = parseGpa(creditCells[n] ?? "");
      return own && own > 0 && own <= 60 ? own : usualCredits;
    };
    const gpaOf = (n: number) => {
      const gpa = parseGpa(cells[n] ?? "");
      return gpa !== null && gpa <= top ? gpa : null;
    };
    const past: PastResult[] = [];
    const missing: number[] = [];
    if (mode === "cgpa") {
      const cgpa = parseGpa(cgpaText);
      const credits = parseGpa(doneCredits) ?? done * usualCredits;
      if (done > 0 && cgpa !== null && cgpa <= top && credits > 0) past.push({ label: done > 1 ? `Semesters 1–${done}` : "Semester 1", upTo: done, gpa: cgpa, credits });
      else if (done > 0) missing.push(0);
    } else {
      for (let n = 1; n <= done; n++) {
        const gpa = gpaOf(n);
        if (gpa === null) missing.push(n);
        else past.push({ label: `Semester ${n}`, upTo: n, gpa, credits: creditsOf(n) });
      }
    }
    const future: FutureSemester[] = [];
    for (let n = done + 1; n <= total; n++) future.push({ number: n, credits: creditsOf(n), fixed: gpaOf(n) ?? undefined });
    const typed = parseGpa(targetText);
    const target = typed !== null && typed > 0 && typed <= top ? typed : null;
    const plan = planCgpa({ past, future, target: target ?? Math.min(top, 3), scale });
    return { past, missing, plan, target, running: runningCgpa(past), creditsOf };
  }, [cells, creditCells, creditText, cgpaText, doneCredits, targetText, mode, done, total, scale, top]);
  const { past, missing, plan, target, running, creditsOf } = model;
  const ready = missing.length === 0 && target !== null;

  useEffect(() => {
    if (ready) onChange?.(plan);
  }, [onChange, plan, ready]);

  const setCell = (n: number, value: string) => setCells((prev) => ({ ...prev, [n]: value }));
  const fix = (n: number, gpa: number | null) => setCell(n, gpa === null ? "" : gpa.toFixed(2));

  const applyResults = (results: ImportedResults) => {
    const found = results.semesters.slice(0, MAX_SEMESTERS);
    if (results.combined) {
      setMode("cgpa");
      setCgpaText(found[0].gpa.toFixed(2));
      setDoneCredits(String(found[0].credits ?? ""));
      setDone((n) => Math.max(1, n));
      setCells({});
    } else {
      setMode("semesters");
      setDone(found.length);
      setTotal((n) => Math.max(n, found.length));
      setCells(Object.fromEntries(found.map((s, i) => [i + 1, s.gpa.toFixed(2)])));
      setCreditCells(Object.fromEntries(found.flatMap((s, i) => (s.credits === null ? [] : [[i + 1, String(s.credits)]]))));
    }
    setUpload(null);
  };

  const open = plan.semesters.filter((s) => !s.fixed);
  const someFixed = open.length > 0 && open.length < plan.semesters.length;
  const mix = plan.needed !== null ? gradeMix(plan.needed, courses, scale) : null;
  const highest = floor2(plan.highest).toFixed(2);

  const answer = (() => {
    if (target === null) return { tone: "wait", big: null, head: `Type a target up to ${top.toFixed(2)}`, sub: "" };
    if (missing.length) return { tone: "wait", big: null, head: mode === "cgpa" ? "Type your CGPA so far" : `Type the GPA of semester ${missing[0]}`, sub: "The plan needs every finished semester." };
    if (plan.status === "final" || open.length === 0) {
      const gap = plan.target - plan.final;
      return {
        tone: gap <= 1e-9 ? "good" : "bad",
        big: floor2(plan.final).toFixed(2),
        head: plan.status === "final" ? "is your final CGPA" : "is where these GPAs take you",
        sub: gap <= 1e-9 ? `That meets your target of ${formatGpa(plan.target)}.` : `${formatGpa(Math.max(0.01, gap))} under your target of ${formatGpa(plan.target)}.`,
      };
    }
    const where = open.length === 1 ? `in semester ${open[0].number}` : `in each of the ${open.length} ${someFixed ? "other semesters" : "semesters left"}`;
    if (plan.status === "out-of-reach") {
      return { tone: "bad", big: highest, head: "is the highest CGPA you can still reach", sub: `Even ${top.toFixed(2)} ${where} leaves you ${formatGpa(Math.max(0.01, plan.target - plan.highest))} under ${formatGpa(plan.target)}.` };
    }
    if (plan.status === "safe") {
      return { tone: "good", big: pass.toFixed(2), head: `${where} is enough`, sub: `Your target is already safe: bare passes from now on end on ${floor2(plan.lowest).toFixed(2)}.` };
    }
    const diff = plan.current === null || plan.needed === null ? null : plan.needed - plan.current;
    return {
      tone: "plan",
      big: formatGpa(plan.needed ?? 0),
      head: `needed ${where}`,
      sub: diff === null ? "" : diff > 0.004 ? `${formatGpa(diff)} above your CGPA so far.` : "Your CGPA so far is already enough. Keep going the same way.",
    };
  })();
  const bangla =
    answer.tone === "plan" && plan.needed !== null
      ? `বাকি ${toBanglaDigits(open.length)} সেমিস্টারে ${toBanglaDigits(formatGpa(plan.needed))} করে লাগবে`
      : answer.tone === "bad" && open.length
        ? `সর্বোচ্চ ${toBanglaDigits(highest)} পর্যন্ত সম্ভব`
        : "";

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(planToText(plan, past, scale, courses));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <section
      aria-labelledby={`${uid}-title`}
      className={cn("@container w-full rounded-3xl border border-zinc-200 bg-zinc-50 p-4 text-zinc-900 shadow-sm sm:p-6 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100", className)}
    >
      <header>
        <h2 id={`${uid}-title`} style={SERIF} className="text-2xl leading-tight font-semibold">
          {title}
        </h2>
        <p className={cn("mt-0.5 text-xs", muted)}>Add your results and a target to see the GPA you need in every semester left.</p>
      </header>

      {/* Setup */}
      <div className="mt-4 grid gap-3 @xl:grid-cols-3">
        <div className={card}>
          <label htmlFor={`${uid}-target`} className="text-xs font-medium">
            Target CGPA
          </label>
          <input
            id={`${uid}-target`}
            value={targetText}
            inputMode="decimal"
            aria-invalid={target === null}
            onChange={(e) => setTargetText(e.target.value)}
            style={SERIF}
            className={cn("mt-1 block w-28 rounded-lg bg-transparent text-4xl leading-none font-semibold lining-nums tabular-nums", focus)}
          />
          <div className="mt-2.5 flex flex-wrap gap-1">
            {targets
              .filter((t) => t <= top)
              .map((t) => (
                <button
                  key={t}
                  type="button"
                  aria-pressed={target === t}
                  onClick={() => setTargetText(t.toFixed(2))}
                  className={cn(
                    "rounded-full border px-1.5 py-0.5 text-xs font-medium tabular-nums transition",
                    focus,
                    target === t ? "border-blue-600 bg-blue-600 text-white" : "border-zinc-200 hover:border-zinc-400 dark:border-zinc-700 dark:hover:border-zinc-500",
                  )}
                >
                  {t.toFixed(2)}
                </button>
              ))}
          </div>
        </div>

        <div className={cn(card, "space-y-2.5")}>
          <Stepper label="Semesters" value={total} min={Math.max(1, done)} max={MAX_SEMESTERS} onChange={setTotal} />
          <Stepper label="Finished" value={done} min={0} max={total} onChange={setDone} />
          <label className="flex items-center justify-between gap-2 text-xs font-medium">
            Credits each
            <input value={creditText} inputMode="decimal" onChange={(e) => setCreditText(e.target.value)} className={cn(field, "w-21 text-center font-semibold")} />
          </label>
        </div>

        <div className={card}>
          <label htmlFor={`${uid}-scale`} className="text-xs font-medium">
            University&apos;s grading
          </label>
          <select id={`${uid}-scale`} value={scale.id} onChange={(e) => setScaleId(e.target.value)} className={cn(field, "mt-1 block w-full py-1.5")}>
            {list.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <p className={cn("mt-1.5 text-[11px] leading-relaxed tabular-nums", muted)}>
            {scale.grades.slice(0, 4).map((g) => `${g.letter} ${g.point.toFixed(2)}`).join(" · ")}
          </p>
          <button type="button" aria-expanded={upload === "scale"} onClick={() => setUpload((u) => (u === "scale" ? null : "scale"))} className={cn(link, "mt-1.5 text-left")}>
            {mine ? "Change my university's list" : "Not listed? Upload your university's list"}
          </button>
        </div>
      </div>

      {upload && (
        <CgpaUpload
          key={upload}
          kind={upload}
          scale={scale}
          initialText={defaultUpload?.kind === upload ? defaultUpload.text : undefined}
          onScale={(s) => {
            setMine(s);
            setScaleId(s.id);
            setUpload(null);
          }}
          onResults={applyResults}
          onClose={() => setUpload(null)}
        />
      )}

      {/* Answer and chart */}
      <div className={cn(card, "mt-3")}>
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
          <div role="status" className="min-w-0 flex-1 basis-72">
            <p className="flex flex-wrap items-baseline gap-x-2.5">
              {answer.big && (
                <span style={SERIF} className="text-6xl leading-none font-semibold lining-nums">
                  {answer.big}
                </span>
              )}
              <span className="text-base font-semibold">{answer.head}</span>
            </p>
            <p className={cn("mt-1.5 text-sm", answer.tone === "bad" ? "text-rose-700 dark:text-rose-300" : answer.tone === "good" ? "text-emerald-700 dark:text-emerald-300" : muted)}>
              {answer.sub}
            </p>
            {bangla && (
              <p lang="bn" className={cn("mt-0.5 text-sm", muted)}>
                {bangla}
              </p>
            )}
            {plan.status === "out-of-reach" && ready && open.length > 0 && (
              <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5">
                <button type="button" onClick={() => setTargetText(highest)} className={cn("rounded-full border border-zinc-300 px-3 py-1 text-xs font-semibold hover:border-zinc-500 dark:border-zinc-700", focus)}>
                  Aim for {highest}
                </button>
                <p className={cn("text-xs", muted)}>
                  Short by {plan.shortBy.toFixed(2)} grade points. If retakes are allowed, one full grade point higher in a 3-credit course adds 3.
                </p>
              </div>
            )}
          </div>
          {ready && mix && answer.tone === "plan" && (
            <div>
              <div className="flex items-center gap-1" role="img" aria-label={`Grades in ${courses} equal courses: ${mix.parts.map((p) => `${p.count} ${p.grade.letter}`).join(", ")}`}>
                {mix.parts.flatMap((p, i) =>
                  Array.from({ length: p.count }, (_, k) => (
                    <span
                      key={`${p.grade.letter}-${k}`}
                      className={cn("grid size-9 place-items-center rounded-lg text-sm font-semibold", i === 0 ? "bg-blue-600 text-white" : "bg-blue-100 text-blue-900 dark:bg-blue-950 dark:text-blue-200")}
                    >
                      {p.grade.letter}
                    </span>
                  )),
                )}
              </div>
              <div className={cn("mt-1.5 flex items-center gap-2 text-[11px]", muted)}>
                <span>A semester like this gives {formatGpa(mix.gpa)}, in</span>
                <select value={courses} aria-label="Courses in a semester" onChange={(e) => setCourses(Number(e.target.value))} className={cn(field, "px-1 py-0 text-[11px]")}>
                  {[2, 3, 4, 5, 6, 7, 8].map((n) => (
                    <option key={n} value={n}>
                      {n} courses
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}
        </div>

        <ul aria-hidden="true" className={cn("mt-4 flex flex-wrap gap-x-4 gap-y-1 text-[11px]", muted)}>
          <li className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-full bg-[#257de0] dark:bg-[#338ced]" /> GPA
          </li>
          <li className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-full border-2 border-[#257de0] dark:border-[#338ced]" /> GPA to get
          </li>
          <li className="flex items-center gap-1.5">
            <span className="h-0.5 w-4 rounded-full bg-[#f47230] dark:bg-[#e76624]" /> CGPA
          </li>
          <li className="flex items-center gap-1.5">
            <span className="h-2.5 w-4 rounded-sm bg-[#f47230]/20 dark:bg-[#e76624]/25" /> Where it can end
          </li>
        </ul>
        <div className="mt-1">
          <CgpaChart past={past} running={running} plan={plan} scale={scale} total={total} ready={ready} onFix={fix} />
        </div>
        {ready && plan.semesters.length > 0 && (
          <p className={cn("mt-1 text-[11px]", muted)}>
            Drag an open dot to try a GPA; the other semesters make up for it. Double-click it to let it go again.
          </p>
        )}
      </div>

      {/* Every number, and where results are typed */}
      <div className={cn(card, "mt-3")}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div role="radiogroup" aria-label="How to enter results" className="flex rounded-lg bg-zinc-100 p-0.5 dark:bg-zinc-800">
            {(
              [
                ["semesters", "Semester by semester"],
                ["cgpa", "I only know my CGPA"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={mode === id}
                onClick={() => setMode(id)}
                className={cn("rounded-md px-2.5 py-1 text-xs font-medium transition", focus, mode === id ? "bg-white shadow-sm dark:bg-zinc-950" : muted)}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="flex gap-4">
            <button type="button" aria-expanded={upload === "results"} onClick={() => setUpload((u) => (u === "results" ? null : "results"))} className={link}>
              Upload results
            </button>
            <button type="button" disabled={!ready} onClick={copy} className={cn(link, "disabled:opacity-40")}>
              {copied ? "Copied ✓" : "Copy the plan"}
            </button>
          </div>
        </div>

        {mode === "cgpa" && (
          <div className="mt-3 flex flex-wrap gap-3">
            <label className="text-xs font-medium">
              CGPA so far
              <input value={cgpaText} inputMode="decimal" placeholder="3.26" disabled={done === 0} onChange={(e) => setCgpaText(e.target.value)} className={cn(field, "mt-1 block w-28")} />
            </label>
            <label className="text-xs font-medium">
              Credits finished
              <input value={doneCredits} inputMode="decimal" placeholder={String(done * creditsOf(0))} disabled={done === 0} onChange={(e) => setDoneCredits(e.target.value)} className={cn(field, "mt-1 block w-28")} />
            </label>
            {done === 0 && <p className={cn("self-end pb-1.5 text-xs", muted)}>Set how many semesters you have finished first.</p>}
          </div>
        )}

        <table className="mt-3 w-full text-sm">
          <thead>
            <tr className={cn("border-b border-zinc-200 text-left text-[11px] dark:border-zinc-800", muted)}>
              <th scope="col" className="py-1.5 pr-2 font-medium">Semester</th>
              <th scope="col" className="py-1.5 font-medium">Credits</th>
              <th scope="col" className="py-1.5 font-medium">GPA</th>
              <th scope="col" className="py-1.5 text-right font-medium">CGPA after</th>
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: total }, (_, i) => i + 1)
              .filter((n) => mode === "semesters" || n > done)
              .map((n) => {
                const finished = n <= done;
                const at = past.findIndex((p) => p.upTo === n);
                const future = plan.semesters.find((s) => s.number === n);
                const typed = (cells[n] ?? "").trim();
                const value = typed ? parseGpa(typed) : null;
                const bad = typed !== "" && (value === null || value > top);
                return (
                  <tr key={n} className="border-b border-zinc-100 last:border-0 dark:border-zinc-800/60">
                    <th scope="row" className="py-1.5 text-left font-medium">
                      {n}
                      {finished && <span className={cn("ml-2 hidden text-[11px] font-normal @md:inline", muted)}>finished</span>}
                    </th>
                    <td>
                      <input
                        value={creditCells[n] ?? ""}
                        placeholder={String(creditsOf(0))}
                        inputMode="decimal"
                        aria-label={`Credits in semester ${n}`}
                        onChange={(e) => setCreditCells((prev) => ({ ...prev, [n]: e.target.value }))}
                        className={cn(field, "w-14 placeholder:text-zinc-500 dark:placeholder:text-zinc-400")}
                      />
                    </td>
                    <td>
                      <span className="flex items-center gap-1.5">
                        <input
                          value={cells[n] ?? ""}
                          placeholder={finished || !ready || !future ? "GPA" : formatGpa(future.gpa)}
                          inputMode="decimal"
                          aria-label={`GPA in semester ${n}`}
                          aria-invalid={bad}
                          onChange={(e) => setCell(n, e.target.value)}
                          className={cn(field, "w-16", finished ? "font-semibold" : "border-dashed", bad && "border-rose-500! dark:border-rose-500!")}
                        />
                        {bad ? (
                          <span className="text-[11px] text-rose-700 dark:text-rose-300">0 to {top.toFixed(2)}</span>
                        ) : !finished && future?.fixed ? (
                          <button type="button" onClick={() => fix(n, null)} aria-label={`Work out semester ${n} again`} className={cn("rounded text-[11px] hover:underline", muted, focus)}>
                            undo
                          </button>
                        ) : (
                          !finished && ready && <span className={cn("hidden text-[11px] @md:inline", muted)}>needed</span>
                        )}
                      </span>
                    </td>
                    <td className="text-right font-medium tabular-nums">
                      {at >= 0 ? formatGpa(running[at]) : future && ready ? <span className={muted}>{floor2(future.cgpa).toFixed(2)}</span> : "—"}
                    </td>
                  </tr>
                );
              })}
          </tbody>
        </table>
        {mode === "cgpa" && done === total && <p className={cn("mt-2 text-xs", muted)}>No semesters left to plan.</p>}
      </div>
    </section>
  );
}
