import type {
  CharacterFormDto,
  EffectTargetMasterDto,
  JsonValue,
  TalentDto,
} from '../api/characterDto';

function parameters(value: JsonValue): Record<string, JsonValue> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
}

export function overrideIds(value: JsonValue): number[] {
  const ids = parameters(value).target_override;
  return Array.isArray(ids)
    ? [
        ...new Set(
          ids.filter((id): id is number => typeof id === 'number' && Number.isSafeInteger(id)),
        ),
      ]
    : [];
}

export function inheritedEffectTargets(talent: TalentDto, form: CharacterFormDto): number[] {
  if (parameters(talent.parameter_values).action !== 'enhance' || !('effect_id' in talent))
    return [];
  const candidates = (form.effects ?? []).filter(
    (effect) =>
      effect.effect_id === talent.effect_id &&
      (talent.attack_order == null || effect.attack_order === talent.attack_order),
  );
  if (candidates.length !== 1) return [];
  return overrideIds(candidates[0].parameter_values);
}

export function effectDisplayName(
  name: string,
  values: JsonValue,
  master: EffectTargetMasterDto[],
  inherited: number[] = [],
): string {
  const own = overrideIds(values);
  const ids = own.length ? own : inherited;
  if (!ids.length) return name;
  const selected = new Set(ids);
  // APIが返すマスタ順を維持。共通対象が全属性でもこの判定には使用しない。
  if (master.length && master.every((target) => selected.has(target.effect_target_id)))
    return `${name}【全】`;
  const labels = master
    .filter((target) => selected.has(target.effect_target_id))
    .map((target) => target.effect_target_short_name || target.effect_target_name);
  return labels.length ? `${name}【${labels.join('、')}】` : name;
}
