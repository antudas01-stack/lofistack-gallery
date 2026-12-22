"use client";

import { useEffect, useId, useMemo, useState, useSyncExternalStore } from "react";
import {
  clean,
  MESSAGE_LIMIT,
  MESSAGES,
  NAME_LIMIT,
  THEMES,
  wishToHash,
  WORDS,
  type Wish,
  type WishLanguage,
  type WishTheme,
} from "./new-year-wish-link";
import { NewYearWishScene, PALETTES, wishFont } from "./new-year-wish-scene";

export type { Wish, WishLanguage, WishTheme } from "./new-year-wish-link";
export { wishFromHash, wishToHash } from "./new-year-wish-link";
export { NewYearWishFromLink, NewYearWishScene } from "./new-year-wish-scene";

export interface NewYearWishProps {
  title?: string;
  defaultTo?: string;
  defaultFrom?: string;
  defaultLanguage?: WishLanguage;
  defaultTheme?: WishTheme;
  /** A ready message by index, or your own words. */
  defaultMessage?: number | string;
  /** The year that is about to begin. */
  year?: number;
  /** The page that shows a wish (it renders NewYearWishFromLink). */
  linkBase?: string;
  /** What the preview starts on. */
  defaultMoment?: "live" | "midnight";
  /** A still preview, without moving fireworks. */
  still?: boolean;
  onChange?: (wish: Wish) => void;
  className?: string;
}

function cn(...classes: Array<string | false | null | undefined>) {
  return classes.filter(Boolean).join(" ");
}

const THEME_NAME: Record<WishTheme, string> = { gold: "Gold", rose: "Rose", aqua: "Aqua" };
const focus = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500";
const field = `w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-base ${focus} dark:border-zinc-700 dark:bg-zinc-950`;
const muted = "text-zinc-500 dark:text-zinc-400";
const noop = () => () => {};

function Choice<T extends string>({ label, options, value, onChange }: { label: string; options: readonly (readonly [T, string])[]; value: T; onChange: (v: T) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-lg bg-zinc-200/70 p-0.5 dark:bg-zinc-800">
      {options.map(([id, text]) => (
        <button key={id} type="button" role="radio" aria-checked={value === id} onClick={() => onChange(id)} className={cn("rounded-md px-3 py-1 text-xs font-medium transition", focus, value === id ? "bg-white shadow-sm dark:bg-zinc-950" : muted)}>
          {text}
        </button>
      ))}
    </div>
  );
}

export function NewYearWish({
  title = "New Year wish",
  defaultTo = "",
  defaultFrom = "",
  defaultLanguage = "bn",
  defaultTheme = "gold",
  defaultMessage = 0,
  year = 2027,
  linkBase = "/wish",
  defaultMoment = "live",
  still = false,
  onChange,
  className,
}: NewYearWishProps) {
  const uid = useId();
  const [to, setTo] = useState(defaultTo);
  const [from, setFrom] = useState(defaultFrom);
  const [language, setLanguage] = useState<WishLanguage>(defaultLanguage);
  const [theme, setTheme] = useState<WishTheme>(defaultTheme);
  /** Index of a ready message, or -1 for the sender's own words. */
  const [picked, setPicked] = useState(typeof defaultMessage === "number" ? defaultMessage : -1);
  const [own, setOwn] = useState(typeof defaultMessage === "string" ? defaultMessage : "");
  const [moment, setMoment] = useState(defaultMoment);
  const [note, setNote] = useState("");
  const canShare = useSyncExternalStore(noop, () => typeof navigator.share === "function", () => false);

  // An empty message of your own falls back to the first ready one.
  const message = picked >= 0 ? picked : own.trim() ? own : 0;
  const wish = useMemo<Wish>(() => ({ to, from, message, language, theme, year }), [to, from, message, language, theme, year]);
  const hash = wishToHash(wish);

  useEffect(() => {
    onChange?.(wish);
  }, [onChange, wish]);

  const fullLink = () => new URL(linkBase, window.location.href).href + hash;
  const say = (text: string) => {
    setNote(text);
    setTimeout(() => setNote(""), 2500);
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(fullLink());
      say("Link copied. Paste it in any chat.");
    } catch {
      say("Copying is blocked here. Open the wish and copy its address.");
    }
  };
  const whatsapp = () => window.open(`https://wa.me/?text=${encodeURIComponent(`${WORDS[language].share(to.trim())}\n${fullLink()}`)}`, "_blank", "noopener");
  const share = async () => {
    try {
      await navigator.share({ text: WORDS[language].share(to.trim()), url: fullLink() });
    } catch {
      // Closed without sharing.
    }
  };

  const second = `rounded-full border border-zinc-300 px-4 py-2 text-sm font-semibold transition hover:border-zinc-500 dark:border-zinc-700 dark:hover:border-zinc-500 ${focus}`;

  return (
    <section
      aria-labelledby={`${uid}-title`}
      className={cn("@container w-full rounded-3xl border border-zinc-200 bg-zinc-50 p-4 text-zinc-900 shadow-sm sm:p-6 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100", className)}
    >
      <div className="grid gap-6 @xl:grid-cols-[minmax(0,1fr)_280px] @3xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex flex-col gap-4">
          <header>
            <h2 id={`${uid}-title`} style={{ fontFamily: wishFont("en") }} className="text-2xl leading-tight font-semibold">
              {title} {year}
            </h2>
            <p className={cn("mt-0.5 text-xs", muted)}>Write a name and send the link. It opens with their name in fireworks, and the real show starts at midnight.</p>
          </header>

          <div className="grid gap-3 @md:grid-cols-2">
            <label className="text-xs font-medium">
              Who is it for?
              <input value={to} placeholder={language === "bn" ? "যেমন: রেহানা" : "e.g. Rehana"} autoComplete="off" onChange={(e) => setTo(clean(e.target.value, NAME_LIMIT))} className={cn(field, "mt-1 font-normal")} />
            </label>
            <label className="text-xs font-medium">
              Your name
              <input value={from} placeholder={language === "bn" ? "যেমন: নাদিয়া" : "e.g. Nadia"} autoComplete="off" onChange={(e) => setFrom(clean(e.target.value, NAME_LIMIT))} className={cn(field, "mt-1 font-normal")} />
            </label>
          </div>

          <fieldset>
            <div className="mb-1.5 flex items-center justify-between gap-3">
              <legend className="float-left text-xs font-medium">Message</legend>
              <Choice
                label="Language"
                options={[
                  ["bn", "বাংলা"],
                  ["en", "English"],
                ]}
                value={language}
                onChange={setLanguage}
              />
            </div>
            <div className="grid gap-1.5">
              {MESSAGES[language].map((text, i) => (
                <label key={i} className={cn("flex cursor-pointer gap-2.5 rounded-xl border bg-white px-3 py-2 text-sm leading-relaxed transition has-focus-visible:ring-2 has-focus-visible:ring-indigo-500 dark:bg-zinc-900", picked === i ? "border-indigo-500" : "border-zinc-200 hover:border-zinc-300 dark:border-zinc-800 dark:hover:border-zinc-700")}>
                  <input type="radio" name={`${uid}-message`} checked={picked === i} onChange={() => setPicked(i)} className="mt-1 shrink-0 accent-indigo-600 focus:outline-none" />
                  <span lang={language}>{text}</span>
                </label>
              ))}
              <label className={cn("flex cursor-pointer gap-2.5 rounded-xl border bg-white px-3 py-2 text-sm has-focus-visible:ring-2 has-focus-visible:ring-indigo-500 dark:bg-zinc-900", picked === -1 ? "border-indigo-500" : "border-zinc-200 hover:border-zinc-300 dark:border-zinc-800 dark:hover:border-zinc-700")}>
                <input type="radio" name={`${uid}-message`} checked={picked === -1} onChange={() => setPicked(-1)} className="mt-1 shrink-0 accent-indigo-600 focus:outline-none" />
                <span>Write my own</span>
              </label>
              {picked === -1 && (
                <div>
                  <textarea value={own} rows={3} aria-label="Your message" placeholder={MESSAGES[language][0]} onChange={(e) => setOwn(clean(e.target.value, MESSAGE_LIMIT))} className={cn(field, "resize-none text-sm leading-relaxed")} />
                  <p className={cn("text-right text-[11px] tabular-nums", muted)}>
                    {Array.from(own).length}/{MESSAGE_LIMIT}
                  </p>
                </div>
              )}
            </div>
          </fieldset>

          <div role="radiogroup" aria-label="Sky" className="flex items-center gap-2">
            <span className="mr-1 text-xs font-medium">Sky</span>
            {THEMES.map((t) => (
              <button
                key={t}
                type="button"
                role="radio"
                aria-checked={theme === t}
                aria-label={THEME_NAME[t]}
                title={THEME_NAME[t]}
                onClick={() => setTheme(t)}
                style={{ background: `radial-gradient(circle at 50% 32%, ${PALETTES[t].accent} 0 14%, transparent 34%), linear-gradient(${PALETTES[t].sky.join(", ")})` }}
                className={cn("size-9 rounded-full border-2 transition focus-visible:ring-offset-2 dark:focus-visible:ring-offset-zinc-950", focus, theme === t ? "scale-110 border-indigo-500" : "border-transparent hover:scale-105")}
              />
            ))}
          </div>

          <div className="mt-auto">
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={copy} className={cn("rounded-full bg-indigo-600 px-5 py-2 text-sm font-semibold text-white transition hover:bg-indigo-700 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-zinc-950", focus)}>
                Copy link
              </button>
              <button type="button" onClick={whatsapp} className={second}>
                Send on WhatsApp
              </button>
              {canShare && (
                <button type="button" onClick={share} className={second}>
                  Share
                </button>
              )}
              <a href={`${linkBase}${hash}`} target="_blank" rel="noreferrer" className={second}>
                Open it
              </a>
            </div>
            <p role="status" className={cn("mt-2 min-h-4 text-xs", note ? "font-medium text-emerald-700 dark:text-emerald-300" : muted)}>
              {note || "The names and message travel inside the link. Nothing is saved."}
            </p>
          </div>
        </div>

        <div className="mx-auto w-full max-w-[340px]">
          <div className="h-[600px] overflow-hidden rounded-[2rem] shadow-xl ring-1 ring-black/10 dark:ring-white/10">
            <NewYearWishScene wish={wish} moment={moment} still={still} startOpen />
          </div>
          <div className="mt-3 flex justify-center">
            <Choice
              label="Preview"
              options={[
                ["live", "When it opens"],
                ["midnight", "At midnight"],
              ]}
              value={moment}
              onChange={setMoment}
            />
          </div>
        </div>
      </div>
    </section>
  );
}
