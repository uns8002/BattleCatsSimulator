// 提供JSONのプロパティ名をそのまま保持するレスポンス型。
export type JsonValue =
  null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };

export interface EffectTargetMasterDto {
  effect_target_id: number;
  effect_target_code: string;
  effect_target_name: string;
  effect_target_short_name: string;
}

export interface EffectTargetDto {
  form_effect_target_id: number;
  effect_target_id: number;
  effect_target_name: string;
  image_url: string | null;
}
export interface EffectDto {
  form_effect_id: number;
  effect_id: number;
  effect_name: string;
  image_url: string | null;
  attack_order: number | null;
  parameter_values: JsonValue;
}
export interface AbilityDto {
  form_ability_id: number;
  ability_id: number;
  ability_name: string;
  image_url: string | null;
  parameter_values: JsonValue;
}
export interface TalentDto {
  talent_type?: string;
  image_url: string | null;
  talent_type_name: string | null;
  max_level: number | null;
  np_costs: (number | null)[] | null;
  attack_order?: number | null;
  parameter_values: JsonValue;
}
// effect_targets/effectsは提供JSONでは空。非空レスポンス導入時にID等の契約を照合する。
export interface EffectTargetTalentDto extends TalentDto {
  form_effect_target_talent_id: number;
  effect_target_id: number;
  effect_target_name: string;
}
export interface EffectTalentDto extends TalentDto {
  form_effect_talent_id: number;
  effect_id: number;
  effect_name: string;
}
export interface AbilityTalentDto extends TalentDto {
  form_ability_talent_id: number;
  ability_id: number;
  ability_name: string;
}
export interface FormMaterialDto {
  form_material_id: number;
  material_id: number;
  material_code: string;
  material_name: string;
  material_type: string;
  image_url: string | null;
  required_quantity: number;
}
export interface FormComboDto {
  parameter_values: JsonValue;
  combo_short_name: string | null;
  members: {
    slot_number: number;
    form_id: number;
    character_id: number;
    form_name: string;
    image_url: string | null;
  }[];
  form_combo_id: number;
  form_combo_name: string;
  combo_id: number;
  combo_name: string;
  effect_size: '001' | '002' | '003' | '004' | '005';
}
export interface CharacterFormDto {
  combos?: FormComboDto[];
  required_level: number | null;
  required_stage_id: number | null;
  materials: FormMaterialDto[] | null;
  form_id: number;
  form_number: number;
  form_name: string;
  form_short_name?: string | null;
  hp: number | null;
  attack_power: number | null;
  knockbacks: number | null;
  movement_speed: number | null;
  attack_range: number | null;
  attack_frequency_frames: number | null;
  attack_startup_frames: number | null;
  respawn_frames: number | null;
  production_cost: number | null;
  image_url: string | null;
  description_body: string | null;
  game_version_name: string | null;
  effect_targets: EffectTargetDto[] | null;
  effects: EffectDto[] | null;
  abilities: AbilityDto[] | null;
}
export interface LevelLimits {
  max_level: number | null;
  max_plus: number | null;
  max_total_level: number | null;
}
export interface OrbTypeDto {
  orb_type_id: number;
  orb_type_code: string;
  orb_type_name: string;
  orb_type_short_name: string;
  parameter_schema: JsonValue;
}
export interface OrbDto {
  orb_id: number;
  orb_type_id: number;
  effect_target_id: number | null;
  orb_rank_id: string;
  parameter_values: JsonValue;
  image_id: number | null;
  image_url: string | null;
}
export interface CharacterDetailDto {
  orb_slots?: number | null;
  resolved_orb_slots?: number;
  orb_types?: OrbTypeDto[];
  orbs?: OrbDto[];
  orb_ranks?: { orb_rank_id: string; orb_rank_name: string }[];
  level_limits?: LevelLimits;
  effect_target_master?: EffectTargetMasterDto[];
  character_id: number;
  character_name: string;
  character_short_name: string | null;
  rarity_name: string | null;
  limited_name: string | null;
  collaboration_name: string | null;
  talents: {
    effect_targets: EffectTargetTalentDto[] | null;
    effects: EffectTalentDto[] | null;
    abilities: AbilityTalentDto[] | null;
  } | null;
  forms: CharacterFormDto[];
}
