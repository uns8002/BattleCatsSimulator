"""Battle Cats Simulatorのバックエンドパッケージ。"""


def create_app(test_config=None):
    """アプリを生成する。認識CLIのimport時にはWebアプリを初期化しない。"""
    from flask import Flask

    from .commands import register_commands
    from .config import configure_database, configure_environment
    from .extensions import db, migrate
    from .routes import register_blueprints

    class EnvironmentFlask(Flask):
        @property
        def debug(self):
            return self.config.get("DEBUG", False)

        @debug.setter
        def debug(self, value):
            # Flask CLI sets this after create_app, including when --debug is passed.
            self.config["DEBUG"] = bool(value) if self.config.get("APP_ENV") == "development" else False

    app = EnvironmentFlask(__name__)
    if test_config is not None:
        app.config.from_mapping(test_config)
    configure_environment(app)
    configure_database(app)
    db.init_app(app)
    migrate.init_app(app, db)
    register_commands(app)
    register_blueprints(app)
    return app
