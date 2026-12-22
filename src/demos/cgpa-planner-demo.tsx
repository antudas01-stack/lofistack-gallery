"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { CgpaPlanner, type CgpaPlan } from "@/components/gallery/cgpa-planner";
import { Segmented } from "@/components/site/controls";
import { PlaygroundShell, StateTile } from "@/components/site/playground-shell";

const STARTS = ["4 semesters done", "Only my CGPA", "Starting fresh"] as const;
const TARGETS = ["3.25", "3.50", "3.75"] as const;
const RESULTS = [{ gpa: 3.1 }, { gpa: 3.25 }, { gpa: 3.4 }, { gpa: 3.3 }];

const SAMPLE_LIST = `Marks        Letter Grade   Grade Point
90 - 100     A+             4.00
85 - <90     A              3.75
80 - <85     A-             3.50
75 - <80     B+             3.25
70 - <75     B              3.00
60 - <70     C              2.50
50 - <60     D              2.00
Below 50     F              0.00`;
const SAMPLE_RESULTS = `Semester, Course, Credit, Grade
Spring 2026, CSE 101, 3, A
Spring 2026, MAT 110, 3, B+
Spring 2026, ENG 101, 3, A-
Summer 2026, CSE 111, 3, A+
Summer 2026, PHY 107, 4, B`;

export function CgpaPlannerPlayground() {
  const [start, setStart] = useState<(typeof STARTS)[number]>("4 semesters done");
  const [target, setTarget] = useState<(typeof TARGETS)[number]>("3.50");
  const [plan, setPlan] = useState<CgpaPlan | null>(null);

  return (
    <PlaygroundShell
      stage={
        <div className="flex w-full max-w-4xl min-w-0 flex-col gap-3">
          <CgpaPlanner
            key={`${start}-${target}`}
            defaultTarget={Number(target)}
            defaultResults={start === "4 semesters done" ? RESULTS : []}
            defaultKnown={start === "Only my CGPA" ? { cgpa: 3.26, credits: 80, semesters: 4 } : undefined}
            onChange={setPlan}
          />
          <p className="truncate font-mono text-[11px] text-fg-muted">
            {plan ? `onChange → ${plan.status} · needed ${plan.needed?.toFixed(2) ?? "none"} · highest ${plan.highest.toFixed(3)} · final ${plan.final.toFixed(3)}` : "onChange → waiting"}
          </p>
        </div>
      }
      controls={
        <>
          <Segmented label="Start with" options={STARTS} value={start} onChange={setStart} />
          <Segmented label="Target" options={TARGETS} value={target} onChange={setTarget} />
          <p className="text-xs leading-relaxed text-fg-muted">
            <span className="font-medium text-fg">Drag an open dot</span> in the chart, or use the arrow keys on it, to try a GPA for that
            semester. The others change to keep the target.
          </p>
          <p className="text-xs leading-relaxed text-fg-muted">
            <span className="font-medium text-fg">Every university grades differently.</span> UGC, AIUB, UIU and the NSU / BRAC / IUB scale are
            built in. For any other, upload its grading table as a photo, PDF, Word, Excel or CSV file, or paste it.
          </p>
        </>
      }
    />
  );
}

/** Renders the component at a fixed design width, scaled down, at its own height. */
function Mini({ width, scale, max, children }: { width: number; scale: number; max?: number; children: ReactNode }) {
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
    <div className="overflow-hidden" style={{ width: width * scale, height: Math.min(max ?? Infinity, height) * scale }}>
      <div ref={inner} className="origin-top-left" style={{ width, transform: `scale(${scale})` }}>
        {children}
      </div>
    </div>
  );
}

const TILE = { width: 900, scale: 0.5, max: 780 };

export function CgpaPlannerStates() {
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      <StateTile label="Reachable: 3.50 from four semesters">
        <Mini {...TILE}>
          <CgpaPlanner defaultResults={RESULTS} />
        </Mini>
      </StateTile>
      <StateTile label="Semester 5 fixed at 3.40: the other three make up for it">
        <Mini {...TILE}>
          <CgpaPlanner defaultResults={RESULTS} defaultFixed={{ 5: 3.4 }} />
        </Mini>
      </StateTile>
      <StateTile label="Out of reach: the highest possible, and the gap">
        <Mini {...TILE}>
          <CgpaPlanner defaultResults={RESULTS} defaultTarget={3.75} />
        </Mini>
      </StateTile>
      <StateTile label="Already safe">
        <Mini {...TILE}>
          <CgpaPlanner defaultResults={[{ gpa: 3.7 }, { gpa: 3.8 }, { gpa: 3.75 }, { gpa: 3.9 }, { gpa: 3.85 }, { gpa: 3.8 }]} defaultTarget={3.25} />
        </Mini>
      </StateTile>
      <StateTile label="Your university's grading list, read and ready to correct">
        <Mini {...TILE}>
          <CgpaPlanner defaultResults={RESULTS} defaultUpload={{ kind: "scale", text: SAMPLE_LIST }} />
        </Mini>
      </StateTile>
      <StateTile label="Results uploaded course by course">
        <Mini {...TILE}>
          <CgpaPlanner defaultUpload={{ kind: "results", text: SAMPLE_RESULTS }} />
        </Mini>
      </StateTile>
      <StateTile label="Only the CGPA is known, NSU scale, 12 semesters">
        <Mini {...TILE}>
          <CgpaPlanner defaultScale="nsu" defaultSemesters={12} defaultCredits={11} defaultKnown={{ cgpa: 3.12, credits: 55, semesters: 5 }} defaultTarget={3.4} defaultCourses={4} />
        </Mini>
      </StateTile>
      <StateTile label="Starting fresh: no results yet">
        <Mini {...TILE}>
          <CgpaPlanner />
        </Mini>
      </StateTile>
    </div>
  );
}

export function CgpaPlannerCard() {
  return (
    <div className="overflow-hidden" style={{ width: 900 * 0.31, height: 142 }}>
      <div className="origin-top-left" style={{ width: 900, transform: "scale(0.31) translateY(-262px)" }}>
        <CgpaPlanner defaultResults={RESULTS} />
      </div>
    </div>
  );
}
