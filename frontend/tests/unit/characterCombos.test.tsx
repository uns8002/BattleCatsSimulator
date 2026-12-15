import { expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { comboEffectValue } from '../../src/features/characters/model/comboEffectValue';
import { CharacterCombos } from '../../src/features/characters/components/CharacterCombos';
import type { CharacterFormDto } from '../../src/features/characters/api/characterDto';
import { isCharacterDto } from '../../src/features/characters/api/validateCharacter';
import fixture from '../../src/features/characters/fixtures/kasajizou_character_detail_display_v3.json';

it('選択形態のコンボ名・効果・サイズと空状態を表示する', () => {
  const form = {
    ...fixture.forms[0],
    combos: [
      {
        form_combo_id: 1,
        form_combo_name: 'アイドル志望',
        combo_id: 1,
        combo_name: 'キャラクターの攻撃力',
        combo_short_name: '攻撃力',
        parameter_values: { unit: 'percent', small: 10, medium: 15 },
        members: [
          {
            slot_number: 1,
            form_id: 42,
            character_id: 123,
            form_name: 'ちびネコドラゴン',
            image_url: 'allies/test.png',
          },
        ],
        effect_size: '001',
      },
    ],
  } as CharacterFormDto;
  const html = renderToStaticMarkup(
    <MemoryRouter>
      <CharacterCombos form={form} />
    </MemoryRouter>,
  );
  expect(html).toContain('href="/characters/123"');
  expect(html).toContain('aria-label="ちびネコドラゴンの詳細を見る"');
  expect(html).toContain('アイドル志望');
  expect(html).toContain('キャラクターの攻撃力【小】');
  expect(html).toContain('class="combo-effect-value">+10%</span>');
  const empty = renderToStaticMarkup(
    <MemoryRouter>
      <CharacterCombos form={{ ...form, combos: [] }} />
    </MemoryRouter>,
  );
  expect(empty).not.toContain('アイドル志望');
  expect(empty).toContain('この形態のにゃんコンボは登録されていません。');
  expect(isCharacterDto({ ...fixture, forms: [form] })).toBe(true);
  expect(
    isCharacterDto({
      ...fixture,
      forms: [{ ...form, combos: [{ ...form.combos![0], effect_size: 1 }] }],
    }),
  ).toBe(false);
});

it.each([
  ['percent', 10, '+10%'],
  ['percent_point', 1, '+1%'],
  ['gauge', 2, '+2目盛り'],
  ['money', 300, '+300円'],
  ['level', 1, '+1Lv'],
  ['frame', -26, '−26F'],
  ['percent', -20, '−20%'],
] as const)('マスタの単位%sと増減値を表示する', (unit, value, expected) => {
  expect(
    comboEffectValue({ effect_size: '002', parameter_values: { unit, small: 999, medium: value } }),
  ).toBe(expected);
});

it('マスタに値がない場合は推測しない', () => {
  expect(
    comboEffectValue({ effect_size: '003', parameter_values: { unit: 'percent', small: 10 } }),
  ).toBe('増減値未提供');
  expect(comboEffectValue({ effect_size: '001', parameter_values: null })).toBe('増減値未提供');
});

it('究極と付与のマスタ値に対応する', () => {
  expect(
    comboEffectValue({ effect_size: '004', parameter_values: { unit: 'frame', ultimate: -132 } }),
  ).toBe('−132F');
  expect(
    comboEffectValue({ effect_size: '005', parameter_values: { unit: 'grant', grant: true } }),
  ).toBe('付与');
  expect(
    comboEffectValue({
      effect_size: '005',
      parameter_values: {
        unit: 'grant',
        grant: { damage_multiplier: 25, damage_taken_multiplier: 0.04 },
      },
    }),
  ).toBe('付与');
  for (const size of ['004', '005'] as const) {
    const combo = {
      form_combo_id: 1,
      form_combo_name: '追加コンボ',
      combo_id: 29,
      combo_name: '効果',
      combo_short_name: '効果',
      effect_size: size,
      parameter_values: { unit: 'frame', ultimate: -132 },
      members: [],
    };
    expect(isCharacterDto({ ...fixture, forms: [{ ...fixture.forms[0], combos: [combo] }] })).toBe(
      true,
    );
  }
});
