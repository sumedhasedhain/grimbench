import { describe, expect, it } from 'vitest';
import { chi2Tail, fTail, normalTail, rTail, tTail } from '../src/core/dist.ts';
import reference from './reference.json' with { type: 'json' };

const near = (actual: number, expected: number, relative = 1e-10) => {
  if (Math.abs(actual - expected) > relative * Math.abs(expected)) {
    expect.fail(`${actual} differs from ${expected}`);
  }
};

describe('normal distribution against Abramowitz and Stegun (1964), p. 954', () => {
  it.each([
    [1.96, 0.97500210485178],
    [2.576, 0.99500246768426498],
    [2.58, 0.99505998424223],
  ])('P(%f) to 14 decimals', (z, p) => expect(1 - normalTail(z)).toBeCloseTo(p, 13));
});

describe('critical values printed in the NIST/SEMATECH e-Handbook, 1.3.6.7', () => {
  // [critical value, df, upper-tail area]; the value is rounded to three decimals
  const brackets = (tail: (x: number) => number, x: number, area: number) => {
    expect(tail(x - 0.0005)).toBeGreaterThanOrEqual(area);
    expect(tail(x + 0.0005)).toBeLessThanOrEqual(area);
  };
  it.each([
    [12.706, 1, 0.025],
    [2.92, 2, 0.05],
    [2.571, 5, 0.025],
    [3.169, 10, 0.005],
    [2.042, 30, 0.025],
    [3.174, 100, 0.001],
  ])('t = %f, df = %i', (x, df, area) => brackets((v) => tTail(v, df), x, area));
  it.each([
    [3.841, 1, 0.05],
    [9.21, 2, 0.01],
    [11.07, 5, 0.05],
    [29.588, 10, 0.001],
    [43.773, 30, 0.05],
    [124.342, 100, 0.05],
  ])('chi-square = %f, df = %i', (x, df, area) => brackets((v) => chi2Tail(v, df), x, area));
  it.each([
    [161.448, 1, 1, 0.05],
    [19.164, 3, 2, 0.05],
    [5.05, 5, 5, 0.05],
    [2.978, 10, 10, 0.05],
    [2.922, 3, 30, 0.05],
  ])('F = %f, df = %i, %i', (x, a, b, area) => brackets((v) => fTail(v, a, b), x, area));
});

describe('closed forms', () => {
  it('t with 1 and 2 df', () => {
    for (const t of [0.1, 1, 3.3, 40]) {
      near(tTail(t, 1), Math.atan2(1, t) / Math.PI);
      const s = Math.sqrt(2 + t * t);
      near(tTail(t, 2), 1 / (s * (s + t)));
    }
  });
  it('chi-square with 2 df, F with 2 numerator df, and F = t squared', () => {
    for (const x of [0.01, 1, 9, 200]) {
      near(chi2Tail(x, 2), Math.exp(-x / 2));
      near(fTail(x, 2, 30), (1 + x / 15) ** -15);
      near(fTail(x, 1, 17), 2 * tTail(Math.sqrt(x), 17));
    }
  });
});

describe('mpmath at 50 digits (scripts/reference.py)', () => {
  const functions: Record<string, (...args: number[]) => number> = {
    t: tTail,
    F: fTail,
    chi2: chi2Tail,
    z: normalTail,
    r: rTail,
  };
  it(`${reference.length} points agree to a relative error of 1e-10`, () => {
    for (const { test, args, p } of reference) near(functions[test]!(...args), Number(p));
  });
  it('stays within 1e-8 at the largest supported df', () => {
    // t with a million df against the normal plus its first-order correction (A&S 26.7.8)
    const z = 1.96;
    const density = Math.exp((-z * z) / 2) / Math.sqrt(2 * Math.PI);
    near(tTail(z, 1e6), normalTail(z) + (density * (z ** 3 + z)) / 4e6, 1e-8);
  });
});
