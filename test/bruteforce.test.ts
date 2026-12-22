import { describe, expect, it } from 'vitest';
import { interval, parseReported, ROUNDINGS, type Rounding } from '../src/core/decimal.ts';
import {
  achievable,
  debit,
  grimHasNoPower,
  grimmer,
  grimmerHasNoPower,
  totals,
  type SdFormula,
} from '../src/core/descriptives.ts';
import { allSamples, asText, printRatio, PRINTERS, printRoot } from './oracle.ts';

const conventions = Object.keys(ROUNDINGS) as Rounding[];
const formulas: SdFormula[] = ['sample', 'population'];
const at = (units: number, d: number, r: Rounding) => {
  const v = parseReported(asText(units, d));
  if (typeof v === 'string') throw new Error(v);
  return interval(v, r);
};

describe('GRIM against enumeration', () => {
  it.each(conventions)('agrees for every mean, n up to 130, 0-2 decimals (%s)', (rounding) => {
    for (const d of [0, 1, 2]) {
      for (let cells = 1; cells <= 130; cells++) {
        const printable = new Set<number>();
        for (let t = 0; t <= 2 * cells; t++) {
          for (const how of PRINTERS[rounding]!) printable.add(printRatio(t, cells, d, how));
        }
        for (let m = 0; m < 10 ** d * 1.5; m++) {
          const [a, b] = totals(at(m, d, rounding), BigInt(cells));
          if (a <= b !== printable.has(m)) {
            expect.fail(`${asText(m, d)} n=${cells} ${rounding}: got ${a <= b}`);
          }
          if (grimHasNoPower(BigInt(cells), d) && !printable.has(m)) {
            expect.fail(`claimed no power but ${asText(m, d)} is unreachable at ${cells}`);
          }
        }
        // ... and when power is claimed, something really is unreachable
        if (!grimHasNoPower(BigInt(cells), d) && rounding !== 'either') {
          let missing = 0;
          for (let m = 0; m < 10 ** d; m++) if (!printable.has(m)) missing++;
          expect(missing).toBeGreaterThan(0);
        }
      }
    }
  });
});

describe('sums of squares', () => {
  it.each([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])('achievable() is exact for n = %i', (n) => {
    const maxQ = n <= 4 ? 150 : 70;
    const samples = allSamples(n, maxQ);
    for (let t = -n; t <= 2 * n; t++) {
      for (let q = 0; q <= maxQ; q++) {
        const truth = samples.get(t)?.has(q) ?? false;
        if (achievable(BigInt(n), BigInt(t), BigInt(q)) !== truth) {
          expect.fail(`n=${n} T=${t} Q=${q}: truth ${truth}`);
        }
      }
    }
  });
});

describe('GRIMMER against enumeration', () => {
  const cases: [n: number, items: number, dMean: number, dSd: number][] = [];
  for (const n of [2, 3, 4, 5, 6, 7, 8, 9]) {
    cases.push([n, 1, 2, 2], [n, 1, 1, 1], [n, 1, 1, 2], [n, 2, 2, 2]);
  }
  cases.push([4, 3, 2, 2], [5, 3, 2, 2], [16, 1, 1, 2], [12, 1, 1, 2]);

  it.each(cases)('n=%i, items=%i, decimals %i/%i: same verdict everywhere', (n, items, dm, ds) => {
    const maxSd = 1.6;
    const cells = n * items;
    const top = maxSd + 0.2;
    const maxQ = Math.ceil(top * top * items * items * n + n * items * items);
    const samples = allSamples(n, maxQ);
    for (const formula of formulas) {
      const den = (formula === 'sample' ? n * (n - 1) : n * n) * items * items;
      for (const rounding of conventions) {
        const printable = new Set<string>();
        for (let t = 0; t <= cells; t++) {
          for (const q of samples.get(t) ?? []) {
            // "either" allows the mean and the SD to be rounded in different directions
            for (const a of PRINTERS[rounding]!) {
              for (const b of PRINTERS[rounding]!) {
                printable.add(
                  `${printRatio(t, cells, dm, a)} ${printRoot(n * q - t * t, den, ds, b)}`,
                );
              }
            }
          }
        }
        for (let m = 0; m < 10 ** dm; m++) {
          for (let s = 0; s <= maxSd * 10 ** ds; s++) {
            const g = {
              mean: at(m, dm, rounding),
              sd: at(s, ds, rounding),
              n: BigInt(n),
              items: BigInt(items),
              formula,
            };
            const found = grimmer(g);
            const truth = printable.has(`${m} ${s}`);
            if (found === 'unknown' || (found !== null) !== truth) {
              expect.fail(
                `mean ${asText(m, dm)} SD ${asText(s, ds)} n=${n} items=${items} ${rounding} ${formula}: truth ${truth}`,
              );
            }
            if (found && !samples.get(Number(found.total))?.has(Number(found.squares))) {
              expect.fail(`witness T=${found.total} Q=${found.squares} does not exist`);
            }
          }
        }
      }
    }
  });

  it('no-power claims hold: any larger SD with an achievable mean is accepted', () => {
    for (const n of [5n, 12n, 40n, 90n]) {
      for (let s = 1; s < 1500; s += 7) {
        const g = { sd: at(s, 2, 'either'), n, items: 1n, formula: 'sample' as const };
        for (const mean of ['0.00', '0.50']) {
          const m = at(Number(mean) * 100, 2, 'either');
          const [a, b] = totals(m, n);
          if (a > b) continue;
          const input = { ...g, mean: m };
          // Above the smallest possible SD (at most 0.51 for a mean ending in .5)
          if (s > 60 && grimmerHasNoPower(input)) expect(grimmer(input)).not.toBeNull();
        }
      }
    }
  });
});

describe('real datasets are never flagged', () => {
  it('accepts 20,000 random samples under every rule that could have printed them', () => {
    let seed = 12345;
    const random = (k: number) => {
      seed = (seed * 48271) % 2147483647;
      return seed % k;
    };
    for (let i = 0; i < 20_000; i++) {
      const n = 2 + random(140);
      const items = 1 + random(4);
      const spread = 1 + random(9);
      let t = 0;
      let q = 0;
      for (let j = 0; j < n; j++) {
        let y = 0;
        for (let l = 0; l < items; l++) y += random(spread);
        t += y;
        q += y * y;
      }
      const dm = random(4);
      const ds = random(4);
      const formula = formulas[random(2)]!;
      const den = (formula === 'sample' ? n * (n - 1) : n * n) * items * items;
      for (const rounding of conventions) {
        for (const how of PRINTERS[rounding]!) {
          const found = grimmer({
            mean: at(printRatio(t, n * items, dm, how), dm, rounding),
            sd: at(printRoot(n * q - t * t, den, ds, how), ds, rounding),
            n: BigInt(n),
            items: BigInt(items),
            formula,
          });
          if (found === null) expect.fail(`false flag: T=${t} Q=${q} n=${n} items=${items} ${how}`);
        }
      }
    }
  });
});

describe('DEBIT against enumeration', () => {
  it.each(conventions)('agrees for every mean and SD, n up to 40 (%s)', (rounding) => {
    for (const formula of formulas) {
      for (let n = 2; n <= 40; n++) {
        const den = formula === 'sample' ? n * (n - 1) : n * n;
        const printable = new Set<string>();
        for (let k = 0; k <= n; k++) {
          for (const a of PRINTERS[rounding]!) {
            for (const b of PRINTERS[rounding]!) {
              printable.add(`${printRatio(k, n, 2, a)} ${printRoot(k * (n - k), den, 2, b)}`);
            }
          }
        }
        for (let m = 0; m <= 100; m++) {
          for (let s = 0; s <= 72; s++) {
            const k = debit(at(m, 2, rounding), at(s, 2, rounding), BigInt(n), formula);
            if ((k !== null) !== printable.has(`${m} ${s}`)) {
              expect.fail(`mean ${m} SD ${s} n=${n} ${rounding} ${formula}: got ${k}`);
            }
          }
        }
      }
    }
  });
});
