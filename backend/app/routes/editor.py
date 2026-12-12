"""Authorized administrative endpoints."""
from flask import Blueprint, current_app, jsonify, request
from sqlalchemy.exc import SQLAlchemyError

editor_bp = Blueprint('editor', __name__)


@editor_bp.after_request
def no_cache(response):
    response.headers['Cache-Control'] = 'no-store'
    return response


@editor_bp.route('/characters/<int:character_id>/editor', methods=['GET', 'PUT'])
def character_editor(character_id):
    from ..services.character_editor import get_editor, save_editor, Conflict

    from .admin import can_edit, local_editor, trusted_write
    if not can_edit():
        return jsonify({'error': '管理者認証が必要です。ログイン画面で編集モードを解除してください。'}), 403
    if request.method == 'PUT' and not local_editor() and not trusted_write():
        return jsonify({'error': 'この接続元からの編集は許可されていません。'}), 403
    if not 1 <= character_id <= 2147483647:
        return jsonify({'error': 'キャラクターIDが不正です。'}), 400
    try:
        if request.method == 'GET':
            return jsonify(get_editor(character_id))
        if not request.is_json or request.headers.get('X-Character-Editor') != '1':
            return jsonify({'error': '保存リクエストの形式が不正です。'}), 400
        return jsonify(save_editor(character_id, request.get_json()))
    except Conflict as exc:
        return jsonify({'error': str(exc)}), 409
    except LookupError:
        return jsonify({'error': 'キャラクターが見つかりません。'}), 404
    except (ValueError, TypeError):
        return jsonify({'error': '入力内容が不正です。必須項目・マスタ・パラメータ定義を確認してください。'}), 400
    except SQLAlchemyError:
        current_app.logger.error('Character editor database operation failed')
        return jsonify({'error': '保存・取得に失敗しました。変更は保存されていません。'}), 500
