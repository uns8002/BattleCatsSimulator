import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { CharacterOrbs } from '../../src/features/characters/components/CharacterOrbs';
import fixture from '../../src/features/characters/fixtures/kasajizou_character_detail_display_v3.json';
import master from './orbMaster.fixture.json';
import type { CharacterDetailDto } from '../../src/features/characters/api/characterDto';
const character = {
  ...fixture,
  orb_types: master.orb_types,
  orbs: master.orbs,
} as unknown as CharacterDetailDto;
const render = (c: CharacterDetailDto, level = 1, form = c.forms.at(-1)!, selected = {}) =>
  renderToStaticMarkup(
    <CharacterOrbs
      character={c}
      form={form}
      settings={{ level, talents: {}, orbs: selected }}
      onChange={() => {}}
    />,
  );
it('hides without talents and respects explicit zero', () => {
  expect(render({ ...character, talents: null })).toBe('');
  expect(render({ ...character, orb_slots: 0 })).toBe('');
});
it('shows normal and ultra slots even with all talents at zero', () => {
  expect(render(character).match(/class="talent-row orb-slot"/g)).toHaveLength(1);
  expect(render({ ...character, orb_slots: 2 }).match(/class="talent-row orb-slot"/g)).toHaveLength(
    2,
  );
});
it('locks at 59, unlocks at total 60, shows null-image fallback and preserves selection on first form', () => {
  const c = { ...character, orb_slots: 2 };
  const chosen = { '138:orb:1': master.orbs[0].orb_id };
  expect(render(c, 59, c.forms.at(-1), chosen)).toContain('Lv60で解放');
  const unlocked = render(c, 60, c.forms.at(-1), chosen);
  expect(unlocked).not.toContain('Lv60で解放');
  expect(unlocked).toContain('ダメージアップ');
  expect(unlocked).toContain('画像未提供');
  expect(render(c, 60, c.forms[0], chosen)).toContain('第3形態以降で適用');
});
