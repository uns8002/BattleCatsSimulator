import json

import pytest
from sqlalchemy import Column, DateTime, Integer, MetaData, String, Table, create_engine, select

from tools.data_collection.form_combos import SPECIAL_COMBOS, SIZES, parse_combos, register, resolve


def sample():
    entry = {'form_combo_name': 'テスト', 'source_effect': 'キャラクターの攻撃力',
             'source_size': '小', 'members': [{'form_name': 'ネコ', 'form_number': 1, 'source_character_id': '999'}]}
    forms = [{'form_id': 42, 'character_id': 7, 'form_name': 'ネコ', 'form_number': 1, 'is_deleted': '0', 'is_active': '1'}]
    characters = [{'character_id': 7, 'is_deleted': '0'}]
    masters = [{'combo_id': 11, 'combo_code': 'attack', 'is_deleted': '0', 'parameter_values': '{"small":10}'}]
    return [entry], forms, characters, masters


def test_resolve_uses_database_ids_and_null_padding():
    rows, errors = resolve(*sample())
    assert not errors
    assert rows == [{'form_combo_name': 'テスト', 'combo_id': 11, 'effect_size': '001',
                     'form_id_1': 42, 'form_id_2': None, 'form_id_3': None, 'form_id_4': None, 'form_id_5': None}]


@pytest.mark.parametrize('failure', ['ambiguous', 'wrong_form', 'deleted_character', 'broken_json', 'missing_key', 'unknown_size', 'unknown_effect'])
def test_unresolved_is_never_registered(failure):
    entries, forms, characters, masters = sample()
    if failure == 'ambiguous':
        forms.append({**forms[0], 'form_id': 43})
    elif failure == 'wrong_form':
        forms[0]['form_number'] = 2
    elif failure == 'deleted_character':
        characters[0]['is_deleted'] = '1'
    elif failure == 'broken_json':
        masters[0]['parameter_values'] = '{"u'
    elif failure == 'missing_key':
        masters[0]['parameter_values'] = '{}'
    elif failure == 'unknown_size':
        entries[0]['source_size'] = '未定義'
    else:
        entries[0]['source_effect'] = '不明'
    rows, errors = resolve(entries, forms, characters, masters)
    assert not rows
    assert len(errors) == 1


@pytest.mark.parametrize('name', SPECIAL_COMBOS)
def test_special_combos_use_dedicated_master_and_size(name):
    entries, forms, characters, masters = sample()
    master_id, size = SPECIAL_COMBOS[name]
    entries[0].update(form_combo_name=name, source_size=size)
    masters.append({'combo_id': master_id, 'combo_code': 'dedicated', 'is_deleted': '0',
                    'parameter_values': json.dumps({SIZES[size][1]: True})})
    rows, errors = resolve(entries, forms, characters, masters)
    assert not errors
    assert rows[0]['combo_id'] == master_id
    assert rows[0]['effect_size'] == SIZES[size][0]
    masters[-1]['parameter_values'] = '{}'
    assert resolve(entries, forms, characters, masters)[0] == []


def test_special_master_repairs_only_add_verified_ultimate():
    from tools.data_collection.special_form_combos import repaired_masters
    entries = [{'form_combo_name': name, 'source_effect_text': effect + '【究極】+400%'}
               for name, effect in [('最高の友達', '「魔女キラー」効果'), ('今度こそ君を幸せに', '「使徒キラー」効果')]]
    masters = [{'combo_id': i, 'parameter_values': '{"unit":"percent","small":10}'} for i in (23, 24)]
    updated, repairs = repaired_masters(entries, masters)
    assert len(repairs) == 2
    assert all(json.loads(m['parameter_values']) == {'unit': 'percent', 'small': 10, 'ultimate': 400} for m in updated)
    assert repaired_masters(entries, updated)[1] == []
    assert 'ultimate' not in masters[0]['parameter_values']


def test_parser_checks_completeness_and_ignores_secondary_name():
    html = '''<div class="combo-hero">1 コンボ 1 キャラ参照</div>
    <article id="combo-9" class="combo-card">
      <span class="combo-card__headline-title">日本語名<span class="combo-card__secondary-name"> / 別名</span></span>
      <span class="combo-card__headline-effect">研究力【大】-30%</span>
      <div class="combo-card__chips"><span class="cat-chip--strong">1 体</span><span>未来編 第3章</span></div>
      <a class="combo-member" href="cats1.php?catid=999&amp;lang=ja">
        <p class="combo-member__title">ネコ</p><p class="combo-member__meta">形態 3</p>
      </a>
    </article>'''
    result = parse_combos(html)
    assert result[0]['form_combo_name'] == '日本語名'
    assert result[0]['members'][0]['form_number'] == 3
    with pytest.raises(ValueError, match='総コンボ件数'):
        parse_combos(html.replace('1 コンボ', '2 コンボ'))
    with pytest.raises(ValueError, match='メンバー件数'):
        parse_combos(html.replace('1 体', '2 体'))


def test_register_preserves_id_is_idempotent_and_rolls_back():
    engine = create_engine('sqlite://')
    metadata = MetaData()
    table = Table('form_combo', metadata, Column('form_combo_id', Integer, primary_key=True),
                  Column('form_combo_name', String, unique=True), Column('combo_id', Integer),
                  Column('effect_size', String), *[Column(f'form_id_{i}', Integer) for i in range(1, 6)],
                  Column('is_deleted', String), Column('created_by', String), Column('updated_by', String),
                  Column('created_at', DateTime), Column('updated_at', DateTime))
    metadata.create_all(engine)
    rows, _ = resolve(*sample())
    with engine.begin() as connection:
        assert register(connection, table, rows)['inserted'] == 1
        original = dict(connection.execute(select(table)).mappings().one())
        assert register(connection, table, rows)['unchanged'] == 1
        assert dict(connection.execute(select(table)).mappings().one()) == original
        rows[0]['effect_size'] = '002'
        assert register(connection, table, rows)['updated'] == 1
        assert connection.execute(select(table.c.form_combo_id)).scalar_one() == original['form_combo_id']
    with pytest.raises(RuntimeError):
        with engine.begin() as connection:
            register(connection, table, [{**rows[0], 'form_combo_name': 'ロールバック'}])
            raise RuntimeError('transaction failure')
    with engine.connect() as connection:
        assert len(connection.execute(select(table)).all()) == 1
