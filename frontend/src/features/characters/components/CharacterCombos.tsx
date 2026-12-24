import type { CharacterFormDto } from '../api/characterDto';
import { Link } from 'react-router-dom';
import { AssetImage } from '../../../shared/ui/AssetImage';
import { comboEffectValue } from '../model/comboEffectValue';

const sizeNames = { '001': '小', '002': '中', '003': '大', '004': '究極', '005': '付与' } as const;

export function CharacterCombos({ form }: { form: CharacterFormDto }) {
  if (!form.combos?.length) return null;

  return (
    <section className="card">
      <div className="section-heading">
        <h2>にゃんコンボ</h2>
        <span>全{form.combos.length}件</span>
      </div>
      <ul className="combo-list">
        {form.combos.map((combo) => (
          <li className="combo-row" key={combo.form_combo_id}>
            <div className="combo-heading">
              <strong className="combo-name">{combo.form_combo_name}</strong>
            </div>
            <div className="combo-effect">
              <span>
                {combo.combo_name}【{sizeNames[combo.effect_size]}】
              </span>{' '}
              <span className="combo-effect-value">{comboEffectValue(combo)}</span>
            </div>
            <div className="combo-form-images">
              {combo.members.map((member) => (
                <Link
                  to={`/characters/${member.character_id}`}
                  aria-label={`${member.form_name}の詳細を見る`}
                  className="combo-form-image"
                  key={member.slot_number}
                  title={member.form_name}
                >
                  <AssetImage imageKey={member.image_url} name={member.form_name} loading="lazy" />
                </Link>
              ))}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
