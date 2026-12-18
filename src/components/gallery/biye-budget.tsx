"use client";

import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { formatBhori, isMetalRates, PURITIES, PURITY_LABEL, SAVED_RATES, type MetalRates, type Purity } from "./gold-price-bajus";
import {
  addDays,
  customProgram,
  dateLabel,
  formatTaka,
  guestLabels,
  parseTaka,
  planBudget,
  planToHtml,
  planToText,
  PROGRAMS,
  SIDE_LABEL,
  SIDE_LABEL_BN,
  takaInWords,
  toBanglaDigits,
  TRADITION_LABEL,
  type BudgetPlan,
  type ProgramTemplate,
  type Side,
  type Tradition,
} from "./biye-budget-plan";

export type { BudgetPlan, ProgramPlan, ProgramTemplate, Side, Tradition } from "./biye-budget-plan";
export { PROGRAMS, planBudget, planToHtml, planToText } from "./biye-budget-plan";

export interface BiyeBudgetProps {
  title?: string;
  defaultTradition?: Tradition;
  /** The client's total budget, in taka. */
  defaultBudget?: number;
  /** Program ids picked at first, for the default tradition. Defaults to its main programs. */
  defaultPrograms?: string[];
  /** Replace the built-in programs and items of a tradition. */
  programs?: Partial<Record<Tradition, ProgramTemplate[]>>;
  /** Part of the budget for the bride's gold, in percent. */
  defaultGoldPercent?: number;
  defaultPurity?: Purity;
  /** Making charge on the gold; BAJUS's minimum is 8%. */
  defaultMaking?: number;
  /** Part of the budget kept back for surprises, in percent. */
  defaultBufferPercent?: number;
  /** Fixed gold rates. Leave out to read today's BAJUS rate from goldRateUrl. */
  goldRates?: MetalRates;
  goldRateUrl?: string;
  preparedBy?: string;
  client?: string;
  couple?: string;
  weddingDate?: string;
  /** How long the estimate holds, in days. */
  validDays?: number;
  onChange?: (plan: BudgetPlan) => void;
  className?: string;
}

function cn(...classes: Array<string | false | null | undefined>) {
  return classes.filter(Boolean).join(" ");
}

const SERIF = { fontFamily: 'var(--inv-font-serif, "Cormorant Garamond"), Georgia, "Times New Roman", serif' } as const;
const amountText = (n: number) => formatTaka(n).slice(1);
const PROGRAM_COLORS = ["#be123c", "#c2410c", "#0e7490", "#6d28d9", "#4d7c0f", "#be185d", "#1d4ed8", "#a16207"];
const GOLD_COLOR = "#d4a017";
const BUFFER_COLOR = "#a1a1aa";
const QUICK_BUDGETS = [300_000, 500_000, 1_000_000, 2_000_000, 5_000_000];
const PURITY_SHORT: Record<Purity, string> = { "22k": "22K", "21k": "21K", "18k": "18K", traditional: "Traditional" };
const SIDES: Side[] = ["bride", "groom", "both"];

const noop = () => () => {};
const readToday = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const readNothing = () => null;

const lakhLabel = (n: number) => (n >= 10_000_000 ? `${n / 10_000_000} crore` : `${n / 100_000} lakh`);

const inputBase =
  "rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 dark:border-zinc-700 dark:bg-zinc-950";
const inputClass = `w-full ${inputBase}`;

export function BiyeBudget({
  title = "Biye budget",
  defaultTradition = "muslim",
  defaultBudget = 500_000,
  defaultPrograms,
  programs: customTemplates,
  defaultGoldPercent = 25,
  defaultPurity = "22k",
  defaultMaking = 8,
  defaultBufferPercent = 5,
  goldRates: fixedRates,
  goldRateUrl = "/api/gold-price",
  preparedBy: defaultPreparedBy = "",
  client: defaultClient = "",
  couple: defaultCouple = "",
  weddingDate: defaultWeddingDate = "",
  validDays = 15,
  onChange,
  className,
}: BiyeBudgetProps) {
  const uid = useId();
  const templatesFor = (t: Tradition) => customTemplates?.[t] ?? PROGRAMS[t];

  const [tradition, setTradition] = useState<Tradition>(defaultTradition);
  const [budgetText, setBudgetText] = useState(amountText(defaultBudget));
  const [picked, setPicked] = useState<Record<Tradition, string[]>>(() => ({
    muslim:
      defaultTradition === "muslim" && defaultPrograms ? defaultPrograms : templatesFor("muslim").filter((p) => p.core).map((p) => p.id),
    hindu: defaultTradition === "hindu" && defaultPrograms ? defaultPrograms : templatesFor("hindu").filter((p) => p.core).map((p) => p.id),
  }));
  const [extra, setExtra] = useState<Record<Tradition, ProgramTemplate[]>>({ muslim: [], hindu: [] });
  const [weights, setWeights] = useState<Record<string, number>>({});
  const [perGuest, setPerGuest] = useState<Record<string, number>>({});
  const [off, setOff] = useState<Record<string, boolean>>({});
  const [goldPercent, setGoldPercent] = useState(defaultGoldPercent);
  const [purity, setPurity] = useState<Purity>(defaultPurity);
  const [making, setMaking] = useState(defaultMaking);
  const [bufferPercent, setBufferPercent] = useState(defaultBufferPercent);
  const [newName, setNewName] = useState("");
  const [newSide, setNewSide] = useState<Side>("bride");
  const [preparedBy, setPreparedBy] = useState(defaultPreparedBy);
  const [client, setClient] = useState(defaultClient);
  const [couple, setCouple] = useState(defaultCouple);
  const [weddingDate, setWeddingDate] = useState(defaultWeddingDate);
  const [estimateNo, setEstimateNo] = useState<string | null>(null);
  const [fetched, setFetched] = useState<MetalRates | null>(null);
  const [failed, setFailed] = useState(false);
  const [copied, setCopied] = useState(false);
  const [frameHeight, setFrameHeight] = useState(900);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const today = useSyncExternalStore(noop, readToday, readNothing);

  // Today's BAJUS gold rate, through the same route as the Gold Price Calculator.
  useEffect(() => {
    if (fixedRates || !goldRateUrl) return;
    let alive = true;
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(goldRateUrl, { cache: "no-store" });
        const data: unknown = response.ok ? await response.json() : null;
        if (!alive) return;
        if (isMetalRates(data)) setFetched(data);
        else setFailed(true);
      } catch {
        if (alive) setFailed(true);
      }
    }, 0);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [fixedRates, goldRateUrl]);
  const rates = fixedRates ?? fetched ?? (failed ? SAVED_RATES : null);

  const parsedBudget = parseTaka(budgetText);
  const budget = parsedBudget !== null && parsedBudget > 0 ? Math.min(parsedBudget, 1_000_000_000) : 0;

  const templates = useMemo(() => [...(customTemplates?.[tradition] ?? PROGRAMS[tradition]), ...extra[tradition]], [customTemplates, tradition, extra]);
  const key = (id: string) => `${tradition}:${id}`;
  const chosen = useMemo(
    () =>
      templates
        .filter((p) => picked[tradition].includes(p.id))
        .map((p) => ({
          ...p,
          weight: weights[`${tradition}:${p.id}`] ?? p.weight,
          perGuest: perGuest[`${tradition}:${p.id}`] ?? p.perGuest,
        })),
    [templates, picked, tradition, weights, perGuest],
  );
  const offForTradition = useMemo(() => {
    const out: Record<string, boolean> = {};
    for (const [k, v] of Object.entries(off)) if (v && k.startsWith(`${tradition}:`)) out[k.slice(tradition.length + 1)] = true;
    return out;
  }, [off, tradition]);

  const plan = useMemo(
    () =>
      planBudget({
        budget,
        programs: chosen,
        off: offForTradition,
        goldPercent,
        goldPurity: purity,
        makingPercent: making,
        goldRates: rates,
        bufferPercent,
      }),
    [budget, chosen, offForTradition, goldPercent, purity, making, rates, bufferPercent],
  );

  const number = estimateNo ?? (today ? `EST-${today.slice(2).replace(/-/g, "")}-01` : "EST-01");
  const details = { tradition, estimateNo: number, date: today, validDays, preparedBy, client, couple, weddingDate };
  const html = useMemo(() => planToHtml(plan, details), [plan, tradition, number, today, validDays, preparedBy, client, couple, weddingDate]); // eslint-disable-line react-hooks/exhaustive-deps

  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);
  useEffect(() => {
    onChangeRef.current?.(plan);
  }, [plan]);
  useEffect(() => () => {
    if (copiedTimer.current) clearTimeout(copiedTimer.current);
  }, []);

  const weightSum = chosen.reduce((s, p) => s + p.weight, 0);
  const goldSpent = plan.gold.bought?.total ?? plan.gold.budget;
  const segments = [
    { id: "gold", label: "Gold", amount: goldSpent, color: GOLD_COLOR },
    ...plan.programs.map((p, i) => ({ id: p.program.id, label: p.program.name, amount: p.total, color: PROGRAM_COLORS[i % PROGRAM_COLORS.length] })),
    { id: "buffer", label: "Buffer", amount: plan.buffer, color: BUFFER_COLOR },
  ].filter((s) => s.amount > 0);

  const rateLine = (() => {
    if (fixedRates) return `BAJUS rate${fixedRates.effectiveDate ? ` of ${dateLabel(fixedRates.effectiveDate)}` : ""}.`;
    if (fetched) {
      const via = fetched.source === "bajus.info" ? " · via bajus.info" : "";
      const at = new Date(fetched.checkedAt).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
      return `Today's BAJUS rate${fetched.effectiveDate ? ` from ${dateLabel(fetched.effectiveDate)}` : ""}${via} · checked ${at}`;
    }
    if (failed) return `Couldn't reach BAJUS. Using the last known rate${SAVED_RATES.effectiveDate ? `, ${dateLabel(SAVED_RATES.effectiveDate)}` : ""}.`;
    return "Checking today's BAJUS rate…";
  })();

  function togglePicked(id: string) {
    setPicked((prev) => {
      const list = prev[tradition];
      const next = list.includes(id) ? list.filter((x) => x !== id) : templates.filter((p) => p.id === id || list.includes(p.id)).map((p) => p.id);
      return { ...prev, [tradition]: next };
    });
  }

  function addProgram() {
    const name = newName.trim();
    if (!name) return;
    let id = `custom-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "program"}`;
    while (templates.some((p) => p.id === id)) id += "-2";
    const program = customProgram(name, newSide, id);
    setExtra((prev) => ({ ...prev, [tradition]: [...prev[tradition], program] }));
    setPicked((prev) => ({ ...prev, [tradition]: [...prev[tradition], id] }));
    setNewName("");
  }

  function removeProgram(id: string) {
    setExtra((prev) => ({ ...prev, [tradition]: prev[tradition].filter((p) => p.id !== id) }));
    setPicked((prev) => ({ ...prev, [tradition]: prev[tradition].filter((x) => x !== id) }));
  }

  async function copyText() {
    try {
      await navigator.clipboard.writeText(planToText(plan, details));
      setCopied(true);
      if (copiedTimer.current) clearTimeout(copiedTimer.current);
      copiedTimer.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <section
      aria-labelledby={`${uid}-title`}
      className={cn(
        "@container relative w-full max-w-4xl overflow-hidden rounded-3xl border border-zinc-200 bg-zinc-50 p-4 text-zinc-900 shadow-xl shadow-rose-900/5 sm:p-6 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100",
        className,
      )}
    >
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-rose-400 to-transparent" />

      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id={`${uid}-title`} style={SERIF} className="text-2xl leading-tight font-semibold tracking-tight">
            {title} <span lang="bn" className="text-lg font-medium text-zinc-500 dark:text-zinc-400">· বিয়ের বাজেট</span>
          </h2>
          <p className="mt-1 max-w-xl text-xs text-zinc-600 dark:text-zinc-400">
            Enter one budget. It shares it between the programs, works out how many guests each can host, lists the usual items,
            and sets money aside for gold at today&apos;s BAJUS rate.
          </p>
        </div>
        <div role="radiogroup" aria-label="Wedding tradition" className="flex rounded-lg bg-zinc-200/70 p-1 dark:bg-zinc-800">
          {(["muslim", "hindu"] as const).map((t) => (
            <button
              key={t}
              type="button"
              role="radio"
              aria-checked={tradition === t}
              onClick={() => setTradition(t)}
              className={cn(
                "rounded-md px-3 py-1 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500",
                tradition === t ? "bg-white text-zinc-900 shadow-sm dark:bg-zinc-950 dark:text-zinc-50" : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100",
              )}
            >
              {TRADITION_LABEL[t]}
            </button>
          ))}
        </div>
      </header>

      {/* The budget */}
      <div className="mt-4 rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
        <label htmlFor={`${uid}-budget`} className="text-xs font-semibold text-zinc-600 dark:text-zinc-400">
          The client&apos;s total budget
        </label>
        <div className="mt-1 flex items-baseline gap-2">
          <span aria-hidden="true" style={SERIF} className="text-3xl font-semibold text-rose-700 dark:text-rose-300">
            ৳
          </span>
          <input
            id={`${uid}-budget`}
            inputMode="numeric"
            autoComplete="off"
            value={budgetText}
            onChange={(e) => setBudgetText(e.target.value)}
            onBlur={() => parsedBudget !== null && parsedBudget > 0 && setBudgetText(amountText(budget))}
            aria-invalid={(budgetText.trim() !== "" && parsedBudget === null) || undefined}
            aria-describedby={`${uid}-budget-hint`}
            placeholder="5,00,000"
            style={SERIF}
            className="lining-nums w-full min-w-0 bg-transparent text-[2.6rem] leading-none font-semibold tabular-nums outline-none placeholder:text-zinc-300 dark:placeholder:text-zinc-700"
          />
        </div>
        <p id={`${uid}-budget-hint`} className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
          {budgetText.trim() !== "" && parsedBudget === null ? (
            <span className="text-rose-600 dark:text-rose-400">Type it like 500000, 5,00,000, ৫,০০,০০০ or 5 lakh.</span>
          ) : budget ? (
            <>
              {takaInWords(budget)} · <span lang="bn">{toBanglaDigits(amountText(budget))} টাকা</span>
            </>
          ) : (
            "Type it like 500000, 5,00,000, ৫,০০,০০০ or 5 lakh."
          )}
        </p>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {QUICK_BUDGETS.map((q) => (
            <button
              key={q}
              type="button"
              onClick={() => setBudgetText(amountText(q))}
              aria-pressed={budget === q}
              className={cn(
                "rounded-full border px-3 py-1 text-xs font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500",
                budget === q
                  ? "border-rose-500 bg-rose-50 text-rose-800 dark:border-rose-400/60 dark:bg-rose-400/10 dark:text-rose-200"
                  : "border-zinc-200 text-zinc-600 hover:border-rose-300 dark:border-zinc-700 dark:text-zinc-300",
              )}
            >
              {lakhLabel(q)}
            </button>
          ))}
        </div>
      </div>

      {/* Programs */}
      <fieldset className="mt-4">
        <legend className="text-xs font-semibold text-zinc-600 dark:text-zinc-400">Programs</legend>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {templates.map((p) => {
            const on = picked[tradition].includes(p.id);
            const custom = p.id.startsWith("custom-");
            return (
              <span key={p.id} className="inline-flex">
                <button
                  type="button"
                  aria-pressed={on}
                  onClick={() => togglePicked(p.id)}
                  className={cn(
                    "flex items-center gap-1.5 border px-3 py-1.5 text-xs font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500",
                    custom ? "rounded-l-full" : "rounded-full",
                    on
                      ? "border-rose-500 bg-rose-50 text-rose-900 dark:border-rose-400/60 dark:bg-rose-400/10 dark:text-rose-100"
                      : "border-zinc-200 bg-white text-zinc-600 hover:border-rose-300 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300",
                  )}
                >
                  <span aria-hidden="true">{on ? "✓" : "+"}</span>
                  {p.name}
                  {p.nameBn && (
                    <span lang="bn" className="text-zinc-500 dark:text-zinc-400">
                      {p.nameBn}
                    </span>
                  )}
                  <span className="rounded bg-zinc-100 px-1 text-[10px] text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400">{SIDE_LABEL[p.side]}</span>
                </button>
                {custom && (
                  <button
                    type="button"
                    onClick={() => removeProgram(p.id)}
                    aria-label={`Remove ${p.name}`}
                    className="rounded-r-full border border-l-0 border-zinc-200 bg-white px-2 text-xs text-zinc-500 hover:text-rose-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 dark:border-zinc-700 dark:bg-zinc-900"
                  >
                    ×
                  </button>
                )}
              </span>
            );
          })}
        </div>
        <form
          className="mt-2 flex flex-wrap items-center gap-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            addProgram();
          }}
        >
          <label htmlFor={`${uid}-new`} className="sr-only">
            Another program
          </label>
          <input
            id={`${uid}-new`}
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Another program, e.g. Engagement"
            className={cn(inputBase, "w-56 text-xs")}
          />
          <label htmlFor={`${uid}-new-side`} className="sr-only">
            Held by
          </label>
          <select id={`${uid}-new-side`} value={newSide} onChange={(e) => setNewSide(e.target.value as Side)} className={cn(inputBase, "text-xs")}>
            {SIDES.map((s) => (
              <option key={s} value={s}>
                {SIDE_LABEL[s]}
              </option>
            ))}
          </select>
          <button
            type="submit"
            disabled={!newName.trim()}
            className="rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-zinc-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 focus-visible:ring-offset-2 disabled:opacity-40 dark:bg-zinc-100 dark:text-zinc-900"
          >
            Add
          </button>
        </form>
      </fieldset>

      {/* Gold and buffer */}
      <div className="mt-4 grid gap-3 @2xl:grid-cols-[1.4fr_1fr]">
        <fieldset className="rounded-2xl border border-amber-200 bg-gradient-to-br from-amber-50 via-yellow-50 to-white p-4 dark:border-amber-400/30 dark:from-amber-400/10 dark:via-yellow-300/5 dark:to-zinc-900">
          <legend className="sr-only">Gold</legend>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-xs font-semibold text-amber-900 dark:text-amber-200">
              Gold for the bride <span lang="bn" className="font-normal opacity-70">সোনার গয়না</span>
            </p>
            <p className="text-[11px] text-amber-900/70 dark:text-amber-200/70" role="status">
              {rateLine}
            </p>
          </div>
          <p style={SERIF} className="lining-nums mt-2 text-[1.9rem] leading-tight font-semibold text-amber-900 tabular-nums dark:text-amber-100">
            {plan.gold.bought ? formatBhori(plan.gold.bought.weight) : plan.gold.budget ? "…" : "No gold"}
          </p>
          <p className="text-xs text-amber-900/80 tabular-nums dark:text-amber-100/80">
            {plan.gold.bought
              ? `${plan.gold.bought.grams.toFixed(3)} g of ${PURITY_SHORT[purity]} for ${formatTaka(plan.gold.bought.total)} · ${formatTaka(plan.gold.bought.bhoriRate)} a bhori + ${making}% making`
              : plan.gold.budget
                ? `${formatTaka(plan.gold.budget)} set aside`
                : "Move the slider to set money aside for gold."}
          </p>
          <label htmlFor={`${uid}-gold`} className="mt-3 flex items-center justify-between text-xs font-medium text-amber-900 dark:text-amber-200">
            <span>Share of the budget</span>
            <span className="tabular-nums">
              {goldPercent}% · {formatTaka(plan.gold.budget)}
            </span>
          </label>
          <input
            id={`${uid}-gold`}
            type="range"
            min={0}
            max={60}
            step={1}
            value={goldPercent}
            onChange={(e) => setGoldPercent(Number(e.target.value))}
            className="mt-1 w-full accent-amber-600"
          />
          <div className="mt-2 flex flex-wrap items-end gap-3">
            <div role="radiogroup" aria-label="Gold purity" className="flex rounded-lg bg-white/70 p-1 dark:bg-zinc-950/60">
              {PURITIES.map((p) => (
                <button
                  key={p}
                  type="button"
                  role="radio"
                  aria-checked={purity === p}
                  aria-label={PURITY_LABEL[p]}
                  onClick={() => setPurity(p)}
                  className={cn(
                    "rounded-md px-2 py-0.5 text-[11px] font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500",
                    purity === p ? "bg-amber-500 text-white shadow-sm" : "text-amber-900/75 hover:text-amber-900 dark:text-amber-100/85 dark:hover:text-amber-50",
                  )}
                >
                  {PURITY_SHORT[p]}
                </button>
              ))}
            </div>
            <label className="flex items-center gap-1.5 text-[11px] font-medium text-amber-900 dark:text-amber-200">
              Making
              <input
                type="number"
                min={0}
                max={40}
                step={0.5}
                value={making}
                onChange={(e) => setMaking(Math.max(0, Math.min(40, Number(e.target.value) || 0)))}
                className="w-16 rounded-md border border-amber-200 bg-white px-1.5 py-0.5 text-xs tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 dark:border-amber-400/30 dark:bg-zinc-950"
              />
              %
            </label>
          </div>
          {making < 8 && (
            <p role="alert" className="mt-1.5 text-[11px] font-medium text-rose-700 dark:text-rose-300">
              BAJUS sets the making charge at 8% or more, so shops won&apos;t go lower.
            </p>
          )}
        </fieldset>

        <div className="flex flex-col gap-3 rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
          <div>
            <p className="text-xs font-semibold text-zinc-600 dark:text-zinc-400">Buffer for surprises</p>
            <div role="radiogroup" aria-label="Buffer for surprises" className="mt-1.5 flex rounded-lg bg-zinc-100 p-1 dark:bg-zinc-800">
              {[0, 5, 10].map((b) => (
                <button
                  key={b}
                  type="button"
                  role="radio"
                  aria-checked={bufferPercent === b}
                  onClick={() => setBufferPercent(b)}
                  className={cn(
                    "flex-1 rounded-md px-2 py-0.5 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500",
                    bufferPercent === b ? "bg-white text-zinc-900 shadow-sm dark:bg-zinc-950 dark:text-zinc-50" : "text-zinc-500",
                  )}
                >
                  {b}%
                </button>
              ))}
            </div>
            <p className="mt-1 text-[11px] text-zinc-500 tabular-nums dark:text-zinc-400">
              {formatTaka(plan.buffer)} kept back, with rounding and gold change
            </p>
          </div>
          <dl className="grid grid-cols-2 gap-2 text-xs">
            <div className="rounded-xl bg-rose-50 p-2.5 dark:bg-rose-400/10">
              <dt className="text-rose-900/70 dark:text-rose-100/70">
                Bride&apos;s side <span lang="bn">{SIDE_LABEL_BN.bride}</span>
              </dt>
              <dd style={SERIF} className="lining-nums text-lg font-semibold tabular-nums">
                {formatTaka(plan.sides.bride)}
              </dd>
            </div>
            <div className="rounded-xl bg-sky-50 p-2.5 dark:bg-sky-400/10">
              <dt className="text-sky-900/70 dark:text-sky-100/70">
                Groom&apos;s side <span lang="bn">{SIDE_LABEL_BN.groom}</span>
              </dt>
              <dd style={SERIF} className="lining-nums text-lg font-semibold tabular-nums">
                {formatTaka(plan.sides.groom)}
              </dd>
            </div>
            {plan.sides.both > 0 && (
              <div className="col-span-2 rounded-xl bg-zinc-100 p-2.5 dark:bg-zinc-800">
                <dt className="text-zinc-500">Shared by both</dt>
                <dd style={SERIF} className="lining-nums text-lg font-semibold tabular-nums">
                  {formatTaka(plan.sides.both)}
                </dd>
              </div>
            )}
          </dl>
        </div>
      </div>

      {/* Where the money goes */}
      {budget > 0 && (
        <div className="mt-4">
          <div className="flex h-3 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800" role="img" aria-label={segments.map((s) => `${s.label} ${formatTaka(s.amount)}`).join(", ")}>
            {segments.map((s) => (
              <span key={s.id} style={{ width: `${(s.amount / plan.total) * 100}%`, background: s.color }} className="h-full transition-[width] duration-500" />
            ))}
          </div>
          <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-zinc-600 dark:text-zinc-400">
            {segments.map((s) => (
              <li key={s.id} className="flex items-center gap-1.5 tabular-nums">
                <span aria-hidden="true" className="size-2 rounded-full" style={{ background: s.color }} />
                {s.label} {formatTaka(s.amount)} · {Math.round((s.amount / plan.total) * 100)}%
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* One card per program */}
      {chosen.length === 0 ? (
        <p className="mt-4 rounded-2xl border border-dashed border-zinc-300 p-6 text-center text-sm text-zinc-500 dark:border-zinc-700">Pick at least one program.</p>
      ) : (
        <div className="mt-4 grid gap-3 @2xl:grid-cols-2">
          {plan.programs.map((p, index) => {
            const t = p.program;
            const color = PROGRAM_COLORS[index % PROGRAM_COLORS.length];
            const sharePct = weightSum > 0 ? Math.round((t.weight / weightSum) * 100) : 0;
            return (
              <article key={t.id} aria-labelledby={`${uid}-${t.id}`} className="relative overflow-hidden rounded-2xl border border-zinc-200 bg-white p-4 pl-5 dark:border-zinc-800 dark:bg-zinc-900">
                <span aria-hidden="true" className="absolute inset-y-0 left-0 w-1" style={{ background: color }} />
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 id={`${uid}-${t.id}`} className="text-sm font-semibold">
                      {t.name}{" "}
                      {t.nameBn && (
                        <span lang="bn" className="font-normal text-zinc-500 dark:text-zinc-400">
                          {t.nameBn}
                        </span>
                      )}
                    </h3>
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                      {t.side === "both" ? "Both sides host" : `${SIDE_LABEL[t.side]} hosts`} · {formatTaka(p.total)}
                    </p>
                  </div>
                  <div className="text-right">
                    <p style={SERIF} className="lining-nums text-[1.9rem] leading-none font-semibold tabular-nums">
                      {p.guests}
                    </p>
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                      guests <span lang="bn">অতিথি</span>
                    </p>
                  </div>
                </div>
                {p.guests > 0 && (
                  <p className="mt-2 flex flex-wrap gap-1.5 text-[11px]">
                    <span className="rounded-full bg-zinc-100 px-2 py-0.5 dark:bg-zinc-800">
                      <b className="tabular-nums">{p.hostGuests}</b> {guestLabels(t.side, t.id).host}{" "}
                      <span lang="bn" className="text-zinc-500 dark:text-zinc-400">{guestLabels(t.side, t.id).hostBn}</span>
                    </span>
                    {p.visitorGuests > 0 && (
                      <span className="rounded-full bg-zinc-100 px-2 py-0.5 dark:bg-zinc-800">
                        + <b className="tabular-nums">{p.visitorGuests}</b> {guestLabels(t.side, t.id).visitor}{" "}
                        <span lang="bn" className="text-zinc-500 dark:text-zinc-400">{guestLabels(t.side, t.id).visitorBn}</span>
                      </span>
                    )}
                  </p>
                )}

                <label htmlFor={`${uid}-${t.id}-share`} className="mt-3 flex items-center justify-between text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
                  <span>Share of the program money</span>
                  <span className="tabular-nums">{sharePct}%</span>
                </label>
                <input
                  id={`${uid}-${t.id}-share`}
                  type="range"
                  min={1}
                  max={80}
                  value={t.weight}
                  onChange={(e) => setWeights((prev) => ({ ...prev, [key(t.id)]: Number(e.target.value) }))}
                  className="w-full accent-rose-600"
                />

                <div className="mt-2 rounded-xl bg-zinc-50 p-2.5 dark:bg-zinc-950">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <label htmlFor={`${uid}-${t.id}-plate`} className="font-medium">
                      Food a guest
                    </label>
                    <span className="flex items-center gap-1">
                      ৳
                      <input
                        id={`${uid}-${t.id}-plate`}
                        type="number"
                        min={50}
                        step={10}
                        value={t.perGuest}
                        onChange={(e) => setPerGuest((prev) => ({ ...prev, [key(t.id)]: Math.max(50, Number(e.target.value) || 50) }))}
                        className="w-20 rounded-md border border-zinc-200 bg-white px-1.5 py-0.5 text-right text-xs tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 dark:border-zinc-700 dark:bg-zinc-900"
                      />
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-zinc-500 dark:text-zinc-400">
                    {t.menu}
                    {t.menuBn && (
                      <>
                        {" · "}
                        <span lang="bn">{t.menuBn}</span>
                      </>
                    )}
                  </p>
                  <p className="mt-1 flex justify-between text-xs font-medium tabular-nums">
                    <span>
                      {p.guests} × {formatTaka(t.perGuest)}
                    </span>
                    <span>{formatTaka(p.food)}</span>
                  </p>
                </div>

                <ul className="mt-2 space-y-0.5">
                  {p.items.map((i) => (
                    <li key={i.id} className="flex items-center gap-2 text-xs">
                      <input
                        id={`${uid}-${t.id}-${i.id}`}
                        type="checkbox"
                        checked={!i.off}
                        onChange={(e) => setOff((prev) => ({ ...prev, [`${tradition}:${t.id}:${i.id}`]: !e.target.checked }))}
                        className="size-3.5 accent-rose-600"
                      />
                      <label htmlFor={`${uid}-${t.id}-${i.id}`} className={cn("min-w-0 flex-1", i.off && "text-zinc-400 line-through dark:text-zinc-600")}>
                        {i.name}{" "}
                        <span lang="bn" className="text-zinc-400 dark:text-zinc-500">
                          {i.nameBn}
                        </span>
                      </label>
                      <span className={cn("tabular-nums", i.off && "text-zinc-400 dark:text-zinc-600")}>{i.off ? "—" : formatTaka(i.amount)}</span>
                    </li>
                  ))}
                </ul>
                <p className="mt-2 flex justify-between border-t border-zinc-100 pt-2 text-xs font-semibold tabular-nums dark:border-zinc-800">
                  <span>Total</span>
                  <span>{formatTaka(p.total)}</span>
                </p>
                {p.warning && (
                  <p role="alert" className="mt-1.5 text-[11px] font-medium text-amber-700 dark:text-amber-300">
                    {p.warning}
                  </p>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* The estimate for the client */}
      <div className="mt-6 rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 style={SERIF} className="text-xl font-semibold">
            Estimated invoice
          </h3>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => void copyText()}
              className="rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-semibold transition hover:border-rose-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 dark:border-zinc-700"
            >
              {copied ? "Copied ✓" : "Copy as text"}
            </button>
            <button
              type="button"
              onClick={() => frameRef.current?.contentWindow?.print()}
              className="rounded-lg bg-rose-700 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-rose-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-zinc-900"
            >
              Print or save as PDF
            </button>
          </div>
        </div>
        <div className="mt-3 grid gap-2 @lg:grid-cols-2 @3xl:grid-cols-3">
          {[
            { id: "by", label: "Prepared by", value: preparedBy, set: setPreparedBy, placeholder: "Your name or business" },
            { id: "client", label: "Client", value: client, set: setClient, placeholder: "Who the estimate is for" },
            { id: "couple", label: "Couple", value: couple, set: setCouple, placeholder: "e.g. Nusrat & Arif" },
          ].map((f) => (
            <label key={f.id} className="text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
              {f.label}
              <input value={f.value} onChange={(e) => f.set(e.target.value)} placeholder={f.placeholder} className={cn(inputClass, "mt-0.5")} />
            </label>
          ))}
          <label className="text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
            Wedding date
            <input type="date" value={weddingDate} onChange={(e) => setWeddingDate(e.target.value)} className={cn(inputClass, "mt-0.5")} />
          </label>
          <label className="text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
            Estimate no.
            <input value={number} onChange={(e) => setEstimateNo(e.target.value)} className={cn(inputClass, "mt-0.5")} />
          </label>
          <p className="self-end pb-1.5 text-[11px] text-zinc-500 dark:text-zinc-400">
            {today ? `Dated ${dateLabel(today)}, valid until ${dateLabel(addDays(today, validDays))}.` : ""}
          </p>
        </div>
        <iframe
          ref={frameRef}
          title="Estimated invoice preview"
          srcDoc={html}
          onLoad={(e) => {
            const doc = e.currentTarget.contentDocument;
            if (!doc) return;
            const measure = () => setFrameHeight(doc.documentElement.scrollHeight + 2);
            measure();
            // Bangla and serif fonts can arrive after load and make the page taller.
            void doc.fonts?.ready.then(measure);
          }}
          style={{ height: frameHeight }}
          className="mt-3 w-full rounded-xl border border-zinc-200 bg-white dark:border-zinc-700"
        />
      </div>
    </section>
  );
}
