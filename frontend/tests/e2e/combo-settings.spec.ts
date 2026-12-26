import { test, expect } from '@playwright/test';
import fixture from '../../src/features/characters/fixtures/kasajizou_character_detail_display_v3.json' with { type: 'json' };

for (const width of [390, 1280]) {
  test(`combo selection, shared slots and stat reflection ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.route('**/api/characters/138', (route) => route.fulfill({ json: fixture }));
    await page.route('**/api/combos', (route) =>
      route.fulfill({
        json: [
          [1, [1, 2, 3]],
          [2, [3, 4, 5]],
          [3, [6]],
        ].map(([id, members]) => ({
          form_combo_id: id,
          form_combo_name: `コンボ${id}`,
          combo_id: 1,
          combo_name: 'キャラクターの攻撃力',
          combo_short_name: '攻撃',
          effect_size: '001',
          parameter_values: { unit: 'percent', small: 10 },
          members: (members as number[]).map((n) => ({
            slot_number: n,
            character_id: n,
            form_id: n,
            form_name: `ネコ${n}`,
            image_url: null,
          })),
        })),
      }),
    );
    await page.goto('/characters/138');
    const attack = page.getByTestId('stat-1').locator('strong');
    const original = Number((await attack.innerText()).replaceAll(',', ''));
    await page.getByRole('button', { name: '⚙ にゃんコンボ設定', exact: true }).click();
    const toggle = page.getByRole('button', { name: 'キャラクターの攻撃力の詳細を開く' });
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByRole('checkbox', { name: 'コンボ1', exact: true })).toBeHidden();
    await toggle.click();
    await page.getByRole('checkbox', { name: 'コンボ1', exact: true }).check();
    await page.getByRole('checkbox', { name: 'コンボ2', exact: true }).check();
    await page.getByRole('button', { name: 'キャラクターの攻撃力の詳細を閉じる' }).click();
    await expect(page.getByRole('checkbox', { name: 'コンボ1', exact: true })).toBeHidden();
    await page.getByRole('button', { name: 'キャラクターの攻撃力の詳細を開く' }).click();
    await expect(page.getByRole('checkbox', { name: 'コンボ1', exact: true })).toBeChecked();
    await expect(page.getByText('選択中 5 / 5体')).toBeVisible();
    await expect(page.getByRole('checkbox', { name: 'コンボ3', exact: true })).toBeDisabled();
    await page.screenshot({ path: `/tmp/combo-settings-${width}.png` });
    await page.getByRole('button', { name: 'にゃんコンボ設定を閉じる', exact: true }).click();
    await expect(attack).toHaveText(Math.floor(original * 1.2).toLocaleString('ja-JP'));
    await expect(page.locator('.applied-combos')).toContainText('コンボ1');
    await page.getByRole('button', { name: '⚙ にゃんコンボ設定', exact: true }).click();
    await expect(page.getByRole('checkbox', { name: 'コンボ1', exact: true })).toBeChecked();
    await page.getByRole('button', { name: 'すべて解除' }).click();
    await page.keyboard.press('Escape');
    await expect(attack).toHaveText(original.toLocaleString('ja-JP'));
  });
}

for (const characterId of [138, 832]) {
  test(`speed research and ranger-only cost reflect on detail ${characterId}`, async ({ page }) => {
    await page.route(`**/api/characters/${characterId}`, (route) =>
      route.fulfill({
        json: {
          ...fixture,
          character_id: characterId,
          forms: fixture.forms.map((f) => ({
            ...f,
            movement_speed: 20,
            respawn_frames: 600,
            production_cost: 750,
          })),
        },
      }),
    );
    await page.route('**/api/combos', (route) =>
      route.fulfill({
        json: [
          ['速度', 'キャラクターの移動速度', 'percent', 10],
          ['研究', '研究力', 'frame', -26],
          ['割引', '生産コスト割引（にゃんこレンジャーのみ）', 'percent', -20],
        ].map(([name, effectName, unit, value], i) => ({
          form_combo_id: i + 1,
          form_combo_name: name,
          combo_id: i + 1,
          combo_name: effectName,
          combo_short_name: null,
          effect_size: '001',
          parameter_values: { unit, small: value },
          members: [
            {
              slot_number: 1,
              character_id: 832,
              form_id: 1,
              form_name: 'スカーフにゃんこ',
              image_url: null,
            },
          ],
        })),
      }),
    );
    await page.goto(`/characters/${characterId}`);
    await page.getByRole('button', { name: '⚙ にゃんコンボ設定', exact: true }).click();
    for (const effect of [
      'キャラクターの移動速度',
      '研究力',
      '生産コスト割引（にゃんこレンジャーのみ）',
    ])
      await page.getByRole('button', { name: `${effect}の詳細を開く`, exact: true }).click();
    for (const name of ['速度', '研究', '割引'])
      await page.getByRole('checkbox', { name, exact: true }).check();
    await page.getByRole('button', { name: 'にゃんコンボ設定を閉じる', exact: true }).click();
    await expect(page.getByTestId('stat-5').locator('strong')).toHaveText('22');
    await expect(page.getByTestId('stat-9').locator('strong')).toHaveText('304F (10.13秒)');
    await expect(page.getByTestId('stat-10').locator('strong')).toHaveText(
      characterId === 832 ? '600円' : '750円',
    );
    await expect(page.locator('.applied-combos li').filter({ hasText: '割引' })).toContainText(
      characterId === 832 ? '−20%' : '対象外',
    );
  });
}
