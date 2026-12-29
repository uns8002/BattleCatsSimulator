import contextlib
import io
import json
import tempfile
import unittest
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from tools.collect_enemies import catalog
from tools.import_enemies import ROOT, prepare, prepare_one


def page(ids, links):
    cards = ''.join(
        f'<a class="catalog-card--link" href="enemy1.php?id={i}&amp;lang=ja">'
        f'<h3 class="catalog-card__title">敵{i}</h3>'
        f'<img class="catalog-card__enemy-image" alt="敵{i}" src="img/enemy/{i}/0.png"></a>'
        for i in ids)
    return (cards + ''.join(f'<a href="enemy.php?page={p}&amp;lang=ja">{p}</a>' for p in links)).encode()


class FakeFetch:
    def __init__(self, pages):
        self.pages, self.requested = pages, []

    def read(self, url, path):
        number = int(parse_qs(urlsplit(url).query)['page'][0])
        self.requested.append(number)
        return self.pages[number]


class CollectionTests(unittest.TestCase):
    def test_follows_pagination_and_preserves_id_gaps(self):
        fetch = FakeFetch({1: page([0, 4], [1, 2, 'all']), 2: page([9], [1, 2])})
        with tempfile.TemporaryDirectory() as temp, contextlib.redirect_stdout(io.StringIO()):
            entries = catalog(fetch, Path(temp))
        self.assertEqual(fetch.requested, [1, 2])
        self.assertEqual([e['source_id'] for e in entries], [0, 4, 9])
        self.assertIn('id=9', entries[-1]['source_url'])

    def test_duplicate_across_pages_stops(self):
        fetch = FakeFetch({1: page([0], [2]), 2: page([0], [1])})
        with tempfile.TemporaryDirectory() as temp, contextlib.redirect_stdout(io.StringIO()):
            with self.assertRaisesRegex(ValueError, '複数ページ'):
                catalog(fetch, Path(temp))

    def test_missing_page_stops(self):
        fetch = FakeFetch({1: page([0], [3]), 3: page([2], [1])})
        with tempfile.TemporaryDirectory() as temp, contextlib.redirect_stdout(io.StringIO()):
            with self.assertRaisesRegex(ValueError, '抜け'):
                catalog(fetch, Path(temp))

    def test_trial_cache_preserves_approved_mapping(self):
        directory = ROOT / 'output/enemy-trial'
        if not (directory / 'collected.json').exists():
            self.skipTest('Local trial cache is not tracked')
        errors = []
        rows = prepare(directory, [0, 1, 2, 3, 4], errors)
        self.assertEqual(errors, [])
        self.assertEqual([r['enemy']['attack_frequency_frames'] for r in rows], [47, 37, 30, 67, 73])
        self.assertEqual([r['enemy']['attack_startup_frames'] for r in rows], [8, 8, 10, 8, 14])
        self.assertEqual([r['enemy']['drop_money'] for r in rows], [15, 30, 75, 400, 400])
        self.assertTrue(all(r['version'] == '1.0.0' for r in rows))

    def trial_row(self):
        directory = ROOT / 'output/enemy-trial'
        if not (directory / 'collected.json').exists():
            self.skipTest('Local trial cache is not tracked')
        return directory, json.loads((directory / 'collected.json').read_text())['rows'][0]

    def test_missing_required_name_is_not_invented(self):
        directory, row = self.trial_row()
        row['enemy_name'] = ''
        with self.assertRaisesRegex(ValueError, '敵名が空欄'):
            prepare_one(directory, 0, row, {})

    def test_supplemental_difference_keeps_primary_and_records_evidence(self):
        directory, row = self.trial_row()
        external = dict(id='0002', hp=90, attacks=[8, 0, 0], speed=5,
                        range=110, frequency=48, attackStart=8, money=15)
        result = prepare_one(directory, 0, row, {'わんこ': (external, '1.0.0', None, 3)})
        self.assertEqual(result['enemy']['attack_frequency_frames'], 47)
        self.assertEqual(result['comparison']['differences'], {
            'attack_frequency_frames': {'primary': 47, 'supplemental': 48}})

    def test_cached_stats_must_match_source_html(self):
        directory, row = self.trial_row()
        row['source_stats']['HP'] = '91'
        with self.assertRaisesRegex(ValueError, 'ステータスと不一致'):
            prepare_one(directory, 0, row, {})


if __name__ == '__main__':
    unittest.main()
