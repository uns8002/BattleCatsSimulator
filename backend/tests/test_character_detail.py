from contextlib import nullcontext

from app.services import character_detail
from app.services.character_detail_queries import QUERIES


def test_form_query_returns_required_level():
    from sqlalchemy import create_engine, text

    columns = ('form_id character_id form_number form_name form_short_name hp attack_power '
               'knockbacks movement_speed attack_range attack_frequency_frames '
               'attack_startup_frames respawn_frames production_cost image_id '
               'description_body game_version_id is_active is_deleted required_level').split()
    with create_engine('sqlite://').begin() as connection:
        connection.execute(text('CREATE TABLE forms (' + ', '.join(columns) + ')'))
        connection.execute(text('CREATE TABLE image_assets (image_id, storage_key, is_deleted)'))
        connection.execute(text('CREATE TABLE game_versions (game_version_id, game_version, is_deleted)'))
        connection.execute(text("INSERT INTO forms (form_id, character_id, form_number, is_active, is_deleted) VALUES (1, 138, 3, '1', 0)"))
        assert character_detail.fetch_rows(connection, 2, 138)[0]['required_level'] is None
        connection.execute(text('UPDATE forms SET required_level = 40'))
        assert character_detail.fetch_rows(connection, 2, 138)[0]['required_level'] == 40
        connection.execute(text('UPDATE forms SET required_level = 0'))
        assert character_detail.fetch_rows(connection, 2, 138)[0]['required_level'] == 0


def test_character_talents_are_returned_once_without_form_id(app, monkeypatch):
    rows = {
        1: [{'character_id': 138, 'rarity_code': 'uber_rare', 'max_level': None, 'max_plus': 0}],
        2: [{'form_id': 393}, {'form_id': 394}],
        7: [{'character_id': 138, 'talent_id': 1, 'np_id': None, 'max_level': None,
             **{f'lv{i}': None for i in range(1, 11)}}],
        4: [{'form_id': 393, 'parameter_values': {'target_override': [6]}}],
        8: [],
        11: [{'form_id': 394, 'form_combo_id': 5, 'form_combo_name': 'コンボ', 'effect_size': '001'}],
        10: [{'effect_target_id': 6, 'effect_target_code': 'alien', 'effect_target_short_name': 'エ'}],
        9: [{'character_id': 138, 'talent_id': 2, 'np_id': 1, 'max_level': 2,
             **{f'lv{i}': 15 for i in range(1, 11)}}],
    }
    monkeypatch.setattr(character_detail, 'fetch_rows',
                        lambda connection, number, character_id: [dict(row) for row in rows.get(number, [])])
    with app.app_context():
        monkeypatch.setattr(character_detail.db.engine, 'connect', lambda: nullcontext(None))
        result = character_detail.get_character_detail(138)
        assert result['level_limits'] == {'max_level': 60, 'max_plus': 0, 'max_total_level': 60}
        assert result['effect_target_master'] == rows[10]
        assert result['forms'][0]['effects'][0]['parameter_values']['target_override'] == [6]
        assert all('talents' not in form for form in result['forms'])
        assert result['forms'][0]['combos'] == []
        assert result['forms'][1]['combos'][0]['form_combo_id'] == 5
        assert len(result['talents']['effect_targets']) == 1
        assert result['talents']['abilities'][0]['np_costs'] == [15, 15]
        assert 'form_id' not in result['talents']['abilities'][0]
        rows[2] = []
        rows[4] = []
        rows[11] = []
        assert character_detail.get_character_detail(138)['talents'] == result['talents']
    for number in (7, 8, 9):
        sql = str(QUERIES[number])
        assert 't.character_id = :character_id' in sql
        assert 'form_id' not in sql
        assert 'JOIN forms' not in sql


def test_combo_query_matches_all_five_slots_and_excludes_deleted(app, monkeypatch):
    from sqlalchemy import create_engine, text

    with create_engine('sqlite://').begin() as connection:
        connection.execute(text('CREATE TABLE forms (form_id INT, character_id INT, is_active TEXT, is_deleted TEXT, image_id INT, form_name TEXT)'))
        connection.execute(text('CREATE TABLE combo (combo_id INT, combo_name TEXT, combo_short_name TEXT, is_deleted TEXT)'))
        connection.execute(text('''CREATE TABLE form_combo (
            form_combo_id INT, form_combo_name TEXT, combo_id INT, effect_size TEXT,
            form_id_1 INT, form_id_2 INT, form_id_3 INT, form_id_4 INT, form_id_5 INT, is_deleted TEXT)'''))
        connection.execute(text("INSERT INTO forms VALUES (10, 1, '1', '0', 1, 'ネコ'), (20, 1, '1', '0', NULL, '形態'), (30, 2, '1', '0', NULL, '形態'), (40, 1, '0', '0', NULL, '形態'), (50, 1, '1', '1', NULL, '削除')"))
        connection.execute(text('ALTER TABLE forms ADD COLUMN form_number INT DEFAULT 1'))
        connection.execute(text('UPDATE forms SET form_number = 2 WHERE form_id = 10'))
        # 上位形態のIDの大小ではなく、同一キャラクターの形態番号で判定する。
        connection.execute(text("INSERT INTO forms VALUES (5, 1, '1', '0', NULL, '第三形態', 3)"))
        connection.execute(text("INSERT INTO combo VALUES (1, '攻撃力', '攻撃', '0'), (2, '体力', '体力', '1')"))
        connection.execute(text('ALTER TABLE combo ADD COLUMN parameter_values TEXT'))
        connection.execute(text('UPDATE combo SET parameter_values = :value'), {'value': '{"unit":"percent","small":10,"medium":15}'})
        connection.execute(text('CREATE TABLE image_assets (image_id INT, storage_key TEXT, is_deleted TEXT)'))
        connection.execute(text("INSERT INTO image_assets VALUES (1, 'allies/test.png', '0')"))
        for slot in range(1, 6):
            ids = [10 if i == slot else None for i in range(1, 6)]
            connection.execute(text('INSERT INTO form_combo VALUES (:id, :name, 1, \'001\', :f1, :f2, :f3, :f4, :f5, \'0\')'),
                               {'id': slot, 'name': f'コンボ{slot}', **{f'f{i}': ids[i-1] for i in range(1, 6)}})
        connection.execute(text("""INSERT INTO form_combo VALUES
            (6, '複数形態', 1, '002', 10, 10, 20, 30, NULL, '0'),
            (7, '削除済み', 1, '001', 10, NULL, NULL, NULL, NULL, '1'),
            (8, '削除マスタ', 2, '001', 10, NULL, NULL, NULL, NULL, '0'),
            (9, '無効形態', 1, '001', 40, 50, NULL, NULL, NULL, '0')"""))
        rows = connection.execute(QUERIES[11], {'character_id': 1}).mappings().all()
        assert [(r['form_id'], r['form_combo_id']) for r in rows] == (
            [(5, i) for i in range(1, 7)] + [(10, i) for i in range(1, 7)] + [(20, 6)])
        assert rows[0]['effect_size'] == '001'
        assert rows[0]['parameter_values'] == '{"unit":"percent","small":10,"medium":15}'

        members = connection.execute(QUERIES[12], {'character_id': 1}).mappings().all()
        shared = [m for m in members if m['form_combo_id'] == 6]
        assert [m['form_id'] for m in shared] == [10, 10, 20, 30]
        assert [m['slot_number'] for m in shared] == [1, 2, 3, 4]
        assert shared[0]['image_url'] == 'allies/test.png'
        assert shared[-1]['image_url'] is None
        assert [m['character_id'] for m in shared] == [1, 1, 1, 2]

        from app.services import combo_settings
        with app.app_context():
            monkeypatch.setattr(combo_settings.db.engine, 'connect', lambda: nullcontext(connection))
            catalog = combo_settings.get_combos()
        assert [combo['form_combo_id'] for combo in catalog] == list(range(1, 7))
        assert catalog[0]['parameter_values']['small'] == 10
        assert len(catalog[-1]['members']) == 4
        assert catalog[0]['members'][0]['image_url'] == 'allies/test.png'
