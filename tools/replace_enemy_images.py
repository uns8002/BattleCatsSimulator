"""Audit/map Game8's saved catalog and replace explicitly staged enemy PNGs.

Default is a dry run. Fetching is performed separately using public URLs; no
access-control workarounds or changes to enemy records are implemented here.
"""
import argparse
import csv
import hashlib
import json
import os
import re
import sys
import tempfile
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path

import cv2
import numpy as np
from dotenv import load_dotenv
from sqlalchemy import MetaData, Table, create_engine, select, text, update

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT), str(ROOT / 'backend')]
from app.config import database_url_from_env
from tools.data_collection.character_images import CatalogParser


def save_json(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2, default=str) + '\n')


def save_csv(path, rows, fields):
    with path.open('w', encoding='utf-8-sig', newline='') as f:
        writer = csv.DictWriter(f, fieldnames=fields, extrasaction='ignore')
        writer.writeheader()
        writer.writerows(rows)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def png_metadata(data):
    im = cv2.imdecode(np.frombuffer(data, dtype=np.uint8), cv2.IMREAD_UNCHANGED)
    if not data.startswith(b'\x89PNG\r\n\x1a\n') or im is None or min(im.shape[:2]) <= 1:
        raise ValueError('正常なPNGではありません')
    return dict(sha256=sha(data), image_width=im.shape[1], image_height=im.shape[0], byte_size=len(data))


def inventory():
    base = ROOT / 'images/enemies'
    return {str(p.relative_to(ROOT)): sha(p.read_bytes()) for p in sorted(base.rglob('*'))
            if p.is_file() and 'bak' not in p.relative_to(base).parts and not p.name.startswith('.')}


def audit(enemies, assets):
    by_id = {a['image_id']: a for a in assets}
    keys = {a['storage_key'] for a in assets}
    refs = Counter(e['image_id'] for e in enemies)
    rows = []
    for e in enemies:
        a = by_id.get(e['image_id'])
        expected = f"enemies/en_md_{e['enemy_id']}.png"
        path = ROOT / 'images' / expected
        issues = []
        if not a:
            issues.append('画像マスタなし')
        elif a['storage_key'] != expected or str(a['is_deleted']) != '0':
            issues.append('保存キーまたは画像削除フラグ不整合')
        if refs[e['image_id']] > 1:
            issues.append('複数敵が同じ画像IDを参照')
        if str(e['is_active']) != '1' or str(e['is_deleted']) != '0':
            issues.append('無効または論理削除の敵')
        if not path.is_file() or path.is_symlink():
            issues.append('実ファイルなしまたはシンボリックリンク')
        else:
            try:
                meta = png_metadata(path.read_bytes())
                if a and (any(a[k] != v for k, v in meta.items()) or a['mime_type'] != 'image/png'):
                    issues.append('画像メタデータ不一致')
            except ValueError:
                issues.append('PNG検証失敗')
        rows.append(dict(enemy_id=e['enemy_id'], enemy_name=e['enemy_name'], image_id=e['image_id'],
                         storage_key=a['storage_key'] if a else None, status='issue' if issues else 'ok',
                         reason=' / '.join(issues)))
    for relative in inventory():
        key = relative.removeprefix('images/')
        if key not in keys:
            rows.append(dict(enemy_id=None, enemy_name=None, image_id=None, storage_key=key,
                             status='orphan_file', reason='画像マスタに対応しない実ファイル'))
    for a in assets:
        if a['storage_key'].startswith('enemies/') and not a['storage_key'].startswith('enemies/bak/') and a['image_id'] not in refs:
            rows.append(dict(enemy_id=None, enemy_name=None, image_id=a['image_id'], storage_key=a['storage_key'],
                             status='orphan_asset', reason='敵から参照されない敵画像マスタ'))
    return rows


def catalog(path):
    html = path.read_text()
    marker = '<h3 class="a-header--3" id="hm_2">全敵キャラ一覧</h3>'
    if html.count(marker) != 1:
        raise ValueError('Game8一覧の構造が変わっています')
    parser = CatalogParser()
    parser.feed(html.split(marker)[1].split('<h2', 1)[0])
    entries = []
    for anchor in parser.root.find('a-link'):
        url = anchor.attrs.get('href', '')
        if not re.fullmatch(r'https://game8.jp/battlecats/[0-9]+', url):
            continue
        images = [n for n in anchor.children if n.tag == 'img']
        # Strip only surrounding HTML formatting, never normalize a character name.
        name = anchor.content()
        image_url = images[0].attrs.get('data-src', images[0].attrs.get('src', '')) if len(images) == 1 else ''
        alt = images[0].attrs.get('alt') if len(images) == 1 else None
        entries.append(dict(name=name, page_url=url, image_url=image_url,
                            image_valid=alt == name + 'の画像' and image_url.startswith('https://img.game8.jp/')))
    if not entries:
        raise ValueError('Game8の敵一覧を取得できません')
    return entries


def mapping(enemies, entries):
    db_counts = Counter(e['enemy_name'] for e in enemies)
    by_name = defaultdict(list)
    for entry in entries:
        by_name[entry['name']].append(entry)
    rows = []
    for e in enemies:
        candidates = by_name[e['enemy_name']]
        status = ('inactive' if str(e['is_active']) != '1' or str(e['is_deleted']) != '0' else
                  'duplicate_db_name' if db_counts[e['enemy_name']] > 1 else
                  'unmatched' if not candidates else
                  'duplicate_game8_name' if len(candidates) > 1 else
                  'image_unavailable' if not candidates[0]['image_valid'] else 'matched')
        rows.append(dict(enemy_id=e['enemy_id'], enemy_name=e['enemy_name'], image_id=e['image_id'],
                         game8_name=candidates[0]['name'] if len(candidates) == 1 else '',
                         page_url=candidates[0]['page_url'] if len(candidates) == 1 else '',
                         image_url=candidates[0]['image_url'] if len(candidates) == 1 else '',
                         candidate_pages=' | '.join(x['page_url'] for x in candidates),
                         candidate_count=len(candidates), db_name_count=db_counts[e['enemy_name']], status=status))
    return rows


def replace_atomic(path, data):
    mode = path.stat().st_mode & 0o777 if path.exists() else 0o644
    with tempfile.NamedTemporaryFile(dir=path.parent, prefix='.replacement-', delete=False) as f:
        temporary = Path(f.name)
        try:
            f.write(data)
            f.flush()
            os.fsync(f.fileno())
        except BaseException:
            temporary.unlink(missing_ok=True)
            raise
    try:
        os.chmod(temporary, mode)
        os.replace(temporary, path)
    finally:
        temporary.unlink(missing_ok=True)


def snapshot(c, table):
    return [dict(r) for r in c.execute(select(table).order_by(*table.primary_key.columns)).mappings()]


def run(args):
    out = args.output
    out.mkdir(parents=True, exist_ok=True)
    entries = catalog(out / 'game8-index.html')
    load_dotenv(ROOT / 'backend/.env', override=False)
    url = database_url_from_env()
    if os.getenv('APP_ENV') != 'development' or url.database != args.expected_database or not url.database.endswith('_test'):
        raise ValueError('開発DBの設定が一致しません')
    engine = create_engine(url, connect_args={'connect_timeout': 5})
    restored, made_backups = {}, []
    committed = False
    with engine.connect() as c:
        if c.execute(text("SELECT GET_LOCK('enemy_image_replacement', 0)")).scalar_one() != 1:
            raise ValueError('別の差し替え処理が実行中です')
        c.commit()
        try:
            md = MetaData()
            et = Table('enemies', md, autoload_with=c)
            it = Table('image_assets', md, autoload_with=c)
            engines = c.execute(text("SELECT ENGINE FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN ('enemies','image_assets')")).scalars().all()
            if len(engines) != 2 or any(x.upper() != 'INNODB' for x in engines):
                raise ValueError('トランザクション対応テーブルが必要です')
            c.commit()
            with c.begin():
                enemies, assets = snapshot(c, et), snapshot(c, it)
                if args.apply:
                    save_json(out / 'db-before-replacement.json', {'enemies': enemies, 'image_assets': assets})
                before_files = inventory()
                before_audit = audit(enemies, assets)
                map_rows = mapping(enemies, entries)
                map_fields = list(map_rows[0])
                save_csv(out / 'mapping.csv', map_rows, map_fields)
                save_csv(out / 'unmatched.csv', [r for r in map_rows if r['status'] == 'unmatched'], map_fields)
                save_csv(out / 'duplicate_candidates.csv', [r for r in map_rows if r['status'].startswith('duplicate')], map_fields)
                save_csv(out / 'consistency_check.csv', before_audit, list(before_audit[0]))
                eligible = [r for r in map_rows if r['status'] == 'matched']
                if args.enemy_ids:
                    ids = set(map(int, args.enemy_ids.split(',')))
                    eligible = [r for r in eligible if r['enemy_id'] in ids]
                    if {r['enemy_id'] for r in eligible} != ids:
                        raise ValueError('指定した敵が完全一致の対象ではありません')
                selected = sorted(eligible, key=lambda r: r['enemy_id'])[:args.count]
                if not selected:
                    raise ValueError('試験対象がありません')
                by_image = {a['image_id']: a for a in assets}
                plans = []
                for row in selected:
                    if next(x for x in before_audit if x['enemy_id'] == row['enemy_id'])['status'] != 'ok':
                        raise ValueError('対象に既存整合性エラーがあります。自動修正しません')
                    old = by_image[row['image_id']]
                    path = ROOT / 'images' / old['storage_key']
                    new = (out / 'new' / path.name).read_bytes()
                    meta = png_metadata(new)
                    # Stage bytes must still be the unscaled pixels of the fetched source.
                    raw = (out / 'new' / (path.stem + '.source')).read_bytes()
                    receipt = out / 'new' / (path.stem + '.json')
                    if receipt.exists():
                        downloaded = json.loads(receipt.read_text())
                        if downloaded['url'] != row['image_url'] or downloaded['source_sha256'] != sha(raw):
                            raise ValueError('取得画像のURLまたはハッシュが取得ログと不一致')
                    if not np.array_equal(cv2.imdecode(np.frombuffer(raw, dtype=np.uint8), -1),
                                          cv2.imdecode(np.frombuffer(new, dtype=np.uint8), -1)):
                        raise ValueError('取得元画像とステージ画像の画素が不一致')
                    plans.append(dict(row, storage_key=old['storage_key'], old_meta={k: old[k] for k in meta},
                                      new_meta=meta, backup=str(path.parent / 'bak' / path.name), destination=str(path)))
                summary = {'db_count': len(enemies), 'game8_count': len(entries),
                           'mapping': dict(Counter(x['status'] for x in map_rows)),
                           'game8_duplicate_names': [n for n, count in Counter(x['name'] for x in entries).items() if count > 1],
                           'game8_image_unavailable': sum(not x['image_valid'] for x in entries),
                           'consistency_issues': [x for x in before_audit if x['status'] != 'ok'], 'plans': plans}
                save_json(out / ('apply-before.json' if args.apply else 'dry-run.json'), summary)
                results = []
                for plan in plans:
                    old = by_image[plan['image_id']]
                    path = Path(plan['destination'])
                    backup = Path(plan['backup'])
                    payload = (out / 'new' / path.name).read_bytes()
                    values = dict(plan['new_meta'], source_image_url=plan['image_url'])
                    image_changed = path.read_bytes() != payload
                    metadata_changed = any(old[k] != v for k, v in values.items())
                    if args.apply:
                        locked = dict(c.execute(select(it).where(it.c.image_id == plan['image_id']).with_for_update()).mappings().one())
                        enemy = dict(c.execute(select(et).where(et.c.enemy_id == plan['enemy_id']).with_for_update()).mappings().one())
                        if locked != old or enemy != next(e for e in enemies if e['enemy_id'] == plan['enemy_id']):
                            raise ValueError('処理中にDBデータが変更されました')
                        if sha(path.read_bytes()) != old['sha256']:
                            raise ValueError('処理中に元画像が変更されました')
                        if image_changed:
                            backup.parent.mkdir(exist_ok=True)
                            restored[path] = path.read_bytes()
                            if backup.exists():
                                if backup.is_symlink() or not backup.is_file():
                                    raise ValueError('バックアップ先が不正です')
                            else:
                                # Exclusive hard link preserves the first original; atomic
                                # replacement of the public path leaves it only in bak/.
                                os.link(path, backup)
                                made_backups.append(backup)
                                if sha(backup.read_bytes()) != old['sha256']:
                                    raise ValueError('バックアップ検証失敗')
                            replace_atomic(path, payload)
                        if metadata_changed:
                            c.execute(update(it).where(it.c.image_id == plan['image_id']).values(
                                **values, updated_at=datetime.now(timezone.utc).replace(tzinfo=None), updated_by='batch'))
                    results.append(dict(plan, result=('replaced' if image_changed else 'metadata_updated' if metadata_changed else 'unchanged') if args.apply else 'dry_run',
                                        metadata_updated=args.apply and metadata_changed))
                after_enemies, after_assets = snapshot(c, et), snapshot(c, it)
                if after_enemies != enemies:
                    raise ValueError('敵マスタが変更されています')
                changed_ids = {p['image_id'] for p in plans} if args.apply else set()
                mutable = set(plans[0]['new_meta']) | {'source_image_url', 'updated_at', 'updated_by'}
                if len(after_assets) != len(assets):
                    raise ValueError('画像マスタ件数が変化しました')
                for a in after_assets:
                    previous = by_image[a['image_id']]
                    if any(a[k] != previous[k] for k in a if a['image_id'] not in changed_ids or k not in mutable):
                        raise ValueError('許可対象外の画像マスタ情報が変化しました')
                after_files = inventory()
                changed_paths = {str(Path(x['destination']).relative_to(ROOT)) for x in plans} if args.apply else set()
                if set(after_files) != set(before_files) or any(after_files[k] != v for k, v in before_files.items() if k not in changed_paths):
                    raise ValueError('対象外画像が変化しました')
                after_audit = audit(after_enemies, after_assets)
                if [x for x in after_audit if x['status'] != 'ok'] != summary['consistency_issues']:
                    raise ValueError('差し替え後の整合性エラー')
            committed = True
            # Verify through SELECT after COMMIT, not merely the UPDATE parameters.
            c.rollback()
            persisted = [dict(x) for x in c.execute(select(it).where(it.c.image_id.in_([p['image_id'] for p in plans]))).mappings()]
            if args.apply:
                for plan in plans:
                    a = next(x for x in persisted if x['image_id'] == plan['image_id'])
                    expected = dict(plan['new_meta'], source_image_url=plan['image_url'], storage_key=plan['storage_key'])
                    if any(a[k] != v for k, v in expected.items()):
                        raise ValueError('コミット後SELECT照合失敗')
            summary.update(results=results, selected_after_commit=persisted, enemies_unchanged=True,
                           other_assets_unchanged=True, other_files_unchanged=True)
            save_json(out / ('replacement.json' if args.apply else 'dry-run.json'), summary)
            if args.apply:
                save_csv(out / 'consistency_after.csv', after_audit, list(after_audit[0]))
                flat = [dict(x, before_size=f"{x['old_meta']['image_width']}×{x['old_meta']['image_height']}",
                             after_size=f"{x['new_meta']['image_width']}×{x['new_meta']['image_height']}",
                             before_bytes=x['old_meta']['byte_size'], after_bytes=x['new_meta']['byte_size']) for x in results]
                save_csv(out / 'replacement_results.csv', flat, ['enemy_id','enemy_name','game8_name','image_id','storage_key','page_url','image_url',
                         'before_size','after_size','before_bytes','after_bytes','backup','destination','metadata_updated','result'])
            print(json.dumps({'mapping':summary['mapping'], 'issues':len(summary['consistency_issues']),
                              'results':[{k:r[k] for k in ('enemy_id','result')} for r in results]}, ensure_ascii=False))
        except BaseException:
            # Compensate a confirmed commit if post-commit verification/reporting
            # fails. Keep backups if compensation itself cannot complete.
            if committed and args.apply:
                c.rollback()
                with c.begin():
                    for plan in plans:
                        original = by_image[plan['image_id']]
                        c.execute(update(it).where(it.c.image_id == plan['image_id']).values(
                            **{k: original[k] for k in mutable}))
                    for path, data in restored.items():
                        replace_atomic(path, data)
            else:
                for path, data in restored.items():
                    replace_atomic(path, data)
            for backup in made_backups:
                backup.unlink(missing_ok=True)
            raise
        finally:
            c.execute(text("SELECT RELEASE_LOCK('enemy_image_replacement')"))
    engine.dispose()


if __name__ == '__main__':
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--output', type=Path, default=ROOT / 'output/enemy-image-replacement')
    p.add_argument('--expected-database', required=True)
    p.add_argument('--enemy-ids')
    p.add_argument('--count', type=int, default=5)
    p.add_argument('--apply', action='store_true')
    args = p.parse_args()
    if args.count < 1:
        p.error('countは1以上')
    try:
        run(args)
    except Exception as exc:
        message = str(exc) if isinstance(exc, ValueError) else type(exc).__name__
        save_json(args.output / 'error.json', {'error':message})
        print('停止: ' + message, file=sys.stderr)
        sys.exit(1)
