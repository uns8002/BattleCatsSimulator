import type {
  CharacterDetailDto,
  CharacterFormDto,
  FormComboDto,
  JsonValue,
  OrbDto,
} from '../api/characterDto';
import type { TreasureSettings, TreasureKey } from '../../settings/model/treasureSettings';
import { statNumbers, talentEntries } from './characterDisplay';
import { effectiveTraits } from './effectiveTraits';
import { orbType, orbNumber } from './orbs';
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
  note?: string;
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
  return effectiveTraits(form, character, levels)
    .map((t) => ({ ...t, name: canonical(t.name) as Kind }))
    .filter((t) => names.includes(t.name))
    .sort((a, b) => names.indexOf(a.name) - names.indexOf(b.name));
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
  orbs: OrbDto[] = [],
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
    const targetIds = new Map<number, number>();
    if (conditional || !targets.length) {
      groups.set(0, []);
      if (conditional)
        for (const orb of orbs) {
          if (
            orbType(character, orb)?.orb_type_code !== 'attack_up' ||
            orb.effect_target_id === null
          )
            continue;
          const target =
            character.effect_target_master?.find((t) => t.effect_target_id === orb.effect_target_id)
              ?.effect_target_name ??
            form.effect_targets?.find((t) => t.effect_target_id === orb.effect_target_id)
              ?.effect_target_name ??
            `属性${orb.effect_target_id}`;
          groups.set(orb.effect_target_id, [target]);
          targetIds.set(orb.effect_target_id, orb.effect_target_id);
        }
    } else
      for (const target of targets) {
        const fruit = fruitKeys[target.name];
        const rate = fruit ? treasures.treasures[fruit] : 0;
        const key = orbs.length ? target.id : rate;
        groups.set(key, [...(groups.get(key) ?? []), target.name]);
        targetIds.set(key, target.id);
      }
    for (const [groupKey, targetNames] of groups) {
      const fruit =
        orbs.length && targetNames.length
          ? fruitKeys[targetNames[0]]
            ? treasures.treasures[fruitKeys[targetNames[0]]]
            : 0
          : groupKey;
      const targetId = targetIds.get(groupKey);
      const matching = orbs.filter(
        (o) => o.effect_target_id === null || o.effect_target_id === targetId,
      );
      const enhancementCode = (
        {
          超ダメージ: 'massive_damage',
          めっぽう強い: 'strong_against',
          打たれ強い: 'resistant',
        } as Record<string, string>
      )[trait.name];
      const enhanced = matching.filter(
        (o) => orbType(character, o)?.orb_type_code === enhancementCode,
      );
      const multiplierAdd = enhanced.reduce(
        (sum, o) => sum + orbNumber(o, 'damage_multiplier_add_percent'),
        0,
      );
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
      if (attack && multiplierAdd && !boost) {
        // 効果コンボとの計算順は未確認なので、併用時の値は下で未確認表示にする。
        const denominator = attack.bottom.reduce((n, v) => n * v, 1);
        const numerator = attack.top.reduce((n, v) => n * v, 1);
        attack = {
          top: [numerator * 100 + multiplierAdd * denominator],
          bottom: [denominator, 100],
        };
      }
      let hpNote: string | undefined =
        enhanced.length && boost ? '強化玉と効果コンボの計算順未確認' : undefined;
      if (hp) {
        const reductions = matching.filter(
          (o) => orbType(character, o)?.orb_type_code === 'damage_resist' || enhanced.includes(o),
        );
        if (new Set(reductions.map((o) => o.orb_type_id)).size !== reductions.length)
          hpNote = '同種軽減玉の重複計算未確認';
        for (const o of reductions) {
          hp.top.push(100);
          hp.bottom.push(100 - orbNumber(o, 'damage_reduction_percent'));
        }
      }
      if (attack !== undefined) {
        const note = multiplierAdd && boost ? '強化玉と効果コンボの計算順未確認' : undefined;
        // 打撃ごとの攻撃力が未提供なので、特定の一撃のみの効果を総攻撃力へ掛けない。
        let value =
          stats.attackPower === null || attack === null || trait.attackOrder !== null || !!note
            ? null
            : floorProduct([stats.attackPower, ...attack.top], attack.bottom);
        const add = matching
          .filter((o) => orbType(character, o)?.orb_type_code === 'attack_up')
          .reduce((sum, o) => sum + orbNumber(o, 'base_attack_add_percent'), 0);
        if (value !== null && add && form.attack_power !== null)
          value += floorProduct([form.attack_power, add], [100]);
        result.attack.push({ label, value, imageKey: trait.imageKey, note });
        result.dps.push({
          imageKey: trait.imageKey,
          label,
          note,
          value: dps === null ? null : calculateSimpleDps(value, frequency),
        });
      }
      if (hp !== undefined)
        result.hp.push({
          imageKey: trait.imageKey,
          label: label + '・実質体力',
          note: hpNote,
          value:
            stats.hp === null || !!hpNote || hp.bottom.some((value) => value <= 0)
              ? null
              : floorProduct([stats.hp, ...hp.top], hp.bottom),
        });
    }
  }
  // 効果を持たないキャラクターも対象属性ごとの通常ダメージ・実質体力を表示する。
  for (const targetId of new Set(orbs.map((o) => o.effect_target_id))) {
    const matching = orbs.filter((o) => o.effect_target_id === targetId);
    const target =
      targetId === null
        ? '全属性'
        : (character.effect_target_master?.find((t) => t.effect_target_id === targetId)
            ?.effect_target_name ?? `属性${targetId}`);
    const damageOrbs = matching.filter((o) => orbType(character, o)?.orb_type_code === 'attack_up');
    if (damageOrbs.length) {
      const add = damageOrbs.reduce((sum, o) => sum + orbNumber(o, 'base_attack_add_percent'), 0);
      const value =
        stats.attackPower === null || form.attack_power === null
          ? null
          : stats.attackPower + floorProduct([form.attack_power, add], [100]);
      const label = `本能玉（${target}）通常ダメージ`;
      result.attack.push({ imageKey: null, label, value });
      result.dps.push({
        imageKey: null,
        label,
        value: dps === null ? null : calculateSimpleDps(value, frequency),
      });
    }
    const resist = matching.filter((o) => orbType(character, o)?.orb_type_code === 'damage_resist');
    if (resist.length) {
      const bottom = resist.map((o) => 100 - orbNumber(o, 'damage_reduction_percent'));
      result.hp.push({
        imageKey: null,
        label: `本能玉（${target}）実質体力`,
        note: resist.length > 1 ? '同種軽減玉の重複計算未確認' : undefined,
        value:
          stats.hp === null || resist.length > 1 || bottom.some((v) => v <= 0)
            ? null
            : floorProduct([stats.hp, ...resist.map(() => 100)], bottom),
      });
    }
  }
  return result;
}
