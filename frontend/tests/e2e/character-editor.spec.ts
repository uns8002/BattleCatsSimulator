import { test, expect } from '@playwright/test';

for (const width of [390, 1280]) {
  test(`level overrides can be saved and cleared ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.route('**/api/admin/session', (route) =>
      route.fulfill({
        json: {
          can_edit: true,
          authenticated: false,
          available: false,
          local: true,
        },
      }),
    );
    let saved = {
      id: 138,
      character_name: 'かさじぞう',
      max_level: null as number | null,
      max_plus: null as number | null,
    };
    let revision = 1;
    await page.route('**/api/characters/138/editor', async (route) => {
      if (route.request().method() === 'PUT') {
        saved = route.request().postDataJSON().sections.characters[0];
        revision += 1;
      }
      await route.fulfill({
        json: {
          character_id: 138,
          name: 'かさじぞう',
          version: String(revision),
          options: {},
          sections: [
            {
              key: 'characters',
              label: '基本情報',
              can_add: false,
              rows: [saved],
              fields: [
                { key: 'character_name', nullable: false, number: false, max_length: 100 },
                {
                  key: 'max_level',
                  nullable: true,
                  number: true,
                  max_length: null,
                  min: 1,
                  max: 32767,
                },
                {
                  key: 'max_plus',
                  nullable: true,
                  number: true,
                  max_length: null,
                  min: 0,
                  max: 32767,
                },
              ],
            },
          ],
        },
      });
    });
    await page.goto('/characters/138/edit');
    const normal = page.getByRole('spinbutton', { name: '通常レベル上限', exact: true });
    const plus = page.getByRole('spinbutton', { name: 'プラス値上限', exact: true });
    await expect(normal).toHaveValue('');
    await expect(plus).toHaveValue('');
    await normal.fill('60');
    await plus.fill('0');
    await page.getByRole('button', { name: '変更を保存', exact: true }).click();
    await expect(page.getByText('変更を保存しました。', { exact: true })).toBeVisible();
    expect(saved.max_level).toBe(60);
    expect(saved.max_plus).toBe(0);
    await page.reload();
    await expect(normal).toHaveValue('60');
    await expect(plus).toHaveValue('0');
    await normal.fill('');
    await plus.fill('');
    await page.getByRole('button', { name: '変更を保存', exact: true }).click();
    await expect(page.getByText('変更を保存しました。', { exact: true })).toBeVisible();
    expect(saved.max_level).toBeNull();
    expect(saved.max_plus).toBeNull();
    await page.reload();
    await expect(normal).toHaveValue('');
    await expect(plus).toHaveValue('');
    await normal.fill('0');
    expect(await normal.evaluate((el: HTMLInputElement) => el.validity.rangeUnderflow)).toBe(true);
    await normal.fill('');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await page.screenshot({
      path: `../output/ui-verification/editor-levels-${width}.png`,
      fullPage: true,
    });
  });
}
