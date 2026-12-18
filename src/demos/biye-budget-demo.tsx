"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { BiyeBudget, type BudgetPlan, type Tradition } from "@/components/gallery/biye-budget";
import { formatBhori, SAVED_RATES } from "@/components/gallery/gold-price-bajus";
import { Segmented } from "@/components/site/controls";
import { PlaygroundShell, StateTile } from "@/components/site/playground-shell";

const TRADITIONS = ["Muslim", "Hindu"] as const;
const BUDGETS = ["5 lakh", "10 lakh", "25 lakh"] as const;
const BUDGET_VALUE: Record<(typeof BUDGETS)[number], number> = { "5 lakh": 500_000, "10 lakh": 1_000_000, "25 lakh": 2_500_000 };
const RATE_SOURCES = ["Live BAJUS", "Saved rate"] as const;

const taka = (n: number) => `৳${new Intl.NumberFormat("en-IN").format(n)}`;

export function BiyeBudgetPlayground() {
  const [tradition, setTradition] = useState<(typeof TRADITIONS)[number]>("Muslim");
  const [budget, setBudget] = useState<(typeof BUDGETS)[number]>("5 lakh");
  const [source, setSource] = useState<(typeof RATE_SOURCES)[number]>("Live BAJUS");
  const [plan, setPlan] = useState<BudgetPlan | null>(null);

  const line = plan
    ? `onChange → ${plan.programs.map((p) => `${p.program.id} ${p.guests} guests`).join(" · ")} · gold ${plan.gold.bought ? formatBhori(plan.gold.bought.weight) : "loading"} · buffer ${taka(plan.buffer)} · total ${taka(plan.total)}`
    : "onChange →";

  return (
    <PlaygroundShell
      stage={
        <div className="flex w-full max-w-4xl min-w-0 flex-col gap-3">
          <BiyeBudget
            key={`${tradition}-${budget}-${source}`}
            defaultTradition={tradition.toLowerCase() as Tradition}
            defaultBudget={BUDGET_VALUE[budget]}
            goldRates={source === "Saved rate" ? SAVED_RATES : undefined}
            preparedBy="Shapla Wedding Planners"
            client="Rehana Akter"
            couple="Nusrat & Arif"
            onChange={setPlan}
          />
          <p className="truncate font-mono text-[11px] text-fg-muted">{line}</p>
        </div>
      }
      controls={
        <>
          <Segmented label="Wedding" options={TRADITIONS} value={tradition} onChange={setTradition} />
          <Segmented label="Budget" options={BUDGETS} value={budget} onChange={setBudget} />
          <Segmented label="Gold rate" options={RATE_SOURCES} value={source} onChange={setSource} />
          <p className="text-xs leading-relaxed text-fg-muted">
            <span className="font-medium text-fg">Muslim</span> starts with Biye (bride&apos;s side) and Bou-bhat / Walima (groom&apos;s
            side), with Gaye Holud, Akd and Mehendi to add. <span className="font-medium text-fg">Hindu</span> has Ashirbad, Gaye Holud,
            Rong khela and Biye on the bride&apos;s side and Bou-bhat with Phulshojja on the groom&apos;s, with Patipatra / Paka dekha,
            Aiburobhat, the groom&apos;s Gaye Holud and Bashi biye to add. No beef on Hindu menus.
          </p>
          <p className="text-xs leading-relaxed text-fg-muted">
            Guests count both families: the groom&apos;s side at the bride&apos;s programs (the barjatri at Biye), the bride&apos;s family at Bou-bhat. The host pays for all.
          </p>
          <p className="text-xs leading-relaxed text-fg-muted">
            The gold is priced at today&apos;s BAJUS rate through <code className="font-mono">/api/gold-price</code>, the same route as the
            Gold Price Calculator. Food rates a guest are examples; type the caterer&apos;s.
          </p>
        </>
      }
    />
  );
}

/** Renders the component at a fixed design width, scaled down, at its own height. */
function Mini({ width, scale, children }: { width: number; scale: number; children: ReactNode }) {
  const inner = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(900);
  useEffect(() => {
    const el = inner.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setHeight(el.offsetHeight));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return (
    <div className="overflow-hidden" style={{ width: width * scale, height: Math.min(height, 1500) * scale }}>
      <div ref={inner} className="origin-top-left" style={{ width, transform: `scale(${scale})` }}>
        {children}
      </div>
    </div>
  );
}

const TILE = { width: 900, scale: 0.5 };

export function BiyeBudgetStates() {
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      <StateTile label="Muslim, ৳5 lakh: Biye and Bou-bhat">
        <Mini {...TILE}>
          <BiyeBudget goldRates={SAVED_RATES} />
        </Mini>
      </StateTile>
      <StateTile label="Hindu, ৳5 lakh: five programs">
        <Mini {...TILE}>
          <BiyeBudget goldRates={SAVED_RATES} defaultTradition="hindu" />
        </Mini>
      </StateTile>
      <StateTile label="Muslim, ৳15 lakh with Gaye Holud and Akd">
        <Mini {...TILE}>
          <BiyeBudget goldRates={SAVED_RATES} defaultBudget={1_500_000} defaultPrograms={["holud", "akd", "biye", "boubhat"]} />
        </Mini>
      </StateTile>
      <StateTile label="Bride's side only, 35% on gold">
        <Mini {...TILE}>
          <BiyeBudget goldRates={SAVED_RATES} defaultTradition="hindu" defaultPrograms={["ashirbad", "holud", "biye"]} defaultGoldPercent={35} defaultBudget={800_000} />
        </Mini>
      </StateTile>
      <StateTile label="Budget too small for the programs">
        <Mini {...TILE}>
          <BiyeBudget goldRates={SAVED_RATES} defaultBudget={60_000} defaultGoldPercent={0} />
        </Mini>
      </StateTile>
      <StateTile label="No gold, no buffer">
        <Mini {...TILE}>
          <BiyeBudget goldRates={SAVED_RATES} defaultGoldPercent={0} defaultBufferPercent={0} defaultBudget={400_000} />
        </Mini>
      </StateTile>
    </div>
  );
}

export function BiyeBudgetCard() {
  return (
    <div className="overflow-hidden" style={{ width: 900 * 0.34, height: 420 * 0.34 }}>
      <div className="origin-top-left" style={{ width: 900, transform: "scale(0.34)" }}>
        <BiyeBudget goldRates={SAVED_RATES} />
      </div>
    </div>
  );
}
