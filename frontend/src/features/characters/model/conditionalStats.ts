import type {
  CharacterDetailDto,
  CharacterFormDto,
  FormComboDto,
  JsonValue,
} from '../api/characterDto';
import type { TreasureSettings, TreasureKey } from '../../settings/model/treasureSettings';
import { statNumbers, talentEntries } from './characterDisplay';
import { applicableTalents } from './talentApplication';
import { talentEffectValues } from './talentEffectValues';
import { overrideIds } from './effectDisplayName';
import { floorProduct } from './treasureModifiers';
import { calculateSimpleDps } from './dps';
import { comboBonuses } from '../../settings/model/comboSettings';

const names = [
  '超ダメージ',
  'めっぽう強い',
  '攻撃力アップ',
  '渾身の一撃',
  '極ダメージ',
  '打たれ強い',
  '超打たれ強い',
] as const;
type Kind = (typeof names)[number];
const canonical = (name: string) =>
  name === '攻撃力上昇' ? '攻撃力アップ' : name === '渾身' ? '渾身の一撃' : name;
const record = (value: JsonValue): Record<string, JsonValue> =>
  value && typeof value === 'object' && !Array.isArray(value) ? value : {};
const fruitKeys: Record<string, TreasureKey> = {
  赤い敵: 'red',
  浮いてる敵: 'floating',
  黒い敵: 'black',
  天使: 'angel',
  メタルな敵: 'metal',
  エイリアン: 'alien',
  ゾンビ: 'zombie',
};
interface Trait {
  id: string;
  name: Kind;
  imageKey: string | null;
  values: Record<string, JsonValue>;
  targets: number[];
  attackOrder: number | null;
}
export interface ConditionalValue {
  imageKey: string | null;
  label: string;
  value: number | null;
}
export type ConditionalStats = {
  hp: ConditionalValue[];
  attack: ConditionalValue[];
  dps: ConditionalValue[];
};

function traitsFor(
  form: CharacterFormDto,
  character: CharacterDetailDto,
  levels: Record<string, number>,
): Trait[] {
  const traits = new Map<string, Trait>();
  for (const item of [...(form.effects ?? []), ...(form.abilities ?? [])]) {
    const effect = 'effect_id' in item;
    const name = canonical(effect ? item.effect_name : item.ability_name) as Kind;
    if (!names.includes(name)) continue;
    const order = effect ? item.attack_order : null;
    const id = effect ? `effect:${item.effect_id}:${order ?? ''}` : `ability:${item.ability_id}`;
    traits.set(id, {
      id,
      name,
      imageKey: item.image_url,
      values: record(item.parameter_values),
      targets: overrideIds(item.parameter_values),
      attackOrder: order,
    });
  }
  for (const entry of applicableTalents(form, talentEntries(character))) {
    const level = Math.min(entry.dto.max_level ?? 0, levels[entry.key] ?? 0);
    const name = canonical(entry.name) as Kind;
    if (level <= 0 || !names.includes(name)) continue;
    const t = entry.dto;
    const params = record(t.parameter_values);
    const order = 'effect_id' in t ? (t.attack_order ?? null) : null;
    const id =
      'effect_id' in t
        ? `effect:${t.effect_id}:${order ?? ''}`
        : 'ability_id' in t
          ? `ability:${t.ability_id}`
          : entry.key;
    const original = traits.get(id);
    const values = talentEffectValues(t, level, form);
    if (params.action === 'enhance' && !original) continue;
    traits.set(id, {
      id,
      name,
      imageKey: original?.imageKey ?? t.image_url,
      values: values ?? {},
      targets: overrideIds(t.parameter_values).length
        ? overrideIds(t.parameter_values)
        : (original?.targets ?? []),
      attackOrder: order,
    });
  }
  return [...traits.values()].sort((a, b) => names.indexOf(a.name) - names.indexOf(b.name));
}
function comboRate(combos: FormComboDto[], name: string, unit: string) {
  const keys = {
    '001': 'small',
    '002': 'medium',
    '003': 'large',
    '004': 'ultimate',
    '005': 'grant',
  };
  return combos.reduce((sum, combo) => {
    if (combo.combo_name !== `「${name}」効果`) return sum;
    const params = record(combo.parameter_values);
    const value = params[keys[combo.effect_size]];
    return params.unit === unit && typeof value === 'number' && Number.isFinite(value) && value >= 0
      ? sum + value
      : sum;
  }, 0);
}

// 能力ごとの単独発動値。確率による期待値や異なる能力同士の乗算はしない。
// お宝倍率: https://battlecats-db.com/unit/list/trait/strong.html
export function conditionalStats(
  form: CharacterFormDto,
  character: CharacterDetailDto,
  level: number,
  talentLevels: Record<string, number>,
  treasures: TreasureSettings,
  combos: FormComboDto[],
): ConditionalStats {
  const result: ConditionalStats = { hp: [], attack: [], dps: [] };
  const { stats, frequency, dps } = statNumbers(
    form,
    level,
    undefined,
    talentLevels,
    talentEntries(character),
    treasures,
    comboBonuses(combos, character.character_id),
  );
  for (const trait of traitsFor(form, character, talentLevels)) {
    const conditional = trait.name === '攻撃力アップ' || trait.name === '渾身の一撃';
    const targets = trait.targets.length
      ? trait.targets.map((id) => ({
          id,
          name:
            character.effect_target_master?.find((t) => t.effect_target_id === id)
              ?.effect_target_name ??
            form.effect_targets?.find((t) => t.effect_target_id === id)?.effect_target_name ??
            `属性${id}`,
        }))
      : (form.effect_targets ?? []).map((t) => ({
          id: t.effect_target_id,
          name: t.effect_target_name,
        }));
    const groups = new Map<number, string[]>();
    if (conditional || !targets.length) groups.set(0, []);
    else
      for (const target of targets) {
        const fruit = fruitKeys[target.name];
        const rate = fruit ? treasures.treasures[fruit] : 0;
        groups.set(rate, [...(groups.get(rate) ?? []), target.name]);
      }
    for (const [fruit, targetNames] of groups) {
      const label =
        trait.name +
        (targetNames.length ? `（${targetNames.join('・')}）` : '') +
        (trait.name === '攻撃力アップ' || trait.name === '渾身の一撃' ? '発動時' : '');
      type Ratio = { top: number[]; bottom: number[] };
      let attack: Ratio | null | undefined;
      let hp: Ratio | undefined;
      const boost = comboRate(combos, trait.name, 'percent');
      switch (trait.name) {
        case '超ダメージ':
          attack = { top: [900 + fruit, 100 + boost], bottom: [300, 100] };
          break;
        case '極ダメージ':
          attack = { top: [1500 + fruit], bottom: [300] };
          break;
        case 'めっぽう強い':
          attack = { top: [1500 + fruit, 100 + boost], bottom: [1000, 100] };
          hp = { top: [1200 + fruit, 100], bottom: [600, 100 - boost] };
          break;
        case '打たれ強い':
          hp = { top: [1200 + fruit, 100], bottom: [300, 100 - boost] };
          break;
        case '超打たれ強い':
          hp = { top: [1800 + fruit], bottom: [300] };
          break;
        case '攻撃力アップ': {
          const percent = trait.values.strengthen_attack_percent;
          attack =
            typeof percent === 'number' && Number.isFinite(percent) && percent >= 0
              ? {
                  top: [100 + percent + comboRate(combos, '攻撃力上昇', 'percent_point')],
                  bottom: [100],
                }
              : null;
          break;
        }
        case '渾身の一撃':
          attack = { top: [3], bottom: [1] };
          break;
      }
      if (attack !== undefined) {
        // 打撃ごとの攻撃力が未提供なので、特定の一撃のみの効果を総攻撃力へ掛けない。
        const value =
          stats.attackPower === null || attack === null || trait.attackOrder !== null
            ? null
            : floorProduct([stats.attackPower, ...attack.top], attack.bottom);
        result.attack.push({ label, value, imageKey: trait.imageKey });
        result.dps.push({
          imageKey: trait.imageKey,
          label,
          value: dps === null ? null : calculateSimpleDps(value, frequency),
        });
      }
      if (hp !== undefined)
        result.hp.push({
          imageKey: trait.imageKey,
          label: label + '・実質体力',
          value:
            stats.hp === null || hp.bottom.some((value) => value <= 0)
              ? null
              : floorProduct([stats.hp, ...hp.top], hp.bottom),
        });
    }
  }
  return result;
}
