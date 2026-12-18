"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent, type ReactNode } from "react";
import {
  bhoriRate,
  bhoriToGrams,
  budgetWeight,
  buyQuote,
  formatBhori,
  gramsToBhori,
  isMetalRates,
  oldGoldQuote,
  PURITIES,
  PURITY_LABEL,
  SAVED_RATES,
  GRAMS_PER_BHORI,
  type BhoriWeight,
  type BuyQuote,
  type Metal,
  type MetalRates,
  type OldGoldQuote,
  type Purity,
} from "./gold-price-bajus";

export type GoldMode = "buy" | "budget" | "old";
export type OldGoldAction = "sell" | "exchange";
export type RateStatus = "loading" | "live" | "saved" | "fixed";

export interface GoldPriceResult {
  metal: Metal;
  mode: GoldMode;
  /** The rate in use: the BAJUS rate or, when entered, the shop's own rate. */
  rates: MetalRates | null;
  status: RateStatus;
  buy: (BuyQuote & { purity: Purity; bhoriRate: number }) | null;
  budget: { budget: number; purity: Purity; grams: number; weight: BhoriWeight; total: number } | null;
  old: (OldGoldQuote & { purity: Purity; action: OldGoldAction; grams: number; toPay: number | null }) | null;
}

export interface GoldPriceCalculatorProps {
  title?: string;
  /** Where to read today's rate (see /api/gold-price). null turns fetching off. */
  rateUrl?: string | null;
  /** Fixed rates: shown as they are, nothing is fetched. */
  rates?: MetalRates;
  /** How often to check the rate again while the page is open. */
  refreshMinutes?: number;
  defaultMetal?: Metal;
  defaultPurity?: Purity;
  defaultMode?: GoldMode;
  /** Starting weight in grams (1 bhori = 11.664). */
  defaultGrams?: number;
  makingPresets?: number[];
  defaultMaking?: number;
  /** Lowest making charge allowed by BAJUS, in percent. */
  minimumMaking?: number;
  /** VAT added on top, in percent. 0: the BAJUS rate already includes VAT. */
  vatPercent?: number;
  /** Cut when selling old jewellery back to the shop, in percent. */
  sellDeduction?: number;
  /** Cut when exchanging old jewellery for new, in percent. */
  exchangeDeduction?: number;
  defaultBudget?: number;
  showSilver?: boolean;
  /** Keep the last rate on this device, so it shows at once and changes can be compared. */
  rememberRates?: boolean;
  onChange?: (result: GoldPriceResult) => void;
  className?: string;
}

function cn(...classes: Array<string | false | null | undefined>) {
  return classes.filter(Boolean).join(" ");
}

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
const takaFormat = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
const taka = (n: number) => `৳${takaFormat.format(Math.round(n))}`;
const grams3 = (g: number) => `${g.toLocaleString("en-US", { minimumFractionDigits: 3, maximumFractionDigits: 3 })} g`;
const SERIF = { fontFamily: 'var(--inv-font-serif, "Cormorant Garamond"), Georgia, "Times New Roman", serif' } as const;
const STORE_KEY = "gold-price-calculator:rates";
const PURITY_SHORT: Record<Purity, string> = { "22k": "22K", "21k": "21K", "18k": "18K", traditional: "Traditional" };

const ONES = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" ");
const TENS = "  twenty thirty forty fifty sixty seventy eighty ninety".split(" ");

function underThousand(n: number): string {
  const hundreds = Math.floor(n / 100);
  const rest = n % 100;
  const restWords = rest === 0 ? "" : rest < 20 ? ONES[rest] : TENS[Math.floor(rest / 10)] + (rest % 10 ? `-${ONES[rest % 10]}` : "");
  return [hundreds ? `${ONES[hundreds]} hundred` : "", restWords].filter(Boolean).join(" ");
}

/** 284353 → "Two lakh eighty-four thousand three hundred fifty-three taka" (lakh and crore). */
export function takaInWords(amount: number): string {
  let n = Math.max(0, Math.round(amount));
  if (n === 0) return "Zero taka";
  const parts: string[] = [];
  const crore = Math.floor(n / 10_000_000);
  n %= 10_000_000;
  if (crore) parts.push(`${crore >= 1000 ? takaInWords(crore).replace(/ taka$/, "").toLowerCase() : underThousand(crore)} crore`);
  const lakh = Math.floor(n / 100_000);
  n %= 100_000;
  if (lakh) parts.push(`${underThousand(lakh)} lakh`);
  const thousand = Math.floor(n / 1000);
  n %= 1000;
  if (thousand) parts.push(`${underThousand(thousand)} thousand`);
  if (n) parts.push(underThousand(n));
  const text = `${parts.join(" ")} taka`;
  return text[0].toUpperCase() + text.slice(1);
}

const dayLabel = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" });

const daysBetween = (fromIso: string, toIso: string) =>
  Math.round((Date.parse(`${toIso}T00:00:00Z`) - Date.parse(`${fromIso}T00:00:00Z`)) / 86_400_000);

const sameRate = (a: MetalRates, b: MetalRates) =>
  PURITIES.every((p) => a.gold[p] === b.gold[p] && a.silver[p] === b.silver[p]);

interface Stored {
  current: MetalRates;
  previous?: MetalRates;
}

const storeListeners = new Set<() => void>();

function subscribeStore(listener: () => void) {
  storeListeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === STORE_KEY) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    storeListeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

const readStoreRaw = () => {
  try {
    return localStorage.getItem(STORE_KEY);
  } catch {
    return null;
  }
};
const readNothing = () => null;

function parseStore(raw: string | null): Stored | null {
  try {
    const parsed = JSON.parse(raw ?? "null");
    return parsed && isMetalRates(parsed.current) ? parsed : null;
  } catch {
    return null;
  }
}

/** Saves a fresh rate; the one before it is kept so a change can be shown. */
function writeStore(rates: MetalRates) {
  const stored = parseStore(readStoreRaw());
  const next: Stored =
    stored && !sameRate(stored.current, rates)
      ? { current: rates, previous: stored.current }
      : { current: rates, previous: stored?.previous };
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(next));
  } catch {
    // Private mode or full storage: the calculator still works, it just can't compare.
  }
  storeListeners.forEach((listener) => listener());
}

// Today's date, read on the client only, so the server and the browser render the same.
function subscribeDay(listener: () => void) {
  const timer = setInterval(listener, 60_000);
  return () => clearInterval(timer);
}
const readToday = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

// ---------------------------------------------------------------------------------------
// Fields

function useDraft(value: number, format: (n: number) => string) {
  const [draft, setDraft] = useState<string | null>(null);
  return { shown: draft ?? format(value), draft, setDraft };
}

const parseNumber = (raw: string) => {
  const n = Number(raw.replace(/[,\s৳]/g, ""));
  return raw.trim() !== "" && Number.isFinite(n) ? n : null;
};

const fieldBox =
  "flex h-11 items-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-3 shadow-sm transition focus-within:border-amber-500 focus-within:ring-4 focus-within:ring-amber-500/15 hover:border-zinc-400 dark:border-zinc-700 dark:bg-zinc-900 dark:hover:border-zinc-600";

function AmountField({
  label,
  value,
  onChange,
  max,
  step,
  prefix,
  suffix,
  hint,
  decimals = 0,
}: {
  label: string;
  value: number;
  onChange: (n: number) => void;
  max: number;
  step: number;
  prefix?: string;
  suffix?: string;
  hint?: ReactNode;
  decimals?: number;
}) {
  const id = useId();
  const format = (n: number) => n.toLocaleString("en-IN", { maximumFractionDigits: decimals });
  const { shown, draft, setDraft } = useDraft(value, format);
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    event.preventDefault();
    const next = clamp(value + (event.key === "ArrowUp" ? step : -step), 0, max);
    onChange(Number(next.toFixed(decimals)));
    setDraft(String(Number(next.toFixed(decimals))));
  };
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
          {label}
        </label>
        {hint && <span className="text-xs text-zinc-500 tabular-nums dark:text-zinc-400">{hint}</span>}
      </div>
      <div className={cn("mt-1.5", fieldBox)}>
        {prefix && (
          <span aria-hidden="true" className="text-sm font-medium text-zinc-500 dark:text-zinc-400">
            {prefix}
          </span>
        )}
        <input
          id={id}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          value={shown}
          onFocus={(event) => {
            setDraft(String(value));
            event.target.select();
          }}
          onChange={(event) => {
            setDraft(event.target.value);
            const n = parseNumber(event.target.value);
            if (n !== null && n >= 0 && n <= max) onChange(n);
          }}
          onBlur={() => {
            const n = draft === null ? null : parseNumber(draft);
            if (n !== null) onChange(clamp(n, 0, max));
            setDraft(null);
          }}
          onKeyDown={onKeyDown}
          className="h-full w-full min-w-0 bg-transparent text-base font-semibold text-zinc-900 tabular-nums outline-none dark:text-zinc-50"
        />
        {suffix && (
          <span aria-hidden="true" className="shrink-0 text-sm font-medium text-zinc-500 dark:text-zinc-400">
            {suffix}
          </span>
        )}
      </div>
    </div>
  );
}

const UNIT_PARTS = [
  { key: "bhori", label: "Bhori", bn: "ভরি", max: 999 },
  { key: "ana", label: "Ana", bn: "আনা", max: 15 },
  { key: "roti", label: "Roti", bn: "রতি", max: 5 },
  { key: "point", label: "Point", bn: "পয়েন্ট", max: 9 },
] as const;

function PartInput({
  part,
  value,
  onChange,
  describedBy,
}: {
  part: (typeof UNIT_PARTS)[number];
  value: number;
  onChange: (n: number) => void;
  describedBy: string;
}) {
  const id = useId();
  const { shown, setDraft } = useDraft(value, String);
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="flex items-baseline gap-1 text-xs font-medium text-zinc-600 dark:text-zinc-400">
        {part.label}
        <span lang="bn" className="text-[11px] text-zinc-400 dark:text-zinc-500">
          {part.bn}
        </span>
      </label>
      <div className={cn("mt-1", fieldBox, "px-2.5")}>
        <input
          id={id}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          aria-describedby={describedBy}
          value={shown}
          onFocus={(event) => {
            setDraft(String(value));
            event.target.select();
          }}
          onChange={(event) => {
            setDraft(event.target.value);
            const n = parseNumber(event.target.value);
            if (n !== null && n >= 0) onChange(Math.floor(Math.min(n, 9999)));
            else if (event.target.value.trim() === "") onChange(0);
          }}
          onBlur={() => setDraft(null)}
          onKeyDown={(event) => {
            if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
            event.preventDefault();
            const next = Math.max(0, value + (event.key === "ArrowUp" ? 1 : -1));
            onChange(next);
            setDraft(String(next));
          }}
          className="h-full w-full min-w-0 bg-transparent text-base font-semibold text-zinc-900 tabular-nums outline-none dark:text-zinc-50"
        />
      </div>
    </div>
  );
}

const QUICK_WEIGHTS = [
  { label: "2 ana", grams: bhoriToGrams({ ana: 2 }) },
  { label: "4 ana", grams: bhoriToGrams({ ana: 4 }) },
  { label: "8 ana", grams: bhoriToGrams({ ana: 8 }) },
  { label: "1 bhori", grams: bhoriToGrams({ bhori: 1 }) },
  { label: "2 bhori", grams: bhoriToGrams({ bhori: 2 }) },
  { label: "5 bhori", grams: bhoriToGrams({ bhori: 5 }) },
];

function WeightField({
  label,
  grams,
  onChange,
  unit,
  onUnit,
}: {
  label: string;
  grams: number;
  onChange: (grams: number) => void;
  unit: "bhori" | "gram";
  onUnit: (unit: "bhori" | "gram") => void;
}) {
  const uid = useId();
  const parts = gramsToBhori(grams);
  return (
    <fieldset className="min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <legend className="text-sm font-medium text-zinc-800 dark:text-zinc-200">{label}</legend>
        <div role="radiogroup" aria-label={`${label} unit`} className="flex rounded-lg bg-zinc-200/70 p-0.5 dark:bg-zinc-800">
          {(["bhori", "gram"] as const).map((u) => (
            <button
              key={u}
              type="button"
              role="radio"
              aria-checked={unit === u}
              onClick={() => onUnit(u)}
              className={cn(
                "rounded-md px-2.5 py-1 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500",
                unit === u
                  ? "bg-white text-zinc-900 shadow-sm dark:bg-zinc-950 dark:text-zinc-50"
                  : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100",
              )}
            >
              {u === "bhori" ? "Bhori · ana · roti" : "Grams"}
            </button>
          ))}
        </div>
      </div>
      {unit === "bhori" ? (
        <div className="mt-2 grid grid-cols-4 gap-2">
          {UNIT_PARTS.map((part) => (
            <PartInput
              key={part.key}
              part={part}
              value={parts[part.key]}
              describedBy={`${uid}-same`}
              onChange={(n) => onChange(bhoriToGrams({ ...parts, [part.key]: n }))}
            />
          ))}
        </div>
      ) : (
        <div className="mt-2">
          <AmountField label="Weight in grams" value={Number(grams.toFixed(3))} onChange={onChange} max={20000} step={1} decimals={3} suffix="g" />
        </div>
      )}
      <p id={`${uid}-same`} className="mt-1.5 text-xs text-zinc-500 tabular-nums dark:text-zinc-400">
        {unit === "bhori" ? `= ${grams3(grams)}` : `= ${formatBhori(parts)}`}
        <span className="text-zinc-400 dark:text-zinc-500"> · 1 bhori = 16 ana = 96 roti = {GRAMS_PER_BHORI} g</span>
      </p>
      <div className="mt-2 flex flex-wrap gap-1.5" aria-label="Common weights" role="group">
        {QUICK_WEIGHTS.map((w) => {
          const active = Math.abs(w.grams - grams) < 1e-6;
          return (
            <button
              key={w.label}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(w.grams)}
              className={cn(
                "rounded-full border px-2.5 py-1 text-xs font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 active:scale-95",
                active
                  ? "border-amber-500 bg-amber-50 text-amber-800 dark:border-amber-400 dark:bg-amber-400/10 dark:text-amber-200"
                  : "border-zinc-300 text-zinc-600 hover:border-amber-400 hover:text-amber-800 dark:border-zinc-700 dark:text-zinc-300 dark:hover:border-amber-400 dark:hover:text-amber-200",
              )}
            >
              {w.label}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

function ReceiptLine({ label, value, note, strong }: { label: ReactNode; value: ReactNode; note?: ReactNode; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1.5">
      <dt className={cn("text-sm", strong ? "font-medium text-zinc-900 dark:text-zinc-50" : "text-zinc-600 dark:text-zinc-400")}>
        {label}
        {note && <span className="block text-xs text-zinc-500 dark:text-zinc-500">{note}</span>}
      </dt>
      <dd className={cn("shrink-0 text-right tabular-nums", strong ? "font-semibold text-zinc-900 dark:text-zinc-50" : "text-zinc-800 dark:text-zinc-200")}>
        {value}
      </dd>
    </div>
  );
}

function BigTotal({ label, amount, sub }: { label: string; amount: number | null; sub?: ReactNode }) {
  return (
    <div className="mt-3 border-t border-dashed border-amber-300/80 pt-4 dark:border-amber-400/30">
      <p className="text-xs font-semibold tracking-[0.14em] text-amber-800 uppercase dark:text-amber-300">{label}</p>
      <p
        aria-live="polite"
        style={SERIF}
        className="lining-nums mt-1 bg-gradient-to-br from-amber-700 via-yellow-600 to-amber-800 bg-clip-text text-[2.6rem] leading-none font-semibold text-transparent tabular-nums dark:from-amber-200 dark:via-yellow-300 dark:to-amber-400"
      >
        {amount === null ? "—" : taka(amount)}
      </p>
      {amount !== null && <p className="mt-1.5 text-xs text-zinc-500 dark:text-zinc-400">{takaInWords(amount)}</p>}
      {sub}
    </div>
  );
}

// ---------------------------------------------------------------------------------------

export function GoldPriceCalculator({
  title = "Gold price calculator",
  rateUrl = "/api/gold-price",
  rates: fixedRates,
  refreshMinutes = 30,
  defaultMetal = "gold",
  defaultPurity = "22k",
  defaultMode = "buy",
  defaultGrams = GRAMS_PER_BHORI,
  makingPresets = [8, 10, 12, 15],
  defaultMaking = 8,
  minimumMaking = 8,
  vatPercent = 0,
  sellDeduction = 15,
  exchangeDeduction = 9,
  defaultBudget = 100_000,
  showSilver = true,
  rememberRates = true,
  onChange,
  className,
}: GoldPriceCalculatorProps) {
  const uid = useId();
  const [fetched, setFetched] = useState<MetalRates | null>(null);
  const [failed, setFailed] = useState(false);
  const [checking, setChecking] = useState(false);
  const [metal, setMetal] = useState<Metal>(defaultMetal);
  const [mode, setMode] = useState<GoldMode>(defaultMode);
  const [buyPurity, setBuyPurity] = useState<Purity>(defaultPurity);
  const [oldPurity, setOldPurity] = useState<Purity>(defaultPurity);
  const [unit, setUnit] = useState<"bhori" | "gram">("bhori");
  const [grams, setGrams] = useState(defaultGrams);
  const [oldGrams, setOldGrams] = useState(defaultGrams);
  const [making, setMaking] = useState(defaultMaking);
  const [customMaking, setCustomMaking] = useState(!makingPresets.includes(defaultMaking));
  const [stones, setStones] = useState(0);
  const [budget, setBudget] = useState(defaultBudget);
  const [action, setAction] = useState<OldGoldAction>("sell");
  const [shopRates, setShopRates] = useState<Partial<Record<`${Metal}:${Purity}`, number>>>({});
  const [editingShop, setEditingShop] = useState(false);
  const [copied, setCopied] = useState(false);
  const lastCheck = useRef(0);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const today = useSyncExternalStore(subscribeDay, readToday, readNothing);
  const storedRaw = useSyncExternalStore(subscribeStore, rememberRates ? readStoreRaw : readNothing, readNothing);
  const stored = useMemo(() => parseStore(storedRaw), [storedRaw]);
  const offline = !fixedRates && !rateUrl;

  // Rate in use: fixed, else the one just fetched, else the last one seen on this device,
  // else (fetching off or failed) the rate saved in the code.
  const rates = fixedRates ?? fetched ?? stored?.current ?? (offline || failed ? SAVED_RATES : null);
  const status: RateStatus = fixedRates
    ? "fixed"
    : fetched
      ? fetched.source !== "saved"
        ? "live"
        : "saved"
      : offline || failed
        ? "saved"
        : "loading";
  const previous = stored?.previous ?? null;
  const purity = mode === "old" ? oldPurity : buyPurity;
  const setPurity = mode === "old" ? setOldPurity : setBuyPurity;
  const metalName = metal === "gold" ? "gold" : "silver";

  const check = useCallback(async () => {
    if (fixedRates || !rateUrl) return;
    lastCheck.current = Date.now();
    setChecking(true);
    try {
      const response = await fetch(rateUrl, { cache: "no-store" });
      const data: unknown = await response.json();
      if (!response.ok || !isMetalRates(data)) throw new Error("Rate not available");
      setFetched(data);
      setFailed(false);
      if (rememberRates && data.source !== "saved") writeStore(data);
    } catch {
      // Keep whatever rate is showing and say it couldn't be checked.
      setFetched(null);
      setFailed(true);
    } finally {
      setChecking(false);
    }
  }, [fixedRates, rateUrl, rememberRates]);

  // Check BAJUS now, then every refreshMinutes, and when the tab comes back after a while.
  useEffect(() => {
    if (fixedRates || !rateUrl) return;
    const first = setTimeout(() => void check(), 0);
    const timer = setInterval(() => void check(), Math.max(1, refreshMinutes) * 60_000);
    const onVisible = () => {
      if (document.visibilityState === "visible" && Date.now() - lastCheck.current > 5 * 60_000) void check();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [check, fixedRates, rateUrl, refreshMinutes]);

  useEffect(() => () => {
    if (copyTimer.current) clearTimeout(copyTimer.current);
  }, []);

  const shopKey = (p: Purity) => `${metal}:${p}` as const;
  /** Gram rate in use for a purity: the shop's rate when entered, otherwise BAJUS. */
  const gramRateFor = useCallback(
    (p: Purity) => {
      const shop = shopRates[`${metal}:${p}`];
      if (shop) return shop / GRAMS_PER_BHORI;
      return rates ? rates[metal][p] : null;
    },
    [metal, rates, shopRates],
  );

  const buy = useMemo(() => {
    const rate = gramRateFor(buyPurity);
    return rate === null ? null : buyQuote({ grams, gramRate: rate, makingPercent: making, stones, vatPercent });
  }, [gramRateFor, buyPurity, grams, making, stones, vatPercent]);

  const budgetRows = useMemo(
    () =>
      PURITIES.map((p) => {
        const rate = gramRateFor(p);
        return { purity: p, result: rate === null ? null : budgetWeight({ budget, gramRate: rate, makingPercent: making, stones, vatPercent }) };
      }),
    [gramRateFor, budget, making, stones, vatPercent],
  );

  const old = useMemo(() => {
    const rate = gramRateFor(oldPurity);
    if (rate === null) return null;
    const quote = oldGoldQuote({ grams: oldGrams, gramRate: rate, deductionPercent: action === "sell" ? sellDeduction : exchangeDeduction });
    return { ...quote, toPay: action === "exchange" && buy ? buy.total - quote.payout : null };
  }, [gramRateFor, oldPurity, oldGrams, action, sellDeduction, exchangeDeduction, buy]);

  const result = useMemo<GoldPriceResult>(() => {
    const budgetPick = budgetRows.find((row) => row.purity === buyPurity)?.result;
    return {
      metal,
      mode,
      rates,
      status,
      buy: buy ? { ...buy, purity: buyPurity, bhoriRate: bhoriRate(gramRateFor(buyPurity) ?? 0) } : null,
      budget: budgetPick ? { budget, purity: buyPurity, grams: budgetPick.grams, weight: budgetPick.weight, total: budgetPick.quote.total } : null,
      old: old ? { ...old, purity: oldPurity, action, grams: oldGrams } : null,
    };
  }, [metal, mode, rates, status, buy, buyPurity, gramRateFor, budgetRows, budget, old, oldPurity, action, oldGrams]);

  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = onChange;
  });
  useEffect(() => {
    onChangeRef.current?.(result);
  }, [result]);

  const belowMinimum = making < minimumMaking;
  const shopRate = shopRates[shopKey(purity)];
  const effective = rates?.effectiveDate ?? null;
  const ageDays = effective && today ? daysBetween(effective, today) : null;
  // Prefer the source's own change since the previous BAJUS rate; else compare with the last
  // rate seen on this device.
  const sourceChange = rates && !fixedRates && !shopRate ? (rates.bhoriChange?.[metal]?.[purity] ?? null) : null;
  const seenChange =
    previous && rates && !fixedRates && !shopRate ? bhoriRate(rates[metal][purity]) - bhoriRate(previous[metal][purity]) : 0;
  const change = sourceChange ?? seenChange;
  const changeSince =
    sourceChange !== null
      ? "since the previous BAJUS rate"
      : `since the last rate you saw${previous?.effectiveDate ? ` (${dayLabel(previous.effectiveDate)})` : ""}`;

  const rateLine = (() => {
    if (shopRate) return `Using your shop's rate for ${PURITY_SHORT[purity]} ${metalName}: ${taka(shopRate)} a bhori.`;
    if (!rates) return "Checking today's BAJUS rate…";
    const when = effective ? `from ${dayLabel(effective)}` : "";
    if (status === "fixed") return `BAJUS rate ${when}.`;
    if (status === "loading") return `Checking today's BAJUS rate… last seen ${when}.`;
    if (status === "saved" && offline) return `Last saved BAJUS rate ${when}.`;
    if (status === "saved")
      return `Couldn't reach BAJUS just now. Showing the last known rate${effective ? `, ${dayLabel(effective)}` : ""}. Check with the shop before you buy.`;
    const age =
      ageDays === null ? "" : ageDays <= 0 ? " · changed today" : ageDays === 1 ? " · unchanged since yesterday" : ` · unchanged for ${ageDays} days`;
    const checked = fetched ? ` · checked ${new Date(fetched.checkedAt).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}` : "";
    const via = rates.source === "bajus.info" ? " · via bajus.info" : "";
    return `Today's BAJUS rate ${when}${via}${age}${checked}`;
  })();

  const copyText = (() => {
    if (!rates) return "";
    const head = `${PURITY_SHORT[purity]} ${metalName} · ${shopRate ? "shop's rate" : `BAJUS rate${effective ? ` from ${dayLabel(effective)}` : ""}`}: ${taka(bhoriRate(gramRateFor(purity) ?? 0))} a bhori`;
    if (mode === "buy" && buy)
      return [
        head,
        `Weight: ${formatBhori(gramsToBhori(grams))} (${grams3(grams)})`,
        `${metal === "gold" ? "Gold" : "Silver"} value: ${taka(buy.metalValue)}`,
        `Making charge ${making}%: ${taka(buy.making)}`,
        buy.stones ? `Stones and other: ${taka(buy.stones)}` : null,
        vatPercent ? `VAT ${vatPercent}%: ${taka(buy.vat)}` : "VAT: included in the rate",
        `Total: ${taka(buy.total)}`,
      ]
        .filter(Boolean)
        .join("\n");
    if (mode === "budget")
      return [
        `Budget ${taka(budget)} with ${making}% making charge${stones ? ` and ${taka(stones)} stones` : ""}:`,
        ...budgetRows.map((row) => (row.result ? `${PURITY_SHORT[row.purity]}: ${formatBhori(row.result.weight)} (${grams3(row.result.grams)})` : "")),
      ].join("\n");
    if (old)
      return [
        head,
        `Old ${metalName}: ${formatBhori(gramsToBhori(oldGrams))} (${grams3(oldGrams)})`,
        `Value today: ${taka(old.metalValue)}`,
        `${action === "sell" ? "Sell" : "Exchange"} deduction ${old.deductionPercent}%: −${taka(old.deduction)}`,
        `${action === "sell" ? "You get" : "Credit"}: ${taka(old.payout)}`,
        old.toPay !== null ? (old.toPay >= 0 ? `New jewellery ${taka(buy?.total ?? 0)} → you pay ${taka(old.toPay)}` : `Shop pays you ${taka(-old.toPay)}`) : null,
      ]
        .filter(Boolean)
        .join("\n");
    return "";
  })();

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(copyText);
      setCopied(true);
      if (copyTimer.current) clearTimeout(copyTimer.current);
      copyTimer.current = setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const tab = (selected: boolean) =>
    cn(
      "flex-1 rounded-lg px-3 py-2 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500",
      selected
        ? "bg-white text-zinc-900 shadow-sm ring-1 ring-amber-500/30 dark:bg-zinc-900 dark:text-zinc-50"
        : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100",
    );
  const chip = (selected: boolean) =>
    cn(
      "rounded-full border px-3 py-1.5 text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-2 active:scale-95 dark:focus-visible:ring-offset-zinc-950",
      selected
        ? "border-amber-600 bg-amber-600 text-white shadow-sm dark:border-amber-400 dark:bg-amber-400 dark:text-zinc-950"
        : "border-zinc-300 bg-white text-zinc-700 hover:border-amber-400 hover:text-amber-800 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:border-amber-400 dark:hover:text-amber-200",
    );

  const makingField = (
    <div>
      <p id={`${uid}-making`} className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
        Making charge <span className="font-normal text-zinc-500 dark:text-zinc-400">(মজুরি)</span>
      </p>
      <div role="radiogroup" aria-labelledby={`${uid}-making`} className="mt-2 flex flex-wrap gap-1.5">
        {makingPresets.map((m) => (
          <button
            key={m}
            type="button"
            role="radio"
            aria-checked={!customMaking && making === m}
            onClick={() => {
              setMaking(m);
              setCustomMaking(false);
            }}
            className={chip(!customMaking && making === m)}
          >
            {m}%{m === minimumMaking && <span className="ml-1 text-[11px] font-normal opacity-80">min</span>}
          </button>
        ))}
        <button type="button" role="radio" aria-checked={customMaking} onClick={() => setCustomMaking(true)} className={chip(customMaking)}>
          Other
        </button>
      </div>
      {customMaking && (
        <div className="mt-2.5">
          <AmountField label="Making charge" value={making} onChange={setMaking} max={60} step={0.5} decimals={1} suffix="%" />
        </div>
      )}
      <p role={belowMinimum ? "alert" : undefined} className={cn("mt-1.5 text-xs", belowMinimum ? "font-medium text-rose-600 dark:text-rose-400" : "text-zinc-500 dark:text-zinc-400")}>
        {belowMinimum
          ? `BAJUS sets the making charge at ${minimumMaking}% or more, so a shop won't go lower.`
          : `Depends on the design. BAJUS minimum is ${minimumMaking}%.`}
      </p>
    </div>
  );

  const loading = !rates;

  return (
    <section
      aria-labelledby={`${uid}-title`}
      className={cn(
        "@container relative w-full max-w-4xl overflow-hidden rounded-3xl border border-zinc-200 bg-zinc-50 p-4 text-zinc-900 shadow-xl shadow-amber-900/5 sm:p-6 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100",
        className,
      )}
    >
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-amber-400 to-transparent" />

      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id={`${uid}-title`} style={SERIF} className="lining-nums text-2xl leading-tight font-semibold tracking-tight">
            {title}
          </h2>
          <p role="status" className="mt-1 flex flex-wrap items-center gap-x-1.5 text-xs text-zinc-600 dark:text-zinc-400">
            <span
              aria-hidden="true"
              className={cn(
                "inline-block size-2 rounded-full",
                shopRate ? "bg-sky-500" : status === "live" ? "bg-emerald-500 motion-safe:animate-pulse" : status === "saved" ? "bg-amber-500" : status === "fixed" ? "bg-zinc-400" : "bg-zinc-300 motion-safe:animate-pulse",
              )}
            />
            <span>{rateLine}</span>
            {!fixedRates && rateUrl && !shopRate && (
              <button
                type="button"
                onClick={() => void check()}
                disabled={checking}
                className="rounded font-medium text-amber-700 underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 disabled:opacity-60 dark:text-amber-300"
              >
                {checking ? "Checking…" : "Check again"}
              </button>
            )}
          </p>
        </div>
        {showSilver && (
          <div role="radiogroup" aria-label="Metal" className="flex rounded-lg bg-zinc-200/70 p-1 dark:bg-zinc-800">
            {(["gold", "silver"] as const).map((m) => (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={metal === m}
                onClick={() => {
                  setMetal(m);
                  setEditingShop(false);
                }}
                className={cn(
                  "flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-semibold capitalize transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500",
                  metal === m ? "bg-white text-zinc-900 shadow-sm dark:bg-zinc-950 dark:text-zinc-50" : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100",
                )}
              >
                <span aria-hidden="true" className={cn("size-2.5 rounded-full", m === "gold" ? "bg-gradient-to-br from-yellow-300 to-amber-600" : "bg-gradient-to-br from-zinc-100 to-zinc-400")} />
                {m}
              </button>
            ))}
          </div>
        )}
      </header>

      {/* Today's rate for each purity; picking one sets the purity used below. */}
      <div role="radiogroup" aria-label={`${mode === "old" ? "Old jewellery" : "Jewellery"} purity`} className="mt-4 grid grid-cols-2 gap-2 @xl:grid-cols-4">
        {PURITIES.map((p) => {
          const rate = gramRateFor(p);
          const selected = purity === p;
          const own = !!shopRates[shopKey(p)];
          return (
            <button
              key={p}
              type="button"
              role="radio"
              aria-checked={selected}
              aria-label={rate === null ? PURITY_LABEL[p] : `${PURITY_LABEL[p]} ${metalName}: ${taka(bhoriRate(rate))} a bhori, ${taka(rate)} a gram${own ? ", your shop's rate" : ""}`}
              onClick={() => {
                setPurity(p);
                setEditingShop(false);
              }}
              className={cn(
                "relative rounded-2xl border p-3 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-2 active:scale-[0.98] dark:focus-visible:ring-offset-zinc-950",
                selected
                  ? metal === "gold"
                    ? "border-amber-400 bg-gradient-to-br from-amber-50 via-yellow-50 to-amber-100 shadow-md shadow-amber-900/10 dark:border-amber-400/60 dark:from-amber-400/15 dark:via-yellow-300/5 dark:to-amber-500/10"
                    : "border-zinc-400 bg-gradient-to-br from-white via-zinc-50 to-zinc-200 shadow-md dark:border-zinc-500 dark:from-zinc-700/40 dark:via-zinc-800/40 dark:to-zinc-700/30"
                  : "border-zinc-200 bg-white hover:border-amber-300 dark:border-zinc-800 dark:bg-zinc-900 dark:hover:border-amber-400/50",
              )}
            >
              <span className="flex items-center justify-between text-xs font-semibold text-zinc-600 dark:text-zinc-400">
                {PURITY_SHORT[p]}
                {own && <span className="rounded-full bg-sky-100 px-1.5 text-[10px] text-sky-800 dark:bg-sky-400/15 dark:text-sky-200">shop</span>}
              </span>
              {rate === null ? (
                <span aria-hidden="true" className="mt-2 block h-7 w-24 rounded-md bg-zinc-200 motion-safe:animate-pulse dark:bg-zinc-800" />
              ) : (
                <span style={SERIF} className="lining-nums mt-1 block text-[1.6rem] leading-tight font-semibold tabular-nums">
                  {taka(bhoriRate(rate))}
                </span>
              )}
              <span className="block text-[11px] text-zinc-500 tabular-nums dark:text-zinc-400">
                {rate === null ? "a bhori" : `a bhori · ${taka(rate)}/g`}
              </span>
            </button>
          );
        })}
      </div>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-500 dark:text-zinc-400">
        <span>
          {change !== 0 ? (
            <span className={change > 0 ? "font-medium text-rose-600 dark:text-rose-400" : "font-medium text-emerald-700 dark:text-emerald-400"}>
              {change > 0 ? "▲" : "▼"} {taka(Math.abs(change))} a bhori {changeSince}
            </span>
          ) : (
            "VAT is already in the BAJUS rate."
          )}
        </span>
        {rates &&
          (shopRate ? (
            <button
              type="button"
              onClick={() => setShopRates((all) => ({ ...all, [shopKey(purity)]: undefined }))}
              className="rounded font-medium text-amber-700 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 dark:text-amber-300"
            >
              Back to the BAJUS rate
            </button>
          ) : (
            <button
              type="button"
              aria-expanded={editingShop}
              onClick={() => setEditingShop((open) => !open)}
              className="rounded font-medium text-amber-700 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 dark:text-amber-300"
            >
              Shop quoting another rate?
            </button>
          ))}
      </div>
      {editingShop && rates && !shopRate && (
        <form
          className="mt-2 flex flex-wrap items-end gap-2 rounded-2xl border border-zinc-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900"
          onSubmit={(event) => {
            event.preventDefault();
            const input = new FormData(event.currentTarget).get("shop");
            const n = parseNumber(String(input ?? ""));
            if (n && n > 0) {
              setShopRates((all) => ({ ...all, [shopKey(purity)]: n }));
              setEditingShop(false);
            }
          }}
        >
          <label className="min-w-0 flex-1 text-sm font-medium text-zinc-800 dark:text-zinc-200">
            Shop&apos;s {PURITY_SHORT[purity]} {metalName} rate, a bhori
            <span className={cn("mt-1.5", fieldBox)}>
              <span aria-hidden="true" className="text-sm text-zinc-500">
                ৳
              </span>
              <input
                name="shop"
                inputMode="decimal"
                autoComplete="off"
                autoFocus
                defaultValue={takaFormat.format(bhoriRate(rates[metal][purity]))}
                className="h-full w-full min-w-0 bg-transparent text-base font-semibold tabular-nums outline-none"
              />
            </span>
          </label>
          <button type="submit" className="h-11 rounded-xl bg-amber-600 px-4 text-sm font-semibold text-white transition hover:bg-amber-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-2 dark:bg-amber-400 dark:text-zinc-950 dark:hover:bg-amber-300">
            Use this rate
          </button>
        </form>
      )}

      <div role="tablist" aria-label="What do you want to work out?" className="mt-5 flex gap-1 rounded-xl bg-zinc-200/70 p-1 dark:bg-zinc-800/80">
        {(
          [
            ["buy", "Buy jewellery"],
            ["budget", "My budget"],
            ["old", "Sell or exchange"],
          ] as const
        ).map(([m, label]) => (
          <button
            key={m}
            id={`${uid}-tab-${m}`}
            type="button"
            role="tab"
            aria-selected={mode === m}
            aria-controls={`${uid}-panel`}
            onClick={() => {
              setMode(m);
              setEditingShop(false);
            }}
            className={tab(mode === m)}
          >
            {label}
          </button>
        ))}
      </div>

      <div id={`${uid}-panel`} role="tabpanel" aria-labelledby={`${uid}-tab-${mode}`} className="mt-5 grid grid-cols-1 gap-6 @2xl:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)]">
        {/* Inputs */}
        <div className="flex min-w-0 flex-col gap-5">
          {mode === "buy" && (
            <>
              <WeightField label={`Weight of the ${metalName}`} grams={grams} onChange={setGrams} unit={unit} onUnit={setUnit} />
              {makingField}
              <AmountField label="Stones and other charges" value={stones} onChange={setStones} max={10_000_000} step={500} prefix="৳" hint="optional" />
            </>
          )}
          {mode === "budget" && (
            <>
              <div>
                <AmountField label="Your budget" value={budget} onChange={setBudget} max={100_000_000} step={5000} prefix="৳" hint={budget > 0 ? takaInWords(budget) : undefined} />
                <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label="Common budgets">
                  {[50_000, 100_000, 200_000, 500_000, 1_000_000].map((b) => (
                    <button key={b} type="button" aria-pressed={budget === b} onClick={() => setBudget(b)} className={chip(budget === b)}>
                      {b >= 100_000 ? `${b / 100_000} lakh` : `${b / 1000}k`}
                    </button>
                  ))}
                </div>
              </div>
              {makingField}
              <AmountField label="Stones and other charges" value={stones} onChange={setStones} max={10_000_000} step={500} prefix="৳" hint="paid from the budget" />
            </>
          )}
          {mode === "old" && (
            <>
              <div>
                <p id={`${uid}-action`} className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
                  Old jewellery from the same shop
                </p>
                <div role="radiogroup" aria-labelledby={`${uid}-action`} className="mt-2 flex flex-wrap gap-1.5">
                  <button type="button" role="radio" aria-checked={action === "sell"} onClick={() => setAction("sell")} className={chip(action === "sell")}>
                    Sell for cash <span className="opacity-75">−{sellDeduction}%</span>
                  </button>
                  <button type="button" role="radio" aria-checked={action === "exchange"} onClick={() => setAction("exchange")} className={chip(action === "exchange")}>
                    Exchange for new <span className="opacity-75">−{exchangeDeduction}%</span>
                  </button>
                </div>
                <p className="mt-1.5 text-xs text-zinc-500 dark:text-zinc-400">
                  BAJUS rule: valued on the {metalName} only, without making charge or stones, then {action === "sell" ? sellDeduction : exchangeDeduction}% is taken off.
                </p>
              </div>
              <WeightField label={`Weight of the old ${metalName}`} grams={oldGrams} onChange={setOldGrams} unit={unit} onUnit={setUnit} />
            </>
          )}
        </div>

        {/* Result */}
        <div className="min-w-0 rounded-2xl border border-amber-200/80 bg-gradient-to-b from-white to-amber-50/60 p-4 shadow-sm sm:p-5 dark:border-amber-400/20 dark:from-zinc-900 dark:to-amber-950/20">
          {mode === "buy" && (
            <>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                {PURITY_LABEL[buyPurity]} {metalName} · {formatBhori(gramsToBhori(grams))} · {grams3(grams)}
              </p>
              <dl className="mt-2 divide-y divide-zinc-200/70 dark:divide-zinc-800">
                <ReceiptLine
                  label={`${metal === "gold" ? "Gold" : "Silver"} value`}
                  note={buy ? `${taka(bhoriRate(gramRateFor(buyPurity) ?? 0))} a bhori` : undefined}
                  value={buy ? taka(buy.metalValue) : "—"}
                />
                <ReceiptLine label={`Making charge (${making}%)`} value={buy ? taka(buy.making) : "—"} />
                {stones > 0 && <ReceiptLine label="Stones and other" value={taka(stones)} />}
                <ReceiptLine
                  label={vatPercent ? `VAT (${vatPercent}%)` : "VAT"}
                  value={vatPercent ? (buy ? taka(buy.vat) : "—") : <span className="text-xs text-zinc-500 dark:text-zinc-400">in the rate</span>}
                />
              </dl>
              <BigTotal label="You pay" amount={buy ? buy.total : null} />
            </>
          )}

          {mode === "budget" && (
            <>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                With {taka(budget)}, {making}% making{stones ? ` and ${taka(stones)} for stones` : ""}, you can buy:
              </p>
              <table className="mt-2 w-full text-sm">
                <caption className="sr-only">Most {metalName} your budget buys, by purity</caption>
                <thead>
                  <tr className="text-left text-[11px] tracking-wide text-zinc-500 uppercase dark:text-zinc-400">
                    <th scope="col" className="py-1.5 font-semibold">Purity</th>
                    <th scope="col" className="py-1.5 font-semibold">Weight</th>
                    <th scope="col" className="py-1.5 text-right font-semibold">Costs</th>
                  </tr>
                </thead>
                <tbody>
                  {budgetRows.map(({ purity: p, result: r }) => (
                    <tr
                      key={p}
                      onClick={() => setBuyPurity(p)}
                      className={cn("cursor-pointer border-t border-zinc-200/70 dark:border-zinc-800", p === buyPurity && "bg-amber-100/60 dark:bg-amber-400/10")}
                    >
                      <th scope="row" className="py-2 pl-1 text-left font-semibold">
                        {PURITY_SHORT[p]}
                      </th>
                      <td className="py-2">
                        {r ? (
                          <>
                            <span className="font-medium">{formatBhori(r.weight)}</span>
                            <span className="block text-xs text-zinc-500 tabular-nums dark:text-zinc-400">{grams3(r.grams)}</span>
                          </>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="py-2 pr-1 text-right tabular-nums">{r ? taka(r.quote.total) : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {(() => {
                const pick = budgetRows.find((row) => row.purity === buyPurity)?.result;
                return (
                  <BigTotal
                    label={`${PURITY_SHORT[buyPurity]} ${metalName} for your budget`}
                    amount={pick ? pick.quote.total : null}
                    sub={
                      pick && (
                        <p className="mt-2 text-sm font-medium text-zinc-800 dark:text-zinc-200">
                          {formatBhori(pick.weight)} <span className="text-zinc-500 dark:text-zinc-400">· {grams3(pick.grams)} · {taka(budget - pick.quote.total)} left</span>
                        </p>
                      )
                    }
                  />
                );
              })()}
            </>
          )}

          {mode === "old" && (
            <>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Old {PURITY_LABEL[oldPurity]} {metalName} · {formatBhori(gramsToBhori(oldGrams))} · {grams3(oldGrams)}
              </p>
              <dl className="mt-2 divide-y divide-zinc-200/70 dark:divide-zinc-800">
                <ReceiptLine
                  label="Value at today's rate"
                  note={old ? `${taka(bhoriRate(gramRateFor(oldPurity) ?? 0))} a bhori` : undefined}
                  value={old ? taka(old.metalValue) : "—"}
                />
                <ReceiptLine label={`${action === "sell" ? "Sell" : "Exchange"} deduction (${action === "sell" ? sellDeduction : exchangeDeduction}%)`} value={old ? `−${taka(old.deduction)}` : "—"} />
                {action === "exchange" && buy && (
                  <ReceiptLine
                    label="New jewellery"
                    note={`${PURITY_SHORT[buyPurity]} · ${formatBhori(gramsToBhori(grams))} · ${making}% making (from Buy)`}
                    value={taka(buy.total)}
                  />
                )}
              </dl>
              {action === "sell" || !old || old.toPay === null ? (
                <BigTotal label="You get" amount={old ? old.payout : null} />
              ) : (
                <BigTotal
                  label={old.toPay >= 0 ? "You pay the difference" : "The shop pays you"}
                  amount={Math.abs(old.toPay)}
                  sub={<p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">Your old {metalName} counts for {taka(old.payout)}.</p>}
                />
              )}
            </>
          )}

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={copy}
              disabled={loading}
              className="rounded-xl border border-zinc-300 bg-white px-3.5 py-2 text-sm font-semibold text-zinc-800 transition hover:border-amber-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 active:scale-95 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
            >
              {copied ? "Copied" : "Copy"}
            </button>
            <span role="status" className="sr-only">
              {copied ? "Copied to the clipboard" : ""}
            </span>
            {rates?.pdf && !fixedRates && (
              <a
                href={rates.pdf}
                target="_blank"
                rel="noreferrer"
                className="rounded text-xs font-medium text-zinc-500 underline-offset-2 hover:text-amber-700 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 dark:text-zinc-400 dark:hover:text-amber-300"
              >
                BAJUS notice (PDF)
              </a>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
