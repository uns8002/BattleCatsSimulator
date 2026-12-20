import { describe, expect, it } from 'vitest';
import type {
  CharacterFormDto,
  EffectTalentDto,
  AbilityTalentDto,
} from '../../src/features/characters/api/characterDto';
import { talentEffectValues } from '../../src/features/characters/model/talentEffectValues';
import { talentEffectDescription } from '../../src/features/characters/model/talentEffectDescription';

const talent: EffectTalentDto = {
  form_effect_talent_id: 1,
  effect_id: 3,
  effect_name: '動きを遅くする',
  image_url: null,
  talent_type_name: '本能',
  max_level: 10,
  np_costs: null,
  parameter_values: { action: 'enhance', slow_duration_frames: { base: 0, step: 5 } },
};
const form: CharacterFormDto = {
  form_id: 1,
  form_number: 3,
  form_name: '第3形態',
  required_level: null,
  required_stage_id: null,
  materials: null,
  hp: null,
  attack_power: null,
  knockbacks: null,
  movement_speed: null,
  attack_range: null,
  attack_frequency_frames: null,
  attack_startup_frames: null,
  respawn_frames: null,
  production_cost: null,
  image_url: null,
  description_body: null,
  game_version_name: null,
  effect_targets: [],
  abilities: [],
  effects: [
    {
      form_effect_id: 1,
      effect_id: 3,
      effect_name: '動きを遅くする',
      image_url: null,
      attack_order: null,
      parameter_values: { activation_rate_percent: 40, slow_duration_frames: 90 },
    },
  ],
};
describe('形態の基礎値に本能の強化分を加算', () => {
  it('限定対象の配列を数値係数として扱わず既存表示を維持する', () => {
    const selected = {
      ...form,
      effects: [
        {
          ...form.effects![0],
          parameter_values: {
            activation_rate_percent: 40,
            slow_duration_frames: 90,
            target_override: [6],
          },
        },
      ],
    };
    const enhanced = {
      ...talent,
      parameter_values: {
        action: 'enhance',
        slow_duration_frames: { base: 0, step: 5 },
        target_override: [6],
      },
    };
    expect(talentEffectDescription(enhanced, 10, selected)).toBe('発動確率 40% 効果時間 140F (4.67秒)');
    expect(talentEffectValues(enhanced, 10, selected)).not.toHaveProperty('target_override');
  });

  it('攻撃力ダウンの時間・発動率・低下率をそれぞれ加算する', () => {
    const weakened = {
      ...talent,
      effect_id: 1,
      parameter_values: {
        action: 'enhance',
        activation_rate_percent: { base: 0, step: 1 },
        weaken_duration_frames: { base: 0, step: 8 },
        weaken_attack_reduction_percent: { base: 0, step: 2 },
      },
    };
    const selected = {
      ...form,
      effects: [
        {
          ...form.effects![0],
          effect_id: 1,
          parameter_values: {
            activation_rate_percent: 30,
            weaken_duration_frames: 90,
            weaken_attack_reduction_percent: 20,
          },
        },
      ],
    };
    expect(talentEffectDescription(weakened, 0, selected)).toBe(
      '発動確率 30% 効果時間 90F (3.00秒) 低下率 20%',
    );
    expect(talentEffectDescription(weakened, 10, selected)).toBe(
      '発動確率 40% 効果時間 170F (5.67秒) 低下率 40%',
    );
  });
  it('Lv0・Lv1・Lv10で基礎値と強化分を表示し、未強化項目を保持する', () => {
    const before = JSON.stringify({ talent, form });
    expect(talentEffectDescription(talent, 0, form)).toBe('発動確率 40% 効果時間 90F (3.00秒)');
    expect(talentEffectDescription(talent, 1, form)).toBe('発動確率 40% 効果時間 95F (3.17秒)');
    expect(talentEffectDescription(talent, 10, form)).toBe('発動確率 40% 効果時間 140F (4.67秒)');
    expect(talentEffectValues(talent, 99, form)).toEqual(talentEffectValues(talent, 10, form));
    expect(JSON.stringify({ talent, form })).toBe(before);
  });
  it.each([1, 2, 3, 4])('第%i形態の固有値を使い適用可否を守る', (form_number) => {
    const selected = { ...form, form_number };
    expect(talentEffectValues(talent, 10, selected)?.slow_duration_frames).toBe(
      form_number >= 3 ? 140 : 90,
    );
  });
  it('能力も同じ方式で加算し、Lv0で係数のbaseを適用しない', () => {
    const ability: AbilityTalentDto = {
      ...talent,
      form_ability_talent_id: 1,
      ability_id: 5,
      ability_name: '耐性',
      parameter_values: {
        action: 'enhance',
        toxic_damage_reduction_percent: { base: 10, step: 2 },
      },
    };
    // 効果IDを混ぜず、能力IDで照合する。
    delete (ability as Partial<EffectTalentDto>).effect_id;
    const selected = {
      ...form,
      abilities: [
        {
          form_ability_id: 1,
          ability_id: 5,
          ability_name: '耐性',
          image_url: null,
          parameter_values: { toxic_damage_reduction_percent: 20 },
        },
      ],
    };
    expect(talentEffectDescription(ability, 0, selected)).toBe('軽減率 20%');
    expect(talentEffectDescription(ability, 10, selected)).toBe('軽減率 50%');
  });
  it('元の効果がない・候補が複数の場合は合算しない', () => {
    expect(talentEffectValues(talent, 10, { ...form, effects: [] })).toBeNull();
    expect(
      talentEffectValues(talent, 10, { ...form, effects: [...form.effects!, ...form.effects!] }),
    ).toBeNull();
    const selected = {
      ...form,
      effects: [
        { ...form.effects![0], attack_order: 1 },
        { ...form.effects![0], attack_order: 2 },
      ],
    };
    expect(
      talentEffectValues({ ...talent, attack_order: 2 }, 10, selected)?.slow_duration_frames,
    ).toBe(140);
  });
  it('addの表示は元の効果に加算しない', () => {
    const added = {
      ...talent,
      parameter_values: { action: 'add', slow_duration_frames: { base: 0, step: 5 } },
    };
    expect(talentEffectDescription(added, 0, form)).toBe('効果時間 0F (0.00秒)');
    expect(talentEffectDescription(added, 10, form)).toBe('効果時間 50F (1.67秒)');
  });
});
