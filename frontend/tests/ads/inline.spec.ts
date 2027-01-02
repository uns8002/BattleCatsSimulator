import { test, expect, devices, type Page } from '@playwright/test';
import fixture from '../../src/features/characters/fixtures/kasajizou_character_detail_display_v3.json' with { type: 'json' };

const origin = 'https://battlecats-sim.com';
async function mockSite(page: Page, failScript = false) {
  let requests = 0;
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.href === 'https://adm.shinobi.jp/st/t.js') {
      requests++;
      if (failScript) return route.abort();
      // Model the SDK's one-time initialization and iframe output, without live ads.
      return route.fulfill({
        contentType: 'text/javascript',
        body: `
        if (!window.__admax_tag__) {
          window.__admax_tag__ = {}; window.__admax_render__ = {};
          const request = window.admaxads[0];
          if (request.admax_id !== '73ff6ed74620b1fac30b15ce2cbb8dc7' || request.type !== 'banner') throw Error('wrong tag');
          const frame = document.createElement('iframe');
          frame.width = '320'; frame.height = '50'; frame.style.border = '0';
          frame.srcdoc = '<body style="margin:0">Mock banner</body>';
          document.querySelector('.admax-ads').appendChild(frame);
        }
      `,
      });
    }
    if (url.origin !== origin && url.origin !== 'http://127.0.0.1:5190') return route.abort();
    if (url.pathname === '/api/admin/session') return route.fulfill({ json: { can_edit: false } });
    if (url.pathname === '/api/characters/138')
      return route.fulfill({
        json: {
          ...fixture,
          level_limits: { max_level: 60, max_plus: 70, max_total_level: 130 },
        },
      });
    if (url.pathname.startsWith('/api/')) return route.fulfill({ json: [] });
    if (url.hostname === '127.0.0.1') return route.continue();
    const response = await page.request.get('http://127.0.0.1:5190' + url.pathname + url.search);
    return route.fulfill({ response });
  });
  return () => requests;
}

async function menu(page: Page, name: string) {
  await page.getByRole('button', { name: 'メニュー', exact: true }).click();
  const link = page
    .getByRole('navigation', { name: 'メインメニュー' })
    .getByRole('link', { name, exact: true });
  const href = await link.getAttribute('href');
  await link.click();
  await expect(page).toHaveURL(new URL(href!, page.url()).href);
}

test.describe('mobile', () => {
  const phone = devices['iPhone 13'];
  test.use({
    viewport: phone.viewport,
    userAgent: phone.userAgent,
    deviceScaleFactor: phone.deviceScaleFactor,
    isMobile: true,
    hasTouch: true,
  });

  test('loads the supplied banner once per page, preserves SPA and does not refresh for inputs', async ({
    page,
  }) => {
    const requests = await mockSite(page);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(origin + '/characters/138');
    await expect(page.locator('.admax-ads iframe')).toHaveCount(1);
    await page.evaluate(() => {
      (window as any).__documentMarker = 1;
    });
    const breadcrumb = await page.locator('.breadcrumbs').boundingBox();
    const ad = await page.locator('.inline-ad-section').boundingBox();
    const content = await page.locator('.character-basic').boundingBox();
    expect(ad!.y - breadcrumb!.y - breadcrumb!.height).toBeCloseTo(6);
    expect(content!.y - ad!.y - ad!.height).toBeCloseTo(5);
    await page.getByLabel('キャラクターレベル').selectOption('60');
    await page.getByLabel('基本体力アップのレベル', { exact: true }).selectOption('1');
    await expect(page.getByTestId('stat-0').locator('strong')).toHaveText('35,904');
    expect(requests()).toBe(1);
    await menu(page, 'キャラクター一覧');
    await expect(page.locator('.admax-ads iframe')).toHaveCount(1);
    await expect.poll(requests).toBe(2);
    await page.getByRole('searchbox').fill('ネコ');
    await page.getByRole('button', { name: '超激レア', exact: true }).click();
    await expect(page.getByText('条件に一致するキャラクターはいません。')).toBeVisible();
    expect(requests()).toBe(2);
    const listAd = await page.locator('.inline-ad-section').boundingBox();
    const search = await page.locator('.character-search').boundingBox();
    expect(search!.y - listAd!.y - listAd!.height).toBeCloseTo(5);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await menu(page, '設定');
    await expect(page.locator('.inline-ad-section')).toHaveCount(0);
    await expect(page.locator('script[src*="adm.shinobi.jp"]')).toHaveCount(0);
    await menu(page, '敵キャラ一覧');
    await expect(page.locator('.admax-ads iframe')).toHaveCount(1);
    await expect.poll(requests).toBe(3);
    await page.goBack();
    await expect(page.locator('.inline-ad-section')).toHaveCount(0);
    expect(await page.evaluate(() => (window as any).__documentMarker)).toBe(1);
    expect(errors).toEqual([]);
  });

  test('SDK failure leaves no blank section and the simulator still works', async ({ page }) => {
    const requests = await mockSite(page, true);
    await page.goto(origin + '/characters/138');
    await expect.poll(requests).toBe(1);
    await expect(page.locator('.inline-ad-section')).toHaveCount(0);
    await page.getByLabel('キャラクターレベル').selectOption('60');
    await expect(page.getByTestId('stat-0').locator('strong')).toHaveText('35,200');
    expect(requests()).toBe(1);
  });

  test('production preview on localhost never loads a live ad', async ({ page }) => {
    const requests = await mockSite(page);
    await page.goto('http://127.0.0.1:5190/characters/138');
    await expect(page.getByLabel('キャラクターレベル')).toBeVisible();
    await expect(page.locator('.inline-ad-section')).toHaveCount(0);
    expect(requests()).toBe(0);
  });
});

test('desktop never requests an ad', async ({ page }) => {
  const requests = await mockSite(page);
  await page.goto(origin + '/characters/138');
  await expect(page.getByLabel('キャラクターレベル')).toBeVisible();
  await expect(page.locator('.inline-ad-section')).toHaveCount(0);
  expect(requests()).toBe(0);
});
