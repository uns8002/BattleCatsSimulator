"""Account-free administrator sessions. Secrets never enter the frontend bundle."""
import hashlib
import hmac
from collections import deque
from threading import Lock
from time import monotonic
from urllib.parse import urlparse

from flask import Blueprint, current_app, jsonify, request
from itsdangerous import BadSignature, URLSafeTimedSerializer

admin_bp = Blueprint('admin', __name__)
COOKIE = 'battlecats_admin'
SESSION_SECONDS = 4 * 60 * 60


def configure_admin(app):
    import os
    key = os.environ.get('ADMIN_KEY', '')
    origin = os.environ.get('ADMIN_ORIGIN', '')
    if key:
        if len(key.encode()) < 32:
            raise ValueError('ADMIN_KEYは32バイト以上のランダムな値を指定してください')
        parsed = urlparse(origin)
        if (parsed.scheme not in {'http', 'https'} or not parsed.netloc
                or parsed.username or parsed.password or parsed.path or parsed.query or parsed.fragment
                or (app.config['APP_ENV'] == 'production' and parsed.scheme != 'https')):
            raise ValueError('ADMIN_ORIGINには公開元URLを末尾スラッシュなしで指定してください（本番はhttps）')
    app.config.update(ADMIN_KEY=key, ADMIN_ORIGIN=origin)
    app.config['EDITOR_ENABLED'] = app.config['EDITOR_ENABLED'] or bool(key)
    app.extensions['admin_attempts'] = (Lock(), deque())


def local_editor():
    local = {'localhost', '127.0.0.1', '::1'}
    origin = request.headers.get('Origin')
    return (current_app.config['APP_ENV'] == 'development'
            and request.remote_addr in local
            and urlparse(request.host_url).hostname in local
            and (not origin or urlparse(origin).hostname in local))


def signer():
    return URLSafeTimedSerializer(current_app.config['ADMIN_KEY'], salt='battlecats-admin-v1')


def authenticated():
    if not current_app.config['ADMIN_KEY']:
        return False
    try:
        return signer().loads(request.cookies.get(COOKIE, ''), max_age=SESSION_SECONDS) == 'admin'
    except BadSignature:
        return False


def can_edit():
    return local_editor() or authenticated()


def trusted_write():
    return (request.headers.get('Origin') == current_app.config['ADMIN_ORIGIN']
            and request.headers.get('X-Character-Editor') == '1'
            and request.is_json)


@admin_bp.after_request
def no_cache(response):
    response.headers['Cache-Control'] = 'no-store'
    return response


@admin_bp.get('/admin/session')
def status():
    return jsonify(can_edit=can_edit(), authenticated=authenticated(),
                   available=bool(current_app.config['ADMIN_KEY']), local=local_editor())


@admin_bp.post('/admin/session')
def unlock():
    if not current_app.config['ADMIN_KEY']:
        return jsonify(error='管理者機能は未設定です。'), 404
    if not trusted_write():
        return jsonify(error='この接続元からの操作は許可されていません。'), 403
    # Limit guesses and memory use; this bucket is per worker, not per forwarded IP.
    lock, attempts = current_app.extensions['admin_attempts']
    with lock:
        now = monotonic()
        while attempts and attempts[0] <= now - 60:
            attempts.popleft()
        if len(attempts) >= 10:
            return jsonify(error='試行回数が多すぎます。1分後に再試行してください。'), 429, {'Retry-After': '60'}
        attempts.append(now)
    if request.content_length is None or request.content_length > 4096:
        return jsonify(error='入力内容が不正です。'), 400
    payload = request.get_json(silent=True)
    key = payload.get('key') if isinstance(payload, dict) else None
    if not isinstance(key, str) or not hmac.compare_digest(
            hashlib.sha256(key.encode()).digest(),
            hashlib.sha256(current_app.config['ADMIN_KEY'].encode()).digest()):
        return jsonify(error='管理者キーが正しくありません。'), 401
    response = jsonify(can_edit=True, authenticated=True, available=True, local=local_editor())
    response.set_cookie(COOKIE, signer().dumps('admin'), max_age=SESSION_SECONDS,
                        httponly=True, secure=current_app.config['APP_ENV'] == 'production',
                        samesite='Strict', path='/api')
    return response


@admin_bp.delete('/admin/session')
def lock():
    if not trusted_write():
        return jsonify(error='この接続元からの操作は許可されていません。'), 403
    response = jsonify(can_edit=local_editor(), authenticated=False,
                       available=bool(current_app.config['ADMIN_KEY']), local=local_editor())
    response.delete_cookie(COOKIE, path='/api', httponly=True,
                           secure=current_app.config['APP_ENV'] == 'production', samesite='Strict')
    return response
