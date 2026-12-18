"""Character editor: allowlisted fields, master validation and atomic optimistic saves."""
import hashlib
import json
import math
from datetime import datetime, timezone
from sqlalchemy import MetaData, Table, select, update, insert
from ..extensions import db
from .editor_validation import EditorValidationError, FIELD_LABELS, row_context

STATS = 'form_number form_name form_short_name required_level hp attack_power knockbacks movement_speed attack_range attack_frequency_frames attack_startup_frames respawn_frames production_cost description_body'.split()
SPECS = {
    'characters': ('基本情報', 'character_id', ['character_name', 'character_short_name', 'max_level', 'max_plus']),
    'forms': ('形態・ステータス', 'form_id', STATS),
    'form_effect_targets': ('形態の対象属性', 'form_effect_target_id', ['form_id', 'effect_target_id']),
    'form_effects': ('形態の効果', 'form_effect_id', ['form_id', 'effect_id', 'attack_order', 'parameter_values']),
    'form_abilities': ('形態の特殊能力', 'form_ability_id', ['form_id', 'ability_id', 'parameter_values']),
    'form_effect_target_talents': ('本能の対象属性', 'form_effect_target_talent_id', ['effect_target_id', 'talent_type', 'np_id']),
    'form_effect_talents': ('本能の効果', 'form_effect_talent_id', ['effect_id', 'talent_type', 'np_id', 'attack_order', 'parameter_values']),
    'form_ability_talents': ('本能の特殊能力', 'form_ability_talent_id', ['ability_id', 'talent_type', 'np_id', 'attack_order', 'parameter_values']),
}
MASTERS = {'ability_id': ('abilities', 'ability_name'), 'effect_id': ('effects', 'effect_name'), 'effect_target_id': ('effect_targets', 'effect_target_name'), 'np_id': ('np', None)}

class Conflict(Exception):
    pass


def tables(connection):
    metadata = MetaData()
    names = set(SPECS) | {v[0] for v in MASTERS.values()} | {'category_values'}
    return {name: Table(name, metadata, autoload_with=connection) for name in names}


def encode(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, default=str, allow_nan=False)


def snapshot(connection, ts, character_id, lock=False):
    result = {}
    for name, (_, pk, _) in SPECS.items():
        table = ts[name]
        conditions = [table.c.is_deleted == '0']
        if name not in ('characters', 'forms') and 'form_id' in table.c:
            conditions.append(table.c.form_id.in_([r['form_id'] for r in result['forms']]))
        else:
            conditions.append(table.c.character_id == character_id)
        if 'is_active' in table.c:
            conditions.append(table.c.is_active == '1')
        query = select(table).where(*conditions).order_by(table.c[pk])
        if lock:
            query = query.with_for_update()
        result[name] = [dict(r) for r in connection.execute(query).mappings()]
    if not result['characters']:
        raise LookupError('キャラクターが見つかりません。')
    return result


def version(rows):
    return hashlib.sha256(encode(rows).encode()).hexdigest()


def options(connection, ts, rows):
    result = {'form_id': [{'value': r['form_id'], 'label': r['form_name']} for r in rows['forms']]}
    for key, (name, label) in MASTERS.items():
        entries = connection.execute(select(ts[name]).where(ts[name].c.is_deleted == '0')).mappings()
        result[key] = []
        for r in entries:
            schema = r.get('parameter_schema') or '{}'
            result[key].append({'value': r[key], 'label': r[label] if label else f"NP {r[key]} / Lv{r['max_level']} / " + ', '.join(str(r.get(f'lv{i}')) for i in range(1, r['max_level'] + 1)),
                                'schema': json.loads(schema) if isinstance(schema, str) else schema,
                                'max_level': r.get('max_level')})
    cv = ts['category_values']
    result['talent_type'] = [{'value': r['value_id'], 'label': r['value_name']} for r in connection.execute(select(cv).where(cv.c.group_id == '004', cv.c.is_deleted == '0')).mappings()]
    return result


def level_field_bounds(key, column):
    if key not in ('max_level', 'max_plus'):
        return {}
    # 既存DBのSMALLINTにも対応し、範囲外の値による保存時のDBエラーを防ぐ。
    maximum = 32767 if 'SMALLINT' in str(column.type).upper() else 2147483647
    return {'min': 1 if key == 'max_level' else 0, 'max': maximum}


def document(connection, ts, character_id):
    rows = snapshot(connection, ts, character_id)
    sections = []
    for name, (label, pk, fields) in SPECS.items():
        records = []
        for r in rows[name]:
            record = {'id': r[pk], **{k: r[k] for k in fields}}
            if isinstance(record.get('parameter_values'), str):
                record['parameter_values'] = json.loads(record['parameter_values'])
            records.append(record)
        sections.append({'key': name, 'label': label, 'can_add': name != 'characters',
                         'fields': [{'key': k, 'nullable': ts[name].c[k].nullable,
                                     'number': 'INT' in str(ts[name].c[k].type).upper(),
                                     'max_length': getattr(ts[name].c[k].type, 'length', None),
                                     **(level_field_bounds(k, ts[name].c[k]) if name == 'characters' else {}),
                                     **({'min': 1, 'max': 32767 if 'SMALLINT' in str(ts[name].c[k].type).upper() else 2147483647, 'nullable': False} if k == 'form_number' else {})} for k in fields], 'rows': records})
    return {'character_id': character_id, 'name': rows['characters'][0]['character_name'], 'version': version(rows), 'sections': sections, 'options': options(connection, ts, rows)}


def get_editor(character_id):
    with db.engine.begin() as connection:
        return document(connection, tables(connection), character_id)


def validate_parameters(values, schema, talent):
    if values is None and not schema and not talent:
        return
    # 限定対象は数値係数ではない。未設定の旧データは空配列相当。
    if isinstance(values, dict) and 'target_override' in schema:
        values = {**values, 'target_override': [] if values.get('target_override') is None else values['target_override']}
    expected = set(schema) | ({'action'} if talent else set())
    if not isinstance(values, dict):
        raise EditorValidationError('パラメータを入力してください。', 'パラメータ')
    if set(values) != expected:
        missing = [schema.get(k, {}).get('name', '適用方法' if k == 'action' else k) for k in sorted(expected - set(values))]
        extra = sorted(set(values) - expected)
        details = []
        if missing:
            details.append('未入力の項目: ' + '、'.join(missing))
        if extra:
            details.append('マスタにない項目: ' + '、'.join(extra))
        raise EditorValidationError('。'.join(details) + '。編集欄で項目を確認してください。', 'パラメータ')
    if talent and values['action'] not in ('add', 'enhance'):
        raise EditorValidationError('「追加」または「強化」を選択してください。', '適用方法')
    for key, definition in schema.items():
        value = values[key]
        label = definition.get('name') or key
        if key == 'target_override':
            if not isinstance(value, list) or any(type(v) is not int for v in value):
                raise EditorValidationError('対象属性を一覧から選択してください。', '限定効果対象')
            continue
        if talent:
            if not isinstance(value, dict) or not {'base', 'step'} <= set(value):
                raise EditorValidationError('基準値とレベル増分の両方を入力してください。', label)
            extra = set(value) - {'base', 'step', 'rounding'}
            if extra:
                raise EditorValidationError('未対応の設定項目: ' + '、'.join(sorted(extra)) + '。', label)
            # 既存の収集データが持つ丸め指定を許可し、保存時もそのまま保持する。
            if 'rounding' in value and value['rounding'] != 'half_up':
                raise EditorValidationError('丸め指定はhalf_up（四捨五入）のみ対応しています。', label)
            numbers = [value['base'], value['step']]
        else:
            numbers = [value]
        for part, number in zip(('基準値', 'レベル増分') if talent else ('値',), numbers):
            if type(number) not in (int, float) or not math.isfinite(number):
                raise EditorValidationError('有限の数値を入力してください。', f'{label} / {part}')
        if definition.get('type') not in ('integer', 'number'):
            raise EditorValidationError('マスタの型定義が未対応です。管理者に確認してください。', label)
        # Fractional coefficients are valid; some existing talents round interpolated values.
        if not talent and definition.get('type') == 'integer' and int(value) != value:
            raise EditorValidationError('整数で入力してください（小数は指定できません）。', label)


def save_editor(character_id, payload):
    if not isinstance(payload, dict) or set(payload) != {'version', 'sections'} or not isinstance(payload['sections'], dict) or set(payload['sections']) != set(SPECS):
        raise EditorValidationError('保存データの形式が不正です。')
    with db.engine.begin() as connection:
        ts = tables(connection)
        original = snapshot(connection, ts, character_id, lock=True)
        if payload['version'] != version(original):
            raise Conflict('他の更新が反映されています。再読み込みしてから編集してください。')
        choices = options(connection, ts, original)
        plans = []
        # Include inactive/deleted forms: their unique numbers remain reserved.
        form_numbers = set(connection.execute(select(ts['forms'].c.form_number).where(
            ts['forms'].c.character_id == character_id)).scalars())
        for name, (section_label, pk, fields) in SPECS.items():
            incoming = payload['sections'][name]
            if not isinstance(incoming, list) or len(incoming) > 500:
                raise EditorValidationError(f'{section_label}: 編集項目は500行以内の一覧で送信してください。')
            old = {r[pk]: r for r in original[name]}
            seen = set()
            for index, row in enumerate(incoming):
                try:
                    if not isinstance(row, dict):
                        raise EditorValidationError('編集行の形式が不正です。再読み込みしてください。')
                    expected = {'id', *fields}
                    if set(row) != expected:
                        missing = [FIELD_LABELS.get(k, k) for k in sorted(expected - set(row))]
                        extra = [FIELD_LABELS.get(k, k) for k in sorted(set(row) - expected)]
                        details = []
                        if missing:
                            details.append('不足している項目: ' + '、'.join(missing))
                        if extra:
                            details.append('保存対象外の項目: ' + '、'.join(extra))
                        raise EditorValidationError('。'.join(details) + '。画面を再読み込みして確認してください。')
                    rid = row['id']
                    if rid is not None and (type(rid) is not int or rid not in old or rid in seen):
                        raise EditorValidationError('他のキャラクターの行、または重複行は保存できません。')
                    if rid is None and name == 'characters':
                        raise EditorValidationError('基本情報は新規追加できません。')
                    if name == 'forms':
                        number = row['form_number']
                        maximum = 32767 if 'SMALLINT' in str(ts[name].c.form_number.type).upper() else 2147483647
                        if type(number) is not int or not 1 <= number <= maximum:
                            raise EditorValidationError(f'1〜{maximum}の整数を入力してください。', 'form_number')
                        if rid is not None and number != old[rid]['form_number']:
                            raise EditorValidationError('保存済みの形態番号は変更できません。', 'form_number')
                        if rid is None:
                            if number in form_numbers:
                                raise EditorValidationError('この形態番号は既に使われています。別の番号を指定してください。', 'form_number')
                            form_numbers.add(number)
                    seen.add(rid)
                    values = {k: row[k] for k in fields}
                    if rid is not None:
                        previous = {k: old[rid][k] for k in fields}
                        if isinstance(previous.get('parameter_values'), str):
                            previous['parameter_values'] = json.loads(previous['parameter_values'])
                        # Preserve untouched rows, including legacy parameter shapes.
                        if encode(values) == encode(previous):
                            continue
                    for key, value in values.items():
                        col = ts[name].c[key]
                        if key == 'parameter_values':
                            continue
                        if value is None:
                            if not col.nullable:
                                raise EditorValidationError('入力が必要です。', key)
                        elif name == 'characters' and key in ('max_level', 'max_plus'):
                            bounds = level_field_bounds(key, col)
                            if type(value) is not int or not bounds['min'] <= value <= bounds['max']:
                                raise EditorValidationError(f"{bounds['min']}〜{bounds['max']}の整数を入力してください。空欄はレアリティの既定値を使います。", key)
                        elif key in choices:
                            if not any(type(value) is type(o['value']) and value == o['value'] for o in choices[key]):
                                raise EditorValidationError('選択した値がマスタに存在しません。一覧から選び直してください。', key)
                        elif 'INT' in str(col.type).upper():
                            if type(value) is not int or not 0 <= value <= 2147483647:
                                raise EditorValidationError('0〜2147483647の整数を入力してください。', key)
                        elif not isinstance(value, str) or (not col.nullable and not value.strip()) or len(value) > (getattr(col.type, 'length', None) or 65535):
                            raise EditorValidationError(f"文字列で入力してください。必須項目は空欄にできません。最大{getattr(col.type, 'length', None) or 65535}文字です。", key)
                    if 'parameter_values' in fields:
                        master_key = 'ability_id' if 'ability_id' in fields else 'effect_id'
                        master = next(o for o in choices[master_key] if o['value'] == row[master_key])
                        validate_parameters(values['parameter_values'], master['schema'], 'talent_type' in fields)
                        if 'target_override' in master['schema']:
                            parameters = values['parameter_values']
                            targets = parameters.get('target_override') or []
                            allowed = {option['value'] for option in choices['effect_target_id']}
                            if any(target not in allowed for target in targets):
                                raise EditorValidationError('選択した対象がマスタに存在しません。選び直してください。', '限定効果対象')
                            values['parameter_values'] = {**parameters, 'target_override': list(dict.fromkeys(targets))}
                        values['parameter_values'] = encode(values['parameter_values']) if values['parameter_values'] is not None else None
                    if rid is not None and all(values[k] == old[rid][k] for k in fields):
                        continue
                    plans.append((name, rid, values))
                except EditorValidationError as exc:
                    context = row_context(section_label, index, row, choices)
                    field = FIELD_LABELS.get(exc.field, exc.field)
                    if field:
                        context += ' / ' + field
                    raise EditorValidationError(f'{context}: {exc}', exc.field) from None
            removed = set(old) - seen
            if removed and name in ('characters', 'forms'):
                raise EditorValidationError(f'{section_label}: 基本情報・形態は削除できません。')
            plans.extend((name, rid, {'is_deleted': '1'}) for rid in removed)
        now = datetime.now(timezone.utc).replace(tzinfo=None)
        for name, rid, values in plans:
            table = ts[name]
            values.update(updated_at=now, updated_by='character-editor')
            if rid is not None:
                connection.execute(update(table).where(table.c[SPECS[name][1]] == rid).values(**values))
            else:
                values.update(created_at=now, created_by='character-editor', is_deleted='0', is_active='1')
                if 'character_id' in table.c:
                    values['character_id'] = character_id
                connection.execute(insert(table).values(**values))
        return document(connection, ts, character_id)
