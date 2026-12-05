import type { CharacterFormDto, JsonValue, TalentDto } from '../api/characterDto';
import { canApplyTalents } from './talentApplication';

function record(value: JsonValue | undefined): Record<string, JsonValue> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
}

// 本能の係数は増分。元データ・保存済みの本能レベルは変更しない。
export function talentEffectValues(
  talent: TalentDto,
  selectedLevel: number,
  form: CharacterFormDto,
): Record<string, number> | null {
  const parameters = record(talent.parameter_values);
  if (!parameters) return null;
  const enhance = parameters.action === 'enhance';
  const level = canApplyTalents(form)
    ? Math.min(
        talent.max_level ?? 0,
        Math.max(0, Number.isFinite(selectedLevel) ? Math.trunc(selectedLevel) : 0),
      )
    : 0;
  let original: Record<string, JsonValue> = {};
  if (enhance) {
    const matches =
      'effect_id' in talent
        ? (form.effects ?? []).filter(
            (entry) =>
              entry.effect_id === talent.effect_id &&
              (talent.attack_order == null || entry.attack_order === talent.attack_order),
          )
        : 'ability_id' in talent
          ? (form.abilities ?? []).filter((entry) => entry.ability_id === talent.ability_id)
          : [];
    // 対象不明・複数候補は推測して加算しない。
    if (matches.length !== 1) return null;
    const values = record(matches[0].parameter_values);
    if (!values) return null;
    original = values;
  }
  const result: Record<string, number> = {};
  for (const key of new Set([...Object.keys(original), ...Object.keys(parameters)])) {
    if (key === 'action' || key === 'target_override') continue;
    const base = enhance ? original[key] : 0;
    if (typeof base !== 'number' || !Number.isFinite(base)) return null;
    let increment = 0;
    if (key in parameters) {
      const coefficient = record(parameters[key]);
      if (
        !coefficient ||
        typeof coefficient.base !== 'number' ||
        typeof coefficient.step !== 'number' ||
        !Number.isFinite(coefficient.base) ||
        !Number.isFinite(coefficient.step)
      )
        return null;
      increment = level === 0 ? 0 : coefficient.base + coefficient.step * level;
    }
    const value = base + increment;
    if (!Number.isFinite(value)) return null;
    result[key] = value;
  }
  return result;
}
