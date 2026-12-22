import example from '../../examples/synthetic-study.csv?raw';
import {
  checkRow,
  COLUMNS,
  DEFAULTS,
  emptyRow,
  VERDICT_LABEL,
  type Column,
  type Row,
  type Settings,
} from '../core/check.ts';
import { ROUNDINGS, type Rounding } from '../core/decimal.ts';
import { summaryLine, toCsv, toMarkdown, type Checked } from '../core/report.ts';
import {
  guessDelimiter,
  MAX_BYTES,
  MAX_CELL,
  MAX_ROWS,
  parseTable,
  splitCells,
} from '../core/table.ts';
import { renderDetail } from './detail.ts';
import { $, download, h } from './dom.ts';
import { drawMap, pointMapAt, setupMap } from './map.ts';

const HINT: Partial<Record<Column, string>> = {
  items: 'Items averaged per person. Empty means 1.',
  data: 'integer (default), binary (0/1) or continuous',
  test: 't, F, chi2, z or r',
  df1: 'Degrees of freedom; for r, pairs minus 2',
  df2: 'Second degrees of freedom, only for F',
  tails: 'two (default) or one',
  p: 'As printed: .032, < .001 or > .05',
};
const OPTIONS: Partial<Record<Column, string[]>> = {
  data: ['integer', 'binary', 'continuous'],
  test: ['t', 'F', 'chi2', 'z', 'r'],
  tails: ['two', 'one'],
};
const BLANK_ROWS = 6;

const settings: Settings = { ...DEFAULTS };
let checked: Checked[] = [];
let selected = 0;

const check = (row: Row): Checked => ({ row, result: checkRow(row, settings) });
const blank = (count: number) => Array.from({ length: count }, () => check(emptyRow()));
const used = () => checked.filter((c) => c.result.overall !== 'empty');
const body = h('tbody');

function verdictText(i: number): string {
  const { overall } = checked[i]!.result;
  return overall === 'empty' ? '' : VERDICT_LABEL[overall];
}

function rowElement(i: number): HTMLTableRowElement {
  const button = h('button', { type: 'button', class: 'verdict' });
  button.addEventListener('click', () => {
    select(i);
    $('detail').scrollIntoView({ block: 'nearest' });
  });
  const tr = h('tr', {}, h('th', { scope: 'row' }, button));
  for (const column of COLUMNS) {
    const input = h('input', {
      'aria-label': `${column}, row ${i + 1}`,
      'data-column': column,
      class: `c-${column}`,
      autocomplete: 'off',
      spellcheck: 'false',
      maxlength: '200',
    });
    if (OPTIONS[column]) input.setAttribute('list', `options-${column}`);
    input.value = checked[i]!.row[column];
    input.addEventListener('input', () => edit(i, column, input.value));
    input.addEventListener('focus', () => select(i));
    input.addEventListener('keydown', (event) => move(event, i, column));
    input.addEventListener('paste', (event) => pasteCells(event, i, column));
    tr.append(h('td', {}, input));
  }
  return tr;
}

function paintRow(i: number): void {
  const tr = body.rows[i];
  if (!tr) return;
  const { result, row } = checked[i]!;
  tr.className = `${result.overall}${i === selected ? ' selected' : ''}`;
  const button = tr.querySelector('button')!;
  button.replaceChildren(h('span', { class: 'number' }, String(i + 1)), ` ${verdictText(i)}`);
  button.setAttribute('aria-pressed', String(i === selected));
  button.setAttribute('aria-label', `Row ${i + 1}: ${VERDICT_LABEL[result.overall]}. Explain`);
  for (const input of tr.querySelectorAll('input')) {
    const column = input.dataset['column'] as Column;
    if (input.value !== row[column]) input.value = row[column];
    const bad = result.errors.some((e) => e.column === column);
    input.setAttribute('aria-invalid', String(bad));
  }
}

function paintOutputs(): void {
  const { row, result } = checked[selected]!;
  renderDetail($('detail'), selected, row, result, settings.rounding);
  const any = used().length > 0;
  $('summary').textContent = any ? summaryLine(checked) : 'No values yet.';
  $<HTMLButtonElement>('save-csv').disabled = !any;
  $<HTMLButtonElement>('save-md').disabled = !any;
  $<HTMLButtonElement>('clear').disabled = !any;
  pointMapAt(row);
  drawMap(checked, settings.rounding);
}

function select(i: number): void {
  if (i === selected) return;
  const before = selected;
  selected = i;
  paintRow(before);
  paintRow(i);
  paintOutputs();
}

function edit(i: number, column: Column, value: string): void {
  checked[i] = check({ ...checked[i]!.row, [column]: value });
  if (i === checked.length - 1 && value && checked.length < MAX_ROWS) {
    checked.push(...blank(1));
    body.append(rowElement(i + 1));
    paintRow(i + 1);
  }
  paintRow(i);
  paintOutputs();
}

function setRows(next: Checked[]): void {
  checked = next;
  while (checked.length < BLANK_ROWS) checked.push(...blank(1));
  if (checked.at(-1)!.result.overall !== 'empty' && checked.length < MAX_ROWS) {
    checked.push(...blank(1));
  }
  // Start at the first row that needs attention
  const flagged = checked.findIndex((c) => c.result.overall === 'inconsistent');
  selected = Math.max(0, flagged);
  body.replaceChildren(...checked.map((_, i) => rowElement(i)));
  checked.forEach((_, i) => paintRow(i));
  paintOutputs();
}

const cellInput = (i: number, column: Column) =>
  body.rows[i]?.querySelector<HTMLInputElement>(`[data-column="${column}"]`);

function move(event: KeyboardEvent, i: number, column: Column): void {
  // Arrow keys belong to the suggestion list in columns that have one
  const arrows = !OPTIONS[column];
  const step =
    event.key === 'Enter'
      ? event.shiftKey
        ? -1
        : 1
      : arrows && event.key === 'ArrowDown'
        ? 1
        : arrows && event.key === 'ArrowUp'
          ? -1
          : 0;
  if (!step) return;
  const target = cellInput(i + step, column);
  if (!target) return;
  event.preventDefault();
  target.focus();
  target.select();
}

function pasteCells(event: ClipboardEvent, i: number, column: Column): void {
  const text = event.clipboardData?.getData('text/plain').replace(/\r\n?/g, '\n') ?? '';
  if (!/[\t\n]/.test(text.replace(/\n+$/, ''))) return; // a single cell: let the browser do it
  event.preventDefault();
  try {
    const table = parseTable(text);
    const start = COLUMNS.indexOf(column);
    let incoming: Partial<Row>[] = table.rows;
    let note = table.notes.join(' ');
    if (!table.hasHeader) {
      const grid = splitCells(text, guessDelimiter(text));
      incoming = grid.map((cells) =>
        Object.fromEntries(
          cells
            .slice(0, COLUMNS.length - start)
            .map((c, k) => [COLUMNS[start + k], c.slice(0, MAX_CELL)]),
        ),
      );
      const lost = grid.some((cells) => cells.slice(COLUMNS.length - start).some(Boolean));
      note = lost ? 'Some pasted cells did not fit to the right of this column.' : '';
    }
    if (i + incoming.length > MAX_ROWS) throw new Error(`The limit is ${MAX_ROWS} rows.`);
    const next = [...checked];
    incoming.forEach((cells, k) => {
      next[i + k] = check({ ...(next[i + k]?.row ?? emptyRow()), ...cells });
    });
    setRows(next);
    select(i);
    cellInput(i, column)?.focus();
    say(`Pasted ${incoming.length} rows. ${note}`);
  } catch (error) {
    say(messageOf(error));
  }
}

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));
const say = (message: string) => void ($('notes').textContent = message);

function setupImport(): void {
  const dialog = $<HTMLDialogElement>('import');
  const text = $<HTMLTextAreaElement>('import-text');
  const file = $<HTMLInputElement>('import-file');
  const error = $('import-error');
  $('open-import').addEventListener('click', () => {
    error.textContent = '';
    dialog.showModal();
    text.focus();
  });
  file.addEventListener('change', async () => {
    const chosen = file.files?.[0];
    if (!chosen) return;
    error.textContent = '';
    if (chosen.size > MAX_BYTES) error.textContent = 'The file is larger than 1 MB. Split it up.';
    else {
      try {
        text.value = await chosen.text();
      } catch {
        error.textContent = 'The file could not be read. Try pasting its contents instead.';
      }
    }
    file.value = '';
  });
  const load = (keep: boolean) => {
    try {
      const { rows, notes } = parseTable(text.value);
      const before = keep ? used() : [];
      if (before.length + rows.length > MAX_ROWS) throw new Error(`The limit is ${MAX_ROWS} rows.`);
      setRows([...before, ...rows.map(check)]);
      say([`Loaded ${rows.length} ${rows.length === 1 ? 'row' : 'rows'}.`, ...notes].join(' '));
      text.value = '';
      dialog.close();
    } catch (e) {
      error.textContent = messageOf(e);
    }
  };
  $('import-replace').addEventListener('click', () => load(false));
  $('import-add').addEventListener('click', () => load(true));
}

function setup(): void {
  $('grid').append(
    h(
      'thead',
      {},
      h(
        'tr',
        { class: 'groups' },
        h('td'),
        h('td'),
        h('th', { colspan: '6', scope: 'colgroup' }, 'Descriptives'),
        h('th', { colspan: '6', scope: 'colgroup' }, 'Test result'),
      ),
      h(
        'tr',
        {},
        h('th', { scope: 'col' }, 'Result'),
        ...COLUMNS.map((c) => h('th', { scope: 'col', title: HINT[c] ?? '' }, c)),
      ),
    ),
    body,
  );
  for (const [column, options] of Object.entries(OPTIONS)) {
    document.body.append(
      h('datalist', { id: `options-${column}` }, ...options.map((o) => h('option', { value: o }))),
    );
  }

  const rounding = $<HTMLSelectElement>('rounding');
  rounding.append(...Object.entries(ROUNDINGS).map(([v, t]) => h('option', { value: v }, t)));
  const formula = $<HTMLSelectElement>('sd-formula');
  const recheck = () => {
    settings.rounding = rounding.value as Rounding;
    settings.sdFormula = formula.value as Settings['sdFormula'];
    checked = checked.map((c) => check(c.row));
    checked.forEach((_, i) => paintRow(i));
    paintOutputs();
  };
  // Browsers may restore earlier choices on reload, so read them back
  rounding.value = settings.rounding;
  formula.value = settings.sdFormula;
  rounding.addEventListener('change', recheck);
  formula.addEventListener('change', recheck);

  const mayDiscard = () => !used().length || confirm('Discard the rows in the table?');
  $('example').addEventListener('click', () => {
    if (!mayDiscard()) return;
    setRows(parseTable(example).rows.map(check));
    say('Loaded a synthetic example. The numbers describe no real study.');
  });
  $('clear').addEventListener('click', () => {
    if (!mayDiscard()) return;
    setRows(blank(BLANK_ROWS));
    say('');
  });
  // The byte order mark makes Excel read the file as UTF-8
  $('save-csv').addEventListener('click', () =>
    download('grimbench.csv', 'text/csv', '\uFEFF' + toCsv(used(), settings)),
  );
  $('save-md').addEventListener('click', () =>
    download('grimbench-note.md', 'text/markdown', toMarkdown(checked, settings)),
  );
  addEventListener('beforeunload', (event) => {
    if (used().length) event.preventDefault();
  });
  setupImport();
  setupMap(() => drawMap(checked, settings.rounding));
  setRows(blank(BLANK_ROWS));
}

setup();
