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
  // "p < .000" and "p > 1.00" are printed zeros and ones that software or a hurried typist decorated
  const literal = (p.op === '<' && v === 0) || (p.op === '>' && v === 1);
  if (p.op === '<' && !literal) return [0, v];
  if (p.op === '>' && !literal) return [v, 1];
  const [lo, hi] = toNumber(interval(p.value, rounding));
  return [lo, Math.min(1, hi)];
}

/**
 * Points at which to evaluate p. Degrees of freedom printed with decimals (Welch, Greenhouse-Geisser)
 * are rounded values, whole ones are taken at face value. With `loose`, any printed df may have been
 * rounded or cut off, so 4 covers 3.5 to 5.
 */
function dfPoints(df: Reported, rounding: Rounding, loose: boolean): number[] {
  if (df.decimals === 0 && !loose) return [Number(df.mag)];
  const unit = 10 ** -df.decimals;
  const [lo, hi] = loose
    ? [(Number(df.mag) - 0.5) * unit, (Number(df.mag) + 1) * unit]
    : toNumber(interval(df, rounding));
  const steps = loose ? 12 : 4;
  return Array.from({ length: steps + 1 }, (_, k) => Math.max(lo + (k / steps) * (hi - lo), 1e-6));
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
 * so the ends of its interval give the ends of the range. With looseDf, the df
 * may have been rounded or cut off when printed.
 */
export function recomputeP(input: PInput, rounding: Rounding, looseDf = false): Range {
  const [lo, hiRaw] = toNumber(interval(input.statistic, rounding));
  const hi = input.test === 'r' ? Math.min(1, hiRaw) : hiRaw;
  const a = input.df1 ? dfPoints(input.df1, rounding, looseDf) : [0];
  const b = input.df2 ? dfPoints(input.df2, rounding, looseDf) : [0];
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
