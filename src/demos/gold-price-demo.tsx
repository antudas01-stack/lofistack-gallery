"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { GoldPriceCalculator, type GoldMode, type GoldPriceResult } from "@/components/gallery/gold-price";
import { SAVED_RATES } from "@/components/gallery/gold-price-bajus";
import { Segmented, Toggle } from "@/components/site/controls";
import { PlaygroundShell, StateTile } from "@/components/site/playground-shell";

const RATE_SOURCES = ["Live BAJUS", "Saved rate"] as const;
const MODES = ["Buy", "Budget", "Sell"] as const;
const MODE_VALUE: Record<(typeof MODES)[number], GoldMode> = { Buy: "buy", Budget: "budget", Sell: "old" };

const taka = (n: number) => `৳${new Intl.NumberFormat("en-IN").format(n)}`;

export function GoldPricePlayground() {
  const [source, setSource] = useState<(typeof RATE_SOURCES)[number]>("Live BAJUS");
  const [mode, setMode] = useState<(typeof MODES)[number]>("Buy");
  const [silver, setSilver] = useState(true);
  const [result, setResult] = useState<GoldPriceResult | null>(null);

  const line = (() => {
    if (!result?.rates) return "onChange → waiting for the rate";
    const r = result;
    const rate = `${r.status}${r.rates?.effectiveDate ? ` ${r.rates.effectiveDate}` : ""}`;
    if (r.mode === "buy" && r.buy) return `onChange → ${rate} · ${r.buy.purity} ${taka(r.buy.bhoriRate)}/bhori · total ${taka(r.buy.total)}`;
    if (r.mode === "budget" && r.budget) return `onChange → ${rate} · ${r.budget.purity} · ${r.budget.grams.toFixed(3)} g for ${taka(r.budget.total)}`;
    if (r.old) return `onChange → ${rate} · ${r.old.action} · ${taka(r.old.payout)}`;
    return "onChange →";
  })();

  return (
    <PlaygroundShell
      stage={
        <div className="flex w-full max-w-4xl min-w-0 flex-col gap-3">
          <GoldPriceCalculator
            key={`${source}-${mode}`}
            rates={source === "Saved rate" ? SAVED_RATES : undefined}
            defaultMode={MODE_VALUE[mode]}
            showSilver={silver}
            onChange={setResult}
          />
          <p className="truncate font-mono text-[11px] text-fg-muted">{line}</p>
        </div>
      }
      controls={
        <>
          <Segmented label="Rate" options={RATE_SOURCES} value={source} onChange={setSource} />
          <Segmented label="Opens on" options={MODES} value={mode} onChange={setMode} />
          <Toggle label="Silver too" checked={silver} onChange={setSilver} />
          <p className="text-xs leading-relaxed text-fg-muted">
            <span className="font-medium text-fg">Live BAJUS</span> reads today&apos;s rate from bajus.org (or bajus.info, which copies it, when bajus.org blocks the server) through{" "}
            <code className="font-mono">/api/gold-price</code>. The server checks it again every 30 minutes, and the open page
            every 30 minutes too, because the rate changes often.
          </p>
          <p className="text-xs leading-relaxed text-fg-muted">
            One bhori costs exactly what BAJUS announces. VAT is already in the rate, the making charge starts at 8%, and old
            jewellery loses 9% in an exchange or 15% when sold.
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

const TILE = { width: 860, scale: 0.5 };

export function GoldPriceStates() {
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      <StateTile label="Buy: 1 bhori of 22K at the BAJUS minimum making charge">
        <Mini {...TILE}>
          <GoldPriceCalculator rates={SAVED_RATES} />
        </Mini>
      </StateTile>
      <StateTile label="Budget: what ৳1 lakh buys in each purity">
        <Mini {...TILE}>
          <GoldPriceCalculator rates={SAVED_RATES} defaultMode="budget" />
        </Mini>
      </StateTile>
      <StateTile label="Sell old gold back: 15% off the gold value">
        <Mini {...TILE}>
          <GoldPriceCalculator rates={SAVED_RATES} defaultMode="old" defaultPurity="21k" />
        </Mini>
      </StateTile>
      <StateTile label="Making charge under the BAJUS minimum">
        <Mini {...TILE}>
          <GoldPriceCalculator rates={SAVED_RATES} defaultMaking={6} defaultGrams={5.832} />
        </Mini>
      </StateTile>
      <StateTile label="Silver">
        <Mini {...TILE}>
          <GoldPriceCalculator rates={SAVED_RATES} defaultMetal="silver" defaultGrams={58.32} />
        </Mini>
      </StateTile>
      <StateTile label="BAJUS can't be reached: last known rate">
        <Mini {...TILE}>
          {/* A source that never gives a rate, to show the fallback without a network error. */}
          <GoldPriceCalculator rateUrl="data:text/plain,unavailable" rememberRates={false} />
        </Mini>
      </StateTile>
    </div>
  );
}

export function GoldPriceCard() {
  return (
    <div className="overflow-hidden" style={{ width: 860 * 0.36, height: 400 * 0.36 }}>
      <div className="origin-top-left" style={{ width: 860, transform: "scale(0.36)" }}>
        <GoldPriceCalculator rates={SAVED_RATES} />
      </div>
    </div>
  );
}
