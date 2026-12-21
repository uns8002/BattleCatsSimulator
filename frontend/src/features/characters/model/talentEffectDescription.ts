import type { CharacterFormDto, TalentDto } from '../api/characterDto';
import { talentEffectValues } from './talentEffectValues';
import { framesLabel } from './state';

export const effectValueLabels: Record<string, (value: number) => string> = {
  activation_rate_percent: (value) => `発動確率 ${value}%`,
  dodge_duration_frames: (value) => `持続時間 ${framesLabel(value)}`,
  freeze_duration_frames: (value) => `効果時間 ${framesLabel(value)}`,
  slow_duration_frames: (value) => `効果時間 ${framesLabel(value)}`,
  curse_duration_frames: (value) => `効果時間 ${framesLabel(value)}`,
  weaken_duration_frames: (value) => `効果時間 ${framesLabel(value)}`,
  weaken_attack_reduction_percent: (value) => `低下率 ${value}%`,
  wave_level: (value) => `波動Lv${value}`,
  strengthen_trigger_hp_percent: (value) => `体力 ${value}%`,
  strengthen_attack_percent: (value) => `攻撃力+${value}%`,
  freeze_duration_reduction_percent: (value) => `短縮率 ${value}%`,
  slow_duration_reduction_percent: (value) => `短縮率 ${value}%`,
  weaken_duration_reduction_percent: (value) => `短縮率 ${value}%`,
  curse_duration_reduction_percent: (value) => `短縮率 ${value}%`,
  knockback_distance_reduction_percent: (value) => `距離短縮率 ${value}%`,
  surge_damage_reduction_percent: (value) => `軽減率 ${value}%`,
  toxic_damage_reduction_percent: (value) => `軽減率 ${value}%`,
  wave_damage_reduction_percent: (value) => `ダメージ軽減率 ${value}%`,
};

// 効果説明専用。条件付き能力を通常ステータスの補正に加算しない。
export function talentEffectDescription(
  talent: TalentDto,
  selectedLevel: number,
  form?: CharacterFormDto,
): string {
  if (
    form &&
    talent.parameter_values &&
    typeof talent.parameter_values === 'object' &&
    !Array.isArray(talent.parameter_values) &&
    talent.parameter_values.action === 'enhance'
  ) {
    const values = talentEffectValues(talent, selectedLevel, form);
    if (!values) return '元の効果・能力の値を特定できません';
    return talentEffectDescription(
      {
        ...talent,
        max_level: 1,
        parameter_values: {
          action: 'add',
          ...Object.fromEntries(
            Object.entries(values).map(([key, value]) => [key, { base: value, step: 0 }]),
          ),
        },
      },
      1,
    );
  }
  const parameters = talent.parameter_values;
  if (!parameters || typeof parameters !== 'object' || Array.isArray(parameters)) return '';
  const level = Math.min(
    talent.max_level ?? 0,
    Math.max(0, Number.isFinite(selectedLevel) ? Math.trunc(selectedLevel) : 0),
  );
  const descriptions: string[] = [];
  for (const [key, label] of Object.entries(effectValueLabels)) {
    if (!Object.hasOwn(parameters, key)) continue;
    const value = parameters[key];
    if (
      !value ||
      typeof value !== 'object' ||
      Array.isArray(value) ||
      typeof value.base !== 'number' ||
      !Number.isFinite(value.base) ||
      typeof value.step !== 'number' ||
      !Number.isFinite(value.step)
    )
      return '';
    const rate = value.base + value.step * level;
    const isFrames = key.endsWith('_frames');
    if (
      !Number.isFinite(rate) ||
      rate < 0 ||
      (isFrames && !Number.isSafeInteger(rate)) ||
      (!isFrames && key !== 'strengthen_attack_percent' && rate > 100)
    )
      return '';
    // 発動確率はレベルごとの計算結果を四捨五入する（base/stepは丸めない）。
    const rounded = key === 'activation_rate_percent' ? Math.round(rate) : rate;
    // Lv0でも発動条件・波動Lvは表示し、未解放の効果量は0にする。
    const displayed =
      level === 0 && key !== 'strengthen_trigger_hp_percent' && key !== 'wave_level' ? 0 : rounded;
    const valueToDisplay = Number(displayed.toFixed(6));
    const criticalEnhancement =
      key === 'activation_rate_percent' &&
      parameters.action === 'enhance' &&
      'ability_name' in talent &&
      talent.ability_name === 'クリティカル';
    descriptions.push(criticalEnhancement ? `発動確率 +${valueToDisplay}%` : label(valueToDisplay));
  }
  return descriptions.join(' ');
}
