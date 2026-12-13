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

test('API validation message identifies the field and preserves edits', async ({ page }) => {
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
  const error =
    '形態・ステータス / 1行目 / ちびネコフィッシュ / 体力: 0〜2147483647の整数を入力してください。';
  await page.route('**/api/characters/212/editor', (route) =>
    route.request().method() === 'PUT'
      ? route.fulfill({ status: 400, json: { error } })
      : route.fulfill({
          json: {
            character_id: 212,
            name: 'ちびネコフィッシュ',
            version: 'test',
            options: {},
            sections: [
              {
                key: 'forms',
                label: '形態・ステータス',
                can_add: false,
                fields: [{ key: 'hp', nullable: true, number: true, max_length: null }],
                rows: [{ id: 1, hp: 40 }],
              },
            ],
          },
        }),
  );
  await page.goto('/characters/212/edit');
  const hp = page.getByRole('spinbutton', { name: '体力', exact: true });
  // HTML側に上限の指定がない項目でもAPIの検証理由を表示する。
  await hp.fill('2147483648');
  await page.getByRole('button', { name: '変更を保存', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText(error);
  await expect(hp).toHaveValue('2147483648');
  await expect(page.getByText('未保存の変更があります。', { exact: true })).toBeVisible();
});

for (const width of [390, 1280]) {
  test(`forms can be added with arbitrary numbers ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.route('**/api/admin/session', (route) =>
      route.fulfill({
        json: { can_edit: true, authenticated: false, available: false, local: true },
      }),
    );
    let rows = [{ id: 10 as number | null, form_number: 2, form_name: '第二形態', hp: 100 }];
    let revision = 1;
    await page.route('**/api/characters/138/editor', async (route) => {
      if (route.request().method() === 'PUT') {
        rows = route
          .request()
          .postDataJSON()
          .sections.forms.map((row: (typeof rows)[number], i: number) => ({
            ...row,
            id: row.id ?? 11 + i,
          }));
        revision++;
      }
      await route.fulfill({
        json: {
          character_id: 138,
          name: '猫',
          version: String(revision),
          options: {},
          sections: [
            {
              key: 'forms',
              label: '形態・ステータス',
              can_add: true,
              rows,
              fields: [
                { key: 'form_number', nullable: false, number: true, min: 1, max_length: null },
                { key: 'form_name', nullable: false, number: false, max_length: 100 },
                { key: 'hp', nullable: false, number: true, max_length: null },
              ],
            },
          ],
        },
      });
    });
    await page.goto('/characters/138/edit');
    await expect(page.getByLabel('形態番号').first()).toHaveAttribute('readonly', '');
    await expect(page.getByRole('button', { name: 'この項目を削除' })).toHaveCount(0);
    await page.getByRole('button', { name: '＋ 形態を追加' }).click();
    await expect(page.getByLabel('形態番号').nth(1)).toHaveValue('3');
    await page.getByLabel('形態番号').nth(1).fill('5');
    await page.getByLabel('形態名').nth(1).fill('新しい形態');
    await page.getByLabel('体力').nth(1).fill('500');
    await page.getByRole('button', { name: '＋ 形態を追加' }).click();
    await expect(page.getByLabel('形態番号').nth(2)).toHaveValue('6');
    page.once('dialog', (dialog) => dialog.accept());
    await page.getByRole('button', { name: 'この項目を削除' }).last().click();
    await page.getByRole('button', { name: '変更を保存' }).click();
    await expect(page.getByText('変更を保存しました。')).toBeVisible();
    expect(rows.map((row) => row.form_number)).toEqual([2, 5]);
    expect(rows[1].hp).toBe(500);
    await expect(page.getByRole('button', { name: 'この項目を削除' })).toHaveCount(0);
    await page.reload();
    await expect(page.getByLabel('形態番号').nth(1)).toHaveValue('5');
    await expect(page.getByLabel('形態名').nth(1)).toHaveValue('新しい形態');
  });
}
