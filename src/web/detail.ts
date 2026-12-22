/** The explanation of one row, with a ruler that shows achievable values against the reported one. */
import { VERDICT_LABEL, type Check, type Row, type RowResult } from '../core/check.ts';
import { interval, parseReported, toNumber, type Rounding } from '../core/decimal.ts';
import { describeNearest, rowName } from '../core/report.ts';
import { h } from './dom.ts';

interface Mark {
  value: number;
  label?: string;
}

/**
 * Band: all exact values that would be printed as reported. Marks: values that can occur.
 * The figure repeats what the text says, so it is hidden from assistive technology.
 */
function ruler(reported: string, band: [number, number], marks: Mark[], caption: string) {
  const values = [...marks.map((m) => m.value), ...band];
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const pad = (hi - lo) * 0.18;
  const at = (x: number) => ((x - lo + pad) / (hi - lo + 2 * pad)) * 100;
  const scale = h('div', { class: 'scale' });
  const window = h('div', { class: 'window' }, h('span', {}, reported));
  window.style.left = `${at(band[0])}%`;
  window.style.width = `${at(band[1]) - at(band[0])}%`;
  scale.append(window);
  for (const m of marks) {
    const hit = m.value >= band[0] && m.value <= band[1];
    const tick = h('div', { class: hit ? 'tick hit' : 'tick' }, m.label && h('span', {}, m.label));
    tick.style.left = `${at(m.value)}%`;
    scale.append(tick);
  }
  return h(
    'figure',
    { class: 'ruler', 'aria-hidden': 'true' },
    scale,
    h('figcaption', {}, `Ticks: ${caption}. Shaded: everything printed as ${reported}.`),
  );
}

function rulerFor(check: Check, row: Row, rounding: Rounding) {
  if (check.verdict !== 'consistent' && check.verdict !== 'inconsistent') return null;
  const isPercent = check.name === 'Percentage';
  if (check.name === 'GRIM' || isPercent) {
    const text = isPercent ? row.percent.replace(/\s*%$/, '') : row.mean;
    const v = parseReported(text);
    if (typeof v === 'string') return null;
    const band = toNumber(interval(v, rounding));
    const sign = v.negative ? -1 : 1;
    const cells = isPercent ? Number(row.n) : Number(row.n) * Number(row.items || 1);
    const step = (isPercent ? 100 : 1) / cells;
    const first = Math.max(0, Math.floor(band[0] / step) - 1);
    const last = Math.min(Math.ceil(band[1] / step) + 1, isPercent ? cells : Infinity);
    const marks: Mark[] = [];
    for (let k = first; k <= last; k++) {
      const value = k * step;
      const hit = value >= band[0] && value <= band[1];
      const label = `${sign < 0 ? '-' : ''}${k}/${cells}`;
      const named = check.nearest.length ? check.nearest.some((x) => x.fraction === label) : hit;
      marks.push({ value: sign * value, ...(named ? { label } : {}) });
    }
    const shown: [number, number] = sign < 0 ? [-band[1], -band[0]] : band;
    return ruler(text, shown, marks, 'values that can occur');
  }
  if ((check.name === 'GRIMMER' || check.name === 'DEBIT') && check.nearest.length) {
    const v = parseReported(row.sd);
    if (typeof v === 'string') return null;
    return ruler(
      v.text,
      toNumber(interval(v, rounding)),
      check.nearest.map((x) => ({ value: Number(x.exact), label: x.exact })),
      'nearest SDs that can occur',
    );
  }
  return null;
}

function checkBlock(check: Check, row: Row, rounding: Rounding) {
  const figure = rulerFor(check, row, rounding);
  return h(
    'article',
    { class: `check ${check.verdict}` },
    h('h3', {}, check.name, ' ', h('span', { class: 'tag' }, VERDICT_LABEL[check.verdict])),
    h('p', {}, check.summary),
    figure,
    check.nearest.length > 0 &&
      h('p', { class: 'nearest' }, h('b', {}, 'Nearest possible: '), describeNearest(check)),
    check.why.length > 0 && h('ul', { class: 'why' }, ...check.why.map((w) => h('li', {}, w))),
    check.causes.length > 0 &&
      h(
        'div',
        { class: 'causes' },
        h('h4', {}, 'Common innocent causes'),
        h('ul', {}, ...check.causes.map((c) => h('li', {}, c))),
      ),
  );
}

export function renderDetail(
  pane: HTMLElement,
  index: number,
  row: Row,
  result: RowResult,
  rounding: Rounding,
): void {
  if (result.overall === 'empty') {
    pane.replaceChildren(
      h('h2', {}, `Row ${index + 1} is empty`),
      h('p', {}, 'Fill in what the paper reports. Any of these is enough:'),
      h(
        'ul',
        {},
        h('li', {}, 'n and mean, with data set to integer for ratings or counts (GRIM)'),
        h('li', {}, 'the same plus sd (GRIMMER), or DEBIT when data is set to binary'),
        h('li', {}, 'n and percent, with data set to binary'),
        h('li', {}, 'test, df1, statistic and p, plus df2 for F'),
      ),
      h('p', {}, 'Type numbers exactly as printed: 5.20 says more than 5.2.'),
    );
    return;
  }
  pane.replaceChildren(
    h('h2', {}, rowName(row, index)),
    ...result.errors.map((e) =>
      h('p', { class: 'cell-error' }, h('b', {}, `${e.column}: `), e.message),
    ),
    ...result.checks.map((c) => checkBlock(c, row, rounding)),
  );
}
