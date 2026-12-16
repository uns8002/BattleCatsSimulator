import type { FormComboDto } from '../../characters/api/characterDto';

export function comboMemberCount(combos: FormComboDto[]) {
  return new Set(combos.flatMap((c) => c.members.map((m) => m.character_id))).size;
}

// DBのcharacter_id（図鑑番号）。形態名には依存しないため進化後にも適用する。
// スカーフ、ハット、ヘルメット、ゴーグル、リボン、ニャンコオー、バリスタ、司令官。
// 対象一覧: https://battlecatsstats.com/jp/combos
export const rangerCharacterIds = new Set([832, 833, 834, 835, 836, 837, 858, 859]);
export interface ComboStatModifiers {
  hp: number;
  attackPower: number;
  movementSpeedPercent?: number;
  respawnReductionFrames?: number;
  productionCostPercent?: number;
}
const sizes = {
  '001': 'small',
  '002': 'medium',
  '003': 'large',
  '004': 'ultimate',
  '005': 'grant',
};
const statEffects: Record<
  string,
  { key: keyof ComboStatModifiers; unit: string; reduction?: boolean }
> = {
  キャラクターの攻撃力: { key: 'attackPower', unit: 'percent' },
  キャラクターの体力: { key: 'hp', unit: 'percent' },
  キャラクターの移動速度: { key: 'movementSpeedPercent', unit: 'percent' },
  研究力: { key: 'respawnReductionFrames', unit: 'frame', reduction: true },
  'キャラクター再生産速度（にゃんこレンジャーのみ）': {
    key: 'respawnReductionFrames',
    unit: 'frame',
    reduction: true,
  },
  '移動速度（にゃんこレンジャーのみ）': { key: 'movementSpeedPercent', unit: 'percent' },
  '生産コスト割引（にゃんこレンジャーのみ）': { key: 'productionCostPercent', unit: 'percent' },
};
export function comboStatStatus(combo: FormComboDto, characterId?: number): string {
  if (
    combo.combo_name.includes('にゃんこレンジャーのみ') &&
    !rangerCharacterIds.has(characterId ?? -1)
  )
    return '対象外';
  const rule = statEffects[combo.combo_name];
  if (!rule) return 'ステータス計算対象外';
  return numericBonus(combo) === null ? '効果値未対応' : 'ステータス反映';
}
function numericBonus(combo: FormComboDto): number | null {
  const rule = statEffects[combo.combo_name];
  const parameters = combo.parameter_values;
  if (
    !rule ||
    !parameters ||
    typeof parameters !== 'object' ||
    Array.isArray(parameters) ||
    parameters.unit !== rule.unit
  )
    return null;
  const value = parameters[sizes[combo.effect_size]];
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  if (rule.unit === 'frame' && (!Number.isSafeInteger(value) || value > 0)) return null;
  if (
    rule.key === 'productionCostPercent' ? value > 0 || value < -100 : !rule.reduction && value < 0
  )
    return null;
  return rule.reduction ? -value : value;
}
export function comboBonuses(combos: FormComboDto[], characterId?: number): ComboStatModifiers {
  const result: ComboStatModifiers = { hp: 0, attackPower: 0 };
  for (const combo of combos) {
    if (comboStatStatus(combo, characterId) !== 'ステータス反映') continue;
    const rule = statEffects[combo.combo_name];
    result[rule.key] = (result[rule.key] ?? 0) + numericBonus(combo)!;
  }
  return result;
}
