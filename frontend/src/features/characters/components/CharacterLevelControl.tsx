import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { validLevel } from '../model/state';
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
  const [input, setInput] = useState(String(level));
  useEffect(() => setInput(String(level)), [level]);
  function commit() {
    const n = validLevel(input, level, maximum);
    setInput(String(n));
    onChange(n);
  }
  return (
    <div className="level-settings">
      <div className="stepper">
        <label htmlFor="character-level">Lv</label>
        <button
          aria-label="レベルを下げる"
          disabled={level <= 1}
          onClick={() => onChange(level - 1)}
        >
          −
        </button>
        <input
          id="character-level"
          aria-label="キャラクターレベル"
          inputMode="numeric"
          disabled={!limits?.max_total_level}
          aria-describedby="level-breakdown"
          value={input}
          onChange={(e) => {
            const value = e.target.value;
            const parsed = Number(value);
            if (value.trim() && Number.isSafeInteger(parsed) && parsed >= 1) {
              const next = validLevel(value, level, maximum);
              setInput(String(next));
              onChange(next);
            } else {
              setInput(value);
            }
          }}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              commit();
              e.currentTarget.blur();
            }
          }}
        />
        <button
          aria-label="レベルを上げる"
          disabled={level >= maximum}
          onClick={() => onChange(level + 1)}
        >
          ＋
        </button>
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
        <Link className="button" to="/settings/combos">
          ⚙ にゃんコンボ設定
        </Link>
      </div>
    </div>
  );
}
