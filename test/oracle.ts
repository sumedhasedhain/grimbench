/**
 * An independent route to the truth for the brute-force tests. It builds real datasets, computes
 * their statistics and prints them the way software would. It imports nothing from src/ and uses
 * plain integers below 2^53, so every step is exact.
 */
export type Printer = 'half-up' | 'half-down' | 'half-even' | 'truncate';

/** Which real-world printing rules each setting in the app must accept. */
export const PRINTERS: Record<string, Printer[]> = {
  either: ['half-up', 'half-down'],
  'half-up': ['half-up'],
  'half-even': ['half-even'],
  truncate: ['truncate'],
};

function finish(units: number, vsHalf: number, how: Printer): number {
  if (how === 'truncate' || vsHalf < 0) return units;
  if (vsHalf > 0) return units + 1;
  return how === 'half-up' || (how === 'half-even' && units % 2 === 1) ? units + 1 : units;
}

/** num/den printed with d decimals, returned as a count of units in the last place */
export function printRatio(num: number, den: number, d: number, how: Printer): number {
  const scaled = num * 10 ** d;
  const units = Math.floor(scaled / den);
  return finish(units, 2 * (scaled - units * den) - den, how);
}

/** sqrt(num/den) printed with d decimals */
export function printRoot(num: number, den: number, d: number, how: Printer): number {
  const scaled = num * 100 ** d;
  let units = Math.floor(Math.sqrt(scaled / den));
  while (units * units * den > scaled) units--;
  while ((units + 1) * (units + 1) * den <= scaled) units++;
  return finish(units, 4 * scaled - (2 * units + 1) ** 2 * den, how);
}

export const asText = (units: number, d: number) => (units / 10 ** d).toFixed(d);

/**
 * All (total, sum of squares) pairs of n integers with sum of squares at most maxQ. No value can
 * exceed sqrt(maxQ) in size, so the enumeration is complete.
 */
export function allSamples(n: number, maxQ: number): Map<number, Set<number>> {
  const reach = Math.floor(Math.sqrt(maxQ));
  let states = new Map<number, Set<number>>([[0, new Set([0])]]);
  for (let i = 0; i < n; i++) {
    const next = new Map<number, Set<number>>();
    for (const [t, qs] of states) {
      for (let x = -reach; x <= reach; x++) {
        let target = next.get(t + x);
        if (!target) next.set(t + x, (target = new Set()));
        for (const q of qs) if (q + x * x <= maxQ) target.add(q + x * x);
      }
    }
    states = next;
  }
  return states;
}
