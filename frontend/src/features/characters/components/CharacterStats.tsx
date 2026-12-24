import { AssetImage } from '../../../shared/ui/AssetImage';
import { orbConditionalEffects } from '../model/orbConditionalEffects';
import { conditionalStats } from '../model/conditionalStats';
import { useComboSettings } from '../../settings/state/ComboSettingsProvider';
import { comboBonuses, comboStatStatus } from '../../settings/model/comboSettings';
import { comboEffectValue } from '../model/comboEffectValue';
import type { CharacterDetailDto, CharacterFormDto as Form, OrbDto } from '../api/characterDto';
import { statValues, talentEntries } from '../model/characterDisplay';
import { statLabels } from './statLabels';

const statDisplayOrder = [1, 0, ...statLabels.slice(2).map((_, index) => index + 2)];
import { useTreasureSettings } from '../../settings/state/TreasureSettingsProvider';
export function CharacterStats({
  form,
  character,
  level,
  talentLevels,
  orbs = [],
}: {
  form: Form;
  character: CharacterDetailDto;
  level: number;
  talentLevels: Record<string, number>;
  orbs?: OrbDto[];
}) {
  const { settings: treasures } = useTreasureSettings();
  const { selected } = useComboSettings();
  const values = statValues(
    form,
    level,
    undefined,
    talentLevels,
    talentEntries(character),
    treasures,
    comboBonuses(selected, character.character_id),
  );
  const conditional = conditionalStats(
    form,
    character,
    level,
    talentLevels,
    treasures,
    selected,
    orbs,
  );
  const orbEffects = orbConditionalEffects(
    character,
    form,
    level,
    talentLevels,
    treasures,
    selected,
    orbs,
  );
  const extraValues = {
    0: conditional.hp,
    1: conditional.attack,
    2: values[2] === '-' ? [] : conditional.dps,
  };
  return (
    <section className="card character-stats">
      <h2>ステータス</h2>
      {selected.length > 0 && (
        <div className="applied-combos">
          <strong>選択中のにゃんコンボ</strong>
          <ul>
            {selected.map((combo) => (
              <li key={combo.form_combo_id}>
                {combo.form_combo_name}：{combo.combo_name} {comboEffectValue(combo)}
                {comboStatStatus(combo, character.character_id) !== 'ステータス反映' &&
                  ![
                    '「超ダメージ」効果',
                    '「めっぽう強い」効果',
                    '「打たれ強い」効果',
                    '「攻撃力上昇」効果',
                  ].includes(combo.combo_name) && (
                    <small>（{comboStatStatus(combo, character.character_id)}）</small>
                  )}
              </li>
            ))}
          </ul>
        </div>
      )}
      {orbEffects.length > 0 && (
        <div className="applied-combos orb-effect-summary">
          <strong>本能玉の効果・条件付きの値</strong>
          <p>各効果が単独で発動した場合の値です。</p>
          <ul>
            {orbEffects.map((text, index) => (
              <li key={index}>{text}</li>
            ))}
          </ul>
        </div>
      )}
      <div className="stats-grid">
        {statDisplayOrder.map((i) =>
          statLabels[i] === '攻撃範囲' ? null : (
            <div className="stat" key={statLabels[i]} data-testid={'stat-' + i}>
              <span>{statLabels[i]}</span>
              <div className="stat-value-line">
                <strong className={values[i].startsWith('未') ? 'unconfirmed' : ''}>
                  {values[i]}
                </strong>
                {i in extraValues && extraValues[i as keyof typeof extraValues].length > 0 && (
                  <span className="conditional-stat-values">
                    (
                    {extraValues[i as keyof typeof extraValues].map((entry, index) => (
                      <span key={`${entry.label}:${index}`}>
                        {index > 0 && ', '}
                        <span
                          className={`conditional-stat-entry${entry.note ? ' conditional-stat-unconfirmed' : ''}`}
                          title={entry.label}
                          aria-label={`${entry.label}：${entry.value === null ? (entry.note ?? '未提供') : entry.value.toLocaleString('ja-JP')}`}
                        >
                          {entry.imageKey && (
                            <span className="conditional-stat-icon" aria-hidden="true">
                              <AssetImage imageKey={entry.imageKey} name={entry.label} />
                            </span>
                          )}
                          {entry.value === null
                            ? (entry.note ?? '未提供')
                            : entry.value.toLocaleString('ja-JP')}
                        </span>
                      </span>
                    ))}
                    )
                  </span>
                )}
              </div>
              {i === 2 && values[i] === '未対応' && (
                <small>攻撃内訳未提供・単純計算対象外、または計算値不足</small>
              )}
            </div>
          ),
        )}
      </div>
    </section>
  );
}
