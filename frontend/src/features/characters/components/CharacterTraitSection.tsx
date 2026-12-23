import { useId, useState } from 'react';
import type { JsonValue } from '../api/characterDto';
import { effectValueLabels, surgeRangeLabel } from '../model/talentEffectDescription';
import { framesLabel } from '../model/state';
import { IconBadge } from '../../../shared/ui/IconBadge';

const additionalLabels: Record<string, string> = {
  damage_multiplier_percent: '与ダメージ倍率',
  received_damage_multiplier_percent: '被ダメージ倍率',
  surge_level: '烈波レベル',
  surge_start: '烈波開始位置',
  surge_end: '烈波終了位置',
  duration_frames: '効果時間',
  damage_reduction_percent: 'ダメージ軽減率',
  attack_range_min: '範囲開始',
  attack_range_max: '範囲終了',
};

function parameterDescription(parameters: JsonValue): string {
  if (parameters === null) return '';
  if (typeof parameters !== 'object' || Array.isArray(parameters)) return '';
  const values = Object.entries(parameters)
    .filter(([key]) => !['action', 'target_override', 'schema_version'].includes(key))
    .map(([key, value]) => {
      for (const [startKey, endKey] of [
        ['surge_start_range', 'surge_end_range'],
        ['mini_surge_start_range', 'mini_surge_end_range'],
        ['attack_range_min', 'attack_range_max'],
      ]) {
        const start = parameters[startKey];
        const end = parameters[endKey];
        if (
          typeof start === 'number' &&
          Number.isFinite(start) &&
          typeof end === 'number' &&
          Number.isFinite(end)
        ) {
          if (key === startKey) return surgeRangeLabel(start, end);
          if (key === endKey) return '';
        }
      }
      if (typeof value === 'number' && Number.isFinite(value)) {
        if (effectValueLabels[key]) return effectValueLabels[key](value);
        const formatted = key.endsWith('_frames')
          ? framesLabel(value)
          : `${value}${key.endsWith('_percent') ? '%' : ''}`;
        return `${additionalLabels[key] ?? key} ${formatted}`;
      }
      return `${additionalLabels[key] ?? key}：${value === null ? '未提供' : typeof value === 'object' ? JSON.stringify(value) : String(value)}`;
    });
  return values.filter(Boolean).join(' / ');
}

export function CharacterTraitSection({
  title,
  entries,
}: {
  title: string;
  entries:
    | {
        id: number;
        name: string;
        imageKey: string | null;
        parameters: JsonValue;
        attackOrder?: number | null;
      }[]
    | null;
}) {
  const [expanded, setExpanded] = useState(false);
  const contentId = useId();
  return (
    <section className="card">
      <div className="section-heading">
        <h2>{title}</h2>
        <button
          type="button"
          className="trait-toggle"
          aria-expanded={expanded}
          aria-controls={contentId}
          aria-label={`${title}の詳細を${expanded ? '閉じる' : '開く'}`}
          onClick={() => setExpanded(!expanded)}
        >
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path
              d={expanded ? 'M2 10L8 4L14 10' : 'M2 6L8 12L14 6'}
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>
      </div>
      <div id={contentId} className={expanded ? undefined : 'badges'}>
        {entries?.length ? (
          entries.map((entry) => {
            const description = [
              entry.attackOrder != null ? `${entry.attackOrder}撃目` : '',
              parameterDescription(entry.parameters),
            ]
              .filter(Boolean)
              .join(' / ');
            return expanded ? (
              <div className="talent-row" key={entry.id}>
                <div className="section-heading talent-heading">
                  <h3>
                    <IconBadge imageKey={entry.imageKey} label={entry.name} />
                  </h3>
                </div>
                {description && <div className="talent">{description}</div>}
              </div>
            ) : (
              <IconBadge
                key={entry.id}
                imageKey={entry.imageKey}
                label={entry.name}
                showLabel={false}
              />
            );
          })
        ) : (
          <span className="muted">{entries === null ? '未提供' : '登録なし'}</span>
        )}
      </div>
    </section>
  );
}
