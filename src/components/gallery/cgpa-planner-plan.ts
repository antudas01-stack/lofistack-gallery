/**
 * The maths behind CgpaPlanner: from the results so far and a target CGPA to the GPA needed in
 * every semester left.
 *
 * CGPA = sum(GPA × credits) / sum(credits). A semester still to come is either fixed (the student
 * has typed or dragged a GPA) or open; every open semester gets the same needed GPA, so the plan
 * always lands on the target when the target can be reached.
 *
 * Grade points were checked on 22 Dec 2026: UGC's uniform scale (public universities), AIUB and
 * UIU from their own websites, and the 3.70 / 3.30 scale of NSU, BRAC and IUB from Wikipedia's
 * list of Bangladeshi grading systems.
 */

export interface Grade {
  letter: string;
  point: number;
}

export interface GradeScale {
  id: string;
  /** Short name for the picker. */
  name: string;
  /** Best first, without F. */
  grades: Grade[];
}

const scale = (id: string, name: string, grades: [string, number][]): GradeScale => ({
  id,
  name,
  grades: grades.map(([letter, point]) => ({ letter, point })),
});

export const SCALES: GradeScale[] = [
  scale("ugc", "UGC (public universities)", [
    ["A+", 4], ["A", 3.75], ["A−", 3.5], ["B+", 3.25], ["B", 3], ["B−", 2.75], ["C+", 2.5], ["C", 2.25], ["D", 2],
  ]),
  scale("nsu", "NSU, BRAC, IUB", [
    ["A", 4], ["A−", 3.7], ["B+", 3.3], ["B", 3], ["B−", 2.7], ["C+", 2.3], ["C", 2], ["C−", 1.7], ["D+", 1.3], ["D", 1],
  ]),
  scale("uiu", "UIU", [
    ["A", 4], ["A−", 3.67], ["B+", 3.33], ["B", 3], ["B−", 2.67], ["C+", 2.33], ["C", 2], ["C−", 1.67], ["D+", 1.33], ["D", 1],
  ]),
  scale("aiub", "AIUB", [
    ["A+", 4], ["A", 3.75], ["B+", 3.5], ["B", 3.25], ["C+", 3], ["C", 2.75], ["D+", 2.5], ["D", 2.25],
  ]),
];

export const topPoint = (s: GradeScale) => s.grades[0].point;
export const passPoint = (s: GradeScale) => s.grades[s.grades.length - 1].point;

export interface PastResult {
  /** "Semester 3", or "Semesters 1–4" when only the CGPA is known. */
  label: string;
  /** The semester number this result ends at. */
  upTo: number;
  gpa: number;
  credits: number;
}

export interface FutureSemester {
  /** Semester number. */
  number: number;
  credits: number;
  /** A GPA the student has fixed; leave out to have it worked out. */
  fixed?: number;
}

/**
 * - "final": no semesters left
 * - "safe": even bare passes keep the target
 * - "reachable": the open semesters can still get there
 * - "out-of-reach": even top grades fall short
 */
export type PlanStatus = "final" | "safe" | "reachable" | "out-of-reach";

export interface PlannedSemester {
  number: number;
  credits: number;
  gpa: number;
  fixed: boolean;
  /** CGPA after this semester. */
  cgpa: number;
  /** CGPA after this semester with top grades from now on, and with bare passes. */
  best: number;
  worst: number;
}

export interface CgpaPlan {
  target: number;
  status: PlanStatus;
  /** CGPA so far, or null before the first result. */
  current: number | null;
  creditsDone: number;
  creditsLeft: number;
  /** GPA needed in every open semester, rounded up to 0.01. Null when nothing is open. */
  needed: number | null;
  /** Highest and lowest final CGPA with every remaining semester at the top or at a bare pass. */
  highest: number;
  lowest: number;
  /** CGPA the plan ends on. */
  final: number;
  /** Grade points (GPA × credits) missing when the target is out of reach. */
  shortBy: number;
  semesters: PlannedSemester[];
}

const EPS = 1e-9;
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
/** Two decimals, never better than the truth. */
export const floor2 = (n: number) => Math.floor(n * 100 + EPS * 100) / 100;
export const ceil2 = (n: number) => Math.ceil(n * 100 - EPS * 100) / 100;
const round2 = (n: number) => Math.round((n + EPS) * 100) / 100;
export const formatGpa = (n: number) => round2(n).toFixed(2);

export function planCgpa(input: { past: PastResult[]; future: FutureSemester[]; target: number; scale: GradeScale }): CgpaPlan {
  const { past, future, target } = input;
  const top = topPoint(input.scale);
  const pass = passPoint(input.scale);
  const pointsDone = past.reduce((s, p) => s + p.gpa * p.credits, 0);
  const creditsDone = past.reduce((s, p) => s + p.credits, 0);
  const creditsLeft = future.reduce((s, f) => s + f.credits, 0);
  const total = creditsDone + creditsLeft;
  const fixed = future.filter((f) => f.fixed !== undefined);
  const open = future.filter((f) => f.fixed === undefined);
  const fixedPoints = fixed.reduce((s, f) => s + clamp(f.fixed ?? 0, 0, top) * f.credits, 0);
  const openCredits = open.reduce((s, f) => s + f.credits, 0);

  const highest = total ? (pointsDone + fixedPoints + openCredits * top) / total : 0;
  const lowest = total ? (pointsDone + fixedPoints + openCredits * pass) / total : 0;
  const rawNeed = openCredits ? (target * total - pointsDone - fixedPoints) / openCredits : null;

  const status: PlanStatus =
    creditsLeft === 0 ? "final" : lowest >= target - EPS ? "safe" : highest >= target - EPS ? "reachable" : "out-of-reach";
  const needed = rawNeed === null ? null : clamp(ceil2(rawNeed), pass, top);

  let points = pointsDone;
  let bestPoints = pointsDone;
  let worstPoints = pointsDone;
  let credits = creditsDone;
  const semesters = future.map((f): PlannedSemester => {
    const isFixed = f.fixed !== undefined;
    const gpa = isFixed ? clamp(f.fixed ?? 0, 0, top) : (needed ?? pass);
    points += gpa * f.credits;
    bestPoints += (isFixed ? gpa : top) * f.credits;
    worstPoints += (isFixed ? gpa : pass) * f.credits;
    credits += f.credits;
    const over = credits || 1;
    return { number: f.number, credits: f.credits, gpa, fixed: isFixed, cgpa: points / over, best: bestPoints / over, worst: worstPoints / over };
  });

  return {
    target,
    status,
    current: creditsDone ? pointsDone / creditsDone : null,
    creditsDone,
    creditsLeft,
    needed,
    highest,
    lowest,
    final: total ? points / total : 0,
    shortBy: Math.max(0, round2(target * total - pointsDone - fixedPoints - openCredits * top)),
    semesters,
  };
}

/** CGPA after each past result, in order. */
export function runningCgpa(past: PastResult[]): number[] {
  let points = 0;
  let credits = 0;
  return past.map((p) => {
    points += p.gpa * p.credits;
    credits += p.credits;
    return credits ? points / credits : 0;
  });
}

export interface GradeMix {
  parts: { grade: Grade; count: number }[];
  /** The GPA the mix gives. */
  gpa: number;
}

/**
 * The needed GPA as real grades: the smallest number of the higher grade, and the rest one grade
 * below, over `courses` courses of equal credit. 3.62 over 5 courses is 3 × A and 2 × A−.
 */
export function gradeMix(needed: number, courses: number, s: GradeScale): GradeMix | null {
  const n = Math.max(1, Math.floor(courses));
  if (needed > topPoint(s) + EPS) return null;
  const grades = s.grades;
  let hi = 0;
  while (hi + 1 < grades.length && grades[hi + 1].point >= needed - EPS) hi++;
  const high = grades[hi];
  const low = grades[hi + 1];
  if (!low) return { parts: [{ grade: high, count: n }], gpa: high.point };
  const count = clamp(Math.ceil(((needed - low.point) * n) / (high.point - low.point) - EPS), 0, n);
  const parts = [
    { grade: high, count },
    { grade: low, count: n - count },
  ].filter((p) => p.count > 0);
  return { parts, gpa: (high.point * count + low.point * (n - count)) / n };
}

export function mixLabel(mix: GradeMix): string {
  return mix.parts.map((p) => `${p.count} × ${p.grade.letter}`).join(" and ");
}

const BANGLA = "০১২৩৪৫৬৭৮৯";
export const toBanglaDigits = (s: string | number) => String(s).replace(/\d/g, (d) => BANGLA[Number(d)]);

/** Reads "3.5", "৩.৫" or "3,5". Null when it isn't a number. */
export function parseGpa(text: string): number | null {
  const clean = text
    .trim()
    .replace(/[০-৯]/g, (d) => String(BANGLA.indexOf(d)))
    .replace(",", ".");
  if (!/^\d*\.?\d+$|^\d+\.$/.test(clean)) return null;
  const n = Number(clean);
  return Number.isFinite(n) ? n : null;
}

/** The plan as text, to paste in a note or send to a friend. */
export function planToText(plan: CgpaPlan, past: PastResult[], s: GradeScale, courses: number): string {
  const running = runningCgpa(past);
  const lines = [`CGPA plan · target ${formatGpa(plan.target)} (${s.name} scale)`];
  if (plan.current !== null) lines.push(`Now: ${formatGpa(plan.current)} after ${plan.creditsDone} credits`);
  past.forEach((p, i) => lines.push(`${p.label}: ${formatGpa(p.gpa)} (CGPA ${formatGpa(running[i])})`));
  for (const f of plan.semesters) {
    lines.push(`Semester ${f.number}: ${formatGpa(f.gpa)} ${f.fixed ? "fixed" : "needed"} (CGPA ${floor2(f.cgpa).toFixed(2)})`);
  }
  if (plan.status === "out-of-reach") lines.push(`Out of reach: the highest possible is ${floor2(plan.highest).toFixed(2)}`);
  else if (plan.needed !== null) {
    const mix = gradeMix(plan.needed, courses, s);
    if (mix) lines.push(`In ${courses} equal courses: ${mixLabel(mix)}`);
  }
  return lines.join("\n");
}
