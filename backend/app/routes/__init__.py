"""APIのBlueprint登録。"""

from .health import health_bp
from .characters import characters_bp
from .enemies import enemies_bp


def register_blueprints(app):
    from .admin import admin_bp, configure_admin
    configure_admin(app)
    app.register_blueprint(admin_bp, url_prefix="/api")
    app.register_blueprint(health_bp, url_prefix="/api")
    app.register_blueprint(characters_bp, url_prefix="/api")
    app.register_blueprint(enemies_bp, url_prefix="/api")
    if app.config["EDITOR_ENABLED"]:
        from .editor import editor_bp
        app.register_blueprint(editor_bp, url_prefix="/api")
