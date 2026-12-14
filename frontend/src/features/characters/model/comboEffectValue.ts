import type { FormComboDto } from '../api/characterDto';

const sizeKeys = { '001': 'small', '002': 'medium', '003': 'large' } as const;
const units: Record<string, string> = {
  percent: '%',
  percent_point: '%',
  gauge: '目盛り',
  money: '円',
  level: 'Lv',
  frame: 'F',
};

export function comboEffectValue(
  combo: Pick<FormComboDto, 'effect_size' | 'parameter_values'>,
): string {
  const parameters = combo.parameter_values;
  if (!parameters || typeof parameters !== 'object' || Array.isArray(parameters))
    return '増減値未提供';
  const value = parameters[sizeKeys[combo.effect_size]];
  const unit = parameters.unit;
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    typeof unit !== 'string' ||
    !Object.hasOwn(units, unit)
  ) {
    return '増減値未提供';
  }
  return `${value < 0 ? '−' : '+'}${Math.abs(value)}${units[unit]}`;
}
