import type { CharacterFormDto } from '../api/characterDto';

// 合計レベルに既存の成長式を適用する。キャラクター別の入力上限はAPIで解決する。
// 本能・お宝・コンボの補正はこの関数に含めない。
export function calculateBaseStats(form: CharacterFormDto, level: number) {
  const supported = Number.isSafeInteger(level) && level >= 1;
  const grow = (base: number | null) =>
    !supported || base === null ? null : (base * (level + 4)) / 5;
  const hp = grow(form.hp);
  const attackPower = grow(form.attack_power);
  return { hp, attackPower, supported };
}
