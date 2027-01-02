import { InlineAd } from '../../shared/ads/InlineAd';
import { Link, useSearchParams } from 'react-router-dom';
import { AssetImage } from '../../shared/ui/AssetImage';
import { getEnemies } from './api';
import { useEnemyResource } from './useEnemyResource';
import '../characters/pages/CharacterListPage.css';
import './enemies.css';

const normalize = (value: string) => value.normalize('NFKC').toLocaleLowerCase('ja').trim();
export function EnemyListPage() {
  const [params, setParams] = useSearchParams();
  const query = params.get('q') ?? '';
  const { data, loading, error, retry } = useEnemyResource(getEnemies);
  const filtered = (data ?? [])
    .filter((enemy) =>
      [enemy.enemy_name, enemy.enemy_short_name].some(
        (name) => name != null && normalize(name).includes(normalize(query)),
      ),
    )
    .sort((a, b) => a.enemy_id - b.enemy_id);
  return (
    <section className="character-list-page enemy-list-page" aria-labelledby="enemy-list-title">
      <h1 id="enemy-list-title">敵キャラ一覧</h1>
      <InlineAd ready={!loading && !error} error={!!error} />
      <div className="character-search">
        <svg
          width="22"
          height="22"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          aria-hidden="true"
        >
          <circle cx="10" cy="10" r="7" />
          <path d="m15 15 6 6" />
        </svg>
        <input
          type="search"
          aria-label="敵キャラ名・略称で検索"
          placeholder="敵キャラ名で検索…"
          value={query}
          onChange={(event) => {
            const next = new URLSearchParams(params);
            const value = event.target.value;
            if (value) next.set('q', value);
            else next.delete('q');
            setParams(next, { replace: true });
          }}
        />
      </div>
      {loading ? (
        <p role="status">読み込み中です。</p>
      ) : error ? (
        <div role="alert">
          <p>{error}</p>
          <button onClick={retry}>再読み込み</button>
        </div>
      ) : (
        <>
          <p className="muted enemy-count" role="status">
            {filtered.length}件 / 全{data?.length ?? 0}件
          </p>
          <ul className="character-list">
            {filtered.map((enemy) => (
              <li key={enemy.enemy_id}>
                <Link
                  className="character-list-card enemy-list-card"
                  to={`/enemies/${enemy.enemy_id}`}
                  state={{ listSearch: params.toString() }}
                  aria-label={`${enemy.enemy_name}の詳細`}
                >
                  <div className="character-list-card-heading">
                    <strong>No.{String(enemy.enemy_id).padStart(3, '0')}</strong>
                    {/* TODO: Replace "無属性" with dynamic attribute from API when attributes are registered */}
                    <span className="character-rarity">無属性</span>
                  </div>
                  <div className="character-list-forms">
                    {/* TODO: Grid positioning may be refactored when enemy layout differs from character layout */}
                    <span className="character-list-image" style={{ gridColumn: 1, gridRow: 1 }}>
                      <AssetImage
                        imageKey={enemy.image_url}
                        name={enemy.enemy_name}
                        fallbackText="画像未提供"
                        loading="lazy"
                      />
                    </span>
                    <span
                      className="character-list-short-name"
                      style={{ gridColumn: '1 / -1', gridRow: 2 }}
                    >
                      {/* TODO: Text and styling will change when enemy attributes are implemented */}
                      <strong title={enemy.enemy_name}>{enemy.enemy_name}</strong>
                      {enemy.enemy_short_name && (
                        <small title={enemy.enemy_short_name}>{enemy.enemy_short_name}</small>
                      )}
                    </span>
                  </div>
                  <span className="character-list-arrow" aria-hidden="true">
                    ›
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          {filtered.length === 0 && <p role="status">条件に一致する敵キャラはいません。</p>}
        </>
      )}
    </section>
  );
}
