import { effectDisplayName, inheritedEffectTargets } from '../model/effectDisplayName';
import { canApplyTalents } from '../model/talentApplication';
import type { CharacterDetailDto, CharacterFormDto } from '../api/characterDto';
import { framesLabel, type CharacterSettings } from '../model/state';
import { talentEntries, talentProgress, type TalentDisplay } from '../model/characterDisplay';
import { parseTalentModifiers } from '../model/talentModifiers';
import { talentEffectDescription } from '../model/talentEffectDescription';
import { IconBadge } from '../../../shared/ui/IconBadge';
export function CharacterTalents({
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
  const entries = talentEntries(character).map((entry) => ({
    ...entry,
    name:
      entry.category === '効果'
        ? effectDisplayName(
            entry.name,
            entry.dto.parameter_values,
            character.effect_target_master ?? [],
            inheritedEffectTargets(entry.dto, form),
          )
        : entry.name,
  }));
  return (
    <>
      {(['本能', '超本能'] as const).map((kind) => (
        <TalentCard
          key={kind}
          kind={kind}
          form={form}
          applicable={canApplyTalents(form)}
          entries={entries.filter((entry) => entry.dto.talent_type_name === kind)}
          settings={settings}
          onChange={onChange}
        />
      ))}
    </>
  );
}

function TalentCard({
  kind,
  form,
  applicable,
  entries,
  settings,
  onChange,
}: {
  kind: '本能' | '超本能';
  form: CharacterFormDto;
  applicable: boolean;
  entries: TalentDisplay[];
  settings: CharacterSettings;
  onChange: (s: CharacterSettings) => void;
}) {
  if (entries.length === 0) return null;
  const progress = entries.map((t) => talentProgress(t.dto, settings.talents[t.key]));
  const total = progress.some((p) => p.used === null)
    ? null
    : progress.reduce((sum, p) => sum + (p.used ?? 0), 0);
  return (
    <section className="card">
      <div className="section-heading">
        <h2>{kind}</h2>
        <span data-testid={kind === '本能' ? 'total-np' : 'ultra-total-np'}>
          使用NP {total ?? '未提供'}
        </span>
      </div>
      {entries.map((entry, index) => {
        const t = entry.dto;
        const p = progress[index];
        const parsed = parseTalentModifiers(t, applicable ? p.level : 0);
        const hasValidParameter = (key: string) =>
          t.parameter_values !== null &&
          typeof t.parameter_values === 'object' &&
          !Array.isArray(t.parameter_values) &&
          Object.hasOwn(t.parameter_values, key) &&
          !parsed.invalidParameters.includes(key);
        const corrections = [
          talentEffectDescription(t, p.level, form),
          hasValidParameter('recover_speed_reduction_frames')
            ? `再生産時間 −${framesLabel(parsed.respawnReductionFrames)}`
            : '',
          hasValidParameter('move_speed_increase')
            ? `移動速度 +${parsed.movementSpeedIncrease}`
            : '',
          hasValidParameter('cost_down') ? `生産コスト −${parsed.productionCostReduction}円` : '',
          hasValidParameter('attack_frequency_reduction_frames')
            ? `攻撃頻度 −${framesLabel(parsed.attackFrequencyReductionFrames)}`
            : '',
          hasValidParameter('defense_buff_percent')
            ? `体力 ${parsed.percentages.hp >= 0 ? '+' : ''}${parsed.percentages.hp}%`
            : '',
          hasValidParameter('attack_buff_percent')
            ? `攻撃力 ${parsed.percentages.attackPower >= 0 ? '+' : ''}${parsed.percentages.attackPower}%`
            : '',
        ].filter(Boolean);
        const correctionLabel = !applicable
          ? 'この形態では適用されません（第3形態以降で適用）'
          : corrections.length
            ? corrections.join(' / ')
            : parsed.unsupportedParameters.length || parsed.invalidParameters.length
              ? '補正計算は未対応'
              : Object.keys(t.parameter_values ?? {}).some(
                    (key) => key !== 'action' && key !== 'target_override',
                  )
                ? '補正なし'
                : '';
        const change = (value: number) =>
          onChange({ ...settings, talents: { ...settings.talents, [entry.key]: value } });
        return (
          <div className="talent-row" key={entry.key}>
            <div className="section-heading talent-heading">
              <h3>
                <IconBadge imageKey={t.image_url} label={entry.name} />
              </h3>
              <div className="stepper">
                <select
                  className="talent-level-select"
                  aria-label={entry.name + 'のレベル'}
                  value={p.level}
                  disabled={t.max_level === null}
                  onChange={(event) => change(Number(event.target.value))}
                >
                  {Array.from({ length: (t.max_level ?? 0) + 1 }, (_, level) => (
                    <option key={level} value={level}>
                      {level}
                    </option>
                  ))}
                </select>
                <span aria-hidden="true">/</span>
                <span className="talent-max-level" aria-label={entry.name + 'の最大レベル'}>
                  {t.max_level ?? '未提供'}
                </span>
              </div>
            </div>
            <div className="section-heading">
              {correctionLabel && <span className="talent">{correctionLabel}</span>}
              <span className="talent-np">
                <span>
                  {p.atMax ? '最大レベル' : p.next === null ? '次のNP：未提供' : `次 ${p.next}NP`}
                </span>
                <span>使用 {p.used ?? '未提供'}NP</span>
              </span>
            </div>
          </div>
        );
      })}
    </section>
  );
}
