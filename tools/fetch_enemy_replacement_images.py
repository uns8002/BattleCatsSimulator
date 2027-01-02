"""Stage images from a previously reviewed exact-match CSV, without crawling pages."""
import argparse
import csv
import json
import subprocess
import time
from pathlib import Path

import cv2
import numpy as np

from replace_enemy_images import png_metadata, replace_atomic, save_json, sha


def run(args):
    args.output.mkdir(parents=True, exist_ok=True)
    with args.mapping.open(encoding='utf-8-sig') as f:
        rows = [r for r in csv.DictReader(f) if r['status'] == 'matched']
    log = []
    for row in rows:
        enemy_id = int(row['enemy_id'])
        url = row['image_url']
        if not url.startswith('https://img.game8.jp/'):
            raise ValueError('Unexpected image host')
        stem = args.output / f'en_md_{enemy_id}'
        raw_path, png_path, receipt = (stem.with_suffix(s) for s in ('.source', '.png', '.json'))
        if receipt.exists() and raw_path.exists() and png_path.exists():
            previous = json.loads(receipt.read_text())
            if (previous['url'] == url and previous['source_sha256'] == sha(raw_path.read_bytes())
                    and previous['png'] == png_metadata(png_path.read_bytes())):
                log.append(previous)
                continue
        time.sleep(args.interval)
        response = subprocess.run(['curl', '--fail', '--silent', '--show-error',
                                   '--connect-timeout', '10', '--max-time', '40',
                                   '--max-filesize', '10485760', url], capture_output=True)
        if response.returncode:
            save_json(args.output.parent / 'download-error.json',
                      {'enemy_id': enemy_id, 'url': url, 'error': response.stderr.decode(errors='replace')})
            raise RuntimeError(f'Download stopped at enemy {enemy_id}; no retries or access workarounds')
        raw = response.stdout
        im = cv2.imdecode(np.frombuffer(raw, dtype=np.uint8), cv2.IMREAD_UNCHANGED)
        if im is None or min(im.shape[:2]) < 16:
            raise ValueError(f'Invalid or placeholder-sized image: {enemy_id}')
        ok, encoded = cv2.imencode('.png', im)
        if not ok:
            raise ValueError(f'PNG encoding failed: {enemy_id}')
        png = encoded.tobytes()
        meta = png_metadata(png)
        if not np.array_equal(im, cv2.imdecode(np.frombuffer(png, dtype=np.uint8), -1)):
            raise ValueError(f'Pixel mismatch: {enemy_id}')
        replace_atomic(raw_path, raw)
        replace_atomic(png_path, png)
        item = {'enemy_id': enemy_id, 'enemy_name': row['enemy_name'], 'url': url,
                'source_sha256': sha(raw), 'png': meta}
        save_json(receipt, item)
        log.append(item)
        if len(log) % 20 == 0:
            print(f'Staged {len(log)}/{len(rows)}; enemy_id={enemy_id}', flush=True)
    save_json(args.output.parent / 'download-results.json', log)
    print(f'Validated {len(log)} staged images', flush=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--mapping', type=Path, required=True)
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--interval', type=float, default=1.0)
    args = parser.parse_args()
    if args.interval < 1:
        parser.error('interval must be at least 1 second')
    run(args)
