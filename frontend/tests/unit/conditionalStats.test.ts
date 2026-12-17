import { expect, it } from 'vitest';
import { conditionalStats } from '../../src/features/characters/model/conditionalStats';
import { normalizeTreasureSettings } from '../../src/features/settings/model/treasureSettings';
import type {
  CharacterDetailDto,
  CharacterFormDto,
  FormComboDto,
} from '../../src/features/characters/api/characterDto';
import fixture from '../../src/features/characters/fixtures/kasajizou_character_detail_display_v3.json';
const character = fixture as unknown as CharacterDetailDto;
const treasures = normalizeTreasureSettings(null);
const form: CharacterFormDto = {
  ...character.forms[0],
  form_number: 3,
  hp: 1000,
  attack_power: 1000,
  attack_frequency_frames: 60,
  effects: [],
  abilities: [],
  effect_targets: [
    {
      form_effect_target_id: 1,
      effect_target_id: 3,
      effect_target_name: '黒い敵',
      image_url: null,
    },
  ],
};
const effect = (name: string, id = 1) => ({
  form_effect_id: id,
  effect_id: id,
  effect_name: name,
  image_url: null,
  attack_order: null,
  parameter_values: null,
});
const evaluate = (f: CharacterFormDto, t = treasures, combos: FormComboDto[] = []) =>
  conditionalStats(f, character, 1, {}, t, combos);
const combo = (name: string, unit: string, value: number): FormComboDto => ({
  form_combo_id: 1,
  form_combo_name: name,
  combo_id: 1,
  combo_name: `「${name}」効果`,
  combo_short_name: null,
  effect_size: '001',
  parameter_values: { unit, small: value },
  members: [],
});
it.each([
  ['超ダメージ', 10000, undefined],
  ['めっぽう強い', 4500, 6250],
  ['極ダメージ', 15000, undefined],
  ['打たれ強い', undefined, 12500],
  ['超打たれ強い', undefined, 17500],
])('%sの対象属性への攻撃力と実質体力', (name, attack, hp) => {
  const values = evaluate({ ...form, effects: [effect(name)] });
  expect(values.attack[0]?.value).toBe(attack);
  expect(values.hp[0]?.value).toBe(hp);
  expect(values.dps[0]?.value).toBe(attack === undefined ? undefined : Math.floor(attack / 2));
});
it('複数能力は個別値を持ち、お宝の異なる属性は別の値になる', () => {
  const result = evaluate(
    {
      ...form,
      effects: [effect('超ダメージ'), effect('めっぽう強い', 2)],
      effect_targets: [
        ...form.effect_targets!,
        {
          form_effect_target_id: 2,
          effect_target_id: 5,
          effect_target_name: '天使',
          image_url: null,
        },
      ],
    },
    normalizeTreasureSettings({ treasures: { black: 0, angel: 300 } }),
  );
  expect(result.attack.map((v) => v.value)).toEqual([7500, 10000, 3750, 4500]);
  expect(result.attack[0].label).toContain('黒い敵');
  expect(result.attack[1].label).toContain('天使');
});
it('属性上書きは共通ターゲットより優先し、お宝のない属性には果実を乗せない', () => {
  const c = {
    ...character,
    effect_target_master: [
      {
        effect_target_id: 99,
        effect_target_code: 'traitless',
        effect_target_name: '白い敵',
        effect_target_short_name: '白',
      },
    ],
  };
  const values = conditionalStats(
    {
      ...form,
      effects: [{ ...effect('超ダメージ'), parameter_values: { target_override: [99] } }],
    },
    c,
    1,
    {},
    treasures,
    [],
  );
  expect(values.attack[0].value).toBe(7500);
});
it('能力コンボは通常値からの個別倍率に加算し、防御は被ダメ軽減として計算する', () => {
  const values = evaluate(
    {
      ...form,
      effects: [effect('超ダメージ'), effect('めっぽう強い', 2), effect('打たれ強い', 3)],
    },
    treasures,
    [
      combo('超ダメージ', 'percent', 20),
      combo('めっぽう強い', 'percent', 20),
      combo('打たれ強い', 'percent', 20),
    ],
  );
  expect(values.attack.map((v) => v.value)).toEqual([12000, 5400]);
  expect(values.hp.map((v) => v.value)).toEqual([7812, 15625]);
});
it('攻撃力アップと渾身は発動時の値で、DPSは丸め済み通常DPSから掛けない', () => {
  const result = evaluate(
    {
      ...form,
      attack_frequency_frames: 98,
      abilities: [
        {
          form_ability_id: 1,
          ability_id: 1,
          ability_name: '攻撃力アップ',
          image_url: null,
          parameter_values: { strengthen_attack_percent: 50 },
        },
        {
          form_ability_id: 2,
          ability_id: 2,
          ability_name: '渾身の一撃',
          image_url: null,
          parameter_values: { activation_rate_percent: 30 },
        },
      ],
    },
    treasures,
    [combo('攻撃力上昇', 'percent_point', 20)],
  );
  expect(result.attack.map((v) => v.value)).toEqual([4250, 7500]);
  expect(result.dps.map((v) => v.value)).toEqual([1301, 2295]);
});
it('未取得能力・未解放本能は表示せず、解放した本能は第3形態以降のみ反映', () => {
  const c: CharacterDetailDto = {
    ...character,
    talents: {
      effect_targets: [],
      abilities: [],
      effects: [
        {
          form_effect_talent_id: 90,
          effect_id: 90,
          effect_name: '超ダメージ',
          image_url: null,
          max_level: 1,
          talent_type_name: '本能',
          np_costs: [75],
          parameter_values: { action: 'add' },
        },
      ],
    },
  };
  const levels = { [`${c.character_id}:effect:90`]: 1 };
  expect(conditionalStats(form, c, 1, {}, treasures, []).attack).toEqual([]);
  expect(conditionalStats(form, c, 1, levels, treasures, []).attack[0].value).toBe(10000);
  expect(conditionalStats({ ...form, form_number: 2 }, c, 1, levels, treasures, []).attack).toEqual(
    [],
  );
});
it('本能の攻撃力アップ強化は元の能力と重複表示しない', () => {
  const f = {
    ...form,
    abilities: [
      {
        form_ability_id: 1,
        ability_id: 1,
        ability_name: '攻撃力アップ',
        image_url: null,
        parameter_values: { strengthen_attack_percent: 50 },
      },
    ],
  };
  const c: CharacterDetailDto = {
    ...character,
    talents: {
      effect_targets: [],
      effects: [],
      abilities: [
        {
          form_ability_talent_id: 1,
          ability_id: 1,
          ability_name: '攻撃力アップ',
          image_url: null,
          max_level: 10,
          talent_type_name: '本能',
          np_costs: [],
          parameter_values: { action: 'enhance', strengthen_attack_percent: { base: 0, step: 5 } },
        },
      ],
    },
  };
  expect(
    conditionalStats(f, c, 1, { [`${c.character_id}:ability:1`]: 10 }, treasures, []).attack.map(
      (v) => v.value,
    ),
  ).toEqual([5000]);
});
it('不明な攻撃力アップ倍率と打撃限定効果を推測して計算しない', () => {
  expect(
    evaluate({
      ...form,
      abilities: [
        {
          form_ability_id: 1,
          ability_id: 1,
          ability_name: '攻撃力アップ',
          image_url: null,
          parameter_values: null,
        },
      ],
    }).attack[0].value,
  ).toBeNull();
  expect(
    evaluate({ ...form, effects: [{ ...effect('超ダメージ'), attack_order: 2 }] }).attack[0].value,
  ).toBeNull();
  expect(
    evaluate({ ...form, attack_power: null, effects: [effect('超ダメージ')] }).attack[0].value,
  ).toBeNull();
});
