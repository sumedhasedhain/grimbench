/**
 * GRIM, GRIMMER, DEBIT and the percentage check. All decisions use BigInt arithmetic.
 * Sources and proofs: docs/methods.md.
 */
import {
  ceilDiv,
  floorDiv,
  formatFraction,
  formatRoot,
  integersIn,
  interval,
  isqrt,
  type Interval,
  type Reported,
  type Rounding,
} from './decimal.ts';

export type SdFormula = 'sample' | 'population';

/** Upper limit on the combinations examined per row; beyond it the answer is "unknown". */
export const SEARCH_LIMIT = 50_000;
export interface Budget {
  left: number;
}
export const newBudget = (): Budget => ({ left: SEARCH_LIMIT });

/** GRIM: totals T such that T / cells, once rounded, is the reported magnitude. */
export function totals(mean: Interval, cells: bigint): [first: bigint, last: bigint] {
  return integersIn({ ...mean, lo: mean.lo * cells, hi: mean.hi * cells });
}

/** True when the spacing 1/cells is no coarser than the reported precision. */
export const grimHasNoPower = (cells: bigint, decimals: number) => cells >= 10n ** BigInt(decimals);

const isSquare = (n: bigint) => n >= 0n && isqrt(n) ** 2n === n;

/** Legendre: n is a sum of three squares unless n = 4^a (8b + 7). */
function isSumOfThreeSquares(n: bigint): boolean {
  if (n < 0n) return false;
  while (n > 0n && n % 4n === 0n) n /= 4n;
  return n % 8n !== 7n;
}

/** Least possible sum of squares of n integers with total T: values as equal as possible. */
export function minSquares(n: bigint, total: bigint): bigint {
  const low = floorDiv(total, n);
  const extra = total - low * n;
  return (n - extra) * low * low + extra * (low + 1n) * (low + 1n);
}

/**
 * Can n integers have sum `total` and sum of squares `squares`? Exact for every n; returns null only
 * when the search for n = 3 runs out of budget.
 */
export function achievable(
  n: bigint,
  total: bigint,
  squares: bigint,
  budget: Budget = newBudget(),
): boolean | null {
  if ((squares - total) % 2n !== 0n || squares < minSquares(n, total)) return false;
  if (n >= 5n) return true;
  if (n === 4n) {
    if (total % 2n !== 0n) return true;
    return isSumOfThreeSquares(squares - (total / 2n) ** 2n);
  }
  if (n === 3n) {
    // (x - total/3)^2 <= (2/3)(squares - total^2/3), i.e. (3x - total)^2 <= 2(3 squares - total^2)
    const reach = isqrt(2n * (3n * squares - total * total));
    for (let x = ceilDiv(total - reach, 3n); 3n * x <= total + reach; x++) {
      if (budget.left-- <= 0) return null;
      const rest = total - x;
      if (isSquare(2n * (squares - x * x) - rest * rest)) return true;
    }
    return false;
  }
  if (n === 2n) return isSquare(2n * squares - total * total);
  return squares === total * total;
}

export interface GrimmerInput {
  mean: Interval;
  sd: Interval;
  n: bigint;
  items: bigint;
  formula: SdFormula;
}

/** variance = (n Q - T^2) / (divisor * items^2) */
const divisor = (n: bigint, formula: SdFormula) => (formula === 'sample' ? n * (n - 1n) : n * n);

/** Integers Q for which a sample with total T would have an SD inside the reported interval. */
export function squaresRange(g: GrimmerInput, total: bigint): [bigint, bigint] {
  const scale = divisor(g.n, g.formula) * g.items * g.items;
  const den2 = g.sd.den * g.sd.den;
  const shift = total * total * den2;
  return integersIn({
    ...g.sd,
    lo: g.sd.lo * g.sd.lo * scale + shift,
    hi: g.sd.hi * g.sd.hi * scale + shift,
    den: den2 * g.n,
  });
}

export interface Witness {
  total: bigint;
  squares: bigint;
}

/** Finds a total and a sum of squares that reproduce both values; null if none; or 'unknown'. */
export function grimmer(g: GrimmerInput, budget: Budget = newBudget()): Witness | null | 'unknown' {
  const [first, last] = totals(g.mean, g.n * g.items);
  for (let total = first; total <= last; total++) {
    if (budget.left-- <= 0) return 'unknown';
    const [from, to] = squaresRange(g, total);
    const min = minSquares(g.n, total);
    let q = from > min ? from : min;
    if ((q - total) % 2n !== 0n) q += 1n;
    for (; q <= to; q += 2n) {
      if (budget.left-- <= 0) return 'unknown';
      const ok = achievable(g.n, total, q, budget);
      if (ok === null) return 'unknown';
      if (ok) return { total, squares: q };
    }
  }
  return null;
}

/** How many consecutive integers fit in the interval for Q; 2 or more always include both parities. */
export function grimmerHasNoPower(g: GrimmerInput): boolean {
  const scale = divisor(g.n, g.formula) * g.items * g.items;
  const width = (g.sd.hi * g.sd.hi - g.sd.lo * g.sd.lo) * scale;
  return g.n >= 5n && width >= 2n * g.sd.den * g.sd.den * g.n;
}

/** The SD of a sample, printed exactly at a given precision. */
export function printSd(
  g: Pick<GrimmerInput, 'n' | 'items' | 'formula'>,
  w: Witness,
  decimals: number,
  rounding?: Rounding,
): string {
  const spread = g.n * w.squares - w.total * w.total;
  return formatRoot(spread, divisor(g.n, g.formula) * g.items * g.items, decimals, rounding);
}

/** Achievable SDs closest to the reported interval from below and above, over all allowed totals. */
export function nearestSds(
  g: GrimmerInput,
  budget: Budget = newBudget(),
): { below?: Witness; above?: Witness } {
  const [first, last] = totals(g.mean, g.n * g.items);
  const out: { below?: Witness; above?: Witness } = {};
  // n Q - T^2 orders the candidates by SD without computing a square root
  const spread = (w: Witness) => g.n * w.squares - w.total * w.total;
  for (let total = first; total <= last && budget.left > 0; total++) {
    const [from, to] = squaresRange(g, total);
    const min = minSquares(g.n, total);
    let q = from - 1n;
    if ((q - total) % 2n !== 0n) q -= 1n;
    for (; q >= min && budget.left-- > 0; q -= 2n) {
      if (!achievable(g.n, total, q, budget)) continue;
      const w = { total, squares: q };
      if (!out.below || spread(w) > spread(out.below)) out.below = w;
      break;
    }
    q = to + 1n > min ? to + 1n : min;
    if ((q - total) % 2n !== 0n) q += 1n;
    for (; budget.left-- > 0; q += 2n) {
      if (!achievable(g.n, total, q, budget)) continue;
      const w = { total, squares: q };
      if (!out.above || spread(w) < spread(out.above)) out.above = w;
      break;
    }
  }
  return out;
}

/** DEBIT: a count k of ones that reproduces both the mean k/n and the SD; null if none. */
export function debit(
  mean: Interval,
  sd: Interval,
  n: bigint,
  formula: SdFormula,
  budget: Budget = newBudget(),
): bigint | null | 'unknown' {
  const [first, last] = totals(mean, n);
  const den2 = sd.den * sd.den;
  const lo = sd.lo * sd.lo * divisor(n, formula);
  const hi = sd.hi * sd.hi * divisor(n, formula);
  for (let k = first; k <= last && k <= n; k++) {
    if (budget.left-- <= 0) return 'unknown';
    const v = k * (n - k) * den2;
    if ((sd.loClosed ? v >= lo : v > lo) && (sd.hiClosed ? v <= hi : v < hi)) return k;
  }
  return null;
}

/** The counts whose SDs lie closest to the reported interval, among those that fit the mean. */
export function nearestCounts(
  mean: Interval,
  sd: Interval,
  n: bigint,
  formula: SdFormula,
): { lowest: bigint; highest: bigint; below?: bigint; above?: bigint } {
  const [first, last] = totals(mean, n);
  const middle = sd.lo * sd.lo * divisor(n, formula);
  const out: { lowest: bigint; highest: bigint; below?: bigint; above?: bigint } = {
    lowest: first,
    highest: first,
  };
  const spread = (k: bigint) => k * (n - k);
  for (let k = first; k <= last && k <= n; k++) {
    const v = spread(k);
    if (v < spread(out.lowest)) out.lowest = k;
    if (v > spread(out.highest)) out.highest = k;
    // Called only when no count fits, so each one lies entirely below or above the interval
    if (v * sd.den * sd.den <= middle) {
      if (out.below === undefined || v > spread(out.below)) out.below = k;
    } else if (out.above === undefined || v < spread(out.above)) out.above = k;
  }
  return out;
}

/** The achievable fractions on either side of a reported value: k/cells below and above. */
export function neighbours(mean: Interval, cells: bigint): [below: bigint, above: bigint] {
  const [first, last] = totals(mean, cells);
  return first > last ? [last, first] : [first, last];
}

/** Interval for a percentage expressed as a proportion. */
export function percentInterval(v: Reported, rounding: Rounding): Interval {
  const i = interval(v, rounding);
  return { ...i, den: i.den * 100n };
}

/** Prints num/den (possibly negative) at a given precision. */
export function printFraction(
  num: bigint,
  den: bigint,
  decimals: number,
  negative: boolean,
  rounding?: Rounding,
): string {
  const s = formatFraction(num, den, decimals, rounding);
  return negative && /[1-9]/.test(s) ? `-${s}` : s;
}
