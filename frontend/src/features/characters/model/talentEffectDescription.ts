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
  wave_level: (value) => `Lv${value}`,
  mini_wave_level: (value) => `Lv${value}`,
  surge_level: (value) => `Lv${value}`,
  surge_start_range: (value) => `範囲開始 ${value}`,
  surge_end_range: (value) => `範囲終了 ${value}`,
  mini_surge_level: (value) => `Lv${value}`,
  mini_surge_start_range: (value) => `範囲開始 ${value}`,
  mini_surge_end_range: (value) => `範囲終了 ${value}`,
  explosion_range: (value) => `範囲 ${value}`,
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

export function surgeRangeLabel(start: number, end: number): string {
  return `範囲 ${start}〜${end}`;
}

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
  const surgeRange: Record<string, number> = {};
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
    const isSurgeParameter = /^(mini_)?surge_(level|start_range|end_range)$/.test(key);
    if (
      !Number.isFinite(rate) ||
      rate < 0 ||
      (isFrames && !Number.isSafeInteger(rate)) ||
      (!isFrames &&
        !isSurgeParameter &&
        key !== 'explosion_range' &&
        key !== 'strengthen_attack_percent' &&
        rate > 100)
    )
      return '';
    // 発動確率はレベルごとの計算結果を四捨五入する（base/stepは丸めない）。
    const rounded = key === 'activation_rate_percent' ? Math.round(rate) : rate;
    // Lv0でも発動条件・波動Lvは表示し、未解放の効果量は0にする。
    const displayed =
      level === 0 &&
      key !== 'strengthen_trigger_hp_percent' &&
      key !== 'wave_level' &&
      key !== 'mini_wave_level' &&
      key !== 'explosion_range' &&
      !isSurgeParameter
        ? 0
        : rounded;
    const valueToDisplay = Number(displayed.toFixed(6));
    if (/^(mini_)?surge_(start|end)_range$/.test(key)) {
      surgeRange[key] = valueToDisplay;
      continue;
    }
    const criticalEnhancement =
      key === 'activation_rate_percent' &&
      parameters.action === 'enhance' &&
      'ability_name' in talent &&
      talent.ability_name === 'クリティカル';
    descriptions.push(criticalEnhancement ? `発動確率 +${valueToDisplay}%` : label(valueToDisplay));
  }
  for (const prefix of ['surge', 'mini_surge']) {
    const start = surgeRange[`${prefix}_start_range`];
    const end = surgeRange[`${prefix}_end_range`];
    if (start !== undefined && end !== undefined) {
      descriptions.push(surgeRangeLabel(start, end));
    } else {
      if (start !== undefined) descriptions.push(effectValueLabels[`${prefix}_start_range`](start));
      if (end !== undefined) descriptions.push(effectValueLabels[`${prefix}_end_range`](end));
    }
  }
  return descriptions.join(' ');
}
