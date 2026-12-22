import { describe, expect, it } from 'vitest';
import type { TalentDto } from '../../src/features/characters/api/characterDto';
import { talentEffectDescription } from '../../src/features/characters/model/talentEffectDescription';

const talent = (parameter_values: TalentDto['parameter_values']): TalentDto => ({
  image_url: null,
  talent_type_name: '本能',
  max_level: 10,
  np_costs: null,
  parameter_values,
});

describe('本能の効果説明', () => {
  it('爆破の範囲は100を超えても未解放時も表示する', () => {
    const explosion = talent({
      activation_rate_percent: { base: 20, step: 8 },
      explosion_range: { base: 200, step: 0 },
    });
    expect(talentEffectDescription(explosion, 0)).toBe('発動確率 0% 範囲 200');
    expect(talentEffectDescription(explosion, 1)).toBe('発動確率 28% 範囲 200');
    expect(talentEffectDescription(explosion, 10)).toBe('発動確率 100% 範囲 200');
  });
  it('小波動のレベルを未解放時も表示する', () => {
    const miniWave = talent({
      activation_rate_percent: { base: 0, step: 5 },
      mini_wave_level: { base: 3, step: 0 },
    });
    for (const level of [0, 1, 5, 10]) {
      expect(talentEffectDescription(miniWave, level)).toBe(`発動確率 ${level * 5}% Lv3`);
    }
  });
  it.each(['surge', 'mini_surge'])('%sの発動確率・レベル・100を超える範囲を表示する', (prefix) => {
    const surge = talent({
      action: 'add',
      activation_rate_percent: { base: 0, step: 10 },
      [`${prefix}_level`]: { base: 1, step: 0 },
      [`${prefix}_start_range`]: { base: 430, step: 0 },
      [`${prefix}_end_range`]: { base: 780, step: 0 },
    });
    for (const level of [0, 1, 5, 10]) {
      expect(talentEffectDescription(surge, level)).toBe(
        `発動確率 ${level * 10}% Lv1 範囲 430〜780`,
      );
    }
  });
  it('呪いの発動確率とレベルごとの効果時間を表示する', () => {
    const curse = talent({
      action: 'add',
      activation_rate_percent: { base: 30, step: 0 },
      curse_duration_frames: { base: 30, step: 9 },
    });
    expect(talentEffectDescription(curse, 0)).toBe('発動確率 0% 効果時間 0F (0.00秒)');
    expect(talentEffectDescription(curse, 1)).toBe('発動確率 30% 効果時間 39F (1.30秒)');
    expect(talentEffectDescription(curse, 5)).toBe('発動確率 30% 効果時間 75F (2.50秒)');
    expect(talentEffectDescription(curse, 10)).toBe('発動確率 30% 効果時間 120F (4.00秒)');
    expect(talentEffectDescription(curse, 99)).toBe(talentEffectDescription(curse, 10));
  });
  it('攻撃力ダウンの効果時間と低下率を選択レベルに応じて表示する', () => {
    const weaken = talent({
      activation_rate_percent: { base: 40, step: 0 },
      weaken_duration_frames: { base: 30, step: 9 },
      weaken_attack_reduction_percent: { base: 50, step: 0 },
    });
    expect(talentEffectDescription(weaken, 0)).toBe('発動確率 0% 効果時間 0F (0.00秒) 低下率 0%');
    expect(talentEffectDescription(weaken, 1)).toBe(
      '発動確率 40% 効果時間 39F (1.30秒) 低下率 50%',
    );
    expect(talentEffectDescription(weaken, 10)).toBe(
      '発動確率 40% 効果時間 120F (4.00秒) 低下率 50%',
    );
    expect(talentEffectDescription(weaken, 99)).toBe(talentEffectDescription(weaken, 10));
    weaken.parameter_values = { weaken_attack_reduction_percent: { base: 20, step: 3 } };
    expect(talentEffectDescription(weaken, 10)).toBe('低下率 50%');
    weaken.parameter_values = { weaken_attack_reduction_percent: { base: 101, step: 0 } };
    expect(talentEffectDescription(weaken, 10)).toBe('');
  });
  it('攻撃無効の持続時間を選択レベルに応じてフレーム表示する', () => {
    const dodge = talent({
      activation_rate_percent: { base: 40, step: 0 },
      dodge_duration_frames: { base: 10, step: 2 },
    });
    expect(talentEffectDescription(dodge, 0)).toBe('発動確率 0% 持続時間 0F (0.00秒)');
    expect(talentEffectDescription(dodge, 1)).toBe('発動確率 40% 持続時間 12F (0.40秒)');
    expect(talentEffectDescription(dodge, 10)).toBe('発動確率 40% 持続時間 30F (1.00秒)');
    expect(talentEffectDescription(dodge, 99)).toBe('発動確率 40% 持続時間 30F (1.00秒)');
  });
  it.each(['dodge', 'freeze', 'slow', 'weaken', 'curse'])(
    '%sの時間は100Fを超えても表示する',
    (kind) => {
      const entry = talent({ [`${kind}_duration_frames`]: { base: 0, step: 15 } });
      const label = kind === 'dodge' ? '持続時間' : '効果時間';
      expect(talentEffectDescription(entry, 10)).toBe(`${label} 150F (5.00秒)`);
      expect(talentEffectDescription(entry, 0)).toBe(`${label} 0F (0.00秒)`);
      for (const base of [-1, 1.5, Number.POSITIVE_INFINITY]) {
        expect(
          talentEffectDescription(talent({ [`${kind}_duration_frames`]: { base, step: 0 } }), 1),
        ).toBe('');
      }
    },
  );
  it('発動確率は各レベルの計算後に四捨五入する', () => {
    const wave = talent({
      activation_rate_percent: { base: 35 / 9, step: 10 / 9 },
      wave_level: { base: 6, step: 0 },
    });
    const expected = [0, 5, 6, 7, 8, 9, 11, 12, 13, 14, 15];
    expected.forEach((rate, level) => {
      expect(talentEffectDescription(wave, level)).toBe(`発動確率 ${rate}% Lv6`);
    });
    expect(
      talentEffectDescription(talent({ activation_rate_percent: { base: 5, step: 0.5 } }), 1),
    ).toBe('発動確率 6%');
  });
  const strengthen = talent({
    strengthen_attack_percent: { base: 0, step: 1 },
    strengthen_trigger_hp_percent: { base: 50, step: 0 },
  });
  it('発動条件と選択レベルの上昇率を順序固定で表示する', () => {
    expect(talentEffectDescription(strengthen, 10)).toBe('体力 50% 攻撃力+10%');
    expect(talentEffectDescription(strengthen, 3)).toBe('体力 50% 攻撃力+3%');
    expect(talentEffectDescription(strengthen, 0)).toBe('体力 50% 攻撃力+0%');
  });
  it.each(['freeze', 'slow', 'weaken', 'curse'])('%s耐性を短縮率で表示する', (kind) => {
    const entry = talent({ [`${kind}_duration_reduction_percent`]: { base: 10, step: 1 } });
    expect(talentEffectDescription(entry, 10)).toBe('短縮率 20%');
    expect(talentEffectDescription(entry, 0)).toBe('短縮率 0%');
    expect(talentEffectDescription(entry, 99)).toBe('短縮率 20%');
  });
  it('距離とダメージの軽減を区別する', () => {
    expect(
      talentEffectDescription(
        talent({ knockback_distance_reduction_percent: { base: 0, step: 5 } }),
        10,
      ),
    ).toBe('距離短縮率 50%');
    expect(
      talentEffectDescription(talent({ wave_damage_reduction_percent: { base: 0, step: 5 } }), 10),
    ).toBe('ダメージ軽減率 50%');
  });
  it.each(['toxic', 'surge'])('%s耐性は本能レベルと編集した係数を表示に反映する', (kind) => {
    const entry = talent({ [`${kind}_damage_reduction_percent`]: { base: 0, step: 5 } });
    expect(talentEffectDescription(entry, 0)).toBe('軽減率 0%');
    expect(talentEffectDescription(entry, 1)).toBe('軽減率 5%');
    expect(talentEffectDescription(entry, 10)).toBe('軽減率 50%');
    expect(talentEffectDescription(entry, 99)).toBe('軽減率 50%');
    entry.parameter_values = { [`${kind}_damage_reduction_percent`]: { base: 10, step: 6 } };
    expect(talentEffectDescription(entry, 10)).toBe('軽減率 70%');
    entry.parameter_values = { [`${kind}_damage_reduction_percent`]: { base: 101, step: 0 } };
    expect(talentEffectDescription(entry, 10)).toBe('');
  });
  it('クリティカル強化だけ発動確率にプラスを付ける', () => {
    const critical = {
      ...talent({ action: 'enhance', activation_rate_percent: { base: 0, step: 1 } }),
      ability_name: 'クリティカル',
    };
    expect(talentEffectDescription(critical, 10)).toBe('発動確率 +10%');
    expect(talentEffectDescription(critical, 0)).toBe('発動確率 +0%');
    expect(
      talentEffectDescription(
        {
          ...critical,
          parameter_values: {
            action: 'add',
            activation_rate_percent: { base: 2, step: 0 },
          },
        },
        1,
      ),
    ).toBe('発動確率 2%');
    const wave = { ...critical, ability_name: '波動' };
    expect(talentEffectDescription(wave, 10)).toBe('発動確率 10%');
  });
  it('欠損・不正な値から効果を作らない', () => {
    const cases: TalentDto['parameter_values'][] = [
      null,
      { action: 'add' },
      { strengthen_attack_percent: { base: 10 } },
      { freeze_duration_reduction_percent: { base: 110, step: 0 } },
    ];
    for (const parameters of cases) {
      expect(talentEffectDescription(talent(parameters), 10)).toBe('');
    }
  });
});
