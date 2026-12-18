"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { LeavePlanner, type LeavePlan, type Weekday } from "@/components/gallery/leave-planner";
import { Segmented } from "@/components/site/controls";
import { PlaygroundShell, StateTile } from "@/components/site/playground-shell";

const WEEKENDS = ["Fri + Sat", "Friday only", "Sat + Sun"] as const;
const WEEKEND_DAYS: Record<(typeof WEEKENDS)[number], Weekday[]> = {
  "Fri + Sat": ["fri", "sat"],
  "Friday only": ["fri"],
  "Sat + Sun": ["sat", "sun"],
};
const LEAVE = ["5", "10", "20"] as const;

export function LeavePlannerPlayground() {
  const [weekend, setWeekend] = useState<(typeof WEEKENDS)[number]>("Fri + Sat");
  const [leave, setLeave] = useState<(typeof LEAVE)[number]>("10");
  const [plan, setPlan] = useState<LeavePlan | null>(null);

  return (
    <PlaygroundShell
      stage={
        <div className="flex w-full max-w-5xl min-w-0 flex-col gap-3">
          <LeavePlanner key={`${weekend}-${leave}`} defaultWeekend={WEEKEND_DAYS[weekend]} defaultLeaveDays={Number(leave)} onChange={setPlan} />
          <p className="truncate font-mono text-[11px] text-fg-muted">
            {plan
              ? `onChange → ${plan.leaveUsed} leave → ${plan.daysOff} days off · ${plan.breaks.length} breaks · ${plan.leaveLeft} left`
              : "onChange → planning"}
          </p>
        </div>
      }
      controls={
        <>
          <Segmented label="Weekly days off" options={WEEKENDS} value={weekend} onChange={setWeekend} />
          <Segmented label="Leave days" options={LEAVE} value={leave} onChange={setLeave} />
          <p className="text-xs leading-relaxed text-fg-muted">
            The planner finds where leave joins weekends and holidays into the longest breaks. It checks every choice, so 2
            leave days always land where they give the most days off.
          </p>
          <p className="text-xs leading-relaxed text-fg-muted">
            Tap a working day to mark leave you already have, tap a gold day to drop it, or{" "}
            <span className="font-medium text-fg">Skip</span> a whole break. Holidays are the 2027 list the cabinet approved
            on 2 November 2026.
          </p>
        </>
      }
    />
  );
}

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
    <div className="overflow-hidden" style={{ width: width * scale, height: height * scale }}>
      <div ref={inner} className="origin-top-left" style={{ width, transform: `scale(${scale})` }}>
        {children}
      </div>
    </div>
  );
}

const TILE = { width: 1000, scale: 0.43 };

export function LeavePlannerStates() {
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      <StateTile label="10 leave days, most days off">
        <Mini {...TILE}>
          <LeavePlanner from="2027-01-01" />
        </Mini>
      </StateTile>
      <StateTile label="One long trip: all 10 days in one break">
        <Mini {...TILE}>
          <LeavePlanner from="2027-01-01" defaultStyle="trip" />
        </Mini>
      </StateTile>
      <StateTile label="Week-long breaks with 20 leave days">
        <Mini {...TILE}>
          <LeavePlanner from="2027-01-01" defaultStyle="week" defaultLeaveDays={20} />
        </Mini>
      </StateTile>
      <StateTile label="Friday-only weekend">
        <Mini {...TILE}>
          <LeavePlanner from="2027-01-01" defaultWeekend={["fri"]} />
        </Mini>
      </StateTile>
      <StateTile label="Planning from 1 July">
        <Mini {...TILE}>
          <LeavePlanner from="2027-07-01" defaultLeaveDays={6} />
        </Mini>
      </StateTile>
      <StateTile label="No leave days yet">
        <Mini {...TILE}>
          <LeavePlanner from="2027-01-01" defaultLeaveDays={0} />
        </Mini>
      </StateTile>
    </div>
  );
}

export function LeavePlannerCard() {
  return (
    <div className="overflow-hidden" style={{ width: 1000 * 0.31, height: 460 * 0.31 }}>
      <div className="origin-top-left" style={{ width: 1000, transform: "scale(0.31) translateY(-170px)" }}>
        <LeavePlanner from="2027-01-01" />
      </div>
    </div>
  );
}
