import { ComboSettingsDialog } from '../../settings/components/ComboSettingsDialog';
import type { LevelLimits } from '../api/characterDto';
import { TreasureSettingsDialog } from '../../settings/components/TreasureSettingsDialog';
export function CharacterLevelControl({
  level,
  limits,
  onChange,
}: {
  level: number;
  limits?: LevelLimits;
  onChange: (n: number) => void;
}) {
  const maximum = limits?.max_total_level ?? 1;
  return (
    <div className="level-settings">
      <div className="stepper">
        <label htmlFor="character-level">Lv</label>
        <select
          id="character-level"
          className="talent-level-select"
          aria-label="キャラクターレベル"
          disabled={!limits?.max_total_level}
          aria-describedby="level-breakdown"
          value={level}
          onChange={(event) => onChange(Number(event.target.value))}
        >
          {Array.from({ length: maximum }, (_, index) => index + 1).map((value) => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </select>
        <small id="level-breakdown" className="level-breakdown" aria-live="polite">
          {limits?.max_total_level == null ? (
            '上限未提供'
          ) : limits.max_plus === 0 ? (
            <>
              <span>Lv.{level}</span>
              <span>最大 {limits.max_level}</span>
            </>
          ) : (
            <>
              <span>
                Lv.{Math.min(level, limits.max_level!)} + {Math.max(0, level - limits.max_level!)}
              </span>
              <span>
                最大 {limits.max_level} + {limits.max_plus}
              </span>
            </>
          )}
        </small>
      </div>
      <div className="settings-links">
        <TreasureSettingsDialog />
        <ComboSettingsDialog />
      </div>
    </div>
  );
}
