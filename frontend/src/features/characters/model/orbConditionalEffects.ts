import type {
  CharacterDetailDto,
  CharacterFormDto,
  FormComboDto,
  OrbDto,
} from '../api/characterDto';
import type { TreasureSettings } from '../../settings/model/treasureSettings';
import { comboBonuses } from '../../settings/model/comboSettings';
import { statNumbers, talentEntries } from './characterDisplay';
import {
  combinedAbilityOrbs,
  describeOrb,
  orbNumber,
  orbResistance,
  orbType,
  resistanceImmunities,
} from './orbs';
import { parameterRecord } from './effectiveTraits';
import { floorProduct } from './treasureModifiers';

// 生産・被弾・撃破・ステージをシミュレートしない画面なので、発動時の値として表示する。
export function orbConditionalEffects(
  character: CharacterDetailDto,
  form: CharacterFormDto,
  level: number,
  levels: Record<string, number>,
  treasures: TreasureSettings,
  combos: FormComboDto[],
  orbs: OrbDto[],
): string[] {
  const args = [
    form,
    level,
    undefined,
    levels,
    talentEntries(character),
    treasures,
    comboBonuses(combos, character.character_id),
  ] as const;
  const base = statNumbers(...args);
  const scaled = (value: number | null, percent: number) =>
    value === null ? '未提供' : floorProduct([value, percent], [100]).toLocaleString('ja-JP');
  return combinedAbilityOrbs(character, orbs).map((orb) => {
    const type = orbType(character, orb);
    const code = type?.orb_type_code;
    const p = (key: string) => orbNumber(orb, key);
    const interval = p('production_interval');
    const condition = interval ? `${interval}回の生産につき1体・` : '';
    const title = `${type?.orb_type_name ?? '本能玉'}：${condition}`;
    const key = Object.keys(parameterRecord(orb.parameter_values)).find(
      (k) => k in resistanceImmunities,
    );
    if (code?.startsWith('resist_') && key) {
      const total = orbResistance(character, form, levels, orb, key);
      return `${title}${total >= 100 ? '無効（耐性100%）' : `本能・能力込み ${total}%（残り${100 - total}%）`}`;
    }
    switch (code) {
      case 'legend_power_up':
      case 'true_legend_power_up': {
        const result = statNumbers(...args, [
          { hp: p('defense_buff_percent'), attackPower: p('attack_buff_percent') },
        ]);
        return `${title}対象ステージのみ 体力 ${result.stats.hp?.toLocaleString('ja-JP') ?? '未提供'} / 攻撃力 ${result.stats.attackPower?.toLocaleString('ja-JP') ?? '未提供'}`;
      }
      case 'kill_attack_up':
        return `${title}${p('required_kills')}体撃破後 攻撃力 ${scaled(base.stats.attackPower, 100 + p('kill_attack_increase_percent'))}`;
      case 'death_mini_surge':
        return `${title}死亡時 Lv${p('mini_surge_level')}小烈波 ダメージ ${scaled(base.stats.attackPower, p('damage_percent'))}`;
      case 'one_surge_counter':
        return `${title}烈波被弾時・最大${p('max_counter_count')}回 ダメージ ${scaled(base.stats.attackPower, p('damage_percent'))}`;
      case 'cashback':
        return `${title}死亡時返還 ${scaled(base.productionCost, p('cashback_percent'))}円`;
      case 'cost_down':
        return `${title}生産コスト ${p('cost_down_percent')}%割引（固定額減少ではありません。端数処理・コンボとの計算順未確認）`;
      case 'shortened_cooldown':
        return `${title}再生産の${p('shortened_cooldown_percent')}%完了から開始（固定F短縮ではありません。下限・端数処理未確認）`;
      case 'colossus_slayer':
        return `${title}超生命体への攻撃力 ${scaled(base.stats.attackPower, p('damage_multiplier_percent'))} / 被ダメージ ${p('received_damage_multiplier_percent')}%`;
      case 'cannon_charge':
        return `${title}死亡時、満充填量の${p('charge_percent')}%をチャージ`;
      case 'all_attack_dodge':
        return `${title}被弾時${p('activation_rate_percent')}%で${p('dodge_duration_frames')}F全攻撃無効`;
      case 'first_kill_money_up':
        return `${title}撃破時・最大${p('max_trigger_count')}回 獲得金額 +${p('money_increase_percent')}%`;
      default:
        return `${title}${describeOrb(type, orb)}（計算仕様未確認）`;
    }
  });
}
