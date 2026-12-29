"""Collect enemy catalog pages, following their detail/image links (no ID guessing).

Single sequential requester, >=1 second between requests; disk cache supports resume.
Only explicitly selected cached IDs may be limited; default processes every catalog entry.
"""
import argparse
import hashlib
import json
import os
import re
import ssl
import sys
import time
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import parse_qs, urljoin, urlsplit
from urllib.request import Request, urlopen
from urllib.robotparser import RobotFileParser

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT), str(ROOT / 'backend')]
from tools.data_collection.character_images import CatalogParser

BASE = 'https://battlecats.anypupil.com/'
DB_BASE = 'https://battlecats-db.com/'
AGENT = 'BattleCatsSimulatorEnemyImport/1.0'


def atomic(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_name(path.name + '.tmp')
    with temporary.open('wb') as f:
        f.write(data)
        f.flush()
        os.fsync(f.fileno())
    temporary.replace(path)


def save_json(path, obj):
    atomic(path, (json.dumps(obj, ensure_ascii=False, indent=2) + '\n').encode())


def parse(html):
    p = CatalogParser()
    p.feed(html)
    return p.root


def walk(node):
    yield node
    for child in node.children:
        yield from walk(child)


class Fetcher:
    def __init__(self, directory, interval):
        self.directory = directory
        self.interval = max(1.0, interval)
        self.last = 0
        self.rules = {}
        # python.org macOS builds may lack their bundled CA file; use OS trust store.
        self.ssl_context = ssl.create_default_context(
            cafile='/etc/ssl/cert.pem' if Path('/etc/ssl/cert.pem').exists() else None)

    def read(self, url, path):
        if path.exists():
            return path.read_bytes()
        parts = urlsplit(url)
        if parts.scheme != 'https' or parts.netloc not in {'battlecats.anypupil.com', 'battlecats-db.com'}:
            raise ValueError('取得元以外のURLです')
        origin = f'{parts.scheme}://{parts.netloc}'
        if origin not in self.rules:
            robots = RobotFileParser()
            try:
                raw = self.request(origin + '/robots.txt')
                atomic(self.directory / 'source' / (parts.netloc + '-robots.txt'), raw)
                robots.parse(raw.decode('utf-8').splitlines())
            except HTTPError as exc:
                if exc.code != 404:
                    raise
                robots.parse(['User-agent: *', 'Allow: /'])
            self.rules[origin] = robots
            self.interval = max(self.interval, robots.crawl_delay(AGENT) or 0)
            rate = robots.request_rate(AGENT)
            if rate:
                self.interval = max(self.interval, rate.seconds / rate.requests)
        if not self.rules[origin].can_fetch(AGENT, url):
            raise ValueError('robots.txtで禁止されています')
        data = self.request(url)
        atomic(path, data)
        return data

    def request(self, url):
        for attempt in range(3):
            time.sleep(max(0, self.last + self.interval - time.monotonic()))
            self.last = time.monotonic()
            try:
                with urlopen(Request(url, headers={'User-Agent': AGENT}), timeout=30,
                             context=self.ssl_context) as response:
                    if urlsplit(response.url).netloc != urlsplit(url).netloc:
                        raise ValueError('別ホストへの転送')
                    data = response.read(20 * 1024 * 1024 + 1)
                    if len(data) > 20 * 1024 * 1024:
                        raise ValueError('取得サイズ上限を超えました')
                    return data
            except HTTPError as exc:
                if exc.code not in (429, 500, 502, 503, 504) or attempt == 2:
                    raise
                delay = exc.headers.get('Retry-After', '')
                time.sleep(min(60, max(5 * (attempt + 1), int(delay) if delay.isdigit() else 0)))
            except (TimeoutError, OSError):
                if attempt == 2:
                    raise
                time.sleep(5 * (attempt + 1))


def catalog(fetch, directory):
    pending, seen, entries = {1}, set(), {}
    while pending:
        page = min(pending)
        pending.remove(page)
        url = BASE + f'enemy.php?page={page}&lang=ja'
        root = parse(fetch.read(url, directory / 'source' / f'list-{page}.html').decode('utf-8'))
        cards = root.find('catalog-card--link')
        if not cards:
            raise ValueError(f'一覧{page}ページが空です')
        for card in cards:
            detail = urljoin(url, card.attrs['href'])
            if urlsplit(detail).path != '/enemy1.php':
                raise ValueError('一覧の詳細URLが想定と異なります')
            sid = int(parse_qs(urlsplit(detail).query)['id'][0])
            name = card.find('catalog-card__title')[0].content()
            image = card.find('catalog-card__enemy-image')[0]
            if name != image.attrs['alt']:
                raise ValueError('一覧の名前と画像が不一致')
            entry = {'source_id': sid, 'enemy_name': name, 'source_url': detail,
                     'source_image_url': urljoin(url, image.attrs['src']), 'catalog_page': page}
            if sid in entries:
                raise ValueError(f'複数ページに同じIDがあります: {sid}')
            entries[sid] = entry
        seen.add(page)
        for node in walk(root):
            href = node.attrs.get('href', '')
            link = urlsplit(urljoin(url, href))
            q = parse_qs(link.query)
            if link.netloc == urlsplit(BASE).netloc and link.path == '/enemy.php':
                number = q.get('page', [''])[0]
                if number.isdigit() and int(number) not in seen:
                    pending.add(int(number))
        save_json(directory / 'catalog-progress.json', {'pages': sorted(seen), 'pending': sorted(pending), 'count': len(entries)})
        print(f'catalog page={page} entries={len(entries)} pending={len(pending)}', flush=True)
    if seen != set(range(1, max(seen) + 1)):
        raise ValueError('ページ番号に抜けがあります')
    result = {'pages': sorted(seen), 'entries': list(entries.values()), 'count': len(entries)}
    save_json(directory / 'catalog.json', result)
    return result['entries']


def supplemental_index(fetch, directory):
    html = fetch.read(DB_BASE + 'enemy/list/all.html', directory / 'source' / 'db-all.html').decode('utf-8')
    root = parse(html)
    by_name = defaultdict(set)
    for node in root.find('list-character-name'):
        by_name[node.content()].add(urljoin(DB_BASE, node.attrs['href']))
    if not by_name:
        raise ValueError('補助サイトの名前一覧がありません')
    return by_name


def collect_one(fetch, directory, entry, supplements):
    sid = entry['source_id']
    root = parse(fetch.read(entry['source_url'], directory / 'source' / f'enemy-{sid}.html').decode('utf-8'))
    if root.find('enemy-card__title')[0].content() != entry['enemy_name']:
        raise ValueError('詳細ページの名前が一覧と異なります')
    chips = [n.content() for n in root.find('enemy-chip')]
    if f'No.{sid}' not in chips:
        raise ValueError('詳細ページのIDが一覧と異なります')
    stats = {n.find('enemy-stat__label')[0].content(): n.find('enemy-stat__value')[0].content()
             for n in root.find('enemy-stat') if n.find('enemy-stat__label')}
    labels = ('HP', 'ATK', 'KB', 'Speed', 'Range', '攻撃前隙', '攻撃後隙', 'コスト')
    for label in labels:
        if label not in stats or not re.fullmatch(r'[0-9,]+', stats[label]):
            raise ValueError(f'必須ステータスが未確認: {label}={stats.get(label)}')
    raw = fetch.read(entry['source_image_url'], directory / 'source' / f'enemy-{sid}.png')
    im = cv2.imdecode(np.frombuffer(raw, dtype=np.uint8), cv2.IMREAD_UNCHANGED)
    if im is None:
        raise ValueError('画像の復号失敗')
    ok, encoded = cv2.imencode('.png', im)
    if not ok:
        raise ValueError('PNGへの変換失敗')
    data = encoded.tobytes()
    key = f'enemies/en_md_{sid + 1}.png'
    dest = ROOT / 'images' / key
    if dest.exists():
        if dest.read_bytes() != data:
            raise ValueError('既存画像と競合しています')
    else:
        # Exclusive create prevents overwriting an existing asset on resume.
        dest.parent.mkdir(parents=True, exist_ok=True)
        with dest.open('xb') as f:
            f.write(data)
    if not np.array_equal(im, cv2.imread(str(dest), cv2.IMREAD_UNCHANGED)):
        raise ValueError('PNG保存後の画素照合失敗')
    supplement_status = 'name_not_found'
    matches = supplements.get(entry['enemy_name'], set())
    if len(matches) == 1:
        supplemental_url = next(iter(matches))
        filename = Path(urlsplit(supplemental_url).path).name
        try:
            fetch.read(supplemental_url, directory / 'source' / ('db-' + filename))
            supplement_status = 'downloaded'
        except Exception as exc:
            supplement_status = 'fetch_error:' + type(exc).__name__
    elif len(matches) > 1:
        supplement_status = 'ambiguous_name'
    return dict(entry, enemy_id=sid + 1, source_stats=stats, image_path=str(dest.relative_to(ROOT)),
                storage_key=key, sha256=hashlib.sha256(data).hexdigest(), mime_type='image/png',
                image_width=im.shape[1], image_height=im.shape[0], byte_size=len(data),
                supplemental_status=supplement_status)


def main(args):
    directory = args.directory
    directory.mkdir(parents=True, exist_ok=True)
    fetch = Fetcher(directory, args.interval)
    entries = catalog(fetch, directory)
    if args.catalog_only:
        return
    if args.source_ids:
        requested = set(map(int, args.source_ids.split(',')))
        entries = [e for e in entries if e['source_id'] in requested]
        if {e['source_id'] for e in entries} != requested:
            raise ValueError('指定IDが一覧にありません')
    if args.count is not None:
        entries = entries[:args.count]
    try:
        supplements = supplemental_index(fetch, directory)
    except Exception as exc:
        print('Supplemental index unavailable: ' + type(exc).__name__, flush=True)
        supplements = {}
    rows, errors = [], []
    with (directory / 'collection.jsonl').open('a') as log:
        for i, entry in enumerate(entries, 1):
            try:
                row = collect_one(fetch, directory, entry, supplements)
                rows.append(row)
                event = {'source_id': entry['source_id'], 'status': 'collected', 'name': entry['enemy_name']}
            except Exception as exc:
                event = {'source_id': entry['source_id'], 'status': 'error', 'name': entry['enemy_name'],
                         'error': str(exc) if isinstance(exc, (ValueError, HTTPError)) else type(exc).__name__}
                errors.append(event)
            log.write(json.dumps(event, ensure_ascii=False) + '\n')
            log.flush()
            save_json(directory / 'collected.json', {'captured_at': datetime.now(timezone.utc).isoformat(),
                      'rows': rows, 'errors': errors, 'processed': i, 'total': len(entries)})
            print(f'detail {i}/{len(entries)} ok={len(rows)} error={len(errors)} id={entry["source_id"]}', flush=True)


if __name__ == '__main__':
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--directory', type=Path, default=ROOT / 'output/enemy-full')
    p.add_argument('--interval', type=float, default=1.0)
    p.add_argument('--source-ids')
    p.add_argument('--count', type=int)
    p.add_argument('--catalog-only', action='store_true')
    args = p.parse_args()
    if args.count is not None and args.count < 1:
        p.error('--count must be positive')
    main(args)
