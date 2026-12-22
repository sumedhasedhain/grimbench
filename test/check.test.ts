import { describe, expect, it } from 'vitest';
import { checkRow, emptyRow, type Row } from '../src/core/check.ts';
import { ROUNDINGS, type Rounding } from '../src/core/decimal.ts';
import { chi2Tail, fTail, normalTail, rTail, tTail } from '../src/core/dist.ts';

/** Rows here state their data type and tails; test/no-assumptions.test.ts covers rows that do not. */
const run = (cells: Partial<Row>, rounding: Rounding = 'either', sdFormula = 'sample') =>
  checkRow(
    {
      ...emptyRow(),
      ...(cells.mean ? { data: 'integer' } : cells.percent ? { data: 'binary' } : {}),
      ...(cells.test ? { tails: 'two' } : {}),
      ...cells,
    },
    { rounding, sdFormula: sdFormula as 'sample' | 'population' },
  );

describe('unusable input is reported, never flagged as inconsistent', () => {
  it.each<[Partial<Row>, string, RegExp]>([
    [{ mean: '5,19', n: '28' }, 'mean', /comma/],
    [{ mean: 'abc', n: '28' }, 'mean', /plain number/],
    [{ mean: '1e5', n: '28' }, 'mean', /plain number/],
    [{ mean: '.', n: '28' }, 'mean', /plain number/],
    [{ mean: '1.12345678901', n: '28' }, 'mean', /too many digits/],
    [{ mean: '5.19', n: '0' }, 'n', /whole number/],
    [{ mean: '5.19', n: '28.5' }, 'n', /whole number/],
    [{ mean: '5.19', n: '1,200' }, 'n', /comma/],
    [{ mean: '5.19', n: '99999999' }, 'n', /whole number/],
    [{ mean: '5.19', n: '28', sd: '-1.0' }, 'sd', /negative/],
    [{ percent: '129.1', n: '28' }, 'percent', /between 0 and 100/],
    [{ mean: '5.19', n: '28', data: 'binary' }, 'mean', /between 0 and 1/],
    [{ mean: '5.19', n: '28', data: 'fuzzy' }, 'data', /not a data type/],
    [{ test: 'w', statistic: '3', p: '.05' }, 'test', /not a test/],
    [{ test: 'F', df1: '1', df2: '9', statistic: '-3', p: '.05' }, 'statistic', /negative/],
    [{ test: 'r', df1: '9', statistic: '1.2', p: '.05' }, 'statistic', /between -1 and 1/],
    [{ test: 't', df1: '0', statistic: '1.2', p: '.05' }, 'df1', /above 0/],
    [{ test: 't', df1: '9', statistic: '1.2', p: '1.05' }, 'p', /between 0 and 1/],
    [{ test: 't', df1: '9', statistic: '1.2', p: 'n.s.' }, 'p', /Write p as/],
    [{ test: 't', df1: '9', statistic: '1.2', p: '.05', tails: 'three' }, 'tails', /one or two/],
  ])('%o', (cells, column, message) => {
    const result = run(cells);
    expect(result.overall).toBe('invalid');
    expect(result.checks).toEqual([]);
    expect(result.errors[0]?.column).toBe(column);
    expect(result.errors[0]?.message).toMatch(message);
  });
});

describe('missing information leads to "not checked"', () => {
  it.each<Partial<Row>>([
    { mean: '5.19' },
    { sd: '1.2', n: '20' },
    { percent: '12.5' },
    { n: '20' },
    { mean: '71.35', n: '28', data: 'continuous' },
    { test: 't', p: '.05' },
    { test: 't', statistic: '2.1', p: '.05' },
    { test: 'F', statistic: '2.1', df1: '2', p: '.05' },
    { p: '.05' },
  ])('%o', (cells) => expect(run(cells).overall).toBe('not-checked'));

  it('leaves an empty or label-only row empty', () => {
    expect(run({ label: 'Table 2' }).overall).toBe('empty');
  });
  it('still reports the recomputed p when none was given', () => {
    const [check] = run({ test: 'z', statistic: '1.96' }).checks;
    expect(check?.recomputed?.[0]).toBeCloseTo(0.0494, 3);
    expect(check?.verdict).toBe('not-checked');
  });
  it('does not judge a single observation by its SD', () => {
    expect(run({ mean: '4', sd: '1.00', n: '1' }).checks[1]?.verdict).toBe('not-checked');
  });
  it('gives no verdict when the search would be too large', () => {
    const [, hard] = run({ mean: '1', sd: '0.01', n: '9000001', data: 'binary' }).checks;
    expect(hard?.verdict).toBe('not-checked');
  });
});

describe('every flag comes with innocent causes and the arithmetic', () => {
  it.each<Partial<Row>>([
    { mean: '5.19', n: '28' },
    { mean: '2.6', sd: '2.05', n: '25' },
    { mean: '0.19', sd: '0.35', n: '163', data: 'binary' },
    { percent: '29.1', n: '847' },
    { test: 'F', df1: '2', df2: '61', statistic: '2.41', p: '.041' },
  ])('%o', (cells) => {
    const flagged = run(cells).checks.filter((c) => c.verdict === 'inconsistent');
    expect(flagged).toHaveLength(1);
    expect(flagged[0]!.causes.length).toBeGreaterThanOrEqual(3);
    expect(flagged[0]!.why.length + flagged[0]!.nearest.length).toBeGreaterThan(0);
    expect(JSON.stringify(flagged)).not.toMatch(/fraud|misconduct|fabricat|fake|suspicious/i);
  });
});

describe('details that prevent false flags', () => {
  it('handles negative means like positive ones', () => {
    expect(run({ mean: '-5.18', n: '28' }).overall).toBe('consistent');
    const [grim] = run({ mean: '\u22125.19', n: '28' }).checks;
    expect(grim?.verdict).toBe('inconsistent');
    expect(grim?.nearest.map((x) => x.printed)).toEqual(['-5.18', '-5.21']);
  });
  it('treats 5.2 and 5.20 as different claims', () => {
    expect(run({ mean: '5.2', n: '7' }).overall).toBe('inconsistent');
    expect(run({ mean: '5.1', n: '7' }).overall).toBe('consistent'); // 36/7 = 5.143
    expect(run({ mean: '5.10', n: '7' }).overall).toBe('inconsistent');
  });
  it('mentions the other SD formula when it explains the value', () => {
    // 1, 2, 3, 4, 4: sample SD 1.30, population SD 1.17
    expect(run({ mean: '2.80', sd: '1.30', n: '5' }).overall).toBe('consistent');
    expect(run({ mean: '2.80', sd: '1.17', n: '5' }, 'either', 'population').overall).toBe(
      'consistent',
    );
    const flagged = run({ mean: '2.80', sd: '1.17', n: '5' }).checks[1];
    expect(flagged?.verdict).toBe('inconsistent');
    expect(flagged?.why).toContain('The SD does fit if it was computed by dividing by n.');
  });
  it('offers nearest SDs that are themselves consistent', () => {
    const near = run({ mean: '2.6', sd: '2.05', n: '25' }).checks[1]!.nearest;
    expect(near).toHaveLength(2);
    for (const { printed } of near) {
      expect(run({ mean: '2.6', sd: printed, n: '25' }).overall).toBe('consistent');
    }
  });
  it('offers nearest SDs that are consistent under every convention (GRIMMER and DEBIT)', () => {
    let seen = 0;
    for (const rounding of Object.keys(ROUNDINGS) as Rounding[]) {
      for (let s = 0; s < 260; s += 1) {
        const sd = (s / 100).toFixed(2);
        for (const cells of [
          { mean: '2.6', n: '25' },
          { mean: '2.75', n: '8' },
          { mean: '1.33', n: '3' },
          { mean: '2.17', n: '6', items: '2' },
          ...(s <= 60 ? [{ mean: '0.01', n: '400', data: 'binary' }] : []),
          ...(s <= 60 ? [{ mean: '0.5', n: '13', data: 'binary' }] : []),
        ]) {
          for (const near of run({ ...cells, sd }, rounding).checks[1]?.nearest ?? []) {
            seen++;
            const again = run({ ...cells, sd: near.printed }, rounding).checks[1];
            if (again?.verdict === 'inconsistent') {
              expect.fail(`${JSON.stringify(cells)} ${sd} -> ${near.printed} ${rounding}`);
            }
          }
        }
      }
    }
    expect(seen).toBeGreaterThan(1000);
  });
  it('explains an SD that falls into a gap between possible binary SDs', () => {
    // 2 to 6 ones among 400 give .0706, .0864, .0996, .1113 and .1218
    const check = run({ mean: '0.01', sd: '0.08', n: '400', data: 'binary' }).checks[1]!;
    expect(check.verdict).toBe('inconsistent');
    expect(check.nearest.map((x) => x.exact)).toEqual(['0.0706', '0.0864']);
    expect(check.why.join(' ')).toContain('0.08 falls between two neighbouring values');
  });
  it('offers nearest means and percentages that are themselves consistent', () => {
    for (let m = 100; m < 200; m++) {
      for (const n of ['7', '28', '61', '88']) {
        for (const rounding of Object.keys(ROUNDINGS) as Rounding[]) {
          const mean = (m / 100).toFixed(2);
          for (const near of run({ mean, n }, rounding).checks[0]!.nearest) {
            expect(run({ mean: near.printed, n }, rounding).overall).toBe('consistent');
          }
        }
      }
    }
  });
});

describe('p-values', () => {
  it.each<[Partial<Row>, string]>([
    [{ test: 't', df1: '53', statistic: '3.56', p: '< .001' }, 'consistent'], // Brown & Heathers
    [{ test: 't', df1: '28', statistic: '2.20', p: '.03' }, 'inconsistent'],
    [{ test: 't', df1: '28', statistic: '2.20', p: '.036' }, 'consistent'],
    [{ test: 't', df1: '28', statistic: '-2.20', p: '.036' }, 'consistent'],
    [{ test: 't', df1: '28', statistic: '2.20', p: '.018', tails: 'one' }, 'consistent'],
    [{ test: 't', df1: '28', statistic: '-2.20', p: '.982', tails: 'one' }, 'consistent'],
    [{ test: 't', df1: '28', statistic: '0.00', p: '1.00' }, 'consistent'],
    [{ test: 'z', statistic: '0.0', p: '.97' }, 'consistent'],
    [{ test: 'r', df1: '10', statistic: '1.00', p: '< .001' }, 'consistent'],
    [{ test: 'chi2', df1: '2', statistic: '25.1', p: '.000' }, 'consistent'],
    [{ test: 'x2', df1: '2', statistic: '5.99', p: '>.05' }, 'consistent'],
    [{ test: '\u03c7\u00b2', df1: '2', statistic: '9.99', p: '>.05' }, 'inconsistent'],
    [{ test: 'F', df1: '1.00', df2: '20', statistic: '4.35', p: '.05' }, 'consistent'],
    [{ test: 'z', statistic: '1.2', p: '<.05' }, 'inconsistent'],
  ])('%o is %s', (cells, expected) => expect(run(cells).overall).toBe(expected));

  it('points out a match with the other number of tails', () => {
    const [check] = run({ test: 't', df1: '28', statistic: '2.20', p: '.018' }).checks;
    expect(check?.verdict).toBe('inconsistent');
    expect(check?.why.join()).toContain('one-tailed');
  });

  it('says when rounded degrees of freedom explain a mismatch', () => {
    // Welch t = 3.00 with 4.6 df gives p = .0332; with 5 df it would be .0301
    const cells = { test: 't', statistic: '3.00', p: '.033' };
    expect(run({ ...cells, df1: '4.6' }).overall).toBe('consistent');
    const [check] = run({ ...cells, df1: '5' }).checks;
    expect(check?.verdict).toBe('depends');
    expect(check?.why.join(' ')).toContain('were rounded or cut off');
  });

  it('never flags a correctly rounded report (6,000 simulated results)', () => {
    let seed = 99;
    const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    const cut = (x: number, d: number) => (Math.floor(x * 10 ** d) / 10 ** d).toFixed(d);
    for (let i = 0; i < 6000; i++) {
      const test = ['t', 'F', 'chi2', 'z', 'r'][i % 5]!;
      const welch = i % 3 === 0;
      const df1 = 1 + random() * (test === 'F' ? 6 : 150);
      const df2 = 2 + random() * 200;
      const a = welch ? df1 : Math.floor(df1);
      const b = welch ? df2 : Math.floor(df2);
      const x = test === 'r' ? random() * 0.9 : random() * (test === 'chi2' ? 2 * a + 4 : 5);
      const p = {
        t: () => 2 * tTail(x, a),
        F: () => fTail(x, a, b),
        chi2: () => chi2Tail(x, a),
        z: () => 2 * normalTail(x),
        r: () => 2 * rTail(x, a),
      }[test]!();
      const d = 1 + (i % 3);
      for (const [rounding, print] of [
        ['either', (v: number, k: number) => v.toFixed(k)],
        ['truncate', cut],
      ] as const) {
        const cells = {
          test,
          statistic: print(x, d),
          p: print(p, 2 + (i % 2)),
          df1: test === 'z' ? '' : print(a, welch ? 2 : 0),
          df2: test === 'F' ? print(b, welch ? 2 : 0) : '',
        };
        const result = run(cells, rounding);
        if (result.overall !== 'consistent') {
          expect.fail(`${JSON.stringify(cells)}: ${JSON.stringify(result)} true p ${p}`);
        }
      }
    }
  });
});
