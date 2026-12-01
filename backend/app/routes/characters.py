"""キャラクター一覧API。"""

from flask import Blueprint, current_app, jsonify, request
from sqlalchemy.exc import SQLAlchemyError

from ..services.characters import get_characters

characters_bp = Blueprint('characters', __name__)


@characters_bp.get('/characters')
def characters():
    try:
        return jsonify(get_characters(request.args.get('rarity_name', '').strip() or None))
    except SQLAlchemyError as exc:
        # SQL・接続情報を含む生の例外はログにもレスポンスにも出さない。
        current_app.logger.error('Character list query failed: %s', type(exc).__name__)
        return jsonify({'error': 'キャラクター一覧を取得できませんでした。'}), 500


@characters_bp.get('/characters/<character_id>')
def character_detail(character_id):
    from ..services.character_detail import get_character_detail

    if (not character_id.isascii() or not character_id.isdecimal()
            or len(character_id) > 10 or not 1 <= int(character_id) <= 2147483647):
        return jsonify({'error': 'character_idには有効な正の整数を指定してください。'}), 400
    try:
        character = get_character_detail(int(character_id))
        if character is None:
            return jsonify({'error': 'キャラクターが見つかりません。'}), 404
        return jsonify(character)
    except SQLAlchemyError:
        return jsonify({'error': 'キャラクター詳細を取得できませんでした。'}), 500
    except ValueError as exc:
        current_app.logger.error('Character detail conversion failed: %s', exc)
        return jsonify({'error': 'キャラクター詳細データの形式が不正です。'}), 500


@characters_bp.route('/characters/<int:character_id>/editor', methods=['GET', 'PUT'])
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
