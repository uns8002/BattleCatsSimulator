import json
import pytest
from sqlalchemy import MetaData, Table, Column, Integer, String, Text, DateTime, insert, select
from app.extensions import db
from app.services.character_editor import SPECS, MASTERS, get_editor, save_editor, Conflict


@pytest.fixture
def editor(app):
    with app.app_context():
        metadata = MetaData()
        ts = {}
        string_fields = {'character_name', 'character_short_name', 'form_name', 'form_short_name', 'description_body', 'talent_type'}
        for name, (_, pk, fields) in SPECS.items():
            columns = [Column(pk, Integer, primary_key=True)]
            names = set(fields) | {'is_deleted', 'created_at', 'created_by', 'updated_at', 'updated_by'}
            if name != 'characters':
                names.add('is_active')
            if name == 'forms' or name.endswith('_talents'):
                names.add('character_id')
            for field in sorted(names):
                kind = Text if field == 'parameter_values' else DateTime if field.endswith('_at') else String(100) if field in string_fields or field in {'is_active', 'is_deleted', 'created_by', 'updated_by'} else Integer
                columns.append(Column(field, kind, nullable=field not in {'character_name', 'form_name', 'ability_id', 'effect_id', 'effect_target_id', 'form_id'}))
            ts[name] = Table(name, metadata, *columns)
        for key, (name, label) in MASTERS.items():
            columns = [Column(key, Integer, primary_key=True), Column('is_deleted', String(1))]
            if label:
                columns += [Column(label, String(100)), Column('parameter_schema', Text)]
            else:
                columns += [Column('max_level', Integer)] + [Column(f'lv{i}', Integer) for i in range(1, 11)]
            ts[name] = Table(name, metadata, *columns)
        ts['category_values'] = Table('category_values', metadata, Column('group_id', String), Column('value_id', String), Column('value_name', String), Column('is_deleted', String))
        metadata.create_all(db.engine)
        with db.engine.begin() as c:
            c.execute(insert(ts['characters']), [{'character_id': 1, 'character_name': '猫', 'is_deleted': '0'}, {'character_id': 2, 'character_name': '別の猫', 'is_deleted': '0'}])
            c.execute(insert(ts['forms']), {'form_id': 10, 'character_id': 1, 'form_name': '第3形態', 'form_number': 3, 'hp': 100, 'is_active': '1', 'is_deleted': '0'})
            c.execute(insert(ts['abilities']), {'ability_id': 5, 'ability_name': '能力', 'is_deleted': '0', 'parameter_schema': json.dumps({'rate': {'type': 'integer', 'unit': '%'}})})
            c.execute(insert(ts['category_values']), {'group_id': '004', 'value_id': '001', 'value_name': '本能', 'is_deleted': '0'})
        yield ts


def payload(doc):
    return {'version': doc['version'], 'sections': {s['key']: s['rows'] for s in doc['sections']}}


@pytest.mark.parametrize('level', [None, 0, 10, 40, 60])
def test_save_required_level(editor, level):
    data = payload(get_editor(1))
    data['sections']['forms'][0]['required_level'] = level
    saved = save_editor(1, data)
    assert payload(saved)['sections']['forms'][0]['required_level'] == level
    assert payload(get_editor(1))['sections']['forms'][0]['required_level'] == level


@pytest.mark.parametrize('level', [-1, 1.5, '30', True])
def test_reject_invalid_required_level(editor, level):
    data = payload(get_editor(1))
    data['sections']['forms'][0]['required_level'] = level
    with pytest.raises(ValueError):
        save_editor(1, data)
    assert payload(get_editor(1))['sections']['forms'][0]['required_level'] is None


def test_save_read_and_conflict(editor):
    doc = get_editor(1)
    data = payload(doc)
    data['sections']['forms'][0]['hp'] = 200
    saved = save_editor(1, data)
    assert payload(saved)['sections']['forms'][0]['hp'] == 200
    with pytest.raises(Conflict):
        save_editor(1, data)


def test_ownership_and_atomic_validation(editor):
    data = payload(get_editor(1))
    data['sections']['forms'][0]['hp'] = 300
    data['sections']['characters'][0]['id'] = 2
    with pytest.raises(ValueError):
        save_editor(1, data)
    assert payload(get_editor(1))['sections']['forms'][0]['hp'] == 100
    data = payload(get_editor(1))
    data['sections']['forms'][0]['hp'] = -1
    with pytest.raises(ValueError):
        save_editor(1, data)


def test_ability_add_schema_and_soft_delete(editor):
    data = payload(get_editor(1))
    data['sections']['form_abilities'].append({'id': None, 'form_id': 10, 'ability_id': 5, 'parameter_values': {'rate': 20}})
    saved = save_editor(1, data)
    rows = payload(saved)['sections']['form_abilities']
    assert rows[0]['parameter_values'] == {'rate': 20}
    broken = payload(saved)
    broken['sections']['form_abilities'][0]['parameter_values'] = {}
    with pytest.raises(ValueError):
        save_editor(1, broken)
    data = payload(get_editor(1))
    data['sections']['form_abilities'] = []
    save_editor(1, data)
    with db.engine.connect() as c:
        assert c.execute(select(editor['form_abilities'].c.is_deleted)).scalar() == '1'


def test_route_local_only_and_csrf(app, client, editor):
    assert client.get('/api/characters/1/editor').status_code == 200
    assert client.get('/api/characters/1/editor', environ_overrides={'REMOTE_ADDR': '192.0.2.1'}).status_code == 403
    assert client.put('/api/characters/1/editor', json={}, headers={'Origin': 'https://evil.example', 'X-Character-Editor': '1'}).status_code == 403
    assert client.put('/api/characters/1/editor', json={}).status_code == 400
    data = payload(get_editor(1))
    data['sections']['forms'][0]['hp'] = 250
    assert client.put('/api/characters/1/editor', json=data, headers={'X-Character-Editor': '1'}).status_code == 200


def test_unchanged_legacy_parameters_are_preserved(editor):
    original = '{ "legacy": 10 }'
    with db.engine.begin() as c:
        c.execute(insert(editor['form_abilities']), {'form_id': 10, 'ability_id': 5,
            'parameter_values': original, 'is_active': '1', 'is_deleted': '0'})
    data = payload(get_editor(1))
    data['sections']['forms'][0]['hp'] = 250
    save_editor(1, data)
    with db.engine.connect() as c:
        assert c.execute(select(editor['form_abilities'].c.parameter_values)).scalar() == original


def test_talent_requires_action_and_preserves_coefficients():
    from app.services.character_editor import validate_parameters
    with pytest.raises(ValueError):
        validate_parameters(None, {}, True)
    validate_parameters({'action': 'add', 'rate': {'base': 3.888888, 'step': 1.111111}},
                        {'rate': {'type': 'integer'}}, True)
    with pytest.raises(ValueError):
        validate_parameters({'rate': True}, {'rate': {'type': 'integer'}}, False)


def test_database_failure_rolls_back_all_changes(editor, monkeypatch):
    from sqlalchemy import event
    from sqlalchemy.exc import SQLAlchemyError
    data = payload(get_editor(1))
    data['sections']['characters'][0]['character_name'] = '変更'
    data['sections']['forms'][0]['hp'] = 250
    def fail_form(conn, cursor, statement, parameters, context, many):
        if statement.startswith('UPDATE forms'):
            raise SQLAlchemyError('simulated failure')
    event.listen(db.engine, 'before_cursor_execute', fail_form)
    try:
        with pytest.raises(SQLAlchemyError):
            save_editor(1, data)
    finally:
        event.remove(db.engine, 'before_cursor_execute', fail_form)
    assert get_editor(1)['name'] == '猫'


@pytest.mark.parametrize('kind, name', [('toxic', '毒撃'), ('surge', '烈波')])
def test_resistance_schema_and_parameter_update(editor, kind, name):
    key = f'{kind}_damage_reduction_percent'
    schema = {key: {'name': f'{name}ダメージ軽減率', 'type': 'integer', 'unit': '%'}}
    with db.engine.begin() as c:
        c.execute(insert(editor['abilities']), {'ability_id': 48, 'ability_name': f'{name}ダメージ耐性',
            'parameter_schema': json.dumps(schema), 'is_deleted': '0'})
        c.execute(insert(editor['form_ability_talents']), {'character_id': 1, 'ability_id': 48,
            'talent_type': '001', 'parameter_values': json.dumps({'action': 'add',
                key: {'base': 0, 'step': 5}}), 'is_active': '1', 'is_deleted': '0'})
    doc = get_editor(1)
    assert next(o for o in doc['options']['ability_id'] if o['value'] == 48)['schema'] == schema
    data = payload(doc)
    data['sections']['form_ability_talents'][0]['parameter_values'][key] = {'base': 10, 'step': 6}
    saved = save_editor(1, data)
    assert payload(saved)['sections']['form_ability_talents'][0]['parameter_values'][key] == {'base': 10, 'step': 6}


@pytest.mark.parametrize('kind', ['slow', 'weaken'])
def test_effect_talent_schema_add_and_update(editor, kind):
    schema = {
        'activation_rate_percent': {'name': '発動確率', 'type': 'integer', 'unit': '%'},
        f'{kind}_duration_frames': {'name': '効果時間', 'type': 'integer', 'unit': 'F'},
    }
    if kind == 'weaken':
        schema['weaken_attack_reduction_percent'] = {'name': '低下率', 'type': 'integer', 'unit': '%'}
    with db.engine.begin() as c:
        c.execute(insert(editor['effects']), {'effect_id': 1, 'effect_name': kind,
            'parameter_schema': json.dumps(schema), 'is_deleted': '0'})
    doc = get_editor(1)
    assert next(o for o in doc['options']['effect_id'] if o['value'] == 1)['schema'] == schema
    data = payload(doc)
    assert data['sections']['form_effect_talents'] == []
    values = {'action': 'enhance', **{key: {'base': 0, 'step': 1} for key in schema}}
    data['sections']['form_effect_talents'].append({'id': None, 'effect_id': 1,
        'talent_type': '001', 'np_id': None, 'attack_order': None, 'parameter_values': values})
    saved = save_editor(1, data)
    data = payload(saved)
    data['sections']['form_effect_talents'][0]['parameter_values'][f'{kind}_duration_frames'] = {'base': 30, 'step': 9}
    updated = save_editor(1, data)
    assert payload(updated)['sections']['form_effect_talents'][0]['parameter_values'][f'{kind}_duration_frames'] == {'base': 30, 'step': 9}


@pytest.mark.parametrize('talent', [False, True])
def test_target_override_is_metadata_not_coefficient(talent):
    from app.services.character_editor import validate_parameters
    schema = {'target_override': {'type': 'array', 'items': {'type': 'integer'}}}
    for override in ([], [6, 4], None):
        values = {'target_override': override, **({'action': 'enhance'} if talent else {})}
        validate_parameters(values, schema, talent)
    validate_parameters({'action': 'enhance'} if talent else {}, schema, talent)
    for override in ({'base': 0, 'step': 1}, [True], [1.5], 0):
        with pytest.raises(ValueError):
            validate_parameters({'target_override': override, **({'action': 'add'} if talent else {})}, schema, talent)


@pytest.mark.parametrize('talent', [False, True])
def test_edit_target_override_roundtrip(editor, talent):
    with db.engine.begin() as c:
        c.execute(insert(editor['effects']), {'effect_id': 1, 'effect_name': '鈍足',
            'parameter_schema': json.dumps({'target_override': {'type': 'array', 'items': {'type': 'integer'}}}), 'is_deleted': '0'})
        c.execute(insert(editor['effect_targets']), [
            {'effect_target_id': 4, 'effect_target_name': 'メタル', 'is_deleted': '0'},
            {'effect_target_id': 6, 'effect_target_name': 'エイリアン', 'is_deleted': '0'}])
    key = 'form_effect_talents' if talent else 'form_effects'
    parameters = {'action': 'enhance'} if talent else {}
    row = {'id': None, 'effect_id': 1, 'attack_order': None, 'parameter_values': parameters}
    row.update({'talent_type': '001', 'np_id': None} if talent else {'form_id': 10})
    data = payload(get_editor(1))
    data['sections'][key].append(row)
    saved = save_editor(1, data)
    assert payload(saved)['sections'][key][0]['parameter_values']['target_override'] == []
    for targets in ([6, 4], [4], []):
        data = payload(saved)
        data['sections'][key][0]['parameter_values']['target_override'] = targets
        saved = save_editor(1, data)
        assert payload(saved)['sections'][key][0]['parameter_values']['target_override'] == targets
    data = payload(saved)
    data['sections'][key][0]['parameter_values']['target_override'] = [999]
    with pytest.raises(ValueError, match='マスタに存在しません'):
        save_editor(1, data)
    assert payload(get_editor(1))['sections'][key][0]['parameter_values']['target_override'] == []


@pytest.mark.parametrize('normal,plus,expected', [
    (None, None, (60, 70)), (50, None, (50, 70)),
    (None, 60, (60, 60)), (40, 10, (40, 10)), (None, 0, (60, 0)),
])
def test_level_override_save_and_clear(editor, normal, plus, expected):
    from app.services.level_limits import resolve_level_limits
    doc = get_editor(1)
    fields = {f['key']: f for f in doc['sections'][0]['fields']}
    for key, minimum in [('max_level', 1), ('max_plus', 0)]:
        assert fields[key]['nullable'] is True
        assert fields[key]['number'] is True
        assert fields[key]['min'] == minimum
    data = payload(doc)
    data['sections']['characters'][0].update(max_level=normal, max_plus=plus)
    save_editor(1, data)
    row = payload(get_editor(1))['sections']['characters'][0]
    assert (row['max_level'], row['max_plus']) == (normal, plus)
    limits = resolve_level_limits({**row, 'rarity_code': 'uber_rare'})
    assert (limits['max_level'], limits['max_plus']) == expected
    data = payload(get_editor(1))
    data['sections']['characters'][0].update(max_level=None, max_plus=None)
    save_editor(1, data)
    row = payload(get_editor(1))['sections']['characters'][0]
    assert row['max_level'] is None and row['max_plus'] is None


@pytest.mark.parametrize('key,value', [
    ('max_level', 0), ('max_level', -1), ('max_level', 1.5),
    ('max_level', True), ('max_level', '60'), ('max_level', 2147483648),
    ('max_plus', -1), ('max_plus', 1.5), ('max_plus', False), ('max_plus', '0'),
])
def test_invalid_level_override_rejects_entire_save(client, editor, key, value):
    data = payload(get_editor(1))
    data['sections']['characters'][0][key] = value
    data['sections']['forms'][0]['hp'] = 999
    response = client.put('/api/characters/1/editor', json=data, headers={'X-Character-Editor': '1'})
    assert response.status_code == 400
    saved = payload(get_editor(1))['sections']
    assert saved['characters'][0][key] is None
    assert saved['forms'][0]['hp'] == 100


def test_smallint_level_bound_is_used_for_display_and_save(editor, monkeypatch):
    from sqlalchemy import SmallInteger
    from app.services import character_editor
    editor['characters'].c.max_level.type = SmallInteger()
    editor['characters'].c.max_plus.type = SmallInteger()
    monkeypatch.setattr(character_editor, 'tables', lambda connection: editor)
    doc = get_editor(1)
    fields = {f['key']: f for f in doc['sections'][0]['fields']}
    assert fields['max_level']['max'] == fields['max_plus']['max'] == 32767
    for key in ('max_level', 'max_plus'):
        data = payload(get_editor(1))
        data['sections']['characters'][0][key] = 32768
        with pytest.raises(ValueError):
            save_editor(1, data)


@pytest.mark.parametrize('code', [1142, 1406, 'private database message'])
def test_editor_database_log_only_contains_safe_diagnostics(client, editor, monkeypatch, caplog, code):
    from sqlalchemy.exc import OperationalError
    from app.services import character_editor

    def fail(*args):
        raise OperationalError('private SQL', {'password': 'private password'}, Exception(code, 'private connection'))

    monkeypatch.setattr(character_editor, 'save_editor', fail)
    response = client.put('/api/characters/1/editor', json={}, headers={'X-Character-Editor': '1'})
    assert response.status_code == 500
    assert response.get_json() == {'error': '保存・取得に失敗しました。変更は保存されていません。'}
    assert 'OperationalError' in caplog.text
    assert f"code={code if type(code) is int else None}" in caplog.text
    assert 'method=PUT, character_id=1' in caplog.text
    assert 'private' not in caplog.text
    assert 'password' not in caplog.text


def test_api_validation_identifies_form_and_field_and_rolls_back(client, editor):
    data = payload(get_editor(1))
    data['sections']['characters'][0]['max_plus'] = 60
    data['sections']['forms'][0]['hp'] = -1
    response = client.put('/api/characters/1/editor', json=data, headers={'X-Character-Editor': '1'})
    assert response.status_code == 400
    assert response.get_json()['error'] == '形態・ステータス / 1行目 / 第3形態 / 体力: 0〜2147483647の整数を入力してください。'
    assert payload(get_editor(1))['sections']['characters'][0]['max_plus'] is None


@pytest.mark.parametrize('values,detail', [
    ({'action': 'add', 'rate': {'base': 0, 'step': None}}, '発動確率 / レベル増分: 有限の数値'),
    ({'action': 'add', 'rate': {'base': None, 'step': 1}}, '発動確率 / 基準値: 有限の数値'),
    ({'action': 'add'}, '未入力の項目: 発動確率'),
    ({'action': 'add', 'rate': {'base': 0, 'step': 1}, 'legacy': 10}, 'マスタにない項目: legacy'),
    ({'action': 'wrong', 'rate': {'base': 0, 'step': 1}}, '適用方法: 「追加」または「強化」'),
])
def test_api_validation_identifies_talent_and_parameter(client, editor, values, detail):
    from sqlalchemy import update
    with db.engine.begin() as c:
        c.execute(update(editor['abilities']).where(editor['abilities'].c.ability_id == 5).values(
            ability_name='クリティカル', parameter_schema=json.dumps({'rate': {'name': '発動確率', 'type': 'integer'}})))
    data = payload(get_editor(1))
    data['sections']['form_ability_talents'].append({'id': None, 'ability_id': 5,
        'talent_type': '001', 'np_id': None, 'attack_order': None, 'parameter_values': values})
    response = client.put('/api/characters/1/editor', json=data, headers={'X-Character-Editor': '1'})
    assert response.status_code == 400
    error = response.get_json()['error']
    assert '本能の特殊能力 / 1行目 / クリティカル' in error
    assert detail in error
    assert payload(get_editor(1))['sections']['form_ability_talents'] == []


def test_api_validation_identifies_missing_selection_and_required_field(client, editor):
    for field, value, label, reason in [('ability_id', 999, '特殊能力', '選び直して'),
                                       ('form_id', None, '対象形態', '入力が必要')]:
        data = payload(get_editor(1))
        row = {'id': None, 'form_id': 10, 'ability_id': 5, 'parameter_values': {'rate': 20}}
        row[field] = value
        data['sections']['form_abilities'].append(row)
        response = client.put('/api/characters/1/editor', json=data, headers={'X-Character-Editor': '1'})
        assert response.status_code == 400
        assert label in response.get_json()['error']
        assert reason in response.get_json()['error']


def test_unexpected_value_error_does_not_expose_internal_details(client, editor, monkeypatch):
    from app.services import character_editor
    def fail(*args):
        raise ValueError('private connection credentials')
    monkeypatch.setattr(character_editor, 'save_editor', fail)
    response = client.put('/api/characters/1/editor', json={}, headers={'X-Character-Editor': '1'})
    assert response.status_code == 400
    assert 'private' not in response.get_json()['error']


def test_existing_talent_rounding_is_preserved_when_editing(client, editor):
    from sqlalchemy import update
    schema = {'activation_rate_percent': {'name': '発動確率', 'type': 'integer'},
              'wave_level': {'name': '波動レベル', 'type': 'integer'}}
    values = {'action': 'add', 'activation_rate_percent': {'base': 0.0, 'step': 2.0, 'rounding': 'half_up'},
              'wave_level': {'base': 2, 'step': 0}}
    with db.engine.begin() as c:
        c.execute(update(editor['abilities']).where(editor['abilities'].c.ability_id == 5).values(
            ability_name='波動攻撃', parameter_schema=json.dumps(schema)))
        c.execute(insert(editor['form_ability_talents']), {'character_id': 1, 'ability_id': 5,
            'talent_type': '001', 'parameter_values': json.dumps(values), 'is_active': '1', 'is_deleted': '0'})
    data = payload(get_editor(1))
    data['sections']['form_ability_talents'][0]['parameter_values']['activation_rate_percent']['step'] = 3
    response = client.put('/api/characters/1/editor', json=data, headers={'X-Character-Editor': '1'})
    assert response.status_code == 200
    saved = payload(get_editor(1))['sections']['form_ability_talents'][0]['parameter_values']
    assert saved['activation_rate_percent'] == {'base': 0.0, 'step': 3, 'rounding': 'half_up'}
    assert saved['wave_level'] == values['wave_level']


@pytest.mark.parametrize('extra,reason', [
    ({'rounding': 'floor'}, '丸め指定'), ({'rounding': None}, '丸め指定'),
    ({'unexpected': 1}, '未対応の設定項目'),
])
def test_talent_coefficient_metadata_is_validated(extra, reason):
    from app.services.character_editor import validate_parameters
    with pytest.raises(ValueError, match=reason):
        validate_parameters({'action': 'add', 'rate': {'base': 0, 'step': 2, **extra}},
                            {'rate': {'name': '発動確率', 'type': 'integer'}}, True)


def test_add_multiple_forms_and_configure_ability(editor):
    doc = get_editor(1)
    assert next(s for s in doc['sections'] if s['key'] == 'forms')['can_add']
    data = payload(doc)
    template = data['sections']['forms'][0]
    for number in (4, 5, 8):
        data['sections']['forms'].append({**template, 'id': None, 'form_number': number,
                                         'form_name': f'形態{number}', 'hp': number * 100})
    saved = save_editor(1, data)
    forms = payload(saved)['sections']['forms']
    assert [r['form_number'] for r in forms] == [3, 4, 5, 8]
    assert len({r['id'] for r in forms}) == 4
    assert all(r['id'] is not None for r in forms)
    assert saved['options']['form_id'][-1] == {'value': forms[-1]['id'], 'label': '形態8'}
    data = payload(saved)
    data['sections']['form_abilities'].append({'id': None, 'form_id': forms[-1]['id'],
                                             'ability_id': 5, 'parameter_values': {'rate': 20}})
    save_editor(1, data)
    with db.engine.connect() as c:
        row = c.execute(select(editor['forms']).where(editor['forms'].c.form_id == forms[-1]['id'])).mappings().one()
        assert row['character_id'] == 1
        assert row['is_active'] == '1' and row['is_deleted'] == '0'
        assert row['created_by'] == 'character-editor'
    assert len(payload(get_editor(2))['sections']['forms']) == 0


@pytest.mark.parametrize('number', [0, -1, 1.5, True, None, '4', 2147483648, 3])
def test_invalid_new_form_rolls_back(editor, number):
    data = payload(get_editor(1))
    data['sections']['characters'][0]['character_name'] = '変更'
    data['sections']['forms'].append({**data['sections']['forms'][0], 'id': None, 'form_number': number})
    with pytest.raises(ValueError, match='形態番号'):
        save_editor(1, data)
    assert get_editor(1)['name'] == '猫'
    assert len(payload(get_editor(1))['sections']['forms']) == 1


def test_duplicate_new_and_reserved_form_numbers(editor):
    data = payload(get_editor(1))
    new = {**data['sections']['forms'][0], 'id': None, 'form_number': 4}
    data['sections']['forms'].extend([new, dict(new)])
    with pytest.raises(ValueError, match='既に使われています'):
        save_editor(1, data)
    with db.engine.begin() as c:
        c.execute(insert(editor['forms']), {'character_id': 1, 'form_number': 4,
                  'form_name': '削除済み', 'is_deleted': '1', 'is_active': '0'})
    data = payload(get_editor(1))
    data['sections']['forms'].append(new)
    with pytest.raises(ValueError, match='既に使われています'):
        save_editor(1, data)


def test_existing_form_cannot_be_renumbered_or_deleted(editor):
    data = payload(get_editor(1))
    data['sections']['forms'][0]['form_number'] = 4
    with pytest.raises(ValueError, match='変更できません'):
        save_editor(1, data)
    data = payload(get_editor(1))
    data['sections']['forms'] = []
    with pytest.raises(ValueError, match='削除できません'):
        save_editor(1, data)
