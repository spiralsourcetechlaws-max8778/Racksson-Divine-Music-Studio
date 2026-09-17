"""Orriphael — SQLite persistence for recordings, projects, sessions, samples."""
import sqlite3, json, os
from datetime import datetime

_DB = os.path.join(os.path.dirname(__file__), '..', 'database.db')


def _c():
    c = sqlite3.connect(_DB, timeout=10, check_same_thread=False)
    c.row_factory = sqlite3.Row
    c.execute('PRAGMA journal_mode=WAL')
    c.execute('PRAGMA foreign_keys=ON')
    return c


def init_db():
    c = _c()
    c.executescript('''
        CREATE TABLE IF NOT EXISTS recordings (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            title TEXT, chakra_frequency TEXT, filename TEXT NOT NULL,
            size_bytes INTEGER, mime_type TEXT,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );
        CREATE TABLE IF NOT EXISTS projects (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL, data TEXT NOT NULL,
            bpm INTEGER DEFAULT 90, track_count INTEGER DEFAULT 0,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );
        CREATE TABLE IF NOT EXISTS sessions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL, data TEXT NOT NULL,
            version TEXT DEFAULT '1.0',
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );
        CREATE TABLE IF NOT EXISTS samples (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            filename TEXT UNIQUE NOT NULL,
            original_name TEXT, category TEXT DEFAULT 'custom',
            size_bytes INTEGER, mime_type TEXT,
            uploaded_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );
        CREATE INDEX IF NOT EXISTS ix_rec_time ON recordings(created_at DESC);
        CREATE INDEX IF NOT EXISTS ix_proj_time ON projects(created_at DESC);
        CREATE INDEX IF NOT EXISTS ix_sess_time ON sessions(created_at DESC);
        CREATE INDEX IF NOT EXISTS ix_samp_time ON samples(uploaded_at DESC);
    ''')
    c.commit()
    c.close()


# ---------- RECORDINGS ----------
def save_recording(m, fn, size_bytes=None, mime_type=None):
    c = _c()
    cur = c.execute('INSERT INTO recordings (title,chakra_frequency,filename,size_bytes,mime_type) VALUES (?,?,?,?,?)',
                    (m.get('title',''), m.get('chakra_frequency',''), fn, size_bytes, mime_type))
    c.commit(); rid = cur.lastrowid; c.close()
    return rid


def list_recordings(limit=100):
    c = _c()
    rows = c.execute('SELECT * FROM recordings ORDER BY created_at DESC LIMIT ?', (limit,)).fetchall()
    c.close()
    return [dict(r) for r in rows]


def delete_recording(rid):
    c = _c()
    row = c.execute('SELECT filename FROM recordings WHERE id=?', (rid,)).fetchone()
    c.execute('DELETE FROM recordings WHERE id=?', (rid,))
    c.commit(); c.close()
    return row['filename'] if row else None


# ---------- PROJECTS ----------
def save_project(name, data, bpm=90, track_count=0):
    c = _c()
    cur = c.execute('INSERT INTO projects (name,data,bpm,track_count) VALUES (?,?,?,?)',
                    (name, data, bpm, track_count))
    c.commit(); pid = cur.lastrowid; c.close()
    return pid


def list_projects(limit=100):
    c = _c()
    rows = c.execute('SELECT id,name,bpm,track_count,created_at FROM projects ORDER BY created_at DESC LIMIT ?', (limit,)).fetchall()
    c.close()
    return [dict(r) for r in rows]


def get_project(pid):
    c = _c()
    r = c.execute('SELECT * FROM projects WHERE id=?', (pid,)).fetchone()
    c.close()
    return dict(r) if r else None


def delete_project(pid):
    c = _c()
    c.execute('DELETE FROM projects WHERE id=?', (pid,))
    c.commit(); c.close()


# ---------- SESSIONS ----------
def save_session(name, data, version='1.0'):
    c = _c()
    cur = c.execute('INSERT INTO sessions (name,data,version) VALUES (?,?,?)', (name, data, version))
    c.commit(); sid = cur.lastrowid; c.close()
    return sid


def list_sessions(limit=100):
    c = _c()
    rows = c.execute('SELECT id,name,version,created_at FROM sessions ORDER BY created_at DESC LIMIT ?', (limit,)).fetchall()
    c.close()
    return [dict(r) for r in rows]


def get_session(sid):
    c = _c()
    r = c.execute('SELECT * FROM sessions WHERE id=?', (sid,)).fetchone()
    c.close()
    return dict(r) if r else None


def delete_session(sid):
    c = _c()
    c.execute('DELETE FROM sessions WHERE id=?', (sid,))
    c.commit(); c.close()


# ---------- SAMPLES ----------
def register_sample(fn, original_name=None, category='custom', size_bytes=None, mime_type=None):
    c = _c()
    try:
        c.execute('INSERT OR REPLACE INTO samples (filename,original_name,category,size_bytes,mime_type) VALUES (?,?,?,?,?)',
                  (fn, original_name or fn, category, size_bytes, mime_type))
        c.commit()
    finally:
        c.close()


def list_samples(category=None):
    c = _c()
    if category:
        rows = c.execute('SELECT * FROM samples WHERE category=? ORDER BY uploaded_at DESC', (category,)).fetchall()
    else:
        rows = c.execute('SELECT * FROM samples ORDER BY uploaded_at DESC').fetchall()
    c.close()
    return [dict(r) for r in rows]


def delete_sample(fn):
    c = _c()
    c.execute('DELETE FROM samples WHERE filename=?', (fn,))
    c.commit(); c.close()


# ---------- STATS ----------
def get_stats():
    c = _c()
    s = {
        'recordings': c.execute('SELECT COUNT(*) FROM recordings').fetchone()[0],
        'projects': c.execute('SELECT COUNT(*) FROM projects').fetchone()[0],
        'sessions': c.execute('SELECT COUNT(*) FROM sessions').fetchone()[0],
        'samples': c.execute('SELECT COUNT(*) FROM samples').fetchone()[0],
        'db_size_bytes': os.path.getsize(_DB) if os.path.exists(_DB) else 0,
        'server_time': datetime.utcnow().isoformat(),
    }
    c.close()
    return s
