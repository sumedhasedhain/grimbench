/** Exports: an annotated CSV and a neutral Markdown note for authors or editors. */
import {
  COLUMNS,
  VERDICT_LABEL,
  type Check,
  type CheckName,
  type Row,
  type RowResult,
  type Settings,
} from './check.ts';
import { ROUNDINGS } from './decimal.ts';
import { formatP } from './pvalue.ts';

export interface Checked {
  row: Row;
  result: RowResult;
}

const CHECK_NAMES: CheckName[] = ['GRIM', 'GRIMMER', 'DEBIT', 'Percentage', 'p-value'];

export const describeNearest = (check: Check) =>
  check.nearest
    .map((x) =>
      x.fraction
        ? `${x.printed} (${x.fraction} = ${x.exact})`
        : `${x.printed} (${x.exact} before rounding)`,
    )
    .join(' or ');

const SD_FORMULAS = {
  unstated: 'SD formula not stated',
  sample: 'SD divides by n - 1',
  population: 'SD divides by n',
};

export const settingsText = (s: Settings) =>
  `rounding: ${ROUNDINGS[s.rounding].toLowerCase()}; ${SD_FORMULAS[s.sdFormula]}`;

export function counts(checked: Checked[]) {
  const by = (o: RowResult['overall']) => checked.filter((c) => c.result.overall === o).length;
  return {
    total: checked.length - by('empty'),
    inconsistent: by('inconsistent'),
    depends: by('depends'),
    consistent: by('consistent'),
    noPower: by('no-power'),
    notChecked: by('not-checked'),
    invalid: by('invalid'),
  };
}

export function summaryLine(checked: Checked[]): string {
  const c = counts(checked);
  const parts = [
    `${c.total} ${c.total === 1 ? 'row' : 'rows'}`,
    `${c.inconsistent} inconsistent`,
    `${c.consistent} consistent`,
  ];
  if (c.depends) parts.push(`${c.depends} depending on missing details`);
  if (c.noPower) parts.push(`${c.noPower} without power`);
  if (c.notChecked) parts.push(`${c.notChecked} not checked`);
  if (c.invalid) parts.push(`${c.invalid} unreadable`);
  return parts.join(', ');
}

function csvCell(value: string): string {
  // Spreadsheets run cells that start with these characters as formulas; plain numbers are safe
  // They get an apostrophe, also after a semicolon, which some spreadsheets take for a cell border
  const safe = /^[+-]?[\d.]+$/.test(value)
    ? value
    : value.replace(/(^|;)(\s*)(?=[=+\-@\uff1d\uff0b\uff0d\uff20])/g, "$1'$2");
  return /[",\n\r;]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

export function toCsv(checked: Checked[], settings: Settings): string {
  const lines = [
    [
      ...COLUMNS,
      'result',
      ...CHECK_NAMES.map((c) => `check_${c.toLowerCase().replace('-', '_')}`),
      'nearest_possible',
      'recomputed_p',
      'explanation',
      'settings',
    ],
  ];
  for (const { row, result } of checked) {
    if (result.overall === 'empty') continue;
    const flagged = result.checks.filter((c) => c.verdict === 'inconsistent');
    const p = result.checks.find((c) => c.recomputed)?.recomputed;
    lines.push([
      ...COLUMNS.map((c) => row[c]),
      VERDICT_LABEL[result.overall],
      ...CHECK_NAMES.map((name) => {
        const check = result.checks.find((c) => c.name === name);
        return check ? VERDICT_LABEL[check.verdict] : '';
      }),
      flagged.map(describeNearest).filter(Boolean).join('; '),
      p ? `${formatP(p[0])} to ${formatP(p[1])}` : '',
      [...result.errors.map((e) => e.message), ...result.checks.map((c) => c.summary)].join(' '),
      settingsText(settings),
    ]);
  }
  return lines.map((l) => l.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

/** Escapes characters that Markdown or HTML would interpret. */
const md = (s: string) =>
  s.replace(/[\\`*_{}[\]<>#|~!&]/g, (c) => (c === '<' ? '&lt;' : c === '&' ? '&amp;' : `\\${c}`));

export function rowName(row: Row, index: number): string {
  // One line, so that a label cannot imitate another heading or result
  const label = row.label.replace(/\s+/g, ' ').trim();
  return label ? `Row ${index + 1}, ${label}` : `Row ${index + 1}`;
}

export function toMarkdown(checked: Checked[], settings: Settings): string {
  const out = [
    '# Note on the arithmetic of reported statistics',
    '',
    'This note lists reported values that could not be reproduced from the other numbers given with them. It is a request for clarification. An inconsistency does not show misconduct or that a conclusion is wrong; typing errors, missing answers and rounding are common causes.',
    '',
    `Checked: ${summaryLine(checked)}. Settings: ${settingsText(settings)}.`,
    '',
  ];
  const flagged = checked
    .map((c, index) => ({ ...c, index }))
    .filter((c) => c.result.overall === 'inconsistent');
  if (!flagged.length) {
    out.push('No inconsistencies were found among the values that could be checked.', '');
  }
  for (const { row, result, index } of flagged) {
    out.push(`## ${md(rowName(row, index))}`, '');
    const reported = COLUMNS.filter((c) => c !== 'label' && row[c]).map((c) => `${c} ${row[c]}`);
    out.push(`Reported: ${md(reported.join(', '))}`, '');
    for (const check of result.checks.filter((c) => c.verdict === 'inconsistent')) {
      out.push(`- **${check.name}.** ${md(check.summary)}`);
      out.push(...check.why.map((w) => `  - ${md(w)}`));
      if (check.nearest.length) {
        out.push(`  - Nearest possible: ${md(describeNearest(check))}.`);
      }
      out.push(`  - Common innocent causes: ${check.causes.map(md).join(' ')}`);
    }
    out.push('');
  }
  const names = new Set(
    flagged.flatMap(({ result }) =>
      result.checks.filter((c) => c.verdict === 'inconsistent').map((c) => c.name),
    ),
  );
  const questions = [
    ...(names.size > (names.has('p-value') ? 1 : 0)
      ? ['How many observations does each value listed above rest on, after missing answers?']
      : []),
    ...(names.has('GRIM') || names.has('GRIMMER')
      ? ['Are any of these variables averages of several items, or recorded in fractions?']
      : []),
    ...(names.has('p-value')
      ? [
          'Are the listed p-values one- or two-tailed, and were they or the degrees of freedom corrected?',
          'Which test or method produced the listed p-values?',
        ]
      : []),
    'How were the values rounded, and could the listed ones be checked against the data?',
  ];
  if (flagged.length) {
    out.push('## Questions for the authors', '', ...questions.map((q, i) => `${i + 1}. ${q}`), '');
  }
  const skipped = checked.filter((c) =>
    ['depends', 'no-power', 'not-checked', 'invalid'].includes(c.result.overall),
  ).length;
  if (skipped) {
    out.push(
      `For ${skipped} further ${skipped === 1 ? 'row' : 'rows'} no conclusion was possible, because the check has no power there, a detail is not stated, or a cell could not be read.`,
      '',
    );
  }
  out.push(
    'Methods: GRIM (Brown & Heathers, 2017), GRIMMER (Anaya, 2016; Allard, 2018), DEBIT (Heathers & Brown, 2019), and p-values recomputed from the test statistic. Prepared with grimbench.',
    '',
  );
  return out.join('\n');
}
