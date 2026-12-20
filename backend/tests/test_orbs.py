import pytest
from sqlalchemy import create_engine, text
from app.services.character_detail import resolve_orb_slots, fetch_rows


@pytest.mark.parametrize('explicit,types,expected', [
    (None, [], 0), (None, ['001'], 1), (None, ['002'], 2),
    (None, ['001', '002'], 2), (0, ['002'], 0), (1, ['002'], 1), (2, [], 2),
])
def test_slots(explicit, types, expected):
    for kind in ('effect_targets', 'effects', 'abilities'):
        character = {'orb_slots': explicit, 'talents': {kind: [{'talent_type': t} for t in types]}}
        assert resolve_orb_slots(character) == expected


def test_orb_catalog_filters_and_nullable_images():
    with create_engine('sqlite://').begin() as c:
        for ddl in [
            'CREATE TABLE orb_types (orb_type_id, orb_type_code, orb_type_name, orb_type_short_name, parameter_schema, is_deleted)',
            'CREATE TABLE orbs (orb_id, orb_type_id, effect_target_id, orb_rank_id, parameter_values, image_id, game_version_id, is_active, is_deleted)',
            'CREATE TABLE category_values (group_id, value_id, value_name, is_deleted)',
            'CREATE TABLE effect_targets (effect_target_id, is_deleted)',
            'CREATE TABLE image_assets (image_id, storage_key, is_deleted)',
            'CREATE TABLE game_versions (game_version_id, game_version, is_deleted)',
        ]:
            c.execute(text(ddl))
        c.execute(text("INSERT INTO orb_types VALUES (1, 'attack_up', 'ダメージアップ', 'ダメージ', '{}', '0'), (2, 'deleted', '', '', '{}', '1')"))
        c.execute(text("INSERT INTO category_values VALUES ('007', '001', 'S', '0'), ('007', '002', 'A', '1')"))
        c.execute(text("INSERT INTO effect_targets VALUES (10, '0'), (11, '1')"))
        for orb_id, type_id, target, rank, active, deleted in [
            (1, 1, None, '001', '1', '0'), (2, 1, 10, '001', '1', '0'),
            (3, 1, 11, '001', '1', '0'), (4, 2, None, '001', '1', '0'),
            (5, 1, None, '001', '0', '0'), (6, 1, None, '001', '1', '1'),
            (7, 1, None, '002', '1', '0'),
        ]:
            c.execute(text('INSERT INTO orbs VALUES (:id, :type, :target, :rank, :params, NULL, NULL, :active, :deleted)'),
                      dict(id=orb_id, type=type_id, target=target, rank=rank, params='{"base_attack_add_percent":500}', active=active, deleted=deleted))
        result = fetch_rows(c, 14, 1)
        assert [o['orb_id'] for o in result] == [1, 2]
        assert [o['effect_target_id'] for o in result] == [None, 10]
        assert result[0]['parameter_values']['base_attack_add_percent'] == 500
        assert all(o['image_url'] is None for o in result)
        assert len(fetch_rows(c, 13, 1)) == 1
        assert fetch_rows(c, 15, 1) == [{'orb_rank_id': '001', 'orb_rank_name': 'S'}]


def test_details_use_existing_talents_and_constant_query_count(app, monkeypatch):
    from contextlib import nullcontext
    from app.services import character_detail
    calls = []

    def fetch(connection, number, character_id):
        calls.append(number)
        if number == 1:
            return [{'character_id': 1, 'orb_slots': None, 'rarity_code': 'uber_rare', 'max_level': None, 'max_plus': None}]
        if number == 2:
            return [{'form_id': i} for i in range(1, 5)]
        if number == 8:
            return [{'talent_id': 1, 'talent_type': '002', 'np_id': None, 'max_level': None,
                     **{f'lv{i}': None for i in range(1, 11)}}]
        return []

    monkeypatch.setattr(character_detail, 'fetch_rows', fetch)
    with app.app_context():
        monkeypatch.setattr(character_detail.db.engine, 'connect', lambda: nullcontext(None))
        result = character_detail.get_character_detail(1)
    assert result['resolved_orb_slots'] == 2
    assert sorted(calls) == list(range(1, 16))
