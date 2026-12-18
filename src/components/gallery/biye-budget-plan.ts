/**
 * Wedding budget engine for BiyeBudget: one total budget in, a whole Bangladeshi wedding out.
 * It sets money aside for the bride's gold (at today's BAJUS rate) and a buffer, shares the rest
 * between the programs, works out how many guests each program can feed, and splits what is
 * left over the usual items. No React, so the plan can be made anywhere.
 *
 * Programs and items follow how weddings are held in Bangladesh:
 * - Muslim: Biye (bride's side) and Bou-bhat / Walima, the reception (groom's side), with
 *   Gaye Holud, Akd / engagement and Mehendi night as extras.
 * - Hindu: Ashirbad, Gaye Holud, Rong khela (colour fest) and Biye on the bride's side, and
 *   Bou-bhat (with Phulshojja) on the groom's side, with Patipatra / Paka dekha, Aiburobhat,
 *   the groom's own Gaye Holud and Bashi biye to add. No beef on any Hindu menu.
 * Every program has guests from both families: at the bride's programs the groom's party
 * (barjatri) comes too, and at Bou-bhat the bride's family (konejatri).
 * Food costs a guest are example rates; change them to the caterer's.
 */
import { budgetWeight, bhoriRate, formatBhori, PURITY_LABEL, type BhoriWeight, type MetalRates, type Purity } from "./gold-price-bajus";

export type Tradition = "muslim" | "hindu";
export type Side = "bride" | "groom" | "both";

export interface ItemTemplate {
  id: string;
  name: string;
  nameBn: string;
  /** Share of the program's non-food money, relative to its other items. */
  weight: number;
}

export interface ProgramTemplate {
  id: string;
  name: string;
  nameBn: string;
  /** Which family holds it. */
  side: Side;
  /** Share of the program money, relative to the other programs picked. */
  weight: number;
  /** Part of this program's money that goes on food. */
  foodShare: number;
  /** Food cost a guest, in taka. */
  perGuest: number;
  /**
   * Part of the guests from the other family: the groom's side at a bride's-side program (the
   * barjatri at Biye), the bride's side at a groom's-side one (the konejatri at Bou-bhat).
   */
  visitors: number;
  menu: string;
  menuBn: string;
  items: ItemTemplate[];
  /** On by default for its tradition. */
  core?: boolean;
}

const item = (id: string, name: string, nameBn: string, weight: number): ItemTemplate => ({ id, name, nameBn, weight });

export const PROGRAMS: Record<Tradition, ProgramTemplate[]> = {
  muslim: [
    {
      id: "holud",
      name: "Gaye Holud",
      nameBn: "গায়ে হলুদ",
      side: "both",
      weight: 15,
      foodShare: 0.4,
      perGuest: 400,
      visitors: 0.5,
      menu: "Polao or biryani, roast, sweets",
      menuBn: "পোলাও বা বিরিয়ানি, রোস্ট, মিষ্টি",
      items: [
        item("stage", "Holud stage and decoration", "হলুদের মঞ্চ ও সাজসজ্জা", 30),
        item("dala", "Holud dala, kula and sweets", "হলুদের ডালা, কুলা ও মিষ্টি", 12),
        item("outfit", "Holud outfits", "হলুদের পোশাক", 15),
        item("makeup", "Makeup and mehendi", "সাজ ও মেহেদি", 10),
        item("sound", "Sound and DJ", "সাউন্ড ও ডিজে", 13),
        item("photo", "Photos and video", "ছবি ও ভিডিও", 20),
      ],
    },
    {
      id: "akd",
      name: "Akd / Engagement",
      nameBn: "আকদ / বাগদান",
      side: "bride",
      weight: 10,
      foodShare: 0.55,
      perGuest: 500,
      visitors: 0.4,
      menu: "Dinner for both families",
      menuBn: "দুই পরিবারের খাবার",
      items: [
        item("kazi", "Kazi and kabin registration", "কাজি ও কাবিন রেজিস্ট্রি", 15),
        item("tattwa", "Tattwa and gifts", "তত্ত্ব ও উপহার", 25),
        item("decor", "Decoration", "সাজসজ্জা", 25),
        item("photo", "Photos", "ছবি", 20),
        item("makeup", "Makeup", "সাজ", 15),
      ],
    },
    {
      id: "mehendi",
      name: "Mehendi night",
      nameBn: "মেহেদি সন্ধ্যা",
      side: "bride",
      weight: 8,
      foodShare: 0.35,
      perGuest: 300,
      visitors: 0.2,
      menu: "Snacks and dinner",
      menuBn: "নাশতা ও রাতের খাবার",
      items: [
        item("artist", "Mehendi artists", "মেহেদি শিল্পী", 25),
        item("decor", "Decoration", "সাজসজ্জা", 30),
        item("music", "Music and DJ", "গান ও ডিজে", 25),
        item("photo", "Photos", "ছবি", 20),
      ],
    },
    {
      id: "biye",
      name: "Biye",
      nameBn: "বিয়ে",
      side: "bride",
      weight: 45,
      foodShare: 0.5,
      perGuest: 600,
      visitors: 0.3,
      menu: "Kacchi biryani, borhani, jorda or firni, drinks",
      menuBn: "কাচ্চি বিরিয়ানি, বোরহানি, জর্দা/ফিরনি, পানীয়",
      core: true,
      items: [
        item("venue", "Community centre or venue", "কমিউনিটি সেন্টার / ভেন্যু", 30),
        item("decor", "Stage, gate and decoration", "মঞ্চ, গেট ও সাজসজ্জা", 20),
        item("light", "Lighting", "আলোকসজ্জা", 6),
        item("photo", "Photos and video", "ছবি ও ভিডিও", 14),
        item("outfit", "Bride's saree or lehenga", "কনের শাড়ি / লেহেঙ্গা", 12),
        item("makeup", "Bridal makeup", "কনের সাজ", 8),
        item("kazi", "Kazi and kabin registration", "কাজি ও কাবিন রেজিস্ট্রি", 3),
        item("cards", "Invitation cards", "দাওয়াত কার্ড", 3),
        item("welcome", "Welcoming the groom's party", "বরযাত্রী বরণ", 4),
      ],
    },
    {
      id: "boubhat",
      name: "Bou-bhat / Walima",
      nameBn: "বৌভাত / ওয়ালিমা",
      side: "groom",
      weight: 35,
      foodShare: 0.55,
      perGuest: 550,
      visitors: 0.2,
      menu: "Polao, roast, rezala, beef, doi and sweets",
      menuBn: "পোলাও, রোস্ট, রেজালা, গরুর মাংস, দই-মিষ্টি",
      core: true,
      items: [
        item("venue", "Venue", "ভেন্যু", 32),
        item("decor", "Stage and decoration", "মঞ্চ ও সাজসজ্জা", 22),
        item("photo", "Photos and video", "ছবি ও ভিডিও", 18),
        item("bride", "Bride's outfit and makeup", "কনের পোশাক ও সাজ", 14),
        item("groom", "Groom's sherwani", "বরের শেরওয়ানি", 8),
        item("cards", "Invitation cards", "দাওয়াত কার্ড", 3),
        item("car", "Cars and transport", "গাড়ি ও যাতায়াত", 3),
      ],
    },
  ],
  hindu: [
    {
      id: "patipatra",
      name: "Patipatra / Paka dekha",
      nameBn: "পাটিপত্র / পাকা দেখা",
      side: "bride",
      weight: 8,
      foodShare: 0.5,
      perGuest: 350,
      visitors: 0.4,
      menu: "Luchi, sweets and doi",
      menuBn: "লুচি, মিষ্টি ও দই",
      items: [
        item("puja", "Purohit and patipatra puja", "পুরোহিত ও পাটিপত্রের পূজা", 30),
        item("gifts", "Sweets and gifts for the groom's family", "বরপক্ষের জন্য মিষ্টি ও উপহার", 40),
        item("decor", "Decoration", "সাজসজ্জা", 15),
        item("photo", "Photos", "ছবি", 15),
      ],
    },
    {
      id: "ashirbad",
      name: "Ashirbad",
      nameBn: "আশীর্বাদ",
      side: "bride",
      weight: 10,
      foodShare: 0.5,
      perGuest: 300,
      visitors: 0.3,
      menu: "Luchi, alur dom, sweets",
      menuBn: "লুচি, আলুর দম, মিষ্টি",
      core: true,
      items: [
        item("dala", "Ashirbad dala: dhan-durba, sweets", "আশীর্বাদের ডালা: ধান-দূর্বা, মিষ্টি", 25),
        item("gifts", "Gifts for the couple", "উপহার", 25),
        item("decor", "Decoration", "সাজসজ্জা", 25),
        item("photo", "Photos", "ছবি", 25),
      ],
    },
    {
      id: "aiburobhat",
      name: "Aiburobhat",
      nameBn: "আইবুড়ো ভাত",
      side: "bride",
      weight: 5,
      foodShare: 0.6,
      perGuest: 300,
      visitors: 0,
      menu: "Rice, five fries, fish head, payesh",
      menuBn: "ভাত, পাঁচ ভাজা, মাছের মুড়ো, পায়েস",
      items: [
        item("gifts", "Gifts for the bride", "কনের উপহার", 50),
        item("decor", "Decoration", "সাজসজ্জা", 25),
        item("photo", "Photos", "ছবি", 25),
      ],
    },
    {
      id: "holud",
      name: "Gaye Holud",
      nameBn: "গায়ে হলুদ",
      side: "bride",
      weight: 15,
      foodShare: 0.45,
      perGuest: 350,
      visitors: 0.1,
      menu: "Lunch and sweets",
      menuBn: "দুপুরের খাবার ও মিষ্টি",
      core: true,
      items: [
        item("stage", "Holud stage and decoration", "হলুদের মঞ্চ ও সাজসজ্জা", 30),
        item("dala", "Holud dala, turmeric, mehendi and sweets", "হলুদের ডালা, হলুদ, মেহেদি ও মিষ্টি", 15),
        item("outfit", "Holud outfits", "হলুদের পোশাক", 15),
        item("music", "Dhak, sound and DJ", "ঢাক, সাউন্ড ও ডিজে", 15),
        item("photo", "Photos and video", "ছবি ও ভিডিও", 25),
      ],
    },
    {
      id: "holud-groom",
      name: "Groom's Gaye Holud",
      nameBn: "বরের গায়ে হলুদ",
      side: "groom",
      weight: 10,
      foodShare: 0.45,
      perGuest: 350,
      visitors: 0.1,
      menu: "Lunch and sweets",
      menuBn: "দুপুরের খাবার ও মিষ্টি",
      items: [
        item("tattwa", "Holud and tattwa sent to the bride", "কনের বাড়িতে হলুদ ও তত্ত্ব", 35),
        item("decor", "Decoration", "সাজসজ্জা", 25),
        item("music", "Dhak, sound and DJ", "ঢাক, সাউন্ড ও ডিজে", 15),
        item("photo", "Photos and video", "ছবি ও ভিডিও", 25),
      ],
    },
    {
      id: "colour",
      name: "Rong khela (colour fest)",
      nameBn: "রং খেলা",
      side: "bride",
      weight: 8,
      foodShare: 0.35,
      perGuest: 250,
      visitors: 0.2,
      menu: "Snacks and sherbet",
      menuBn: "নাশতা ও শরবত",
      core: true,
      items: [
        item("colours", "Colours and abir", "রং ও আবির", 15),
        item("decor", "Decoration", "সাজসজ্জা", 25),
        item("music", "Dhol, music and DJ", "ঢোল, গান ও ডিজে", 30),
        item("photo", "Photos and video", "ছবি ও ভিডিও", 30),
      ],
    },
    {
      id: "biye",
      name: "Biye",
      nameBn: "বিয়ে",
      side: "bride",
      weight: 42,
      foodShare: 0.5,
      perGuest: 600,
      visitors: 0.3,
      menu: "Luchi, polao, fish, mutton, chutney, doi and sweets",
      menuBn: "লুচি, পোলাও, মাছ, খাসির মাংস, চাটনি, দই-মিষ্টি",
      core: true,
      items: [
        item("venue", "Venue, pandal and chhadnatala", "ভেন্যু, প্যান্ডেল ও ছাদনাতলা", 30),
        item("puja", "Purohit and puja items", "পুরোহিত ও পূজার সামগ্রী", 8),
        item("decor", "Decoration and lighting", "সাজসজ্জা ও আলো", 18),
        item("photo", "Photos and video", "ছবি ও ভিডিও", 14),
        item("outfit", "Benarasi, topor-mukut and shakha-pola", "বেনারসি, টোপর-মুকুট ও শাঁখা-পলা", 14),
        item("makeup", "Bridal makeup", "কনের সাজ", 8),
        item("cards", "Invitation cards", "নিমন্ত্রণ পত্র", 4),
        item("car", "Cars and transport", "গাড়ি ও যাতায়াত", 4),
        item("welcome", "Bor boron: welcoming the barjatri", "বরবরণ ও বরযাত্রী আপ্যায়ন", 4),
      ],
    },
    {
      id: "bashi",
      name: "Bashi biye",
      nameBn: "বাসি বিয়ে",
      side: "bride",
      weight: 4,
      foodShare: 0.6,
      perGuest: 250,
      visitors: 0.3,
      menu: "Breakfast for both families",
      menuBn: "দুই পরিবারের সকালের খাবার",
      items: [
        item("puja", "Kushandika and puja items", "কুশণ্ডিকা ও পূজার সামগ্রী", 50),
        item("photo", "Photos", "ছবি", 50),
      ],
    },
    {
      id: "boubhat",
      name: "Bou-bhat and Phulshojja",
      nameBn: "বৌভাত ও ফুলশয্যা",
      side: "groom",
      weight: 25,
      foodShare: 0.55,
      perGuest: 550,
      visitors: 0.2,
      menu: "Rice, fish, mutton, chutney, doi and sweets",
      menuBn: "ভাত, মাছ, খাসির মাংস, চাটনি, দই-মিষ্টি",
      core: true,
      items: [
        item("venue", "Venue", "ভেন্যু", 32),
        item("decor", "Stage and decoration", "মঞ্চ ও সাজসজ্জা", 22),
        item("photo", "Photos and video", "ছবি ও ভিডিও", 18),
        item("bride", "Bride's outfit and makeup", "কনের পোশাক ও সাজ", 14),
        item("groom", "Groom's dhuti-panjabi", "বরের ধুতি-পাঞ্জাবি", 7),
        item("phulshojja", "Phulshojja flowers", "ফুলশয্যার ফুল", 5),
        item("cards", "Invitation cards", "নিমন্ত্রণ পত্র", 3),
        item("car", "Cars and transport", "গাড়ি ও যাতায়াত", 4),
      ],
    },
  ],
};

export const TRADITION_LABEL: Record<Tradition, string> = { muslim: "Muslim", hindu: "Hindu" };
export const SIDE_LABEL: Record<Side, string> = { bride: "Bride's side", groom: "Groom's side", both: "Both sides" };
export const SIDE_LABEL_BN: Record<Side, string> = { bride: "কনেপক্ষ", groom: "বরপক্ষ", both: "দুই পক্ষ" };

/**
 * Who the guests are at a program held by `side`: the hosts and the family who comes to them.
 * The groom's party at Biye is the barjatri; the bride's family at Bou-bhat the konejatri.
 */
export function guestLabels(side: Side, programId = ""): { host: string; hostBn: string; visitor: string; visitorBn: string } {
  const bride = { label: "bride's side", bn: "কনেপক্ষ" };
  const groom = { label: "groom's side", bn: "বরপক্ষ" };
  if (side === "groom") {
    return programId === "boubhat"
      ? { host: groom.label, hostBn: groom.bn, visitor: "bride's family", visitorBn: "কনেযাত্রী" }
      : { host: groom.label, hostBn: groom.bn, visitor: bride.label, visitorBn: bride.bn };
  }
  if (side === "bride" && programId === "biye") return { host: bride.label, hostBn: bride.bn, visitor: "barjatri", visitorBn: "বরযাত্রী" };
  return { host: bride.label, hostBn: bride.bn, visitor: groom.label, visitorBn: groom.bn };
}

/** "112 bride's side + 48 barjatri". */
export function guestSplit(p: { guests: number; hostGuests: number; visitorGuests: number; program: { id: string; side: Side } }): string {
  const l = guestLabels(p.program.side, p.program.id);
  return p.visitorGuests > 0 ? `${p.hostGuests} ${l.host} + ${p.visitorGuests} ${l.visitor}` : `${p.hostGuests} ${l.host}`;
}

/** A program the user adds by name, with a plain item list. */
export function customProgram(name: string, side: Side, id = `custom-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`): ProgramTemplate {
  return {
    id,
    name,
    nameBn: "",
    side,
    weight: 10,
    foodShare: 0.5,
    perGuest: 400,
    visitors: side === "both" ? 0.5 : 0.2,
    menu: "Food for guests",
    menuBn: "অতিথি আপ্যায়ন",
    items: [
      item("venue", "Venue", "ভেন্যু", 35),
      item("decor", "Decoration", "সাজসজ্জা", 30),
      item("photo", "Photos", "ছবি", 20),
      item("other", "Other costs", "অন্যান্য খরচ", 15),
    ],
  };
}

export interface PlanInput {
  budget: number;
  /** The programs picked, in order (templates, possibly with weight or perGuest changed). */
  programs: ProgramTemplate[];
  /** Items switched off, keyed "programId:itemId". */
  off?: Record<string, boolean>;
  /** Part of the budget for the bride's gold, in percent. */
  goldPercent: number;
  goldPurity: Purity;
  makingPercent: number;
  /** Today's BAJUS rates; null while they load (the gold money is still set aside). */
  goldRates: MetalRates | null;
  /** Part of the budget kept back for surprises, in percent. */
  bufferPercent: number;
}

export interface PlanLine {
  id: string;
  name: string;
  nameBn: string;
  amount: number;
  off?: boolean;
}

export interface ProgramPlan {
  program: ProgramTemplate;
  /** Money given to this program. */
  budget: number;
  guests: number;
  /** Guests from the family holding it. */
  hostGuests: number;
  /** Guests from the other family (barjatri, or the bride's family at Bou-bhat). */
  visitorGuests: number;
  /** guests × perGuest. */
  food: number;
  items: PlanLine[];
  total: number;
  warning?: string;
}

export interface GoldPlan {
  /** Money set aside for gold. */
  budget: number;
  purity: Purity;
  makingPercent: number;
  /** null while the rate loads. */
  bought: {
    grams: number;
    weight: BhoriWeight;
    bhoriRate: number;
    metalValue: number;
    making: number;
    total: number;
    effectiveDate: string | null;
  } | null;
}

export interface BudgetPlan {
  budget: number;
  gold: GoldPlan;
  programs: ProgramPlan[];
  /** Kept back for surprises, plus what rounding and the gold left over. */
  buffer: number;
  /** Every taka of the budget: gold + programs + buffer. */
  total: number;
  guests: number;
  /** Program money by the family that holds each (gold and buffer not included). */
  sides: Record<Side, number>;
}

const floorTo = (n: number, step: number) => Math.max(0, Math.floor(n / step) * step);

export function planBudget(input: PlanInput): BudgetPlan {
  const budget = Math.max(0, Math.round(input.budget));
  const goldBudget = Math.round((budget * clampPercent(input.goldPercent)) / 100);
  const bufferTarget = Math.round((budget * clampPercent(input.bufferPercent)) / 100);
  const programMoney = Math.max(0, budget - goldBudget - bufferTarget);

  let bought: GoldPlan["bought"] = null;
  const gramRate = input.goldRates?.gold[input.goldPurity];
  if (gramRate && goldBudget > 0) {
    const fit = budgetWeight({ budget: goldBudget, gramRate, makingPercent: input.makingPercent });
    bought = {
      grams: fit.grams,
      weight: fit.weight,
      bhoriRate: bhoriRate(gramRate),
      metalValue: fit.quote.metalValue,
      making: fit.quote.making,
      total: fit.quote.total,
      effectiveDate: input.goldRates?.effectiveDate ?? null,
    };
  }
  const goldSpent = bought ? bought.total : goldBudget;

  const weightSum = input.programs.reduce((s, p) => s + Math.max(0, p.weight), 0);
  const sides: Record<Side, number> = { bride: 0, groom: 0, both: 0 };
  const programs = input.programs.map((program): ProgramPlan => {
    const share = weightSum > 0 ? (programMoney * Math.max(0, program.weight)) / weightSum : 0;
    const money = floorTo(share, 500);
    const perGuest = Math.max(1, Math.round(program.perGuest));
    const guests = floorTo((money * program.foodShare) / perGuest, 5);
    const food = guests * perGuest;
    const rest = money - food;
    const on = program.items.filter((i) => !input.off?.[`${program.id}:${i.id}`]);
    const onWeight = on.reduce((s, i) => s + i.weight, 0);
    const items = program.items.map((i): PlanLine => {
      const off = !!input.off?.[`${program.id}:${i.id}`];
      return { id: i.id, name: i.name, nameBn: i.nameBn, off, amount: off || !onWeight ? 0 : floorTo((rest * i.weight) / onWeight, 100) };
    });
    const total = food + items.reduce((s, i) => s + i.amount, 0);
    sides[program.side] += total;
    const warning =
      guests === 0
        ? "Not enough for any guests. Raise the budget, give this program a bigger share or drop one."
        : guests < 30
          ? "Very few guests. Consider a bigger share or fewer programs."
          : undefined;
    const visitorGuests = Math.round(guests * Math.min(0.9, Math.max(0, program.visitors)));
    return { program, budget: money, guests, hostGuests: guests - visitorGuests, visitorGuests, food, items, total, warning };
  });

  const programTotal = programs.reduce((s, p) => s + p.total, 0);
  const buffer = budget - goldSpent - programTotal;
  return {
    budget,
    gold: { budget: goldBudget, purity: input.goldPurity, makingPercent: input.makingPercent, bought },
    programs,
    buffer,
    total: goldSpent + programTotal + buffer,
    guests: programs.reduce((s, p) => s + p.guests, 0),
    sides,
  };
}

function clampPercent(n: number) {
  return Math.min(100, Math.max(0, Number.isFinite(n) ? n : 0));
}

// ---- Numbers and words ------------------------------------------------------------------

const wholeFormat = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
export const formatTaka = (n: number) => `৳${wholeFormat.format(Math.round(n))}`;
const BN_DIGITS = "০১২৩৪৫৬৭৮৯";
export const toBanglaDigits = (text: string) => text.replace(/[0-9]/g, (d) => BN_DIGITS[Number(d)]);
/** "5,00,000", "৫,০০,০০০", "5 lakh" → 500000. */
export function parseTaka(text: string): number | null {
  const t = text
    .replace(/[০-৯]/g, (d) => String(BN_DIGITS.indexOf(d)))
    .replace(/[,\s৳]|taka|tk/gi, "")
    .toLowerCase();
  const m = t.match(/^(\d+(?:\.\d+)?)(lakh|lac|crore|k)?$/);
  if (!m) return null;
  const unit = m[2] === "crore" ? 10_000_000 : m[2] === "lakh" || m[2] === "lac" ? 100_000 : m[2] === "k" ? 1000 : 1;
  return Math.round(Number(m[1]) * unit);
}

const ONES = "Zero One Two Three Four Five Six Seven Eight Nine Ten Eleven Twelve Thirteen Fourteen Fifteen Sixteen Seventeen Eighteen Nineteen".split(" ");
const TENS = "  Twenty Thirty Forty Fifty Sixty Seventy Eighty Ninety".split(" ");
function underThousand(n: number): string {
  const hundreds = Math.floor(n / 100);
  const rest = n % 100;
  const restWords = rest === 0 ? "" : rest < 20 ? ONES[rest] : TENS[Math.floor(rest / 10)] + (rest % 10 ? `-${ONES[rest % 10]}` : "");
  return [hundreds ? `${ONES[hundreds]} Hundred` : "", restWords].filter(Boolean).join(" ");
}
function words(n: number): string {
  const parts: string[] = [];
  const crore = Math.floor(n / 10_000_000);
  n %= 10_000_000;
  if (crore) parts.push(`${crore >= 1000 ? words(crore) : underThousand(crore)} Crore`);
  const lakh = Math.floor(n / 100_000);
  n %= 100_000;
  if (lakh) parts.push(`${underThousand(lakh)} Lakh`);
  const thousand = Math.floor(n / 1000);
  n %= 1000;
  if (thousand) parts.push(`${underThousand(thousand)} Thousand`);
  if (n) parts.push(underThousand(n));
  return parts.join(" ");
}
/** 500000 → "Taka Five Lakh Only", the way invoices write it. */
export function takaInWords(amount: number): string {
  const n = Math.max(0, Math.round(amount));
  return n === 0 ? "Taka Zero Only" : `Taka ${words(n)} Only`;
}

// ---- The estimate document ----------------------------------------------------------------

export interface EstimateDetails {
  tradition: Tradition;
  estimateNo: string;
  /** ISO date the estimate is made. */
  date: string | null;
  validDays: number;
  preparedBy?: string;
  client?: string;
  couple?: string;
  weddingDate?: string;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export function dateLabel(iso: string | null | undefined): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return "";
  const [y, m, d] = iso.split("-").map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}
export function addDays(iso: string, days: number): string {
  const t = new Date(`${iso}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + days);
  return t.toISOString().slice(0, 10);
}

export function goldLine(gold: GoldPlan): string {
  if (!gold.bought) return `Gold jewellery, ${PURITY_LABEL[gold.purity]} (rate loading)`;
  const g = gold.bought;
  return `Gold jewellery: ${formatBhori(g.weight)} of ${PURITY_LABEL[gold.purity]} gold (${g.grams.toFixed(3)} g) at ${formatTaka(g.bhoriRate)} a bhori${g.effectiveDate ? `, BAJUS rate of ${dateLabel(g.effectiveDate)}` : ""}, with ${gold.makingPercent}% making`;
}

/** The estimate as plain text, for WhatsApp or email. */
export function planToText(plan: BudgetPlan, d: EstimateDetails): string {
  const lines: string[] = [];
  lines.push(`WEDDING ESTIMATE ${d.estimateNo}${d.date ? ` · ${dateLabel(d.date)}` : ""}`);
  if (d.preparedBy) lines.push(`From: ${d.preparedBy}`);
  if (d.client) lines.push(`For: ${d.client}${d.couple ? ` (${d.couple})` : ""}`);
  else if (d.couple) lines.push(`For: ${d.couple}`);
  if (d.weddingDate) lines.push(`Wedding: ${dateLabel(d.weddingDate)}`);
  lines.push("");
  for (const p of plan.programs) {
    lines.push(`${p.program.name}${p.program.nameBn ? ` (${p.program.nameBn})` : ""} · held by the ${SIDE_LABEL[p.program.side].toLowerCase()} · ${p.guests} guests (${guestSplit(p)}) · ${formatTaka(p.total)}`);
    lines.push(`  Food: ${p.guests} × ${formatTaka(p.program.perGuest)} = ${formatTaka(p.food)}`);
    for (const i of p.items) if (!i.off && i.amount > 0) lines.push(`  ${i.name}: ${formatTaka(i.amount)}`);
  }
  lines.push("");
  lines.push(`${goldLine(plan.gold)}: ${formatTaka(plan.gold.bought?.total ?? plan.gold.budget)}`);
  lines.push(`Buffer for extra costs: ${formatTaka(plan.buffer)}`);
  lines.push(`TOTAL: ${formatTaka(plan.total)} (${takaInWords(plan.total)})`);
  if (plan.sides.bride || plan.sides.groom) {
    lines.push(`Programs by side: bride's ${formatTaka(plan.sides.bride)} · groom's ${formatTaka(plan.sides.groom)}${plan.sides.both ? ` · shared ${formatTaka(plan.sides.both)}` : ""}`);
  }
  if (d.date) lines.push(`Valid until ${dateLabel(addDays(d.date, d.validDays))}. Gold changes daily; it is bought at the day's BAJUS rate.`);
  return lines.join("\n");
}

/** Amount for the HTML estimate: the taka sign in a Bangla font, so it isn't drawn tiny. */
const money = (n: number) => `<span class="tk">৳</span>${wholeFormat.format(Math.round(n))}`;

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** The estimate as a printable A4 page (one self-contained HTML document). */
export function planToHtml(plan: BudgetPlan, d: EstimateDetails): string {
  const row = (label: string, labelBn: string, amount: number, note = "") =>
    `<tr><td>${esc(label)}${labelBn ? ` <span class="bn">${esc(labelBn)}</span>` : ""}${note ? `<div class="note">${esc(note)}</div>` : ""}</td><td class="num">${money(amount)}</td></tr>`;
  const programs = plan.programs
    .map((p) => {
      const head = `<tr class="prog"><th colspan="2">${esc(p.program.name)}${p.program.nameBn ? ` <span class="bn">${esc(p.program.nameBn)}</span>` : ""}<span class="tag">Held by the ${SIDE_LABEL[p.program.side].toLowerCase()} · ${p.guests} guests: ${esc(guestSplit(p))}</span></th></tr>`;
      const food = row(`Food: ${p.program.menu}`, "", p.food, `${p.guests} guests × ${formatTaka(p.program.perGuest)}`);
      const items = p.items.filter((i) => !i.off && i.amount > 0).map((i) => row(i.name, i.nameBn, i.amount)).join("");
      const sub = `<tr class="sub"><td>${esc(p.program.name)} total</td><td class="num">${money(p.total)}</td></tr>`;
      return head + food + items + sub;
    })
    .join("");
  const g = plan.gold.bought;
  const goldRow = `<tr class="prog"><th colspan="2">Gold <span class="bn">সোনার গয়না</span></th></tr>${row(
    g ? `${formatBhori(g.weight)} of ${PURITY_LABEL[plan.gold.purity]} gold (${g.grams.toFixed(3)} g)` : `${PURITY_LABEL[plan.gold.purity]} gold`,
    "",
    g ? g.total : plan.gold.budget,
    g ? `${formatTaka(g.bhoriRate)} a bhori${g.effectiveDate ? ` (BAJUS, ${dateLabel(g.effectiveDate)})` : ""} · gold ${formatTaka(g.metalValue)} + ${plan.gold.makingPercent}% making ${formatTaka(g.making)}` : "Bought at the day's BAJUS rate",
  )}`;
  const bufferRow = `<tr class="prog"><th colspan="2">Buffer <span class="bn">হঠাৎ খরচ</span></th></tr>${row("For extra guests and surprises", "", plan.buffer)}`;
  const valid = d.date ? dateLabel(addDays(d.date, d.validDays)) : "";
  const sides = [
    plan.sides.bride ? `Bride's side ${money(plan.sides.bride)}` : "",
    plan.sides.groom ? `Groom's side ${money(plan.sides.groom)}` : "",
    plan.sides.both ? `Shared ${money(plan.sides.both)}` : "",
  ].filter(Boolean);
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Wedding estimate ${esc(d.estimateNo)}</title><style>
@page{size:A4;margin:14mm}
*{box-sizing:border-box}
body{margin:0;padding:28px;font:13px/1.45 "Segoe UI",system-ui,-apple-system,"Noto Sans Bengali","Nirmala UI",sans-serif;color:#1f1b16;background:#fff}
.bn{font-family:"Noto Sans Bengali","Nirmala UI","Hind Siliguri",sans-serif;color:#7a6a55;font-weight:400}
header{display:flex;justify-content:space-between;align-items:flex-start;gap:24px;border-bottom:2px solid #b8860b;padding-bottom:14px}
h1{font:600 26px/1.1 "Cormorant Garamond",Georgia,serif;margin:0;color:#7a4b00;font-variant-numeric:lining-nums}
.muted{color:#6b6257}
.meta{text-align:right;font-size:12px;white-space:nowrap}
.tk{font-family:"Noto Sans Bengali","Hind Siliguri","Nirmala UI","Vrinda",sans-serif;font-size:1.12em;margin-right:1px}
.meta b{display:block;font-size:15px;letter-spacing:.08em;color:#7a4b00}
.to{display:flex;flex-wrap:wrap;gap:6px 28px;margin:14px 0;font-size:12px}
.to span b{display:block;font-size:13px;color:#1f1b16}
table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}
td,th{padding:5px 8px;text-align:left;vertical-align:top;border-bottom:1px solid #eee5d8}
.num{text-align:right;white-space:nowrap}
tr.prog th{background:#fbf5ea;padding-top:9px;font-size:13px}
.tag{float:right;font-weight:500;font-size:11px;color:#7a6a55}
tr.sub td{font-weight:600;border-bottom:2px solid #e6d8c0}
.note{font-size:11px;color:#8a7f72}
.total{margin-top:14px;display:flex;justify-content:space-between;align-items:flex-end;gap:16px;border-top:2px solid #b8860b;padding-top:10px}
.total .big{font:600 28px/1 "Cormorant Garamond",Georgia,serif;color:#7a4b00;font-variant-numeric:lining-nums}
.words{font-size:12px;font-style:italic}
.terms{margin-top:16px;font-size:11px;color:#6b6257}
.sign{display:flex;justify-content:space-between;margin-top:46px;font-size:12px}
.sign div{border-top:1px solid #999;padding-top:4px;width:40%;text-align:center}
</style></head><body>
<header><div><h1>Wedding estimate <span class="bn">বিয়ের বাজেট</span></h1><div class="muted">${esc(d.preparedBy || "Budget plan")} · ${TRADITION_LABEL[d.tradition]} wedding</div></div>
<div class="meta"><b>ESTIMATE</b>No. ${esc(d.estimateNo)}${d.date ? `<br>Date: ${dateLabel(d.date)}` : ""}${valid ? `<br>Valid until: ${valid}` : ""}</div></header>
<div class="to">${d.client ? `<span class="muted">For<b>${esc(d.client)}</b></span>` : ""}${d.couple ? `<span class="muted">Couple<b>${esc(d.couple)}</b></span>` : ""}${d.weddingDate ? `<span class="muted">Wedding<b>${dateLabel(d.weddingDate)}</b></span>` : ""}<span class="muted">Guests, all programs<b>${plan.guests}</b></span></div>
<table><tbody>${programs}${goldRow}${bufferRow}</tbody></table>
<div class="total"><div><div class="muted">Total estimate</div><div class="words">${takaInWords(plan.total)}</div>${sides.length ? `<div class="note">Programs by host: ${sides.join(" · ")}</div>` : ""}</div><div class="big">${money(plan.total)}</div></div>
<div class="terms">This is an estimate from the client's total budget. Food is counted per guest at the rates shown; the final bill follows the real guest count. Gold prices change almost daily: the gold is bought at the BAJUS rate on the day of purchase.${valid ? ` Prices hold until ${valid}.` : ""}</div>
<div class="sign"><div>Prepared by</div><div>Accepted by the client</div></div>
</body></html>`;
}
