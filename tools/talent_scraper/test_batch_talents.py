import json
import tempfile
import unittest
from pathlib import Path
import batch_talents as b
import test_scrape_talents as core
import scrape_talents as s

class BatchTests(unittest.TestCase):
    def test_batch2_actor(self):
        item, db, identity, mappings = core.CoreTests().fixture()
        r = s.normalize(item, db, identity, mappings=mappings, actor='batch2')
        self.assertEqual(r['registration']['created_by'], 'batch2')
        self.assertEqual(r['registration']['updated_by'], 'batch2')
        self.assertIn("'batch2'", r['sql'])
        self.assertIn('WHERE NOT EXISTS', r['sql'])

    def test_reports_and_resume_file(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            states = {'0': {'status': '取得失敗', 'errors': ['接続\nエラー'], 'name': '=danger'}}
            b.write_json(root / 'progress.json', states)
            self.assertEqual(json.loads((root / 'progress.json').read_text()), states)
            b.reports(root, states)
            text = (root / 'issues_excel.txt').read_text(encoding='utf-8-sig')
            self.assertIn("'=danger", text)
            self.assertEqual(len(text.splitlines()), 2)
            self.assertEqual(len(text.splitlines()[0].split('\t')), len(text.splitlines()[1].split('\t')))
