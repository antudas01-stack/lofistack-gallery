/**
 * The words, link and countdown behind NewYearWish.
 *
 * A wish travels inside the link itself, after the "#". Browsers never send that part to the
 * server, so the names and the message are not stored or logged anywhere.
 */

export type WishLanguage = "bn" | "en";
export type WishTheme = "gold" | "rose" | "aqua";

export interface Wish {
  to: string;
  from: string;
  /** A ready message by its index in MESSAGES, or the sender's own words. */
  message: number | string;
  language: WishLanguage;
  theme: WishTheme;
  year: number;
}

export const NAME_LIMIT = 24;
export const MESSAGE_LIMIT = 160;
export const THEMES: WishTheme[] = ["gold", "rose", "aqua"];

export const MESSAGES: Record<WishLanguage, string[]> = {
  bn: [
    "নতুন বছর তোমার জীবনে আনুক হাসি, সুস্থতা আর অনেক ভালো খবর।",
    "পুরোনো সব ক্লান্তি এখানেই থাক। নতুন বছরটা তোমার হোক।",
    "যেখানেই থাকো, ভালো থেকো। নতুন বছরে দেখা হোক বারবার।",
  ],
  en: [
    "May the new year bring you good health, good news and plenty of reasons to smile.",
    "Leave the tired days behind. This new year is yours.",
    "Wherever you are, stay well. Let's meet more often this year.",
  ],
};

export const WORDS = {
  bn: {
    forYou: (name: string) => (name ? `${name}, তোমার জন্য` : "তোমার জন্য"),
    sealed: "একটা নতুন বছরের শুভেচ্ছা",
    open: "খুলে দেখো",
    until: "নতুন বছর আসতে বাকি",
    happy: "শুভ নববর্ষ",
    units: ["দিন", "ঘণ্টা", "মিনিট", "সেকেন্ড"],
    from: "শুভেচ্ছায়",
    replay: "আবার দেখো",
    share: (name: string) => `${name ? `${name}, ` : ""}তোমার জন্য একটা নতুন বছরের শুভেচ্ছা আছে। খুলে দেখো:`,
  },
  en: {
    forYou: (name: string) => (name ? `For ${name}` : "For you"),
    sealed: "A New Year wish",
    open: "Open it",
    until: "Until the new year",
    happy: "Happy New Year",
    units: ["days", "hours", "minutes", "seconds"],
    from: "With love,",
    replay: "Watch again",
    share: (name: string) => `${name ? `${name}, ` : ""}I have a New Year wish for you. Open it here:`,
  },
} as const;

/** Trims, joins line breaks and cuts to `limit` characters without splitting an emoji. */
export function clean(text: string, limit: number): string {
  return Array.from(text.replace(/\s+/g, " ").trimStart()).slice(0, limit).join("");
}

export function messageText(wish: Pick<Wish, "message" | "language">): string {
  if (typeof wish.message === "string") return wish.message;
  const list = MESSAGES[wish.language];
  return list[wish.message] ?? list[0];
}

const toBase64Url = (text: string) => {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

const fromBase64Url = (text: string) => {
  const binary = atob(text.replace(/-/g, "+").replace(/_/g, "/"));
  return new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(binary, (c) => c.charCodeAt(0)));
};

/** "#w=…" for the end of a link. Base64 keeps Bangla about half as long as %-encoding. */
export function wishToHash(wish: Wish): string {
  const message = typeof wish.message === "string" ? clean(wish.message, MESSAGE_LIMIT).trim() : wish.message;
  const data = [1, clean(wish.to, NAME_LIMIT).trim(), clean(wish.from, NAME_LIMIT).trim(), message, wish.language, wish.theme, wish.year];
  return `#w=${toBase64Url(JSON.stringify(data))}`;
}

/** Reads a link's hash. Null when it is missing, cut short or not a wish. */
export function wishFromHash(hash: string): Wish | null {
  const match = /[#&]w=([A-Za-z0-9_-]+)/.exec(hash);
  if (!match) return null;
  try {
    const data: unknown = JSON.parse(fromBase64Url(match[1]));
    if (!Array.isArray(data) || data[0] !== 1) return null;
    const [, to, from, message, language, theme, year] = data as unknown[];
    if (typeof to !== "string" || typeof from !== "string") return null;
    if (language !== "bn" && language !== "en") return null;
    const ready = typeof message === "number" && Number.isInteger(message) && message >= 0 && message < MESSAGES[language].length;
    if (!ready && typeof message !== "string") return null;
    return {
      to: clean(to, NAME_LIMIT),
      from: clean(from, NAME_LIMIT),
      message: typeof message === "string" ? clean(message, MESSAGE_LIMIT) : (message as number),
      language,
      theme: THEMES.includes(theme as WishTheme) ? (theme as WishTheme) : "gold",
      year: typeof year === "number" && Number.isInteger(year) && year > 2000 && year < 2200 ? year : 2027,
    };
  } catch {
    return null;
  }
}

export interface Countdown {
  /** Days, hours, minutes, seconds. */
  parts: [number, number, number, number];
  /** The new year has begun where the viewer is. */
  arrived: boolean;
}

/** Time left until 1 January of `year`, at midnight on the viewer's own clock. */
export function countdownTo(year: number, now: number): Countdown {
  const left = Math.max(0, Math.ceil((new Date(year, 0, 1).getTime() - now) / 1000));
  return {
    parts: [Math.floor(left / 86400), Math.floor(left / 3600) % 24, Math.floor(left / 60) % 60, left % 60],
    arrived: left === 0,
  };
}

const BANGLA = "০১২৩৪৫৬৭৮৯";
export const localDigits = (n: number | string, language: WishLanguage) =>
  language === "bn" ? String(n).replace(/\d/g, (d) => BANGLA[Number(d)]) : String(n);
