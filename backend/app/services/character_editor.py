"""Character editor: allowlisted fields, master validation and atomic optimistic saves."""
import hashlib
import json
import math
from datetime import datetime, timezone
from sqlalchemy import MetaData, Table, select, update, insert
from ..extensions import db

STATS = 'form_name form_short_name hp attack_power knockbacks movement_speed attack_range attack_frequency_frames attack_startup_frames respawn_frames production_cost description_body'.split()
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
        sections.append({'key': name, 'label': label, 'can_add': name not in ('characters', 'forms'),
                         'fields': [{'key': k, 'nullable': ts[name].c[k].nullable,
                                     'number': 'INT' in str(ts[name].c[k].type).upper(),
                                     'max_length': getattr(ts[name].c[k].type, 'length', None),
                                     **(level_field_bounds(k, ts[name].c[k]) if name == 'characters' else {})} for k in fields], 'rows': records})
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
    if not isinstance(values, dict) or set(values) != set(schema) | ({'action'} if talent else set()):
        raise ValueError('パラメータの項目がマスタ定義と一致しません。')
    if talent and values['action'] not in ('add', 'enhance'):
        raise ValueError('本能の適用方法が不正です。')
    for key, definition in schema.items():
        value = values[key]
        if key == 'target_override':
            if not isinstance(value, list) or any(type(v) is not int for v in value):
                raise ValueError('限定効果対象は整数IDの配列で指定してください。')
            continue
        if talent:
            if not isinstance(value, dict) or set(value) != {'base', 'step'}:
                raise ValueError('本能は基準値とレベル増分を指定してください。')
            numbers = [value['base'], value['step']]
        else:
            numbers = [value]
        if any(type(n) not in (int, float) or not math.isfinite(n) for n in numbers):
            raise ValueError('パラメータは有限の数値で入力してください。')
        if definition.get('type') not in ('integer', 'number'):
            raise ValueError('未対応のパラメータ型です。')
        # Fractional coefficients are valid; some existing talents round interpolated values.
        if not talent and definition.get('type') == 'integer' and int(value) != value:
            raise ValueError('整数パラメータに小数は指定できません。')


def save_editor(character_id, payload):
    if not isinstance(payload, dict) or set(payload) != {'version', 'sections'} or not isinstance(payload['sections'], dict) or set(payload['sections']) != set(SPECS):
        raise ValueError('保存データの形式が不正です。')
    with db.engine.begin() as connection:
        ts = tables(connection)
        original = snapshot(connection, ts, character_id, lock=True)
        if payload['version'] != version(original):
            raise Conflict('他の更新が反映されています。再読み込みしてから編集してください。')
        choices = options(connection, ts, original)
        plans = []
        for name, (_, pk, fields) in SPECS.items():
            incoming = payload['sections'][name]
            if not isinstance(incoming, list) or len(incoming) > 500:
                raise ValueError('編集行数が不正です。')
            old = {r[pk]: r for r in original[name]}
            seen = set()
            for row in incoming:
                if not isinstance(row, dict) or set(row) != {'id', *fields}:
                    raise ValueError('編集項目が不正です。')
                rid = row['id']
                if rid is not None and (type(rid) is not int or rid not in old or rid in seen):
                    raise ValueError('他のキャラクターの行、または重複行は保存できません。')
                if rid is None and name in ('characters', 'forms'):
                    raise ValueError('基本情報・形態は新規追加できません。')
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
                            raise ValueError(f'{key}は必須です。')
                    elif name == 'characters' and key in ('max_level', 'max_plus'):
                        bounds = level_field_bounds(key, col)
                        if type(value) is not int or not bounds['min'] <= value <= bounds['max']:
                            raise ValueError(f'{key}の値が有効範囲の整数ではありません。')
                    elif key in choices:
                        if not any(type(value) is type(o['value']) and value == o['value'] for o in choices[key]):
                            raise ValueError(f'{key}がマスタに存在しません。')
                    elif 'INT' in str(col.type).upper():
                        if type(value) is not int or not 0 <= value <= 2147483647:
                            raise ValueError(f'{key}は0以上の整数で入力してください。')
                    elif not isinstance(value, str) or (not col.nullable and not value.strip()) or len(value) > (getattr(col.type, 'length', None) or 65535):
                        raise ValueError(f'{key}の文字数または形式が不正です。')
                if 'parameter_values' in fields:
                    master_key = 'ability_id' if 'ability_id' in fields else 'effect_id'
                    master = next(o for o in choices[master_key] if o['value'] == row[master_key])
                    validate_parameters(values['parameter_values'], master['schema'], 'talent_type' in fields)
                    if 'target_override' in master['schema']:
                        parameters = values['parameter_values']
                        targets = parameters.get('target_override') or []
                        allowed = {option['value'] for option in choices['effect_target_id']}
                        if any(target not in allowed for target in targets):
                            raise ValueError('限定効果対象がマスタに存在しません。')
                        values['parameter_values'] = {**parameters, 'target_override': list(dict.fromkeys(targets))}
                    values['parameter_values'] = encode(values['parameter_values']) if values['parameter_values'] is not None else None
                if rid is not None and all(values[k] == old[rid][k] for k in fields):
                    continue
                plans.append((name, rid, values))
            removed = set(old) - seen
            if removed and name in ('characters', 'forms'):
                raise ValueError('基本情報・形態は削除できません。')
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
