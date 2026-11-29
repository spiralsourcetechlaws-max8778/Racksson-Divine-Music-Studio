"""Orriphael — SQLite persistence (v4.9.1)

Tables: recordings, projects, sessions, samples, starter_packs,
        mastering_sessions, automation_presets, export_history,
        export_metadata, sidechain_presets, piano_rolls,
        users, user_sessions, audit_log, project_versions,
        project_members, schema_version
"""
import sqlite3, json, os
from datetime import datetime, timezone

_DB = os.path.join(os.path.dirname(__file__), '..', 'database.db')

# Bump this when you add a new migration step in _migrate().
SCHEMA_VERSION = 1


def _c():
    c = sqlite3.connect(_DB, timeout=10, check_same_thread=False)
    c.row_factory = sqlite3.Row
    c.execute('PRAGMA journal_mode=WAL')
    c.execute('PRAGMA foreign_keys=ON')
    return c


def _migrate(c):
    """Idempotent migrations.

    Runs AFTER init_db()'s executescript() (CREATE TABLE IF NOT EXISTS),
    so it patches older DBs whose tables predate a column add.
    """
    c.execute("CREATE TABLE IF NOT EXISTS schema_version (version INTEGER NOT NULL)")
    row = c.execute("SELECT version FROM schema_version").fetchone()
    version = row[0] if row else 0

    if version < 1:
        # v1: projects table drift — old DBs shipped without bpm/track_count/updated_at
        cols = {r[1] for r in c.execute("PRAGMA table_info(projects)").fetchall()}
        if cols:  # table exists
            if "bpm" not in cols:
                c.execute("ALTER TABLE projects ADD COLUMN bpm INTEGER DEFAULT 90")
            if "track_count" not in cols:
                c.execute("ALTER TABLE projects ADD COLUMN track_count INTEGER DEFAULT 0")
            if "updated_at" not in cols:
                c.execute("ALTER TABLE projects ADD COLUMN updated_at TIMESTAMP")
                c.execute("UPDATE projects SET updated_at = created_at WHERE updated_at IS NULL")
        version = 1

    # if version < 2: ... future steps here, bump SCHEMA_VERSION above ...

    c.execute("DELETE FROM schema_version")
    c.execute("INSERT INTO schema_version(version) VALUES (?)", (version,))


STARTER_PACKS = [
    {'slug':'divine-spiral','name':'Divine Eternal Spiral Source Cosmos',
     'description':'Meditative chakra drone — 50 BPM, OM 136.1 Hz',
     'category':'meditation','bpm':50,'duration_seconds':180,
     'json_file':'divine-spiral.json','color':'#ff66cc','emoji':'🌸'},
    {'slug':'eternal-spiral-love-song','name':'Eternal Spiral of Us',
     'description':'Full love ballad — 72 BPM, C→D modulation, 4:07',
     'category':'love-song','bpm':72,'duration_seconds':247,
     'json_file':'eternal-spiral-love-song.json','color':'#ff4d94','emoji':'💗'},
    {'slug':'starter-ambient','name':'Ambient Starter',
     'description':'Gentle intro — pad + strings + bells at 60 BPM',
     'category':'ambient','bpm':60,'duration_seconds':120,
     'json_file':'starter-ambient.json','color':'#7b8fff','emoji':'🌫️'},
]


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
        CREATE TABLE IF NOT EXISTS starter_packs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            slug TEXT UNIQUE NOT NULL, name TEXT NOT NULL,
            description TEXT, category TEXT DEFAULT 'starter',
            bpm INTEGER DEFAULT 90, duration_seconds INTEGER DEFAULT 120,
            json_file TEXT NOT NULL,
            color TEXT DEFAULT '#d4af37', emoji TEXT DEFAULT '🎵',
            downloads INTEGER DEFAULT 0, loads INTEGER DEFAULT 0,
            installed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );
        CREATE TABLE IF NOT EXISTS mastering_sessions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL, source_preset TEXT,
            target_lufs REAL DEFAULT -14, measured_lufs REAL, true_peak REAL,
            eq_low REAL DEFAULT 0, eq_mid REAL DEFAULT 0, eq_high REAL DEFAULT 0,
            comp_low REAL DEFAULT -20, comp_mid REAL DEFAULT -18, comp_high REAL DEFAULT -18,
            limiter_thresh REAL DEFAULT -1, master_gain REAL DEFAULT 0,
            notes TEXT,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );
        CREATE TABLE IF NOT EXISTS automation_presets (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL, data TEXT NOT NULL,
            duration_seconds REAL DEFAULT 60,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );
        CREATE TABLE IF NOT EXISTS export_history (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            filename TEXT NOT NULL, format TEXT NOT NULL,
            bit_depth INTEGER, kbps INTEGER, size_bytes INTEGER,
            lufs REAL, true_peak REAL, source TEXT,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );
        CREATE TABLE IF NOT EXISTS export_metadata (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            export_id INTEGER,
            title TEXT, artist TEXT, album TEXT, year TEXT,
            genre TEXT, composer TEXT, comment TEXT,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY(export_id) REFERENCES export_history(id)
        );
        CREATE TABLE IF NOT EXISTS sidechain_presets (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            threshold REAL DEFAULT -18, ratio REAL DEFAULT 4,
            attack REAL DEFAULT 0.005, release REAL DEFAULT 0.15,
            makeup REAL DEFAULT 0,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );
        CREATE TABLE IF NOT EXISTS piano_rolls (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL, notes TEXT NOT NULL,
            bpm INTEGER DEFAULT 90, bars INTEGER DEFAULT 8,
            instrument TEXT,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT UNIQUE NOT NULL,
            email TEXT UNIQUE,
            password_hash TEXT NOT NULL,
            is_admin INTEGER DEFAULT 0,
            is_active INTEGER DEFAULT 1,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            last_login TIMESTAMP,
            last_ip TEXT
        );
        CREATE TABLE IF NOT EXISTS user_sessions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            token_hash TEXT NOT NULL,
            ip TEXT, user_agent TEXT,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            expires_at TIMESTAMP,
            FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
        );
        CREATE TABLE IF NOT EXISTS audit_log (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER,
            action TEXT NOT NULL, target TEXT,
            ip TEXT, user_agent TEXT,
            success INTEGER DEFAULT 1, details TEXT,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );
        CREATE TABLE IF NOT EXISTS project_versions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            project_id INTEGER NOT NULL,
            version_number INTEGER NOT NULL,
            data TEXT NOT NULL,
            user_id INTEGER,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY(project_id) REFERENCES projects(id) ON DELETE CASCADE
        );
        CREATE TABLE IF NOT EXISTS project_members (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            project_id INTEGER NOT NULL,
            user_id INTEGER NOT NULL,
            role TEXT DEFAULT 'editor',
            joined_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY(project_id) REFERENCES projects(id) ON DELETE CASCADE,
            FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE,
            UNIQUE(project_id, user_id)
        );

        CREATE INDEX IF NOT EXISTS ix_rec_time ON recordings(created_at DESC);
        CREATE INDEX IF NOT EXISTS ix_proj_time ON projects(created_at DESC);
        CREATE INDEX IF NOT EXISTS ix_sess_time ON sessions(created_at DESC);
        CREATE INDEX IF NOT EXISTS ix_starter_slug ON starter_packs(slug);
        CREATE INDEX IF NOT EXISTS ix_master_time ON mastering_sessions(created_at DESC);
        CREATE INDEX IF NOT EXISTS ix_export_time ON export_history(created_at DESC);
        CREATE INDEX IF NOT EXISTS ix_sidechain_time ON sidechain_presets(created_at DESC);
        CREATE INDEX IF NOT EXISTS ix_pianoroll_time ON piano_rolls(created_at DESC);
        CREATE INDEX IF NOT EXISTS ix_users_name ON users(username);
        CREATE INDEX IF NOT EXISTS ix_sessions_user ON user_sessions(user_id);
        CREATE INDEX IF NOT EXISTS ix_audit_user ON audit_log(user_id);
        CREATE INDEX IF NOT EXISTS ix_audit_time ON audit_log(created_at DESC);
        CREATE INDEX IF NOT EXISTS ix_projver ON project_versions(project_id, version_number DESC);
        CREATE INDEX IF NOT EXISTS ix_projmem ON project_members(project_id, user_id);
    ''')
    c.commit()

    # Bring older DBs up to the current shape
    _migrate(c)
    c.commit()
    c.close()

    try:
        seed_starter_packs()
    except Exception:
        pass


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
def save_project(name, data, bpm=90, track_count=0, user_id=None):
    c = _c()
    cur = c.execute('INSERT INTO projects (name,data,bpm,track_count) VALUES (?,?,?,?)',
                    (name, data, bpm, track_count))
    pid = cur.lastrowid
    c.execute('INSERT INTO project_versions (project_id, version_number, data, user_id) VALUES (?, 1, ?, ?)',
              (pid, data, user_id))
    c.commit(); c.close()
    return pid

def update_project(pid, data, user_id=None):
    c = _c()
    c.execute('UPDATE projects SET data=?, updated_at=CURRENT_TIMESTAMP WHERE id=?', (data, pid))
    row = c.execute('SELECT MAX(version_number) FROM project_versions WHERE project_id=?', (pid,)).fetchone()
    next_ver = (row[0] or 0) + 1
    c.execute('INSERT INTO project_versions (project_id, version_number, data, user_id) VALUES (?,?,?,?)',
              (pid, next_ver, data, user_id))
    c.commit(); c.close()
    return next_ver

def list_projects(limit=100):
    c = _c()
    rows = c.execute('SELECT id,name,bpm,track_count,created_at FROM projects ORDER BY created_at DESC LIMIT ?',
                     (limit,)).fetchall()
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

def list_project_versions(pid, limit=50):
    c = _c()
    rows = c.execute('SELECT id, version_number, user_id, created_at FROM project_versions WHERE project_id=? ORDER BY version_number DESC LIMIT ?',
                     (pid, limit)).fetchall()
    c.close()
    return [dict(r) for r in rows]

def get_project_version(pid, version):
    c = _c()
    r = c.execute('SELECT * FROM project_versions WHERE project_id=? AND version_number=?',
                  (pid, version)).fetchone()
    c.close()
    return dict(r) if r else None

def add_project_member(pid, user_id, role='editor'):
    c = _c()
    try:
        c.execute('INSERT OR IGNORE INTO project_members (project_id, user_id, role) VALUES (?,?,?)',
                  (pid, user_id, role))
        c.commit()
    finally:
        c.close()

def list_project_members(pid):
    c = _c()
    rows = c.execute('''SELECT pm.role, pm.joined_at, u.id, u.username
                        FROM project_members pm
                        JOIN users u ON u.id = pm.user_id
                        WHERE pm.project_id = ?''', (pid,)).fetchall()
    c.close()
    return [dict(r) for r in rows]

def remove_project_member(pid, user_id):
    c = _c()
    c.execute('DELETE FROM project_members WHERE project_id=? AND user_id=?', (pid, user_id))
    c.commit(); c.close()


# ---------- SESSIONS ----------
def save_session(name, data, version='1.0'):
    c = _c()
    cur = c.execute('INSERT INTO sessions (name,data,version) VALUES (?,?,?)',
                    (name, data, version))
    c.commit(); sid = cur.lastrowid; c.close()
    return sid

def list_sessions(limit=100):
    c = _c()
    rows = c.execute('SELECT id,name,version,created_at FROM sessions ORDER BY created_at DESC LIMIT ?',
                     (limit,)).fetchall()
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


# ---------- STARTER PACKS ----------
def seed_starter_packs():
    c = _c()
    for pack in STARTER_PACKS:
        c.execute('INSERT OR IGNORE INTO starter_packs (slug, name, description, category, bpm, duration_seconds, json_file, color, emoji) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
            (pack['slug'], pack['name'], pack['description'], pack['category'],
             pack['bpm'], pack['duration_seconds'], pack['json_file'],
             pack['color'], pack['emoji']))
    c.commit(); c.close()

def list_starter_packs(category=None):
    c = _c()
    if category:
        rows = c.execute('SELECT * FROM starter_packs WHERE category=? ORDER BY installed_at DESC', (category,)).fetchall()
    else:
        rows = c.execute('SELECT * FROM starter_packs ORDER BY installed_at DESC').fetchall()
    c.close()
    return [dict(r) for r in rows]

def get_starter_pack(slug):
    c = _c()
    row = c.execute('SELECT * FROM starter_packs WHERE slug=?', (slug,)).fetchone()
    c.close()
    return dict(row) if row else None

def increment_starter_download(slug):
    c = _c()
    c.execute('UPDATE starter_packs SET downloads = downloads + 1 WHERE slug=?', (slug,))
    c.commit(); c.close()

def increment_starter_load(slug):
    c = _c()
    c.execute('UPDATE starter_packs SET loads = loads + 1 WHERE slug=?', (slug,))
    c.commit(); c.close()

def get_all_starter_packs_with_stats():
    c = _c()
    rows = c.execute('SELECT *, (downloads * 3 + loads) AS score FROM starter_packs ORDER BY score DESC, installed_at DESC').fetchall()
    c.close()
    return [dict(r) for r in rows]


# ---------- MASTERING ----------
def save_mastering_session(name, source_preset, params, measured_lufs=None, true_peak=None):
    c = _c()
    cur = c.execute('INSERT INTO mastering_sessions (name, source_preset, target_lufs, measured_lufs, true_peak, eq_low, eq_mid, eq_high, comp_low, comp_mid, comp_high, limiter_thresh, master_gain, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        (name, source_preset, params.get('target_lufs', -14), measured_lufs, true_peak,
         params.get('eq_low', 0), params.get('eq_mid', 0), params.get('eq_high', 0),
         params.get('comp_low', -20), params.get('comp_mid', -18), params.get('comp_high', -18),
         params.get('limiter_thresh', -1), params.get('master_gain', 0),
         params.get('notes', '')))
    c.commit(); sid = cur.lastrowid; c.close()
    return sid

def list_mastering_sessions(limit=50):
    c = _c()
    rows = c.execute('SELECT * FROM mastering_sessions ORDER BY created_at DESC LIMIT ?', (limit,)).fetchall()
    c.close()
    return [dict(r) for r in rows]

def get_mastering_session(sid):
    c = _c()
    r = c.execute('SELECT * FROM mastering_sessions WHERE id=?', (sid,)).fetchone()
    c.close()
    return dict(r) if r else None

def delete_mastering_session(sid):
    c = _c()
    c.execute('DELETE FROM mastering_sessions WHERE id=?', (sid,))
    c.commit(); c.close()


# ---------- AUTOMATION ----------
def save_automation_preset(name, data, duration_seconds=60):
    c = _c()
    cur = c.execute('INSERT INTO automation_presets (name, data, duration_seconds) VALUES (?,?,?)',
                    (name, json.dumps(data), duration_seconds))
    c.commit(); pid = cur.lastrowid; c.close()
    return pid

def list_automation_presets(limit=50):
    c = _c()
    rows = c.execute('SELECT id, name, duration_seconds, created_at FROM automation_presets ORDER BY created_at DESC LIMIT ?',
                     (limit,)).fetchall()
    c.close()
    return [dict(r) for r in rows]

def get_automation_preset(pid):
    c = _c()
    r = c.execute('SELECT * FROM automation_presets WHERE id=?', (pid,)).fetchone()
    c.close()
    if r:
        d = dict(r)
        try: d['data'] = json.loads(d['data'])
        except Exception: pass
        return d
    return None

def delete_automation_preset(pid):
    c = _c()
    c.execute('DELETE FROM automation_presets WHERE id=?', (pid,))
    c.commit(); c.close()


# ---------- EXPORTS ----------
def log_export(filename, format, bit_depth=None, kbps=None, size_bytes=None, lufs=None, true_peak=None, source=None):
    c = _c()
    cur = c.execute('INSERT INTO export_history (filename, format, bit_depth, kbps, size_bytes, lufs, true_peak, source) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        (filename, format, bit_depth, kbps, size_bytes, lufs, true_peak, source))
    c.commit(); eid = cur.lastrowid; c.close()
    return eid

def list_exports(limit=100):
    c = _c()
    rows = c.execute('SELECT * FROM export_history ORDER BY created_at DESC LIMIT ?', (limit,)).fetchall()
    c.close()
    return [dict(r) for r in rows]

def save_export_metadata(export_id, metadata):
    c = _c()
    cur = c.execute('INSERT INTO export_metadata (export_id, title, artist, album, year, genre, composer, comment) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        (export_id, metadata.get('title',''), metadata.get('artist',''),
         metadata.get('album',''), metadata.get('year',''),
         metadata.get('genre',''), metadata.get('composer',''),
         metadata.get('comment','')))
    c.commit(); mid = cur.lastrowid; c.close()
    return mid


# ---------- SIDECHAIN ----------
def save_sidechain_preset(name, params):
    c = _c()
    cur = c.execute('INSERT INTO sidechain_presets (name, threshold, ratio, attack, release, makeup) VALUES (?, ?, ?, ?, ?, ?)',
        (name, params.get('threshold', -18), params.get('ratio', 4),
         params.get('attack', 0.005), params.get('release', 0.15), params.get('makeup', 0)))
    c.commit(); pid = cur.lastrowid; c.close()
    return pid

def list_sidechain_presets(limit=50):
    c = _c()
    rows = c.execute('SELECT * FROM sidechain_presets ORDER BY created_at DESC LIMIT ?', (limit,)).fetchall()
    c.close()
    return [dict(r) for r in rows]

def delete_sidechain_preset(pid):
    c = _c()
    c.execute('DELETE FROM sidechain_presets WHERE id=?', (pid,))
    c.commit(); c.close()


# ---------- PIANO ROLLS ----------
def save_piano_roll(name, notes, bpm=90, bars=8, instrument=None):
    c = _c()
    cur = c.execute('INSERT INTO piano_rolls (name, notes, bpm, bars, instrument) VALUES (?, ?, ?, ?, ?)',
        (name, json.dumps(notes), bpm, bars, instrument))
    c.commit(); pid = cur.lastrowid; c.close()
    return pid

def list_piano_rolls(limit=50):
    c = _c()
    rows = c.execute('SELECT id, name, bpm, bars, instrument, created_at FROM piano_rolls ORDER BY created_at DESC LIMIT ?',
                     (limit,)).fetchall()
    c.close()
    return [dict(r) for r in rows]

def get_piano_roll(pid):
    c = _c()
    r = c.execute('SELECT * FROM piano_rolls WHERE id=?', (pid,)).fetchone()
    c.close()
    if r:
        d = dict(r)
        try: d['notes'] = json.loads(d['notes'])
        except Exception: pass
        return d
    return None

def delete_piano_roll(pid):
    c = _c()
    c.execute('DELETE FROM piano_rolls WHERE id=?', (pid,))
    c.commit(); c.close()


# ---------- USERS ----------
def create_user(username, password_hash, email=None, is_admin=False):
    c = _c()
    try:
        cur = c.execute('INSERT INTO users (username, email, password_hash, is_admin) VALUES (?, ?, ?, ?)',
                        (username, email, password_hash, 1 if is_admin else 0))
        c.commit()
        return cur.lastrowid
    finally:
        c.close()

def get_user_by_username(username):
    c = _c()
    row = c.execute('SELECT * FROM users WHERE username=?', (username,)).fetchone()
    c.close()
    return dict(row) if row else None

def get_user_by_id(user_id):
    c = _c()
    row = c.execute('SELECT * FROM users WHERE id=?', (user_id,)).fetchone()
    c.close()
    return dict(row) if row else None

def update_last_login(user_id, ip=None):
    c = _c()
    c.execute('UPDATE users SET last_login=CURRENT_TIMESTAMP, last_ip=? WHERE id=?', (ip, user_id))
    c.commit(); c.close()

def list_users(limit=100):
    c = _c()
    rows = c.execute('SELECT id, username, email, is_admin, is_active, created_at, last_login FROM users ORDER BY created_at DESC LIMIT ?',
                     (limit,)).fetchall()
    c.close()
    return [dict(r) for r in rows]

def deactivate_user(user_id):
    c = _c()
    c.execute('UPDATE users SET is_active=0 WHERE id=?', (user_id,))
    c.commit(); c.close()

def count_users():
    c = _c()
    n = c.execute('SELECT COUNT(*) FROM users').fetchone()[0]
    c.close()
    return n

def log_audit(user_id, action, target=None, ip=None, user_agent=None, success=True, details=None):
    c = _c()
    c.execute('INSERT INTO audit_log (user_id, action, target, ip, user_agent, success, details) VALUES (?, ?, ?, ?, ?, ?, ?)',
        (user_id, action, target, ip, user_agent, 1 if success else 0, details))
    c.commit(); c.close()

def list_audit_log(limit=200):
    c = _c()
    rows = c.execute('SELECT * FROM audit_log ORDER BY created_at DESC LIMIT ?', (limit,)).fetchall()
    c.close()
    return [dict(r) for r in rows]


# ---------- STATS ----------
def get_stats():
    c = _c()
    s = {
        'recordings': c.execute('SELECT COUNT(*) FROM recordings').fetchone()[0],
        'projects': c.execute('SELECT COUNT(*) FROM projects').fetchone()[0],
        'sessions': c.execute('SELECT COUNT(*) FROM sessions').fetchone()[0],
        'samples': c.execute('SELECT COUNT(*) FROM samples').fetchone()[0],
        'starter_packs': c.execute('SELECT COUNT(*) FROM starter_packs').fetchone()[0],
        'mastering_sessions': c.execute('SELECT COUNT(*) FROM mastering_sessions').fetchone()[0],
        'automation_presets': c.execute('SELECT COUNT(*) FROM automation_presets').fetchone()[0],
        'exports': c.execute('SELECT COUNT(*) FROM export_history').fetchone()[0],
        'piano_rolls': c.execute('SELECT COUNT(*) FROM piano_rolls').fetchone()[0],
        'sidechain_presets': c.execute('SELECT COUNT(*) FROM sidechain_presets').fetchone()[0],
        'users': c.execute('SELECT COUNT(*) FROM users').fetchone()[0],
        'project_versions': c.execute('SELECT COUNT(*) FROM project_versions').fetchone()[0],
        'db_size_bytes': os.path.getsize(_DB) if os.path.exists(_DB) else 0,
        'server_time': datetime.now(timezone.utc).isoformat(),
    }
    c.close()
    return s
