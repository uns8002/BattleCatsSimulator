import { describe, expect, it } from 'vitest';
import { isEnemyDetail, isEnemyListItem } from '../../src/features/enemies/api';
import { resolveImageUrl } from '../../src/shared/images/imageUrl';

const item = {
  enemy_id: 1,
  enemy_name: 'わんこ',
  enemy_short_name: null,
  image_url: 'enemies/en_md_1.png',
};
const detail = {
  ...item,
  description_body: null,
  game_version_name: null,
  attributes: null,
  abilities: null,
  stats: {
    hp: 90,
    attack_power: 8,
    knockbacks: 3,
    movement_speed: 5,
    attack_frequency_frames: 47,
    attack_startup_frames: 8,
    attack_range: 110,
    drop_money: 0,
  },
};
describe('enemy API contract', () => {
  it('accepts unknown extensions and preserves zero', () => {
    expect(isEnemyListItem(item)).toBe(true);
    expect(isEnemyDetail(detail)).toBe(true);
    expect(isEnemyDetail({ ...detail, attributes: [], abilities: [] })).toBe(true);
  });
  it('rejects malformed or omitted fields', () => {
    expect(isEnemyDetail({ ...detail, stats: { ...detail.stats, hp: '90' } })).toBe(false);
    expect(isEnemyDetail({ ...detail, stats: { ...detail.stats, hp: NaN } })).toBe(false);
    expect(isEnemyDetail({ ...detail, attributes: undefined })).toBe(false);
    expect(isEnemyListItem({ ...item, enemy_id: 0 })).toBe(false);
  });
  it('only permits enemy PNG storage keys', () => {
    expect(resolveImageUrl(item.image_url)).toBe('/images/enemies/en_md_1.png');
    expect(resolveImageUrl('enemies/../private.png')).toBeNull();
    expect(resolveImageUrl('https://example.com/enemies/en_md_1.png')).toBeNull();
  });
});
