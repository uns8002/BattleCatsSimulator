"""敵キャラの読み取り。未導入の属性・能力は未提供として扱う。"""
from sqlalchemy import text

from ..extensions import db

FROM_ENEMIES = """
FROM enemies e
LEFT JOIN image_assets ia ON ia.image_id = e.image_id AND ia.is_deleted = '0'
WHERE e.is_deleted = '0' AND e.is_active = '1'
"""
LIST_COLUMNS = 'e.enemy_id, e.enemy_name, e.enemy_short_name, ia.storage_key AS image_url'
STAT_FIELDS = ('hp', 'attack_power', 'knockbacks', 'movement_speed',
               'attack_frequency_frames', 'attack_startup_frames', 'attack_range', 'drop_money')


def get_enemies():
    with db.engine.connect() as connection:
        return [dict(row) for row in connection.execute(text(
            f'SELECT {LIST_COLUMNS} {FROM_ENEMIES} ORDER BY e.enemy_id')).mappings()]


def get_enemy(enemy_id):
    sql = text(f"""
        SELECT {LIST_COLUMNS}, e.description_body,
               {', '.join('e.' + field for field in STAT_FIELDS)},
               (SELECT gv.game_version FROM game_versions gv
                WHERE gv.game_version_id = e.game_version_id AND gv.is_deleted = '0') AS game_version_name
        {FROM_ENEMIES} AND e.enemy_id = :enemy_id
    """)
    with db.engine.connect() as connection:
        row = connection.execute(sql, {'enemy_id': enemy_id}).mappings().first()
    if row is None:
        return None
    result = dict(row)
    result['stats'] = {field: result.pop(field) for field in STAT_FIELDS}
    # null=未提供。将来の登録済みだが該当なし（[]）と区別する。
    result.update(attributes=None, abilities=None)
    return result
