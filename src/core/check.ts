/** Runs every check that a row of reported values allows. Shared by the web app and the CLI. */
import {
  clip,
  formatFraction,
  interval,
  parseReported,
  toNumber,
  type Reported,
  type Rounding,
} from './decimal.ts';
import {
  debit,
  grimHasNoPower,
  grimmer,
  grimmerHasNoPower,
  minSquares,
  nearestSds,
  neighbours,
  percentInterval,
  printFraction,
  nearestCounts,
  newBudget,
  SEARCH_LIMIT,
  type Budget,
  printSd,
  squaresRange,
  totals,
  type GrimmerInput,
  type SdFormula,
  type Witness,
} from './descriptives.ts';
import {
  formatP,
  MAX_DF,
  overlaps,
  parseP,
  recomputeP,
  reportedRange,
  TESTS,
  type PInput,
  type Range,
  type ReportedP,
  type Tails,
  type Test,
} from './pvalue.ts';

export const COLUMNS = [
  'label',
  'n',
  'items',
  'data',
  'mean',
  'sd',
  'percent',
  'test',
  'df1',
  'df2',
  'statistic',
  'tails',
  'p',
] as const;
export type Column = (typeof COLUMNS)[number];
export type Row = Record<Column, string>;

export interface Settings {
  rounding: Rounding;
  /** 'unstated' tests n - 1 and does not flag what fits a division by n */
  sdFormula: SdFormula | 'unstated';
}
export const DEFAULTS: Settings = { rounding: 'either', sdFormula: 'unstated' };

/**
 * 'depends': the numbers would be inconsistent only under an assumption that the row does not state,
 * such as whole-number data or a two-tailed test. It is never counted or exported as a finding.
 */
export type Verdict = 'consistent' | 'inconsistent' | 'depends' | 'no-power' | 'not-checked';
export const VERDICT_LABEL: Record<Verdict | 'invalid' | 'empty', string> = {
  consistent: 'Consistent',
  inconsistent: 'Inconsistent',
  depends: 'Depends',
  'no-power': 'No power',
  'not-checked': 'Not checked',
  invalid: 'Cannot read',
  empty: 'Empty',
};

export type CheckName = 'GRIM' | 'GRIMMER' | 'DEBIT' | 'Percentage' | 'p-value';

export interface Nearest {
  /** The value to four or more significant places */
  exact: string;
  /** How it would be printed at the reported precision */
  printed: string;
  /** For means and percentages: k/n */
  fraction?: string;
}

export interface Check {
  name: CheckName;
  verdict: Verdict;
  summary: string;
  /** The arithmetic behind the verdict, one step per entry */
  why: string[];
  nearest: Nearest[];
  /** Common innocent explanations; filled for every inconsistency */
  causes: string[];
  recomputed?: Range;
}

export interface RowResult {
  overall: keyof typeof VERDICT_LABEL;
  errors: { column: Column; message: string }[];
  checks: Check[];
}

export const MAX_N = 10_000_000;
const MAX_ITEMS = 1000;

export const CAUSES: Record<CheckName, string[]> = {
  GRIM: [
    'The variable was measured in fractions, such as weight or time.',
    'Some answers are missing, so this mean rests on a smaller n than the one given.',
    'The score averages several items, or allows halves or other fractions.',
    'The value was rounded twice, truncated, or mistyped, or a spreadsheet added a zero (5.2 became 5.20).',
    'The mean is weighted or adjusted (for example, a marginal mean from a model).',
  ],
  GRIMMER: [
    'The variable was measured in fractions, such as weight or time.',
    'The SD divides by n instead of n - 1, or is really a standard error.',
    'Some answers are missing, so the values rest on a smaller n than the one given.',
    'The score averages several items, or allows halves or other fractions.',
    'The mean or the SD was rounded twice, truncated, or mistyped, or a spreadsheet added a zero.',
  ],
  DEBIT: [
    'The variable is not coded 0 and 1, or is an average over groups.',
    'The SD is really a standard error, or belongs to another row.',
    'Some answers are missing, so the values rest on a smaller n than the one given.',
    'The mean or the SD was rounded twice, truncated, or mistyped, or a spreadsheet added a zero.',
  ],
  Percentage: [
    'Some answers are missing, so the denominator is smaller than the n given.',
    'The percentage is weighted, or describes responses instead of people.',
    'It is a mean of individual percentages, or a proportion such as .29, and not a share of n.',
    'The value was adjusted so that a column adds up to 100, rounded twice, or mistyped, or a spreadsheet added a zero.',
  ],
  'p-value': [
    'The p-value is one-tailed, or corrected for multiple comparisons.',
    'The degrees of freedom were corrected (Welch, Greenhouse-Geisser) but printed uncorrected or as whole numbers.',
    'The statistic, the degrees of freedom or p was rounded early, truncated, or mistyped.',
    'The p-value comes from another method, such as an exact or permutation test.',
  ],
};

const ROUNDING_NOTE: Partial<Record<Rounding, string>> = {
  either: 'The value does fit if a final 5 may be rounded either way.',
  truncate: 'The value does fit if the digits were cut off instead of rounded.',
};

/** Drops binary noise such as 0.30000000000000004 */
const tidy = (x: number) => String(Number(x.toPrecision(12)));
const places = (d: number) => `${d} ${d === 1 ? 'decimal' : 'decimals'}`;

type Fields = Partial<Record<Column, Reported>>;

export function emptyRow(): Row {
  return Object.fromEntries(COLUMNS.map((c) => [c, ''])) as Row;
}

/** Search steps for a whole table, so that no table can block the page for long. */
const TABLE_LIMIT = 1_000_000;

export function checkTable(rows: Row[], settings: Settings = DEFAULTS): RowResult[] {
  let left = TABLE_LIMIT;
  return rows.map((row) => {
    const start = Math.min(SEARCH_LIMIT, left);
    const budget = { left: start };
    const result = checkRow(row, settings, budget);
    left = Math.max(0, left - (start - budget.left));
    return result;
  });
}

export function checkRow(
  row: Row,
  settings: Settings = DEFAULTS,
  budget: Budget = newBudget(),
): RowResult {
  const cells = Object.fromEntries(COLUMNS.map((c) => [c, (row[c] ?? '').trim()])) as Row;
  if (COLUMNS.every((c) => c === 'label' || !cells[c])) {
    return { overall: 'empty', errors: [], checks: [] };
  }
  const errors: RowResult['errors'] = [];
  const fail = (column: Column, message: string) => void errors.push({ column, message });
  const v: Fields = {};
  const number = (column: Column, text = cells[column]) => {
    if (!text) return;
    const parsed = parseReported(text);
    if (typeof parsed === 'string') fail(column, parsed);
    else v[column] = parsed;
  };
  const wholeNumber = (column: Column, max: number) => {
    number(column);
    const x = v[column];
    if (x && (x.decimals > 0 || x.negative || x.mag < 1n || x.mag > BigInt(max))) {
      fail(column, `${column} must be a whole number from 1 to ${max}.`);
    }
  };

  wholeNumber('n', MAX_N);
  wholeNumber('items', MAX_ITEMS);
  number('mean');
  number('sd');
  number('percent', cells.percent.replace(/\s*%$/, ''));
  number('statistic');
  for (const column of ['df1', 'df2'] as const) {
    number(column);
    const x = v[column];
    if (x && (x.negative || x.mag === 0n || Number(x.text) > MAX_DF)) {
      fail(column, `Degrees of freedom must be above 0 and at most ${MAX_DF}.`);
    }
  }
  if (v.sd?.negative) fail('sd', 'An SD cannot be negative.');
  if (v.percent && (v.percent.negative || Number(v.percent.text) > 100)) {
    fail('percent', 'A share of n must be between 0 and 100 percent.');
  }

  // An empty data type or number of tails stays undefined: nothing may be flagged because of a guess
  const data = parseUnlessEmpty(cells.data, {
    integer: /^(int(eger)?|whole|count|likert)$/i,
    binary: /^(bin(ary)?|0\/1|dichotomous|yes\/no)$/i,
    continuous: /^(cont(inuous)?|decimal|real)$/i,
  });
  if (data === null) {
    fail('data', `"${clip(cells.data)}" is not a data type. Use integer, binary or continuous.`);
  }
  if (data === 'binary') {
    if (v.mean && (v.mean.negative || Number(v.mean.text) > 1)) {
      fail(
        'mean',
        'The mean of 0/1 data lies between 0 and 1. Use the percent column for percentages.',
      );
    }
    if (v.items && v.items.mag !== 1n) fail('items', 'Leave items empty for binary data.');
  }
  const test = parseUnlessEmpty(cells.test, {
    t: /^t$/i,
    F: /^f$/i,
    chi2: /^(chi-?(2|sq|squared?)?|chi[\s\u00b2^]?2?|x\^?2|[\u03c7\u03a7x](\u00b2|\^?2))$/i,
    z: /^z$/i,
    r: /^r$/i,
  } satisfies Record<Test, RegExp>);
  if (test === null) fail('test', `"${clip(cells.test)}" is not a test. Use ${TESTS.join(', ')}.`);
  const tails = parseUnlessEmpty(cells.tails, {
    two: /^(2|two)([\s-]?(tailed|sided))?$/i,
    one: /^(1|one)([\s-]?(tailed|sided))?$/i,
  });
  if (tails === null) {
    fail('tails', `"${clip(cells.tails)}" is not recognised. Use one or two.`);
  }
  let p: ReportedP | undefined;
  if (cells.p) {
    const parsed = parseP(cells.p);
    if (typeof parsed === 'string') fail('p', parsed);
    else p = parsed;
  }
  if (test && v.statistic) {
    if ((test === 'F' || test === 'chi2') && v.statistic.negative) {
      fail('statistic', `${test} cannot be negative.`);
    }
    if (test === 'r' && Math.abs(Number(v.statistic.text)) > 1) {
      fail('statistic', 'A correlation must be between -1 and 1.');
    }
  }
  if (errors.length) return { overall: 'invalid', errors, checks: [] };

  const checks: Check[] = [];
  if (v.mean || v.sd) checks.push(...checkMean(v, data ?? undefined, settings, budget));
  if (v.percent) checks.push(checkPercent(v.percent, v.n, data ?? undefined, settings));
  if (test !== undefined || v.statistic || p) {
    checks.push(checkP(v, test ?? undefined, tails ?? undefined, p, settings.rounding));
  }
  if (!checks.length) {
    checks.push(
      notChecked('GRIM', 'Nothing to check yet: add a mean, a percentage or a test statistic.'),
    );
  }
  const has = (x: Verdict) => checks.some((c) => c.verdict === x);
  const overall =
    (['inconsistent', 'depends', 'consistent', 'no-power'] as const).find(has) ?? 'not-checked';
  return { overall, errors, checks };
}

/** undefined for an empty cell, null for text that matches no choice */
function parseUnlessEmpty<T extends string>(
  text: string,
  choices: Record<T, RegExp>,
): T | null | undefined {
  if (!text) return undefined;
  for (const key in choices) if (choices[key].test(text)) return key;
  return null;
}

const notChecked = (name: CheckName, summary: string): Check => ({
  name,
  verdict: 'not-checked',
  summary,
  why: [],
  nearest: [],
  causes: [],
});

interface Unstated {
  /** Completes "Inconsistent only if ..." */
  condition: string;
  /** Why the row is not flagged, and what the reader can do */
  advice: string;
}

/** Turns a failed check into "depends" when it rests on something the row does not state. */
function unlessUnstated(check: Check, unstated: Unstated[]): Check {
  if (check.verdict !== 'inconsistent' || !unstated.length) return check;
  return {
    ...check,
    verdict: 'depends',
    summary: `Inconsistent only if ${unstated.map((u) => u.condition).join(' and ')}. ${check.summary}`,
    why: [...unstated.map((u) => u.advice), ...check.why],
    causes: [],
  };
}

const DATA_UNSTATED: Unstated = {
  condition: 'these are whole-number data',
  advice:
    'The data type is not stated. Set data to integer if every single value is a whole number (and fill in items if the score averages several), or to continuous for measurements such as weight or time.',
};
const COUNT_UNSTATED: Unstated = {
  condition: 'this is a count out of n',
  advice:
    'Set data to binary if each of the n people either counts or does not. A mean of individual percentages, or a proportion such as .29, cannot be checked this way.',
};

/** Re-runs a failed check under the more permissive conventions, so the reader sees what decides it. */
function roundingNotes(used: Rounding, passes: (r: Rounding) => boolean): string[] {
  return (['either', 'truncate'] as const)
    .filter((r) => r !== used && passes(r))
    .map((r) => ROUNDING_NOTE[r] ?? '');
}

type DataType = 'integer' | 'binary' | 'continuous';

function checkMean(
  v: Fields,
  data: DataType | undefined,
  settings: Settings,
  budget: Budget,
): Check[] {
  const { mean, sd, n } = v;
  const name = data === 'binary' && sd ? 'DEBIT' : sd ? 'GRIMMER' : 'GRIM';
  if (!mean) return [notChecked(name, 'The SD can only be checked together with its mean.')];
  if (!n) return [notChecked('GRIM', 'Add the sample size n to check this mean.')];
  if (data === 'continuous') {
    return [
      notChecked(
        'GRIM',
        'Marked as continuous data. These checks only apply to whole-number responses.',
      ),
    ];
  }
  const items = v.items?.mag ?? 1n;
  const cells = n.mag * items;
  const range = interval(mean, settings.rounding);
  const [first, last] = totals(range, cells);
  const sign = mean.negative ? '-' : '';
  const print = (total: bigint): Nearest => ({
    fraction: `${sign}${total}/${cells}`,
    exact: printFraction(total, cells, mean.decimals + 2, mean.negative),
    printed: printFraction(total, cells, mean.decimals, mean.negative, settings.rounding),
  });
  const basis =
    items > 1n
      ? `${cells} whole-number values (${n.mag} people x ${items} items)`
      : `${n.mag} whole-number values`;
  const unstated = data ? [] : [DATA_UNSTATED];
  const assumption = data ? '' : ' This assumes whole-number data.';

  if (first > last) {
    const [below, above] = neighbours(range, cells).map(print) as [Nearest, Nearest];
    const grim: Check = {
      name: 'GRIM',
      verdict: 'inconsistent',
      summary: `No total of ${basis} gives a mean printed as ${mean.text}.`,
      why: [
        `${mean.text} x ${cells} = ${printFraction(mean.mag * cells, 10n ** BigInt(mean.decimals), mean.decimals, mean.negative)}, but whole-number values must add up to a whole number.`,
        ...roundingNotes(settings.rounding, (r) => {
          const [a, b] = totals(interval(mean, r), cells);
          return a <= b;
        }),
      ],
      nearest: [below, above],
      causes: CAUSES.GRIM,
    };
    const skip = `Not run, because the mean itself does not fit n = ${n.mag}.`;
    const shown = unlessUnstated(grim, unstated);
    return sd ? [shown, notChecked(name, skip)] : [shown];
  }

  const powerless = grimHasNoPower(cells, mean.decimals);
  const reachable = Number((cells * 1000n) / 10n ** BigInt(mean.decimals)) / 10;
  const grim: Check = {
    name: 'GRIM',
    verdict: powerless ? 'no-power' : 'consistent',
    summary: powerless
      ? `Every mean with ${places(mean.decimals)} is possible with ${basis}, so GRIM cannot tell right from wrong here.`
      : `${mean.text} is possible with ${basis}: for example ${print(first).fraction} = ${print(first).exact}.${assumption}`,
    why: powerless
      ? []
      : [
          `About ${reachable}% of possible endings can occur here, so a random error would be noticed about ${(100 - reachable).toFixed(1)}% of the time.`,
        ],
    nearest: [],
    causes: [],
  };
  if (!sd) return [grim];
  if (n.mag === 1n) return [grim, notChecked(name, 'One observation has no spread to check.')];
  return [
    grim,
    data === 'binary'
      ? checkDebit(mean, sd, n.mag, settings, budget)
      : checkGrimmer(mean, sd, n.mag, items, settings, unstated, budget),
  ];
}

const otherFormula = (f: SdFormula): SdFormula => (f === 'sample' ? 'population' : 'sample');
const formulaUnstated = (note: string): Unstated => ({
  condition: 'the SD divides by n - 1',
  advice: `${note} Choose the SD formula if the paper states it.`,
});
const formulaNote = (f: SdFormula) =>
  `The SD does fit if it was computed by dividing by ${f === 'sample' ? 'n - 1' : 'n'}.`;

const TOO_MANY = 'Too many combinations to examine, so no verdict is given.';

function checkGrimmer(
  mean: Reported,
  sd: Reported,
  n: bigint,
  items: bigint,
  settings: Settings,
  unstated: Unstated[],
  budget: Budget,
): Check {
  const setup = (r: Rounding, formula: SdFormula): GrimmerInput => ({
    mean: interval(mean, r),
    sd: interval(sd, r),
    n,
    items,
    formula,
  });
  const formula = settings.sdFormula === 'unstated' ? 'sample' : settings.sdFormula;
  const other = otherFormula(formula);
  const g = setup(settings.rounding, formula);
  const found = grimmer(g, budget);
  const withOther = found ? null : grimmer(setup(settings.rounding, other), budget);
  if (found === 'unknown' || (withOther === 'unknown' && settings.sdFormula === 'unstated')) {
    return notChecked('GRIMMER', TOO_MANY);
  }
  const assumption = unstated.length ? ' This assumes whole-number data.' : '';
  const example = (w: Witness) => printSd(g, w, sd.decimals + 2);
  if (found) {
    const powerless = grimmerHasNoPower(g);
    return {
      name: 'GRIMMER',
      verdict: powerless ? 'no-power' : 'consistent',
      summary: powerless
        ? `With n = ${n} and an SD this large, practically every SD with ${places(sd.decimals)} is possible, so GRIMMER cannot tell right from wrong here.`
        : `An SD of ${sd.text} is possible with this mean: for example, a total of ${found.total} and a sum of squares of ${found.squares} give ${example(found)}.${assumption}`,
      why: [],
      nearest: [],
      causes: [],
    };
  }

  const what = items > 1n ? 'item totals per person' : 'values';
  const why = [
    `The ${what} are whole numbers, so their squares also add up to a whole number, and that sum is odd exactly when the total is odd.`,
  ];
  const [first, last] = totals(g.mean, n * items);
  for (let total = first; total <= last && total < first + 3n; total++) {
    why.push(explainTotal(g, total));
  }
  if (last - first >= 3n) why.push(`The other ${last - first - 2n} possible totals fail as well.`);
  if (items > 1n) why.push(`Totals here are sums over all ${items} items.`);
  const fitsOther = withOther !== null && withOther !== 'unknown';
  if (fitsOther && settings.sdFormula === 'unstated') {
    unstated = [...unstated, formulaUnstated(formulaNote(other))];
  } else if (fitsOther) why.push(formulaNote(other));
  const near = nearestSds(g, budget);
  why.push(...roundingNotes(settings.rounding, (r) => passes(setup(r, formula), budget)));
  const failed: Check = {
    name: 'GRIMMER',
    verdict: 'inconsistent',
    summary: `No ${n} whole-number responses give both a mean printed as ${mean.text} and an SD printed as ${sd.text}.`,
    why,
    nearest: [near.below, near.above]
      .filter((w) => w !== undefined)
      .map((w) => ({ exact: example(w), printed: printSd(g, w, sd.decimals, settings.rounding) })),
    causes: CAUSES.GRIMMER,
  };
  return unlessUnstated(failed, unstated);
}

const passes = (g: GrimmerInput, budget: Budget) => {
  const w = grimmer(g, budget);
  return w !== null && w !== 'unknown';
};

function explainTotal(g: GrimmerInput, total: bigint): string {
  const scale = (g.formula === 'sample' ? g.n * (g.n - 1n) : g.n * g.n) * g.items * g.items;
  const den2 = g.sd.den * g.sd.den;
  const at = (sd: bigint) => formatFraction(sd * sd * scale + total * total * den2, den2 * g.n, 2);
  const [from, to] = squaresRange(g, total);
  const start = `Total ${total}: the squares would have to add up to between ${at(g.sd.lo)} and ${at(g.sd.hi)}`;
  const min = minSquares(g.n, total);
  if (from > to) return `${start}, and no whole number lies there.`;
  if (to < min) {
    return `${start}, but ${g.n} whole numbers with this total have squares adding up to at least ${min}.`;
  }
  const rightParity: bigint[] = [];
  for (let q = from > min ? from : min; q <= to && rightParity.length < 2; q++) {
    if ((q - total) % 2n === 0n) rightParity.push(q);
  }
  if (!rightParity.length) {
    return `${start}. That leaves only ${total % 2n === 0n ? 'odd' : 'even'} sums, but the total is ${total % 2n === 0n ? 'even' : 'odd'}.`;
  }
  return `${start}, but no ${g.n} whole numbers have this total and such a sum of squares.`;
}

function checkDebit(
  mean: Reported,
  sd: Reported,
  n: bigint,
  settings: Settings,
  budget: Budget,
): Check {
  const run = (r: Rounding, f: SdFormula) =>
    debit(interval(mean, r), interval(sd, r), n, f, budget);
  const formula = settings.sdFormula === 'unstated' ? 'sample' : settings.sdFormula;
  const other = otherFormula(formula);
  const k = run(settings.rounding, formula);
  const withOther = k === null ? run(settings.rounding, other) : null;
  if (k === 'unknown' || (withOther === 'unknown' && settings.sdFormula === 'unstated')) {
    return notChecked('DEBIT', TOO_MANY);
  }
  const g = { n, items: 1n, formula };
  // For 0/1 data the sum of squares equals the sum
  const sdAt = (ones: bigint) => printSd(g, { total: ones, squares: ones }, sd.decimals + 2);
  const expression = formula === 'sample' ? 'k(n - k) / (n(n - 1))' : 'k(n - k) / n^2';
  if (k !== null) {
    return {
      name: 'DEBIT',
      verdict: 'consistent',
      summary: `${k} ones among ${n} give an SD of ${sdAt(k)}, which matches ${sd.text}.`,
      why: [],
      nearest: [],
      causes: [],
    };
  }
  const [first, last] = totals(interval(mean, settings.rounding), n);
  const top = last < n ? last : n;
  const near = nearestCounts(
    interval(mean, settings.rounding),
    interval(sd, settings.rounding),
    n,
    formula,
  );
  const fitsOther = typeof withOther === 'bigint';
  const unstated =
    fitsOther && settings.sdFormula === 'unstated' ? [formulaUnstated(formulaNote(other))] : [];
  const lowest = sdAt(near.lowest);
  const highest = sdAt(near.highest);
  const inGap = near.below !== undefined && near.above !== undefined;
  const failed: Check = {
    name: 'DEBIT',
    verdict: 'inconsistent',
    summary: `For 0/1 data with a mean printed as ${mean.text} and n = ${n}, the SD cannot be printed as ${sd.text}.`,
    why: [
      `The mean allows ${first === top ? `${first} ones` : `${first} to ${top} ones`} among ${n}.`,
      `The SD of 0/1 data is the square root of ${expression}, which gives ${lowest === highest ? lowest : `values from ${lowest} to ${highest}`}.`,
      ...(inGap ? [`${sd.text} falls between two neighbouring values that can occur.`] : []),
      ...(fitsOther && !unstated.length ? [formulaNote(other)] : []),
      ...roundingNotes(settings.rounding, (r) => typeof run(r, formula) === 'bigint'),
    ],
    nearest: [near.below, near.above]
      .filter((k) => k !== undefined)
      .map((k) => ({
        exact: sdAt(k),
        printed: printSd(g, { total: k, squares: k }, sd.decimals, settings.rounding),
      })),
    causes: CAUSES.DEBIT,
  };
  return unlessUnstated(failed, unstated);
}

function checkPercent(
  percent: Reported,
  n: Reported | undefined,
  data: DataType | undefined,
  settings: Settings,
): Check {
  if (data === 'continuous') {
    return notChecked('Percentage', 'Marked as continuous data, so it is not a count out of n.');
  }
  if (!n) return notChecked('Percentage', 'Add the sample size n to check this percentage.');
  const range = percentInterval(percent, settings.rounding);
  const [first, last] = totals(range, n.mag);
  const print = (k: bigint): Nearest => ({
    fraction: `${k}/${n.mag}`,
    exact: `${formatFraction(k * 100n, n.mag, percent.decimals + 2)}%`,
    printed: `${formatFraction(k * 100n, n.mag, percent.decimals, settings.rounding)}%`,
  });
  if (first > last) {
    const nearest = neighbours(range, n.mag).map(print);
    const failed: Check = {
      name: 'Percentage',
      verdict: 'inconsistent',
      summary: `No whole number out of ${n.mag} is ${formatFraction(percent.mag, 10n ** BigInt(percent.decimals), percent.decimals)}%.`,
      why: [
        ...roundingNotes(settings.rounding, (r) => {
          const [a, b] = totals(percentInterval(percent, r), n.mag);
          return a <= b;
        }),
      ],
      nearest,
      causes: CAUSES.Percentage,
    };
    // Only binary data make the percentage a count of people
    return unlessUnstated(failed, data === 'binary' ? [] : [COUNT_UNSTATED]);
  }
  const powerless = grimHasNoPower(n.mag, percent.decimals + 2);
  return {
    name: 'Percentage',
    verdict: powerless ? 'no-power' : 'consistent',
    summary: powerless
      ? `With n = ${n.mag}, every percentage with ${places(percent.decimals)} is possible, so this check cannot tell right from wrong.`
      : `${print(first).fraction} = ${print(first).exact} matches, taken as a count out of n.`,
    why: [],
    nearest: [],
    causes: [],
  };
}

function checkP(
  v: Fields,
  test: Test | undefined,
  statedTails: Tails | undefined,
  p: ReportedP | undefined,
  rounding: Rounding,
): Check {
  if (!test) return notChecked('p-value', `Name the test (${TESTS.join(', ')}) to recompute p.`);
  const { statistic, df1, df2 } = v;
  if (!statistic) return notChecked('p-value', `Add the value of ${test} to recompute p.`);
  if (test !== 'z' && !df1) {
    return notChecked(
      'p-value',
      test === 'r'
        ? 'Add df1 to recompute p. For a correlation it is the number of pairs minus 2.'
        : `Add df1 to recompute p for ${test}.`,
    );
  }
  if (test === 'F' && !df2) return notChecked('p-value', 'F needs both df1 and df2.');

  const tails = statedTails ?? 'two';
  const input: PInput = {
    test,
    statistic,
    tails,
    ...(test !== 'z' && df1 ? { df1 } : {}),
    ...(test === 'F' && df2 ? { df2 } : {}),
  };
  const directional = test === 't' || test === 'z' || test === 'r';
  const show = ([lo, hi]: Range) =>
    formatP(lo) === formatP(hi) ? formatP(lo) : `${formatP(lo)} to ${formatP(hi)}`;
  const range = recomputeP(input, rounding);
  const df = test === 'z' ? '' : `(${df1?.text}${test === 'F' ? `, ${df2?.text}` : ''})`;
  const result = `${test}${df} = ${statistic.text}`;
  const kind = directional ? `${tails}-tailed ` : '';
  const gives = `gives a ${kind}p of ${show(range)} once rounding is allowed for`;
  const why: string[] = [];
  if (!directional && tails === 'one') {
    why.push(`The tails setting does not apply to ${test}, which always uses its upper tail.`);
  }
  const base = { name: 'p-value' as const, why, nearest: [], recomputed: range };
  if (!p) {
    return {
      ...base,
      verdict: 'not-checked',
      summary: `No p-value reported. ${result} ${gives}.`,
      causes: [],
    };
  }

  const matches = (t: Tails, r: Rounding, looseDf = false): boolean => {
    const x = recomputeP({ ...input, tails: t }, r, looseDf);
    const reported = reportedRange(p, r);
    // The sign of the predicted effect is unknown, so a one-tailed p may be either tail.
    return (
      overlaps(x, reported) ||
      (directional && t === 'one' && overlaps([1 - x[1], 1 - x[0]], reported))
    );
  };
  const shown = `p ${p.op} ${p.value.text}`;
  if (matches(tails, rounding)) {
    return {
      ...base,
      verdict: 'consistent',
      summary: `${shown} agrees with ${result}, which ${gives}.`,
      causes: [],
    };
  }

  const other: Tails = tails === 'two' ? 'one' : 'two';
  const fitsOther = directional && matches(other, rounding);
  const unstated: Unstated[] = [];
  if (fitsOther && !statedTails) {
    unstated.push({
      condition: 'the test is two-tailed',
      advice:
        'The number of tails is not stated, and p does match a one-tailed test. Fill in tails if the paper says which it is.',
    });
  } else {
    if (fitsOther) why.push(`The reported value does match a ${other}-tailed test.`);
    const possible: Tails[] = statedTails || !directional ? [tails] : ['two', 'one'];
    // Welch and Greenhouse-Geisser df are fractions that papers and spreadsheets shorten
    if ((test === 't' || test === 'F') && possible.some((t) => matches(t, rounding, true))) {
      unstated.push({
        condition: 'the degrees of freedom are exact as printed',
        advice:
          'The value does fit if the degrees of freedom were rounded or cut off when printed, as happens after a Welch or Greenhouse-Geisser correction. Enter them with decimals if the paper gives any.',
      });
    } else if (!statedTails && directional) {
      why.push('The number of tails is not stated, but a one-tailed test does not fit either.');
    }
  }

  const [statLo, statHi] = toNumber(interval(statistic, rounding));
  const [pLo, pHi] = reportedRange(p, rounding);
  const sign = statistic.negative ? '-' : '';
  why.push(
    `${statistic.text} stands for values from ${sign}${tidy(statLo)} to ${sign}${tidy(statHi)}, and ${shown} for p-values from ${tidy(pLo)} to ${tidy(pHi)}.`,
    ...roundingNotes(rounding, (r) => matches(tails, r)),
  );
  return unlessUnstated(
    {
      ...base,
      verdict: 'inconsistent',
      summary: `${shown} does not agree with ${result}, which ${gives}.`,
      causes: CAUSES['p-value'],
    },
    unstated,
  );
}
