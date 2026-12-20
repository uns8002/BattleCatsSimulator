import { test, expect } from '@playwright/test';
import fixture from '../../src/features/characters/fixtures/kasajizou_character_detail_display_v3.json';
const response = {
  ...fixture,
  orb_slots: 2,
  resolved_orb_slots: 2,
  level_limits: { max_level: 50, max_plus: 80, max_total_level: 130 },
  orb_types: [
    {
      orb_type_id: 1,
      orb_type_code: 'attack_up',
      orb_type_name: 'ダメージアップ',
      orb_type_short_name: 'ダメージ',
      parameter_schema: {
        base_attack_add_percent: {
          name: 'Lv1基準攻撃力に対する加算率',
          type: 'integer',
          unit: '%',
        },
      },
    },
  ],
  orb_ranks: [
    { orb_rank_id: '001', orb_rank_name: 'S' },
    { orb_rank_id: '005', orb_rank_name: 'D' },
  ],
  effect_target_master: [
    {
      effect_target_id: 3,
      effect_target_code: 'black',
      effect_target_name: '黒い敵',
      effect_target_short_name: '黒',
    },
    {
      effect_target_id: 4,
      effect_target_code: 'metal',
      effect_target_name: 'メタルな敵',
      effect_target_short_name: 'メタル',
    },
  ],
  orbs: [
    {
      orb_id: 1,
      orb_type_id: 1,
      effect_target_id: 3,
      orb_rank_id: '001',
      parameter_values: { base_attack_add_percent: 500 },
      image_id: null,
      image_url: null,
    },
    {
      orb_id: 2,
      orb_type_id: 1,
      effect_target_id: 3,
      orb_rank_id: '005',
      parameter_values: { base_attack_add_percent: 100 },
      image_id: 999,
      image_url: 'missing-orb.png',
    },
  ],
};
for (const width of [390, 1280]) {
  test(`本能玉の選択・変更・無効化・保持 ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.route('**/api/characters/138', (route) => route.fulfill({ json: response }));
    await page.route('**/api/admin/session', (route) =>
      route.fulfill({ json: { can_edit: false } }),
    );
    await page.route('**/missing-orb.png', (route) => route.fulfill({ status: 404, body: '' }));
    await page.goto('/characters/138');
    const section = page.locator('.character-orbs');
    await expect(section).toBeVisible();
    await expect(page.getByTestId('orb-slot-1')).toContainText('Lv60で解放');
    await expect(page.getByLabel('本能玉スロット2を選択')).toBeDisabled();
    await page.getByLabel('本能玉スロット1を選択').click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('本能玉種別').selectOption('1');
    await expect(dialog.getByLabel('効果対象').locator('option')).toHaveCount(2); // no metal attack-up
    await dialog.getByLabel('ランク', { exact: true }).selectOption('001');
    await expect(dialog.getByRole('status')).toHaveText('1件');
    await dialog
      .getByRole('button', { name: 'ダメージアップ / 黒い敵 / ランクS', exact: true })
      .click();
    await expect(page.getByTestId('orb-slot-0')).toContainText('ランクS');
    await expect(page.getByTestId('orb-slot-0').getByRole('img')).toHaveAttribute(
      'aria-label',
      /画像未提供/,
    );
    const stat = page.getByTestId('stat-1');
    await expect(stat.locator('[aria-label^="本能玉"]')).toHaveCount(1);
    await page.getByLabel('キャラクターレベル').selectOption('60');
    await expect(page.locator('#level-breakdown')).toContainText('Lv.50 + 10');
    await page.getByLabel('本能玉スロット2を選択').click();
    await dialog.getByLabel('ランク', { exact: true }).selectOption('001');
    await dialog
      .getByRole('button', { name: 'ダメージアップ / 黒い敵 / ランクS', exact: true })
      .click();
    const two = await stat.locator('[aria-label^="本能玉"]').textContent();
    await page.getByLabel('キャラクターレベル').selectOption('59');
    await expect(page.getByTestId('orb-slot-1')).toContainText('ランクS');
    await expect(page.getByLabel('本能玉スロット2を変更')).toBeDisabled();
    await page.getByLabel('キャラクターレベル').selectOption('60');
    await expect(stat.locator('[aria-label^="本能玉"]')).toHaveText(two!);
    await page.getByRole('button', { name: '第1', exact: true }).click();
    await expect(stat.locator('[aria-label^="本能玉"]')).toHaveCount(0);
    await expect(page.getByTestId('orb-slot-0')).toContainText('ランクS');
    await page.getByRole('button', { name: '第4', exact: true }).click();
    await expect(stat.locator('[aria-label^="本能玉"]')).toHaveText(two!);
    await page.getByLabel('本能玉スロット1を変更').click();
    await dialog.getByLabel('ランク', { exact: true }).selectOption('005');
    await dialog
      .getByRole('button', { name: 'ダメージアップ / 黒い敵 / ランクD', exact: true })
      .click();
    await expect(page.getByTestId('orb-slot-0')).toContainText('ランクD');
    await expect(stat.locator('[aria-label^="本能玉"]')).not.toHaveText(two!);
    await expect(page.getByTestId('orb-slot-0').getByRole('img')).toHaveAttribute(
      'aria-label',
      /画像未提供/,
    );
    await page.screenshot({ path: `../output/ui-verification/orbs-${width}.png`, fullPage: true });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await page.getByLabel('本能玉スロット1を解除').click();
    await page.getByLabel('本能玉スロット2を解除').click();
    await expect(stat.locator('[aria-label^="本能玉"]')).toHaveCount(0);
    await expect(section).toContainText('未装備');
  });
}
for (const count of [0, 1, 2]) {
  test(`スロット例外値${count}`, async ({ page }) => {
    await page.route('**/api/characters/138', (route) =>
      route.fulfill({ json: { ...response, orb_slots: count } }),
    );
    await page.goto('/characters/138');
    await expect(page.locator('.orb-slot')).toHaveCount(count);
    await expect(page.getByRole('heading', { name: '本能玉', exact: true })).toHaveCount(
      count === 0 ? 0 : 1,
    );
  });
}
