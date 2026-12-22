/**
 * Upper-tail probabilities. Formulas: NIST Digital Library of Mathematical Functions, chapter 5
 * (log-gamma), section 8.7 and 8.9 (incomplete gamma), section 8.17 (incomplete beta). The upper
 * tail is always computed directly, never as 1 - lower, so tiny p-values keep their precision.
 */

const LN_SQRT_2PI = 0.9189385332046727;
const TINY = 1e-300;
const EPS = 1e-16;
const MAX_ITERATIONS = 200_000;

/** ln Gamma(x) minus the leading Stirling terms (DLMF 5.11.1), for x >= 15. */
function stirling(x: number): number {
  const y = 1 / (x * x);
  return (
    (1 / 12 -
      y * (1 / 360 - y * (1 / 1260 - y * (1 / 1680 - y * (1 / 1188 - (y * 691) / 360360))))) /
    x
  );
}

export function lnGamma(x: number): number {
  let product = 1;
  while (x < 15) product *= x++;
  return (x - 0.5) * Math.log(x) - x + LN_SQRT_2PI + stirling(x) - Math.log(product);
}

/** ln B(a, b), arranged so that large arguments do not cancel. */
function lnBeta(a: number, b: number): number {
  const [p, q] = a < b ? [a, b] : [b, a];
  if (q < 15) return lnGamma(p) + lnGamma(q) - lnGamma(p + q);
  const tail = stirling(q) - stirling(p + q);
  if (p < 15) {
    return lnGamma(p) + tail + p - p * Math.log(p + q) + (q - 0.5) * Math.log1p(-p / (p + q));
  }
  return (
    -0.5 * Math.log(q) +
    LN_SQRT_2PI +
    stirling(p) +
    tail +
    (p - 0.5) * Math.log(p / (p + q)) +
    q * Math.log1p(-p / (p + q))
  );
}

/** Evaluates a continued fraction b0 + a1/(b1 + a2/(b2 + ...)) by the modified Lentz method. */
function lentz(b0: number, term: (i: number) => [a: number, b: number]): number {
  let f = b0 || TINY;
  let c = f;
  let d = 0;
  for (let i = 1; i <= MAX_ITERATIONS; i++) {
    const [a, b] = term(i);
    d = 1 / (b + a * d || TINY);
    c = b + a / c || TINY;
    const delta = c * d;
    f *= delta;
    if (Math.abs(delta - 1) < EPS * 4) return f;
  }
  throw new Error('The probability calculation did not converge.');
}

/** Regularized incomplete beta I_x(a, b). y must be 1 - x, passed in to keep its precision. */
export function incompleteBeta(a: number, b: number, x: number, y: number): number {
  if (x <= 0) return 0;
  if (y <= 0) return 1;
  // DLMF 8.17.22 converges quickly for x < (a+1)/(a+b+2); otherwise use I_x(a,b) = 1 - I_y(b,a).
  if (x > (a + 1) / (a + b + 2)) return 1 - incompleteBeta(b, a, y, x);
  const lnX = x < 0.5 ? Math.log(x) : Math.log1p(-y);
  const lnY = y < 0.5 ? Math.log(y) : Math.log1p(-x);
  const front = Math.exp(a * lnX + b * lnY - lnBeta(a, b)) / a;
  const fraction = lentz(1, (i) => {
    const m = i >> 1;
    const d =
      i % 2 === 0
        ? (m * (b - m) * x) / ((a + 2 * m - 1) * (a + 2 * m))
        : (-(a + m) * (a + b + m) * x) / ((a + 2 * m) * (a + 2 * m + 1));
    return [d, 1];
  });
  return front / fraction;
}

/** Regularized upper incomplete gamma Q(a, x). */
export function upperGamma(a: number, x: number): number {
  if (x <= 0) return 1;
  const front = Math.exp(a * Math.log(x) - x - lnGamma(a));
  if (x < a + 1) {
    let term = 1 / a;
    let sum = term;
    for (let n = 1; term > sum * EPS && n < MAX_ITERATIONS; n++) {
      term *= x / (a + n);
      sum += term;
    }
    return Math.max(0, 1 - front * sum);
  }
  return front / lentz(x + 1 - a, (i) => [-i * (i - a), x + 2 * i + 1 - a]);
}

/** P(Z > z), z >= 0 */
export const normalTail = (z: number) => upperGamma(0.5, (z * z) / 2) / 2;

/** P(T > t), t >= 0 */
export function tTail(t: number, df: number): number {
  const s = t * t + df;
  return incompleteBeta(df / 2, 0.5, df / s, (t * t) / s) / 2;
}

/** P(F > f), f >= 0 */
export function fTail(f: number, df1: number, df2: number): number {
  const s = df1 * f + df2;
  return incompleteBeta(df2 / 2, df1 / 2, df2 / s, (df1 * f) / s);
}

/** P(X > x), x >= 0 */
export const chi2Tail = (x: number, df: number) => upperGamma(df / 2, x / 2);

/** P(R > r) for a Pearson correlation with df = n - 2, 0 <= r <= 1 */
export const rTail = (r: number, df: number) =>
  incompleteBeta(df / 2, 0.5, (1 - r) * (1 + r), r * r) / 2;
