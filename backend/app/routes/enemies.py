from flask import Blueprint, current_app, jsonify
from sqlalchemy.exc import SQLAlchemyError

from ..services.enemies import get_enemies, get_enemy

enemies_bp = Blueprint('enemies', __name__)


@enemies_bp.get('/enemies')
def enemies():
    try:
        return jsonify(get_enemies())
    except SQLAlchemyError as exc:
        current_app.logger.error('Enemy list query failed: %s', type(exc).__name__)
        return jsonify(error='敵キャラ一覧を取得できませんでした。'), 500


@enemies_bp.get('/enemies/<enemy_id>')
def enemy_detail(enemy_id):
    if (not enemy_id.isascii() or not enemy_id.isdecimal() or len(enemy_id) > 10
            or not 1 <= int(enemy_id) <= 2147483647):
        return jsonify(error='敵キャラIDが不正です。'), 400
    try:
        enemy = get_enemy(int(enemy_id))
        if enemy is None:
            return jsonify(error='敵キャラが見つかりません。'), 404
        return jsonify(enemy)
    except SQLAlchemyError as exc:
        current_app.logger.error('Enemy detail query failed: %s', type(exc).__name__)
        return jsonify(error='敵キャラ詳細を取得できませんでした。'), 500
