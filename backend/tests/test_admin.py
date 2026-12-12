import pytest
from itsdangerous import TimestampSigner

from app import create_app
from app.routes.admin import COOKIE, SESSION_SECONDS

ORIGIN = 'https://example.test'
KEY = 'test-only-random-key-' + 'a' * 32
HEADERS = {'Origin': ORIGIN, 'X-Character-Editor': '1'}


@pytest.fixture
def admin_app(monkeypatch):
    monkeypatch.setenv('APP_ENV', 'production')
    monkeypatch.setenv('ADMIN_KEY', KEY)
    monkeypatch.setenv('ADMIN_ORIGIN', ORIGIN)
    for name, value in {'DB_HOST': 'localhost', 'DB_PORT': '3306', 'DB_NAME': 'test', 'DB_USER': 'test', 'DB_PASSWORD': 'test'}.items():
        monkeypatch.setenv(name, value)
    return create_app({'TESTING': True, 'SQLALCHEMY_DATABASE_URI': 'sqlite:///:memory:'})


def unlock(client, key=KEY, headers=None):
    return client.post('/api/admin/session', base_url=ORIGIN, headers=HEADERS if headers is None else headers, json={'key': key})


def test_session_lifecycle_and_editor_protection(admin_app, monkeypatch):
    client = admin_app.test_client()
    monkeypatch.setattr('app.services.character_editor.get_editor', lambda identifier: {'character_id': identifier})
    writes = []
    monkeypatch.setattr('app.services.character_editor.save_editor', lambda identifier, body: writes.append(body) or {'saved': True})
    url = '/api/characters/1/editor'
    assert client.get(url, base_url=ORIGIN).status_code == 403
    assert client.put(url, base_url=ORIGIN, json={}, headers=HEADERS).status_code == 403
    assert unlock(client, 'wrong').status_code == 401
    response = unlock(client)
    assert response.status_code == 200
    cookie = response.headers['Set-Cookie']
    assert all(value in cookie for value in ('HttpOnly', 'Secure', 'SameSite=Strict', 'Path=/api', f'Max-Age={SESSION_SECONDS}'))
    assert KEY not in cookie
    assert response.headers['Cache-Control'] == 'no-store'
    assert client.get('/api/admin/session', base_url=ORIGIN).json['can_edit']
    assert client.get(url, base_url=ORIGIN).json == {'character_id': 1}
    for headers in ({}, {'Origin': 'https://evil.test', 'X-Character-Editor': '1'}, {'Origin': ORIGIN}):
        assert client.put(url, base_url=ORIGIN, json={}, headers=headers).status_code == 403
    assert writes == []
    assert client.put(url, base_url=ORIGIN, json={}, headers=HEADERS).status_code == 200
    assert len(writes) == 1
    assert client.delete('/api/admin/session', base_url=ORIGIN, headers=HEADERS, json={}).status_code == 200
    assert not client.get('/api/admin/session', base_url=ORIGIN).json['can_edit']
    assert client.get(url, base_url=ORIGIN).status_code == 403


def test_tampering_expiry_and_key_rotation(admin_app, monkeypatch):
    client = admin_app.test_client()
    client.set_cookie(COOKIE, 'forged', domain='example.test', path='/api')
    assert not client.get('/api/admin/session', base_url=ORIGIN).json['can_edit']
    with monkeypatch.context() as clock:
        clock.setattr(TimestampSigner, 'get_timestamp', lambda self: 1000)
        assert unlock(client).status_code == 200
        clock.setattr(TimestampSigner, 'get_timestamp', lambda self: 1000 + SESSION_SECONDS + 1)
        assert not client.get('/api/admin/session', base_url=ORIGIN).json['can_edit']
    unlock(client)
    admin_app.config['ADMIN_KEY'] = 'rotated-' + KEY
    assert not client.get('/api/admin/session', base_url=ORIGIN).json['can_edit']


def test_unlock_csrf_rate_limit_and_invalid_body(admin_app):
    client = admin_app.test_client()
    assert unlock(client, headers={}).status_code == 403
    assert unlock(client, headers={**HEADERS, 'Origin': 'https://evil.test'}).status_code == 403
    assert client.post('/api/admin/session', base_url=ORIGIN, headers=HEADERS, json=[]).status_code == 401
    for _ in range(9):
        assert unlock(client, 'wrong').status_code == 401
    response = unlock(client)
    assert response.status_code == 429 and response.headers['Retry-After'] == '60'


def test_local_development_and_unconfigured(client):
    assert client.get('/api/admin/session').json['can_edit']
    assert not client.get('/api/admin/session', base_url='https://public.test').json['can_edit']
    assert client.post('/api/admin/session', json={'key': KEY}).status_code == 404


@pytest.mark.parametrize('name,value', [('ADMIN_KEY', 'short'), ('ADMIN_ORIGIN', ''), ('ADMIN_ORIGIN', 'http://example.test'), ('ADMIN_ORIGIN', 'https://example.test/')])
def test_invalid_admin_configuration(admin_app, monkeypatch, name, value):
    monkeypatch.setenv(name, value)
    with pytest.raises(ValueError, match='ADMIN_'):
        create_app({'TESTING': True, 'SQLALCHEMY_DATABASE_URI': 'sqlite:///:memory:'})
