/**
 * Cash-out charges of Bangladesh's four big mobile wallets, and the sums behind "khoroch shoho":
 * sending enough that the other person gets the full amount in hand after cashing out.
 * No React, so it can be used anywhere.
 *
 * Charges as each provider publishes them on its own website, checked 18 December 2026:
 * - bKash (bkash.com/en/products-services/cashout): ৳18.50 per thousand at agents (app or
 *   *247#), ৳13.95 at your 2 Priyo Agents for up to ৳50,000 a month, ৳14.90 at BRAC Bank,
 *   City Bank and Q-Cash ATMs.
 * - Nagad (nagad.com.bd, Cash Out): ৳12.99 per thousand with the Regular app, ৳15.00 with
 *   the Islamic app or *167#.
 * - Rocket (dutchbanglabank.com/rocket/charges-and-fees.html): 1.67% at agents, 0.9% at DBBL
 *   ATMs and branches, VAT included. (Rocket's older FAQ page still says 1.8%.)
 * - Upay (upaybd.com/limits-and-charges): 1.199% at agents, discounted on up to ৳30,000 a
 *   month; 0.8% at UCB ATMs (৳500 to ৳30,000 a time).
 */

export type ProviderId = "bkash" | "nagad" | "rocket" | "upay";
export type CashOutMode = "receive" | "send";

export interface CashOutMethod {
  id: string;
  label: string;
  labelBn: string;
  /** How it reads in the English message: "from an agent". */
  via: string;
  /** Taka charged for every ৳1,000 cashed out. */
  perThousand: number;
  /** A condition the provider attaches to this rate. */
  note?: string;
  /** The rate covers cash-outs up to this much a month. */
  monthlyCap?: number;
  /** Smallest single cash-out allowed, when the provider sets one above the usual ৳50. */
  minimum?: number;
  /** Largest single cash-out allowed, when the provider publishes it. */
  maximum?: number;
}

export interface Provider {
  id: ProviderId;
  name: string;
  nameBn: string;
  /** Brand colour, for the strip on its card. */
  color: string;
  /** The first method is the default: cashing out at an ordinary agent. */
  methods: CashOutMethod[];
  /** The provider's own page the charges come from. */
  source: string;
}

export const CHARGES_CHECKED_ON = "2026-12-18";
/** All four wallets start cash-outs at ৳50. */
export const MIN_CASH_OUT = 50;

export const PROVIDERS: Provider[] = [
  {
    id: "bkash",
    name: "bKash",
    nameBn: "বিকাশ",
    color: "#e2136e",
    source: "https://www.bkash.com/en/products-services/cashout",
    methods: [
      { id: "agent", label: "Agent", labelBn: "এজেন্ট", via: "from an agent", perThousand: 18.5 },
      {
        id: "priyo",
        label: "Priyo Agent",
        labelBn: "প্রিয় এজেন্ট",
        via: "from your Priyo Agent",
        perThousand: 13.95,
        note: "At your 2 Priyo Agents, up to ৳50,000 a month",
        monthlyCap: 50_000,
      },
      { id: "atm", label: "ATM", labelBn: "এটিএম", via: "from an ATM", perThousand: 14.9, note: "BRAC Bank, City Bank and Q-Cash ATMs" },
    ],
  },
  {
    id: "nagad",
    name: "Nagad",
    nameBn: "নগদ",
    color: "#f05a28",
    source: "https://nagad.com.bd/en/services/?service=cash-out",
    methods: [
      { id: "app", label: "Agent, with the app", labelBn: "অ্যাপ দিয়ে এজেন্ট", via: "from an agent with the Nagad app", perThousand: 12.99 },
      { id: "ussd", label: "Agent, with *167#", labelBn: "*১৬৭# দিয়ে এজেন্ট", via: "from an agent with *167#", perThousand: 15, note: "Also the rate in the Islamic app" },
    ],
  },
  {
    id: "rocket",
    name: "Rocket",
    nameBn: "রকেট",
    color: "#8c3494",
    source: "https://www.dutchbanglabank.com/rocket/charges-and-fees.html",
    methods: [
      { id: "agent", label: "Agent", labelBn: "এজেন্ট", via: "from an agent", perThousand: 16.7 },
      { id: "atm", label: "DBBL ATM or branch", labelBn: "ডাচ্-বাংলা এটিএম বা শাখা", via: "from a DBBL ATM or branch", perThousand: 9 },
    ],
  },
  {
    id: "upay",
    name: "Upay",
    nameBn: "উপায়",
    color: "#1f5fbf",
    source: "https://www.upaybd.com/limits-and-charges",
    methods: [
      {
        id: "agent",
        label: "Agent",
        labelBn: "এজেন্ট",
        via: "from an agent",
        perThousand: 11.99,
        note: "Discounted rate on up to ৳30,000 a month",
        monthlyCap: 30_000,
        maximum: 30_000,
      },
      { id: "atm", label: "UCB ATM", labelBn: "ইউসিবি এটিএম", via: "from a UCB ATM", perThousand: 8, minimum: 500, maximum: 30_000 },
    ],
  },
];

const round2 = (n: number) => Math.round(n * 100) / 100;

/** The charge on cashing out `amount`, to the paisa. ৳5,000 at ৳18.50 per thousand → 92.5. */
export const chargeFor = (amount: number, perThousand: number) => Math.round((amount * perThousand) / 10) / 100;

export interface CashOutSum {
  /** What is sent to the person's wallet. */
  send: number;
  /** What they get in hand from the agent or ATM. */
  receive: number;
  charge: number;
  /** Left in their wallet after cashing out (because the send is in whole taka). */
  spare: number;
}

/** What to send so `receive` taka can be cashed out: the amount plus its charge, up to whole taka. */
export function sendFor(receive: number, perThousand: number): CashOutSum {
  const amount = Math.max(0, Math.round(receive));
  const charge = chargeFor(amount, perThousand);
  const send = Math.ceil(round2(amount + charge));
  return { send, receive: amount, charge, spare: round2(send - amount - charge) };
}

/** What can be cashed out of `send` taka: the most whole taka whose charge still fits. */
export function receiveFor(send: number, perThousand: number): CashOutSum {
  const total = Math.max(0, Math.round(send));
  const fits = (r: number) => round2(r + chargeFor(r, perThousand)) <= total;
  let receive = Math.floor(total / (1 + perThousand / 1000));
  while (receive > 0 && !fits(receive)) receive--;
  while (fits(receive + 1)) receive++;
  const charge = chargeFor(receive, perThousand);
  return { send: total, receive, charge, spare: round2(total - receive - charge) };
}

export interface CashOutQuote extends CashOutSum {
  provider: Provider;
  method: CashOutMethod;
  /** False when the amount is under the smallest cash-out allowed. */
  usable: boolean;
  /** Plain-English problems with this cash-out (too small, over a limit). */
  warnings: string[];
}

const wholeFormat = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
const paisaFormat = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** 5093 → "5,093"; 92.5 → "92.50" (paisa shown only when there are some). */
export const formatAmount = (n: number) => (Number.isInteger(round2(n)) ? wholeFormat : paisaFormat).format(n);
export const formatTaka = (n: number) => `৳${formatAmount(n)}`;

export function quote(mode: CashOutMode, amount: number, provider: Provider, methodId?: string): CashOutQuote {
  const method = provider.methods.find((m) => m.id === methodId) ?? provider.methods[0];
  const sum = mode === "receive" ? sendFor(amount, method.perThousand) : receiveFor(amount, method.perThousand);
  const warnings: string[] = [];
  const minimum = method.minimum ?? MIN_CASH_OUT;
  const usable = sum.receive >= minimum;
  if (sum.receive > 0 && !usable) warnings.push(`Cash-out starts at ${formatTaka(minimum)} here.`);
  if (method.maximum && sum.receive > method.maximum)
    warnings.push(`${provider.name} allows up to ${formatTaka(method.maximum)} a cash-out. Split it into parts.`);
  else if (method.monthlyCap && sum.receive > method.monthlyCap)
    warnings.push(`This rate covers ${formatTaka(method.monthlyCap)} a month in total.`);
  return { ...sum, provider, method, usable, warnings };
}

/** One quote per provider, in the order given. */
export function quoteAll(
  mode: CashOutMode,
  amount: number,
  providers: Provider[] = PROVIDERS,
  methods: Partial<Record<ProviderId, string>> = {},
): CashOutQuote[] {
  return providers.map((p) => quote(mode, amount, p, methods[p.id]));
}

/** The best quotes: least to send, or most in hand. Ties all win. */
export function bestQuotes(mode: CashOutMode, quotes: CashOutQuote[]): CashOutQuote[] {
  const usable = quotes.filter((q) => q.usable);
  if (!usable.length) return [];
  const score = (q: CashOutQuote) => (mode === "receive" ? -q.send : q.receive);
  const best = Math.max(...usable.map(score));
  return usable.filter((q) => score(q) === best);
}

const BN_DIGITS = "০১২৩৪৫৬৭৮৯";
/** "5,093" → "৫,০৯৩". */
export const toBanglaDigits = (text: string) => text.replace(/[0-9]/g, (d) => BN_DIGITS[Number(d)]);
/** Reads an amount typed with English or Bangla digits and commas: "৫,০০০" → 5000. */
export function parseAmount(text: string): number | null {
  const digits = text.replace(/[০-৯]/g, (d) => String(BN_DIGITS.indexOf(d))).replace(/[,\s৳]/g, "");
  if (!/^\d+(\.\d+)?$/.test(digits)) return null;
  return Math.round(Number(digits));
}

/** The message to send with the money, in Bangla or English. */
export function cashOutMessage(q: CashOutQuote, language: "bn" | "en"): string {
  if (language === "bn") {
    return toBanglaDigits(
      `${q.provider.nameBn}-এ খরচসহ ${formatAmount(q.send)} টাকা পাঠালাম। ${q.method.labelBn} থেকে ক্যাশ আউট করলে হাতে ${formatAmount(q.receive)} টাকা পাবে (চার্জ ${formatAmount(q.charge)} টাকা)।`,
    );
  }
  return `I've sent ${formatTaka(q.send)} on ${q.provider.name} with the cash-out charge. Cash out ${formatTaka(q.receive)} ${q.method.via}; the ${formatTaka(q.charge)} charge is already in it.`;
}
