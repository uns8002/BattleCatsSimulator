import { useEffect, useId, useState } from 'react';
import type { FormComboDto } from '../../characters/api/characterDto';
import { AssetImage } from '../../../shared/ui/AssetImage';
import { comboEffectValue } from '../../characters/model/comboEffectValue';
import { comboMemberCount } from '../model/comboSettings';
import { useComboSettings } from '../state/ComboSettingsProvider';
const sizes = { '001': '小', '002': '中', '003': '大', '004': '究極', '005': '付与' };
export function ComboSettingsFields() {
  const { selected, setSelected } = useComboSettings();
  const contentId = useId();
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set());
  const [combos, setCombos] = useState<FormComboDto[]>([]);
  const [status, setStatus] = useState('読み込み中です。');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setStatus('読み込み中です。');
    fetch('/api/combos', { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const data = await response.json();
        if (!Array.isArray(data)) throw new Error();
        if (!controller.signal.aborted) {
          setCombos(data);
          setStatus(data.length ? '' : '登録されたコンボはありません。');
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setStatus('にゃんコンボを取得できませんでした。');
      });
    return () => controller.abort();
  }, [attempt]);
  const groups = new Map<string, FormComboDto[]>();
  for (const combo of combos)
    groups.set(combo.combo_name, [...(groups.get(combo.combo_name) ?? []), combo]);
  return (
    <div className="combo-settings">
      <p className="muted">
        コンボに必要なキャラクターを合計5体まで選択できます。同じキャラクターは1体として数えます。
      </p>
      <div className="section-heading combo-selection-count">
        <strong aria-live="polite">選択中 {comboMemberCount(selected)} / 5体</strong>
        <button disabled={!selected.length} onClick={() => setSelected([])}>
          すべて解除
        </button>
      </div>
      <p className="muted">
        攻撃力・体力・移動速度・再生産時間・生産コストに反映します。専用コンボは対象キャラクターにのみ適用します。超ダメージ・めっぽう強い・打たれ強い・攻撃力上昇は能力所持時の括弧内の数値に反映します。その他の効果は選択内容として表示します。
      </p>
      {status && <p role="status">{status}</p>}
      {status.includes('取得できません') && (
        <button onClick={() => setAttempt(attempt + 1)}>再読み込み</button>
      )}
      {[...groups].map(([name, items], index) => (
        <section key={name}>
          <div className="section-heading">
            <h3>{name}</h3>
            <button
              type="button"
              className="trait-toggle"
              aria-expanded={expandedGroups.has(name)}
              aria-controls={`${contentId}-${index}`}
              aria-label={`${name}の詳細を${expandedGroups.has(name) ? '閉じる' : '開く'}`}
              onClick={() =>
                setExpandedGroups((current) => {
                  const next = new Set(current);
                  if (next.has(name)) next.delete(name);
                  else next.add(name);
                  return next;
                })
              }
            >
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <path
                  d={expandedGroups.has(name) ? 'M2 10L8 4L14 10' : 'M2 6L8 12L14 6'}
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
          </div>
          <div id={`${contentId}-${index}`} hidden={!expandedGroups.has(name)}>
            <ul className="combo-list">
              {items.map((combo) => {
                const checked = selected.some((c) => c.form_combo_id === combo.form_combo_id);
                const full = !checked && comboMemberCount([...selected, combo]) > 5;
                return (
                  <li className="combo-row" key={combo.form_combo_id}>
                    <label className={'combo-option' + (full ? ' combo-option-disabled' : '')}>
                      <div>
                        <div className="combo-heading">
                          <strong className="combo-name">{combo.form_combo_name}</strong>
                        </div>
                        <div className="combo-effect">
                          {combo.combo_name}【{sizes[combo.effect_size]}】 {comboEffectValue(combo)}
                        </div>
                        <div className="combo-form-images">
                          {combo.members.map((member) => (
                            <span
                              className="combo-form-image"
                              key={member.slot_number}
                              title={member.form_name}
                            >
                              <AssetImage
                                imageKey={member.image_url}
                                name={member.form_name}
                                loading="lazy"
                              />
                            </span>
                          ))}
                        </div>
                        {full && <small>選択すると5体を超えます</small>}
                      </div>
                      <input
                        type="checkbox"
                        aria-label={combo.form_combo_name}
                        checked={checked}
                        disabled={full}
                        onChange={() =>
                          setSelected(
                            checked
                              ? selected.filter((c) => c.form_combo_id !== combo.form_combo_id)
                              : [...selected, combo],
                          )
                        }
                      />
                    </label>
                  </li>
                );
              })}
            </ul>
          </div>
        </section>
      ))}
    </div>
  );
}
