/** The tool must never accuse on an assumption: whatever a row leaves unstated cannot decide a flag. */
import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { checkRow, DEFAULTS, emptyRow, type Row } from '../src/core/check.ts';
import { toCsv, toMarkdown } from '../src/core/report.ts';
import { parsePaste, parseTable } from '../src/core/table.ts';

const run = (cells: Partial<Row>) => checkRow({ ...emptyRow(), ...cells });
const check = (text: string) =>
  parseTable(text).rows.map((row) => ({ row, result: checkRow(row) }));
const cli = (input: string, ...args: string[]) =>
  spawnSync(process.execPath, ['src/cli.ts', '-', ...args], { input, encoding: 'utf8' });

describe('commas in tables (B1)', () => {
  it.each([
    ['one column with thousands separators', 'n\n1,028\n1,234'],
    ['one column with decimal commas', 'mean\n5,19'],
  ])('%s keeps the cell whole and reports the comma', (_, text) => {
    const [first] = check(text);
    expect(first!.result.overall).toBe('invalid');
    expect(first!.result.errors[0]!.message).toContain('comma');
  });
  it.each([
    ['no header', '1,028\n1,234'],
    ['no header, more columns', 'A,28,,integer,5,19'],
    ['a row longer than the header', 'mean,n\n5.19,1,028'],
    ['longer only by an empty cell', 'n,mean,sd\n1,028,5.19,'],
    ['a row with a split thousands group', 'n,mean,sd\n1,028,5.19'],
    ['a short row that may be a split number', 'n,mean,sd\n1,234'],
    ['a decimal comma', 'n,mean\n28,5,19'],
    ['a second half that starts with 0', 'test,df1,statistic,p\nt,20,2,03'],
    ['a decimal comma in a short row', 'n,mean,sd,data\n28,5,19'],
  ])('refuses %s', (_, text) => expect(() => parseTable(text)).toThrow(/comma/));
  it('mentions neighbouring cells that could be one number', () => {
    const { rows, notes } = parseTable('test,df1,df2\nF,2,120');
    expect(rows[0]).toMatchObject({ df1: '2', df2: '120' });
    expect(notes.join()).toContain('"2,120" was read as two cells');
  });
  it.each([
    ['n,mean,sd\n28,5,19', '5,19'],
    ['label,percent,n,data\nA,29,1,binary', '29,1'],
    ['test,df1,statistic,p\nt,20,2,30', '2,30'],
  ])('mentions a possible decimal comma in %j', (text, joined) => {
    expect(parseTable(text).notes.join()).toContain(`"${joined}" was read as two cells`);
  });
  it('splits on tabs or semicolons without touching commas', () => {
    expect(parseTable('n\tmean\n1,028\t5.19').rows[0]).toMatchObject({ n: '1,028', mean: '5.19' });
    expect(parseTable('n;mean\n1,028;5.19').rows[0]).toMatchObject({ n: '1,028', mean: '5.19' });
    expect(parseTable('n,mean\n"1,028",5.19').rows[0]).toMatchObject({ n: '1,028' });
  });
});

describe('cells pasted into the grid (B1, M3)', () => {
  it('are split at tabs only', () => {
    expect(parsePaste('1,028\n1,234\n', 'n').rows).toEqual([{ n: '1,028' }, { n: '1,234' }]);
    expect(parsePaste('5,19;x\n3,45', 'mean').rows).toEqual([{ mean: '5,19;x' }, { mean: '3,45' }]);
    expect(parsePaste('n,mean,sd\n28,5.19,1.2', 'label').notes.join()).toContain('not split');
  });
  it('return only the columns they contain and keep empty lines in place', () => {
    expect(parsePaste('n\tmean\n28\t5.1\n\n9\t2.0', 'label').rows).toEqual([
      { n: '28', mean: '5.1' },
      { n: '', mean: '' },
      { n: '9', mean: '2.0' },
    ]);
  });
  it('treat a single column as headed only by its own name', () => {
    expect(parsePaste('Mean\n5.1', 'mean').rows).toEqual([{ mean: '5.1' }]);
    expect(parsePaste('Value\nMean', 'label').rows).toEqual([
      { label: 'Value' },
      { label: 'Mean' },
    ]);
  });
});

it('never flags Welch results with shortened df (2,000 simulated)', async () => {
  const { tTail, fTail } = await import('../src/core/dist.ts');
  let seed = 7;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  for (let i = 0; i < 2000; i++) {
    const df = 1 + random() * 20;
    const df1 = 1 + random() * 4;
    const x = random() * 6;
    for (const shorten of [Math.round, Math.trunc]) {
      const t = { test: 't', df1: String(shorten(df)), statistic: x.toFixed(2) };
      const f = { test: 'F', df1: String(shorten(df1)), df2: String(shorten(df)) };
      for (const row of [
        { ...t, p: (2 * tTail(x, df)).toFixed(3), tails: 'two' },
        { ...t, p: tTail(x, df).toFixed(3) },
        { ...f, statistic: x.toFixed(2), p: fTail(x, df1, df).toFixed(3) },
      ]) {
        if (run(row).overall === 'inconsistent') expect.fail(JSON.stringify({ row, df, df1 }));
      }
    }
  }
});

describe('whole-number degrees of freedom (B2)', () => {
  const p = { test: 't', statistic: '3.00', p: '.039', tails: 'two' };
  it('a Welch df of 4.04 printed as 4.0 or 4 is never flagged', () => {
    expect(run({ ...p, df1: '4.0' }).overall).toBe('consistent');
    expect(run({ ...p, df1: '4' }).overall).toBe('depends');
  });
  it('still flags what no rounding of df explains', () => {
    expect(run({ ...p, df1: '4', p: '.010' }).overall).toBe('inconsistent');
    expect(run({ test: 'F', df1: '2', df2: '61', statistic: '2.41', p: '.041' }).overall).toBe(
      'inconsistent',
    );
  });
});

describe('unstated data type (M1)', () => {
  const table = 'label,n,mean,sd\nWeight in kg,28,72.35,11.20';
  it('is neither a flag, nor a finding in the note, nor exit status 1', () => {
    const rows = check(table);
    expect(rows[0]!.result.overall).toBe('depends');
    const note = toMarkdown(rows, DEFAULTS);
    expect(note).not.toContain('## Row 1');
    expect(note).toContain('0 inconsistent');
    expect(note).not.toContain('set data to');
    expect(toCsv(rows, DEFAULTS)).not.toContain(',Inconsistent,');
    const { status, stdout } = cli(table);
    expect(status).toBe(0);
    expect(stdout).toContain('DEPENDS');
  });
  it('covers the SD check as well', () => {
    expect(run({ mean: '2.80', sd: '1.25', n: '5' }).overall).toBe('depends');
  });
  it('becomes a flag once the type is stated, and is dropped for continuous data', () => {
    expect(run({ n: '28', mean: '72.35', data: 'integer' }).overall).toBe('inconsistent');
    expect(run({ n: '28', mean: '72.35', data: 'continuous' }).overall).toBe('not-checked');
  });
});

it('a row flagged for its p-value does not present its unconfirmed mean as a finding', () => {
  const rows = check('n,mean,test,df1,df2,statistic,p\n28,5.19,F,2,61,2.41,.041');
  expect(rows[0]!.result.checks.map((c) => c.verdict)).toContain('depends');
  const note = toMarkdown(rows, DEFAULTS);
  expect(note).toContain('## Row 1');
  expect(note).toContain('.041');
  expect(note).not.toMatch(/\*\*GRIM|145\/28/);
  expect(toCsv(rows, DEFAULTS)).toMatch(/Inconsistent only if these are whole-number data/);
});

describe('unstated number of tails (M2)', () => {
  const row = { test: 't', df1: '20', statistic: '2.00', p: '.030' };
  it('does not flag what fits a one-tailed test', () => {
    expect(run(row).overall).toBe('depends');
    expect(run({ ...row, tails: 'two' }).overall).toBe('inconsistent');
    expect(run({ ...row, tails: 'one' }).overall).toBe('consistent');
    expect(run({ ...row, p: '.20' }).overall).toBe('inconsistent'); // fits neither
  });
  it.each(['p (one-tailed)', 'one-tailed p', 'Sig. (1-tailed)'])('reads the header "%s"', (h) => {
    const { rows, notes } = parseTable(`test,df,statistic,${h}\nt,20,2.00,.030`);
    expect(rows[0]!.tails).toBe('one');
    expect(checkRow(rows[0]!).overall).toBe('consistent');
    expect(notes.join()).toContain('one-tailed');
  });
  it('lets a tails column win over the header, and names other dropped remarks', () => {
    const { rows } = parseTable('test,df,statistic,p (one-tailed),tails\nt,20,2.00,.030,two');
    expect(rows[0]!.tails).toBe('two');
    expect(parseTable('mean (kg),n\n5.1,7').notes.join()).toContain('"mean (kg)" as mean');
  });
});

it('unstated SD formula: a population SD is not flagged', () => {
  const row = { mean: '2.80', sd: '1.17', n: '5', data: 'integer' };
  expect(run(row).overall).toBe('depends');
  const stated = checkRow({ ...emptyRow(), ...row }, { ...DEFAULTS, sdFormula: 'sample' });
  expect(stated.overall).toBe('inconsistent');
});

describe('percentages (minor 1)', () => {
  it.each([['85.32'], ['0.291']])('%s of 28 is not flagged without binary data', (percent) => {
    const result = run({ percent, n: '28' });
    expect(result.overall).toBe('depends');
    expect(result.checks[0]!.why.join()).toMatch(/individual percentages.*proportion/);
    expect(run({ percent, n: '28', data: 'binary' }).overall).toBe('inconsistent');
    expect(run({ percent, n: '28', data: 'continuous' }).overall).toBe('not-checked');
  });
});

it('p < .000 is read as .000 (minor 2)', () => {
  const row = { test: 't', df1: '20', p: '< .000', tails: 'two' };
  expect(run({ ...row, statistic: '9.00' }).overall).toBe('consistent');
  expect(run({ ...row, statistic: '2.00' }).overall).toBe('inconsistent');
});

it('the note asks about tails and corrections when only p-values are listed (minor 3)', () => {
  const p = toMarkdown(check('test,df1,df2,statistic,p\nF,2,61,2.41,.041'), DEFAULTS);
  expect(p).toContain('one- or two-tailed');
  expect(p).toContain('corrected');
  expect(p).not.toContain('averages of several items');
  const mean = toMarkdown(check('n,mean,data\n28,5.19,integer'), DEFAULTS);
  expect(mean).toContain('averages of several items');
  expect(mean).not.toContain('tailed');
});

it('a table of the hardest rows finishes in a few seconds (minor 5)', () => {
  const start = performance.now();
  const { status, stdout } = cli(
    'n,mean,sd,data\n' + '40000,5,0.4000000001,integer\n'.repeat(1000),
  );
  expect(performance.now() - start).toBeLessThan(10_000);
  expect(status).toBe(0);
  expect(stdout).toContain('0 inconsistent');
});

it('neutralises full-width signs and signs after a semicolon in CSV (minor 6)', () => {
  const csv = toCsv(check('label\tmean\tn\n\uff1d1+1\tx;=1+1;y\t5'), DEFAULTS);
  expect(csv).toContain("'\uff1d1+1");
  expect(csv).not.toMatch(/;\s*=/);
});

it('reads df (between) and df (within) as df1 and df2 (minor 7)', () => {
  const { rows } = parseTable('test,df (between),df (within),statistic,p\nF,2,61,2.41,.098');
  expect(rows[0]).toMatchObject({ df1: '2', df2: '61' });
});
