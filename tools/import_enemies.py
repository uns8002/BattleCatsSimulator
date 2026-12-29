"""Import reviewed, cached enemy data and existing PNGs into development only.

No HTTP requests. Supplementary HTML is matched by name, never by ID offset.
Existing identical rows are skipped; conflicting rows stop the transaction.
"""
import argparse
import hashlib
import json
import os
import re
import sys
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

import cv2
import numpy as np
from dotenv import load_dotenv
from sqlalchemy import MetaData, Table, create_engine, select, text

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT), str(ROOT / 'backend')]
from app.config import database_url_from_env
from tools.data_collection.character_images import CatalogParser

STAT_MAP = {'hp': 'HP', 'attack_power': 'ATK', 'knockbacks': 'KB',
            'movement_speed': 'Speed', 'attack_range': 'Range',
            'attack_frequency_frames': '攻撃前隙', 'attack_startup_frames': '攻撃後隙',
            'drop_money': 'コスト'}


def digest(data):
    return hashlib.sha256(data).hexdigest()


def dump(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2, default=str) + '\n')


def prepare_one(directory, sid, r, supplements):
    eid = sid + 1
    if not r['enemy_name'].strip() or len(r['enemy_name']) > 50:
        raise ValueError('必須の敵名が空欄または最大長超過です')
    if r['enemy_id'] != eid or r['storage_key'] != f'enemies/en_md_{eid}.png':
        raise ValueError('IDまたは画像キーが採番規則と異なります')
    parser = CatalogParser()
    parser.feed((directory / 'source' / f'enemy-{sid}.html').read_text())
    if parser.root.find('enemy-card__title')[0].content() != r['enemy_name']:
        raise ValueError('取得元HTMLの名前と不一致')
    stats = {n.find('enemy-stat__label')[0].content(): n.find('enemy-stat__value')[0].content()
             for n in parser.root.find('enemy-stat') if n.find('enemy-stat__label')}
    if stats != r['source_stats']:
        raise ValueError('取得元HTMLのステータスと不一致')
    values = {key: int(stats[label].replace(',', '')) for key, label in STAT_MAP.items()}
    if any(v < 0 for v in values.values()) or values['hp'] == 0:
        raise ValueError('ステータスの値域が不正です')
    version, description, comparison = None, None, None
    if r['enemy_name'] in supplements:
        raw, version, description, kb = supplements[r['enemy_name']]
        other = dict(hp=raw['hp'], attack_power=sum(raw['attacks']), knockbacks=kb,
                     movement_speed=raw['speed'], attack_range=raw['range'],
                     attack_frequency_frames=raw['frequency'], attack_startup_frames=raw['attackStart'],
                     drop_money=raw['money'])
        comparison = {'url': f"https://battlecats-db.com/enemy/{raw['id']}.html",
                      'external_stats': other, 'all_match': values == other,
                      'differences': {key: {'primary': values[key], 'supplemental': other[key]}
                                      for key in values if values[key] != other[key]}}
    data = (ROOT / 'images' / r['storage_key']).read_bytes()
    im = cv2.imdecode(np.frombuffer(data, dtype=np.uint8), cv2.IMREAD_UNCHANGED)
    if not data.startswith(b'\x89PNG\r\n\x1a\n') or im is None or digest(data) != r['sha256']:
        raise ValueError('保存済みPNGが取得時と不一致')
    if (im.shape[1], im.shape[0], len(data)) != (r['image_width'], r['image_height'], r['byte_size']):
        raise ValueError('画像メタデータが不一致')
    return {'enemy': dict(enemy_id=eid, enemy_name=r['enemy_name'], enemy_short_name=None,
                              description_body=description, is_active='1', revision_group_id=eid,
                              is_deleted='0', **values),
                 'image': {k: r[k] for k in ('storage_key', 'sha256', 'mime_type', 'image_width',
                                            'image_height', 'byte_size', 'source_image_url')},
                 'version': version, 'comparison': comparison}


def prepare(directory, source_ids, errors=None):
    errors = errors if errors is not None else []
    supplements = {}
    ambiguous = set()
    for path in sorted((directory / 'source').glob('db-????.html')):
        try:
            html = path.read_text()
            parser = CatalogParser()
            parser.feed(html)
            names = parser.root.find('enemy-heading-name')
            if len(names) != 1:
                raise ValueError(f'補助HTMLの名前を特定できません: {path.name}')
            name = names[0].content()
            if name in supplements or name in ambiguous:
                supplements.pop(name, None)
                ambiguous.add(name)
                raise ValueError(f'補助HTMLの名前が重複: {name}')
            raw = json.loads(re.search(r'<script id="enemy-data"[^>]*>(.*?)</script>', html, re.S)[1])
            versions = parser.root.find('portrait-version-value')
            version = versions[0].content().removeprefix('Version ') if len(versions) == 1 else None
            if version:
                if not re.fullmatch(r'\d+\.\d+(?:\.\d+)?', version):
                    version = None
                elif version.count('.') == 1:
                    version += '.0'
            descriptions = parser.root.find('description')
            description = descriptions[0].find('detail-content')[0].content() if len(descriptions) == 1 else None
            kb = int(re.search(r'<th>KB</th>\s*<td[^>]*>([\d,]+)</td>', html)[1].replace(',', ''))
            supplements[name] = (raw, version, description, kb)
        except Exception as exc:
            errors.append({'supplemental_file': path.name, 'error': str(exc) if isinstance(exc, ValueError) else type(exc).__name__})
    cached = json.loads((directory / 'collected.json').read_text())['rows']
    for name, count in Counter(r['enemy_name'] for r in cached).items():
        if count > 1:
            supplements.pop(name, None)
    indexed = {r['source_id']: r for r in cached}
    if len(indexed) != len(cached):
        raise ValueError('取得元IDが重複しています')
    rows = []
    for sid in source_ids:
        try:
            rows.append(prepare_one(directory, sid, indexed[sid], supplements))
        except Exception as exc:
            errors.append({'source_id': sid, 'error': str(exc) if isinstance(exc, ValueError) else type(exc).__name__})
    return rows


def snapshot(c, table):
    return [dict(r) for r in c.execute(select(table).order_by(*table.primary_key.columns)).mappings()]


def run(args):
    ids = ([r['source_id'] for r in json.loads((args.directory / 'collected.json').read_text())['rows']]
           if args.all_cached else [int(s) for s in args.source_ids.split(',')])
    if args.count is not None:
        if args.count < 1:
            raise ValueError('件数は1以上が必要です')
        ids = ids[:args.count]
    if not ids or min(ids) < 0 or len(ids) != len(set(ids)):
        raise ValueError('対象IDが不正です')
    errors = []
    rows = prepare(args.directory, ids, errors)
    if errors and not args.skip_invalid:
        dump(args.log, {'status': 'validation_error', 'errors': errors})
        raise ValueError('検証エラー。ログを確認してください')
    if not rows:
        raise ValueError('登録可能なデータがありません')
    load_dotenv(ROOT / 'backend/.env', override=False)
    url = database_url_from_env()
    if os.getenv('APP_ENV') != 'development' or url.database != args.expected_database or not url.database.endswith('_test'):
        raise ValueError('開発環境・テストDBの指定が一致しません')
    engine = create_engine(url, connect_args={'connect_timeout': 5})
    report = {'apply': args.apply, 'database': url.database, 'source_ids': ids, 'prepared': rows, 'validation_errors': errors}
    try:
        with engine.connect() as c:
            if c.execute(text("SELECT GET_LOCK('enemy_import', 0)")).scalar_one() != 1:
                raise ValueError('別の敵登録処理が実行中です')
            c.commit()
            try:
                md = MetaData()
                ts = {n: Table(n, md, autoload_with=c) for n in ('enemies', 'image_assets', 'game_versions', 'forms', 'characters')}
                et, it = ts['enemies'], ts['image_assets']
                expected = set(rows[0]['enemy']) | {'image_id', 'game_version_id', 'created_at', 'updated_at', 'created_by', 'updated_by'}
                if set(et.c.keys()) != expected:
                    raise ValueError('enemies実定義が想定と異なります。DDLは変更しません')
                engines = c.execute(text("SELECT ENGINE FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN ('enemies','image_assets')")).scalars().all()
                if len(engines) != 2 or any(e.upper() != 'INNODB' for e in engines):
                    raise ValueError('トランザクション対応テーブルが必要です')
                c.commit()
                with c.begin():
                    before = {n: snapshot(c, t) for n, t in ts.items()}
                    report['before_counts'] = {n: len(v) for n, v in before.items()}
                    now = datetime.now(timezone.utc).replace(tzinfo=None)
                    audit = dict(created_at=now, updated_at=now, created_by='batch', updated_by='batch')
                    actions = []
                    # Record the exact verified input before any DML. Source conflicts
                    # are not silently used to overwrite existing records.
                    dump(args.log.with_suffix('.prepared.json'), report)
                    keys = [r['image']['storage_key'] for r in rows]
                    enemy_ids = [r['enemy']['enemy_id'] for r in rows]
                    if len(keys) != len(set(keys)):
                        raise ValueError('保存キーが重複しています')
                    existing_images = {x['storage_key']: dict(x) for x in c.execute(
                        select(it).where(it.c.storage_key.in_(keys)).with_for_update()).mappings()}
                    existing_enemies = {x['enemy_id']: dict(x) for x in c.execute(
                        select(et).where(et.c.enemy_id.in_(enemy_ids)).with_for_update()).mappings()}
                    new_images = []
                    # Validate all references and conflicts before the first write.
                    for r in rows:
                        matches = [v for v in before['game_versions'] if v['game_version'] == r['version'] and v['is_deleted'] == '0'] if r['version'] else []
                        if len(matches) > 1:
                            errors.append({'source_id': r['enemy']['enemy_id'] - 1, 'warning': 'ゲームバージョンが複数一致するためNULL', 'version': r['version']})
                            matches = []
                        elif r['version'] and not matches:
                            errors.append({'source_id': r['enemy']['enemy_id'] - 1, 'warning': 'ゲームバージョンマスタに一致がないためNULL', 'version': r['version']})
                        r['enemy']['game_version_id'] = matches[0]['game_version_id'] if matches else None
                        image_values = dict(r['image'], is_deleted='0')
                        existing = existing_images.get(image_values['storage_key'])
                        if existing:
                            if any(existing[k] != v for k, v in image_values.items()):
                                raise ValueError('既存画像が競合しています')
                            image_id = existing['image_id']
                        else:
                            image_id = None
                            new_images.append(dict(image_values, **audit))
                        values = dict(r['enemy'], image_id=image_id)
                        existing_enemy = existing_enemies.get(values['enemy_id'])
                        if existing_enemy:
                            if any(existing_enemy[k] != v for k, v in values.items()):
                                raise ValueError('既存敵データが競合しています。更新・リビジョン方針の確認が必要です')
                            action = 'unchanged'
                        else:
                            action = 'inserted' if args.apply else 'would_insert'
                        actions.append({'enemy_id': values['enemy_id'], 'image_id': image_id, 'action': action})
                    if args.apply:
                        if new_images:
                            c.execute(it.insert(), new_images)
                        # Read generated IDs; never infer AUTO_INCREMENT offsets.
                        image_ids = dict(c.execute(select(it.c.storage_key, it.c.image_id)
                                                  .where(it.c.storage_key.in_(keys))).all())
                        new_enemies = []
                        for r, action in zip(rows, actions):
                            image_id = image_ids[r['image']['storage_key']]
                            action['image_id'] = image_id
                            if action['action'] == 'inserted':
                                new_enemies.append(dict(r['enemy'], image_id=image_id, **audit))
                        if new_enemies:
                            c.execute(et.insert(), new_enemies)
                    after = {n: snapshot(c, t) for n, t in ts.items()}
                    for n in ('forms', 'characters', 'game_versions'):
                        if after[n] != before[n]:
                            raise ValueError(f'対象外データの変化を検出: {n}')
                    for n, key in [('enemies', 'enemy_id'), ('image_assets', 'image_id')]:
                        by_id = {r[key]: r for r in after[n]}
                        if any(by_id.get(r[key]) != r for r in before[n]):
                            raise ValueError(f'既存レコードの変化を検出: {n}')
                    if args.apply:
                        for r in rows:
                            stored = next(x for x in after['enemies'] if x['enemy_id'] == r['enemy']['enemy_id'])
                            if any(stored[k] != v for k, v in r['enemy'].items()):
                                raise ValueError('SELECT照合に失敗')
                    report.update(actions=actions, after_counts={n: len(v) for n, v in after.items()},
                                  existing_records_unchanged=True)
                # Read again after COMMIT, including actual image/version relationships.
                result = c.execute(select(et, it.c.storage_key, ts['game_versions'].c.game_version)
                                   .join(it, et.c.image_id == it.c.image_id)
                                   .outerjoin(ts['game_versions'], et.c.game_version_id == ts['game_versions'].c.game_version_id)
                                   .where(et.c.enemy_id.in_([sid + 1 for sid in ids])).order_by(et.c.enemy_id)).mappings()
                report['selected_after_commit'] = [dict(r) for r in result]
                dump(args.log, report)
                print(json.dumps({'counts': dict(Counter(x['action'] for x in actions)),
                                  'selected': len(report['selected_after_commit']),
                                  'log': str(args.log)}, ensure_ascii=False))
            finally:
                c.execute(text("SELECT RELEASE_LOCK('enemy_import')"))
    finally:
        engine.dispose()


if __name__ == '__main__':
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--directory', type=Path, default=ROOT / 'output/enemy-trial')
    targets = p.add_mutually_exclusive_group(required=True)
    targets.add_argument('--source-ids')
    targets.add_argument('--all-cached', action='store_true')
    p.add_argument('--skip-invalid', action='store_true', help='検証できない敵をログに残して除外')
    p.add_argument('--count', type=int)
    p.add_argument('--expected-database', required=True)
    p.add_argument('--apply', action='store_true')
    p.add_argument('--log', type=Path, required=True)
    args = p.parse_args()
    try:
        run(args)
    except Exception as exc:
        message = str(exc) if isinstance(exc, ValueError) else type(exc).__name__
        dump(args.log.with_suffix('.error.json'), {'status': 'error', 'error': message})
        print(f'停止: {message}', file=sys.stderr)
        sys.exit(1)
