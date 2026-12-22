#!/usr/bin/env node
import { readFileSync, statSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { checkTable, VERDICT_LABEL, type Settings } from './core/check.ts';
import { ROUNDINGS, type Rounding } from './core/decimal.ts';
import {
  describeNearest,
  rowName,
  settingsText,
  summaryLine,
  toCsv,
  toMarkdown,
  type Checked,
} from './core/report.ts';
import { MAX_BYTES, parseTable } from './core/table.ts';

const HELP = `Usage: grimbench <file.csv | -> [options]

Checks whether reported means, SDs, percentages and p-values are arithmetically possible.
Reads comma, semicolon or tab separated text; "-" reads standard input.

Columns (all optional, any order, header names as given):
  label n items data mean sd percent test df1 df2 statistic tails p
  data: integer, binary or continuous    test: t, F, chi2, z or r    tails: one or two
  A row that leaves data or tails empty is never called inconsistent because of it: "depends".

Options:
  --rounding <name>   ${Object.keys(ROUNDINGS).join(' | ')}   (default: either)
  --sd <formula>      unstated (default) | sample (n - 1) | population (n)
  --format <name>     text (default) | csv | md
  --help              Show this help

Exit status: 0 no inconsistencies (rows that depend on missing details do not count), 1 at least one inconsistency, 2 unusable input or options, or
cells that could not be read.
An inconsistency is a reason to ask, not evidence of misconduct.`;

function text(checked: Checked[], settings: Settings): string {
  const out: string[] = [];
  checked.forEach(({ row, result }, i) => {
    if (result.overall === 'empty') return;
    out.push(`${VERDICT_LABEL[result.overall].toUpperCase().padEnd(13)} ${rowName(row, i)}`);
    for (const e of result.errors) out.push(`    ${e.column}: ${e.message}`);
    for (const c of result.checks) {
      out.push(`    ${c.name} (${VERDICT_LABEL[c.verdict].toLowerCase()}): ${c.summary}`);
      if (c.verdict !== 'inconsistent' && c.verdict !== 'depends') continue;
      out.push(...c.why.map((w) => `        ${w}`));
      if (c.nearest.length) out.push(`        Nearest possible: ${describeNearest(c)}`);
      if (c.causes.length)
        out.push('        Common innocent causes:', ...c.causes.map((x) => `          - ${x}`));
    }
  });
  out.push('', `${summaryLine(checked)}  (${settingsText(settings)})`);
  if (checked.some((c) => c.result.overall === 'inconsistent')) {
    out.push('An inconsistency is a reason to ask, not evidence of misconduct.');
  }
  // Labels are untrusted: keep control characters away from the terminal
  // eslint-disable-next-line no-control-regex
  return out.join('\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/g, ' ') + '\n';
}

function main(): number {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      rounding: { type: 'string', default: 'either' },
      sd: { type: 'string', default: 'unstated' },
      format: { type: 'string', default: 'text' },
      help: { type: 'boolean', short: 'h' },
    },
  });
  if (values.help) {
    console.log(HELP);
    return 0;
  }
  const file = positionals[0];
  if (positionals.length !== 1 || !file) throw new Error('Give exactly one file, or - for stdin.');
  if (!Object.hasOwn(ROUNDINGS, values.rounding)) {
    throw new Error(`--rounding must be one of: ${Object.keys(ROUNDINGS).join(', ')}.`);
  }
  if (values.sd !== 'unstated' && values.sd !== 'sample' && values.sd !== 'population') {
    throw new Error('--sd must be unstated, sample or population.');
  }
  if (!['text', 'csv', 'md'].includes(values.format)) {
    throw new Error('--format must be text, csv or md.');
  }
  if (file !== '-' && statSync(file).size > 4 * MAX_BYTES)
    throw new Error('The file is too large.');
  const { rows, notes } = parseTable(readFileSync(file === '-' ? 0 : file, 'utf8'));
  for (const note of notes) console.error(`Note: ${note}`);

  const settings: Settings = { rounding: values.rounding as Rounding, sdFormula: values.sd };
  const results = checkTable(rows, settings);
  const checked = rows.map((row, i) => ({ row, result: results[i]! }));
  const render = { text, csv: toCsv, md: toMarkdown }[values.format as 'text' | 'csv' | 'md'];
  process.stdout.write(render(checked, settings));
  if (checked.some((c) => c.result.overall === 'invalid')) return 2;
  return checked.some((c) => c.result.overall === 'inconsistent') ? 1 : 0;
}

try {
  process.exitCode = main();
} catch (error) {
  console.error(`grimbench: ${error instanceof Error ? error.message : String(error)}`);
  console.error('Run grimbench --help for usage.');
  process.exitCode = 2;
}
