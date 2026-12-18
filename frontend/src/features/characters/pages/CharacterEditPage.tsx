import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import './CharacterEditPage.css';

type Value = string | number | null | Record<string, unknown>;
type Row = Record<string, Value>;
type Field = {
  key: string;
  nullable: boolean;
  number: boolean;
  max_length: number | null;
  min?: number;
  max?: number;
};
type Definition = { name?: string; unit?: string; type?: string };
type Option = { value: string | number; label: string; schema?: Record<string, Definition> };
type Section = { key: string; label: string; can_add: boolean; fields: Field[]; rows: Row[] };
type Document = {
  character_id: number;
  name: string;
  version: string;
  sections: Section[];
  options: Record<string, Option[]>;
};
const labels: Record<string, string> = {
  character_name: 'キャラクター名',
  character_short_name: '略称',
  max_level: '通常レベル上限',
  max_plus: 'プラス値上限',
  form_number: '形態番号',
  form_name: '形態名',
  form_short_name: '形態の略称',
  hp: '体力',
  attack_power: '攻撃力',
  knockbacks: 'ノックバック回数',
  movement_speed: '移動速度',
  attack_range: '射程',
  attack_frequency_frames: '攻撃頻度（F）',
  attack_startup_frames: '攻撃発生（F）',
  respawn_frames: '再生産時間（F）',
  production_cost: '生産コスト（円）',
  required_level: '進化に必要なレベル',
  description_body: '解説',
  form_id: '対象形態',
  effect_target_id: '対象属性',
  effect_id: '効果',
  ability_id: '特殊能力',
  talent_type: '本能区分',
  np_id: 'NPパターン',
  attack_order: '攻撃順',
};
async function api(id: string, body?: unknown): Promise<Document> {
  const response = await fetch(
    `/api/characters/${id}/editor`,
    body
      ? {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', 'X-Character-Editor': '1' },
          body: JSON.stringify(body),
        }
      : undefined,
  );
  const result = await response.json();
  if (!response.ok) throw new Error(result.error ?? '通信に失敗しました。');
  return result;
}
export function CharacterEditPage() {
  const { characterId = '' } = useParams();
  const [doc, setDoc] = useState<Document | null>(null);
  const [baseline, setBaseline] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const dirty = !!doc && JSON.stringify(doc.sections) !== baseline;
  const accept = (value: Document) => {
    setDoc(value);
    setBaseline(JSON.stringify(value.sections));
  };
  useEffect(() => {
    let active = true;
    setDoc(null);
    setError('');
    api(characterId)
      .then((d) => {
        if (active) accept(d);
      })
      .catch((e) => {
        if (active) setError(String(e.message));
      });
    return () => {
      active = false;
    };
  }, [characterId]);
  useEffect(() => {
    const leave = (event: BeforeUnloadEvent) => {
      if (dirty) {
        event.preventDefault();
        event.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', leave);
    return () => window.removeEventListener('beforeunload', leave);
  }, [dirty]);
  const edit = (section: number, index: number, patch: Row) => {
    setMessage('');
    setDoc(
      (d) =>
        d && {
          ...d,
          sections: d.sections.map((s, i) =>
            i === section
              ? {
                  ...s,
                  rows: s.rows.map((r, j) => (j === index ? { ...r, ...patch } : r)),
                }
              : s,
          ),
        },
    );
  };
  if (!doc)
    return (
      <section className="card standalone">
        <h1>キャラクター編集</h1>
        <p role={error ? 'alert' : 'status'}>{error || '読み込み中です。'}</p>
        <Link to={`/characters/${characterId}`}>詳細へ戻る</Link>
      </section>
    );
  return (
    <form
      className="character-editor"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError('');
        setMessage('');
        try {
          accept(
            await api(characterId, {
              version: doc.version,
              sections: Object.fromEntries(doc.sections.map((s) => [s.key, s.rows])),
            }),
          );
          setMessage('変更を保存しました。');
        } catch (e) {
          setError(e instanceof Error ? e.message : '保存に失敗しました。');
        } finally {
          setBusy(false);
        }
      }}
    >
      <header className="card editor-header">
        <div>
          <Link
            to={`/characters/${characterId}`}
            onClick={(e) => {
              if (dirty && !window.confirm('未保存の変更を破棄して戻りますか？'))
                e.preventDefault();
            }}
          >
            ← 詳細へ戻る
          </Link>
          <h1>{doc.name}の編集</h1>
          <p>形態の基礎値と、本能・超本能の登録内容を編集します。</p>
          <p className="muted">
            数値はレベル・お宝・本能などの補正前の保存値です。時間の単位はF（30F＝1秒）です。
          </p>
        </div>
        <button type="submit" disabled={busy || !dirty}>
          {busy ? '保存中…' : '変更を保存'}
        </button>
      </header>
      {error && (
        <p className="card" role="alert">
          {error}
        </p>
      )}
      {message && (
        <p className="card" role="status">
          {message}
        </p>
      )}
      {dirty && <p role="status">未保存の変更があります。</p>}
      <fieldset disabled={busy} className="editor-fieldset">
        {doc.sections.map((section, si) => (
          <section className="card" key={section.key}>
            <h2>{section.label}</h2>
            {section.key === 'characters' && (
              <p className="muted">
                レベル上限は空欄にするとレアリティの既定値を使います。通常レベル上限は1以上、プラス値上限は0以上の整数で指定します。プラス値上限の0は「プラス値なし」です。
              </p>
            )}
            {section.key === 'forms' && (
              <p className="muted">
                形態番号は1以上の整数です。新しい形態の対象属性・効果・特殊能力は、形態を保存してから設定できます。
              </p>
            )}
            {!section.rows.length && <p className="muted">登録はありません。</p>}
            {section.rows.map((row, ri) => (
              <fieldset className="editor-row" key={`${section.key}-${ri}`}>
                <legend>{String(row.form_name ?? `${section.label} ${ri + 1}`)}</legend>
                <div className="editor-grid">
                  {section.fields
                    .filter((f) => f.key !== 'parameter_values')
                    .map((field) => {
                      const choices = doc.options[field.key];
                      return (
                        <label key={field.key}>
                          {labels[field.key] ?? field.key}
                          {!field.nullable && ' *'}
                          {choices ? (
                            <select
                              required={!field.nullable}
                              value={String(row[field.key] ?? '')}
                              onChange={(e) => {
                                const value =
                                  choices.find((o) => String(o.value) === e.target.value)?.value ??
                                  null;
                                const patch: Row = { [field.key]: value };
                                if (['ability_id', 'effect_id'].includes(field.key)) {
                                  const schema =
                                    choices.find((o) => o.value === value)?.schema ?? {};
                                  const talent = section.key.endsWith('_talents');
                                  patch.parameter_values = {
                                    ...(talent ? { action: 'add' } : {}),
                                    ...Object.fromEntries(
                                      Object.keys(schema).map((k) => [
                                        k,
                                        k === 'target_override'
                                          ? []
                                          : talent
                                            ? { base: 0, step: 0 }
                                            : 0,
                                      ]),
                                    ),
                                  };
                                }
                                edit(si, ri, patch);
                              }}
                            >
                              <option value="">未設定</option>
                              {choices.map((o) => (
                                <option key={String(o.value)} value={o.value}>
                                  {o.label}
                                </option>
                              ))}
                            </select>
                          ) : field.key === 'description_body' ? (
                            <textarea
                              rows={4}
                              value={String(row[field.key] ?? '')}
                              onChange={(e) =>
                                edit(si, ri, { [field.key]: e.target.value || null })
                              }
                            />
                          ) : (
                            <input
                              readOnly={field.key === 'form_number' && row.id !== null}
                              type={field.number ? 'number' : 'text'}
                              min={field.number ? (field.min ?? 0) : undefined}
                              max={field.max}
                              step={field.number ? 1 : undefined}
                              maxLength={field.max_length ?? undefined}
                              required={!field.nullable}
                              value={String(row[field.key] ?? '')}
                              onChange={(e) =>
                                edit(si, ri, {
                                  [field.key]:
                                    e.target.value === ''
                                      ? null
                                      : field.number
                                        ? Number(e.target.value)
                                        : e.target.value,
                                })
                              }
                            />
                          )}
                          {field.key === 'required_level' && (
                            <small>空欄：形態ごとの既定値 ／ 0：レベル表示なし</small>
                          )}
                        </label>
                      );
                    })}
                </div>
                {section.fields.some((f) => f.key === 'parameter_values') &&
                  (() => {
                    const key = 'ability_id' in row ? 'ability_id' : 'effect_id';
                    const schema = doc.options[key].find((o) => o.value === row[key])?.schema ?? {};
                    const values = (row.parameter_values ?? {}) as Record<string, unknown>;
                    const talent = section.key.endsWith('_talents');
                    const set = (key: string, value: unknown) =>
                      edit(si, ri, { parameter_values: { ...values, [key]: value } });
                    return (
                      <div className="editor-parameters">
                        <h3>パラメータ</h3>
                        {'target_override' in schema && (
                          <fieldset className="editor-targets">
                            <legend>限定効果対象</legend>
                            <p className="muted">
                              対象属性を複数選択できます。未選択の場合は限定しません。
                            </p>
                            {doc.options.effect_target_id.map((target) => (
                              <label key={target.value}>
                                <input
                                  type="checkbox"
                                  checked={
                                    Array.isArray(values.target_override) &&
                                    values.target_override.includes(target.value)
                                  }
                                  onChange={(event) => {
                                    const selected = new Set(
                                      Array.isArray(values.target_override)
                                        ? values.target_override
                                        : [],
                                    );
                                    if (event.target.checked) selected.add(target.value);
                                    else selected.delete(target.value);
                                    set(
                                      'target_override',
                                      doc.options.effect_target_id
                                        .filter((option) => selected.has(option.value))
                                        .map((option) => option.value),
                                    );
                                  }}
                                />
                                {target.label}
                              </label>
                            ))}
                            <button type="button" onClick={() => set('target_override', [])}>
                              選択を解除
                            </button>
                          </fieldset>
                        )}
                        {talent && (
                          <label>
                            適用方法
                            <select
                              value={String(values.action ?? 'add')}
                              onChange={(e) => set('action', e.target.value)}
                            >
                              <option value="add">追加</option>
                              <option value="enhance">強化</option>
                            </select>
                          </label>
                        )}
                        {talent && (
                          <p className="muted">
                            各Lvの値＝基準値＋レベル増分×本能Lv。固定値はレベル増分を0にします。
                          </p>
                        )}
                        {!Object.keys(schema).length && (
                          <p className="muted">数値パラメータはありません。</p>
                        )}
                        {Object.entries(schema)
                          .filter(([key]) => key !== 'target_override')
                          .map(([key, def]) => (
                            <div className="editor-grid" key={key}>
                              <strong>
                                {def.name ?? key}（{def.unit ?? ''}）
                              </strong>
                              {(talent ? ['base', 'step'] : ['value']).map((part) => {
                                const current = talent
                                  ? (values[key] as Record<string, unknown> | undefined)?.[part]
                                  : values[key];
                                return (
                                  <label key={part}>
                                    {talent ? (part === 'base' ? '基準値' : 'レベル増分') : '値'}
                                    <input
                                      required
                                      type="number"
                                      step={talent || def.type === 'number' ? 'any' : 1}
                                      value={typeof current === 'number' ? current : ''}
                                      onChange={(e) =>
                                        set(
                                          key,
                                          talent
                                            ? {
                                                ...((values[key] as object) ?? {}),
                                                [part]:
                                                  e.target.value === ''
                                                    ? null
                                                    : Number(e.target.value),
                                              }
                                            : e.target.value === ''
                                              ? null
                                              : Number(e.target.value),
                                        )
                                      }
                                    />
                                  </label>
                                );
                              })}
                            </div>
                          ))}
                        {Object.keys(values)
                          .filter(
                            (k) => k !== 'action' && k !== 'target_override' && !(k in schema),
                          )
                          .map((k) => (
                            <p role="alert" key={k}>
                              マスタにない項目：{k}{' '}
                              <button
                                type="button"
                                onClick={() => {
                                  const next = { ...values };
                                  delete next[k];
                                  edit(si, ri, { parameter_values: next });
                                }}
                              >
                                項目を除く
                              </button>
                            </p>
                          ))}
                      </div>
                    );
                  })()}
                {section.can_add && (section.key !== 'forms' || row.id === null) && (
                  <button
                    type="button"
                    onClick={() => {
                      if (
                        !window.confirm(
                          'この項目を削除対象にしますか？保存するまではDBに反映されません。',
                        )
                      )
                        return;
                      setDoc({
                        ...doc,
                        sections: doc.sections.map((s, i) =>
                          i === si ? { ...s, rows: s.rows.filter((_, j) => j !== ri) } : s,
                        ),
                      });
                    }}
                  >
                    この項目を削除
                  </button>
                )}
              </fieldset>
            ))}
            {section.can_add && (
              <button
                type="button"
                onClick={() => {
                  const row: Row = {
                    id: null,
                    ...Object.fromEntries(
                      section.fields.map((f) => [
                        f.key,
                        f.key === 'form_number'
                          ? Math.max(0, ...section.rows.map((r) => Number(r.form_number) || 0)) + 1
                          : f.key === 'parameter_values'
                            ? section.key.endsWith('_talents')
                              ? { action: 'add' }
                              : {}
                            : null,
                      ]),
                    ),
                  };
                  setDoc({
                    ...doc,
                    sections: doc.sections.map((s, i) =>
                      i === si ? { ...s, rows: [...s.rows, row] } : s,
                    ),
                  });
                }}
              >
                {section.key === 'forms' ? '＋ 形態を追加' : '＋ 項目を追加'}
              </button>
            )}
          </section>
        ))}
      </fieldset>
    </form>
  );
}
