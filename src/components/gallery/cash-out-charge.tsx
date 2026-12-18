"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  bestQuotes,
  cashOutMessage,
  CHARGES_CHECKED_ON,
  formatAmount,
  formatTaka,
  parseAmount,
  PROVIDERS,
  quoteAll,
  toBanglaDigits,
  type CashOutMode,
  type CashOutQuote,
  type Provider,
  type ProviderId,
} from "./cash-out-charge-rates";

export type { CashOutMode, CashOutQuote, Provider, ProviderId } from "./cash-out-charge-rates";
export { PROVIDERS, quoteAll, sendFor, receiveFor } from "./cash-out-charge-rates";

export interface CashOutResult {
  mode: CashOutMode;
  /** The amount typed, or null while the box is empty or unreadable. */
  amount: number | null;
  quotes: CashOutQuote[];
  /** The provider(s) with the least to send, or the most in hand. */
  best: ProviderId[];
}

export interface CashOutCalculatorProps {
  title?: string;
  /** "receive": they should get this much in hand. "send": this is what I'm sending. */
  defaultMode?: CashOutMode;
  defaultAmount?: number;
  /** Charges to compare; defaults to bKash, Nagad, Rocket and Upay as published on 18 Dec 2026. */
  providers?: Provider[];
  /** How each provider is cashed out at first, by method id ("agent", "priyo", "atm", "app"…). */
  defaultMethods?: Partial<Record<ProviderId, string>>;
  quickAmounts?: number[];
  /** Language of the message copied to send with the money. */
  messageLanguage?: "bn" | "en";
  onChange?: (result: CashOutResult) => void;
  className?: string;
}

function cn(...classes: Array<string | false | null | undefined>) {
  return classes.filter(Boolean).join(" ");
}

const SERIF = { fontFamily: 'var(--inv-font-serif, "Cormorant Garamond"), Georgia, "Times New Roman", serif' } as const;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const dayLabel = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
};
const MAX_AMOUNT = 10_000_000;

const MODES: { id: CashOutMode; label: string; field: string; hint: string }[] = [
  { id: "receive", label: "They get in hand", field: "They should get in hand", hint: "হাতে পাবে" },
  { id: "send", label: "I'm sending", field: "I'm sending", hint: "পাঠাচ্ছি" },
];

export function CashOutCalculator({
  title = "Cash-out charge",
  defaultMode = "receive",
  defaultAmount = 5000,
  providers = PROVIDERS,
  defaultMethods = {},
  quickAmounts = [1000, 2000, 5000, 10_000, 20_000],
  messageLanguage = "bn",
  onChange,
  className,
}: CashOutCalculatorProps) {
  const uid = useId();
  const [mode, setMode] = useState<CashOutMode>(defaultMode);
  const [text, setText] = useState(defaultAmount ? formatAmount(defaultAmount) : "");
  const [methods, setMethods] = useState<Partial<Record<ProviderId, string>>>(defaultMethods);
  const [language, setLanguage] = useState<"bn" | "en">(messageLanguage);
  const [copied, setCopied] = useState<ProviderId | null>(null);
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const parsed = parseAmount(text);
  const tooBig = parsed !== null && parsed > MAX_AMOUNT;
  const amount = parsed !== null && parsed > 0 && !tooBig ? parsed : null;

  const quotes = useMemo(() => (amount === null ? [] : quoteAll(mode, amount, providers, methods)), [amount, mode, providers, methods]);
  const best = useMemo(() => bestQuotes(mode, quotes), [mode, quotes]);
  const bestIds = best.map((q) => q.provider.id);
  const worst = useMemo(() => {
    const usable = quotes.filter((q) => q.usable);
    if (usable.length < 2) return null;
    return usable.reduce((a, b) => (mode === "receive" ? (b.send > a.send ? b : a) : b.receive < a.receive ? b : a));
  }, [mode, quotes]);

  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);
  useEffect(() => {
    onChangeRef.current?.({ mode, amount, quotes, best: bestIds });
    // bestIds is derived from quotes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, amount, quotes]);

  useEffect(() => () => {
    if (copiedTimer.current) clearTimeout(copiedTimer.current);
  }, []);

  const current = MODES.find((m) => m.id === mode) ?? MODES[0];
  const lead = best[0];

  const summary = (() => {
    if (tooBig) return `Up to ${formatTaka(MAX_AMOUNT)} at a time.`;
    if (amount === null) return "Type an amount to compare.";
    if (!lead) return `Too small to cash out: wallets start at ${formatTaka(Math.min(...quotes.map((q) => q.method.minimum ?? 50)))}.`;
    const names = best.map((q) => q.provider.name).join(" or ");
    const gap = worst && !bestIds.includes(worst.provider.id) ? (mode === "receive" ? worst.send - lead.send : lead.receive - worst.receive) : 0;
    const tail = gap > 0 ? ` ${worst!.provider.name} ${mode === "receive" ? `needs ${formatTaka(gap)} more` : `gives ${formatTaka(gap)} less`}.` : "";
    const charge = best.length === 1 ? ` after the ${formatTaka(lead.charge)} charge` : "";
    return mode === "receive"
      ? `Cheapest: send ${formatTaka(lead.send)} on ${names} and they get ${formatTaka(lead.receive)}${charge}.${tail}`
      : `Most in hand: ${formatTaka(lead.receive)} on ${names}${charge}.${tail}`;
  })();

  async function copyMessage(q: CashOutQuote) {
    try {
      await navigator.clipboard.writeText(cashOutMessage(q, language));
      setCopied(q.provider.id);
      if (copiedTimer.current) clearTimeout(copiedTimer.current);
      copiedTimer.current = setTimeout(() => setCopied(null), 2000);
    } catch {
      setCopied(null);
    }
  }

  return (
    <section
      aria-labelledby={`${uid}-title`}
      className={cn(
        "@container relative w-full max-w-4xl overflow-hidden rounded-3xl border border-zinc-200 bg-zinc-50 p-4 text-zinc-900 shadow-xl shadow-emerald-900/5 sm:p-6 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100",
        className,
      )}
    >
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-emerald-400 to-transparent" />

      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id={`${uid}-title`} style={SERIF} className="text-2xl leading-tight font-semibold tracking-tight">
            {title} <span lang="bn" className="text-lg font-medium text-zinc-500 dark:text-zinc-400">· খরচসহ</span>
          </h2>
          <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">
            How much to send so they get the full amount after cashing out, on all four wallets.
          </p>
        </div>
        <div role="radiogroup" aria-label="What the amount is" className="flex rounded-lg bg-zinc-200/70 p-1 dark:bg-zinc-800">
          {MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              role="radio"
              aria-checked={mode === m.id}
              onClick={() => setMode(m.id)}
              className={cn(
                "rounded-md px-3 py-1 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500",
                mode === m.id ? "bg-white text-zinc-900 shadow-sm dark:bg-zinc-950 dark:text-zinc-50" : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100",
              )}
            >
              {m.label}
            </button>
          ))}
        </div>
      </header>

      {/* The amount */}
      <div className="mt-4 rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
        <label htmlFor={`${uid}-amount`} className="text-xs font-semibold text-zinc-600 dark:text-zinc-400">
          {current.field}
        </label>
        <div className="mt-1 flex items-baseline gap-2">
          <span aria-hidden="true" style={SERIF} className="text-3xl font-semibold text-emerald-700 dark:text-emerald-300">
            ৳
          </span>
          <input
            id={`${uid}-amount`}
            inputMode="numeric"
            autoComplete="off"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onBlur={() => {
              if (parsed !== null && !tooBig) setText(parsed ? formatAmount(parsed) : "");
            }}
            aria-invalid={tooBig || (text.trim() !== "" && parsed === null) || undefined}
            aria-describedby={`${uid}-amount-hint`}
            placeholder="0"
            style={SERIF}
            className="lining-nums w-full min-w-0 bg-transparent text-[2.6rem] leading-none font-semibold tabular-nums outline-none placeholder:text-zinc-300 dark:placeholder:text-zinc-700"
          />
        </div>
        <p id={`${uid}-amount-hint`} className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
          {text.trim() !== "" && parsed === null ? (
            <span className="text-rose-600 dark:text-rose-400">Type the amount in digits, like 5000 or ৫০০০.</span>
          ) : tooBig ? (
            <span className="text-rose-600 dark:text-rose-400">Up to {formatTaka(MAX_AMOUNT)} at a time.</span>
          ) : amount !== null ? (
            <span lang="bn">
              {toBanglaDigits(formatAmount(amount))} টাকা {current.hint}
            </span>
          ) : (
            "English or Bangla digits both work."
          )}
        </p>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {quickAmounts.map((q) => (
            <button
              key={q}
              type="button"
              onClick={() => setText(formatAmount(q))}
              aria-pressed={amount === q}
              className={cn(
                "rounded-full border px-3 py-1 text-xs font-medium tabular-nums transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500",
                amount === q
                  ? "border-emerald-500 bg-emerald-50 text-emerald-800 dark:border-emerald-400/60 dark:bg-emerald-400/10 dark:text-emerald-200"
                  : "border-zinc-200 text-zinc-600 hover:border-emerald-300 dark:border-zinc-700 dark:text-zinc-300",
              )}
            >
              {formatTaka(q)}
            </button>
          ))}
        </div>
      </div>

      {/* One card per wallet */}
      <div className="mt-4 grid gap-3 @lg:grid-cols-2 @4xl:grid-cols-4">
        {providers.map((provider) => {
          const q = quotes.find((x) => x.provider.id === provider.id);
          const method = provider.methods.find((m) => m.id === methods[provider.id]) ?? provider.methods[0];
          const isBest = !!q && bestIds.includes(provider.id);
          const main = q ? (mode === "receive" ? q.send : q.receive) : null;
          const gap = q && lead && !isBest && q.usable ? (mode === "receive" ? q.send - lead.send : lead.receive - q.receive) : 0;
          return (
            <article
              key={provider.id}
              aria-labelledby={`${uid}-${provider.id}`}
              className={cn(
                "relative flex flex-col overflow-hidden rounded-2xl border bg-white p-4 pt-5 transition dark:bg-zinc-900",
                isBest ? "border-emerald-400 shadow-md shadow-emerald-900/10 dark:border-emerald-400/60" : "border-zinc-200 dark:border-zinc-800",
              )}
            >
              <span aria-hidden="true" className="absolute inset-x-0 top-0 h-1" style={{ background: provider.color }} />
              <div className="flex items-start justify-between gap-2">
                <h3 id={`${uid}-${provider.id}`} className="text-sm font-semibold">
                  {provider.name}{" "}
                  <span lang="bn" className="font-normal text-zinc-500 dark:text-zinc-400">
                    {provider.nameBn}
                  </span>
                </h3>
                {isBest && (
                  <span className="shrink-0 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 dark:bg-emerald-400/15 dark:text-emerald-200">
                    {mode === "receive" ? "Cheapest" : "Most in hand"}
                  </span>
                )}
              </div>

              <label className="mt-2 block text-[11px] text-zinc-500 dark:text-zinc-400" htmlFor={`${uid}-${provider.id}-method`}>
                Cash out at
              </label>
              <select
                id={`${uid}-${provider.id}-method`}
                value={method.id}
                onChange={(e) => setMethods((prev) => ({ ...prev, [provider.id]: e.target.value }))}
                className="mt-0.5 w-full rounded-lg border border-zinc-200 bg-zinc-50 px-2 py-1.5 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 dark:border-zinc-700 dark:bg-zinc-950"
              >
                {provider.methods.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label} · ৳{formatAmount(m.perThousand)}
                  </option>
                ))}
              </select>

              <p className="mt-1 text-[11px] text-zinc-500 tabular-nums dark:text-zinc-400">
                {formatTaka(method.perThousand)} charge per ৳1,000
              </p>

              <p className="mt-3 text-[11px] font-medium text-zinc-500 uppercase dark:text-zinc-400">{mode === "receive" ? "Send" : "They get"}</p>
              <p style={SERIF} className="lining-nums text-[1.9rem] leading-tight font-semibold tabular-nums">
                {main === null || !q || !q.usable ? "—" : formatTaka(main)}
              </p>
              {q?.usable && (
                <p className="text-[11px] text-zinc-500 tabular-nums dark:text-zinc-400">
                  {mode === "receive" ? `${formatTaka(q.receive)} in hand` : `of ${formatTaka(q.send)}`} · charge {formatTaka(q.charge)}
                  {q.spare >= 0.01 && <> · {formatTaka(q.spare)} stays in the wallet</>}
                </p>
              )}
              {gap > 0 && lead && (
                <p className="mt-1 text-[11px] font-medium text-rose-600 tabular-nums dark:text-rose-400">
                  {mode === "receive" ? `${formatTaka(gap)} more` : `${formatTaka(gap)} less`} than {lead.provider.name}
                </p>
              )}
              {method.note && <p className="mt-1 text-[11px] text-zinc-500 dark:text-zinc-400">{method.note}</p>}
              {q?.warnings.map((w) => (
                <p key={w} className="mt-1 text-[11px] font-medium text-amber-700 dark:text-amber-300">
                  {w}
                </p>
              ))}

              <button
                type="button"
                disabled={!q?.usable}
                onClick={() => q && void copyMessage(q)}
                aria-label={`Copy a message for ${provider.name}`}
                className="mt-auto pt-3 text-left text-xs font-semibold text-emerald-700 underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 disabled:cursor-not-allowed disabled:opacity-40 dark:text-emerald-300"
              >
                {copied === provider.id ? "Copied ✓" : "Copy message"}
              </button>
            </article>
          );
        })}
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-emerald-50 px-4 py-3 dark:bg-emerald-400/10">
        <p role="status" aria-live="polite" className="text-sm font-medium text-emerald-900 dark:text-emerald-100">
          {summary}
        </p>
        <div role="radiogroup" aria-label="Message language" className="flex items-center gap-1 text-xs">
          <span className="mr-1 text-emerald-900/70 dark:text-emerald-100/70">Message in</span>
          {(["bn", "en"] as const).map((l) => (
            <button
              key={l}
              type="button"
              role="radio"
              aria-checked={language === l}
              onClick={() => setLanguage(l)}
              lang={l === "bn" ? "bn" : undefined}
              className={cn(
                "rounded-md px-2 py-0.5 font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500",
                language === l ? "bg-white text-emerald-900 shadow-sm dark:bg-zinc-950 dark:text-emerald-100" : "text-emerald-900/70 hover:text-emerald-900 dark:text-emerald-100/70",
              )}
            >
              {l === "bn" ? "বাংলা" : "English"}
            </button>
          ))}
        </div>
      </div>

      <p className="mt-3 text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400">
        Charges from each wallet&apos;s own website, checked {dayLabel(CHARGES_CHECKED_ON)}:{" "}
        {providers.map((p, i) => (
          <span key={p.id}>
            {i > 0 && " · "}
            <a href={p.source} target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-zinc-800 dark:hover:text-zinc-200">
              {p.name}
            </a>
          </span>
        ))}
        . Only the cash-out charge is counted; sending can have its own fee.
      </p>
    </section>
  );
}
