import { useRef, useState } from 'react';
import type { CharacterDetailDto, CharacterFormDto, OrbDto } from '../api/characterDto';
import type { CharacterSettings } from '../model/state';
import {
  describeOrb,
  orbEquipReason,
  orbInactiveReason,
  orbSlotKey,
  orbSlots,
  orbType,
} from '../model/orbs';
import { AssetImage } from '../../../shared/ui/AssetImage';

export function CharacterOrbs({
  character,
  form,
  settings,
  onChange,
}: {
  character: CharacterDetailDto;
  form: CharacterFormDto;
  settings: CharacterSettings;
  onChange: (s: CharacterSettings) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [slot, setSlot] = useState(0);
  const [typeFilter, setType] = useState('');
  const [targetFilter, setTarget] = useState('');
  const [rankFilter, setRank] = useState('');
  const slots = orbSlots(character);
  if (!slots) return null;
  const catalog = character.orbs ?? [];
  const choose = (orb: OrbDto | null, index = slot) => {
    onChange({
      ...settings,
      orbs: { ...settings.orbs, [orbSlotKey(character.character_id, index)]: orb?.orb_id ?? null },
    });
    dialog.current?.close();
  };
  const targetName = (orb: OrbDto) =>
    orb.effect_target_id === null
      ? ''
      : (character.effect_target_master?.find((t) => t.effect_target_id === orb.effect_target_id)
          ?.effect_target_name ?? `属性${orb.effect_target_id}`);
  const rankName = (orb: OrbDto) =>
    character.orb_ranks?.find((r) => r.orb_rank_id === orb.orb_rank_id)?.orb_rank_name ??
    orb.orb_rank_id;
  const label = (orb: OrbDto) =>
    [orbType(character, orb)?.orb_type_name, targetName(orb), `ランク${rankName(orb)}`]
      .filter(Boolean)
      .join(' / ');
  const visible = catalog.filter(
    (o) =>
      (!typeFilter || String(o.orb_type_id) === typeFilter) &&
      (!targetFilter ||
        (o.effect_target_id === null ? 'all' : String(o.effect_target_id)) === targetFilter) &&
      (!rankFilter || o.orb_rank_id === rankFilter),
  );
  return (
    <section className="card character-orbs" aria-labelledby="orbs-title">
      <h2 id="orbs-title">本能玉</h2>
      {form.form_number < 3 && (
        <p className="muted">第3形態以降で効果が有効になります。選択内容は保持されます。</p>
      )}
      {Array.from({ length: slots }, (_, index) => {
        const orb = catalog.find(
          (o) => o.orb_id === settings.orbs?.[orbSlotKey(character.character_id, index)],
        );
        const locked = index === 1 && settings.level < 60;
        const inactive = orb ? orbInactiveReason(character, form, settings.talents, orb) : null;
        return (
          <div className="talent-row orb-slot" key={index} data-testid={`orb-slot-${index}`}>
            <div className="section-heading talent-heading">
              <h3 className="orb-identity">
                <span className="orb-icon">
                  <AssetImage
                    imageKey={orb?.image_url ?? null}
                    name={orb ? label(orb) : '未装備'}
                    fallbackText={orb ? '玉' : '＋'}
                  />
                </span>
                <span className="icon-with-label">{orb ? label(orb) : '未装備'}</span>
              </h3>
              <div className="orb-actions">
                <button
                  disabled={locked}
                  aria-label={`本能玉スロット${index + 1}を${orb ? '変更' : '選択'}`}
                  onClick={() => {
                    setSlot(index);
                    setType('');
                    setTarget('');
                    setRank('');
                    dialog.current?.showModal();
                  }}
                >
                  {orb ? '変更' : '選択'}
                </button>
                {orb && (
                  <button
                    aria-label={`本能玉スロット${index + 1}を解除`}
                    onClick={() => choose(null, index)}
                  >
                    解除
                  </button>
                )}
              </div>
            </div>
            {orb && (
              <div className="section-heading">
                <span className="talent">{describeOrb(orbType(character, orb), orb)}</span>
              </div>
            )}
            {locked ? (
              <p className="muted">🔒 Lv60で解放{orb ? '（選択中の効果は無効）' : ''}</p>
            ) : inactive ? (
              <p className="muted">効果無効：{inactive}</p>
            ) : null}
          </div>
        );
      })}
      <dialog
        ref={dialog}
        className="orb-dialog"
        aria-labelledby="orb-dialog-title"
        onClick={(e) => {
          if (e.currentTarget.open && e.target === e.currentTarget) dialog.current?.close();
        }}
      >
        <div style={{ display: 'none' }}>
          <button autoFocus type="button" aria-hidden="true" />
        </div>
        <div className="section-heading treasure-heading">
          <h2 id="orb-dialog-title">本能玉を選択</h2>
          <button
            type="button"
            tabIndex={-1}
            aria-label="本能玉選択を閉じる"
            onClick={() => dialog.current?.close()}
          >
            ×
          </button>
        </div>
        <div className="orb-filters">
          <label>
            本能玉種別
            <select value={typeFilter} onChange={(e) => setType(e.target.value)}>
              <option value="">すべて</option>
              {character.orb_types
                ?.filter((t) => catalog.some((o) => o.orb_type_id === t.orb_type_id))
                .map((t) => (
                  <option key={t.orb_type_id} value={t.orb_type_id}>
                    {t.orb_type_name}
                  </option>
                ))}
            </select>
          </label>
          <label>
            ターゲット
            <select value={targetFilter} onChange={(e) => setTarget(e.target.value)}>
              <option value="">すべて</option>
              {catalog.some((o) => o.effect_target_id === null) && (
                <option value="all">属性限定なし</option>
              )}
              {character.effect_target_master
                ?.filter((t) => catalog.some((o) => o.effect_target_id === t.effect_target_id))
                .map((t) => (
                  <option key={t.effect_target_id} value={t.effect_target_id}>
                    {t.effect_target_name}
                  </option>
                ))}
            </select>
          </label>
          <label>
            ランク
            <select value={rankFilter} onChange={(e) => setRank(e.target.value)}>
              <option value="">すべて</option>
              {character.orb_ranks?.map((r) => (
                <option key={r.orb_rank_id} value={r.orb_rank_id}>
                  {r.orb_rank_name}
                </option>
              ))}
            </select>
          </label>
        </div>
        <p role="status">{visible.length}件</p>
        <div className="orb-options">
          {visible.map((orb) => {
            const reason = orbEquipReason(character, form, settings.talents, orb);
            const inactive = orbInactiveReason(character, form, settings.talents, orb);
            return (
              <div className="talent-row orb-candidate" key={orb.orb_id}>
                <div className="section-heading talent-heading">
                  <h3 className="orb-identity">
                    <span className="orb-icon">
                      <AssetImage imageKey={orb.image_url} name={label(orb)} fallbackText="玉" />
                    </span>
                    <span className="icon-with-label">{label(orb)}</span>
                  </h3>
                  <div className="orb-actions">
                    <button
                      aria-label={label(orb)}
                      disabled={!!reason || (slot === 1 && settings.level < 60)}
                      onClick={() => choose(orb)}
                    >
                      選択
                    </button>
                  </div>
                </div>
                <div className="section-heading">
                  <span className="talent">{describeOrb(orbType(character, orb), orb)}</span>
                </div>
                {(reason || inactive) && (
                  <p className="muted">
                    {reason ? `装備不可：${reason}` : `装備可能・効果無効：${inactive}`}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </dialog>
    </section>
  );
}
