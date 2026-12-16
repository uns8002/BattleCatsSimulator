import { expect, it } from 'vitest';
import { comboMemberCount, comboBonuses } from '../../src/features/settings/model/comboSettings';
import type { FormComboDto } from '../../src/features/characters/api/characterDto';
const combo = (ids: number[], name = 'キャラクターの攻撃力'): FormComboDto => ({
  form_combo_id: 1,
  form_combo_name: 'コンボ',
  combo_id: 1,
  combo_name: name,
  combo_short_name: null,
  effect_size: '001',
  parameter_values: { unit: 'percent', small: 10 },
  members: ids.map((id) => ({
    slot_number: id,
    character_id: id,
    form_id: id,
    form_name: 'ネコ',
    image_url: null,
  })),
});
it('共通キャラクターは1枠として数え、追加による5体超過を判定する', () => {
  const selected = [combo([1, 2, 3]), combo([3, 4, 5])];
  expect(comboMemberCount(selected)).toBe(5);
  expect(comboMemberCount([...selected, combo([6])])).toBe(6);
  expect(comboMemberCount([])).toBe(0);
});
it('攻撃力・体力は効果別に加算し、他の効果と混同しない', () => {
  expect(
    comboBonuses([
      combo([1]),
      combo([2]),
      combo([3], 'キャラクターの体力'),
      combo([4], 'にゃんこ砲攻撃力'),
    ]),
  ).toEqual({ hp: 10, attackPower: 20 });
});

import {
  comboStatStatus,
  rangerCharacterIds,
} from '../../src/features/settings/model/comboSettings';
import { statValues } from '../../src/features/characters/model/characterDisplay';
import { normalizeTreasureSettings } from '../../src/features/settings/model/treasureSettings';
import fixture from '../../src/features/characters/fixtures/kasajizou_character_detail_display_v3.json';
import type { CharacterFormDto } from '../../src/features/characters/api/characterDto';
const effect = (name: string, unit: string, value: number): FormComboDto => ({
  ...combo([1], name),
  parameter_values: { unit, small: value },
});
const movement = effect('キャラクターの移動速度', 'percent', 10);
const research = effect('研究力', 'frame', -26);
const rangerSpeed = effect('移動速度（にゃんこレンジャーのみ）', 'percent', 30);
const rangerResearch = effect('キャラクター再生産速度（にゃんこレンジャーのみ）', 'frame', -132);
const rangerCost = effect('生産コスト割引（にゃんこレンジャーのみ）', 'percent', -20);
const form = {
  ...fixture.forms[0],
  movement_speed: 19,
  respawn_frames: 600,
  production_cost: 750,
} as CharacterFormDto;
const treasures = normalizeTreasureSettings(null);

it('移動速度の率を合算し一度だけ丸め、研究力は割合ではなくFで短縮する', () => {
  const values = statValues(
    form,
    1,
    true,
    {},
    [],
    treasures,
    comboBonuses([movement, movement, research, research]),
  );
  expect(values[5]).toBe('22');
  expect(values[9]).toBe('278F (9.27秒)'); // 600 - 宝90 - 研究180 - コンボ52
  expect(values[10]).toBe('750円');
});
it.each([...rangerCharacterIds])('レンジャーNo.%sに専用補正を適用する', (id) => {
  const bonuses = comboBonuses([movement, research, rangerSpeed, rangerResearch, rangerCost], id);
  const values = statValues(form, 1, true, {}, [], treasures, bonuses);
  expect(values[5]).toBe('26');
  expect(values[9]).toBe('172F (5.73秒)');
  expect(values[10]).toBe('600円');
});
it.each([138, 526, undefined])('対象外No.%sには通常コンボのみ反映する', (id) => {
  expect(comboBonuses([movement, research, rangerSpeed, rangerResearch, rangerCost], id)).toEqual(
    comboBonuses([movement, research]),
  );
  expect(comboStatStatus(rangerSpeed, id)).toBe('対象外');
});
it('再生産は60Fを下限とし、未提供値を数値で埋めない', () => {
  const bonuses = comboBonuses([rangerResearch, rangerSpeed, rangerCost], 832);
  expect(statValues({ ...form, respawn_frames: 100 }, 1, true, {}, [], treasures, bonuses)[9]).toBe(
    '60F (2.00秒)',
  );
  const values = statValues(
    { ...form, respawn_frames: null, movement_speed: null, production_cost: null },
    1,
    true,
    {},
    [],
    treasures,
    bonuses,
  );
  expect([values[5], values[9], values[10]]).toEqual(['未提供', '未提供', '未提供']);
});
it('お宝なしでも研究力の固定短縮と移動速度を適用し、解除で元に戻す', () => {
  const values = statValues(form, 1, true, {}, [], undefined, comboBonuses([movement, research]));
  expect(values[5]).toBe('20');
  expect(values[9]).toBe('574F (19.13秒)');
  expect(statValues(form, 1, true, {}, [], undefined, comboBonuses([]))[5]).toBe('19');
});
it('不正な単位・値および特殊能力を基本ステータスへ混入させない', () => {
  expect(
    comboBonuses([
      effect('研究力', 'percent', -26),
      effect('研究力', 'frame', -1.5),
      effect('キャラクターの移動速度', 'percent', NaN),
      effect('「超ダメージ」効果', 'percent', 20),
    ]),
  ).toEqual({ hp: 0, attackPower: 0 });
});
