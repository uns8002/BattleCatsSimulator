"""Read-only verification of committed IDs from a batch run."""
import argparse
import json
from collections import defaultdict
from pathlib import Path
from dotenv import load_dotenv
import batch_talents as b
import scrape_talents as s


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('directory', type=Path)
    args = parser.parse_args()
    load_dotenv(s.ROOT / 'backend/.env')
    states = json.loads((args.directory / 'progress.json').read_text())
    expected = defaultdict(list)
    for state in states.values():
        for row in state.get('inserted_ids', []):
            expected[row['table']].append(row['id'])
    verified, errors = 0, []
    connection = b.connect()
    try:
        with connection.cursor() as cursor:
            cursor.execute('START TRANSACTION READ ONLY')
            for table, ids in expected.items():
                if table not in {v[0] for v in s.DESTINATIONS.values()}: raise ValueError('Unexpected table')
                pk = table[:-1] + '_id'
                cursor.execute(f'SELECT `{pk}`, created_by, updated_by FROM `{table}` WHERE `{pk}` IN (' + ','.join(['%s']*len(ids)) + ')', ids)
                rows = cursor.fetchall()
                if len(rows) != len(ids): errors.append(f'{table}: expected={len(ids)}, found={len(rows)}')
                for row in rows:
                    if row['created_by'] != 'batch2' or row['updated_by'] != 'batch2': errors.append(f'{table}:{row[pk]} actor mismatch')
                    else: verified += 1
    finally:
        connection.rollback(); connection.close()
    result = {'expected_inserted': sum(len(v) for v in expected.values()), 'verified_batch2': verified, 'errors': errors}
    b.write_json(args.directory / 'registration_audit.json', result)
    print(s.dumps(result))
    return int(bool(errors))

if __name__ == '__main__': raise SystemExit(main())
