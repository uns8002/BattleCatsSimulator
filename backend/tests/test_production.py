import importlib.util
from pathlib import Path

import pytest
from werkzeug.test import Client
from werkzeug.wrappers import Response

from app import create_app
from app.config import DB_VARIABLES
from app.passenger import ApiMountAdapter


@pytest.fixture
def production(monkeypatch):
    monkeypatch.setenv('APP_ENV', 'production')
    monkeypatch.delenv('LOG_LEVEL', raising=False)
    for key, value in zip(DB_VARIABLES, ('127.0.0.1', '3306', 'mock_only', 'mock', 'secret-sentinel')):
        monkeypatch.setenv(key, value)
    import pymysql
    monkeypatch.setattr(pymysql, 'connect', lambda *a, **k: pytest.fail('Real DB access forbidden'))


def make_app():
    return create_app({'TESTING': True, 'SQLALCHEMY_DATABASE_URI': 'sqlite:///:memory:', 'DEBUG': True})


def test_production_no_editor_and_debug(production):
    app = make_app()
    app.debug = True  # Flask CLI --debug must not override production.
    assert not app.debug
    assert not app.config['EDITOR_ENABLED']
    assert not any('editor' in rule.rule for rule in app.url_map.iter_rules())
    client = app.test_client()
    assert client.get('/api/health').json == {'status': 'ok'}
    for method in ('GET', 'PUT', 'POST', 'OPTIONS'):
        assert client.open('/api/characters/1/editor', method=method).status_code == 404


def test_missing_app_env_is_safe(production, monkeypatch):
    monkeypatch.delenv('APP_ENV')
    app = make_app()
    assert app.config['APP_ENV'] == 'production'
    assert not app.debug and not app.config['EDITOR_ENABLED']


@pytest.mark.parametrize('value', ['', 'prod', 'Production', ' development '])
def test_invalid_mode(production, monkeypatch, value):
    monkeypatch.setenv('APP_ENV', value)
    with pytest.raises(ValueError, match='APP_ENV'):
        make_app()


@pytest.mark.parametrize('key', DB_VARIABLES)
def test_missing_production_db_variable(production, monkeypatch, key):
    monkeypatch.delenv(key)
    with pytest.raises(ValueError) as error:
        make_app()
    assert key in str(error.value)
    assert 'secret-sentinel' not in str(error.value)


@pytest.mark.parametrize('value', ['DEBUG', 'invalid'])
def test_production_logging_rejects_unsafe_values(production, monkeypatch, value):
    monkeypatch.setenv('LOG_LEVEL', value)
    with pytest.raises(ValueError, match='LOG_LEVEL'):
        make_app()


@pytest.mark.parametrize('script,path', [('', '/api/health'), ('/api', '/health'), ('/api', '/api/health'), ('/api/', '/health')])
def test_passenger_paths(production, script, path):
    client = Client(ApiMountAdapter(make_app()), Response)
    assert client.get(path, environ_overrides={'SCRIPT_NAME': script}).json == {'status': 'ok'}
    assert client.get('/api/api/health').status_code == 404
    assert client.get('/characters/1/editor', environ_overrides={'SCRIPT_NAME': '/api'}).status_code == 404


def test_passenger_entrypoint(production):
    path = Path(__file__).resolve().parents[2] / 'passenger_wsgi.py'
    spec = importlib.util.spec_from_file_location('release_wsgi', path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    assert Client(module.application, Response).get('/health', environ_overrides={'SCRIPT_NAME': '/api'}).status_code == 200


def test_passenger_rejects_development(monkeypatch):
    path = Path(__file__).resolve().parents[2] / 'passenger_wsgi.py'
    spec = importlib.util.spec_from_file_location('release_wsgi', path)
    with pytest.raises(RuntimeError, match='APP_ENV=production'):
        spec.loader.exec_module(importlib.util.module_from_spec(spec))


def test_production_public_apis(production, monkeypatch):
    monkeypatch.setattr('app.routes.characters.get_characters', lambda rarity: [{'character_id': 1}])
    monkeypatch.setattr('app.services.character_detail.get_character_detail', lambda identifier: {'character_id': identifier})
    client = make_app().test_client()
    assert client.get('/api/characters').json == [{'character_id': 1}]
    assert client.get('/api/characters/1').json == {'character_id': 1}


def test_flask_cli_cannot_enable_production_debug(production, monkeypatch):
    from flask.cli import ScriptInfo
    monkeypatch.setenv('FLASK_DEBUG', '1')
    with pytest.raises(ValueError, match='FLASK_DEBUG'):
        ScriptInfo(create_app=make_app).load_app()


def test_development_cli_factory_and_debug(monkeypatch):
    from flask.cli import ScriptInfo
    monkeypatch.setenv('APP_ENV', 'development')
    monkeypatch.setenv('FLASK_DEBUG', '1')
    app = ScriptInfo(create_app=make_app).load_app()
    assert app.debug
    assert any('editor' in rule.rule for rule in app.url_map.iter_rules())
