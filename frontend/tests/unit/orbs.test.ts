import { describe, expect, it } from 'vitest';
import fixture from '../../src/features/characters/fixtures/kasajizou_character_detail_display_v3.json';
import type { CharacterDetailDto, OrbDto } from '../../src/features/characters/api/characterDto';
import {
  activeOrbs,
  combinedAbilityOrbs,
  orbEquipReason,
  orbInactiveReason,
  orbResistance,
  orbSlots,
} from '../../src/features/characters/model/orbs';
import { conditionalStats } from '../../src/features/characters/model/conditionalStats';
import { orbConditionalEffects } from '../../src/features/characters/model/orbConditionalEffects';
import { normalizeTreasureSettings } from '../../src/features/settings/model/treasureSettings';
const orb = (
  id: number,
  type: number,
  target: number | null,
  values: Record<string, number>,
  rank = '001',
): OrbDto => ({
  orb_id: id,
  orb_type_id: type,
  effect_target_id: target,
  orb_rank_id: rank,
  parameter_values: values,
  image_id: null,
  image_url: null,
});
const attack = orb(1, 1, 3, { base_attack_add_percent: 500 });
const resist = orb(2, 2, 3, { damage_reduction_percent: 20 });
const surge = orb(3, 3, null, { surge_damage_reduction_percent: 50 });
const massive = orb(4, 4, 3, { damage_multiplier_add_percent: 50 });
const kill = orb(5, 5, null, { kill_attack_increase_percent: 20, required_kills: 10 });
const c: CharacterDetailDto = {
  ...(JSON.parse(JSON.stringify(fixture)) as CharacterDetailDto),
  orb_slots: 2,
  orbs: [attack, resist, surge, massive, kill],
  orb_types: ['attack_up', 'damage_resist', 'resist_surge', 'massive_damage', 'kill_attack_up'].map(
    (code, i) => ({
      orb_type_id: i + 1,
      orb_type_code: code,
      orb_type_name: code,
      orb_type_short_name: code,
      parameter_schema: {},
    }),
  ),
};
const f = {
  ...c.forms[0],
  form_number: 3,
  hp: 1000,
  attack_power: 100,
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
const t = normalizeTreasureSettings({});
const settings = { level: 60, talents: {}, orbs: { '138:orb:0': 1, '138:orb:1': 1 } };
describe('orb state and conditions', () => {
  it('uses explicit zero and falls back to character talents, independent of talent level', () => {
    expect(orbSlots({ ...c, orb_slots: 0 })).toBe(0);
    expect(orbSlots({ ...c, orb_slots: null, talents: null })).toBe(0);
    expect(orbSlots({ ...c, orb_slots: null })).toBe(1);
    expect(
      orbSlots({
        ...c,
        orb_slots: null,
        talents: {
          abilities: [{ ...c.talents!.abilities![0], talent_type: '002' }],
          effects: [],
          effect_targets: [],
        },
      }),
    ).toBe(2);
  });
  it('retains selections through level/form changes and accepts duplicate orbs', () => {
    expect(activeOrbs(c, f, settings)).toEqual([attack, attack]);
    expect(activeOrbs(c, f, { ...settings, level: 59 })).toEqual([attack]);
    expect(activeOrbs(c, { ...f, form_number: 2 }, settings)).toEqual([]);
    expect(activeOrbs(c, f, settings)).toEqual([attack, attack]);
    expect(activeOrbs(c, f, { ...settings, orbs: { '138:orb:0': null } })).toEqual([]);
  });
  it('requires matching effects and targets, does not accept extreme damage', () => {
    const effect = {
      form_effect_id: 1,
      effect_id: 1,
      effect_name: '超ダメージ',
      image_url: null,
      attack_order: null,
      parameter_values: null,
    };
    expect(orbEquipReason(c, f, {}, massive)).not.toBeNull();
    expect(orbEquipReason(c, { ...f, effects: [effect] }, {}, massive)).toBeNull();
    expect(
      orbEquipReason(c, { ...f, effects: [{ ...effect, effect_name: '極ダメージ' }] }, {}, massive),
    ).not.toBeNull();
    expect(
      orbEquipReason(c, { ...f, effects: [effect], effect_targets: [] }, {}, massive),
    ).not.toBeNull();
    expect(orbInactiveReason(c, { ...f, form_number: 2 }, {}, attack)).toContain('第3');
  });
});
describe('orb calculations', () => {
  it('adds Lv1 base attack after all multipliers, only for matching target', () => {
    const result = conditionalStats(f, c, 60, {}, t, [], [attack, attack]);
    expect(result.attack[0].value).toBe(4200); // 100*64/5*2.5 + 100*10
    expect(result.attack[0].label).toContain('属性3');
    expect(conditionalStats(f, c, 60, {}, t, []).attack).toEqual([]);
  });
  it('applies one reduction and does not invent unconfirmed same-type stacking', () => {
    expect(conditionalStats(f, c, 1, {}, t, [], [resist]).hp[0].value).toBe(3125);
    expect(conditionalStats(f, c, 1, {}, t, [], [resist, resist]).hp[0].value).toBeNull();
    expect(conditionalStats(f, c, 1, {}, t, [], [resist, resist]).hp[0].note).toContain('未確認');
  });
  it('does not leak target corrections to another target with the same treasure', () => {
    const form = {
      ...f,
      effects: [
        {
          form_effect_id: 1,
          effect_id: 1,
          effect_name: '超ダメージ',
          image_url: null,
          attack_order: null,
          parameter_values: null,
        },
      ],
      effect_targets: [
        ...f.effect_targets,
        { ...f.effect_targets[0], effect_target_id: 5, effect_target_name: '天使' },
      ],
    };
    const values = conditionalStats(form, c, 1, {}, t, [], [massive, massive]);
    expect(values.attack.map((v) => v.value)).toEqual([1250, 1000]);
  });
  it('adds resistances, including talent enhancements, caps at immunity', () => {
    const combined = combinedAbilityOrbs(c, [surge, surge])[0];
    expect(orbResistance(c, f, {}, combined, 'surge_damage_reduction_percent')).toBe(100);
    const form = {
      ...f,
      abilities: [
        {
          form_ability_id: 1,
          ability_id: 1,
          ability_name: '烈波ダメージ耐性',
          image_url: null,
          parameter_values: { surge_damage_reduction_percent: 20 },
        },
      ],
    };
    const char = {
      ...c,
      talents: {
        effects: [],
        effect_targets: [],
        abilities: [
          {
            form_ability_talent_id: 1,
            ability_id: 1,
            ability_name: '烈波ダメージ耐性',
            image_url: null,
            np_costs: [],
            talent_type_name: '本能',
            max_level: 10,
            parameter_values: {
              action: 'enhance',
              surge_damage_reduction_percent: { base: 0, step: 3 },
            },
          },
        ],
      },
    };
    expect(
      orbResistance(char, form, { '138:ability:1': 10 }, surge, 'surge_damage_reduction_percent'),
    ).toBe(100);
    expect(
      orbResistance(
        c,
        {
          ...form,
          abilities: [{ ...form.abilities[0], ability_name: '烈波無効', parameter_values: {} }],
        },
        {},
        surge,
        'surge_damage_reduction_percent',
      ),
    ).toBe(100);
  });
  it('uses the highest rank for conditional abilities and labels their trigger', () => {
    const lower = {
      ...kill,
      orb_rank_id: '005',
      parameter_values: { kill_attack_increase_percent: 3, required_kills: 10 },
    };
    expect(combinedAbilityOrbs(c, [kill, lower])).toEqual([kill]);
    expect(orbConditionalEffects(c, f, 1, {}, t, [], [kill, lower])[0]).toContain(
      '10体撃破後 攻撃力 300',
    );
    expect(conditionalStats(f, c, 1, {}, t, [], [kill]).attack).toEqual([]);
  });
});

it('a matching enhancement and generic reduction multiply without changing basic HP', () => {
  const strong = orb(8, 8, 3, { damage_multiplier_add_percent: 30, damage_reduction_percent: 10 });
  const character = {
    ...c,
    orb_types: [
      ...c.orb_types!,
      {
        orb_type_id: 8,
        orb_type_code: 'strong_against',
        orb_type_name: 'めっぽう強い強化',
        orb_type_short_name: 'めっぽう',
        parameter_schema: {},
      },
    ],
  };
  const form = {
    ...f,
    effects: [
      {
        form_effect_id: 1,
        effect_id: 1,
        effect_name: 'めっぽう強い',
        image_url: null,
        attack_order: null,
        parameter_values: null,
      },
    ],
  };
  const result = conditionalStats(form, character, 1, {}, t, [], [strong, resist]);
  expect(result.attack[0].value).toBe(525); // 250 * (1.8 + .3)
  expect(result.hp[0].value).toBe(8680); // 2500 / (.4 * .9 * .8)
});

it('attribute talent unlocks equipment, and disabling it keeps selection but disables the orb', () => {
  const character: CharacterDetailDto = {
    ...c,
    talents: {
      effects: [],
      abilities: [],
      effect_targets: [
        {
          form_effect_target_talent_id: 7,
          effect_target_id: 3,
          effect_target_name: '黒い敵',
          talent_type: '001',
          talent_type_name: '本能',
          max_level: 1,
          np_costs: [75],
          image_url: null,
          parameter_values: null,
        },
      ],
    },
  };
  const form = {
    ...f,
    effect_targets: [],
    effects: [
      {
        form_effect_id: 1,
        effect_id: 1,
        effect_name: '超ダメージ',
        image_url: null,
        attack_order: null,
        parameter_values: null,
      },
    ],
  };
  expect(orbEquipReason(character, form, {}, massive)).not.toBeNull();
  expect(orbEquipReason(character, form, { '138:target:7': 1 }, massive)).toBeNull();
  const selected = {
    ...settings,
    orbs: { '138:orb:0': massive.orb_id },
    talents: { '138:target:7': 1 },
  };
  expect(activeOrbs(character, form, selected)).toEqual([massive]);
  expect(activeOrbs(character, form, { ...selected, talents: {} })).toEqual([]);
  expect(selected.orbs['138:orb:0']).toBe(massive.orb_id);
});

it('colossus innate equipment restriction differs from talent activation restriction', () => {
  const colossus = orb(9, 9, null, {
    damage_multiplier_percent: 160,
    received_damage_multiplier_percent: 70,
    production_interval: 2,
  });
  const character: CharacterDetailDto = {
    ...c,
    orb_types: [
      ...c.orb_types!,
      {
        orb_type_id: 9,
        orb_type_code: 'colossus_slayer',
        orb_type_name: '超生命体特効',
        orb_type_short_name: '超生命体',
        parameter_schema: {},
      },
    ],
    talents: {
      effects: [],
      effect_targets: [],
      abilities: [
        {
          form_ability_talent_id: 9,
          ability_id: 9,
          ability_name: '超生命体特効',
          talent_type_name: '本能',
          max_level: 1,
          np_costs: [],
          image_url: null,
          parameter_values: { action: 'add' },
        },
      ],
    },
  };
  expect(orbEquipReason(character, f, { '138:ability:9': 1 }, colossus)).toBeNull();
  expect(orbInactiveReason(character, f, { '138:ability:9': 1 }, colossus)).toContain('本能');
  expect(orbInactiveReason(character, f, {}, colossus)).toBeNull();
  expect(
    orbEquipReason(
      character,
      {
        ...f,
        abilities: [
          {
            form_ability_id: 9,
            ability_id: 9,
            ability_name: '超生命体特効',
            parameter_values: {},
            image_url: null,
          },
        ],
      },
      {},
      colossus,
    ),
  ).toContain('装備できません');
});

import master from './orbMaster.fixture.json';
import { describeOrb } from '../../src/features/characters/model/orbs';
import { isCharacterDto } from '../../src/features/characters/api/validateCharacter';
it('handles all 26 current master schemas without guessing physical parameter names', () => {
  const character = {
    ...c,
    orb_types: master.orb_types,
    orbs: master.orbs,
  } as unknown as CharacterDetailDto;
  expect(isCharacterDto(character)).toBe(true);
  expect(master.orb_types).toHaveLength(26);
  for (const type of character.orb_types!) {
    const orb = character.orbs!.find((o) => o.orb_type_id === type.orb_type_id)!;
    const description = describeOrb(type, orb);
    expect(description).not.toContain('未提供');
    for (const key of Object.keys(orb.parameter_values!))
      expect(Object.keys(type.parameter_schema!)).toContain(key);
    if (orb.effect_target_id === null) {
      const values = orbConditionalEffects(character, f, 1, {}, t, [], [orb, orb]);
      expect(values).toHaveLength(1);
      expect(values[0]).not.toContain('計算仕様未確認');
      if ('production_interval' in (orb.parameter_values as object))
        expect(values[0]).toContain('2回の生産につき1体');
    }
  }
});
