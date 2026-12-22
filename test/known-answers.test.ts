/** Worked examples from the papers that introduced each test. Page references: docs/methods.md. */
import { describe, expect, it } from 'vitest';
import { checkRow, emptyRow, type Row } from '../src/core/check.ts';
import { interval, parseReported, type Rounding } from '../src/core/decimal.ts';
import { achievable, debit } from '../src/core/descriptives.ts';

const run = (cells: Partial<Row>, rounding: Rounding = 'either', sdFormula = 'sample' as const) =>
  // The papers state what the rows need: whole-number answers, or shares of people, and sample SDs
  checkRow(
    { ...emptyRow(), data: cells.percent ? 'binary' : 'integer', ...cells },
    { rounding, sdFormula },
  );
const verdict = (cells: Partial<Row>, name: string, rounding?: Rounding) =>
  run(cells, rounding).checks.find((c) => c.name === name)?.verdict;

describe('Brown and Heathers (2017), GRIM', () => {
  it('flags the opening example, 5.19 with n = 28, and names 145/28 and 146/28', () => {
    const [grim] = run({ mean: '5.19', n: '28' }).checks;
    expect(grim?.verdict).toBe('inconsistent');
    expect(grim?.nearest).toEqual([
      { fraction: '145/28', exact: '5.1786', printed: '5.18' },
      { fraction: '146/28', exact: '5.2143', printed: '5.21' },
    ]);
  });
  it('flags the control group, 3.87 with n = 27 (104 gives 3.85, 105 gives 3.89)', () => {
    const [grim] = run({ mean: '3.87', n: '27' }).checks;
    expect(grim?.nearest.map((x) => x.printed)).toEqual(['3.85', '3.89']);
  });
  it('flags 6.28 with n = 52, which should be 6.29', () => {
    const [grim] = run({ mean: '6.28', n: '52' }).checks;
    expect(grim?.verdict).toBe('inconsistent');
    expect(grim?.nearest.at(-1)).toMatchObject({ fraction: '327/52', printed: '6.29' });
  });
  it('flags the three-item scale, 3.77 with n = 21, nearest 238/63 = 3.78', () => {
    const [grim] = run({ mean: '3.77', n: '21', items: '3' }).checks;
    expect(grim?.verdict).toBe('inconsistent');
    expect(grim?.nearest.at(-1)).toMatchObject({ fraction: '238/63', printed: '3.78' });
  });
  it('accepts both 3.12 and 3.13 for the exact tie 275/88 unless a stricter rule is chosen', () => {
    // The preprint says a total of 297 gives 3.125; 275/88 = 3.125 exactly (297/88 = 3.375).
    expect(verdict({ mean: '3.12', n: '88' }, 'GRIM')).not.toBe('inconsistent');
    expect(verdict({ mean: '3.13', n: '88' }, 'GRIM')).not.toBe('inconsistent');
    expect(verdict({ mean: '3.12', n: '88' }, 'GRIM', 'half-up')).toBe('inconsistent');
    expect(verdict({ mean: '3.13', n: '88' }, 'GRIM', 'half-even')).toBe('inconsistent');
  });
  it('flags 29.1% of 847 (footnote 4)', () => {
    expect(verdict({ percent: '29.1%', n: '847' }, 'Percentage')).toBe('inconsistent');
  });
  it('truncation: 135/37 = 3.648 may be printed as 3.64', () => {
    expect(verdict({ mean: '3.64', n: '37' }, 'GRIM', 'truncate')).toBe('consistent');
    const [grim] = run({ mean: '3.64', n: '37' }).checks;
    expect(grim?.verdict).toBe('inconsistent');
    expect(grim?.why.join(' ')).toContain('cut off instead of rounded');
  });
  it('says when it has no power: a five-item measure with 25 people', () => {
    expect(verdict({ mean: '3.77', n: '25', items: '5' }, 'GRIM')).toBe('no-power');
    expect(verdict({ mean: '3.77', n: '99' }, 'GRIM')).not.toBe('no-power');
    expect(verdict({ mean: '3.77', n: '100' }, 'GRIM')).toBe('no-power');
  });
});

describe('Anaya (2016), GRIMMER', () => {
  // Population variances for N = 5, Table 1 and the sequence on page 3
  it('reproduces the list of possible variances for N = 5', () => {
    const published = [
      0, 0.16, 0.24, 0.4, 0.56, 0.64, 0.8, 0.96, 1.04, 1.2, 1.36, 1.44, 1.6, 1.76, 1.84, 2, 2.16,
      2.24, 2.4, 2.56, 2.64, 2.8, 2.96, 3.04, 3.2, 3.36, 3.44, 3.6, 3.76, 3.84,
    ];
    const found = new Set<number>();
    for (let t = 0; t < 5; t++) {
      for (let q = 0; q <= 40; q++) {
        if (achievable(5n, BigInt(t), BigInt(q))) found.add((5 * q - t * t) / 25);
      }
    }
    expect([...found].filter((x) => x < 3.9).sort((a, b) => a - b)).toEqual(published);
  });
  it.each([
    // variance, fractional parts of the means that go with it (Table 1)
    [0.16, [0.2, 0.8]],
    [0.24, [0.4, 0.6]],
    [0.4, [0]],
    [0.56, [0.2, 0.8]],
    [0.64, [0.4, 0.6]],
    [1.04, [0.4, 0.6]],
    [1.36, [0.2, 0.8]],
    [1.44, [0.4, 0.6]],
  ])('maps variance %f to the published means', (variance, published) => {
    const means = [0, 1, 2, 3, 4].filter((t) => {
      const q = (variance * 25 + t * t) / 5;
      const whole = Math.round(q);
      return Math.abs(q - whole) < 1e-9 && achievable(5n, BigInt(t), BigInt(whole));
    });
    expect(means.map((t) => t / 5)).toEqual(published);
  });
});

describe('Allard (2018) and the scrutiny package, analytic GRIMMER', () => {
  it.each([
    ['8.9', '2.81', '25', true],
    ['2.6', '2.05', '25', false],
    ['7.2', '2.89', '25', true],
    ['3.6', '3.11', '25', true],
    ['9.2', '7.13', '25', true],
    ['10.4', '2.53', '25', true],
    ['7.3', '3.14', '25', true],
    ['7.3', '2.51', '12', false],
  ])('mean %s SD %s n %s', (mean, sd, n, ok) => {
    expect(run({ mean, sd, n }).overall === 'inconsistent').toBe(!ok);
  });
  it.each([
    ['5.90', '2.19', true],
    ['5.71', '1.42', false],
    ['3.50', '1.81', true],
    ['3.82', '2.43', true],
    ['4.61', '1.92', false],
    ['5.24', '2.51', false],
  ])('n = 40, mean %s SD %s: one item vs three items', (mean, sd, okWithOneItem) => {
    expect(run({ mean, sd, n: '40' }).overall !== 'inconsistent').toBe(okWithOneItem);
    expect(run({ mean, sd, n: '40', items: '3' }).overall).not.toBe('inconsistent');
  });
  it('avoids the false positive of scrutiny issue 80: mean 3.1, n = 16, total 49', () => {
    // 15 threes and one four: total 49 (odd), although 3.1 x 16 rounds to 50 (even)
    expect(run({ mean: '3.1', sd: '0.25', n: '16' }).overall).toBe('consistent');
  });
});

describe('Heathers and Brown (2019), DEBIT', () => {
  const table1: [string, string][] = [
    ['0.53', '0.50'],
    ['0.44', '0.50'],
    ['0.77', '0.42'],
    ['0.19', '0.35'],
    ['0.34', '0.47'],
    ['0.93', '0.25'],
    ['0.12', '0.33'],
  ];
  it.each(table1)('Table 1, N = 163: mean %s SD %s', (mean, sd) => {
    const expected = mean === '0.19' ? 'inconsistent' : 'consistent';
    expect(verdict({ mean, sd, n: '163', data: 'binary' }, 'DEBIT')).toBe(expected);
  });
  it('127 of 280 has an SD of 0.4987', () => {
    const check = run({ mean: '0.4536', sd: '0.4987', n: '280', data: 'binary' }).checks[1];
    expect(check?.verdict).toBe('consistent');
    expect(check?.summary).toContain('127 ones');
  });
  it.each([
    ['0.28', 'inconsistent'],
    ['0.36', 'consistent'],
    ['0.44', 'inconsistent'],
    ['0.52', 'inconsistent'],
  ])('Figure 1, 15 of 100: SD %s is %s', (sd, expected) => {
    expect(verdict({ mean: '0.15', sd, n: '100', data: 'binary' }, 'DEBIT')).toBe(expected);
  });
  it('N = 2500, SD 0.37: the counts 396 to 422 fit the SD, 423 and 395 do not', () => {
    const sd = parseReported('0.37');
    if (typeof sd === 'string') throw new Error(sd);
    const fits = (k: number) => {
      const mean = parseReported((k / 2500).toFixed(4));
      if (typeof mean === 'string') throw new Error(mean);
      return debit(interval(mean, 'half-up'), interval(sd, 'half-up'), 2500n, 'sample') !== null;
    };
    expect([395, 396, 422, 423].map(fits)).toEqual([false, true, true, false]);
  });
});
