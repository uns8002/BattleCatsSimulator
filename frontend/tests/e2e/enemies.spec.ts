import { test, expect } from '@playwright/test';

const enemies = [
  { enemy_id: 1, enemy_name: 'わんこ', enemy_short_name: null, image_url: 'enemies/en_md_1.png' },
  { enemy_id: 2, enemy_name: 'にょろ', enemy_short_name: null, image_url: null },
];
const detail = {
  ...enemies[0],
  description_body: 'わんこの解説です。',
  game_version_name: '1.0.0',
  stats: {
    hp: 90,
    attack_power: 8,
    knockbacks: 3,
    movement_speed: 5,
    attack_frequency_frames: 47,
    attack_startup_frames: 8,
    attack_range: 110,
    drop_money: 15,
  },
  attributes: null,
  abilities: null,
};

test.beforeEach(async ({ page }) => {
  await page.route('**/api/admin/session', (route) => route.fulfill({ json: { can_edit: false } }));
  await page.route('**/api/enemies', (route) => route.fulfill({ json: enemies }));
  await page.route('**/api/enemies/1', (route) => route.fulfill({ json: detail }));
});

for (const width of [390, 1280]) {
  test(`enemy navigation, search, stats and dialog ${width}`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/enemies');
    await expect(page.getByRole('heading', { name: '敵キャラ一覧' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'にょろの詳細' })).toBeVisible();
    await page.getByLabel('敵キャラ名・略称で検索').fill('わん');
    await expect(page.getByRole('link', { name: 'にょろの詳細' })).toHaveCount(0);
    await page.getByRole('link', { name: 'わんこの詳細' }).click();
    await expect(page.getByRole('heading', { name: 'わんこ', exact: true })).toBeVisible();
    await expect(page.getByText('47F（1.57秒）')).toBeVisible();
    await expect(page.getByText('属性情報は未提供です。')).toBeVisible();
    await expect(page.getByText('能力情報は未提供です。')).toBeVisible();
    await expect(page.getByRole('img', { name: 'わんこ', exact: true })).toBeVisible();
    expect(
      await page.locator('.portrait img').evaluate((img: HTMLImageElement) => img.naturalWidth),
    ).toBeGreaterThan(0);
    await page.screenshot({ path: `test-results/enemy-detail-${width}.png`, fullPage: true });
    await page.getByRole('button', { name: '解説' }).click();
    await expect(page.getByRole('dialog')).toContainText('わんこの解説です。');
    await page.keyboard.press('Escape');
    await page.getByRole('link', { name: '敵キャラ一覧', exact: true }).click();
    await expect(page.getByLabel('敵キャラ名・略称で検索')).toHaveValue('わん');
    await page.getByLabel('敵キャラ名・略称で検索').fill('存在しない敵');
    await expect(page.getByText('条件に一致する敵キャラはいません。')).toBeVisible();
    await page.getByLabel('敵キャラ名・略称で検索').fill('');
    await page.screenshot({ path: `test-results/enemy-list-${width}.png`, fullPage: true });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await page.getByRole('button', { name: 'メニュー', exact: true }).click();
    await expect(
      page
        .getByRole('navigation', { name: 'メインメニュー' })
        .getByRole('link', { name: '敵キャラ一覧' }),
    ).toBeVisible();
    expect(errors).toEqual([]);
  });
}

test('retry, not found, invalid id, missing image and description', async ({ page }) => {
  await page.route('**/api/enemies', (route) => route.fulfill({ status: 500 }));
  await page.goto('/enemies');
  await expect(page.getByRole('alert')).toContainText('取得できませんでした');
  await page.route('**/api/enemies', (route) => route.fulfill({ json: enemies }));
  await page.getByRole('button', { name: '再読み込み' }).click();
  await expect(page.getByRole('link', { name: 'にょろの詳細' })).toBeVisible();
  await page.route('**/api/enemies/2', (route) =>
    route.fulfill({
      json: { ...detail, ...enemies[1], description_body: null, game_version_name: null },
    }),
  );
  await page.getByRole('link', { name: 'にょろの詳細' }).click();
  await expect(page.getByRole('img', { name: 'にょろ：画像未提供' })).toBeVisible();
  await page.getByRole('button', { name: '解説' }).click();
  await expect(page.getByRole('dialog')).toContainText('解説は未提供です。');
  await page.route('**/api/enemies/9999', (route) => route.fulfill({ status: 404 }));
  await page.goto('/enemies/9999');
  await expect(page.getByRole('alert')).toContainText('敵キャラが見つかりません');
  await page.goto('/enemies/invalid');
  await expect(page.getByRole('alert')).toContainText('敵キャラIDが不正');
});
