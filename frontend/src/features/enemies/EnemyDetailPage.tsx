import { InlineAd } from '../../shared/ads/InlineAd';
import { useCallback, useRef } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { AssetImage } from '../../shared/ui/AssetImage';
import { IconBadge } from '../../shared/ui/IconBadge';
import { getEnemy, statLabels, type EnemyTrait, type EnemyStats } from './api';
import { useEnemyResource } from './useEnemyResource';
import './enemies.css';

function EnemyTraits({ title, entries }: { title: string; entries: EnemyTrait[] | null }) {
  return (
    <section className="card">
      <h2>{title}</h2>
      {entries === null ? (
        <p className="muted">{title}情報は未提供です。</p>
      ) : entries.length === 0 ? (
        <p className="muted">登録なし</p>
      ) : (
        <div className="badges">
          {entries.map((entry) => (
            <div key={entry.id}>
              <IconBadge imageKey={entry.image_url} label={entry.name} />
              {entry.description && <p>{entry.description}</p>}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
function EnemyStatsCard({ stats }: { stats: EnemyStats }) {
  return (
    <section className="card character-stats">
      <h2>ステータス</h2>
      <p className="muted enemy-stat-note">
        強さ倍率100%の基本値です。撃破金額は会計力・お宝の補正前です。
      </p>
      <div className="stats-grid">
        {(Object.keys(statLabels) as (keyof EnemyStats)[]).map((key) => {
          const value = stats[key];
          return (
            <div className="stat" key={key}>
              <span>{statLabels[key]}</span>
              <strong>
                {value === null
                  ? '未提供'
                  : key.endsWith('_frames')
                    ? `${value}F（${(value / 30).toFixed(2)}秒）`
                    : value.toLocaleString('ja-JP')}
              </strong>
            </div>
          );
        })}
      </div>
    </section>
  );
}
function EnemyDetail({ enemyId }: { enemyId: number }) {
  const load = useCallback((signal: AbortSignal) => getEnemy(enemyId, signal), [enemyId]);
  const { data: enemy, loading, error, retry } = useEnemyResource(load);
  const dialog = useRef<HTMLDialogElement>(null);
  const { state } = useLocation();
  const search =
    typeof state?.listSearch === 'string' ? new URLSearchParams(state.listSearch).toString() : '';
  const back = '/enemies' + (search ? `?${search}` : '');
  return (
    <div className="character-detail enemy-detail">
      <nav className="breadcrumbs" aria-label="パンくずリスト">
        <Link to="/">ホーム</Link>
        <span aria-hidden="true">›</span>
        <Link to={back}>敵キャラ一覧</Link>
        {enemy && (
          <>
            <span aria-hidden="true">›</span>
            <span aria-current="page">{enemy.enemy_name}</span>
          </>
        )}
      </nav>
      <InlineAd ready={!loading && !error && !!enemy} error={!!error} />
      {loading ? (
        <p role="status">敵キャラ情報を読み込み中です。</p>
      ) : error || !enemy ? (
        <div role="alert">
          <p>{error ?? '敵キャラ情報がありません。'}</p>
          <button onClick={retry}>再読み込み</button>
        </div>
      ) : (
        <>
          <section className="card character-basic">
            <div className="identity">
              <div className="portrait">
                <AssetImage imageKey={enemy.image_url} name={enemy.enemy_name} />
              </div>
              <div className="identity-text">
                <p>
                  No.{enemy.enemy_id} ・{' '}
                  {enemy.game_version_name
                    ? `初登場 Ver.${enemy.game_version_name}`
                    : '初登場バージョン未提供'}
                </p>
                <h1>{enemy.enemy_name}</h1>
                {enemy.enemy_short_name && <p>略称：{enemy.enemy_short_name}</p>}
              </div>
              <button className="description-button" onClick={() => dialog.current?.showModal()}>
                📖 解説
              </button>
            </div>
          </section>
          <EnemyStatsCard stats={enemy.stats} />
          <EnemyTraits title="属性" entries={enemy.attributes} />
          <EnemyTraits title="能力" entries={enemy.abilities} />
          <dialog
            ref={dialog}
            aria-labelledby="enemy-description-title"
            onClick={(event) => {
              if (event.target === event.currentTarget) dialog.current?.close();
            }}
          >
            <h2 id="enemy-description-title">{enemy.enemy_name}</h2>
            <p className="description-text">{enemy.description_body || '解説は未提供です。'}</p>
            <button autoFocus onClick={() => dialog.current?.close()}>
              閉じる
            </button>
          </dialog>
        </>
      )}
    </div>
  );
}
export function EnemyDetailPage() {
  const { enemyId = '' } = useParams();
  const id = Number(enemyId);
  if (!/^[0-9]+$/.test(enemyId) || !Number.isSafeInteger(id) || id < 1 || id > 2147483647)
    return (
      <section className="card standalone">
        <p role="alert">敵キャラIDが不正です。</p>
        <Link to="/enemies">敵キャラ一覧へ</Link>
      </section>
    );
  return <EnemyDetail key={id} enemyId={id} />;
}
