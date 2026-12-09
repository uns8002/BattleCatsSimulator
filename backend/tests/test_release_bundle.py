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


@pytest.mark.parametrize('components', [('images',), ('frontend',), ('backend',), ('backend', 'frontend', 'images')])
def test_public_permissions_and_manifest(tmp_path, monkeypatch, components):
    import hashlib
    import json
    import os
    import shutil
    import stat
    import subprocess

    root = tmp_path / 'repo'
    files = {
        'passenger_wsgi.py': b'# wsgi',
        'backend/pyproject.toml': b'[project]',
        'backend/requirements.txt': b'.',
        'backend/app/__init__.py': b'# app',
        'frontend/dist/index.html': b'<html/>',
        'frontend/dist/assets/app.js': b'console.log(1)',
        'frontend/dist/assets/app.css': b'body{}',
        'frontend/dist/assets/logo-test.webp': b'webp logo data',
        'deploy/spa.htaccess': b'# merge only',
        **{f'images/{name}/test.png': b'png data' for name in release.IMAGE_DIRS},
    }
    for name, data in files.items():
        path = root / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)
        path.chmod(0o600)
    for path in root.rglob('*'):
        if path.is_dir():
            path.chmod(0o700)
    before = {p: (stat.S_IMODE(p.stat().st_mode), p.read_bytes() if p.is_file() else None)
              for p in root.rglob('*')}
    monkeypatch.setattr(release, 'ROOT', root)
    run = subprocess.run
    calls = []
    monkeypatch.setattr(release.subprocess, 'run', lambda *a, **kw: calls.append((a, kw)))
    output = tmp_path / 'bundle'
    release.build(output, components)
    assert len(calls) == ('frontend' in components)
    if calls:
        assert calls[0][0][0] == ['npm', 'run', 'build', '--', '--mode', 'production']
        assert calls[0][1]['env']['NODE_ENV'] == 'production'
    assert {p: (stat.S_IMODE(p.stat().st_mode), p.read_bytes() if p.is_file() else None)
            for p in root.rglob('*')} == before
    manifest = json.loads((output / 'manifest.json').read_text())
    expected = {f'{c}.zip' for c in components}
    if 'frontend' in components:
        expected.add('spa.htaccess')
    assert set(manifest) == expected
    for name, item in manifest.items():
        data = (output / name).read_bytes()
        assert item == {'sha256': hashlib.sha256(data).hexdigest(), 'bytes': len(data)}
    for component in components:
        with ZipFile(output / f'{component}.zip') as archive:
            assert archive.testzip() is None
            for info in archive.infolist():
                assert info.create_system == 3
                expected_mode = 0o600 if component == 'backend' else 0o755 if info.is_dir() else 0o644
                assert stat.S_IMODE(info.external_attr >> 16) == expected_mode
                if component != 'backend':
                    assert stat.S_IFMT(info.external_attr >> 16) == (stat.S_IFDIR if info.is_dir() else stat.S_IFREG)
                    if info.is_dir():
                        assert info.external_attr & 0x10
            if component == 'images':
                assert {i.filename for i in archive.infolist() if i.is_dir()} == {'images/', *{f'images/{n}/' for n in release.IMAGE_DIRS}}
            if component == 'frontend':
                assert 'assets/' in archive.namelist()
                assert archive.read('assets/logo-test.webp') == b'webp logo data'
                assert '.htaccess' not in archive.namelist()
        # Python ZipFile.extractall does not restore Unix permissions; use Info-ZIP.
        if component != 'backend':
            unzip = shutil.which('unzip')
            if not unzip:
                pytest.skip('Permission-preserving unzip is required for extraction verification')
            target = tmp_path / f'extracted-{component}'
            old_umask = os.umask(0o077)
            try:
                run([unzip, '-q', str(output / f'{component}.zip'), '-d', str(target)], check=True)
            finally:
                os.umask(old_umask)
            for path in target.rglob('*'):
                assert stat.S_IMODE(path.stat().st_mode) == (0o755 if path.is_dir() else 0o644)
                assert path.is_dir() or path.read_bytes() == files[
                    ('frontend/dist/' if component == 'frontend' else '') + path.relative_to(target).as_posix()]
