import type { TalentDto } from '../api/characterDto';

const labels: Record<string, (value: number) => string> = {
  activation_rate_percent: (value) => `発動確率 ${value}%`,
  wave_level: (value) => `波動Lv${value}`,
  strengthen_trigger_hp_percent: (value) => `体力 ${value}%`,
  strengthen_attack_percent: (value) => `攻撃力+${value}%`,
  freeze_duration_reduction_percent: (value) => `短縮率 ${value}%`,
  slow_duration_reduction_percent: (value) => `短縮率 ${value}%`,
  weaken_duration_reduction_percent: (value) => `短縮率 ${value}%`,
  curse_duration_reduction_percent: (value) => `短縮率 ${value}%`,
  knockback_distance_reduction_percent: (value) => `距離短縮率 ${value}%`,
  wave_damage_reduction_percent: (value) => `ダメージ軽減率 ${value}%`,
};

// 効果説明専用。条件付き能力を通常ステータスの補正に加算しない。
export function talentEffectDescription(talent: TalentDto, selectedLevel: number): string {
  const parameters = talent.parameter_values;
  if (!parameters || typeof parameters !== 'object' || Array.isArray(parameters)) return '';
  const level = Math.min(
    talent.max_level ?? 0,
    Math.max(0, Number.isFinite(selectedLevel) ? Math.trunc(selectedLevel) : 0),
  );
  const descriptions: string[] = [];
  for (const [key, label] of Object.entries(labels)) {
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
    if (!Number.isFinite(rate) || rate < 0 || (key !== 'strengthen_attack_percent' && rate > 100))
      return '';
    // 発動確率はレベルごとの計算結果を四捨五入する（base/stepは丸めない）。
    const rounded = key === 'activation_rate_percent' ? Math.round(rate) : rate;
    // Lv0でも発動条件・波動Lvは表示し、未解放の効果量は0にする。
    const displayed =
      level === 0 && key !== 'strengthen_trigger_hp_percent' && key !== 'wave_level' ? 0 : rounded;
    descriptions.push(label(Number(displayed.toFixed(6))));
  }
  return descriptions.join(' ');
}
