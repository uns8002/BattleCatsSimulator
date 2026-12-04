"""Resumable, sequential talent import. No updates/deletes; opt-in insert execution."""
import argparse
import contextlib
import io
import json
import os
from pathlib import Path
from datetime import datetime, timezone
from types import SimpleNamespace
from urllib.robotparser import RobotFileParser
import pymysql
import scrape_talents as s


def write_json(path, value):
    temporary = path.with_suffix('.tmp')
    temporary.write_text(s.dumps(value), encoding='utf-8')
    temporary.replace(path)


def cell(value):
    value = str(value if value is not None else '').replace('\t', ' ').replace('\r', ' ').replace('\n', ' ')
    return "'" + value if value.startswith(('=', '+', '-', '@')) else value


def reports(root, states):
    overview = [['catid', 'キャラクター', '状態', '本能数', 'SQL数', '登録件数', '既存スキップ', '未解決数', '理由', 'URL']]
    issues = [['catid', 'キャラクター', '区分', '本能', '問題分類', '理由', '掲載内容', 'URL', '詳細フォルダ']]
    for cid, state in sorted(states.items(), key=lambda p: int(p[0])):
        folder = root / f'catid_{cid}'
        summary = state.get('summary', {})
        url = s.ORIGIN + f'cats1.php?catid={cid}&lang=ja'
        name = state.get('name', '')
        overview.append([cid, name, state['status'], summary.get('normal_count', 0) + summary.get('super_count', 0), summary.get('sql_count', 0), state.get('inserted', 0), state.get('skipped', 0), summary.get('unresolved_count', 0), ' / '.join(state.get('errors', [])), url])
        for error in state.get('errors', []):
            issues.append([cid, name, '', '', 'ページ・DB', error, '', url, folder])
        unresolved = folder / 'talents_unresolved.json'
        if unresolved.exists():
            for r in json.loads(unresolved.read_text())['items']:
                issues.append([cid, name, r['source']['kind'], r['source']['name'], '未解決', ' / '.join(r['reasons']), r['source']['description'], url, folder])
        normal = folder / 'talents_normalized.json'
        if normal.exists():
            for r in json.loads(normal.read_text()):
                if r['comparison'] == '既存データと不一致':
                    issues.append([cid, name, r['source']['kind'], r['source']['name'], '既存不一致', s.dumps(r['diff']), r['source']['description'], url, folder])
    actionable = [issues[0]] + [r for r in issues[1:] if '掲載データなし' not in str(r[5])]
    no_data = [overview[0]] + [r for r in overview[1:] if '掲載データなし' in str(r[8])]
    for filename, rows in [('overview_excel.txt', overview), ('issues_excel.txt', issues), ('action_required_excel.txt', actionable), ('no_data_excel.txt', no_data)]:
        (root / filename).write_text('\n'.join('\t'.join(cell(v) for v in row) for row in rows) + '\n', encoding='utf-8-sig')
    sql = []
    for cid in sorted(states, key=int):
        path = root / f'catid_{cid}' / 'batch2_insert.sql'
        if path.exists(): sql.append(f'-- catid={cid}\n' + path.read_text())
    (root / 'batch2_all_insert.sql').write_text('\n'.join(sql), encoding='utf-8')


def connect():
    return pymysql.connect(host=os.environ['DB_HOST'], port=int(os.environ['DB_PORT']),
        user=os.environ['DB_USER'], password=os.environ['DB_PASSWORD'], database=os.environ['DB_NAME'],
        charset='utf8mb4', connect_timeout=10, read_timeout=30, write_timeout=30,
        cursorclass=pymysql.cursors.DictCursor, autocommit=False)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--start', type=int, default=0)
    parser.add_argument('--end', type=int, default=875)
    parser.add_argument('--output-dir', type=Path, required=True)
    parser.add_argument('--execute', action='store_true')
    args = parser.parse_args()
    if not 0 <= args.start <= args.end <= 875: parser.error('range must be within 0..875')
    root = args.output_dir.resolve(); root.mkdir(parents=True, exist_ok=True)
    state_file = root / 'progress.json'
    states = json.loads(state_file.read_text()) if state_file.exists() else {}
    db = json.loads(json.dumps(s.read_db(), default=str))
    for name, _ in s.DESTINATIONS.values():
        if 'ENGINE=InnoDB' not in db[name]['ddl']: raise RuntimeError('Transactional tables required')
    fetcher = s.Fetcher(2, 2)
    robots = fetcher.get(s.ORIGIN + 'robots.txt')
    (root / 'robots.txt').write_text(robots)
    policy = RobotFileParser(); policy.parse(robots.splitlines())
    fetcher.interval = max(2, policy.crawl_delay(s.AGENT) or 0)
    rate = policy.request_rate(s.AGENT)
    if rate: fetcher.interval = max(fetcher.interval, rate.seconds / rate.requests)
    if not policy.can_fetch(s.AGENT, s.ORIGIN + 'about.php?lang=ja'): raise RuntimeError('robots denied')
    (root / 'about.html').write_text(fetcher.get(s.ORIGIN + 'about.php?lang=ja'))
    connection = connect()
    try:
        with connection.cursor() as cursor:
            cursor.execute("SELECT GET_LOCK('nyanko_talent_batch2', 0) AS acquired")
            if cursor.fetchone()['acquired'] != 1: raise RuntimeError('Another batch is running')
        for cid in range(args.start, args.end + 1):
            key = str(cid)
            if key in states and states[key]['status'] in ('完了', '要確認', '取得失敗', '掲載データなし'):
                continue
            folder = root / f'catid_{cid}'; folder.mkdir(exist_ok=True)
            state = {'status': '処理中', 'errors': [], 'inserted': 0, 'skipped': 0}
            url = s.ORIGIN + f'cats1.php?catid={cid}&lang=ja'
            try:
                if not policy.can_fetch(s.AGENT, url): raise s.ReviewError('robots.txtにより取得禁止')
                html = folder / 'source.html'
                if not html.exists(): html.write_text(fetcher.get(url), encoding='utf-8')
                # Refresh existing records for this character after exact identity matching.
                forms, _, _ = s.parse_page(html.read_text(), cid)
                identity = s.match_character(forms, db)
                state['name'] = identity.get('character_name') or (forms[0] if forms else '')
                connection.begin()
                with connection.cursor() as cursor:
                    if identity['character_id'] is not None:
                        cursor.execute('SELECT character_id FROM characters WHERE character_id=%s FOR UPDATE', (identity['character_id'],))
                        for table, _ in s.DESTINATIONS.values():
                            cursor.execute(f'SELECT * FROM `{table}` WHERE character_id=%s', (identity['character_id'],))
                            current = json.loads(json.dumps(cursor.fetchall(), default=str))
                            db[table]['rows'] = [r for r in db[table]['rows'] if r['character_id'] != identity['character_id']] + current
                    snapshot = root / 'current_snapshot.json'; write_json(snapshot, db)
                    with contextlib.redirect_stdout(io.StringIO()):
                        s.run(SimpleNamespace(catid=cid, output_dir=root, html=html, db_snapshot=snapshot,
                            mappings=s.HERE / 'mappings.json', interval=2, retries=2, actor='batch2'))
                    summary = json.loads((folder / 'talents_summary.json').read_text())
                    state['summary'] = summary; state['errors'] = list(summary['errors'])
                    if identity['character_id'] is None: state['errors'].append('キャラクター照合: ' + identity['status'])
                    normalized = json.loads((folder / 'talents_normalized.json').read_text())
                    statements = [r['sql'] for r in normalized if r['sql']]
                    (folder / 'batch2_insert.sql').write_text('\n'.join(statements) + '\n')
                    state['inserted_ids'] = []
                    if args.execute:
                        for r in normalized:
                            if not r['sql']: continue
                            if r['registration']['created_by'] != 'batch2' or r['registration']['updated_by'] != 'batch2': raise RuntimeError('Actor mismatch')
                            cursor.execute(r['sql'])
                            state['inserted'] += cursor.rowcount
                            if cursor.rowcount: state['inserted_ids'].append({'table': r['table'], 'id': cursor.lastrowid})
                            else: state['skipped'] += 1
                    state['skipped'] += sum(r['comparison'].startswith('既存') for r in normalized)
                    # Persist planned evidence before commit. Resume always rechecks DB.
                    write_json(folder / 'registration_attempt.json', state)
                if args.execute: connection.commit()
                else: connection.rollback()
                state['status'] = '要確認' if state['errors'] or summary['unresolved_count'] or any(r['comparison'] == '既存データと不一致' for r in normalized) else '完了'
                if state['errors'] and all('掲載データなし' in e for e in state['errors']): state['status'] = '掲載データなし'
            except Exception as exc:
                connection.rollback()
                state['inserted'] = 0
                state['inserted_ids'] = []
                state['status'] = '取得失敗' if not (folder / 'source.html').exists() else '要確認'
                state['errors'] = [str(exc) if isinstance(exc, s.ReviewError) else type(exc).__name__]
                if isinstance(exc, pymysql.MySQLError): state['status'] = 'DB停止'
                print(f'catid={cid}: {state["errors"]}', flush=True)
                if isinstance(exc, pymysql.MySQLError) or 'アクセス制限' in str(exc):
                    states[key] = state; write_json(state_file, states); reports(root, states); raise
            states[key] = state
            write_json(state_file, states)
            reports(root, states)
            print(f'catid={cid} {state["name"] if state.get("name") else ""} {state["status"]} inserted={state["inserted"]}', flush=True)
    finally:
        connection.close()
    totals = {'processed': len(states), 'inserted': sum(v.get('inserted', 0) for v in states.values()),
              'skipped': sum(v.get('skipped', 0) for v in states.values()),
              'needs_review': sum(v['status'] != '完了' for v in states.values()), 'finished_at': datetime.now(timezone.utc).isoformat()}
    write_json(root / 'batch_summary.json', totals)
    print(s.dumps(totals), flush=True)

if __name__ == '__main__': main()
