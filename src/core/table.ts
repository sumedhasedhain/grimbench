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
  df1: ['df1', 'df', 'dfn', 'dfnum', 'dfnumerator', 'dfbetween', 'dfeffect'],
  df2: ['df2', 'dfd', 'dfden', 'dfdenominator', 'dferror', 'dfwithin', 'dfresidual'],
  statistic: ['statistic', 'stat', 'value', 'teststatistic', 'testvalue'],
  tails: ['tails', 'tail', 'sided', 'tailed'],
  p: ['p', 'pvalue', 'pval', 'sig'],
};

const BY_ALIAS = new Map(COLUMNS.flatMap((c) => ALIASES[c].map((a) => [a, c] as const)));
const plain = (text: string) => text.toLowerCase().replace(/[^a-z0-9%]/g, '');
const TAILS = /\b(one|two|1|2)[\s-]*(?:tailed|sided)\b/i;

interface Header {
  column: Column | undefined;
  /** Said in the header of the p column, such as "p (one-tailed)" */
  tails?: 'one' | 'two';
  /** The header had a remark in parentheses that is not used */
  remark: boolean;
}

function readHeader(text: string): Header {
  const whole = BY_ALIAS.get(plain(text));
  if (whole) return { column: whole, remark: false };
  const tail = TAILS.exec(text)?.[1];
  const rest = text.replace(TAILS, '');
  const column = BY_ALIAS.get(plain(rest)) ?? BY_ALIAS.get(plain(rest.replace(/\(.*?\)/g, '')));
  if (column === 'p' && tail) {
    return { column, tails: /1|one/i.test(tail) ? 'one' : 'two', remark: false };
  }
  // A remark about tails on any other column is no known header
  return { column: tail ? undefined : column, remark: true };
}

export interface ParsedTable {
  rows: Row[];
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

/** The delimiter of the first line, or '' for a single column. */
export function guessDelimiter(text: string): string {
  const line = text.split('\n').find((l) => l.trim()) ?? '';
  const bare = line.replace(/"[^"]*"/g, '');
  if (bare.includes('\t')) return '\t';
  const semicolons = bare.split(';').length;
  const commas = bare.split(',').length;
  if (semicolons > 1 && semicolons >= commas) return ';';
  return commas > 1 ? ',' : '';
}

const NUMERIC: ReadonlySet<Column> = new Set<Column>([
  'n',
  'items',
  'mean',
  'sd',
  'percent',
  'df1',
  'df2',
  'statistic',
]);
const WITH_FRACTION: ReadonlySet<Column> = new Set<Column>(['mean', 'sd', 'percent', 'statistic']);
const COMMA_HELP =
  'A comma may be part of a number there. Put such cells in quotes, write numbers without commas, or use tabs or semicolons between cells.';

/**
 * In a comma-separated table, "1,028" or "5,19" may be one number or two cells. Refuses rows whose
 * width differs from the header, and describes neighbours that look like one number but fit it.
 */
function checkCommas(grid: string[][], order: (Column | undefined)[]): string[] {
  let example: string | undefined;
  let count = 0;
  grid.forEach((cells, i) => {
    let joined = false;
    cells.forEach((cell, k) => {
      const column = order[k];
      const previous = order[k - 1];
      // An unknown column may hold the second half of a number just as well
      if (k === 0 || (column && !NUMERIC.has(column) && column !== 'p')) return;
      if (/^0\d+$/.test(cell)) {
        throw new Error(
          `Row ${i + 1} has a cell "${clip(cell)}" that starts with 0. ${COMMA_HELP}`,
        );
      }
      const before = cells[k - 1]!;
      const thousands = /^\d{3}(\.\d+)?$/.test(cell) && /^[+-]?\d{1,3}$/.test(before);
      const decimals =
        previous &&
        WITH_FRACTION.has(previous) &&
        /^\d+%?$/.test(cell) &&
        /^[+-]?\d+$/.test(before);
      if (thousands || decimals) {
        joined = true;
        example ??= `Row ${i + 1}: "${before},${cell}"`;
      }
    });
    if (joined) count++;
    if (cells.length !== order.length) {
      throw new Error(
        `Row ${i + 1} has ${cells.length} cells, but the header has ${order.length}. ${COMMA_HELP}`,
      );
    }
  });
  if (!example) return [];
  const more = count > 1 ? ` The same applies to ${count - 1} more.` : '';
  return [`${example} was read as two cells. If it is one number, put it in quotes.${more}`];
}

const cleanCell = (cell: string) =>
  cell.replace(/^'(?=[=+\-@\uff1d\uff0b\uff0d\uff20])/, '').slice(0, MAX_CELL);

/** Applies a header row. Only columns that the table contains appear in the rows. */
function applyHeader(head: string[], grid: string[][]) {
  const headers = head.map(readHeader);
  const order = headers.map(({ column }, i) =>
    column && headers.findIndex((x) => x.column === column) === i ? column : undefined,
  );
  const notes: string[] = [];
  const ignored = head.filter((text, i) => text && !order[i]);
  if (ignored.length) notes.push(`Ignored columns: ${ignored.slice(0, 20).map(clip).join(', ')}.`);
  headers.forEach(({ column, remark }, i) => {
    if (order[i] && remark && column) notes.push(`Read "${clip(head[i]!)}" as ${column}.`);
  });
  const tails = headers.find((x, i) => order[i] && x.tails)?.tails;
  if (tails) notes.push(`Took tails (${tails}-tailed) from the header of p.`);
  const rows = grid.map((cells) => {
    const row: Partial<Row> = {};
    order.forEach((column, i) => {
      if (column) row[column] = cleanCell(cells[i] ?? '');
    });
    if (tails && row.p && !row.tails) row.tails = tails;
    return row;
  });
  return { rows, order, notes };
}

const isNumber = (cell: string) => /^[<>=]?\s*[-+]?\d*[.,]?\d+%?$/.test(cell);

/** Throws an Error with a readable message when the text cannot be used at all. */
export function parseTable(input: string): ParsedTable {
  if (input.length > MAX_BYTES) throw new Error('The table is larger than 1 MB. Split it up.');
  const text = input.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const delimiter = guessDelimiter(text);
  const grid = splitCells(text, delimiter).filter((r) => r.some((c) => c !== ''));
  const head = grid[0];
  if (!head) throw new Error('The table is empty. Paste at least one row.');

  // Numbers rule a header out: one known name could be a coincidence in a data row
  const hasHeader = head.some((c) => readHeader(c).column) && !head.some(isNumber);
  if (!hasHeader && delimiter === ',') {
    throw new Error(
      'No header row found. A table with commas between the cells needs one, because a comma may also be part of a number.',
    );
  }
  if (hasHeader) grid.shift();
  if (!grid.length) throw new Error('The table has a header but no rows.');
  if (grid.length > MAX_ROWS) {
    throw new Error(`The table has ${grid.length} rows; the limit is ${MAX_ROWS}. Split it up.`);
  }

  const { rows, order, notes } = applyHeader(hasHeader ? head : [...COLUMNS], grid);
  if (!hasHeader) {
    notes.push(`No header row found, so columns were read in this order: ${COLUMNS.join(', ')}.`);
  }
  if (delimiter === ',') notes.push(...checkCommas(grid, order));
  const long = grid.findIndex((r) => r.slice(order.length).some(Boolean));
  if (long >= 0) {
    notes.push(
      `Row ${long + 1} has more cells than there are columns; the extra cells were ignored.`,
    );
  }
  const unstated = rows.filter((r) => r.mean && !r.data).length;
  if (unstated) {
    notes.push(
      `${unstated} ${unstated === 1 ? 'mean has' : 'means have'} no data type, so nothing about ${unstated === 1 ? 'it' : 'them'} can be called inconsistent. Fill in data: integer, binary or continuous.`,
    );
  }
  return { rows: rows.map((r) => ({ ...emptyRow(), ...r })), notes };
}

/**
 * Reads spreadsheet cells pasted into the grid at a column. Spreadsheets put tabs between cells, so
 * nothing else splits them. Rows contain only the columns that were pasted.
 */
export function parsePaste(
  input: string,
  start: Column,
): { rows: Partial<Row>[]; notes: string[] } {
  if (input.length > MAX_BYTES) throw new Error('The table is larger than 1 MB. Split it up.');
  const grid = splitCells(input.replace(/\r\n?/g, '\n').replace(/\n+$/, ''), '\t');
  const head = grid[0] ?? [];
  const known = head.map((c) => readHeader(c).column);
  // A single column has a header only if it names the column it was pasted into
  const hasHeader =
    grid.length > 1 &&
    !head.some(isNumber) &&
    (head.length === 1 ? known[0] === start : known.filter(Boolean).length > 1);
  if (hasHeader) {
    const { rows, notes } = applyHeader(head, grid.slice(1));
    return { rows, notes };
  }
  const targets = COLUMNS.slice(COLUMNS.indexOf(start));
  const rows = grid.map((cells) =>
    Object.fromEntries(cells.slice(0, targets.length).map((c, k) => [targets[k], cleanCell(c)])),
  );
  const notes: string[] = [];
  if (grid.some((cells) => cells.slice(targets.length).some(Boolean))) {
    notes.push('Some pasted cells did not fit to the right of this column.');
  }
  if (!input.includes('\t') && head.join('').match(/[,;].*[,;]/)) {
    notes.push('Cells were not split at commas. For CSV text, use "Paste or import a table".');
  }
  return { rows, notes };
}
