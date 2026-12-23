import type { TalentDto } from '../api/characterDto';

type Stat = 'hp' | 'attackPower';
export type TalentModifiers = Record<Stat, number>;

// 分岐はパラメータ種類のみ。ID・名称・NP費用には依存しない。
const parameterStats: Record<string, Stat> = {
  attack_buff_percent: 'attackPower',
  defense_buff_percent: 'hp',
};

export function parseTalentModifiers(talent: TalentDto, selectedLevel: number) {
  const percentages: TalentModifiers = { hp: 0, attackPower: 0 };
  let attackIntervalReductionPercent = 0;
  let productionCostReduction = 0;
  let movementSpeedIncrease = 0;
  let respawnReductionFrames = 0;
  const unsupportedParameters: string[] = [];
  const invalidParameters: string[] = [];
  const level = Math.min(
    talent.max_level ?? 0,
    Math.max(0, Number.isFinite(selectedLevel) ? Math.trunc(selectedLevel) : 0),
  );
  const parameters = talent.parameter_values;
  if (!parameters || typeof parameters !== 'object' || Array.isArray(parameters)) {
    return {
      percentages,
      attackIntervalReductionPercent,
      productionCostReduction,
      movementSpeedIncrease,
      respawnReductionFrames,
      unsupportedParameters,
      invalidParameters,
    };
  }
  for (const [key, value] of Object.entries(parameters)) {
    if (key === 'action' || key === 'target_override') continue; // 解放情報のみでは補正しない。
    if (
      key !== 'recover_speed_reduction_frames' &&
      key !== 'move_speed_increase' &&
      key !== 'cost_down' &&
      key !== 'attack_interval_reduction_percent' &&
      !Object.hasOwn(parameterStats, key)
    ) {
      unsupportedParameters.push(key);
      continue;
    }
    if (
      !value ||
      typeof value !== 'object' ||
      Array.isArray(value) ||
      typeof value.base !== 'number' ||
      !Number.isFinite(value.base) ||
      typeof value.step !== 'number' ||
      !Number.isFinite(value.step)
    ) {
      invalidParameters.push(key);
      continue;
    }
    const rate = value.base + value.step * level;
    if (!Number.isFinite(rate)) {
      invalidParameters.push(key);
      continue;
    }
    // Lv0は未解放。baseが0以外でも補正を適用しない。
    if (key === 'recover_speed_reduction_frames') {
      if (!Number.isSafeInteger(rate) || rate < 0) invalidParameters.push(key);
      else if (level > 0) respawnReductionFrames += rate;
    } else if (key === 'move_speed_increase') {
      if (!Number.isSafeInteger(rate) || rate < 0) invalidParameters.push(key);
      else if (level > 0) movementSpeedIncrease += rate;
    } else if (key === 'cost_down') {
      if (!Number.isSafeInteger(rate) || rate < 0) invalidParameters.push(key);
      else if (level > 0) productionCostReduction += rate;
    } else if (key === 'attack_interval_reduction_percent') {
      if (!Number.isInteger(rate) || rate < 0 || rate > 100) invalidParameters.push(key);
      else if (level > 0) attackIntervalReductionPercent += rate;
    } else if (level > 0) percentages[parameterStats[key]] += rate;
  }
  return {
    percentages,
    attackIntervalReductionPercent,
    productionCostReduction,
    movementSpeedIncrease,
    respawnReductionFrames,
    unsupportedParameters,
    invalidParameters,
  };
}

export function applyTalentModifiers(
  base: { hp: number | null; attackPower: number | null },
  modifiers: TalentModifiers[],
) {
  // 同じステータスへの補正率は加算してから一度だけ乗算する暫定仕様。
  // 中間値は丸めない。DPSの整数化はDPS計算関数の責務とする。
  const totals = modifiers.reduce<TalentModifiers>(
    (sum, item) => ({ hp: sum.hp + item.hp, attackPower: sum.attackPower + item.attackPower }),
    { hp: 0, attackPower: 0 },
  );
  return {
    hp: base.hp === null ? null : base.hp * (1 + totals.hp / 100),
    attackPower:
      base.attackPower === null ? null : base.attackPower * (1 + totals.attackPower / 100),
  };
}

// 攻撃発生後の間隔に短縮率を適用し、短縮フレーム数を四捨五入する。
export function applyAttackFrequencyReduction(
  frequency: number | null,
  startup: number | null,
  reduction: number,
): number | null {
  if (reduction === 0) return frequency;
  if (
    frequency === null ||
    startup === null ||
    !Number.isInteger(frequency) ||
    !Number.isInteger(startup) ||
    !Number.isInteger(reduction) ||
    startup < 0 ||
    reduction < 0 ||
    frequency <= 0 ||
    reduction > 100 ||
    frequency < startup
  )
    return null;
  return frequency - Math.floor(((frequency - startup) * reduction) / 100 + 0.5);
}

// cost_downは換算済みの減少額（円）。ここでは1.5倍しない。
export function applyProductionCostReduction(
  cost: number | null,
  reduction: number,
): number | null {
  if (
    cost === null ||
    !Number.isSafeInteger(cost) ||
    cost < 0 ||
    !Number.isSafeInteger(reduction) ||
    reduction < 0 ||
    reduction > cost
  )
    return null;
  return cost - reduction;
}

// 移動速度は割合ではなく、マスタの速度増加量を加算する。
export function applyMovementSpeedIncrease(speed: number | null, increase: number): number | null {
  if (
    speed === null ||
    !Number.isSafeInteger(speed) ||
    speed < 0 ||
    !Number.isSafeInteger(increase) ||
    increase < 0 ||
    !Number.isSafeInteger(speed + increase)
  )
    return null;
  return speed + increase;
}
