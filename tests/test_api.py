"""API endpoint tests."""
import pytest
import json


def test_save_project(client):
    r = client.post('/api/save-project', json={
        'name': 'test_project_xyz',
        'bpm': 90,
        'tracks': [{'id': 'lead', 'pattern': [{'on': True, 'vel': 1, 'pitch': 0}] * 16}],
    })
    assert r.status_code == 200
    data = r.get_json()
    assert data['status'] == 'ok'
    assert 'filename' in data


def test_list_projects(client):
    r = client.get('/api/projects')
    assert r.status_code == 200
    data = r.get_json()
    assert 'files' in data
    assert 'db' in data


def test_starter_packs(client):
    r = client.get('/api/starter-packs')
    assert r.status_code == 200
    data = r.get_json()
    assert 'packs' in data
    assert len(data['packs']) >= 3


def test_starter_pack_detail(client):
    r = client.get('/api/starter-packs/divine-spiral')
    assert r.status_code == 200
    data = r.get_json()
    assert data['slug'] == 'divine-spiral'


def test_starter_pack_data(client):
    r = client.get('/api/starter-packs/divine-spiral/data')
    assert r.status_code == 200
    data = r.get_json()
    assert 'tracks' in data
    assert 'scenes' in data


def test_chakra_frequency(client):
    r = client.get('/api/chakra-frequency?chakra=heart')
    assert r.status_code == 200
    data = r.get_json()
    assert data['frequency'] > 0


def test_chakras_list(client):
    r = client.get('/api/chakras')
    assert r.status_code == 200
    data = r.get_json()
    assert 'chakras' in data
    assert len(data['chakras']) == 7


def test_save_piano_roll(client):
    r = client.post('/api/piano-rolls', json={
        'name': 'test_roll',
        'notes': [{'midi': 60, 'start': 0, 'duration': 4, 'velocity': 0.8}],
        'bpm': 90,
        'bars': 8,
    })
    assert r.status_code == 200
    data = r.get_json()
    assert data['status'] == 'ok'


def test_save_sidechain(client):
    r = client.post('/api/sidechain-presets', json={
        'name': 'test_sidechain',
        'params': {'threshold': -15, 'ratio': 4},
    })
    assert r.status_code == 200


def test_metrics_endpoint(client):
    r = client.get('/metrics')
    assert r.status_code == 200
    assert b'orriphael' in r.data
