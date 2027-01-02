import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import cv2
import numpy as np

from tools.replace_enemy_images import mapping, png_metadata, replace_atomic


class ReplacementTests(unittest.TestCase):
    def enemy(self, name, enemy_id=1):
        return dict(enemy_id=enemy_id, image_id=enemy_id, enemy_name=name,
                    is_active='1', is_deleted='0')

    def entry(self, name):
        return dict(name=name, page_url='page', image_url='image', image_valid=True)

    def test_no_name_normalization(self):
        names = ['A', 'Ａ', ' A', 'A ', 'a']
        rows = mapping([self.enemy(n, i) for i, n in enumerate(names)], [self.entry('A')])
        self.assertEqual([r['status'] for r in rows], ['matched'] + ['unmatched'] * 4)

    def test_ambiguous_matches_and_inactive_are_excluded(self):
        self.assertEqual(mapping([self.enemy('A')], [self.entry('A')] * 2)[0]['status'],
                         'duplicate_game8_name')
        rows = mapping([self.enemy('A', 1), self.enemy('A', 2)], [self.entry('A')])
        self.assertTrue(all(r['status'] == 'duplicate_db_name' for r in rows))
        enemy = self.enemy('A')
        enemy['is_deleted'] = '1'
        self.assertEqual(mapping([enemy], [self.entry('A')])[0]['status'], 'inactive')

    def test_atomic_replace_failure_preserves_original(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'image.png'
            path.write_bytes(b'old')
            path.chmod(0o644)
            with patch('tools.replace_enemy_images.os.replace', side_effect=OSError('injected')):
                with self.assertRaises(OSError):
                    replace_atomic(path, b'new')
            self.assertEqual(path.read_bytes(), b'old')
            self.assertEqual(list(Path(directory).iterdir()), [path])
            replace_atomic(path, b'new')
            self.assertEqual(path.stat().st_mode & 0o777, 0o644)
            replace_atomic(path, b'old')
            self.assertEqual(path.read_bytes(), b'old')

    def test_png_requires_real_format_and_valid_dimensions(self):
        pixels = np.zeros((32, 39, 4), dtype=np.uint8)
        ok, png = cv2.imencode('.png', pixels)
        self.assertTrue(ok)
        self.assertEqual(png_metadata(png.tobytes())['image_width'], 39)
        for invalid in (b'<html>Error</html>', b'\x89PNG\r\n\x1a\n'):
            with self.assertRaises(ValueError):
                png_metadata(invalid)


if __name__ == '__main__':
    unittest.main()
