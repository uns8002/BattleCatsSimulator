import { describe, expect, it } from 'vitest';
import {
  effectDisplayName,
  inheritedEffectTargets,
} from '../../src/features/characters/model/effectDisplayName';
import type {
  JsonValue,
  EffectTargetMasterDto,
  EffectTalentDto,
} from '../../src/features/characters/api/characterDto';
import fixture from '../../src/features/characters/fixtures/kasajizou_character_detail_display_v3.json';
const master: EffectTargetMasterDto[] = [
  {
    effect_target_id: 42,
    effect_target_code: 'alien',
    effect_target_name: 'エイリアン',
    effect_target_short_name: 'エ',
  },
  {
    effect_target_id: 17,
    effect_target_code: 'metal',
    effect_target_name: 'メタル',
    effect_target_short_name: 'メ',
  },
  {
    effect_target_id: 90,
    effect_target_code: 'red',
    effect_target_name: '赤い敵',
    effect_target_short_name: '赤',
  },
];
describe('限定対象付きの効果名', () => {
  it.each<JsonValue>([null, {}, { target_override: null }, { target_override: [] }])(
    '旧データと未限定は効果名のみ',
    (values) => {
      expect(effectDisplayName('鈍足', values, master)).toBe('鈍足');
    },
  );
  it('マスタの略称・順序を使い重複を除く', () => {
    expect(effectDisplayName('鈍足', { target_override: [17, 42, 17] }, master)).toBe(
      '鈍足【エ、メ】',
    );
    expect(effectDisplayName('鈍足', { target_override: [17] }, master)).toBe('鈍足【メ】');
  });
  it('マスタの全対象が指定されたときだけ全と表示する', () => {
    expect(effectDisplayName('鈍足', { target_override: [90, 42, 17] }, master)).toBe('鈍足【全】');
    expect(effectDisplayName('鈍足', { target_override: [] }, master)).toBe('鈍足');
    expect(effectDisplayName('鈍足', { target_override: [42] }, [])).toBe('鈍足');
  });
  it('強化元を継承し明示した限定対象を優先する（通常・超本能共通）', () => {
    const form = {
      ...fixture.forms[0],
      effects: [
        {
          form_effect_id: 1,
          effect_id: 3,
          effect_name: '鈍足',
          image_url: null,
          attack_order: 1,
          parameter_values: { target_override: [42] },
        },
      ],
    };
    for (const talent_type_name of ['本能', '超本能']) {
      const talent: EffectTalentDto = {
        form_effect_talent_id: 1,
        effect_name: '鈍足',
        image_url: null,
        max_level: 10,
        np_costs: null,
        effect_id: 3,
        attack_order: 1,
        talent_type_name,
        parameter_values: { action: 'enhance' },
      };
      const inherited = inheritedEffectTargets(talent, form);
      expect(effectDisplayName('鈍足', talent.parameter_values, master, inherited)).toBe(
        '鈍足【エ】',
      );
      expect(effectDisplayName('鈍足', { target_override: [17] }, master, inherited)).toBe(
        '鈍足【メ】',
      );
      expect(
        inheritedEffectTargets({ ...talent, parameter_values: { action: 'add' } }, form),
      ).toEqual([]);
      expect(inheritedEffectTargets({ ...talent, attack_order: 2 }, form)).toEqual([]);
    }
  });
});
