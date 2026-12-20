import type { CharacterDetailDto, CharacterFormDto, JsonValue } from '../api/characterDto';
import { talentEntries } from './characterDisplay';
import { applicableTalents } from './talentApplication';
import { talentEffectValues } from './talentEffectValues';
import { overrideIds } from './effectDisplayName';

export const parameterRecord = (value: JsonValue | undefined): Record<string, JsonValue> =>
  value && typeof value === 'object' && !Array.isArray(value) ? value : {};
export interface EffectiveTrait {
  id: string;
  name: string;
  imageKey: string | null;
  values: Record<string, JsonValue>;
  targets: number[];
  attackOrder: number | null;
}
export function effectiveTraits(
  form: CharacterFormDto,
  character: CharacterDetailDto,
  levels: Record<string, number>,
): EffectiveTrait[] {
  const entries = applicableTalents(form, talentEntries(character));
  const targets = new Set((form.effect_targets ?? []).map((t) => t.effect_target_id));
  for (const entry of entries) {
    if (
      (levels[entry.key] ?? 0) > 0 &&
      (entry.dto.max_level ?? 0) > 0 &&
      'effect_target_id' in entry.dto
    )
      targets.add(entry.dto.effect_target_id as number);
  }
  const traits = new Map<string, EffectiveTrait>();
  for (const item of [...(form.effects ?? []), ...(form.abilities ?? [])]) {
    const effect = 'effect_id' in item;
    const order = effect ? item.attack_order : null;
    const id = effect ? `effect:${item.effect_id}:${order ?? ''}` : `ability:${item.ability_id}`;
    traits.set(id, {
      id,
      name: effect ? item.effect_name : item.ability_name,
      imageKey: item.image_url,
      values: parameterRecord(item.parameter_values),
      targets: overrideIds(item.parameter_values).length
        ? overrideIds(item.parameter_values)
        : [...targets],
      attackOrder: order,
    });
  }
  for (const entry of entries) {
    const t = entry.dto;
    if (Math.min(t.max_level ?? 0, levels[entry.key] ?? 0) <= 0 || entry.category === '効果対象')
      continue;
    const order = 'effect_id' in t ? (t.attack_order ?? null) : null;
    const id =
      'effect_id' in t
        ? `effect:${t.effect_id}:${order ?? ''}`
        : 'ability_id' in t
          ? `ability:${t.ability_id}`
          : entry.key;
    const original = traits.get(id);
    if (parameterRecord(t.parameter_values).action === 'enhance' && !original) continue;
    traits.set(id, {
      id,
      name: entry.name,
      imageKey: original?.imageKey ?? t.image_url,
      values: talentEffectValues(t, levels[entry.key], form) ?? {},
      targets: overrideIds(t.parameter_values).length
        ? overrideIds(t.parameter_values)
        : (original?.targets ?? [...targets]),
      attackOrder: order,
    });
  }
  return [...traits.values()];
}
