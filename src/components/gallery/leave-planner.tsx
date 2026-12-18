"use client";

import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { BD_HOLIDAYS_2027, type Holiday } from "./leave-planner-holidays";

export type { Holiday } from "./leave-planner-holidays";
export { BD_HOLIDAYS_2027 } from "./leave-planner-holidays";

export type Weekday = "sat" | "sun" | "mon" | "tue" | "wed" | "thu" | "fri";
/** "most": the most days off in breaks (mostly long weekends). "week": only breaks of 7 days or more. "trip": one long break. */
export type PlanStyle = "most" | "week" | "trip";

export interface PlanDay {
  /** YYYY-MM-DD */
  date: string;
  month: number;
  day: number;
  weekday: Weekday;
  kind: "work" | "weekend" | "holiday" | "leave" | "pinned";
  holidays: Holiday[];
  /** Before the planning start: shown, not planned. */
  past: boolean;
  /** Index into plan.breaks, when the day is part of a break. */
  breakIndex: number | null;
}

export interface LeaveBreak {
  start: string;
  end: string;
  days: number;
  /** Leave days the planner suggests in this break. */
  leave: string[];
  /** Days the person already marked as leave. */
  pinned: string[];
  holidays: Holiday[];
}

export interface LeavePlan {
  year: number;
  days: PlanDay[];
  breaks: LeaveBreak[];
  leaveUsed: number;
  leaveLeft: number;
  /** All days off in the breaks, weekends and holidays included. */
  daysOff: number;
  /** Weekends and holidays from the planning start to the end of the year. */
  freeDays: number;
  problem: string | null;
}

export interface PlanOptions {
  year: number;
  holidays: Holiday[];
  weekend: Weekday[];
  leaveDays: number;
  /** First day to plan (YYYY-MM-DD). Earlier days are left alone. */
  from?: string;
  style?: PlanStyle;
  /** Days already booked as leave. They count against leaveDays. */
  pinned?: string[];
  /** Days that can't be taken as leave. */
  blocked?: string[];
}

export interface LeavePlannerProps {
  title?: string;
  year?: number;
  holidays?: Holiday[];
  defaultLeaveDays?: number;
  maxLeaveDays?: number;
  defaultWeekend?: Weekday[];
  defaultStyle?: PlanStyle;
  /** First column of the weekend picker. */
  weekStart?: Weekday;
  /** Show the switch for holidays that only some districts get. */
  showRegional?: boolean;
  defaultRegional?: boolean;
  /** First day to plan (YYYY-MM-DD). Default: today, or 1 January if the year hasn't started. */
  from?: string;
  onChange?: (plan: LeavePlan) => void;
  className?: string;
}

const WEEKDAYS: Weekday[] = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"]; // JS getUTCDay order
const DAY_NAME: Record<Weekday, string> = { sat: "Saturday", sun: "Sunday", mon: "Monday", tue: "Tuesday", wed: "Wednesday", thu: "Thursday", fri: "Friday" };
const DAY_SHORT: Record<Weekday, string> = { sat: "Sat", sun: "Sun", mon: "Mon", tue: "Tue", wed: "Wed", thu: "Thu", fri: "Fri" };
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAY_MS = 86_400_000;
const SERIF = { fontFamily: 'var(--inv-font-serif, "Cormorant Garamond"), Georgia, "Times New Roman", serif' } as const;

function cn(...classes: Array<string | false | null | undefined>) {
  return classes.filter(Boolean).join(" ");
}

const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const parseIso = (date: string) => Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10)));
const weekdayOf = (date: string) => WEEKDAYS[new Date(parseIso(date)).getUTCDay()];
/** "Thu 4 Mar" */
export const shortDate = (date: string) => `${DAY_SHORT[weekdayOf(date)]} ${Number(date.slice(8, 10))} ${MONTHS[Number(date.slice(5, 7)) - 1]}`;

/** "Thu 4 – Sat 20 Mar", "Fri 30 Jul – Sat 7 Aug", or one day. */
export function rangeLabel(start: string, end: string) {
  if (start === end) return shortDate(start);
  const sameMonth = start.slice(0, 7) === end.slice(0, 7);
  const left = sameMonth ? `${DAY_SHORT[weekdayOf(start)]} ${Number(start.slice(8, 10))}` : shortDate(start);
  return `${left} – ${shortDate(end)}`;
}

/** Joins runs of days next to each other: "Thu 4 Mar, Sun 14 – Thu 18 Mar". */
export function compactDates(dates: string[]) {
  const sorted = [...dates].sort();
  const runs: Array<[string, string]> = [];
  for (const date of sorted) {
    const last = runs[runs.length - 1];
    if (last && parseIso(date) - parseIso(last[1]) === DAY_MS) last[1] = date;
    else runs.push([date, date]);
  }
  return runs.map(([a, b]) => rangeLabel(a, b)).join(", ");
}

/**
 * Plans leave for the year. A break is a stretch of weekends, holidays and leave days with a
 * working day on each side. The planner picks breaks (dynamic programming over the days and
 * the leave left) to get the most days off in breaks, preferring fewer leave days on a tie.
 */
export function planLeave(options: PlanOptions): LeavePlan {
  const { year, weekend } = options;
  const style = options.style ?? "most";
  const first = Date.UTC(year, 0, 1);
  const count = Math.round((Date.UTC(year + 1, 0, 1) - first) / DAY_MS);
  const fromIdx = options.from ? Math.max(0, Math.round((parseIso(options.from) - first) / DAY_MS)) : 0;
  const byDate = new Map<string, Holiday[]>();
  for (const h of options.holidays) {
    if (!h.date.startsWith(`${year}-`)) continue;
    byDate.set(h.date, [...(byDate.get(h.date) ?? []), h]);
  }
  const pinned = new Set(options.pinned ?? []);
  const blocked = new Set(options.blocked ?? []);

  const days: PlanDay[] = [];
  for (let i = 0; i < count; i++) {
    const date = iso(first + i * DAY_MS);
    const weekday = WEEKDAYS[new Date(first + i * DAY_MS).getUTCDay()];
    const holidays = byDate.get(date) ?? [];
    const past = i < fromIdx;
    const kind: PlanDay["kind"] = holidays.length
      ? "holiday"
      : weekend.includes(weekday)
        ? "weekend"
        : pinned.has(date) && !past
          ? "pinned"
          : "work";
    days.push({ date, month: Number(date.slice(5, 7)), day: Number(date.slice(8, 10)), weekday, kind, holidays, past, breakIndex: null });
  }

  // Plan over the days from the start onwards.
  const span = days.slice(fromIdx);
  const N = span.length;
  const off = span.map((d) => d.kind !== "work");
  const pinnedCount = span.filter((d) => d.kind === "pinned").length;
  const budget = Math.floor(options.leaveDays) - pinnedCount;
  const freeDays = span.filter((d) => d.kind === "weekend" || d.kind === "holiday").length;
  let problem: string | null = null;
  if (weekend.length >= 7) problem = "Every day is a weekend day, so there is nothing to plan.";
  else if (budget < 0) problem = `You marked ${pinnedCount} days but have ${options.leaveDays} days of leave.`;

  const L = Math.max(0, budget);
  const minDays = style === "week" ? 7 : 1;
  const chosen: Array<[number, number]> = [];

  if (!problem && L > 0 && N > 0) {
    if (style === "trip") {
      // One break: the longest stretch L leave days can make.
      let bestScore = -1;
      for (let a = 0; a < N; a++) {
        if (a > 0 && off[a - 1]) continue;
        let cost = 0;
        for (let b = a; b < N; b++) {
          if (!off[b]) {
            if (blocked.has(span[b].date) || ++cost > L) break;
          }
          if (cost > 0 && (b === N - 1 || !off[b + 1])) {
            const score = (b - a + 1) * 1000 - cost;
            if (score > bestScore) {
              bestScore = score;
              chosen.length = 0;
              chosen.push([a, b]);
            }
          }
        }
      }
    } else {
      // best[i][c]: best score using days i.. with c leave days left.
      const width = L + 1;
      const best = new Float64Array((N + 2) * width);
      const pick = new Int32Array((N + 2) * width).fill(-1);
      for (let i = N - 1; i >= 0; i--) {
        for (let c = 0; c <= L; c++) best[i * width + c] = best[(i + 1) * width + c];
        if (i > 0 && off[i - 1]) continue; // a break starts after a working day
        let cost = 0;
        for (let b = i; b < N; b++) {
          if (!off[b]) {
            if (blocked.has(span[b].date) || ++cost > L) break;
          }
          if (cost === 0 || (b < N - 1 && off[b + 1]) || b - i + 1 < minDays) continue;
          const score = (b - i + 1) * 1000 - cost;
          const next = Math.min(b + 2, N);
          for (let c = cost; c <= L; c++) {
            const value = score + best[next * width + c - cost];
            if (value > best[i * width + c]) {
              best[i * width + c] = value;
              pick[i * width + c] = b;
            }
          }
        }
      }
      let i = 0;
      let c = L;
      while (i < N) {
        const b = pick[i * width + c];
        if (b < 0) {
          i++;
          continue;
        }
        chosen.push([i, b]);
        for (let k = i; k <= b; k++) if (!off[k]) c--;
        i = b + 2;
      }
    }
  }

  for (const [a, b] of chosen) {
    for (let k = a; k <= b; k++) if (span[k].kind === "work") span[k].kind = "leave";
  }

  // Breaks: every run of days off that has at least one leave day in it.
  const breaks: LeaveBreak[] = [];
  let k = 0;
  while (k < N) {
    if (span[k].kind === "work") {
      k++;
      continue;
    }
    let end = k;
    while (end + 1 < N && span[end + 1].kind !== "work") end++;
    const run = span.slice(k, end + 1);
    if (run.some((d) => d.kind === "leave" || d.kind === "pinned")) {
      const index = breaks.length;
      run.forEach((d) => (d.breakIndex = index));
      breaks.push({
        start: run[0].date,
        end: run[run.length - 1].date,
        days: run.length,
        leave: run.filter((d) => d.kind === "leave").map((d) => d.date),
        pinned: run.filter((d) => d.kind === "pinned").map((d) => d.date),
        holidays: run.flatMap((d) => d.holidays),
      });
    }
    k = end + 1;
  }

  const leaveUsed = span.filter((d) => d.kind === "leave" || d.kind === "pinned").length;
  return {
    year,
    days,
    breaks,
    leaveUsed,
    leaveLeft: Math.max(0, Math.floor(options.leaveDays) - leaveUsed),
    daysOff: breaks.reduce((sum, b) => sum + b.days, 0),
    freeDays,
    problem,
  };
}

const icsText = (text: string) => text.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");

/** An .ics calendar with one all-day event per break. */
export function planToIcs(plan: LeavePlan, stamp = new Date()): string {
  const dt = (date: string) => date.replace(/-/g, "");
  const now = stamp.toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//LofiStack//Leave Planner//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH"];
  for (const b of plan.breaks) {
    const leave = [...b.leave, ...b.pinned];
    const names = [...new Set(b.holidays.map((h) => h.name))];
    lines.push(
      "BEGIN:VEVENT",
      `UID:leave-${dt(b.start)}-${dt(b.end)}@lofistack-leave-planner`,
      `DTSTAMP:${now}`,
      `DTSTART;VALUE=DATE:${dt(b.start)}`,
      `DTEND;VALUE=DATE:${dt(iso(parseIso(b.end) + DAY_MS))}`,
      `SUMMARY:${icsText(`Holiday break: ${b.days} days off`)}`,
      `DESCRIPTION:${icsText(`Take leave: ${compactDates(leave)} (${leave.length} day${leave.length === 1 ? "" : "s"})${names.length ? `\nHolidays: ${names.join(", ")}` : ""}`)}`,
      "TRANSP:TRANSPARENT",
      "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");
  return lines.join("\r\n") + "\r\n";
}

export function planToText(plan: LeavePlan, title: string): string {
  const lines = [`${title} ${plan.year}: ${plan.leaveUsed} leave days → ${plan.daysOff} days off in ${plan.breaks.length} break${plan.breaks.length === 1 ? "" : "s"}`];
  for (const b of plan.breaks) {
    const leave = [...b.leave, ...b.pinned];
    const names = [...new Set(b.holidays.map((h) => h.name))];
    lines.push(`• ${rangeLabel(b.start, b.end)}: ${b.days} days off. Take leave ${compactDates(leave)}${names.length ? ` (${names.join(", ")})` : ""}`);
  }
  return lines.join("\n");
}

// Today is read on the client only, so the server and the browser render the same table.
function subscribeDay(listener: () => void) {
  const timer = setInterval(listener, 60_000);
  return () => clearInterval(timer);
}
const readToday = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const readNothing = () => null;

const STYLES: Array<{ value: PlanStyle; label: string; hint: string }> = [
  { value: "most", label: "Most days off", hint: "Each leave day goes where it adds the most days off, so mostly long weekends." },
  { value: "week", label: "Week-long breaks", hint: "Fewer, longer breaks: only stretches of 7 days or more, around Eid and other holidays." },
  { value: "trip", label: "One long trip", hint: "All the leave in one break, as long as it can be." },
];

export function LeavePlanner({
  title = "Leave planner",
  year = 2027,
  holidays = BD_HOLIDAYS_2027,
  defaultLeaveDays = 10,
  maxLeaveDays = 60,
  defaultWeekend = ["fri", "sat"],
  defaultStyle = "most",
  weekStart = "sat",
  showRegional = true,
  defaultRegional = false,
  from,
  onChange,
  className,
}: LeavePlannerProps) {
  const uid = useId();
  const [leaveDays, setLeaveDays] = useState(defaultLeaveDays);
  const [weekend, setWeekend] = useState<Weekday[]>(defaultWeekend);
  const [style, setStyle] = useState<PlanStyle>(defaultStyle);
  const [regional, setRegional] = useState(defaultRegional);
  const [pinned, setPinned] = useState<string[]>([]);
  const [blocked, setBlocked] = useState<string[]>([]);
  const today = useSyncExternalStore(subscribeDay, readToday, readNothing);
  const [message, setMessage] = useState("");
  const messageTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (messageTimer.current) clearTimeout(messageTimer.current);
  }, []);

  const start = from ?? (today && today.startsWith(`${year}-`) ? today : undefined);
  const activeHolidays = useMemo(() => holidays.filter((h) => regional || !h.regional), [holidays, regional]);
  const hasRegional = showRegional && holidays.some((h) => h.regional && h.date.startsWith(`${year}-`));
  const yearOver = !!today && Number(today.slice(0, 4)) > year && !from;

  const plan = useMemo(
    () => planLeave({ year, holidays: activeHolidays, weekend, leaveDays, from: start, style, pinned, blocked }),
    [year, activeHolidays, weekend, leaveDays, start, style, pinned, blocked],
  );

  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = onChange;
  });
  useEffect(() => {
    onChangeRef.current?.(plan);
  }, [plan]);

  const say = (text: string) => {
    setMessage(text);
    if (messageTimer.current) clearTimeout(messageTimer.current);
    messageTimer.current = setTimeout(() => setMessage(""), 2200);
  };

  const order = useMemo(() => {
    const at = WEEKDAYS.indexOf(weekStart);
    return [...WEEKDAYS.slice(at), ...WEEKDAYS.slice(0, at)];
  }, [weekStart]);

  const months = useMemo(() => {
    const rows: PlanDay[][] = Array.from({ length: 12 }, () => []);
    for (const d of plan.days) rows[d.month - 1].push(d);
    return rows;
  }, [plan.days]);

  /** Working day → your leave. Your leave → working day. Suggested leave → not that day. */
  const tapDay = (d: PlanDay) => {
    if (d.kind === "leave") {
      setBlocked((list) => [...list, d.date]);
      say(`Planned again without ${shortDate(d.date)}.`);
      return;
    }
    setPinned((list) => (list.includes(d.date) ? list.filter((x) => x !== d.date) : [...list, d.date]));
    setBlocked((list) => list.filter((x) => x !== d.date));
  };
  const skipBreak = (b: LeaveBreak) => {
    setBlocked((list) => [...new Set([...list, ...b.leave])]);
    setPinned((list) => list.filter((d) => !b.pinned.includes(d)));
    say(`Skipped ${rangeLabel(b.start, b.end)}. Planned again without it.`);
  };
  const reset = () => {
    setPinned([]);
    setBlocked([]);
    say("Back to the first plan.");
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(planToText(plan, title));
      say("Plan copied.");
    } catch {
      say("Couldn't copy. Select the text instead.");
    }
  };
  const download = () => {
    const blob = new Blob([planToIcs(plan)], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `leave-plan-${year}.ics`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    say("Calendar file saved. Open it to add the breaks to your calendar.");
  };

  const perLeave = plan.leaveUsed ? plan.daysOff / plan.leaveUsed : 0;
  const changed = pinned.length > 0 || blocked.length > 0;
  const longest = plan.breaks.reduce<LeaveBreak | null>((top, b) => (!top || b.days > top.days ? b : top), null);

  const cellClass = (d: PlanDay) => {
    switch (d.kind) {
      case "holiday":
        return "bg-emerald-600 text-white dark:bg-emerald-500 dark:text-emerald-950";
      case "weekend":
        return "bg-zinc-300/80 text-zinc-600 dark:bg-zinc-700 dark:text-zinc-300";
      case "leave":
        return "bg-amber-400 text-amber-950 dark:bg-amber-400 dark:text-amber-950";
      case "pinned":
        return "bg-amber-600 text-white ring-2 ring-amber-300 ring-inset dark:bg-amber-500 dark:text-amber-950 dark:ring-amber-200";
      default:
        return "bg-zinc-50 text-zinc-400 ring-1 ring-zinc-200 ring-inset dark:bg-zinc-800/30 dark:text-zinc-600 dark:ring-zinc-800";
    }
  };
  const describe = (d: PlanDay) => {
    const name = `${DAY_NAME[d.weekday]} ${d.day} ${MONTHS[d.month - 1]}`;
    const what =
      d.kind === "holiday"
        ? d.holidays.map((h) => h.name + (h.moon ? " (depends on the moon)" : "")).join(", ")
        : d.kind === "weekend"
          ? "weekend"
          : d.kind === "leave"
            ? "take leave"
            : d.kind === "pinned"
              ? "your leave"
              : "working day";
    const inBreak = d.breakIndex !== null ? `, part of a ${plan.breaks[d.breakIndex].days}-day break` : "";
    return `${name}: ${what}${inBreak}`;
  };

  return (
    <section
      aria-labelledby={`${uid}-title`}
      className={cn(
        "@container w-full max-w-5xl rounded-3xl border border-zinc-200 bg-zinc-50 p-4 text-zinc-900 shadow-xl shadow-black/5 sm:p-6 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100",
        className,
      )}
    >
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
        <div>
          <h2 id={`${uid}-title`} style={SERIF} className="lining-nums text-2xl leading-tight font-semibold tracking-tight">
            {title} {year}
          </h2>
          <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
            Bangladesh public holidays · {activeHolidays.filter((h) => h.date.startsWith(`${year}-`)).length} days · tap a day to mark leave you already have, or to drop a suggested one
          </p>
        </div>
        {!plan.problem && (
          <p className="text-right" aria-live="polite">
            <span style={SERIF} className="lining-nums text-3xl leading-none font-semibold tabular-nums">
              {plan.leaveUsed} <span className="text-lg font-medium text-zinc-500 dark:text-zinc-400">leave days</span>{" "}
              <span aria-hidden="true" className="text-amber-500">
                →
              </span>
              <span className="sr-only">give</span> <span className="text-amber-700 dark:text-amber-300">{plan.daysOff}</span>{" "}
              <span className="text-lg font-medium text-zinc-500 dark:text-zinc-400">days off</span>
            </span>
            <span className="mt-1 block text-xs text-zinc-500 dark:text-zinc-400">
              {plan.breaks.length} break{plan.breaks.length === 1 ? "" : "s"}
              {plan.daysOff > plan.leaveUsed && ` · ${plan.daysOff - plan.leaveUsed} of them weekends and holidays`}
              {perLeave > 0 && ` · ${perLeave.toFixed(1)}× your leave`}
              {longest && ` · longest ${longest.days} days`}
            </span>
          </p>
        )}
      </div>

      {/* Settings */}
      <div className="mt-5 grid grid-cols-1 gap-4 @2xl:grid-cols-[auto_auto_minmax(0,1fr)] @2xl:items-start">
        <div>
          <p id={`${uid}-leave`} className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
            Leave days you have
          </p>
          <div className="mt-2 flex h-10 items-center rounded-xl border border-zinc-300 bg-white shadow-sm dark:border-zinc-700 dark:bg-zinc-900" role="group" aria-labelledby={`${uid}-leave`}>
            <button
              type="button"
              aria-label="One day less"
              disabled={leaveDays <= 0}
              onClick={() => setLeaveDays((n) => Math.max(0, n - 1))}
              className="h-full rounded-l-xl px-3 text-lg font-semibold text-zinc-600 transition hover:bg-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 disabled:opacity-40 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              −
            </button>
            <input
              aria-labelledby={`${uid}-leave`}
              inputMode="numeric"
              value={leaveDays}
              onChange={(event) => {
                const n = Number(event.target.value.replace(/\D/g, ""));
                if (Number.isFinite(n)) setLeaveDays(Math.min(maxLeaveDays, n));
              }}
              className="h-full w-12 bg-transparent text-center text-base font-semibold tabular-nums outline-none"
            />
            <button
              type="button"
              aria-label="One day more"
              disabled={leaveDays >= maxLeaveDays}
              onClick={() => setLeaveDays((n) => Math.min(maxLeaveDays, n + 1))}
              className="h-full rounded-r-xl px-3 text-lg font-semibold text-zinc-600 transition hover:bg-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 disabled:opacity-40 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              +
            </button>
          </div>
        </div>

        <div>
          <p id={`${uid}-weekend`} className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
            Weekly days off
          </p>
          <div role="group" aria-labelledby={`${uid}-weekend`} className="mt-2 flex gap-1">
            {order.map((w) => {
              const on = weekend.includes(w);
              return (
                <button
                  key={w}
                  type="button"
                  aria-pressed={on}
                  aria-label={`${DAY_NAME[w]}: ${on ? "day off" : "working day"}`}
                  onClick={() => setWeekend((list) => (on ? list.filter((d) => d !== w) : [...list, w]))}
                  className={cn(
                    "h-10 w-10 rounded-xl border text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 active:scale-95",
                    on
                      ? "border-zinc-500 bg-zinc-700 text-white dark:border-zinc-400 dark:bg-zinc-200 dark:text-zinc-900"
                      : "border-zinc-300 bg-white text-zinc-600 hover:border-zinc-400 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300",
                  )}
                >
                  {DAY_SHORT[w]}
                </button>
              );
            })}
          </div>
        </div>

        <div className="min-w-0">
          <p id={`${uid}-style`} className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
            Plan for
          </p>
          <div role="radiogroup" aria-labelledby={`${uid}-style`} className="mt-2 flex flex-wrap gap-1 rounded-xl bg-zinc-200/70 p-1 dark:bg-zinc-800/80">
            {STYLES.map((s) => (
              <button
                key={s.value}
                type="button"
                role="radio"
                aria-checked={style === s.value}
                title={s.hint}
                onClick={() => setStyle(s.value)}
                className={cn(
                  "flex-1 rounded-lg px-3 py-1.5 text-sm font-semibold whitespace-nowrap transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500",
                  style === s.value
                    ? "bg-white text-zinc-900 shadow-sm dark:bg-zinc-900 dark:text-zinc-50"
                    : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100",
                )}
              >
                {s.label}
              </button>
            ))}
          </div>
          <p className="mt-1.5 text-xs text-zinc-500 dark:text-zinc-400">{STYLES.find((s) => s.value === style)?.hint}</p>
        </div>
      </div>

      {hasRegional && (
        <label className="mt-3 inline-flex cursor-pointer items-center gap-2 text-sm text-zinc-700 dark:text-zinc-300">
          <input type="checkbox" checked={regional} onChange={(event) => setRegional(event.target.checked)} className="size-4 accent-emerald-600" />
          I work in Rangamati, Khagrachari or Bandarban (Chaitra Sankranti is off)
        </label>
      )}

      {plan.problem && (
        <p role="alert" className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800 dark:border-rose-400/30 dark:bg-rose-400/10 dark:text-rose-200">
          {plan.problem}
        </p>
      )}
      {yearOver && (
        <p role="alert" className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-100">
          {year} is over. Pass next year&apos;s holidays to plan ahead.
        </p>
      )}

      {/* Legend */}
      <ul className="mt-5 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-zinc-600 dark:text-zinc-400" aria-label="Colour key">
        {[
          ["bg-emerald-600 dark:bg-emerald-500", "Public holiday"],
          ["bg-zinc-300/80 dark:bg-zinc-700", "Weekend"],
          ["bg-zinc-50 ring-1 ring-zinc-200 ring-inset dark:bg-zinc-800/30 dark:ring-zinc-800", "Working day"],
          ["bg-amber-400", "Take leave"],
          ["bg-amber-600 ring-2 ring-amber-300 ring-inset dark:bg-amber-500", "Your leave"],
        ].map(([swatch, label]) => (
          <li key={label} className="flex items-center gap-1.5">
            <span aria-hidden="true" className={cn("inline-block size-3.5 rounded", swatch)} />
            {label}
          </li>
        ))}
        <li className="flex items-center gap-1.5">
          <span aria-hidden="true" className="inline-block h-1 w-5 rounded-full bg-amber-500" />
          Break
        </li>
      </ul>

      {/* Year table */}
      <div
        role="region"
        aria-labelledby={`${uid}-caption`}
        tabIndex={0}
        className="mt-2 overflow-x-auto rounded-2xl border border-zinc-200 bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 dark:border-zinc-800 dark:bg-zinc-900"
      >
        <table className="w-full min-w-[800px] border-separate border-spacing-0 text-[11px]">
          <caption id={`${uid}-caption`} className="sr-only">
            {year} by month and day: holidays, weekends and the leave to take
          </caption>
          <thead>
            <tr>
              <th scope="col" className="sticky left-0 z-10 bg-white px-2 py-1.5 text-left font-semibold text-zinc-500 dark:bg-zinc-900 dark:text-zinc-400">
                Month
              </th>
              {Array.from({ length: 31 }, (_, i) => (
                <th key={i} scope="col" className="px-0 py-1.5 text-center font-medium text-zinc-400 tabular-nums dark:text-zinc-500">
                  {i + 1}
                </th>
              ))}
              <th scope="col" className="px-2 py-1.5 text-right font-semibold text-zinc-500 dark:text-zinc-400">
                Leave
              </th>
            </tr>
          </thead>
          <tbody>
            {months.map((row, m) => {
              const leaveCount = row.filter((d) => d.kind === "leave" || d.kind === "pinned").length;
              return (
                <tr key={m}>
                  <th scope="row" className="sticky left-0 z-10 bg-white px-2 py-0.5 text-left text-xs font-semibold dark:bg-zinc-900">
                    {MONTHS[m]}
                  </th>
                  {Array.from({ length: 31 }, (_, i) => {
                    const d = row[i];
                    if (!d) return <td key={i} aria-hidden="true" className="p-0.5" />;
                    const inBreak = d.breakIndex !== null;
                    const prevIn = inBreak && row[i - 1]?.breakIndex === d.breakIndex;
                    const nextIn = inBreak && row[i + 1]?.breakIndex === d.breakIndex;
                    const clickable = !d.past && (d.kind === "work" || d.kind === "pinned" || d.kind === "leave");
                    const inner = (
                      <>
                        <span className="sr-only">{describe(d)}</span>
                        {d.kind === "holiday" && d.holidays.some((h) => h.moon) && (
                          <span aria-hidden="true" className="leading-none">
                            ☾
                          </span>
                        )}
                        {inBreak && (
                          <span
                            aria-hidden="true"
                            className={cn("absolute -bottom-[3px] h-[3px] bg-amber-500", prevIn ? "-left-0.5" : "left-0.5", nextIn ? "-right-0.5" : "right-0.5", !prevIn && "rounded-l-full", !nextIn && "rounded-r-full")}
                          />
                        )}
                      </>
                    );
                    const box = cn(
                      "relative flex h-6 w-full min-w-5 items-center justify-center rounded-[5px] text-[9px] transition",
                      cellClass(d),
                      d.past && "opacity-35",
                    );
                    return (
                      <td key={i} className="p-0.5 pb-[5px]" title={describe(d)}>
                        {clickable ? (
                          <button
                            type="button"
                            aria-pressed={d.kind === "pinned"}
                            onClick={() => tapDay(d)}
                            className={cn(box, "cursor-pointer hover:ring-2 hover:ring-amber-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600")}
                          >
                            {inner}
                          </button>
                        ) : (
                          <span className={box}>{inner}</span>
                        )}
                      </td>
                    );
                  })}
                  <td className="px-2 text-right text-xs font-semibold tabular-nums text-amber-700 dark:text-amber-300">{leaveCount || ""}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-1.5 text-xs text-zinc-500 dark:text-zinc-400">
        ☾ Islamic holidays follow the moon and can move by a day. Check the final notice before you book.
      </p>

      {/* Breaks */}
      <div role="region" aria-label="Your breaks" tabIndex={0} className="mt-5 overflow-x-auto rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500">
        <table className="w-full min-w-[560px] text-sm">
          <caption className="mb-2 text-left text-sm font-semibold text-zinc-800 dark:text-zinc-100">
            Your breaks{plan.leaveLeft > 0 && !plan.problem ? ` · ${plan.leaveLeft} leave day${plan.leaveLeft === 1 ? "" : "s"} not used` : ""}
          </caption>
          <thead>
            <tr className="text-left text-[11px] tracking-wide text-zinc-500 uppercase dark:text-zinc-400">
              <th scope="col" className="py-2 pr-3 font-semibold">Break</th>
              <th scope="col" className="py-2 pr-3 text-right font-semibold">Days off</th>
              <th scope="col" className="py-2 pr-3 font-semibold">Take leave</th>
              <th scope="col" className="py-2 pr-3 font-semibold">Holidays inside</th>
              <th scope="col" className="py-2 text-right font-semibold">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {plan.breaks.length === 0 && (
              <tr>
                <td colSpan={5} className="border-t border-zinc-200 py-4 text-center text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
                  {leaveDays === 0 ? "Add some leave days to see the best breaks." : "No breaks fit. Try another plan style or fewer skipped breaks."}
                </td>
              </tr>
            )}
            {plan.breaks.map((b) => {
              const leave = [...b.leave, ...b.pinned];
              const names = [...new Set(b.holidays.map((h) => h.name))];
              return (
                <tr key={b.start} className="border-t border-zinc-200 align-top dark:border-zinc-800">
                  <th scope="row" className="py-2.5 pr-3 text-left font-semibold whitespace-nowrap">
                    {rangeLabel(b.start, b.end)}
                  </th>
                  <td className="py-2.5 pr-3 text-right">
                    <span style={SERIF} className="lining-nums text-xl leading-none font-semibold text-amber-700 tabular-nums dark:text-amber-300">
                      {b.days}
                    </span>
                    <span className="block text-[11px] text-zinc-500 dark:text-zinc-400">for {leave.length} leave</span>
                  </td>
                  <td className="py-2.5 pr-3 text-zinc-700 dark:text-zinc-300">{compactDates(leave)}</td>
                  <td className="py-2.5 pr-3 text-zinc-600 dark:text-zinc-400">
                    {names.length ? names.join(", ") : <span className="text-zinc-400 dark:text-zinc-500">Weekend only</span>}
                  </td>
                  <td className="py-2.5 text-right">
                    {b.leave.length > 0 && (
                      <button
                        type="button"
                        onClick={() => skipBreak(b)}
                        aria-label={`Skip the break ${rangeLabel(b.start, b.end)}`}
                        className="rounded-lg px-2 py-1 text-xs font-semibold text-zinc-500 transition hover:bg-zinc-200 hover:text-zinc-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
                      >
                        Skip
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={download}
          disabled={!plan.breaks.length}
          className="rounded-xl bg-amber-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-amber-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-2 active:scale-95 disabled:opacity-50 dark:bg-amber-400 dark:text-zinc-950 dark:hover:bg-amber-300 dark:focus-visible:ring-offset-zinc-950"
        >
          Add to calendar (.ics)
        </button>
        <button
          type="button"
          onClick={copy}
          disabled={!plan.breaks.length}
          className="rounded-xl border border-zinc-300 bg-white px-4 py-2 text-sm font-semibold text-zinc-800 transition hover:border-amber-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 active:scale-95 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
        >
          Copy plan
        </button>
        {changed && (
          <button
            type="button"
            onClick={reset}
            className="rounded-xl px-3 py-2 text-sm font-semibold text-zinc-600 transition hover:text-zinc-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 dark:text-zinc-400 dark:hover:text-zinc-100"
          >
            Reset
          </button>
        )}
        <span role="status" className="text-xs text-zinc-500 dark:text-zinc-400">
          {message}
        </span>
      </div>
    </section>
  );
}
