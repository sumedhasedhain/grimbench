/**
 * Exact handling of reported numbers. A reported value is kept as an integer count of units in its
 * last printed place, so "5.20" (520 hundredths) and "5.2" (52 tenths) stay different claims and no
 * check that decides consistency ever depends on binary floating point.
 */

export interface Reported {
  /** Absolute value in units of the last reported decimal place. */
  mag: bigint;
  negative: boolean;
  decimals: number;
  text: string;
}

export const ROUNDINGS = {
  either: 'Up or down at 5 (permissive)',
  'half-up': 'Half up (away from zero)',
  'half-even': 'Half to even',
  truncate: 'Truncated (digits cut off)',
} as const;
export type Rounding = keyof typeof ROUNDINGS;

export const MAX_DECIMALS = 10;

/** The unrounded magnitudes that would be printed as a reported value: lo/den to hi/den. */
export interface Interval {
  lo: bigint;
  hi: bigint;
  den: bigint;
  loClosed: boolean;
  hiClosed: boolean;
}

/** Parses a plain decimal. Returns a message instead when the text is not one. */
export function parseReported(input: string): Reported | string {
  const text = input.trim().replace(/^[\u2212\u2013]/, '-');
  if (/^[+-]?\d*,\d+$/.test(text)) {
    return `"${clip(input)}" contains a comma. Use a point for decimals and no thousands separators.`;
  }
  const m = /^([+-]?)(\d*)(?:\.(\d+))?$/.exec(text);
  if (!m || (!m[2] && !m[3])) return `"${clip(input)}" is not a plain number such as 3.45.`;
  const int = m[2] ?? '';
  const frac = m[3] ?? '';
  if (int.length > 12 || frac.length > MAX_DECIMALS) {
    return `"${clip(input)}" has too many digits (limit: 12 before and ${MAX_DECIMALS} after the point).`;
  }
  const mag = BigInt(int + frac);
  return { mag, negative: m[1] === '-' && mag > 0n, decimals: frac.length, text };
}

export const clip = (s: string) => (s.length > 40 ? s.slice(0, 40) + '...' : s);

/**
 * Every convention here treats positive and negative numbers alike, so the interval is for the
 * magnitude. A reported zero covers small values of both signs, whose samples are mirror images of
 * each other, so looking at magnitudes loses nothing.
 */
export function interval(v: Reported, rounding: Rounding): Interval {
  const den = 2n * 10n ** BigInt(v.decimals);
  const mid = 2n * v.mag;
  if (rounding === 'truncate') {
    return { lo: mid, hi: mid + 2n, den, loClosed: true, hiClosed: false };
  }
  const even = v.mag % 2n === 0n;
  const zero = v.mag === 0n;
  return {
    lo: zero ? 0n : mid - 1n,
    hi: mid + 1n,
    den,
    loClosed: zero || rounding !== 'half-even' || even,
    hiClosed: rounding === 'either' || (rounding === 'half-even' && even),
  };
}

export function floorDiv(a: bigint, b: bigint): bigint {
  const q = a / b;
  return a % b !== 0n && a < 0n !== b < 0n ? q - 1n : q;
}
export const ceilDiv = (a: bigint, b: bigint) => -floorDiv(-a, b);

/** Smallest and largest integers in the interval lo/den..hi/den (empty when first > last). */
export function integersIn(i: Interval): [first: bigint, last: bigint] {
  return [
    i.loClosed ? ceilDiv(i.lo, i.den) : floorDiv(i.lo, i.den) + 1n,
    i.hiClosed ? floorDiv(i.hi, i.den) : ceilDiv(i.hi, i.den) - 1n,
  ];
}

export const toNumber = (i: Interval): [number, number] => [
  Number(i.lo) / Number(i.den),
  Number(i.hi) / Number(i.den),
];

/** Rounds num/den (num >= 0) to a fixed number of decimals, exactly. "either" prints half up. */
export function formatFraction(
  num: bigint,
  den: bigint,
  decimals: number,
  rounding: Rounding = 'half-up',
): string {
  const scaled = num * 10n ** BigInt(decimals);
  let units = scaled / den;
  const twice = 2n * (scaled % den);
  const up =
    rounding === 'truncate'
      ? false
      : rounding === 'half-even'
        ? twice > den || (twice === den && units % 2n === 1n)
        : twice >= den;
  if (up) units += 1n;
  const s = units.toString().padStart(decimals + 1, '0');
  return decimals ? `${s.slice(0, -decimals)}.${s.slice(-decimals)}` : s;
}

/** Prints sqrt(num/den) (num >= 0) with a fixed number of decimals, exactly. */
export function formatRoot(
  num: bigint,
  den: bigint,
  decimals: number,
  rounding: Rounding = 'half-up',
): string {
  const scaled = num * 100n ** BigInt(decimals);
  let units = isqrt(scaled / den);
  const vsHalf = 4n * scaled - (2n * units + 1n) ** 2n * den;
  const tieUp = rounding !== 'half-even' || units % 2n === 1n;
  if (rounding !== 'truncate' && (vsHalf > 0n || (vsHalf === 0n && tieUp))) units += 1n;
  return formatFraction(units, 10n ** BigInt(decimals), decimals);
}

export function isqrt(n: bigint): bigint {
  if (n < 2n) return n;
  let x = 1n << BigInt((n.toString(2).length + 1) >> 1);
  for (;;) {
    const y = (x + n / x) >> 1n;
    if (y >= x) return x;
    x = y;
  }
}
