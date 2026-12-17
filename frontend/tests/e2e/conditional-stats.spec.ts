import { test, expect } from '@playwright/test';
import fixture from '../../src/features/characters/fixtures/kasajizou_character_detail_display_v3.json' with { type: 'json' };
for (const width of [390, 1280]) {
  test(`conditional values alongside base stats ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.route('**/api/admin/session', (route) =>
      route.fulfill({
        json: { can_edit: false, authenticated: false, available: false, local: false },
      }),
    );
    await page.route('**/api/characters/138', (route) =>
      route.fulfill({
        json: {
          ...fixture,
          level_limits: { max_level: 60, max_plus: 70, max_total_level: 130 },
          forms: [
            {
              ...fixture.forms[0],
              hp: 1000,
              attack_power: 1000,
              attack_frequency_frames: 60,
              effects: ['超ダメージ', 'めっぽう強い', '打たれ強い'].map((name, i) => ({
                form_effect_id: i + 1,
                effect_id: i + 1,
                effect_name: name,
                image_url: null,
                attack_order: null,
                parameter_values: null,
              })),
              abilities: [],
            },
          ],
        },
      }),
    );
    await page.goto('/characters/138');
    await expect(page.getByTestId('stat-1').locator('strong')).toHaveText('2,500');
    await expect(page.getByTestId('stat-1').locator('.conditional-stat-values')).toHaveText(
      '(10,000, 4,500)',
    );
    await expect(page.getByTestId('stat-0').locator('.conditional-stat-values')).toHaveText(
      '(6,250, 12,500)',
    );
    await expect(page.getByTestId('stat-2').locator('.conditional-stat-values')).toHaveText(
      '(5,000, 2,250)',
    );
    await page.getByRole('button', { name: '⚙ お宝設定', exact: true }).click();
    await page.getByLabel('暗黒の果実', { exact: true }).selectOption('0');
    await page.getByRole('button', { name: 'お宝設定を閉じる', exact: true }).click();
    await expect(page.getByTestId('stat-1').locator('.conditional-stat-values')).toHaveText(
      '(7,500, 10,000, 3,750, 4,500)',
    );
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await page.screenshot({ path: `/tmp/conditional-stats-${width}.png`, fullPage: true });
    await page.getByLabel('キャラクターレベル').selectOption('2');
    await expect(page.getByTestId('stat-1').locator('strong')).toHaveText('3,000');
    await expect(page.getByTestId('stat-1').locator('.conditional-stat-values')).toHaveText(
      '(9,000, 12,000, 4,500, 5,400)',
    );
  });
}
