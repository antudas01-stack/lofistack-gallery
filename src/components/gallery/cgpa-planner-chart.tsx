"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { floor2, formatGpa, topPoint, type CgpaPlan, type GradeScale, type PastResult } from "./cgpa-planner-plan";

/**
 * The chart in CgpaPlanner: each semester's GPA as a dot, the CGPA as a line, the target, and
 * the range the CGPA can still end in. Dots of semesters to come can be dragged.
 */
export interface CgpaChartProps {
  past: PastResult[];
  /** CGPA after each past result. */
  running: number[];
  plan: CgpaPlan;
  scale: GradeScale;
  /** Number of semesters in the degree. */
  total: number;
  /** False while a finished semester has no GPA yet: only the results are drawn. */
  ready: boolean;
  /** A GPA for a semester to come, or null to have it worked out again. */
  onFix: (semester: number, gpa: number | null) => void;
}

const HEIGHT = 300;
const TOP = 26;
const BOTTOM = 44;
const LEFT = 36;
const STEP = 0.05;

// Checked for colour-blind safety on white and zinc-900: blue is the GPA, orange the CGPA.
const GPA_FILL = "fill-[#257de0] dark:fill-[#338ced]";
const GPA_STROKE = "stroke-[#257de0] dark:stroke-[#338ced]";
const CGPA_FILL = "fill-[#f47230] dark:fill-[#e76624]";
const CGPA_STROKE = "stroke-[#f47230] dark:stroke-[#e76624]";
const SURFACE_STROKE = "stroke-white dark:stroke-zinc-900";
const TEXT = "fill-zinc-900 dark:fill-zinc-100";
const MUTED = "fill-zinc-500 dark:fill-zinc-400";

const px = (n: number) => Math.round(n * 100) / 100;
const snap = (n: number) => Math.round(n / STEP) * STEP;

export function CgpaChart({ past, running, plan, scale, total, ready, onFix }: CgpaChartProps) {
  const box = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const [width, setWidth] = useState(720);
  const [active, setActive] = useState<number | null>(null);
  /** The dot being dragged. The axis stays put until it is let go. */
  const [drag, setDrag] = useState<{ semester: number; from: number; moved: boolean; low: number } | null>(null);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setWidth(Math.max(260, el.offsetWidth)));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const narrow = width < 520;
  const right = narrow ? 12 : 84;
  const top = topPoint(scale);
  const tick = top <= 4 ? 0.5 : top <= 5 ? 1 : 2;
  const future = ready ? plan.semesters : [];
  const lowest = Math.min(top - tick * 3, plan.target, ...past.map((p) => p.gpa), ...running, ...future.map((f) => Math.min(f.gpa, f.worst)));
  const low = drag?.low ?? Math.max(0, Math.floor((lowest + 1e-9) / tick) * tick);

  const slot = (width - LEFT - right) / Math.max(1, total);
  const plot = HEIGHT - TOP - BOTTOM;
  const x = (semester: number) => px(LEFT + slot * (semester - 0.5));
  const y = (gpa: number) => px(TOP + plot * (1 - (Math.max(low, Math.min(top, gpa)) - low) / (top - low)));

  const ticks: number[] = [];
  for (let v = low; v <= top + 1e-9; v += tick) ticks.push(v);

  const lastPast = past.at(-1);
  const now = running.at(-1);
  const start = lastPast && now !== undefined ? [{ at: x(lastPast.upTo), v: now }] : [];
  const line = (points: { at: number; v: number }[]) => points.map((p, i) => `${i ? "L" : "M"}${p.at} ${y(p.v)}`).join("");
  const donePath = line(past.map((p, i) => ({ at: x(p.upTo), v: running[i] })));
  const planPath = line([...start, ...future.map((f) => ({ at: x(f.number), v: f.cgpa }))]);
  const best = [...start, ...future.map((f) => ({ at: x(f.number), v: f.best }))];
  const worst = [...start, ...future.map((f) => ({ at: x(f.number), v: f.worst }))];
  const range = future.length ? `${line(best)}${worst.reverse().map((p) => `L${p.at} ${y(p.v)}`).join("")}Z` : "";

  const last = future.at(-1);
  const targetY = y(plan.target);
  const firstOpen = future.find((f) => !f.fixed)?.number;
  const endLabels =
    last && !narrow
      ? [
          { text: `Highest ${floor2(last.best).toFixed(2)}`, at: y(last.best) },
          { text: `Lowest ${floor2(last.worst).toFixed(2)}`, at: y(last.worst) },
        ].filter((l, i, all) => Math.abs(l.at - targetY) >= 14 && (i === 0 || Math.abs(l.at - all[0].at) >= 14))
      : [];

  const valueAt = (clientY: number) => {
    const rect = svg.current?.getBoundingClientRect();
    if (!rect) return low;
    // The rect is scaled when the chart sits in a transformed preview; HEIGHT is not.
    const at = ((clientY - rect.top) / rect.height) * HEIGHT;
    return Math.min(top, Math.max(low, snap(low + (1 - (at - TOP) / plot) * (top - low))));
  };
  const onDown = (e: PointerEvent<SVGGElement>, semester: number) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag({ semester, from: e.clientY, moved: false, low });
    setActive(semester);
  };
  const onMove = (e: PointerEvent<SVGGElement>) => {
    if (!drag) return;
    if (!drag.moved && Math.abs(e.clientY - drag.from) < 4) return;
    if (!drag.moved) setDrag({ ...drag, moved: true });
    onFix(drag.semester, valueAt(e.clientY));
  };
  const onKey = (e: KeyboardEvent<SVGGElement>, semester: number, gpa: number) => {
    const moves: Record<string, number> = { ArrowUp: STEP, ArrowRight: STEP, ArrowDown: -STEP, ArrowLeft: -STEP, PageUp: 0.25, PageDown: -0.25 };
    if (e.key in moves) onFix(semester, Math.min(top, Math.max(0, snap(gpa + moves[e.key]))));
    else if (e.key === "Home") onFix(semester, 0);
    else if (e.key === "End") onFix(semester, top);
    else if (e.key === "Delete" || e.key === "Backspace" || e.key === "Escape") onFix(semester, null);
    else return;
    e.preventDefault();
  };

  const onHover = (e: PointerEvent<SVGSVGElement>) => {
    if (drag) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const at = ((e.clientX - rect.left) / rect.width) * width;
    const semester = Math.min(total, Math.max(1, Math.ceil((at - LEFT) / slot)));
    const known = past.some((p) => p.upTo === semester) || future.some((f) => f.number === semester);
    setActive(known ? semester : null);
  };

  const tip = (() => {
    if (active === null) return null;
    const i = past.findIndex((p) => p.upTo === active);
    if (i >= 0) return { title: past[i].label, rows: [["gpa", past.length === 1 && past[i].upTo > 1 ? "CGPA so far" : "GPA", formatGpa(past[i].gpa)], ["cgpa", "CGPA after", formatGpa(running[i])]] };
    const f = future.find((s) => s.number === active);
    if (!f) return null;
    return {
      title: `Semester ${f.number}`,
      rows: [
        ["gpa", f.fixed ? "GPA you set" : "GPA needed", formatGpa(f.gpa)],
        ["cgpa", "CGPA after", floor2(f.cgpa).toFixed(2)],
        ["", "Can be", `${floor2(f.worst).toFixed(2)} to ${floor2(f.best).toFixed(2)}`],
      ],
    };
  })();

  return (
    <div ref={box} className="relative w-full">
      <svg
        ref={svg}
        width={width}
        height={HEIGHT}
        viewBox={`0 0 ${width} ${HEIGHT}`}
        className="block w-full select-none"
        role="group"
        aria-label={`Chart of ${total} semesters: GPA, CGPA and the target of ${formatGpa(plan.target)}. The table below has every number.`}
        onPointerMove={onHover}
        onPointerLeave={() => !drag && setActive(null)}
      >
        {ticks.map((v) => (
          <g key={v}>
            <line x1={LEFT} x2={width - right} y1={y(v)} y2={y(v)} strokeWidth={1} className="stroke-zinc-200 dark:stroke-zinc-800" />
            <text x={LEFT - 8} y={y(v) + 3.5} textAnchor="end" className={`text-[11px] tabular-nums ${MUTED}`}>
              {v.toFixed(tick < 1 ? 1 : 0)}
            </text>
          </g>
        ))}

        {active !== null && <line x1={x(active)} x2={x(active)} y1={TOP} y2={HEIGHT - BOTTOM} strokeWidth={1} className="stroke-zinc-300 dark:stroke-zinc-700" />}

        {range && <path d={range} className={CGPA_FILL} opacity={0.12} />}

        <line x1={LEFT} x2={width - right} y1={targetY} y2={targetY} strokeWidth={1.5} strokeDasharray="6 4" className="stroke-zinc-500 dark:stroke-zinc-400" />
        {narrow ? (
          <text x={LEFT + 4} y={targetY - 6} className={`text-[11px] font-semibold ${TEXT}`}>
            Target {formatGpa(plan.target)}
          </text>
        ) : (
          <text x={width - right + 8} y={targetY + 4} className={`text-[11px] font-semibold ${TEXT}`}>
            Target {formatGpa(plan.target)}
          </text>
        )}
        {endLabels.map((l) => (
          <text key={l.text} x={width - right + 8} y={l.at + 4} className={`text-[11px] ${MUTED}`}>
            {l.text}
          </text>
        ))}

        <path d={planPath} fill="none" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" strokeDasharray="1 5" className={CGPA_STROKE} />
        <path d={donePath} fill="none" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={CGPA_STROKE} />

        {past.map((p) => (
          <circle key={p.upTo} cx={x(p.upTo)} cy={y(p.gpa)} r={5} strokeWidth={2} className={`${GPA_FILL} ${SURFACE_STROKE}`} />
        ))}
        {lastPast && now !== undefined && (
          <>
            <circle cx={x(lastPast.upTo)} cy={y(now)} r={5} strokeWidth={2} className={`${CGPA_FILL} ${SURFACE_STROKE}`} />
            <text x={x(lastPast.upTo)} y={y(now) + (lastPast.gpa > now ? 20 : past.length > 1 && lastPast.gpa < now ? -12 : 20)} textAnchor="middle" className={`text-[11px] font-semibold ${TEXT}`}>
              CGPA {formatGpa(now)}
            </text>
          </>
        )}

        {future.map((f) => {
          const cx = x(f.number);
          const cy = y(f.gpa);
          const labelled = f.fixed || f.number === firstOpen;
          return (
            <g
              key={f.number}
              role="slider"
              tabIndex={0}
              aria-label={`GPA in semester ${f.number}`}
              aria-orientation="vertical"
              aria-valuemin={0}
              aria-valuemax={top}
              aria-valuenow={px(f.gpa)}
              aria-valuetext={`${formatGpa(f.gpa)} ${f.fixed ? "set by you" : "needed"}, CGPA after it ${floor2(f.cgpa).toFixed(2)}`}
              className="group cursor-ns-resize touch-none focus:outline-none"
              onPointerDown={(e) => onDown(e, f.number)}
              onPointerMove={onMove}
              onPointerUp={() => setDrag(null)}
              onPointerCancel={() => setDrag(null)}
              onDoubleClick={() => onFix(f.number, null)}
              onFocus={() => setActive(f.number)}
              onBlur={() => setActive(null)}
              onKeyDown={(e) => onKey(e, f.number, f.gpa)}
            >
              <circle cx={cx} cy={cy} r={18} fill="transparent" />
              <circle cx={cx} cy={cy} r={12} className={`${GPA_FILL} opacity-0 transition-opacity group-hover:opacity-15 group-focus-visible:opacity-30`} />
              <circle cx={cx} cy={cy} r={6.5} strokeWidth={2} className={`fill-white dark:fill-zinc-900 ${GPA_STROKE}`} />
              {f.fixed && <circle cx={cx} cy={cy} r={3} className={GPA_FILL} />}
              {labelled && (
                <text x={cx} y={cy < TOP + 14 ? cy + 23 : cy - 13} textAnchor="middle" className={`text-xs font-semibold ${TEXT}`}>
                  {formatGpa(f.gpa)}
                </text>
              )}
            </g>
          );
        })}

        {Array.from({ length: total }, (_, i) => (
          <text key={i} x={x(i + 1)} y={HEIGHT - BOTTOM + 18} textAnchor="middle" className={`text-[11px] tabular-nums ${active === i + 1 ? TEXT : MUTED}`}>
            {i + 1}
          </text>
        ))}
        <text x={LEFT + (width - LEFT - right) / 2} y={HEIGHT - 6} textAnchor="middle" className={`text-[11px] ${MUTED}`}>
          Semester
        </text>
      </svg>

      {tip && active !== null && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-1 z-10 w-40 rounded-lg border border-zinc-200 bg-white/95 p-2 text-[11px] shadow-lg dark:border-zinc-700 dark:bg-zinc-950/95"
          style={x(active) > width / 2 ? { right: width - x(active) + 22 } : { left: x(active) + 22 }}
        >
          <p className="mb-1 text-zinc-500 dark:text-zinc-400">{tip.title}</p>
          {tip.rows.map(([key, label, value]) => (
            <p key={label} className="flex items-center gap-1.5">
              <span className={`h-0.5 w-2.5 rounded-full ${key === "gpa" ? "bg-[#257de0] dark:bg-[#338ced]" : key === "cgpa" ? "bg-[#f47230] dark:bg-[#e76624]" : "bg-transparent"}`} />
              <span className="flex-1 text-zinc-500 dark:text-zinc-400">{label}</span>
              <span className="font-semibold tabular-nums">{value}</span>
            </p>
          ))}
        </div>
      )}
    </div>
  );
}
