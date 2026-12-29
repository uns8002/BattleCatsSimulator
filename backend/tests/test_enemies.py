import pytest
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError

from app.extensions import db


@pytest.fixture
def enemy_db(app):
    with app.app_context(), db.engine.begin() as c:
        c.execute(text('''CREATE TABLE enemies (
            enemy_id INTEGER PRIMARY KEY, enemy_name TEXT, enemy_short_name TEXT, image_id INTEGER,
            hp INTEGER, attack_power INTEGER, knockbacks INTEGER, movement_speed INTEGER,
            attack_frequency_frames INTEGER, attack_startup_frames INTEGER, attack_range INTEGER,
            drop_money INTEGER, description_body TEXT, game_version_id INTEGER,
            is_active TEXT, is_deleted TEXT)'''))
        c.execute(text('CREATE TABLE image_assets (image_id INTEGER, storage_key TEXT, is_deleted TEXT)'))
        c.execute(text('CREATE TABLE game_versions (game_version_id INTEGER, game_version TEXT, is_deleted TEXT)'))
        c.execute(text("INSERT INTO image_assets VALUES (10, 'enemies/en_md_1.png', '0'), (11, 'enemies/en_md_2.png', '1')"))
        c.execute(text("INSERT INTO game_versions VALUES (1, '1.0.0', '0'), (2, '2.0.0', '1')"))
        for eid, active, deleted in [(1, '1', '0'), (2, '1', '0'), (3, '0', '0'), (4, '1', '1')]:
            c.execute(text('''INSERT INTO enemies VALUES
                (:id, :name, NULL, :image, 90, 8, 3, 5, 47, 8, 110, 0, NULL, :version, :active, :deleted)'''),
                dict(id=eid, name=f'敵{eid}', image=eid + 9, version=eid, active=active, deleted=deleted))


def test_list_filters_and_images(client, enemy_db):
    response = client.get('/api/enemies')
    assert response.status_code == 200
    assert response.json == [
        dict(enemy_id=1, enemy_name='敵1', enemy_short_name=None, image_url='enemies/en_md_1.png'),
        dict(enemy_id=2, enemy_name='敵2', enemy_short_name=None, image_url=None),
    ]


def test_detail_preserves_frames_zero_and_unknown(client, enemy_db):
    data = client.get('/api/enemies/1').json
    assert data['stats']['attack_frequency_frames'] == 47
    assert data['stats']['attack_startup_frames'] == 8
    assert data['stats']['drop_money'] == 0
    assert data['game_version_name'] == '1.0.0'
    assert data['attributes'] is None and data['abilities'] is None
    assert data['description_body'] is None
    assert client.get('/api/enemies/2').json['game_version_name'] is None


@pytest.mark.parametrize('enemy_id', ['0', '-1', 'abc', '１', '2147483648', '1 OR 1=1'])
def test_bad_id(client, enemy_id):
    assert client.get('/api/enemies/' + enemy_id).status_code == 400


@pytest.mark.parametrize('enemy_id', [3, 4, 99])
def test_not_found(client, enemy_db, enemy_id):
    assert client.get(f'/api/enemies/{enemy_id}').status_code == 404


def test_query_error_does_not_expose_sql(client, monkeypatch):
    def fail(*args):
        raise SQLAlchemyError('secret SQL/password')
    monkeypatch.setattr('app.routes.enemies.get_enemies', fail)
    monkeypatch.setattr('app.routes.enemies.get_enemy', fail)
    for path in ['/api/enemies', '/api/enemies/1']:
        response = client.get(path)
        assert response.status_code == 500
        assert 'secret' not in response.get_data(as_text=True)
