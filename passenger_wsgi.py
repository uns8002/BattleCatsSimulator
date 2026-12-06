"""Passenger entry point. No dotenv loading and no database connection on import."""
import os
from pathlib import Path
import sys

# This entry point is for production only. Development continues to use Flask CLI.
if os.environ.get('APP_ENV') != 'production':
    raise RuntimeError('Passenger requires APP_ENV=production')
sys.path.insert(0, str(Path(__file__).resolve().parent / 'backend'))

from app import create_app
from app.passenger import ApiMountAdapter

application = ApiMountAdapter(create_app())
