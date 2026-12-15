"""にゃんコンボ全件取得。元サイトのIDはDBのIDとして使用しない。"""

import argparse
from collections import Counter, defaultdict
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import re
from urllib.parse import parse_qs, urlsplit

from dotenv import load_dotenv
from sqlalchemy import MetaData, Table, create_engine, inspect, select, text
from app.config import database_url_from_env
from .character_images import CatalogParser, Downloader, normalize, ROOT

SOURCE = 'https://battlecats.anypupil.com/combos.php?lang=ja'
SIZES = {'小': ('001', 'small'), '中': ('002', 'medium'), '大': ('003', 'large'),
         '究極': ('004', 'ultimate'), '付与': ('005', 'grant')}
SIZE_CODES = {value[0] for value in SIZES.values()}
# ユーザー指定の独立マスタ。通常の移動速度・研究力へ戻してはいけない。
SPECIAL_COMBOS = {
    'モモパワー': (29, '究極'), 'ブルーパワー': (26, '究極'),
    '最高の友達': (23, '究極'), '今度こそ君を幸せに': (24, '究極'),
    'レッドパワー': (25, '付与'), 'イエローパワー': (27, '付与'),
    'グリーンパワー': (28, '究極'), 'キンギンパワー': (30, '付与'),
}
EFFECTS = {
    'キャラクターの攻撃力': 'attack', 'キャラクターの体力': 'hp',
    'キャラクターの移動速度': 'speed', '「めっぽう強い」効果': 'strong_against',
    '「超ダメージ」効果': 'massive_damage', '「打たれ強い」効果': 'tough',
    '「ふっとばし」効果': 'knockback', '「遅くする」効果': 'slow',
    '「動きを止める」効果': 'freeze', '「攻撃力ダウン」効果': 'weaken',
    '「攻撃力上昇」効果': 'strengthen', '「クリティカル」発動率': 'critical',
    'にゃんこ砲初期ゲージ': 'cannon_start', 'にゃんこ砲攻撃力': 'cannon_power',
    'にゃんこ砲チャージ速度': 'cannon_recharge', 'お城耐久力': 'base_hp',
    '初期所持金': 'start_money', '働きネコの初期レベル': 'worker_start',
    '働きネコお財布': 'worker_max', '研究力': 'research', '会計力': 'accounting',
    '勉強力': 'study',
}


def one(node, class_name):
    matches = node.find(class_name)
    if len(matches) != 1:
        raise ValueError(f'HTML構造が不正です: {class_name} ({len(matches)})')
    return matches[0]


def parse_combos(html):
    parser = CatalogParser()
    parser.feed(html)
    root = parser.root
    hero = one(root, 'combo-hero')
    counts = re.findall(r'(\d+)\s*コンボ', hero.content())
    references = re.findall(r'(\d+)\s*キャラ参照', hero.content())
    if not counts or not references:
        raise ValueError('取得元の総件数がありません')
    entries = []
    for card in root.find('combo-card'):
        title = one(card, 'combo-card__headline-title')
        name = title.content()
        secondary = title.find('combo-card__secondary-name')
        if secondary:
            suffix = secondary[0].content()
            if not name.endswith(suffix):
                raise ValueError('コンボ名称の構造が不正です')
            name = name[:-len(suffix)].strip()
        effect = one(card, 'combo-card__headline-effect').content()
        match = re.fullmatch(r'(.+?)【(.+?)】(.*)', effect)
        if not name or not match:
            raise ValueError('コンボ名または効果を解析できません')
        members = []
        for member in card.find('combo-member'):
            number = re.fullmatch(r'形態\s+(\d+)', one(member, 'combo-member__meta').content())
            if not number:
                raise ValueError('形態番号がありません')
            members.append({
                'form_name': one(member, 'combo-member__title').content(),
                'form_number': int(number[1]),
                'source_character_id': parse_qs(urlsplit(member.attrs['href']).query)['catid'][0],
            })
        declared = re.fullmatch(r'(\d+)\s*体', one(one(card, 'combo-card__chips'), 'cat-chip--strong').content())
        if not declared or int(declared[1]) != len(members) or not 1 <= len(members) <= 5:
            raise ValueError(f'メンバー件数不一致: {name}')
        entries.append({'source_id': card.attrs['id'], 'form_combo_name': name,
                        'source_effect': match[1], 'source_size': match[2],
                        'source_effect_text': effect, 'members': members})
    if len(entries) != int(counts[0]) or sum(len(e['members']) for e in entries) != int(references[0]):
        raise ValueError('総コンボ件数またはキャラクター参照件数が一致しません')
    for key in ('source_id', 'form_combo_name'):
        if len({e[key] for e in entries}) != len(entries):
            raise ValueError(f'取得元に重複があります: {key}')
    return entries


def source_report(entries, raw):
    unresolved = []
    for entry in entries:
        reasons = []
        if entry['source_effect'] not in EFFECTS and entry['form_combo_name'] not in SPECIAL_COMBOS:
            reasons.append('効果種別のマッピング未定義')
        if entry['source_size'] not in SIZES:
            reasons.append('効果サイズコード未定義')
        if reasons:
            unresolved.append({**entry, 'reasons': reasons})
    return {'source_url': SOURCE, 'fetched_at': datetime.now(timezone.utc).isoformat(),
            'source_sha256': hashlib.sha256(raw).hexdigest(),
            'source_count': len(entries), 'fetched_count': len(entries),
            'member_count': sum(len(e['members']) for e in entries),
            'by_source_effect': dict(Counter(e['source_effect'] for e in entries)),
            'by_source_size': dict(Counter(e['source_size'] for e in entries)),
            'source_unresolved': unresolved, 'entries': entries}


def resolve(entries, forms, characters, masters):
    """明示マッピングと正規化した名称＋形態番号の完全一致だけを許可。"""
    active_characters = {c['character_id'] for c in characters if c['is_deleted'] == '0'}
    index = defaultdict(list)
    for form in forms:
        if form['is_deleted'] == '0' and form['is_active'] == '1' and form['character_id'] in active_characters:
            index[normalize(form['form_name']), form['form_number']].append(form)
    master_index = defaultdict(list)
    for master in masters:
        if master['is_deleted'] == '0':
            master_index[master['combo_code']].append(master)
    resolved, unresolved = [], []
    for entry in entries:
        errors = []
        row = {'form_combo_name': entry['form_combo_name']}
        for i in range(1, 6):
            row[f'form_id_{i}'] = None
        for i, member in enumerate(entry['members'], 1):
            candidates = index[normalize(member['form_name']), member['form_number']]
            if len(candidates) != 1:
                errors.append({'kind': 'form', 'member': member,
                               'candidate_form_ids': [f['form_id'] for f in candidates]})
            else:
                row[f'form_id_{i}'] = candidates[0]['form_id']
        size = SIZES.get(entry['source_size'])
        if size is None:
            errors.append({'kind': 'size', 'reason': '未定義の効果サイズ', 'value': entry['source_size']})
        else:
            row['effect_size'] = size[0]
        special = SPECIAL_COMBOS.get(entry['form_combo_name'])
        if special:
            candidates = [m for m in masters if m['combo_id'] == special[0] and m['is_deleted'] == '0']
            if entry['source_size'] != special[1]:
                errors.append({'kind': 'size', 'reason': '指定サイズと取得元が一致しません'})
        else:
            candidates = master_index[EFFECTS.get(entry['source_effect'])]
        if len(candidates) != 1:
            errors.append({'kind': 'master', 'reason': '効果種別が一意に対応しません', 'value': entry['source_effect']})
        else:
            master = candidates[0]
            row['combo_id'] = master['combo_id']
            try:
                values = json.loads(master['parameter_values'])
                if not isinstance(values, dict):
                    raise ValueError
            except (ValueError, TypeError):
                errors.append({'kind': 'master', 'reason': 'parameter_valuesが有効なJSONオブジェクトではありません',
                               'combo_id': master['combo_id']})
            else:
                if size and size[1] not in values:
                    errors.append({'kind': 'size', 'reason': 'parameter_valuesのキー不足',
                                   'combo_id': master['combo_id'], 'key': size[1]})
        if errors:
            unresolved.append({**entry, 'errors': errors})
        else:
            resolved.append(row)
    return resolved, unresolved


def ensure_schema(connection):
    """既存行を削除せず不足定義を追加。復元不能な必須値は推測しない。"""
    inspector = inspect(connection)
    if 'form_combo' not in inspector.get_table_names():
        connection.execute(text('''CREATE TABLE form_combo (
            form_combo_id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
            form_combo_name VARCHAR(255) NOT NULL, combo_id INT NOT NULL,
            effect_size CHAR(3) NOT NULL, form_id_1 INT NOT NULL,
            form_id_2 INT NULL, form_id_3 INT NULL, form_id_4 INT NULL, form_id_5 INT NULL,
            is_deleted CHAR(1) NOT NULL DEFAULT '0',
            created_at DATETIME NOT NULL, created_by VARCHAR(100) NULL,
            updated_at DATETIME NOT NULL, updated_by VARCHAR(100) NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb3'''))
    columns = {c['name']: c for c in inspect(connection).get_columns('form_combo')}
    count = connection.execute(text('SELECT COUNT(*) FROM form_combo')).scalar_one()
    definitions = {'form_combo_name': 'VARCHAR(255) NOT NULL', 'combo_id': 'INT NOT NULL',
                   'effect_size': 'CHAR(3) NOT NULL', 'form_id_1': 'INT NOT NULL',
                   **{f'form_id_{i}': 'INT NULL' for i in range(2, 6)},
                   'is_deleted': "CHAR(1) NOT NULL DEFAULT '0'", 'created_at': 'DATETIME NOT NULL',
                   'created_by': 'VARCHAR(100) NULL', 'updated_at': 'DATETIME NOT NULL',
                   'updated_by': 'VARCHAR(100) NULL'}
    if 'form_combo_id' not in columns:
        raise ValueError('既存テーブルに主キーがありません。手動移行が必要です')
    missing = set(definitions) - columns.keys()
    if count and missing - {'form_id_2', 'form_id_3', 'form_id_4', 'form_id_5', 'created_by', 'updated_by'}:
        raise ValueError('既存行の必須列を推測できないためスキーマ移行を停止しました')
    # DDLの前に既存行を検証する。MariaDBのDDLは暗黙にコミットされる。
    if count:
        for r in connection.execute(text('SELECT * FROM form_combo')).mappings():
            if r['form_id_1'] is None or r['combo_id'] is None or r['effect_size'] not in SIZE_CODES:
                raise ValueError('既存行に必須参照またはサイズの不整合があります')
    for name, definition in definitions.items():
        if name not in columns:
            connection.execute(text(f'ALTER TABLE form_combo ADD COLUMN {name} {definition}'))
    # 実DBで確認した誤定義を修正。主キー・行・既存IDは維持する。
    connection.execute(text('''ALTER TABLE form_combo
        MODIFY form_combo_name VARCHAR(255) NOT NULL,
        MODIFY form_id_1 INT NOT NULL,
        MODIFY is_deleted CHAR(1) NOT NULL DEFAULT '0',
        MODIFY created_by VARCHAR(100) NULL,
        MODIFY updated_by VARCHAR(100) NULL'''))
    inspector = inspect(connection)
    uniques = [x['column_names'] for x in inspector.get_unique_constraints('form_combo')]
    if ['form_combo_name'] not in uniques:
        connection.execute(text('ALTER TABLE form_combo ADD CONSTRAINT uq_form_combo_name UNIQUE (form_combo_name)'))
    foreign_keys = inspector.get_foreign_keys('form_combo')
    for column, table, target in [('combo_id', 'combo', 'combo_id')] + [(f'form_id_{i}', 'forms', 'form_id') for i in range(1, 6)]:
        matching = [fk for fk in foreign_keys if fk['constrained_columns'] == [column]]
        if matching:
            if any(fk['referred_table'] != table or fk['referred_columns'] != [target] for fk in matching):
                raise ValueError(f'既存FKの参照先が異なります: {column}')
        else:
            connection.execute(text(f'ALTER TABLE form_combo ADD CONSTRAINT fk_form_combo_{column} '
                                    f'FOREIGN KEY ({column}) REFERENCES {table} ({target}) ON DELETE RESTRICT ON UPDATE RESTRICT'))
    checks = {x['name']: x['sqltext'] for x in inspect(connection).get_check_constraints('form_combo')}
    if 'ck_form_combo_size' in checks and ("'004'" not in checks['ck_form_combo_size'] or "'005'" not in checks['ck_form_combo_size']):
        connection.execute(text("ALTER TABLE form_combo DROP CONSTRAINT ck_form_combo_size, ADD CONSTRAINT ck_form_combo_size CHECK (effect_size IN ('001','002','003','004','005'))"))
    if 'ck_form_combo_size' not in checks:
        connection.execute(text("ALTER TABLE form_combo ADD CONSTRAINT ck_form_combo_size CHECK (effect_size IN ('001','002','003','004','005'))"))
    connection.commit()


def register(connection, table, rows):
    counts = {'inserted': 0, 'updated': 0, 'unchanged': 0}
    for row in rows:
        existing = connection.execute(select(table).where(
            table.c.form_combo_name == row['form_combo_name']).with_for_update()).mappings().all()
        if len(existing) > 1:
            raise ValueError('既存コンボが重複しています')
        values = {**row, 'is_deleted': '0'}
        now = datetime.now(timezone.utc).replace(tzinfo=None)
        if not existing:
            connection.execute(table.insert().values(**values, created_at=now, updated_at=now,
                                                     created_by='batch', updated_by='batch'))
            counts['inserted'] += 1
        elif any(existing[0][key] != value for key, value in values.items()):
            connection.execute(table.update().where(table.c.form_combo_id == existing[0]['form_combo_id'])
                               .values(**values, updated_at=now, updated_by='batch'))
            counts['updated'] += 1
        else:
            counts['unchanged'] += 1
    return counts


def run_database(entries, apply, expected_database):
    load_dotenv(ROOT / 'backend/.env')
    url = database_url_from_env()
    if os.getenv('APP_ENV') != 'development' or url.database != expected_database:
        raise ValueError('開発環境・指定DB名が一致しないため停止しました')
    engine = create_engine(url, connect_args={'connect_timeout': 5})
    with engine.connect() as connection:
        if connection.execute(text("SELECT GET_LOCK('form_combo_import', 0)")).scalar_one() != 1:
            raise ValueError('別のコンボ登録処理が実行中です')
        connection.commit()
        try:
            if apply:
                ensure_schema(connection)
            metadata = MetaData()
            tables = {name: Table(name, metadata, autoload_with=connection)
                      for name in ('forms', 'characters', 'combo', 'form_combo')}
            connection.commit()
            with connection.begin():
                snapshots = {name: connection.execute(select(table).with_for_update()).mappings().all()
                             for name, table in tables.items()}
                resolved, unresolved = resolve(entries, snapshots['forms'], snapshots['characters'], snapshots['combo'])
                counts = register(connection, tables['form_combo'], resolved) if apply else {'inserted': 0, 'updated': 0, 'unchanged': 0}
                stored = [dict(r) for r in connection.execute(select(tables['form_combo'])).mappings()]
                active = [r for r in stored if r['is_deleted'] == '0']
                form_ids = {f['form_id'] for f in snapshots['forms']}
                combo_ids = {c['combo_id'] for c in snapshots['combo']}
                duplicates = [n for n, count in Counter(r['form_combo_name'] for r in stored).items() if count > 1]
                invalid_fk = [r['form_combo_id'] for r in stored if r['combo_id'] not in combo_ids or any(
                    r[f'form_id_{i}'] is not None and r[f'form_id_{i}'] not in form_ids for i in range(1, 6))]
                invalid_size = [r['form_combo_id'] for r in stored if not isinstance(r['effect_size'], str) or r['effect_size'] not in SIZE_CODES]
                if duplicates or invalid_fk or invalid_size:
                    raise ValueError('登録後の重複・外部キー・効果サイズ検証に失敗しました')
                active_by_name = {r['form_combo_name']: r for r in active}
                if apply:
                    for row in resolved:
                        if row['form_combo_name'] not in active_by_name or any(active_by_name[row['form_combo_name']][k] != v for k, v in row.items()):
                            raise ValueError('登録後の全項目検証に失敗しました')
                missing = [e['form_combo_name'] for e in entries if e['form_combo_name'] not in active_by_name]
                extra = sorted(set(active_by_name) - {e['form_combo_name'] for e in entries})
                return {**counts, 'applied': apply, 'resolved_count': len(resolved),
                        'unresolved_count': len(unresolved), 'unresolved': unresolved,
                        'not_registered_count': len(missing), 'missing_names': missing, 'extra_names': extra,
                        'form_match_failures': sum(any(x['kind'] == 'form' for x in e['errors']) for e in unresolved),
                        'master_match_failures': sum(any(x['kind'] == 'master' for x in e['errors']) for e in unresolved),
                        'size_match_failures': sum(any(x['kind'] == 'size' for x in e['errors']) for e in unresolved),
                        'active_count': len(active), 'duplicates': duplicates, 'invalid_foreign_keys': invalid_fk,
                        'invalid_effect_sizes': invalid_size,
                        'by_combo_id': dict(Counter(r['combo_id'] for r in active)),
                        'by_effect_size': dict(Counter(r['effect_size'] for r in active)),
                        'complete': apply and not unresolved and not missing and not extra}
        finally:
            connection.execute(text("SELECT RELEASE_LOCK('form_combo_import')"))
    engine.dispose()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--html', type=Path, help='保存した取得元HTMLを解析する')
    parser.add_argument('--output', type=Path, required=True, help='取得結果JSON（既存ファイルは上書きしない）')
    parser.add_argument('--database', help='照合する開発DB名。環境設定との一致を必須にする')
    parser.add_argument('--apply', action='store_true', help='テーブル整備と照合済みデータの登録を実行')
    args = parser.parse_args()
    if args.output.exists():
        parser.error('出力先が既に存在します')
    if args.apply and not args.database:
        parser.error('--apply には --database が必要です')
    if args.html:
        raw = args.html.read_bytes()
    else:
        downloader = Downloader(1)
        downloader.load_rules()
        raw = downloader.read(SOURCE, 10_000_000)
        args.output.with_suffix('.html').write_bytes(raw)
    entries = parse_combos(raw.decode('utf-8'))
    report = source_report(entries, raw)
    if args.database:
        report['database'] = run_database(entries, args.apply, args.database)
    with args.output.open('x') as file:
        json.dump(report, file, ensure_ascii=False, indent=2)
    print(json.dumps({k: report[k] for k in ('source_count', 'fetched_count', 'member_count', 'by_source_size')}, ensure_ascii=False))
    if args.database:
        print(json.dumps({k: v for k, v in report['database'].items() if k not in {'unresolved', 'missing_names', 'extra_names'}}, ensure_ascii=False))
        return 0 if report['database']['complete'] else 2
    print(f"取得元段階の未解決: {len(report['source_unresolved'])}件。DB照合・登録は未実施。")
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
