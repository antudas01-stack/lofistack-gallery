/**
 * Gold price engine for GoldPriceCalculator: reads the official BAJUS rate page, converts
 * Bangladeshi jewellery weights, and works out prices. No React, so the server route and
 * the component share it.
 *
 * BAJUS (Bangladesh Jewellers Association) publishes one price per gram for each purity at
 * https://www.bajus.org/gold-price and changes it often, sometimes twice a day. The rate
 * already includes VAT. Rules from the BAJUS notice of 10 December 2026: making charge
 * depends on the design but is at least 8%, VAT may not be charged on top, and old
 * jewellery bought from the same shop loses 9% when exchanged or 15% when sold back,
 * counted on the gold value only (no making charge, no stones).
 */

export const BAJUS_URL = "https://www.bajus.org/gold-price";

export type Metal = "gold" | "silver";
export type Purity = "22k" | "21k" | "18k" | "traditional";
export const PURITIES: readonly Purity[] = ["22k", "21k", "18k", "traditional"];

export const PURITY_LABEL: Record<Purity, string> = {
  "22k": "22 karat",
  "21k": "21 karat",
  "18k": "18 karat",
  traditional: "Traditional",
};

/** Taka per gram for each purity. */
export type GramRates = Record<Purity, number>;

export interface MetalRates {
  gold: GramRates;
  silver: GramRates;
  /** Day the rate took effect (YYYY-MM-DD), read from the name of the BAJUS notice. */
  effectiveDate: string | null;
  /** Notice name, e.g. "11-Dec-2026 v2". Changes whenever BAJUS changes the rate. */
  notice: string | null;
  /** When the rate was read from BAJUS (ISO time). */
  checkedAt: string;
  /** "bajus" when read live; "saved" when it is the last rate known to this code. */
  source: "bajus" | "saved";
  /** Link to the BAJUS notice PDF, when found. */
  pdf: string | null;
}

/** The rate in force when this file was written (BAJUS notice 11 Dec 2026, version 2). */
export const SAVED_RATES: MetalRates = {
  gold: { "22k": 17730, "21k": 16930, "18k": 14545, traditional: 11850 },
  silver: { "22k": 275, "21k": 265, "18k": 225, traditional: 170 },
  effectiveDate: "2026-12-11",
  notice: "11-Dec-2026 v2",
  checkedAt: "2026-12-18T00:00:00.000Z",
  source: "saved",
  pdf: "https://www.bajus.org/storage/files/shares/Gold Price/11-Dec-2026 v2.pdf",
};

// ---------------------------------------------------------------------------------------
// Reading the BAJUS page

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

const decode = (text: string) =>
  text
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&quot;/g, '"');

/**
 * Pulls the gram rates out of the BAJUS gold price page. Each row of its tables reads
 * "22 KARAT Gold … 17,730 BDT/GRAM". Throws when any of the 8 prices is missing or out of
 * range, so a changed or broken page never produces a wrong price.
 */
export function parseBajusPage(html: string, checkedAt = new Date().toISOString()): MetalRates {
  const text = decode(html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " "))
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ");

  const rows = new Map<string, number>();
  const row = /\b(22|21|18)\s*KARAT\s+(Gold|Silver)\b|\bTRADITIONAL\s+(Gold|Silver)\b/gi;
  for (const match of text.matchAll(row)) {
    const purity: Purity = match[1] ? (`${match[1]}k` as Purity) : "traditional";
    const metal = (match[2] ?? match[3]).toLowerCase() as Metal;
    const after = text.slice(match.index! + match[0].length, match.index! + match[0].length + 160);
    const price = after.match(/([\d,]+(?:\.\d+)?)\s*BDT\s*\/\s*GRAM/i);
    const key = `${metal}:${purity}`;
    if (price && !rows.has(key)) rows.set(key, Number(price[1].replace(/,/g, "")));
  }

  const read = (metal: Metal): GramRates => {
    const out = {} as GramRates;
    for (const purity of PURITIES) {
      const value = rows.get(`${metal}:${purity}`);
      const [min, max] = metal === "gold" ? [1000, 200000] : [20, 5000];
      if (value === undefined || !Number.isFinite(value) || value < min || value > max) {
        throw new Error(`BAJUS page: no ${purity} ${metal} price`);
      }
      out[purity] = value;
    }
    return out;
  };
  const gold = read("gold");
  const silver = read("silver");
  if (!(gold["22k"] > gold["21k"] && gold["21k"] > gold["18k"] && gold["18k"] > gold.traditional)) {
    throw new Error("BAJUS page: gold prices out of order");
  }

  // The notice PDF is named after the day it took effect: ".../Gold Price/11-Dec-2026 v2.pdf".
  const pdfHref = html.match(/href="([^"]*Gold%20Price[^"]*\.pdf|[^"]*Gold Price[^"]*\.pdf)"/i)?.[1] ?? null;
  const fileName = pdfHref ? decodeURIComponent(pdfHref.split("/").pop() ?? "").replace(/\.pdf$/i, "") : null;
  const dateMatch = fileName?.match(/(\d{1,2})[-\s]([A-Za-z]{3})[A-Za-z]*[-\s](\d{4})/);
  let effectiveDate: string | null = null;
  if (dateMatch) {
    const month = MONTHS.indexOf(dateMatch[2].toLowerCase());
    if (month >= 0) {
      effectiveDate = `${dateMatch[3]}-${String(month + 1).padStart(2, "0")}-${dateMatch[1].padStart(2, "0")}`;
    }
  }

  return {
    gold,
    silver,
    effectiveDate,
    notice: fileName || null,
    checkedAt,
    source: "bajus",
    pdf: pdfHref ? pdfHref.replace(/ /g, "%20") : null,
  };
}

/** Fetches and reads the live BAJUS rate. Throws when the page can't be read. */
export async function fetchBajusRates(init?: RequestInit): Promise<MetalRates> {
  const response = await fetch(BAJUS_URL, {
    ...init,
    headers: { "User-Agent": "Mozilla/5.0 (compatible; GoldPriceCalculator/1.0)", Accept: "text/html" },
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error(`BAJUS answered ${response.status}`);
  return parseBajusPage(await response.text());
}

/** Checks that an object from the rate API has every price, so the UI can trust it. */
export function isMetalRates(value: unknown): value is MetalRates {
  if (!value || typeof value !== "object") return false;
  const rates = value as Partial<MetalRates>;
  const ok = (r: unknown) =>
    !!r && typeof r === "object" && PURITIES.every((p) => typeof (r as GramRates)[p] === "number" && (r as GramRates)[p] > 0);
  return ok(rates.gold) && ok(rates.silver) && typeof rates.checkedAt === "string";
}

// ---------------------------------------------------------------------------------------
// Weights: 1 bhori (ভরি, also vori or tola) = 11.664 g = 16 ana = 96 roti = 960 point

export const GRAMS_PER_BHORI = 11.664;
const POINTS_PER = { bhori: 960, ana: 60, roti: 10, point: 1 } as const;

export interface BhoriWeight {
  bhori: number;
  ana: number;
  roti: number;
  point: number;
}

export function bhoriToGrams(weight: Partial<BhoriWeight>): number {
  const points =
    (weight.bhori ?? 0) * POINTS_PER.bhori +
    (weight.ana ?? 0) * POINTS_PER.ana +
    (weight.roti ?? 0) * POINTS_PER.roti +
    (weight.point ?? 0);
  return (points * GRAMS_PER_BHORI) / POINTS_PER.bhori;
}

/** Splits grams into bhori, ana, roti and point (rounded down to whole points). */
export function gramsToBhori(grams: number): BhoriWeight {
  let points = Math.max(0, Math.floor((grams / GRAMS_PER_BHORI) * POINTS_PER.bhori + 1e-6));
  const bhori = Math.floor(points / POINTS_PER.bhori);
  points -= bhori * POINTS_PER.bhori;
  const ana = Math.floor(points / POINTS_PER.ana);
  points -= ana * POINTS_PER.ana;
  const roti = Math.floor(points / POINTS_PER.roti);
  points -= roti * POINTS_PER.roti;
  return { bhori, ana, roti, point: points };
}

/** "1 bhori 4 ana 2 roti", leaving out the zero parts. */
export function formatBhori(weight: BhoriWeight): string {
  const parts = (["bhori", "ana", "roti", "point"] as const)
    .filter((unit) => weight[unit] > 0)
    .map((unit) => `${weight[unit]} ${unit}`);
  return parts.length ? parts.join(" ") : "0 bhori";
}

/**
 * BAJUS announces the price per bhori as the gram price × 11.664, cut to whole taka
 * (17,730 a gram → ৳2,06,802 a bhori). Every price here starts from that figure, so one
 * bhori always costs exactly what the news says.
 */
export const bhoriRate = (gramRate: number) => Math.floor(gramRate * GRAMS_PER_BHORI + 1e-6);

/** Value of a weight of metal at a gram rate, in whole taka. */
export const metalValue = (grams: number, gramRate: number) =>
  Math.round((grams / GRAMS_PER_BHORI) * bhoriRate(gramRate));

// ---------------------------------------------------------------------------------------
// Prices

export interface BuyQuote {
  grams: number;
  metalValue: number;
  makingPercent: number;
  making: number;
  stones: number;
  /** VAT charged on top. 0 when the rate already includes it (the BAJUS rule). */
  vat: number;
  total: number;
}

export function buyQuote(input: {
  grams: number;
  gramRate: number;
  makingPercent: number;
  stones?: number;
  /** VAT to add on top, in percent. Leave 0: the BAJUS rate includes VAT. */
  vatPercent?: number;
}): BuyQuote {
  const value = metalValue(input.grams, input.gramRate);
  const making = Math.round((value * Math.max(0, input.makingPercent)) / 100);
  const stones = Math.max(0, Math.round(input.stones ?? 0));
  const vat = Math.round(((value + making) * Math.max(0, input.vatPercent ?? 0)) / 100);
  return {
    grams: input.grams,
    metalValue: value,
    makingPercent: input.makingPercent,
    making,
    stones,
    vat,
    total: value + making + stones + vat,
  };
}

/** The most metal a budget buys, with making charge and any stones paid from it. */
export function budgetWeight(input: {
  budget: number;
  gramRate: number;
  makingPercent: number;
  stones?: number;
  vatPercent?: number;
}): { grams: number; weight: BhoriWeight; quote: BuyQuote } {
  const spendable = Math.max(0, input.budget - Math.max(0, input.stones ?? 0));
  const perBhori =
    bhoriRate(input.gramRate) * (1 + Math.max(0, input.makingPercent) / 100) * (1 + Math.max(0, input.vatPercent ?? 0) / 100);
  let weight = gramsToBhori(perBhori > 0 ? (spendable / perBhori) * GRAMS_PER_BHORI : 0);
  let quote = buyQuote({ ...input, grams: bhoriToGrams(weight) });
  // Rounding each line can push the total a taka over: step down a point until it fits.
  while (quote.total > input.budget && bhoriToGrams(weight) > 0) {
    weight = gramsToBhori(bhoriToGrams(weight) - GRAMS_PER_BHORI / 960 + 1e-9);
    quote = buyQuote({ ...input, grams: bhoriToGrams(weight) });
  }
  return { grams: bhoriToGrams(weight), weight, quote };
}

export interface OldGoldQuote {
  metalValue: number;
  deductionPercent: number;
  deduction: number;
  /** What the shop pays (sell) or credits towards new jewellery (exchange). */
  payout: number;
}

/** Old jewellery from the same shop, valued on metal only, minus the BAJUS deduction. */
export function oldGoldQuote(input: { grams: number; gramRate: number; deductionPercent: number }): OldGoldQuote {
  const value = metalValue(input.grams, input.gramRate);
  const deduction = Math.round((value * Math.max(0, input.deductionPercent)) / 100);
  return { metalValue: value, deductionPercent: input.deductionPercent, deduction, payout: value - deduction };
}
