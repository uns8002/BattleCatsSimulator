"""Build local release ZIPs only; never upload or connect to a database."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import stat
import subprocess
import tempfile
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

ROOT = Path(__file__).resolve().parents[1]
IMAGE_DIRS = ('allies', 'enemies', 'abilities', 'effect_targets', 'effects', 'materials', 'orbs')


def add_public_file(archive, source, name):
    """Set portable Unix ZIP modes without chmod-ing source files.

    Explicit parent entries let permission-aware extractors restore directories
    even when the extracting process has a restrictive umask.
    """
    for parent in reversed(Path(name).parents):
        if parent == Path('.'):
            continue
        directory = parent.as_posix() + '/'
        if directory not in archive.NameToInfo:
            info = ZipInfo(directory)
            info.create_system = 3  # Unix, regardless of the build host.
            info.external_attr = ((stat.S_IFDIR | 0o755) << 16) | 0x10
            archive.writestr(info, b'')
    info = ZipInfo.from_file(source, arcname=name)
    info.create_system = 3
    info.external_attr = (stat.S_IFREG | 0o644) << 16
    info.compress_type = ZIP_DEFLATED
    archive.writestr(info, source.read_bytes())


def add_tree(archive, source, prefix, allowed, *, public=False):
    for path in sorted(source.rglob('*')):
        relative = path.relative_to(source)
        if path.is_symlink():
            raise ValueError(f'Symlinks are not allowed: {relative}')
        if any(part.startswith('.') or part in {'__pycache__', 'tests', 'build', 'node_modules'}
               or part.endswith('.egg-info') for part in relative.parts):
            continue
        if path.is_file() and allowed(path):
            name = (Path(prefix) / relative).as_posix()
            if public:
                add_public_file(archive, path, name)
            else:
                archive.write(path, name)


def build(output, components):
    output.mkdir(parents=True, exist_ok=False)
    if 'frontend' in components:
        env = os.environ.copy()
        env['NODE_ENV'] = 'production'
        subprocess.run(['npm', 'run', 'build', '--', '--mode', 'production'],
                       cwd=ROOT / 'frontend', env=env, check=True)
        with ZipFile(output / 'frontend.zip', 'w', ZIP_DEFLATED) as archive:
            add_tree(archive, ROOT / 'frontend/dist', '',
                     lambda p: p.suffix in {'.html', '.js', '.css', '.woff', '.woff2', '.png', '.webp', '.svg', '.ico'}, public=True)
        # Deliberately separate: extracting frontend.zip must not overwrite cPanel settings.
        (output / 'spa.htaccess').write_bytes((ROOT / 'deploy/spa.htaccess').read_bytes())
    if 'backend' in components:
        with ZipFile(output / 'backend.zip', 'w', ZIP_DEFLATED) as archive:
            archive.write(ROOT / 'passenger_wsgi.py', 'passenger_wsgi.py')
            for name in ('pyproject.toml', 'requirements.txt'):
                archive.write(ROOT / 'backend' / name, 'backend/' + name)
            add_tree(archive, ROOT / 'backend/app', 'backend/app', lambda p: p.suffix == '.py')
            add_tree(archive, ROOT / 'backend/migrations', 'backend/migrations',
                     lambda p: p.suffix in {'.py', '.ini', '.mako'} or p.name == 'README')
    if 'images' in components:
        with ZipFile(output / 'images.zip', 'w', ZIP_DEFLATED) as archive:
            for directory in IMAGE_DIRS:
                source = ROOT / 'images' / directory
                if not source.is_dir() or source.is_symlink():
                    raise ValueError(f'Missing/unsafe image directory: {directory}')
                paths = sorted(source.glob('*.png'))
                if not paths:
                    raise ValueError(f'No public PNG files: {directory}')
                for path in paths:
                    if path.is_symlink() or not re.fullmatch(r'[A-Za-z0-9_-]+\.png', path.name):
                        raise ValueError(f'Invalid public image: {directory}/{path.name}')
                    add_public_file(archive, path, f'images/{directory}/{path.name}')
    manifest = {}
    for path in sorted(output.iterdir()):
        manifest[path.name] = {'sha256': hashlib.sha256(path.read_bytes()).hexdigest(),
                               'bytes': path.stat().st_size}
    (output / 'manifest.json').write_text(json.dumps(manifest, indent=2) + '\n')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--component', choices=('all', 'backend', 'frontend', 'images'), default='all')
    parser.add_argument('--output', type=Path, help='New output directory; defaults to releases/<timestamp>')
    args = parser.parse_args()
    from datetime import datetime
    destination = (args.output or ROOT / 'releases' / datetime.now().strftime('%Y%m%d-%H%M%S')).resolve()
    if destination.exists():
        parser.error('Output already exists; choose a new directory.')
    components = ('backend', 'frontend', 'images') if args.component == 'all' else (args.component,)
    destination.parent.mkdir(parents=True, exist_ok=True)
    # A failed build never leaves a directory that looks like a completed release.
    with tempfile.TemporaryDirectory(dir=destination.parent, prefix='.release-') as temporary:
        staged = Path(temporary) / 'bundle'
        build(staged, components)
        staged.rename(destination)
    print(f'Release generated: {destination}')


if __name__ == '__main__':
    main()
