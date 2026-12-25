#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Orriphael Music Studio — Flask Backend
Version: 5.0.0 · Full Enterprise · Sentry · WebSocket · Analytics
"""
import os, io, json, time, zipfile, logging
from logging.handlers import RotatingFileHandler
from datetime import datetime, timedelta, timezone
from flask import (
    Flask, render_template, request, jsonify,
    send_from_directory, send_file, Response, make_response
)
from werkzeug.exceptions import HTTPException

from utils import database, chakra_utils
from utils.file_utils import safe_name, unique_name, allowed_extension, ensure_dir
from utils.auth import (
    hash_password, verify_password, create_token, decode_token,
    get_token_from_request, require_auth, require_admin, optional_auth,
)
from utils.rate_limit import rate_limit, rate_limit_auth, cleanup_buckets
from utils.websocket import init_socketio, SOCKETIO_AVAILABLE
from utils.cloud_storage import get_storage


BASE_DIR = os.path.dirname(os.path.abspath(__file__))

# ============================================================
# MODULE VERSIONS (bump on client module update)
# ============================================================
MODULES = {
    'arranger': 'v3',
    'studio_pro': 'v3',
    'mixer': 'v4',
    'piano_roll': 'v2',
    'midi': 'v2',
    'recorder': 'v2',
    'automation': 'v2',
    'mastering': 'v2',
    'export_pro': 'v2',
    'lab': 'v2',
    'drums': 'v2',
    'harmonizer': 'v2',
    'harmonizer_fx': 'v2',
    'fx': 'v2',
    'instrumentals': 'v2',
    'analysis': 'v2',
    'diagnostics': 'v1.1',
    'downloads': 'v1',
    'collab': 'v2',
}

APP_VERSION = '5.0.0'

app = Flask(
    __name__,
    static_folder=os.path.join(BASE_DIR, 'static'),
    template_folder=os.path.join(BASE_DIR, 'templates')
)
app.config.from_pyfile('config.py', silent=True)
app.config.setdefault('HOST', '0.0.0.0')
app.config.setdefault('APP_VERSION', APP_VERSION)
app.config.setdefault('PORT', 8000)
app.config.setdefault('DEBUG', False)
app.config.setdefault('SECRET_KEY', os.environ.get('SECRET_KEY', 'orriphael-change-me'))
app.config.setdefault('MAX_CONTENT_LENGTH', 500 * 1024 * 1024)
app.config.setdefault('ENABLE_LOGGING', True)
app.config.setdefault('LOG_FILE', 'orriphael.log')
app.config.setdefault('ALLOWED_AUDIO_EXTENSIONS',
                     {'wav','mp3','ogg','webm','flac','m4a','aac','opus'})

# Directories
UPLOAD_DIR     = ensure_dir(os.path.join(app.static_folder, 'audio', 'uploads'))
SAMPLES_DIR    = ensure_dir(os.path.join(app.static_folder, 'audio', 'samples'))
RECORDINGS_DIR = ensure_dir(os.path.join(app.static_folder, 'audio', 'recordings'))
PROJECTS_DIR   = ensure_dir(os.path.join(app.static_folder, 'projects'))
ICONS_DIR      = ensure_dir(os.path.join(app.static_folder, 'racksson_assets', 'icons'))
DATA_DIR       = ensure_dir(os.path.join(app.static_folder, 'data'))
REFERENCE_DIR  = ensure_dir(os.path.join(app.static_folder, 'audio', 'references'))
LOG_DIR        = ensure_dir(os.path.join(BASE_DIR, 'logs'))

storage = get_storage(app.static_folder)

if app.config.get('ENABLE_LOGGING', True) and not app.debug:
    log_file = os.path.join(LOG_DIR, app.config.get('LOG_FILE', 'orriphael.log'))
    fh = RotatingFileHandler(log_file, maxBytes=10*1024*1024, backupCount=5)
    fh.setLevel(logging.INFO)
    fh.setFormatter(logging.Formatter('[%(asctime)s] %(levelname)s: %(message)s'))
    app.logger.addHandler(fh)
    app.logger.setLevel(logging.INFO)

sentry_dsn = os.environ.get('SENTRY_DSN')
if sentry_dsn:
    try:
        import sentry_sdk
        from sentry_sdk.integrations.flask import FlaskIntegration
        sentry_sdk.init(
            dsn=sentry_dsn,
            integrations=[FlaskIntegration()],
            traces_sample_rate=float(os.environ.get('SENTRY_TRACES_RATE', '0.1')),
            environment=os.environ.get('SENTRY_ENV', 'production'),
        )
        app.logger.info('Sentry initialized')
    except ImportError:
        app.logger.warning('SENTRY_DSN set but sentry-sdk not installed')

try:
    database.init_db()
    if database.count_users() == 0:
        admin_user = os.environ.get('ADMIN_USERNAME', 'admin')
        admin_pass = os.environ.get('ADMIN_PASSWORD', 'orriphael-admin')
        database.create_user(admin_user, hash_password(admin_pass), is_admin=True)
        app.logger.warning(f'⚠️  Created default admin: {admin_user} / {admin_pass} — CHANGE PASSWORD!')
    app.logger.info('Orriphael DB initialised')
except Exception as e:
    app.logger.error(f'DB init failed: {e}')

socketio = init_socketio(app)


@app.after_request
def add_headers(response):
    if response.mimetype == 'text/html':
        response.headers['Cache-Control'] = 'no-store, no-cache, must-revalidate, max-age=0'
        response.headers['Pragma'] = 'no-cache'
        response.headers['Expires'] = '0'
    response.headers['X-Content-Type-Options'] = 'nosniff'
    response.headers['X-Frame-Options'] = 'SAMEORIGIN'
    return response


def wants_json():
    return (request.path.startswith('/api/') or
            request.accept_mimetypes.best == 'application/json')


def list_audio_files(directory, prefix=None):
    try:
        files = []
        for f in os.listdir(directory):
            if prefix and not f.startswith(prefix):
                continue
            ext = f.rsplit('.', 1)[-1].lower() if '.' in f else ''
            if ext in app.config['ALLOWED_AUDIO_EXTENSIONS']:
                files.append(f)
        files.sort(reverse=True)
        return files
    except OSError:
        return []


# ============================================================
# AUTH ROUTES
# ============================================================
@app.route('/login')
def login_page():
    return render_template('login.html', title="Login")


@app.route('/api/register', methods=['POST'])
@rate_limit_auth
def api_register():
    try:
        data = request.get_json(force=True) or {}
        username = (data.get('username') or '').strip()
        password = data.get('password') or ''
        email = (data.get('email') or '').strip() or None

        if len(username) < 3 or len(username) > 32:
            return jsonify({'error': 'Username must be 3-32 chars'}), 400
        if not username.replace('_', '').replace('-', '').isalnum():
            return jsonify({'error': 'Username: letters, numbers, _, - only'}), 400
        if len(password) < 8:
            return jsonify({'error': 'Password must be at least 8 chars'}), 400
        if database.get_user_by_username(username):
            return jsonify({'error': 'Username already taken'}), 400

        pwd_hash = hash_password(password)
        user_id = database.create_user(username, pwd_hash, email=email)
        token = create_token(user_id, username, is_admin=False)

        ip = request.headers.get('X-Forwarded-For', request.remote_addr)
        database.log_audit(user_id, 'register', target=username, ip=ip,
                          user_agent=request.headers.get('User-Agent'))

        resp = make_response(jsonify({'status': 'ok', 'username': username, 'token': token}))
        resp.set_cookie('orriphael_token', token, httponly=True, samesite='Lax', max_age=86400)
        return resp
    except Exception as e:
        app.logger.exception('register failed')
        return jsonify({'error': str(e)}), 500


@app.route('/api/login', methods=['POST'])
@rate_limit_auth
def api_login():
    try:
        data = request.get_json(force=True) or {}
        username = (data.get('username') or '').strip()
        password = data.get('password') or ''

        user = database.get_user_by_username(username)
        ip = request.headers.get('X-Forwarded-For', request.remote_addr)

        if not user or not verify_password(password, user['password_hash']):
            database.log_audit(user['id'] if user else None, 'login_failed',
                              target=username, ip=ip, success=False)
            return jsonify({'error': 'Invalid credentials'}), 401

        if not user.get('is_active', 1):
            return jsonify({'error': 'Account deactivated'}), 403

        database.update_last_login(user['id'], ip)
        token = create_token(user['id'], user['username'], bool(user['is_admin']))
        database.log_audit(user['id'], 'login', ip=ip, user_agent=request.headers.get('User-Agent'))

        resp = make_response(jsonify({
            'status': 'ok', 'username': user['username'],
            'admin': bool(user['is_admin']), 'token': token
        }))
        resp.set_cookie('orriphael_token', token, httponly=True, samesite='Lax', max_age=86400)
        return resp
    except Exception as e:
        app.logger.exception('login failed')
        return jsonify({'error': str(e)}), 500


@app.route('/api/logout', methods=['POST'])
def api_logout():
    resp = make_response(jsonify({'status': 'ok'}))
    resp.delete_cookie('orriphael_token')
    return resp


@app.route('/api/me')
@optional_auth
def api_me():
    from flask import g
    if not getattr(g, 'user_id', None):
        return jsonify({'error': 'not authenticated'}), 401
    return jsonify({'user_id': g.user_id, 'username': g.username, 'is_admin': g.is_admin})


@app.route('/api/users')
@require_admin
def api_list_users():
    return jsonify({'users': database.list_users()})


@app.route('/api/audit-log')
@require_admin
def api_audit_log():
    return jsonify({'log': database.list_audit_log()})


# ============================================================
# PAGE ROUTES
# ============================================================
@app.route('/')
def index(): return render_template('index.html', title="Orriphael")

@app.route('/dashboard')
def dashboard(): return render_template('dashboard.html', title="Dashboard")

@app.route('/studio_pro')
def studio_pro(): return render_template('studio_pro.html', title="Studio Pro 3.0")

@app.route('/mixer')
def mixer(): return render_template('mixer.html', title="Mixer")

@app.route('/harmonizer')
def harmonizer(): return render_template('harmonizer.html', title="Harmonizer V2")

@app.route('/harmonizer-fx')
def harmonizer_fx(): return render_template('harmonizer-fx.html', title="Harmonizer FX V2")

@app.route('/instrumentals')
def instrumentals(): return render_template('instrumentals.html', title="Instrumental Pads V2")

@app.route('/recorder')
def recorder(): return render_template('recorder.html', title="Recorder V2")

@app.route('/orriphael')
def orriphael_mixer(): return render_template('orriphael-mixer.html', title="Mixer 4.0")

@app.route('/orriphael-fx')
def orriphael_fx(): return render_template('orriphael-fx.html', title="FX Rack V2")

@app.route('/orriphael-lab')
def orriphael_lab():
    return render_template('orriphael-lab.html', title="Instrument Lab V2",
                           default_category=request.args.get('cat', 'keys'))

@app.route('/orriphael-drums')
def orriphael_drums(): return render_template('orriphael-drums.html', title="Drums V2")

@app.route('/orriphael-dashboard')
def orriphael_dashboard(): return render_template('orriphael-dashboard.html', title="Dashboard")

@app.route('/orriphael-recorder')
def orriphael_recorder(): return render_template('orriphael-recorder.html', title="Recorder V2")

@app.route('/orriphael-arranger')
def orriphael_arranger(): return render_template('orriphael-arranger.html', title="Arranger V3")

@app.route('/orriphael-downloads')
def orriphael_downloads(): return render_template('orriphael-downloads.html', title="Downloads")

@app.route('/orriphael-divine-spiral')
def orriphael_divine_spiral(): return render_template('orriphael-divine-spiral.html', title="Divine Spiral")

@app.route('/orriphael-love-song')
def orriphael_love_song(): return render_template('orriphael-love-song.html', title="Love Song")

@app.route('/orriphael-starter-packs')
def orriphael_starter_packs():
    try: packs = database.get_all_starter_packs_with_stats()
    except Exception: packs = database.list_starter_packs()
    return render_template('orriphael-starter-packs.html', packs=packs, title="Starter Packs")

@app.route('/orriphael-mastering')
def orriphael_mastering(): return render_template('orriphael-mastering.html', title="Mastering Console V2")

@app.route('/orriphael-automation')
def orriphael_automation(): return render_template('orriphael-automation.html', title="Automation V2")

@app.route('/orriphael-analysis')
def orriphael_analysis(): return render_template('orriphael-analysis.html', title="Analysis")

@app.route('/orriphael-midi')
def orriphael_midi(): return render_template('orriphael-midi.html', title="MIDI")

@app.route('/orriphael-pianoroll')
def orriphael_pianoroll(): return render_template('orriphael-pianoroll.html', title="Piano Roll V2")

@app.route('/orriphael-export-pro')
def orriphael_export_pro(): return render_template('orriphael-export-pro.html', title="Export Pro V2")

@app.route('/orriphael-collab')
def orriphael_collab(): return render_template('orriphael-collab.html', title="Collaboration")

@app.route('/orriphael-keys')
def orriphael_keys(): return render_template('orriphael-lab.html', title="Keys", default_category='keys')

@app.route('/orriphael-strings')
def orriphael_strings(): return render_template('orriphael-lab.html', title="Strings", default_category='strings')

@app.route('/orriphael-brass')
def orriphael_brass(): return render_template('orriphael-lab.html', title="Brass", default_category='brass')

@app.route('/orriphael-synths')
def orriphael_synths(): return render_template('orriphael-lab.html', title="Synths", default_category='synth')

@app.route('/orriphael-synths2')
def orriphael_synths2(): return render_template('orriphael-lab.html', title="Advanced Synths", default_category='synth')

@app.route('/orriphael-world')
def orriphael_world(): return render_template('orriphael-lab.html', title="World", default_category='world')

@app.route('/orriphael-samplers')
def orriphael_samplers(): return render_template('orriphael-lab.html', title="Bass", default_category='bass')

@app.route('/test')
def test_page(): return render_template('test.html')

@app.route('/diagnostics')
def diagnostics_page():
    try:
        from utils.diagnostics import run_full_check
        report = run_full_check()
    except Exception as e:
        report = {
            'healthy': False,
            'errors': [str(e)],
            'checks': [],
            'routes': [],
            'templates': [],
            'static': [],
            'version': APP_VERSION,
        }
    if request.args.get('json') == '1' or wants_json():
        return jsonify(report)
    return render_template('diagnostics.html', report=report)


# ============================================================
# PROJECT API (with versions for Phase 4)
# ============================================================
@app.route('/api/save-project', methods=['POST'])
@rate_limit()
def api_save_project():
    try:
        data = request.get_json(force=True)
        if not data: return jsonify({'error': 'no data'}), 400
        name = safe_name(data.get('name', 'project'), fallback='project')
        filename = f"{name}_{int(time.time())}.json"
        with open(os.path.join(PROJECTS_DIR, filename), 'w', encoding='utf-8') as fh:
            json.dump(data, fh, ensure_ascii=False, indent=2)
        pid = database.save_project(name, json.dumps(data),
                                    bpm=int(data.get('bpm', 90)),
                                    track_count=len(data.get('tracks', [])))
        return jsonify({'status': 'ok', 'filename': filename, 'id': pid})
    except Exception as e:
        return jsonify({'error': str(e)}), 500

@app.route('/api/projects')
def api_projects():
    try:
        files = []
        for fn in sorted(os.listdir(PROJECTS_DIR), reverse=True):
            if fn.endswith('.json'):
                fp = os.path.join(PROJECTS_DIR, fn)
                files.append({'filename': fn, 'path': f'/static/projects/{fn}',
                              'size': os.path.getsize(fp)})
    except OSError:
        files = []
    return jsonify({'files': files, 'db': database.list_projects()})

@app.route('/api/projects/<int:pid>', methods=['GET', 'PUT', 'DELETE'])
def api_project_detail(pid):
    if request.method == 'DELETE':
        database.delete_project(pid)
        return jsonify({'status': 'ok'})
    if request.method == 'PUT':
        try:
            data = request.get_json(force=True) or {}
            new_version = database.update_project(pid, json.dumps(data.get('data', {})))
            return jsonify({'status': 'ok', 'version': new_version})
        except Exception as e:
            return jsonify({'error': str(e)}), 500
    row = database.get_project(pid)
    return jsonify(row) if row else (jsonify({'error': 'not found'}), 404)

@app.route('/api/projects/<int:pid>/versions', methods=['GET', 'POST'])
def api_project_versions(pid):
    if request.method == 'POST':
        try:
            data = request.get_json(force=True) or {}
            new_version = database.update_project(pid, json.dumps(data.get('data', {})))
            return jsonify({'status': 'ok', 'version': new_version})
        except Exception as e:
            return jsonify({'error': str(e)}), 500
    return jsonify({'versions': database.list_project_versions(pid)})

@app.route('/api/projects/<int:pid>/versions/<int:version>')
def api_project_version(pid, version):
    row = database.get_project_version(pid, version)
    if not row: return jsonify({'error': 'not found'}), 404
    try: row['data'] = json.loads(row['data'])
    except Exception: pass
    return jsonify(row)

@app.route('/api/projects/<int:pid>/members', methods=['GET', 'POST'])
def api_project_members(pid):
    if request.method == 'POST':
        try:
            data = request.get_json(force=True) or {}
            user_id = data.get('user_id')
            role = data.get('role', 'editor')
            database.add_project_member(pid, user_id, role)
            return jsonify({'status': 'ok'})
        except Exception as e:
            return jsonify({'error': str(e)}), 500
    return jsonify({'members': database.list_project_members(pid)})


# ============================================================
# RECORDINGS / SAMPLES / STARTERS / ETC
# ============================================================
@app.route('/api/save-recording', methods=['POST'])
@rate_limit()
def api_save_recording():
    if 'audio_data' not in request.files:
        return jsonify({'error': 'no file'}), 400
    f = request.files['audio_data']
    if not f.filename: return jsonify({'error': 'empty'}), 400
    fn = unique_name(RECORDINGS_DIR, f"recording_{int(time.time())}_{safe_name(f.filename)}")
    f.save(os.path.join(RECORDINGS_DIR, fn))
    size = os.path.getsize(os.path.join(RECORDINGS_DIR, fn))
    rid = database.save_recording(
        {'title': request.form.get('title', ''),
         'chakra_frequency': request.form.get('chakra_frequency', '')},
        fn, size_bytes=size, mime_type=f.mimetype)
    return jsonify({'status': 'ok', 'id': rid, 'filename': fn, 'size': size})

@app.route('/api/recordings')
def api_recordings():
    files = list_audio_files(RECORDINGS_DIR, prefix='recording_')
    return jsonify({'recordings': files, 'db': database.list_recordings()})

@app.route('/api/sessions', methods=['GET', 'POST'])
@rate_limit()
def api_sessions():
    if request.method == 'POST':
        try:
            d = request.get_json(force=True) or {}
            sid = database.save_session(
                d.get('name') or f"Session {datetime.now(timezone.utc).isoformat()}",
                json.dumps(d), version=d.get('version', '1.0'))
            return jsonify({'status': 'ok', 'id': sid})
        except Exception as e:
            return jsonify({'error': str(e)}), 500
    return jsonify({'sessions': database.list_sessions()})

@app.route('/api/chakra-frequency')
def api_chakra_frequency():
    c = request.args.get('chakra', 'heart')
    return jsonify({'chakra': c,
                    'frequency': chakra_utils.get_chakra_frequency(c),
                    'all': chakra_utils.get_all_chakras()})

@app.route('/api/chakras')
def api_chakras():
    return jsonify({'chakras': chakra_utils.list_canonical_chakras()})

@app.route('/api/upload-sample', methods=['POST'])
@rate_limit()
def api_upload_sample():
    if 'sample' not in request.files:
        return jsonify({'error': 'No file'}), 400
    f = request.files['sample']
    if not f.filename: return jsonify({'error': 'No file'}), 400
    if not allowed_extension(f.filename, app.config['ALLOWED_AUDIO_EXTENSIONS']):
        return jsonify({'error': 'type not allowed'}), 400
    fn = unique_name(SAMPLES_DIR, safe_name(f.filename))
    f.save(os.path.join(SAMPLES_DIR, fn))
    size = os.path.getsize(os.path.join(SAMPLES_DIR, fn))
    database.register_sample(fn, original_name=f.filename,
                             category=request.form.get('category', 'custom'),
                             size_bytes=size, mime_type=f.mimetype)
    return jsonify({'status': 'ok', 'filename': fn, 'size': size})

@app.route('/api/samples')
def api_samples():
    files = list_audio_files(SAMPLES_DIR)
    return jsonify({'samples': files, 'db': database.list_samples()})

@app.route('/api/starter-packs')
def api_starter_packs():
    try: packs = database.get_all_starter_packs_with_stats()
    except Exception: packs = database.list_starter_packs()
    return jsonify({'packs': packs})

@app.route('/api/starter-packs/<slug>/data')
def api_starter_pack_data(slug):
    pack = database.get_starter_pack(slug)
    if not pack: return jsonify({'error': 'not found'}), 404
    path = os.path.join(DATA_DIR, pack['json_file'])
    if not os.path.exists(path): return jsonify({'error': 'missing'}), 404
    with open(path, 'r', encoding='utf-8') as fh:
        return jsonify(json.load(fh))

@app.route('/api/starter-packs/<slug>/download')
@rate_limit()
def api_starter_pack_download(slug):
    pack = database.get_starter_pack(slug)
    if not pack: return jsonify({'error': 'not found'}), 404
    path = os.path.join(DATA_DIR, pack['json_file'])
    if not os.path.exists(path): return jsonify({'error': 'missing'}), 404
    try: database.increment_starter_download(slug)
    except Exception: pass
    return send_from_directory(DATA_DIR, pack['json_file'], as_attachment=True,
                               download_name=f"Orriphael_{slug}.json")

# ============================================================
# STARTER PACKS — ZIP download + load counter (client fixes)
# ============================================================
@app.route('/api/starter-packs/all/zip')
@rate_limit()
def api_starter_packs_all_zip():
    try:
        packs = database.list_starter_packs() or []
    except Exception:
        packs = []
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, 'w', zipfile.ZIP_DEFLATED) as zf:
        for p in packs:
            try:
                fn = p.get('json_file') if isinstance(p, dict) else None
                if not fn:
                    continue
                fp = os.path.join(DATA_DIR, fn)
                if os.path.exists(fp):
                    zf.write(fp, arcname=fn)
            except Exception:
                continue
    buf.seek(0)
    return send_file(buf, mimetype='application/zip',
                     as_attachment=True,
                     download_name=f"Orriphael_Starters_{int(time.time())}.zip")


@app.route('/api/starter-packs/<slug>/load', methods=['POST'])
def api_starter_pack_load(slug):
    try:
        for m in ('increment_starter_load', 'increment_starter_loads', 'bump_starter_load'):
            if hasattr(database, m):
                getattr(database, m)(slug)
                break
    except Exception:
        pass
    return jsonify({'status': 'ok'})


@app.route('/api/exports', methods=['GET', 'POST'])
def api_exports():
    if request.method == 'POST':
        try:
            d = request.get_json(force=True) or {}
            eid = database.log_export(d.get('filename', ''), d.get('format', 'wav'),
                d.get('bit_depth'), d.get('kbps'), d.get('size_bytes'),
                d.get('lufs'), d.get('true_peak'), d.get('source', ''))
            return jsonify({'status': 'ok', 'id': eid})
        except Exception as e:
            return jsonify({'error': str(e)}), 500
    return jsonify({'exports': database.list_exports()})

@app.route('/api/piano-rolls', methods=['GET', 'POST'])
def api_piano_rolls():
    if request.method == 'POST':
        try:
            d = request.get_json(force=True) or {}
            pid = database.save_piano_roll(d.get('name', 'Roll'), d.get('notes', []),
                int(d.get('bpm', 90)), int(d.get('bars', 8)), d.get('instrument'))
            return jsonify({'status': 'ok', 'id': pid})
        except Exception as e:
            return jsonify({'error': str(e)}), 500
    return jsonify({'rolls': database.list_piano_rolls()})

@app.route('/api/sidechain-presets', methods=['GET', 'POST'])
def api_sidechain_presets():
    if request.method == 'POST':
        try:
            d = request.get_json(force=True) or {}
            pid = database.save_sidechain_preset(d.get('name', 'Sidechain'), d.get('params', {}))
            return jsonify({'status': 'ok', 'id': pid})
        except Exception as e:
            return jsonify({'error': str(e)}), 500
    return jsonify({'presets': database.list_sidechain_presets()})


# ============================================================
# STATS / HEALTH / METRICS (Phase 5)
# ============================================================


# ============================================================
# DOWNLOADS CENTER — file serving + bulk ZIP + deletes
# ============================================================


def _zip_dir_to_bytes(directory, prefix=None):
    """Create a ZIP of all files in a directory. Returns BytesIO."""
    buf = io.BytesIO()
    try:
        with zipfile.ZipFile(buf, 'w', zipfile.ZIP_DEFLATED) as zf:
            for fn in sorted(os.listdir(directory)):
                if fn.startswith('.'):
                    continue
                if prefix and not fn.startswith(prefix):
                    continue
                fp = os.path.join(directory, fn)
                if os.path.isfile(fp):
                    try:
                        zf.write(fp, arcname=fn)
                    except Exception:
                        continue
    except Exception as e:
        app.logger.warning('zip_dir failed: ' + str(e))
    buf.seek(0)
    return buf


def _db_delete_verified(table, col, val):
    """Delete row with pre-check. Returns True only if a row was actually removed.
    Uses direct SQL — bypasses database.* methods to honestly report rowcount.
    """
    try:
        import sqlite3
        db_path = os.environ.get('DATABASE_PATH') or os.path.join(BASE_DIR, 'database.db')
        if not os.path.exists(db_path):
            return False
        conn = sqlite3.connect(db_path, timeout=10)
        try:
            tbl = conn.execute(
                "SELECT name FROM sqlite_master WHERE type='table' AND name=?",
                (table,)
            ).fetchone()
            if not tbl:
                return False
            exists = conn.execute(
                'SELECT 1 FROM ' + table + ' WHERE ' + col + '=? LIMIT 1',
                (val,)
            ).fetchone()
            if not exists:
                return False
            cur = conn.execute(
                'DELETE FROM ' + table + ' WHERE ' + col + '=?',
                (val,)
            )
            conn.commit()
            return cur.rowcount > 0
        finally:
            conn.close()
    except Exception as e:
        app.logger.warning('DB delete %s.%s=%r failed: %s' % (table, col, val, e))
        return False


@app.route('/api/download-recording/<path:filename>')
def api_download_recording(filename):
    return send_from_directory(RECORDINGS_DIR, filename, as_attachment=True)


@app.route('/api/download-sample/<path:filename>')
def api_download_sample(filename):
    return send_from_directory(SAMPLES_DIR, filename, as_attachment=True)


@app.route('/api/download-project-file/<path:filename>')
def api_download_project_file(filename):
    return send_from_directory(PROJECTS_DIR, filename, as_attachment=True)


@app.route('/api/download-project/<int:pid>')
def api_download_project(pid):
    try:
        row = database.get_project(pid)
        if not row:
            return jsonify({'error': 'not found'}), 404
        payload = json.dumps(row, indent=2, ensure_ascii=False).encode('utf-8')
        buf = io.BytesIO(payload)
        raw_name = row.get('name', 'project_' + str(pid)) if isinstance(row, dict) else ('project_' + str(pid))
        name = safe_name(raw_name, fallback='project') or 'project'
        return send_file(buf, mimetype='application/json',
                         as_attachment=True,
                         download_name=name + '_' + str(pid) + '.json')
    except Exception as e:
        app.logger.exception('download-project failed')
        return jsonify({'error': str(e)}), 500


@app.route('/api/download-session/<int:sid>')
def api_download_session(sid):
    try:
        sessions = database.list_sessions() or []
        target = None
        for s in sessions:
            if isinstance(s, dict) and s.get('id') == sid:
                target = s
                break
        if not target:
            return jsonify({'error': 'not found'}), 404
        payload = json.dumps(target, indent=2, ensure_ascii=False).encode('utf-8')
        buf = io.BytesIO(payload)
        name = safe_name(target.get('name', 'session_' + str(sid)), fallback='session') or 'session'
        return send_file(buf, mimetype='application/json',
                         as_attachment=True,
                         download_name=name + '_' + str(sid) + '.json')
    except Exception as e:
        app.logger.exception('download-session failed')
        return jsonify({'error': str(e)}), 500


@app.route('/api/download-all-recordings')
@rate_limit()
def api_download_all_recordings():
    buf = _zip_dir_to_bytes(RECORDINGS_DIR, prefix='recording_')
    return send_file(buf, mimetype='application/zip', as_attachment=True,
                     download_name='Orriphael_Recordings_' + str(int(time.time())) + '.zip')


@app.route('/api/download-all-samples')
@rate_limit()
def api_download_all_samples():
    buf = _zip_dir_to_bytes(SAMPLES_DIR)
    return send_file(buf, mimetype='application/zip', as_attachment=True,
                     download_name='Orriphael_Samples_' + str(int(time.time())) + '.zip')


@app.route('/api/download-all-projects')
@rate_limit()
def api_download_all_projects():
    buf = _zip_dir_to_bytes(PROJECTS_DIR)
    return send_file(buf, mimetype='application/zip', as_attachment=True,
                     download_name='Orriphael_Projects_' + str(int(time.time())) + '.zip')


@app.route('/api/recordings/<path:filename>', methods=['DELETE'])
@rate_limit()
def api_recording_delete(filename):
    safe = os.path.basename(filename)
    if not safe or safe.startswith('.') or '..' in safe:
        return jsonify({'error': 'invalid filename'}), 400
    fp = os.path.join(RECORDINGS_DIR, safe)
    file_removed = False
    if os.path.isfile(fp):
        try:
            os.remove(fp)
            file_removed = True
        except OSError as e:
            app.logger.warning('recording file remove failed: ' + str(e))
    db_removed = _db_delete_verified('recordings', 'filename', safe)
    return jsonify({'status': 'ok', 'file_removed': file_removed, 'db_removed': db_removed})


@app.route('/api/samples/<path:filename>', methods=['DELETE'])
@rate_limit()
def api_sample_delete(filename):
    safe = os.path.basename(filename)
    if not safe or safe.startswith('.') or '..' in safe:
        return jsonify({'error': 'invalid filename'}), 400
    fp = os.path.join(SAMPLES_DIR, safe)
    file_removed = False
    if os.path.isfile(fp):
        try:
            os.remove(fp)
            file_removed = True
        except OSError as e:
            app.logger.warning('sample file remove failed: ' + str(e))
    db_removed = _db_delete_verified('samples', 'filename', safe)
    return jsonify({'status': 'ok', 'file_removed': file_removed, 'db_removed': db_removed})


@app.route('/api/sessions/<int:sid>', methods=['DELETE'])
@rate_limit()
def api_session_delete(sid):
    db_removed = _db_delete_verified('sessions', 'id', sid)
    return jsonify({'status': 'ok', 'db_removed': db_removed})


# ============================================================
# DB-BACKED ENDPOINTS (v5.1 addition — missing routes for existing tables)
# ============================================================

# ---------- AUTOMATION PRESETS ----------
@app.route('/api/automation-presets', methods=['GET', 'POST'])
@rate_limit()
def api_automation_presets():
    if request.method == 'POST':
        try:
            d = request.get_json(force=True) or {}
            pid = database.save_automation_preset(
                d.get('name', 'Automation'),
                d.get('data', {}),
                float(d.get('duration_seconds', 60))
            )
            return jsonify({'status': 'ok', 'id': pid})
        except Exception as e:
            return jsonify({'error': str(e)}), 500
    return jsonify({'presets': database.list_automation_presets()})


@app.route('/api/automation-presets/<int:pid>', methods=['GET', 'DELETE'])
def api_automation_preset_detail(pid):
    if request.method == 'DELETE':
        database.delete_automation_preset(pid)
        return jsonify({'status': 'ok'})
    row = database.get_automation_preset(pid)
    return jsonify(row) if row else (jsonify({'error': 'not found'}), 404)


# ---------- MASTERING SESSIONS ----------
@app.route('/api/mastering-sessions', methods=['GET', 'POST'])
@rate_limit()
def api_mastering_sessions():
    if request.method == 'POST':
        try:
            d = request.get_json(force=True) or {}
            sid = database.save_mastering_session(
                d.get('name', 'Mastering'),
                d.get('source_preset', ''),
                d.get('params', {}),
                d.get('measured_lufs'),
                d.get('true_peak')
            )
            return jsonify({'status': 'ok', 'id': sid})
        except Exception as e:
            return jsonify({'error': str(e)}), 500
    return jsonify({'sessions': database.list_mastering_sessions()})


@app.route('/api/mastering-sessions/<int:sid>', methods=['GET', 'DELETE'])
def api_mastering_session_detail(sid):
    if request.method == 'DELETE':
        database.delete_mastering_session(sid)
        return jsonify({'status': 'ok'})
    row = database.get_mastering_session(sid)
    return jsonify(row) if row else (jsonify({'error': 'not found'}), 404)


# ---------- PIANO ROLL DETAIL (single) ----------
@app.route('/api/piano-rolls/<int:pid>', methods=['GET', 'DELETE'])
def api_piano_roll_detail(pid):
    if request.method == 'DELETE':
        database.delete_piano_roll(pid)
        return jsonify({'status': 'ok'})
    row = database.get_piano_roll(pid)
    return jsonify(row) if row else (jsonify({'error': 'not found'}), 404)


# ---------- SIDECHAIN PRESET DELETE ----------
@app.route('/api/sidechain-presets/<int:pid>', methods=['DELETE'])
@rate_limit()
def api_sidechain_preset_delete(pid):
    database.delete_sidechain_preset(pid)
    return jsonify({'status': 'ok'})


# ---------- EXPORT METADATA ----------
@app.route('/api/export-metadata', methods=['POST'])
@rate_limit()
def api_export_metadata():
    try:
        d = request.get_json(force=True) or {}
        mid = database.save_export_metadata(
            d.get('export_id'),
            {
                'title': d.get('title', ''),
                'artist': d.get('artist', ''),
                'album': d.get('album', ''),
                'year': d.get('year', ''),
                'genre': d.get('genre', ''),
                'composer': d.get('composer', ''),
                'comment': d.get('comment', ''),
            }
        )
        return jsonify({'status': 'ok', 'id': mid})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/stats')
def api_stats():
    s = database.get_stats()
    s['modules'] = MODULES
    return jsonify(s)

@app.route('/health')
def health():
    return jsonify({'status': 'ok', 'version': '5.0.0',
                    'time': datetime.now(timezone.utc).isoformat(),
                    'db': os.path.exists(os.path.join(BASE_DIR, 'database.db')),
                    'websocket': SOCKETIO_AVAILABLE, 'modules': MODULES})

@app.route('/metrics')
def metrics():
    try:
        import psutil
        cpu = psutil.cpu_percent()
        mem = psutil.virtual_memory().percent
    except ImportError:
        cpu = 0; mem = 0
    stats = database.get_stats()
    lines = [
        '# HELP orriphael_users_total Total users',
        '# TYPE orriphael_users_total gauge',
        f'orriphael_users_total {stats.get("users", 0)}',
        f'orriphael_recordings_total {stats["recordings"]}',
        f'orriphael_projects_total {stats["projects"]}',
        f'orriphael_exports_total {stats["exports"]}',
        f'orriphael_db_size_bytes {stats["db_size_bytes"]}',
        f'orriphael_cpu_percent {cpu}',
        f'orriphael_memory_percent {mem}',
    ]
    return Response('\n'.join(lines) + '\n', mimetype='text/plain')


# ============================================================
# PWA / STATIC
# ============================================================
@app.route('/manifest.webmanifest')
def manifest(): return send_from_directory(app.static_folder, 'manifest.webmanifest')

@app.route('/sw.js')
def service_worker(): return send_from_directory(app.static_folder, 'sw.js')

@app.route('/favicon.ico')
def favicon():
    for c in [os.path.join(app.static_folder, 'img', 'favicon.ico'),
              os.path.join(ICONS_DIR, 'icon-192.png')]:
        if os.path.exists(c):
            return send_from_directory(os.path.dirname(c), os.path.basename(c))
    return ('', 204)


# ============================================================
# ERROR HANDLERS
# ============================================================
@app.errorhandler(404)
def handler_404(e):
    if wants_json(): return jsonify({'error': 'not found'}), 404
    try: return render_template('404.html'), 404
    except Exception: return '<h1>404</h1>', 404

@app.errorhandler(413)
def handler_413(e):
    return jsonify({'error': 'too large'}), 413

@app.errorhandler(429)
def handler_429(e):
    return jsonify({'error': 'rate limited'}), 429

@app.errorhandler(500)
def handler_500(e):
    app.logger.exception('500')
    if wants_json(): return jsonify({'error': 'internal'}), 500
    return '<h1>500</h1>', 500

@app.errorhandler(Exception)
def handler_uncaught(e):
    if isinstance(e, HTTPException): return e
    app.logger.exception('uncaught')
    if wants_json(): return jsonify({'error': str(e)}), 500
    return f'<h1>500 — {e}</h1>', 500


# ============================================================
# MAIN
# ============================================================
if __name__ == '__main__':
    app.logger.info(f"Orriphael v5.0.0 starting on {app.config['HOST']}:{app.config['PORT']}")
    if socketio:
        socketio.run(app,
                     host=app.config['HOST'],
                     port=int(app.config['PORT']),
                     debug=bool(app.config['DEBUG']),
                     allow_unsafe_werkzeug=True)
    else:
        app.run(host=app.config['HOST'], port=int(app.config['PORT']),
                debug=bool(app.config['DEBUG']), threaded=True, use_reloader=False)
