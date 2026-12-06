"""Release selection must exclude secrets even when nested in runtime directories."""
import importlib.util
from pathlib import Path
from zipfile import ZipFile

import pytest

spec = importlib.util.spec_from_file_location('build_release', Path(__file__).resolve().parents[2] / 'tools/build_release.py')
release = importlib.util.module_from_spec(spec)
spec.loader.exec_module(release)


def test_backend_allowlist(tmp_path, monkeypatch):
    root = tmp_path / 'repo'
    files = {
        'passenger_wsgi.py': 'application = None',
        'backend/pyproject.toml': '[project]',
        'backend/requirements.txt': '.',
        'backend/app/__init__.py': '# app',
        'backend/app/.env': 'SECRET_SENTINEL',
        'backend/app/.hidden/secret.py': 'SECRET_SENTINEL',
        'backend/app/__pycache__/app.pyc': 'SECRET_SENTINEL',
        'backend/app/tests/test_secret.py': 'SECRET_SENTINEL',
        'backend/app/debug.log': 'SECRET_SENTINEL',
        'backend/.env': 'SECRET_SENTINEL',
        'backend/migrations/env.py': '# migration',
    }
    for name, value in files.items():
        path = root / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(value)
    monkeypatch.setattr(release, 'ROOT', root)
    output = tmp_path / 'out'
    release.build(output, ('backend',))
    with ZipFile(output / 'backend.zip') as archive:
        assert set(archive.namelist()) == {'passenger_wsgi.py', 'backend/pyproject.toml', 'backend/requirements.txt', 'backend/app/__init__.py', 'backend/migrations/env.py'}
        assert all(b'SECRET_SENTINEL' not in archive.read(name) for name in archive.namelist())


def test_symlink_rejected(tmp_path):
    source = tmp_path / 'source'
    source.mkdir()
    (source / 'secret.py').symlink_to('/etc/hosts')
    with ZipFile(tmp_path / 'test.zip', 'w') as archive:
        with pytest.raises(ValueError, match='Symlinks'):
            release.add_tree(archive, source, 'app', lambda p: True)


def test_images_require_all_public_directories(tmp_path, monkeypatch):
    monkeypatch.setattr(release, 'ROOT', tmp_path)
    with pytest.raises(ValueError, match='image directory'):
        release.build(tmp_path / 'out', ('images',))
