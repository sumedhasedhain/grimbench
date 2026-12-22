import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const cell = (page: Page, column: string, row: number) =>
  page.getByLabel(`${column}, row ${row}`, { exact: true });
const rowButton = (page: Page, row: number) =>
  page.getByRole('button', { name: new RegExp(`^Row ${row}:`) });
const detail = (page: Page) => page.locator('#detail');

let problems: string[];
test.beforeEach(async ({ page }) => {
  problems = [];
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('request', (r) => {
    if (!/^(http:\/\/localhost:4203|blob:)/.test(r.url())) problems.push(`request to ${r.url()}`);
  });
  await page.goto('/');
});
test.afterEach(() => expect(problems).toEqual([]));

async function paste(page: Page, column: string, row: number, text: string) {
  await cell(page, column, row).evaluate((input, value) => {
    const data = new DataTransfer();
    data.setData('text/plain', value);
    input.dispatchEvent(
      new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }),
    );
  }, text);
}

test('typing a row explains an impossible mean and clears when corrected', async ({ page }) => {
  await expect(detail(page)).toContainText('Row 1 is empty');
  await expect(page.locator('#save-csv')).toBeDisabled();
  await cell(page, 'n', 1).fill('28');
  await expect(rowButton(page, 1)).toHaveText(/Not checked/);
  await cell(page, 'mean', 1).fill('5.19');
  await expect(rowButton(page, 1)).toHaveText(/Depends/);
  await cell(page, 'data', 1).fill('integer');
  await expect(rowButton(page, 1)).toHaveText(/Inconsistent/);
  await expect(detail(page)).toContainText('5.18 (145/28 = 5.1786) or 5.21 (146/28 = 5.2143)');
  await expect(detail(page)).toContainText('Common innocent causes');
  await cell(page, 'mean', 1).fill('5.18');
  await expect(rowButton(page, 1)).toHaveText(/ Consistent/);
  await expect(detail(page)).not.toContainText('Common innocent causes');
});

test('unreadable cells are marked, not flagged', async ({ page }) => {
  await cell(page, 'n', 1).fill('28');
  await cell(page, 'mean', 1).fill('5,19');
  await expect(rowButton(page, 1)).toHaveText(/Cannot read/);
  await expect(cell(page, 'mean', 1)).toHaveAttribute('aria-invalid', 'true');
  await expect(detail(page)).toContainText('Use a point for decimals');
});

test('imports a pasted table and a file, and reports a bad one', async ({ page }) => {
  await page.getByRole('button', { name: 'Paste or import a table' }).click();
  await page.getByRole('button', { name: 'Replace the table' }).click();
  await expect(page.getByRole('alert')).toContainText('empty');
  await page
    .getByLabel('Table', { exact: true })
    .fill('Variable\tN\tM\tsite\tData\nA\t28\t5.19\tx\tinteger');
  await page.getByRole('button', { name: 'Replace the table' }).click();
  await expect(page.locator('#notes')).toHaveText('Loaded 1 row. Ignored columns: site.');
  await expect(rowButton(page, 1)).toHaveText(/Inconsistent/);

  await page.getByRole('button', { name: 'Paste or import a table' }).click();
  await page.getByLabel('Or a CSV or TSV file').setInputFiles('examples/synthetic-study.csv');
  await expect(page.getByLabel('Table', { exact: true })).toHaveValue(/Synthetic/);
  await page.getByRole('button', { name: 'Add below' }).click();
  await expect(page.locator('#summary')).toHaveText(
    '13 rows, 6 inconsistent, 6 consistent, 1 without power',
  );
});

test('pastes spreadsheet cells straight into the grid', async ({ page }) => {
  await cell(page, 'mean', 2).focus();
  await paste(page, 'mean', 2, '5.19\t1.20\n3.40\t1.10\n');
  await expect(cell(page, 'mean', 3)).toHaveValue('3.40');
  await expect(cell(page, 'sd', 2)).toHaveValue('1.20');
  await expect(cell(page, 'mean', 2)).toBeFocused();
  await paste(page, 'label', 1, 'n\tmean\n28\t5.18\n');
  await expect(cell(page, 'n', 1)).toHaveValue('28');
});

test('pasted numbers with commas are never split', async ({ page }) => {
  await cell(page, 'mean', 1).fill('5.19');
  await paste(page, 'n', 1, '1,028\n1,234\n');
  await expect(cell(page, 'n', 1)).toHaveValue('1,028');
  await expect(cell(page, 'items', 1)).toHaveValue('');
  await expect(rowButton(page, 1)).toHaveText(/Cannot read/);
  await expect(detail(page)).toContainText('contains a comma');
  await cell(page, 'sd', 3).fill('1.10');
  await paste(page, 'mean', 3, '5,19\n3,45');
  await expect(cell(page, 'sd', 3)).toHaveValue('1.10');
  await paste(page, 'label', 1, 'Age, years\nValue, total');
  await expect(cell(page, 'label', 2)).toHaveValue('Value, total');
  await expect(cell(page, 'n', 1)).toHaveValue('1,028');
});

test('a pasted table changes only the columns it contains', async ({ page }) => {
  await cell(page, 'label', 1).fill('Weight');
  await cell(page, 'data', 1).fill('continuous');
  await paste(page, 'n', 1, 'n\tmean\n28\t72.35');
  await expect(cell(page, 'mean', 1)).toHaveValue('72.35');
  await expect(cell(page, 'label', 1)).toHaveValue('Weight');
  await expect(cell(page, 'data', 1)).toHaveValue('continuous');
  await expect(rowButton(page, 1)).toHaveText(/Not checked/);
});

test('a table of the hardest rows does not block the page', async ({ page }) => {
  await page.getByRole('button', { name: 'Paste or import a table' }).click();
  await page
    .getByLabel('Table', { exact: true })
    .fill('n,mean,sd,data\n' + '40000,5,0.4000000001,integer\n'.repeat(999));
  await page.getByRole('button', { name: 'Replace the table' }).click();
  await expect(page.locator('#summary')).toContainText('999 rows, 0 inconsistent', {
    timeout: 10_000,
  });
});

test('an unstated data type is not a flag', async ({ page }) => {
  await paste(page, 'n', 1, '28\t\t\t72.35');
  await expect(rowButton(page, 1)).toHaveText(/Depends/);
  await expect(detail(page)).toContainText('Set data to integer');
  await cell(page, 'data', 1).fill('integer');
  await expect(rowButton(page, 1)).toHaveText(/Inconsistent/);
});

test('the rounding convention changes the verdict', async ({ page }) => {
  await cell(page, 'data', 1).fill('integer');
  await cell(page, 'n', 1).fill('88');
  await cell(page, 'mean', 1).fill('3.12');
  await expect(rowButton(page, 1)).toHaveText(/ Consistent/);
  await page.getByLabel('Rounding').selectOption('half-up');
  await expect(rowButton(page, 1)).toHaveText(/Inconsistent/);
  await expect(detail(page)).toContainText('does fit if a final 5 may be rounded either way');
});

test('the SD formula setting is applied', async ({ page }) => {
  await cell(page, 'data', 1).fill('integer');
  await cell(page, 'n', 1).fill('5');
  await cell(page, 'mean', 1).fill('2.80');
  await cell(page, 'sd', 1).fill('1.17');
  await expect(rowButton(page, 1)).toHaveText(/Depends/);
  await expect(detail(page)).toContainText('computed by dividing by n.');
  await page.getByLabel('SD divides by').selectOption('sample');
  await expect(rowButton(page, 1)).toHaveText(/Inconsistent/);
  await page.getByLabel('SD divides by').selectOption('population');
  await expect(rowButton(page, 1)).toHaveText(/ Consistent/);
});

test('saves the annotated table and the reviewer note', async ({ page }) => {
  await page.getByRole('button', { name: 'Load the example' }).click();
  const save = async (name: RegExp) => {
    const waiting = page.waitForEvent('download');
    await page.getByRole('button', { name }).click();
    return readFileSync(await (await waiting).path(), 'utf8');
  };
  const csv = await save(/annotated table/);
  expect(csv.trim().split('\r\n')).toHaveLength(13);
  expect(csv).toContain('5.18 (145/28 = 5.1786)');
  const note = await save(/reviewer note/);
  expect(note).toContain('## Row 1, Synthetic: condition A rating');
  expect(note).toContain('does not show misconduct');
});

test('the map answers questions and marks rows', async ({ page }) => {
  await expect(page.locator('#map-out')).toContainText('.19 is impossible with 28');
  await page.getByLabel('Ending').fill('18');
  await expect(page.locator('#map-out')).toContainText('.18 is possible with 28');
  await page.locator('#map').click({ position: { x: 2, y: 2 } });
  await expect(page.locator('#map-out')).toContainText('.99 is impossible with 1 ');
  await cell(page, 'n', 1).fill('28');
  await cell(page, 'mean', 1).fill('5.19');
  await expect(page.locator('#map-key')).toContainText('one mean');
  await expect(page.locator('#map-out')).toContainText('.19 is impossible with 28');
});

test('works from the keyboard and asks before discarding', async ({ page }) => {
  await cell(page, 'n', 1).focus();
  await page.keyboard.type('28');
  await page.keyboard.press('Enter');
  await expect(cell(page, 'n', 2)).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect(cell(page, 'n', 1)).toBeFocused();
  page.once('dialog', (d) => void d.dismiss());
  await page.getByRole('button', { name: 'Clear' }).click();
  await expect(cell(page, 'n', 1)).toHaveValue('28');
  page.once('dialog', (d) => void d.accept());
  await page.getByRole('button', { name: 'Clear' }).click();
  await expect(cell(page, 'n', 1)).toHaveValue('');
});

test('labels are shown as text, never as HTML', async ({ page }) => {
  await cell(page, 'label', 1).fill('<img src=x onerror=alert(1)>');
  await cell(page, 'n', 1).fill('5');
  await expect(detail(page).getByRole('heading', { level: 2 })).toHaveText(
    'Row 1, <img src=x onerror=alert(1)>',
  );
  await expect(page.locator('#detail img')).toHaveCount(0);
});

for (const width of [1280, 390]) {
  test(`no accessibility violations or sideways scrolling at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const scan = async () =>
      expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    await scan();
    await page.getByRole('button', { name: 'Load the example' }).click();
    await cell(page, 'n', 13).fill('x');
    await scan();
    await page.getByRole('button', { name: 'Paste or import a table' }).click();
    await scan();
    await page.keyboard.press('Escape');
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
}
