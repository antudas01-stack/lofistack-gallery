"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { CashOutCalculator, type CashOutResult, type ProviderId } from "@/components/gallery/cash-out-charge";
import { Segmented } from "@/components/site/controls";
import { PlaygroundShell, StateTile } from "@/components/site/playground-shell";

const MODES = ["They get in hand", "I'm sending"] as const;
const WAYS = ["At an agent", "Cheapest way"] as const;
const LANGUAGES = ["বাংলা", "English"] as const;
const CHEAPEST_WAY: Partial<Record<ProviderId, string>> = { bkash: "priyo", nagad: "app", rocket: "atm", upay: "atm" };

const taka = (n: number) => `৳${new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(n)}`;

export function CashOutChargePlayground() {
  const [mode, setMode] = useState<(typeof MODES)[number]>("They get in hand");
  const [way, setWay] = useState<(typeof WAYS)[number]>("At an agent");
  const [language, setLanguage] = useState<(typeof LANGUAGES)[number]>("বাংলা");
  const [result, setResult] = useState<CashOutResult | null>(null);

  const line = (() => {
    if (!result || result.amount === null) return "onChange → no amount";
    const best = result.quotes.filter((q) => result.best.includes(q.provider.id));
    return `onChange → ${result.mode} ${taka(result.amount)} · best ${best.map((q) => `${q.provider.name} ${q.method.id} send ${taka(q.send)} get ${taka(q.receive)}`).join(", ")}`;
  })();

  return (
    <PlaygroundShell
      stage={
        <div className="flex w-full max-w-4xl min-w-0 flex-col gap-3">
          <CashOutCalculator
            key={`${mode}-${way}-${language}`}
            defaultMode={mode === "I'm sending" ? "send" : "receive"}
            defaultMethods={way === "Cheapest way" ? CHEAPEST_WAY : {}}
            messageLanguage={language === "English" ? "en" : "bn"}
            onChange={setResult}
          />
          <p className="truncate font-mono text-[11px] text-fg-muted">{line}</p>
        </div>
      }
      controls={
        <>
          <Segmented label="The amount is" options={MODES} value={mode} onChange={setMode} />
          <Segmented label="Cash out" options={WAYS} value={way} onChange={setWay} />
          <Segmented label="Message" options={LANGUAGES} value={language} onChange={setLanguage} />
          <p className="text-xs leading-relaxed text-fg-muted">
            Charges are the ones bKash, Nagad, Rocket and Upay publish on their own websites, checked 18 Dec 2026. The amount
            box takes English or Bangla digits.
          </p>
          <p className="text-xs leading-relaxed text-fg-muted">
            <span className="font-medium text-fg">Cheapest way</span> switches each wallet to its lowest rate: bKash Priyo Agent,
            the Nagad app, and the Rocket and Upay ATMs.
          </p>
        </>
      }
    />
  );
}

/** Renders the component at a fixed design width, scaled down, at its own height. */
function Mini({ width, scale, children }: { width: number; scale: number; children: ReactNode }) {
  const inner = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(600);
  useEffect(() => {
    const el = inner.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setHeight(el.offsetHeight));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return (
    <div className="overflow-hidden" style={{ width: width * scale, height: height * scale }}>
      <div ref={inner} className="origin-top-left" style={{ width, transform: `scale(${scale})` }}>
        {children}
      </div>
    </div>
  );
}

const TILE = { width: 900, scale: 0.5 };

export function CashOutChargeStates() {
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      <StateTile label="They should get ৳5,000: what to send on each wallet">
        <Mini {...TILE}>
          <CashOutCalculator />
        </Mini>
      </StateTile>
      <StateTile label="I'm sending ৳5,000: what they get in hand">
        <Mini {...TILE}>
          <CashOutCalculator defaultMode="send" />
        </Mini>
      </StateTile>
      <StateTile label="Cheapest way: Priyo Agent, app and ATMs">
        <Mini {...TILE}>
          <CashOutCalculator defaultMethods={CHEAPEST_WAY} defaultAmount={10000} />
        </Mini>
      </StateTile>
      <StateTile label="Over a limit: ৳40,000 in one go">
        <Mini {...TILE}>
          <CashOutCalculator defaultAmount={40000} />
        </Mini>
      </StateTile>
      <StateTile label="Too small to cash out">
        <Mini {...TILE}>
          <CashOutCalculator defaultAmount={40} />
        </Mini>
      </StateTile>
      <StateTile label="Message in English">
        <Mini {...TILE}>
          <CashOutCalculator defaultAmount={2000} messageLanguage="en" />
        </Mini>
      </StateTile>
    </div>
  );
}

export function CashOutChargeCard() {
  return (
    <div className="overflow-hidden" style={{ width: 900 * 0.34, height: 420 * 0.34 }}>
      <div className="origin-top-left" style={{ width: 900, transform: "scale(0.34)" }}>
        <CashOutCalculator />
      </div>
    </div>
  );
}
