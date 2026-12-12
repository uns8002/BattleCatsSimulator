import { test, expect } from '@playwright/test';
import fixture from '../../src/features/characters/fixtures/kasajizou_character_detail_display_v3.json' with { type: 'json' };

test.beforeEach(async ({ page }) => {
  await page.route('**/api/admin/session', (route) =>
    route.fulfill({
      json: { can_edit: false, authenticated: false, available: true, local: false },
    }),
  );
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
  await expect(page.getByRole('heading', { name: '管理者認証が必要です' })).toBeVisible();
  expect(requests).toEqual([]);
});

test('development retains editor screen and link', async ({ page }) => {
  await page.route('**/api/admin/session', (route) =>
    route.fulfill({
      json: { can_edit: true, authenticated: false, available: false, local: true },
    }),
  );
  await page.route('**/api/characters/138/editor', (route) =>
    route.fulfill({ status: 403, json: { error: 'editor endpoint reached' } }),
  );
  await page.goto('/characters/138');
  await page.getByRole('link', { name: '登録内容を編集' }).click();
  await expect(page.getByText('editor endpoint reached', { exact: false })).toBeVisible();
});

test('production admin unlock, reload and logout', async ({ page }) => {
  let authenticated = false;
  await page.route('**/api/admin/session', async (route) => {
    const request = route.request();
    if (request.method() === 'POST') {
      expect(request.headers()['x-character-editor']).toBe('1');
      if (request.postDataJSON().key !== 'test-admin-key') {
        return route.fulfill({ status: 401, json: { error: '管理者キーが正しくありません。' } });
      }
      authenticated = true;
    }
    if (request.method() === 'DELETE') authenticated = false;
    return route.fulfill({
      json: { can_edit: authenticated, authenticated, available: true, local: false },
    });
  });
  await page.route('**/api/characters/138/editor', (route) =>
    route.fulfill({
      json: {
        character_id: 138,
        name: 'かさじぞう',
        version: 'test',
        sections: [],
        options: {},
      },
    }),
  );
  await page.goto('http://127.0.0.1:5184/login');
  await expect(page.getByText('一般ユーザー向けのログイン機能は準備中です。')).toBeVisible();
  await page.getByRole('button', { name: '管理者用', exact: true }).click();
  await page.getByLabel('管理者キー').fill('wrong');
  await page.screenshot({ path: '/tmp/battlecats-admin-login.png', fullPage: true });
  await page.getByRole('button', { name: '編集モードを解除', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText('管理者キーが正しくありません。');
  await page.getByLabel('管理者キー').fill('test-admin-key');
  await page.getByRole('button', { name: '編集モードを解除', exact: true }).click();
  await expect(page.getByRole('button', { name: '編集モード終了' })).toBeVisible();
  await page.getByRole('link', { name: 'キャラクター詳細へ' }).click();
  await page.reload();
  await page.getByRole('link', { name: '登録内容を編集' }).click();
  await expect(page.getByRole('heading', { name: 'かさじぞうの編集' })).toBeVisible();
  await page.goto('http://127.0.0.1:5184/login');
  await page.getByRole('button', { name: '編集モード終了' }).click();
  await expect(page.getByRole('status')).toHaveText('編集モードを終了しました。');
  await page.getByRole('link', { name: 'キャラクター詳細へ' }).click();
  await expect(page.getByRole('link', { name: '登録内容を編集' })).toHaveCount(0);
});
