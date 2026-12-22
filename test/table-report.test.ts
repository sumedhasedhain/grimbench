import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { checkRow, DEFAULTS, emptyRow } from '../src/core/check.ts';
import { toCsv, toMarkdown } from '../src/core/report.ts';
import { MAX_BYTES, MAX_ROWS, parseTable } from '../src/core/table.ts';

const check = (text: string) =>
  parseTable(text).rows.map((row) => ({ row, result: checkRow(row) }));

describe('reading tables', () => {
  it('reads tab, comma and semicolon tables with renamed and reordered headers', () => {
    for (const d of ['\t', ',', ';']) {
      const text =
        ['Std. Dev.', 'M', 'N', 'p-value'].join(d) + '\r\n' + ['1.20', '3.40', '15', '.05'].join(d);
      expect(parseTable(text).rows).toEqual([
        { ...emptyRow(), sd: '1.20', mean: '3.40', n: '15', p: '.05' },
      ]);
    }
  });
  it('keeps trailing zeros, quoted delimiters, quotes and line breaks', () => {
    const { rows } = parseTable('\uFEFFlabel,mean\n"a, ""b""\nc",5.20\n');
    expect(rows[0]).toMatchObject({ label: 'a, "b"\nc', mean: '5.20' });
  });
  it('names ignored columns and assumed order', () => {
    expect(parseTable('mean,n,site,mean\n1.0,4,X,2').notes[0]).toBe('Ignored columns: site, mean.');
    const bare = parseTable('A\t28\t\t\t5.19');
    expect(bare.notes[0]).toContain('No header row');
    expect(bare.rows[0]).toMatchObject({ label: 'A', n: '28', mean: '5.19' });
  });
  it('says when means will be taken as whole-number data', () => {
    expect(parseTable('mean,n\n1.0,4').notes.join()).toContain('1 mean has no data type');
    expect(parseTable('mean,n,data\n1.0,4,integer').notes).toEqual([]);
  });
  it('reports extra cells', () => {
    expect(parseTable('mean\tn\n1.0\t4\n1\t234.5\t4').notes.join()).toContain(
      'Row 2 has more cells',
    );
  });
  it.each([
    ['', /empty/],
    ['mean,n\n', /no rows/],
    ['mean\n"3.4', /never closed/],
    ['n\n' + '5\n'.repeat(MAX_ROWS + 1), /limit is 1000/],
    ['x'.repeat(MAX_BYTES + 1), /1 MB/],
  ])('rejects unusable text', (text, message) => {
    expect(() => parseTable(text)).toThrow(message);
  });
});

describe('exports', () => {
  it('CSV can be read back and neutralises formulas but not negative numbers', () => {
    const text = 'label,mean,n,data\n"=HYPERLINK(""x"")",-5.18,28,integer\n@b,5.19,28,integer\n';
    const csv = toCsv(check(text), DEFAULTS);
    expect(csv).toContain(`"'=HYPERLINK(""x"")"`);
    expect(csv).toContain(`'@b`);
    expect(csv).toContain(',-5.18,');
    expect(csv).toContain('5.18 (145/28 = 5.1786) or 5.21 (146/28 = 5.2143)');
    expect(parseTable(csv).rows).toEqual(parseTable(text).rows);
  });
  it('Markdown escapes labels, stays neutral and lists causes', () => {
    const note = toMarkdown(
      check('label,mean,n,data\n<img src=x> [a](b) | **c**,5.19,28,integer\nok,5.18,28,'),
      DEFAULTS,
    );
    expect(note).toContain('&lt;img src=x\\> \\[a\\](b) \\| \\*\\*c\\*\\*');
    expect(note).toContain('does not show misconduct');
    expect(note).toContain('Common innocent causes');
    expect(note).toContain('2 rows, 1 inconsistent, 1 consistent');
    expect(note).not.toMatch(/fraud|fabricat|suspicious|wrongdoing/i);
  });
  it('keeps a label with line breaks on one line', () => {
    const note = toMarkdown(check('label,mean,n,data\n"a\n## Row 9",5.19,28,integer'), DEFAULTS);
    expect(note).toContain('## Row 1, a \\#\\# Row 9');
  });
  it('Markdown says so when nothing was found', () => {
    expect(toMarkdown(check('mean,n\n5.18,28'), DEFAULTS)).toContain(
      'No inconsistencies were found',
    );
  });
});

describe('command line', () => {
  const cli = (args: string[], input = '') =>
    spawnSync(process.execPath, ['src/cli.ts', ...args], { input, encoding: 'utf8' });

  it('checks the example file and exits with 1', () => {
    const { stdout, status } = cli(['examples/synthetic-study.csv']);
    expect(stdout).toContain('12 rows, 5 inconsistent, 6 consistent, 1 without power');
    expect(status).toBe(1);
  });
  it('reads standard input, honours options and exits with 0', () => {
    const { stdout, status } = cli(
      ['-', '--rounding', 'truncate', '--format', 'csv'],
      'mean,n\n3.64,37',
    );
    expect(stdout).toContain('Consistent');
    expect(status).toBe(0);
  });
  it('writes the reviewer note', () => {
    expect(cli(['-', '--format', 'md'], 'mean,n\n5.19,28').stdout).toContain(
      '# Note on the arithmetic',
    );
  });
  it('removes terminal control characters from labels', () => {
    expect(cli(['-'], 'label,mean,n\n\u001b[2Jx,5.18,28').stdout).not.toContain('\u001b');
  });
  it.each([
    [['missing.csv'], ''],
    [[], ''],
    [['-', '--rounding', 'up'], 'mean,n\n1,2'],
    [['-', '--nonsense'], 'mean,n\n1,2'],
    [['-'], ''],
    [['-'], 'mean,n\n5;1,28'],
  ])('exits with 2 for %j', (args, input) => {
    const { status, stderr, stdout } = cli(args, input);
    expect(status).toBe(2);
    expect(stderr + stdout).not.toBe('');
  });
  it('shows help', () => {
    const { stdout, status } = cli(['--help']);
    expect(status).toBe(0);
    expect(stdout).toContain('Exit status');
  });
});

it('the example file contains only rows labelled as synthetic', () => {
  const { rows } = parseTable(readFileSync('examples/synthetic-study.csv', 'utf8'));
  expect(rows.every((r) => r.label.startsWith('Synthetic: '))).toBe(true);
});
