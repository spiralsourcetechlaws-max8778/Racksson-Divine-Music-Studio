"""Pytest fixtures for Orriphael tests."""
import os
import sys
import tempfile
import pytest

# Ensure app importable
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), '..')))

# Point DB at temp file before importing app
_temp_db = tempfile.NamedTemporaryFile(delete=False, suffix='.db')
_temp_db.close()
os.environ['DB_PATH'] = _temp_db.name


@pytest.fixture(scope='session')
def app_module():
    import app as app_module
    app_module.app.config['TESTING'] = True
    app_module.app.config['WTF_CSRF_ENABLED'] = False
    return app_module


@pytest.fixture
def app(app_module):
    return app_module.app


@pytest.fixture
def client(app):
    return app.test_client()


@pytest.fixture
def admin_token(client, app_module):
    """Get admin token for authenticated tests."""
    r = client.post('/api/login', json={
        'username': 'admin',
        'password': os.environ.get('ADMIN_PASSWORD', 'orriphael-admin'),
    })
    if r.status_code != 200:
        # Create admin first
        from utils.auth import hash_password
        from utils import database
        database.create_user('admin', hash_password('orriphael-admin'), is_admin=True)
        r = client.post('/api/login', json={
            'username': 'admin',
            'password': 'orriphael-admin',
        })
    data = r.get_json()
    return data.get('token') if data else None
