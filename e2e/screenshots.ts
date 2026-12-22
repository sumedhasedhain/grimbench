import { test } from '@playwright/test';

const dir = 'docs/screenshots';

test('screenshots', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Load the example' }).click();
  await page.screenshot({ path: `${dir}/main.png`, fullPage: true });

  await page.getByRole('button', { name: /^Row 4:/ }).click();
  await page.locator('#detail').screenshot({ path: `${dir}/grimmer-explained.png` });
  await page.locator('#map-pane').screenshot({ path: `${dir}/grim-map.png` });

  await page.getByRole('button', { name: 'Paste or import a table' }).click();
  await page
    .getByLabel('Table', { exact: true })
    .fill(
      'Variable\tN\tData\tM\tSD\nSynthetic: calm\t28\tinteger\t5.19\t1.34\nSynthetic: tense\t27\tinteger\t3.85\t1.41',
    );
  await page.screenshot({ path: `${dir}/import.png` });
  await page.getByRole('button', { name: 'Cancel' }).click();

  await page.getByLabel('data, row 1', { exact: true }).fill('');
  await page.locator('#detail').screenshot({ path: `${dir}/depends.png` });
  await page.getByLabel('data, row 1', { exact: true }).fill('integer');

  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: /^Row 1:/ }).click();
  await page.evaluate(() => scrollTo(0, 0));
  await page.screenshot({ path: `${dir}/mobile.png`, fullPage: true });
});
