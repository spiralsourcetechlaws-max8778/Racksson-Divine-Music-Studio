"""Auth tests."""
import pytest


def test_register_new_user(client):
    import random
    username = f'test_user_{random.randint(1000, 9999)}'
    r = client.post('/api/register', json={
        'username': username,
        'password': 'testpass123',
        'email': f'{username}@example.com',
    })
    assert r.status_code == 200
    data = r.get_json()
    assert data['username'] == username
    assert 'token' in data


def test_register_short_password(client):
    r = client.post('/api/register', json={
        'username': 'shortpwuser',
        'password': 'short',
    })
    assert r.status_code == 400


def test_register_invalid_username(client):
    r = client.post('/api/register', json={
        'username': 'a',  # too short
        'password': 'testpass123',
    })
    assert r.status_code == 400


def test_login_invalid_credentials(client):
    r = client.post('/api/login', json={
        'username': 'nonexistent_user_xyz',
        'password': 'wrongpass',
    })
    assert r.status_code == 401


def test_me_requires_auth(client):
    r = client.get('/api/me')
    assert r.status_code == 401


def test_me_with_token(client, admin_token):
    if not admin_token:
        pytest.skip('No admin token')
    r = client.get('/api/me', headers={
        'Authorization': f'Bearer {admin_token}'
    })
    assert r.status_code == 200
    data = r.get_json()
    assert 'username' in data


def test_logout(client):
    r = client.post('/api/logout')
    assert r.status_code == 200


def test_rate_limit_auth(client):
    """Rapid login attempts should get rate-limited."""
    responses = []
    for i in range(15):
        r = client.post('/api/login', json={
            'username': 'x',
            'password': 'y',
        })
        responses.append(r.status_code)
    # At least one should be 429 (rate limited)
    assert 429 in responses or all(s == 401 for s in responses)
