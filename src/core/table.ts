/** Reads tables pasted from a spreadsheet or loaded from a CSV file. */
import { COLUMNS, emptyRow, type Column, type Row } from './check.ts';
import { clip } from './decimal.ts';

export const MAX_ROWS = 1000;
export const MAX_BYTES = 1_000_000;
export const MAX_CELL = 200;

const ALIASES: Record<Column, string[]> = {
  label: ['label', 'variable', 'measure', 'name', 'row', 'description'],
  n: ['n', 'samplesize', 'groupsize', 'groupn'],
  items: ['items', 'item', 'scaleitems', 'nitems', 'numberofitems'],
  data: ['data', 'datatype', 'type', 'kind'],
  mean: ['mean', 'm', 'average', 'avg'],
  sd: ['sd', 'std', 'stdev', 'stddev', 'standarddeviation'],
  percent: ['percent', '%', 'pct', 'percentage'],
  test: ['test', 'testtype', 'stattype'],
  df1: ['df1', 'df', 'dfn', 'dfnum', 'dfbetween'],
  df2: ['df2', 'dfd', 'dfden', 'dferror', 'dfwithin'],
  statistic: ['statistic', 'stat', 'value', 'teststatistic', 'testvalue'],
  tails: ['tails', 'tail', 'sided', 'tailed'],
  p: ['p', 'pvalue', 'pval', 'sig'],
};

const BY_ALIAS = new Map(COLUMNS.flatMap((c) => ALIASES[c].map((a) => [a, c] as const)));
const columnFor = (header: string) =>
  BY_ALIAS.get(
    header
      .toLowerCase()
      .replace(/\(.*?\)/g, '')
      .replace(/[^a-z0-9%]/g, ''),
  );

export interface ParsedTable {
  rows: Row[];
  hasHeader: boolean;
  /** Things the reader should know about how the text was understood */
  notes: string[];
}

/** Splits delimited text into cells, honouring double quotes (RFC 4180). */
export function splitCells(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const endCell = () => {
    row.push(cell.trim());
    cell = '';
  };
  const endRow = () => {
    endCell();
    rows.push(row);
    row = [];
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = false;
    } else if (c === '"' && cell.trim() === '') {
      cell = '';
      quoted = true;
    } else if (c === delimiter) endCell();
    else if (c === '\n') endRow();
    else if (c !== '\r') cell += c;
  }
  if (quoted) throw new Error('A quoted cell is never closed. Check the table for a stray " mark.');
  if (cell || row.length) endRow();
  return rows;
}

export function guessDelimiter(text: string): string {
  const line = text.split('\n').find((l) => l.trim()) ?? '';
  const bare = line.replace(/"[^"]*"/g, '');
  if (bare.includes('\t')) return '\t';
  return bare.split(';').length > bare.split(',').length ? ';' : ',';
}

/** Throws an Error with a readable message when the text cannot be used at all. */
export function parseTable(input: string): ParsedTable {
  if (input.length > MAX_BYTES) throw new Error('The table is larger than 1 MB. Split it up.');
  const text = input.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const grid = splitCells(text, guessDelimiter(text)).filter((r) => r.some((c) => c !== ''));
  const head = grid[0];
  if (!head) throw new Error('The table is empty. Paste at least one row.');

  const notes: string[] = [];
  let order: (Column | undefined)[];
  // One known name could be a coincidence in a data row (a label "Value"); numbers rule a header out.
  const known = head.map(columnFor);
  const hasHeader = known.some(Boolean) && !head.some((c) => /^[<>=]?\s*[-+]?\d*\.?\d+%?$/.test(c));
  if (hasHeader) {
    grid.shift();
    order = known.map((c, i) => (c && known.indexOf(c) === i ? c : undefined));
    const ignored = head.filter((h, i) => h && !order[i]);
    if (ignored.length) {
      notes.push(`Ignored columns: ${ignored.slice(0, 20).map(clip).join(', ')}.`);
    }
    if (!grid.length) throw new Error('The table has a header but no rows.');
  } else {
    order = [...COLUMNS];
    notes.push(`No header row found, so columns were read in this order: ${COLUMNS.join(', ')}.`);
  }
  if (grid.length > MAX_ROWS) {
    throw new Error(`The table has ${grid.length} rows; the limit is ${MAX_ROWS}. Split it up.`);
  }

  const long = grid.findIndex((r) => r.slice(order.length).some(Boolean));
  if (long >= 0) {
    notes.push(
      `Row ${long + 1} has more cells than there are columns; the extra cells were ignored.`,
    );
  }
  const rows = grid.map((cells) => {
    const row = emptyRow();
    order.forEach((column, i) => {
      // An apostrophe in front marks text in spreadsheets, and our own export uses it
      if (column) row[column] = (cells[i] ?? '').replace(/^'(?=[=+\-@])/, '').slice(0, MAX_CELL);
    });
    return row;
  });
  const assumed = rows.filter((r) => r.mean && !r.data).length;
  if (assumed) {
    notes.push(
      `${assumed} ${assumed === 1 ? 'mean has' : 'means have'} no data type and will be checked as whole-number data. Set data to continuous for measurements such as weight or time.`,
    );
  }
  return { rows, hasHeader, notes };
}
