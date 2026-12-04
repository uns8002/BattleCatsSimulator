"""Build final Excel-friendly batch reports from persisted evidence (no DB access)."""
import argparse
import json
from collections import Counter
from pathlib import Path
import batch_talents as b


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('directory', type=Path)
    args = parser.parse_args()
    root = args.directory
    states = json.loads((root / 'progress.json').read_text())
    all_reviews, headers = [], None
    for cid, state in states.items():
        folder = root / f'catid_{cid}'
        raw_file = folder / 'talents_raw.json'
        if raw_file.exists():
            raw = json.loads(raw_file.read_text())
            identity = raw['identity']
            state['name'] = identity.get('character_name') or next(iter(raw['form_names']), '')
            if identity['character_id'] is None:
                message = 'キャラクター照合: ' + identity['status']
                if message not in state['errors']: state['errors'].append(message)
                state['status'] = '要確認'
            elif state['errors'] and all('掲載データなし' in e for e in state['errors']):
                state['status'] = '掲載データなし'
        path = folder / 'talents_review_excel.txt'
        if path.exists():
            lines = path.read_text(encoding='utf-8-sig').splitlines()
            if headers is None: headers = lines[0]
            if lines[0] != headers: raise ValueError('Excel headers differ')
            if any(len(line.split('\t')) != len(headers.split('\t')) for line in lines): raise ValueError('Excel column mismatch')
            all_reviews.extend(lines[1:])
    b.write_json(root / 'progress.json', states)
    b.reports(root, states)
    if headers:
        (root / 'all_talents_review_excel.txt').write_text('\n'.join([headers, *all_reviews]) + '\n', encoding='utf-8-sig')
    summary = {'processed': len(states), 'missing_catids': sorted(set(range(876)) - set(map(int, states))),
        'statuses': dict(Counter(s['status'] for s in states.values())),
        'inserted': sum(s.get('inserted', 0) for s in states.values()),
        'existing_skipped': sum(s.get('skipped', 0) for s in states.values()),
        'talents_found': sum(s.get('summary', {}).get('normal_count', 0) + s.get('summary', {}).get('super_count', 0) for s in states.values()),
        'unresolved_talents': sum(s.get('summary', {}).get('unresolved_count', 0) for s in states.values())}
    b.write_json(root / 'batch_summary.json', summary)
    print(json.dumps(summary, ensure_ascii=False, indent=2))

if __name__ == '__main__': main()
