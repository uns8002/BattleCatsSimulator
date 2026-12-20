import type { CharacterDetailDto, CharacterFormDto, OrbDto, OrbTypeDto } from '../api/characterDto';
import type { CharacterSettings } from './state';
import { effectiveTraits, parameterRecord } from './effectiveTraits';
import { talentEntries } from './characterDisplay';

export const orbSlotKey = (characterId: number, slot: number) => `${characterId}:orb:${slot}`;
export function orbSlots(character: CharacterDetailDto): number {
  if (character.orb_slots != null) return character.orb_slots;
  if (character.resolved_orb_slots != null) return character.resolved_orb_slots;
  const entries = talentEntries(character);
  return entries.some((t) => t.dto.talent_type === '002' || t.dto.talent_type_name === '超本能')
    ? 2
    : entries.some((t) => t.dto.talent_type === '001' || t.dto.talent_type_name === '本能')
      ? 1
      : 0;
}
export const orbType = (character: CharacterDetailDto, orb: OrbDto) =>
  character.orb_types?.find((t) => t.orb_type_id === orb.orb_type_id);
export function orbNumber(orb: OrbDto, key: string): number {
  const value = parameterRecord(orb.parameter_values)[key];
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : 0;
}
const requiredTraits: Record<string, string> = {
  strong_against: 'めっぽう強い',
  massive_damage: '超ダメージ',
  resistant: '打たれ強い',
};
export function orbEquipReason(
  character: CharacterDetailDto,
  form: CharacterFormDto,
  levels: Record<string, number>,
  orb: OrbDto,
): string | null {
  const code = orbType(character, orb)?.orb_type_code;
  if (!code) return '本能玉種別が未提供です';
  const traits = effectiveTraits(form, character, levels);
  const required = requiredTraits[code];
  if (
    required &&
    !traits.some(
      (t) =>
        t.name === required &&
        (orb.effect_target_id === null || t.targets.includes(orb.effect_target_id)),
    )
  )
    return `対象属性への「${required}」が必要です（本能設定も確認してください）`;
  if (
    code === 'colossus_slayer' &&
    [...(form.effects ?? []), ...(form.abilities ?? [])].some(
      (t) => ('effect_name' in t ? t.effect_name : t.ability_name) === '超生命体特効',
    )
  )
    return '元から超生命体特効を持つ形態には装備できません';
  return null;
}
export function orbInactiveReason(
  character: CharacterDetailDto,
  form: CharacterFormDto,
  levels: Record<string, number>,
  orb: OrbDto,
): string | null {
  if (form.form_number < 3) return '第3形態以降で適用';
  const reason = orbEquipReason(character, form, levels, orb);
  if (reason) return reason;
  if (
    orbType(character, orb)?.orb_type_code === 'colossus_slayer' &&
    effectiveTraits(form, character, levels).some((t) => t.name === '超生命体特効')
  )
    return '本能の超生命体特効が有効なため、本能玉の効果は無効';
  return null;
}
export function activeOrbs(
  character: CharacterDetailDto,
  form: CharacterFormDto,
  settings: CharacterSettings,
): OrbDto[] {
  return Array.from({ length: orbSlots(character) }, (_, slot) => {
    if (slot === 1 && settings.level < 60) return undefined;
    const orb = character.orbs?.find(
      (o) => o.orb_id === settings.orbs?.[orbSlotKey(character.character_id, slot)],
    );
    return orb && !orbInactiveReason(character, form, settings.talents, orb) ? orb : undefined;
  }).filter((o): o is OrbDto => !!o);
}
export function describeOrb(type: OrbTypeDto | undefined, orb: OrbDto): string {
  return (
    Object.entries(parameterRecord(type?.parameter_schema))
      .map(([key, definition]) => {
        const value = parameterRecord(orb.parameter_values)[key];
        if (typeof value !== 'number') return '';
        const schema = parameterRecord(definition);
        return `${schema.name ?? key} ${value}${schema.unit ?? ''}`;
      })
      .filter(Boolean)
      .join(' / ') || '効果量未提供'
  );
}
// 属性玉は加算（与ダメージ）または乗算（被ダメージ）。能力玉は耐性・返金のみ加算。
export function combinedAbilityOrbs(character: CharacterDetailDto, orbs: OrbDto[]): OrbDto[] {
  const groups = new Map<string, OrbDto>();
  for (const orb of orbs) {
    const code = orbType(character, orb)?.orb_type_code ?? '';
    if (requiredTraits[code] || code === 'attack_up' || code === 'damage_resist') continue;
    const key = `${orb.orb_type_id}:${orb.effect_target_id}`;
    const previous = groups.get(key);
    if (!previous) {
      groups.set(key, orb);
      continue;
    }
    if (code.startsWith('resist_') || code === 'cashback') {
      const values = { ...parameterRecord(previous.parameter_values) };
      for (const parameter of Object.keys(values)) {
        if (parameter !== 'production_interval')
          values[parameter] = orbNumber(previous, parameter) + orbNumber(orb, parameter);
      }
      groups.set(key, { ...previous, parameter_values: values });
    } else if (orb.orb_rank_id < previous.orb_rank_id) groups.set(key, orb);
  }
  return [...groups.values()];
}
export const resistanceImmunities: Record<string, string[]> = {
  surge_damage_reduction_percent: ['烈波無効'],
  wave_damage_reduction_percent: ['波動無効'],
  toxic_damage_reduction_percent: ['毒撃無効'],
  explosion_damage_reduction_percent: ['爆波無効'],
  knockback_distance_reduction_percent: ['ふっとばす無効', 'ふっとばし無効'],
  slow_duration_reduction_percent: ['動きを遅くする無効'],
  freeze_duration_reduction_percent: ['動きを止める無効'],
  weaken_duration_reduction_percent: ['攻撃力ダウン無効'],
  curse_duration_reduction_percent: ['古代の呪い無効'],
};
export function orbResistance(
  character: CharacterDetailDto,
  form: CharacterFormDto,
  levels: Record<string, number>,
  orb: OrbDto,
  key: string,
): number {
  const traits = effectiveTraits(form, character, levels);
  if (traits.some((t) => resistanceImmunities[key]?.includes(t.name))) return 100;
  // effectiveTraitsで本来の能力とenhance本能を合成済み。二重加算しない。
  const original = Math.max(
    0,
    ...traits.map((t) => (typeof t.values[key] === 'number' ? (t.values[key] as number) : 0)),
  );
  return Math.min(100, original + orbNumber(orb, key));
}
