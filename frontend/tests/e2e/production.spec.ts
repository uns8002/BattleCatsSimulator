import { test, expect } from '@playwright/test';
import fixture from '../../src/features/characters/fixtures/kasajizou_character_detail_display_v3.json' with { type: 'json' };

test.beforeEach(async ({ page }) => {
  await page.route('**/api/characters', (route) => route.fulfill({ json: [] }));
  await page.route('**/api/characters/138', (route) => route.fulfill({ json: fixture }));
});

test('production keeps simulation and hides editor', async ({ page }) => {
  await page.goto('http://127.0.0.1:5184/characters/138');
  await expect(
    page.getByRole('heading', { name: 'ウルトラかさじぞう', exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: '登録内容を編集' })).toHaveCount(0);
  await page.getByLabel('キャラクターレベル').fill('60');
  await page.getByLabel('キャラクターレベル').press('Enter');
  await expect(page.getByTestId('stat-0').locator('strong')).toHaveText('35,200');
  await page.reload();
  await expect(
    page.getByRole('heading', { name: 'ウルトラかさじぞう', exact: true }),
  ).toBeVisible();
});

test('production direct editor URL never calls editor API', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/editor')) requests.push(request.url());
  });
  await page.goto('http://127.0.0.1:5184/characters/138/edit');
  await expect(page.getByRole('heading', { name: 'ページが見つかりません' })).toBeVisible();
  expect(requests).toEqual([]);
});

test('development retains editor screen and link', async ({ page }) => {
  await page.route('**/api/characters/138/editor', (route) =>
    route.fulfill({ status: 403, json: { error: 'editor endpoint reached' } }),
  );
  await page.goto('/characters/138');
  await page.getByRole('link', { name: '登録内容を編集' }).click();
  await expect(page.getByText('editor endpoint reached', { exact: false })).toBeVisible();
});
