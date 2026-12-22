/** The GRIM map, after Figure 1 of Brown and Heathers (2017). */
import type { Row } from '../core/check.ts';
import type { Checked } from '../core/report.ts';
import { interval, parseReported, type Rounding } from '../core/decimal.ts';
import { totals } from '../core/descriptives.ts';
import { $ } from './dom.ts';

const SIZE = 100;
const CELL = 4;

const ending = (e: number) => String(e).padStart(2, '0');

function possible(cells: number, e: number, rounding: Rounding): boolean {
  // Any whole part gives the same answer; 1 avoids the edge at zero
  const v = parseReported(`1.${ending(e)}`);
  if (typeof v === 'string') return true;
  const [first, last] = totals(interval(v, rounding), BigInt(cells));
  return first <= last;
}

/** Where a row's mean belongs on the map, if it has two decimals and few enough values. */
function placeOf(row: Row): [cells: number, ending: number] | null {
  const digits = /\.(\d\d)$/.exec(row.mean.trim())?.[1];
  const cells = Number(row.n) * Number(row.items || 1);
  return digits && Number.isInteger(cells) && cells >= 1 && cells <= SIZE
    ? [cells, Number(digits)]
    : null;
}

export function pointMapAt(row: Row): void {
  const place = placeOf(row);
  if (!place) return;
  $<HTMLInputElement>('map-n').value = String(place[0]);
  $<HTMLInputElement>('map-ending').value = String(place[1]);
}

let background: { rounding: Rounding; image: ImageData } | undefined;

export function drawMap(checked: Checked[], rounding: Rounding): void {
  const canvas = $<HTMLCanvasElement>('map');
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const css = getComputedStyle(document.documentElement);
  if (background?.rounding !== rounding) {
    ctx.fillStyle = css.getPropertyValue('--map-open');
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = css.getPropertyValue('--map-shut');
    for (let n = 1; n <= SIZE; n++) {
      for (let e = 0; e < SIZE; e++) {
        if (!possible(n, e, rounding)) {
          ctx.fillRect((n - 1) * CELL, (SIZE - 1 - e) * CELL, CELL, CELL);
        }
      }
    }
    background = { rounding, image: ctx.getImageData(0, 0, canvas.width, canvas.height) };
  }
  ctx.putImageData(background.image, 0, 0);

  let shown = 0;
  const flag = css.getPropertyValue('--flag');
  const centre = (n: number, e: number): [number, number] => [
    (n - 0.5) * CELL,
    (SIZE - 0.5 - e) * CELL,
  ];
  for (const { row, result } of checked) {
    const grim = result.checks.find((c) => c.name === 'GRIM');
    const place = placeOf(row);
    if (!grim || !place || grim.verdict === 'not-checked') continue;
    shown++;
    ctx.beginPath();
    ctx.arc(...centre(...place), 6, 0, 2 * Math.PI);
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#fff';
    ctx.stroke();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle =
      grim.verdict === 'inconsistent' ? flag : grim.verdict === 'depends' ? '#b87700' : '#0b6b57';
    ctx.stroke();
  }

  const n = clampInput('map-n', 1, SIZE);
  const e = clampInput('map-ending', 0, SIZE - 1);
  const [x, y] = centre(n, e);
  ctx.fillStyle = flag;
  ctx.fillRect(x - 0.5, 0, 1, canvas.height);
  ctx.fillRect(0, y - 0.5, canvas.width, 1);

  const count = Array.from({ length: SIZE }, (_, i) => possible(n, i, rounding)).filter(Boolean);
  $('map-out').textContent =
    `A mean ending in .${ending(e)} is ${possible(n, e, rounding) ? 'possible' : 'impossible'} ` +
    `with ${n} whole-number ${n === 1 ? 'value' : 'values'}. ${count.length} of 100 endings can occur.`;
  $('map-key').textContent = shown
    ? `Circles mark the ${shown === 1 ? 'one mean' : `${shown} means`} in the table that ${shown === 1 ? 'fits' : 'fit'} on this map.`
    : 'Means from the table with two decimals and at most 100 values appear here as circles.';
}

function clampInput(id: string, min: number, max: number): number {
  const x = Math.round(Number($<HTMLInputElement>(id).value));
  return Math.min(max, Math.max(min, Number.isFinite(x) ? x : min));
}

export function setupMap(redraw: () => void): void {
  for (const id of ['map-n', 'map-ending']) $(id).addEventListener('input', redraw);
  const canvas = $<HTMLCanvasElement>('map');
  canvas.addEventListener('click', (event) => {
    const box = canvas.getBoundingClientRect();
    const n = Math.floor(((event.clientX - box.left) / box.width) * SIZE) + 1;
    const e = SIZE - 1 - Math.floor(((event.clientY - box.top) / box.height) * SIZE);
    $<HTMLInputElement>('map-n').value = String(n);
    $<HTMLInputElement>('map-ending').value = String(e);
    redraw();
  });
}
