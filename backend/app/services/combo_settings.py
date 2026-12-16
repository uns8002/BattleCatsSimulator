"""設定画面用の全コンボと必要形態。"""
import json
from sqlalchemy import text
from ..extensions import db
from .character_detail import json_value, reject_constant


def get_combos():
    with db.engine.connect() as connection:
        rows = connection.execute(text("""
            SELECT fc.form_combo_id, fc.form_combo_name, fc.effect_size,
                   c.combo_id, c.combo_name, c.combo_short_name, c.parameter_values,
                   slots.slot_number, m.form_id, m.character_id, m.form_name,
                   ia.storage_key AS image_url
            FROM form_combo fc
            JOIN combo c ON c.combo_id = fc.combo_id AND c.is_deleted = '0'
            JOIN (SELECT 1 AS slot_number UNION ALL SELECT 2 UNION ALL SELECT 3
                  UNION ALL SELECT 4 UNION ALL SELECT 5) slots ON 1 = 1
            JOIN forms m ON m.form_id = CASE slots.slot_number
                WHEN 1 THEN fc.form_id_1 WHEN 2 THEN fc.form_id_2 WHEN 3 THEN fc.form_id_3
                WHEN 4 THEN fc.form_id_4 WHEN 5 THEN fc.form_id_5 END
            LEFT JOIN image_assets ia ON ia.image_id = m.image_id AND ia.is_deleted = '0'
            WHERE fc.is_deleted = '0'
              AND NOT EXISTS (SELECT 1 FROM forms invalid
                  WHERE invalid.form_id IN (fc.form_id_1, fc.form_id_2, fc.form_id_3, fc.form_id_4, fc.form_id_5)
                    AND (invalid.is_deleted <> '0' OR invalid.is_active <> '1'))
            ORDER BY c.combo_id, fc.form_combo_id, slots.slot_number
        """)).mappings()
        result = {}
        for row in rows:
            item = json_value(dict(row))
            member = {key: item.pop(key) for key in
                      ('slot_number', 'form_id', 'character_id', 'form_name', 'image_url')}
            if isinstance(item['parameter_values'], str):
                item['parameter_values'] = json.loads(item['parameter_values'], parse_constant=reject_constant)
            combo = result.setdefault(item['form_combo_id'], {**item, 'members': []})
            combo['members'].append(member)
        return list(result.values())
