"""Development-only administrative endpoints."""
from flask import Blueprint, current_app, jsonify, request
from sqlalchemy.exc import SQLAlchemyError

editor_bp = Blueprint('editor', __name__)


@editor_bp.route('/characters/<int:character_id>/editor', methods=['GET', 'PUT'])
def character_editor(character_id):
    from urllib.parse import urlparse
    from ..services.character_editor import get_editor, save_editor, Conflict

    # Authentication is not implemented in this app; administrative writes are local only.
    local = {'localhost', '127.0.0.1', '::1'}
    if request.remote_addr not in local or urlparse(request.host_url).hostname not in local:
        return jsonify({'error': '編集画面はlocalhostからのみ利用できます。'}), 403
    origin = request.headers.get('Origin')
    if origin and urlparse(origin).hostname not in local:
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
