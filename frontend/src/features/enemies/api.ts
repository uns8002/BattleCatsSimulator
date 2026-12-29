export interface EnemyListItem {
  enemy_id: number;
  enemy_name: string;
  enemy_short_name: string | null;
  image_url: string | null;
}
export const statLabels = {
  attack_power: '攻撃力',
  hp: '体力',
  knockbacks: 'KB数',
  movement_speed: '移動速度',
  attack_frequency_frames: '攻撃頻度',
  attack_startup_frames: '攻撃発生',
  attack_range: '射程',
  drop_money: '基本撃破金額',
} as const;
export type EnemyStats = Record<keyof typeof statLabels, number | null>;
export interface EnemyTrait {
  id: number;
  name: string;
  image_url: string | null;
  description: string | null;
}
export interface EnemyDetail extends EnemyListItem {
  stats: EnemyStats;
  description_body: string | null;
  game_version_name: string | null;
  attributes: EnemyTrait[] | null;
  abilities: EnemyTrait[] | null;
}
const object = (v: unknown): v is Record<string, unknown> =>
  v !== null && typeof v === 'object' && !Array.isArray(v);
const nullableText = (v: unknown) => v === null || typeof v === 'string';
const id = (v: unknown) => typeof v === 'number' && Number.isSafeInteger(v) && v > 0;
export const isEnemyListItem = (v: unknown): v is EnemyListItem =>
  object(v) &&
  id(v.enemy_id) &&
  typeof v.enemy_name === 'string' &&
  nullableText(v.enemy_short_name) &&
  nullableText(v.image_url);
const traits = (v: unknown) =>
  v === null ||
  (Array.isArray(v) &&
    v.every(
      (x) =>
        object(x) &&
        id(x.id) &&
        typeof x.name === 'string' &&
        nullableText(x.image_url) &&
        nullableText(x.description),
    ));
export function isEnemyDetail(v: unknown): v is EnemyDetail {
  if (!isEnemyListItem(v) || !object(v) || !object(v.stats)) return false;
  const stats = v.stats;
  return (
    Object.keys(statLabels).every(
      (k) =>
        stats[k] === null ||
        (typeof stats[k] === 'number' && Number.isSafeInteger(stats[k]) && stats[k] >= 0),
    ) &&
    nullableText(v.description_body) &&
    nullableText(v.game_version_name) &&
    traits(v.attributes) &&
    traits(v.abilities)
  );
}
export async function getEnemies(signal: AbortSignal): Promise<EnemyListItem[]> {
  const response = await fetch('/api/enemies', { signal });
  if (!response.ok) throw new Error('敵キャラ一覧を取得できませんでした。');
  const data: unknown = await response.json();
  if (!Array.isArray(data) || !data.every(isEnemyListItem))
    throw new Error('敵キャラ一覧の形式が不正です。');
  return data;
}
export async function getEnemy(enemyId: number, signal: AbortSignal): Promise<EnemyDetail> {
  const response = await fetch(`/api/enemies/${enemyId}`, { signal });
  if (response.status === 404) throw new Error('敵キャラが見つかりません。');
  if (!response.ok) throw new Error('敵キャラ詳細を取得できませんでした。');
  const data: unknown = await response.json();
  if (!isEnemyDetail(data) || data.enemy_id !== enemyId)
    throw new Error('敵キャラ詳細の形式が不正です。');
  return data;
}
