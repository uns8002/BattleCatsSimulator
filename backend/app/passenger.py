"""Keep Flask's /api routes for both unmounted and Passenger-mounted requests."""


class ApiMountAdapter:
    def __init__(self, app):
        self.app = app

    def __call__(self, environ, start_response):
        if environ.get('SCRIPT_NAME', '').rstrip('/') == '/api':
            environ = environ.copy()
            path = environ.get('PATH_INFO', '') or '/'
            # Passenger may pass either /characters or /api/characters.
            if path != '/api' and not path.startswith('/api/'):
                path = '/api' + path
            environ['SCRIPT_NAME'] = ''
            environ['PATH_INFO'] = path
        return self.app(environ, start_response)
