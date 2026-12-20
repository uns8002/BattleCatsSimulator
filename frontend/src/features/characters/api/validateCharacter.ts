import type { CharacterDetailDto } from './characterDto';
const object = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v);
const text = (v: unknown) => typeof v === 'string';
const number = (v: unknown) => typeof v === 'number' && Number.isFinite(v);
const id = (v: unknown) => number(v) && Number.isSafeInteger(v) && (v as number) > 0;
const nullableText = (v: unknown) => v === null || text(v);
const nullableNumber = (v: unknown) => v === null || number(v);
const list = (v: unknown, check: (item: unknown) => boolean) =>
  v === null || (Array.isArray(v) && v.every(check));
const parameter = (v: unknown): boolean =>
  v === null ||
  text(v) ||
  number(v) ||
  typeof v === 'boolean' ||
  (Array.isArray(v) ? v.every(parameter) : object(v) && Object.values(v).every(parameter));

function entry(v: unknown, kind: 'effect_target' | 'effect' | 'ability', talent = false): boolean {
  if (
    !object(v) ||
    !id(v[`form_${kind}${talent ? '_talent' : ''}_id`]) ||
    !id(v[`${kind}_id`]) ||
    !text(v[`${kind}_name`]) ||
    !nullableText(v.image_url)
  )
    return false;
  if ((talent || kind !== 'effect_target') && !parameter(v.parameter_values)) return false;
  if (talent) {
    return (
      nullableText(v.talent_type_name) &&
      (v.max_level === null ||
        (number(v.max_level) &&
          Number.isSafeInteger(v.max_level) &&
          (v.max_level as number) >= 0)) &&
      list(v.np_costs, (n) => n === null || (number(n) && (n as number) >= 0)) &&
      (v.attack_order === undefined || nullableNumber(v.attack_order))
    );
  }
  return kind !== 'effect' || nullableNumber(v.attack_order);
}

export function isCharacterDto(v: unknown): v is CharacterDetailDto {
  if (
    !object(v) ||
    !id(v.character_id) ||
    !text(v.character_name) ||
    !['character_short_name', 'rarity_name', 'limited_name', 'collaboration_name'].every((k) =>
      nullableText(v[k]),
    ) ||
    !Array.isArray(v.forms)
  )
    return false;
  if (v.level_limits !== undefined) {
    const limits = v.level_limits;
    if (!object(limits)) return false;
    const { max_level: normal, max_plus: plus, max_total_level: total } = limits;
    if (!(normal === null || id(normal))) return false;
    if (!(plus === null || (number(plus) && Number.isSafeInteger(plus) && (plus as number) >= 0)))
      return false;
    if (normal === null || plus === null) {
      if (total !== null) return false;
    } else if (total !== (normal as number) + (plus as number)) return false;
  }
  if (
    v.orb_slots !== undefined &&
    v.orb_slots !== null &&
    ![0, 1, 2].includes(v.orb_slots as number)
  )
    return false;
  if (v.resolved_orb_slots !== undefined && ![0, 1, 2].includes(v.resolved_orb_slots as number))
    return false;
  if (
    v.orb_types !== undefined &&
    (!Array.isArray(v.orb_types) ||
      !v.orb_types.every(
        (t) =>
          object(t) &&
          id(t.orb_type_id) &&
          text(t.orb_type_code) &&
          text(t.orb_type_name) &&
          text(t.orb_type_short_name) &&
          parameter(t.parameter_schema),
      ))
  )
    return false;
  if (
    v.orb_ranks !== undefined &&
    (!Array.isArray(v.orb_ranks) ||
      !v.orb_ranks.every((r) => object(r) && text(r.orb_rank_id) && text(r.orb_rank_name)))
  )
    return false;
  if (
    v.orbs !== undefined &&
    (!Array.isArray(v.orbs) ||
      !v.orbs.every(
        (o) =>
          object(o) &&
          id(o.orb_id) &&
          id(o.orb_type_id) &&
          (o.effect_target_id === null || id(o.effect_target_id)) &&
          text(o.orb_rank_id) &&
          parameter(o.parameter_values) &&
          (o.image_id === null || id(o.image_id)) &&
          nullableText(o.image_url),
      ))
  )
    return false;
  const formIds = new Set<number>();
  return (
    (v.talents === null ||
      (object(v.talents) &&
        list(v.talents.effect_targets, (item) => entry(item, 'effect_target', true)) &&
        list(v.talents.effects, (item) => entry(item, 'effect', true)) &&
        list(v.talents.abilities, (item) => entry(item, 'ability', true)))) &&
    v.forms.every((f) => {
      if (
        !object(f) ||
        !id(f.form_id) ||
        formIds.has(f.form_id as number) ||
        !id(f.form_number) ||
        !text(f.form_name)
      )
        return false;
      formIds.add(f.form_id as number);
      return (
        [
          'hp',
          'attack_power',
          'knockbacks',
          'movement_speed',
          'attack_range',
          'attack_frequency_frames',
          'attack_startup_frames',
          'respawn_frames',
          'production_cost',
        ].every((k) => nullableNumber(f[k])) &&
        ['image_url', 'description_body', 'game_version_name'].every((k) => nullableText(f[k])) &&
        (f.form_short_name === undefined || nullableText(f.form_short_name)) &&
        (f.combos === undefined ||
          (Array.isArray(f.combos) &&
            f.combos.every(
              (c) =>
                object(c) &&
                id(c.form_combo_id) &&
                text(c.form_combo_name) &&
                id(c.combo_id) &&
                text(c.combo_name) &&
                nullableText(c.combo_short_name) &&
                parameter(c.parameter_values) &&
                Array.isArray(c.members) &&
                c.members.every(
                  (m) =>
                    object(m) &&
                    id(m.slot_number) &&
                    id(m.character_id) &&
                    (m.slot_number as number) <= 5 &&
                    id(m.form_id) &&
                    text(m.form_name) &&
                    nullableText(m.image_url),
                ) &&
                ['001', '002', '003', '004', '005'].includes(c.effect_size as string),
            ))) &&
        nullableNumber(f.required_level) &&
        (f.required_stage_id === null || id(f.required_stage_id)) &&
        list(
          f.materials,
          (m) =>
            object(m) &&
            id(m.form_material_id) &&
            id(m.material_id) &&
            text(m.material_code) &&
            text(m.material_name) &&
            text(m.material_type) &&
            nullableText(m.image_url) &&
            number(m.required_quantity),
        ) &&
        list(f.effect_targets, (item) => entry(item, 'effect_target')) &&
        list(f.effects, (item) => entry(item, 'effect')) &&
        list(f.abilities, (item) => entry(item, 'ability'))
      );
    })
  );
}
