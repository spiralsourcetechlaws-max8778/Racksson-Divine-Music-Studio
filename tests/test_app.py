"""Basic app tests."""
import pytest


def test_index_page(client):
    r = client.get('/')
    assert r.status_code == 200
    assert b'Orriphael' in r.data


def test_health(client):
    r = client.get('/health')
    assert r.status_code == 200
    data = r.get_json()
    assert data['status'] == 'ok'


def test_stats(client):
    r = client.get('/api/stats')
    assert r.status_code == 200
    data = r.get_json()
    assert 'recordings' in data
    assert 'projects' in data


def test_manifest(client):
    r = client.get('/manifest.webmanifest')
    assert r.status_code == 200


def test_404(client):
    r = client.get('/nonexistent-route-xyz')
    assert r.status_code == 404


@pytest.mark.parametrize('route', [
    '/orriphael-dashboard',
    '/orriphael-lab',
    '/orriphael-mixer',
    '/orriphael-fx',
    '/orriphael-drums',
    '/orriphael-recorder',
    '/orriphael-arranger',
    '/orriphael-downloads',
    '/orriphael-starter-packs',
    '/orriphael-mastering',
    '/orriphael-automation',
    '/orriphael-analysis',
    '/orriphael-midi',
    '/orriphael-pianoroll',
    '/orriphael-export-pro',
    '/orriphael-divine-spiral',
    '/orriphael-love-song',
    '/login',
    '/studio_pro',
])
def test_pages_load(client, route):
    r = client.get(route)
    assert r.status_code == 200, f'{route} returned {r.status_code}'
