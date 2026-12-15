"""指定8コンボだけを開発DBへ登録し、既存行の不変性・再実行を検証する。"""

import argparse
from datetime import datetime, timezone
import json
import os
from pathlib import Path

from dotenv import load_dotenv
from sqlalchemy import MetaData, Table, create_engine, select, text

from app.config import database_url_from_env
from .character_images import ROOT
from .form_combos import SPECIAL_COMBOS, SIZES, ensure_schema, parse_combos, register, resolve, source_report


def repaired_masters(entries, masters):
    """今回許可された23・24の不足キーだけを、取得元の明示値で補う。"""
    result = [dict(m) for m in masters]
    repairs = []
    for name, effect, master_id in [('最高の友達', '「魔女キラー」効果', 23),
                                     ('今度こそ君を幸せに', '「使徒キラー」効果', 24)]:
        entry = next(e for e in entries if e['form_combo_name'] == name)
        if entry['source_effect_text'] != effect + '【究極】+400%':
            raise ValueError(f'取得元の究極値が想定と異なります: {name}')
        master = next(m for m in result if m['combo_id'] == master_id)
        parameters = json.loads(master['parameter_values'])
        if parameters.get('unit') != 'percent':
            raise ValueError(f'マスタの単位が異なります: {name}')
        if 'ultimate' in parameters:
            if parameters['ultimate'] != 400:
                raise ValueError(f'既存の究極値が取得元と異なります: {name}')
        else:
            parameters['ultimate'] = 400
            master['parameter_values'] = json.dumps(parameters, ensure_ascii=False, separators=(',', ':'))
            repairs.append({'combo_id': master_id, 'parameter_values': master['parameter_values']})
    return result, repairs


def run(raw, database, apply):
    entries = parse_combos(raw.decode('utf-8'))
    targets = [e for e in entries if e['form_combo_name'] in SPECIAL_COMBOS]
    if len(targets) != len(SPECIAL_COMBOS):
        raise ValueError('指定8件のすべてを取得できませんでした')
    load_dotenv(ROOT / 'backend/.env')
    url = database_url_from_env()
    if os.getenv('APP_ENV') != 'development' or url.database != database:
        raise ValueError('開発環境のDB名が一致しません')
    engine = create_engine(url, connect_args={'connect_timeout': 5})
    report = source_report(entries, raw)
    with engine.connect() as c:
        if c.execute(text("SELECT GET_LOCK('form_combo_import', 0)")).scalar_one() != 1:
            raise ValueError('別の登録処理が実行中です')
        c.commit()
        try:
            tables = {name: Table(name, MetaData(), autoload_with=c)
                      for name in ('forms', 'characters', 'combo', 'form_combo')}
            c.commit()
            def snapshot():
                return {name: [dict(r) for r in c.execute(select(t).with_for_update()).mappings()]
                        for name, t in tables.items()}
            with c.begin():
                before = snapshot()
                masters, repairs = repaired_masters(targets, before['combo'])
                rows, errors = resolve(targets, before['forms'], before['characters'], masters)
                if errors or len(rows) != 8:
                    raise ValueError(json.dumps(errors, ensure_ascii=False))
            report.update(targets=targets, resolved=rows, master_repairs=repairs, applied=apply)
            if not apply:
                return report
            ensure_schema(c)
            with c.begin():
                current = snapshot()
                if current != before:
                    raise ValueError('事前照合後にDBが変更されたため停止しました')
                now = datetime.now(timezone.utc).replace(tzinfo=None)
                for repair in repairs:
                    c.execute(tables['combo'].update().where(tables['combo'].c.combo_id == repair['combo_id'])
                              .values(parameter_values=repair['parameter_values'], updated_at=now, updated_by='batch'))
                report['registration'] = register(c, tables['form_combo'], rows)
                after = snapshot()
                unchanged = [r for r in after['form_combo'] if r['form_combo_name'] not in SPECIAL_COMBOS]
                original = [r for r in before['form_combo'] if r['form_combo_name'] not in SPECIAL_COMBOS]
                if unchanged != original:
                    raise ValueError('対象外の既存コンボが変更されています')
                for name in ('forms', 'characters'):
                    if before[name] != after[name]:
                        raise ValueError('キャラクター・形態データが変更されています')
                repair_ids = {r['combo_id'] for r in repairs}
                if ([m for m in before['combo'] if m['combo_id'] not in repair_ids] !=
                        [m for m in after['combo'] if m['combo_id'] not in repair_ids]):
                    raise ValueError('修正対象外のマスタが変更されています')
                actual = [r for r in after['form_combo'] if r['form_combo_name'] in SPECIAL_COMBOS]
                if len(actual) != 8:
                    raise ValueError('登録件数が8件ではありません')
                for row in rows:
                    saved = [r for r in actual if r['form_combo_name'] == row['form_combo_name']]
                    if len(saved) != 1 or saved[0]['is_deleted'] != '0' or any(saved[0][k] != v for k, v in row.items()):
                        raise ValueError('登録結果が照合内容と一致しません')
                _, errors = resolve(targets, after['forms'], after['characters'], after['combo'])
                if errors:
                    raise ValueError('登録後のマスタ・形態照合に失敗しました')
                form_ids = {r['form_id'] for r in after['forms']}
                master_ids = {r['combo_id'] for r in after['combo']}
                for row in after['form_combo']:
                    if row['combo_id'] not in master_ids or any(row[f'form_id_{i}'] is not None and row[f'form_id_{i}'] not in form_ids for i in range(1, 6)):
                        raise ValueError('外部キー不整合があります')
                if len({r['form_combo_name'] for r in after['form_combo']}) != len(after['form_combo']):
                    raise ValueError('コンボ名が重複しています')
                report.update(registered_rows=actual, unchanged_existing_count=len(original),
                              duplicates=0, invalid_foreign_keys=0,
                              size_counts={code: sum(r['effect_size'] == code for r in actual) for code in ('004', '005')})
                if report['size_counts'] != {'004': 5, '005': 3}:
                    raise ValueError('効果サイズ別件数が一致しません')
            # コミット後、同じデータ登録をもう一度実行して全行・監査日時・IDの不変性を確認。
            with c.begin():
                report['rerun'] = register(c, tables['form_combo'], rows)
                if snapshot() != after or report['rerun'] != {'inserted': 0, 'updated': 0, 'unchanged': 8}:
                    raise ValueError('再実行でデータが変化しました')
            report['complete'] = True
            return report
        finally:
            c.execute(text("SELECT RELEASE_LOCK('form_combo_import')"))
    engine.dispose()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--html', required=True, type=Path)
    parser.add_argument('--database', required=True)
    parser.add_argument('--output', required=True, type=Path)
    parser.add_argument('--apply', action='store_true')
    args = parser.parse_args()
    if args.output.exists():
        parser.error('出力ファイルが既に存在します')
    result = run(args.html.read_bytes(), args.database, args.apply)
    with args.output.open('x') as f:
        json.dump(result, f, ensure_ascii=False, indent=2, default=str)
    print(json.dumps({k: v for k, v in result.items() if k in
                      {'registration', 'rerun', 'complete', 'size_counts', 'unchanged_existing_count', 'master_repairs', 'resolved'}}, ensure_ascii=False))


if __name__ == '__main__':
    main()
