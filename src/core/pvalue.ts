/** Recomputes the range of p-values that a rounded test statistic allows. */
import {
  interval,
  parseReported,
  toNumber,
  clip,
  type Reported,
  type Rounding,
} from './decimal.ts';
import { chi2Tail, fTail, normalTail, rTail, tTail } from './dist.ts';

export const TESTS = ['t', 'F', 'chi2', 'z', 'r'] as const;
export type Test = (typeof TESTS)[number];
export type Tails = 'one' | 'two';
export type Range = [lo: number, hi: number];
export const MAX_DF = 1_000_000;

export interface ReportedP {
  op: '=' | '<' | '>';
  value: Reported;
}

export function parseP(input: string): ReportedP | string {
  const m = /^p?\s*(<=|>=|[<>=\u2264\u2265])?\s*(.+)$/i.exec(input.trim());
  if (!m) return `"${clip(input)}" is not a p-value such as .032 or < .001.`;
  const value = parseReported(m[2] ?? '');
  if (typeof value === 'string') return `${value} Write p as .032, < .001 or > .05.`;
  if (value.negative || Number(value.text) > 1) return 'A p-value must be between 0 and 1.';
  const op = m[1] ?? '=';
  return { value, op: /[<\u2264]/.test(op) ? '<' : /[>\u2265]/.test(op) ? '>' : '=' };
}

/** The set of exact p-values a reported p can stand for. */
export function reportedRange(p: ReportedP, rounding: Rounding): Range {
  const v = Number(p.value.text);
  if (p.op === '<') return [0, v];
  if (p.op === '>') return [v, 1];
  const [lo, hi] = toNumber(interval(p.value, rounding));
  return [lo, Math.min(1, hi)];
}

/** Degrees of freedom printed with decimals (Welch, Greenhouse-Geisser) are rounded values too. */
function dfPoints(df: Reported, rounding: Rounding, wholeIsRounded: boolean): number[] {
  if (df.decimals === 0 && !wholeIsRounded) return [Number(df.mag)];
  const [lo, hi] = toNumber(interval(df, rounding));
  return [0, 0.25, 0.5, 0.75, 1].map((f) => Math.max(lo + f * (hi - lo), 1e-6));
}

export interface PInput {
  test: Test;
  statistic: Reported;
  df1?: Reported;
  df2?: Reported;
  tails: Tails;
}

/**
 * Range of p over the rounding interval of the statistic. The tail shrinks as the statistic grows,
 * so the ends of its interval give the ends of the range. With wholeDfIsRounded, df printed without
 * decimals are treated as rounded as well.
 */
export function recomputeP(input: PInput, rounding: Rounding, wholeDfIsRounded = false): Range {
  const [lo, hiRaw] = toNumber(interval(input.statistic, rounding));
  const hi = input.test === 'r' ? Math.min(1, hiRaw) : hiRaw;
  const a = input.df1 ? dfPoints(input.df1, rounding, wholeDfIsRounded) : [0];
  const b = input.df2 ? dfPoints(input.df2, rounding, wholeDfIsRounded) : [0];
  const tail = (x: number, d1: number, d2: number): number => {
    switch (input.test) {
      case 'F':
        return fTail(x, d1, d2);
      case 'chi2':
        return chi2Tail(x, d1);
      case 't':
        return tTail(x, d1);
      case 'r':
        return rTail(x, d1);
      case 'z':
        return normalTail(x);
    }
  };
  let min = Infinity;
  let max = 0;
  for (const d1 of a) {
    for (const d2 of b) {
      min = Math.min(min, tail(hi, d1, d2));
      max = Math.max(max, tail(lo, d1, d2));
    }
  }
  const factor = input.tails === 'two' && input.test !== 'F' && input.test !== 'chi2' ? 2 : 1;
  return [Math.min(1, min * factor), Math.min(1, max * factor)];
}

/** Do two ranges touch? The tolerance absorbs floating-point error and only ever avoids a flag. */
export const overlaps = (a: Range, b: Range) =>
  a[0] <= b[1] * (1 + 1e-8) + 1e-12 && b[0] <= a[1] * (1 + 1e-8) + 1e-12;

export function formatP(p: number): string {
  if (p === 0) return '<1e-300';
  return p < 1e-4 ? p.toExponential(2) : p.toPrecision(4);
}
