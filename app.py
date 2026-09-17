#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Orriphael Music Studio — Flask Backend
Version: 4.1.0 · Production Ready
"""
import os
import json
import time
import logging
from datetime import datetime
from flask import (
    Flask, render_template, request, jsonify,
    send_from_directory, current_app
)
from werkzeug.exceptions import HTTPException

from utils import database, chakra_utils
from utils.file_utils import (
    safe_name, unique_name, allowed_extension, ensure_dir
)


# ============================================================
# APP INITIALISATION
# ============================================================
BASE_DIR = os.path.dirname(os.path.abspath(__file__))

app = Flask(
    __name__,
    static_folder=os.path.join(BASE_DIR, 'static'),
    template_folder=os.path.join(BASE_DIR, 'templates')
)

# Config from file, with safe defaults
app.config.from_pyfile('config.py', silent=True)
app.config.setdefault('HOST', '0.0.0.0')
app.config.setdefault('PORT', 5000)
app.config.setdefault('DEBUG', False)
app.config.setdefault('SECRET_KEY', 'orriphael-change-me-in-production')
app.config.setdefault('MAX_CONTENT_LENGTH', 500 * 1024 * 1024)
app.config.setdefault('ENABLE_LOGGING', True)
app.config.setdefault('LOG_FILE', 'orriphael.log')
app.config.setdefault(
    'ALLOWED_AUDIO_EXTENSIONS',
    {'wav', 'mp3', 'ogg', 'webm', 'flac', 'm4a', 'aac', 'opus'}
)


# ============================================================
# DIRECTORIES
# ============================================================
UPLOAD_DIR     = ensure_dir(os.path.join(app.static_folder, 'audio', 'uploads'))
SAMPLES_DIR    = ensure_dir(os.path.join(app.static_folder, 'audio', 'samples'))
RECORDINGS_DIR = ensure_dir(os.path.join(app.static_folder, 'audio', 'recordings'))
PROJECTS_DIR   = ensure_dir(os.path.join(app.static_folder, 'projects'))
ICONS_DIR      = ensure_dir(os.path.join(app.static_folder, 'racksson_assets', 'icons'))


# ============================================================
# LOGGING
# ============================================================
if app.config.get('ENABLE_LOGGING', True) and not app.debug:
    log_path = os.path.join(BASE_DIR, app.config.get('LOG_FILE', 'orriphael.log'))
    file_handler = logging.FileHandler(log_path)
    file_handler.setLevel(logging.INFO)
    file_handler.setFormatter(logging.Formatter(
        '[%(asctime)s] %(levelname)s in %(module)s: %(message)s'
    ))
    app.logger.addHandler(file_handler)
    app.logger.setLevel(logging.INFO)
else:
    logging.basicConfig(level=logging.INFO)


# ============================================================
# DATABASE
# ============================================================
try:
    database.init_db()
    app.logger.info('Orriphael database initialised')
except Exception as e:
    app.logger.error(f'Database init failed: {e}')


# ============================================================
# CACHE HEADERS (dev-friendly: no HTML caching)
# ============================================================
@app.after_request
def add_no_cache_headers(response):
    if response.mimetype == 'text/html':
        response.headers['Cache-Control'] = 'no-store, no-cache, must-revalidate, max-age=0'
        response.headers['Pragma'] = 'no-cache'
        response.headers['Expires'] = '0'
    return response


# ============================================================
# HELPERS
# ============================================================
def wants_json():
    return (
        request.path.startswith('/api/') or
        request.accept_mimetypes.best == 'application/json'
    )


def list_audio_files(directory, prefix=None):
    """Return sorted list of audio files in directory."""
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
# PAGE ROUTES — Core
# ============================================================
@app.route('/')
def index():
    return render_template('index.html', title="Orriphael")


@app.route('/dashboard')
def dashboard():
    return render_template('dashboard.html', title="Dashboard")


@app.route('/studio_pro')
def studio_pro():
    return render_template('studio_pro.html', title="Studio Pro")


@app.route('/mixer')
def mixer():
    return render_template('mixer.html', title="Mixer")


@app.route('/harmonizer')
def harmonizer():
    return render_template('harmonizer.html', title="Harmonizer")


@app.route('/harmonizer-fx')
def harmonizer_fx():
    return render_template('harmonizer-fx.html', title="Harmonizer FX")


@app.route('/instrumentals')
def instrumentals():
    return render_template('instrumentals.html', title="Instrumentals")


@app.route('/recorder')
def recorder():
    return render_template('recorder.html', title="Recorder")


# ============================================================
# PAGE ROUTES — Orriphael Suite
# ============================================================
@app.route('/orriphael')
def orriphael_mixer():
    return render_template('orriphael-mixer.html', title="Mixer 3.0")


@app.route('/orriphael-fx')
def orriphael_fx():
    return render_template('orriphael-fx.html', title="FX Rack")


@app.route('/orriphael-lab')
def orriphael_lab():
    cat = request.args.get('cat', 'keys')
    return render_template(
        'orriphael-lab.html',
        title="Instrument Lab",
        default_category=cat
    )


@app.route('/orriphael-drums')
def orriphael_drums():
    return render_template('orriphael-drums.html', title="Drums")


@app.route('/orriphael-dashboard')
def orriphael_dashboard():
    return render_template('orriphael-dashboard.html', title="Dashboard")


@app.route('/orriphael-recorder')
def orriphael_recorder():
    return render_template('orriphael-recorder.html', title="Recorder")


@app.route('/orriphael-arranger')
def orriphael_arranger():
    return render_template('orriphael-arranger.html', title="Arranger")


# ============================================================
# PAGE ROUTES — Category shortcuts (all open the Lab)
# ============================================================
@app.route('/orriphael-keys')
def orriphael_keys():
    return render_template('orriphael-lab.html',
                           title="Keys", default_category='keys')


@app.route('/orriphael-strings')
def orriphael_strings():
    return render_template('orriphael-lab.html',
                           title="Strings", default_category='strings')


@app.route('/orriphael-brass')
def orriphael_brass():
    return render_template('orriphael-lab.html',
                           title="Brass + Woodwinds", default_category='brass')


@app.route('/orriphael-synths')
def orriphael_synths():
    return render_template('orriphael-lab.html',
                           title="Synths", default_category='synth')


@app.route('/orriphael-synths2')
def orriphael_synths2():
    return render_template('orriphael-lab.html',
                           title="Advanced Synths", default_category='synth')


@app.route('/orriphael-world')
def orriphael_world():
    return render_template('orriphael-lab.html',
                           title="World + Vocal + Sacred", default_category='world')


@app.route('/orriphael-samplers')
def orriphael_samplers():
    return render_template('orriphael-lab.html',
                           title="Samplers + Bass", default_category='bass')


# ============================================================
# TEST / DIAGNOSTICS PAGES
# ============================================================
@app.route('/test')
def test_page():
    return render_template('test.html')


@app.route('/diagnostics')
def diagnostics_page():
    """Full backend self-check (HTML or JSON)."""
    try:
        from utils.diagnostics import run_full_check
        report = run_full_check()
    except Exception as e:
        report = {'healthy': False, 'errors': [str(e)], 'checks': [],
                  'routes': [], 'templates': [], 'static': []}

    if request.args.get('json') == '1' or wants_json():
        return jsonify(report)
    return render_template('diagnostics.html', report=report)


# ============================================================
# API — RECORDINGS
# ============================================================
@app.route('/api/save-recording', methods=['POST'])
def api_save_recording():
    if 'audio_data' not in request.files:
        return jsonify({'error': 'no file provided'}), 400
    f = request.files['audio_data']
    if not f.filename:
        return jsonify({'error': 'empty filename'}), 400

    filename = unique_name(
        RECORDINGS_DIR,
        f"recording_{int(time.time())}_{safe_name(f.filename)}"
    )
    path = os.path.join(RECORDINGS_DIR, filename)
    f.save(path)
    size = os.path.getsize(path)

    rid = database.save_recording(
        {
            'title': request.form.get('title', ''),
            'chakra_frequency': request.form.get('chakra_frequency', '')
        },
        filename, size_bytes=size, mime_type=f.mimetype
    )
    return jsonify({
        'status': 'ok',
        'id': rid,
        'filename': filename,
        'size': size
    })


@app.route('/api/recordings')
def api_recordings():
    files = list_audio_files(RECORDINGS_DIR, prefix='recording_')
    return jsonify({'recordings': files, 'db': database.list_recordings()})


@app.route('/api/recordings/<int:rid>', methods=['DELETE'])
def api_del_rec(rid):
    fn = database.delete_recording(rid)
    if fn:
        p = os.path.join(RECORDINGS_DIR, fn)
        if os.path.exists(p):
            try:
                os.remove(p)
            except OSError:
                pass
    return jsonify({'status': 'ok'})


# ============================================================
# API — PROJECTS
# ============================================================
@app.route('/api/save-project', methods=['POST'])
def api_save_project():
    try:
        data = request.get_json(force=True)
        if not data:
            return jsonify({'error': 'no data'}), 400

        name = safe_name(data.get('name', 'project'), fallback='project')
        filename = f"{name}_{int(time.time())}.json"
        filepath = os.path.join(PROJECTS_DIR, filename)

        with open(filepath, 'w', encoding='utf-8') as fh:
            json.dump(data, fh, ensure_ascii=False, indent=2)

        pid = database.save_project(
            name, json.dumps(data),
            bpm=int(data.get('bpm', 90)),
            track_count=len(data.get('tracks', []))
        )
        return jsonify({'status': 'ok', 'filename': filename, 'id': pid})
    except Exception as e:
        app.logger.exception('save-project')
        return jsonify({'error': str(e)}), 500


@app.route('/api/projects')
def api_projects():
    try:
        files = []
        for fn in sorted(os.listdir(PROJECTS_DIR), reverse=True):
            if fn.endswith('.json'):
                fp = os.path.join(PROJECTS_DIR, fn)
                files.append({
                    'filename': fn,
                    'path': f'/static/projects/{fn}',
                    'size': os.path.getsize(fp)
                })
    except OSError:
        files = []
    return jsonify({'files': files, 'db': database.list_projects()})


@app.route('/api/projects/<int:pid>', methods=['GET', 'DELETE'])
def api_project_detail(pid):
    if request.method == 'DELETE':
        database.delete_project(pid)
        return jsonify({'status': 'ok'})
    row = database.get_project(pid)
    if row:
        return jsonify(row)
    return jsonify({'error': 'not found'}), 404


# ============================================================
# API — SESSIONS
# ============================================================
@app.route('/api/sessions', methods=['GET', 'POST'])
def api_sessions():
    if request.method == 'POST':
        try:
            d = request.get_json(force=True)
            if not d:
                return jsonify({'error': 'no data'}), 400
            name = d.get('name') or f"Session {datetime.utcnow().isoformat()}"
            sid = database.save_session(
                name, json.dumps(d),
                version=d.get('version', '1.0')
            )
            return jsonify({'status': 'ok', 'id': sid})
        except Exception as e:
            app.logger.exception('save-session')
            return jsonify({'error': str(e)}), 500
    return jsonify({'sessions': database.list_sessions()})


@app.route('/api/sessions/<int:sid>', methods=['GET', 'DELETE'])
def api_session_detail(sid):
    if request.method == 'DELETE':
        database.delete_session(sid)
        return jsonify({'status': 'ok'})
    row = database.get_session(sid)
    if not row:
        return jsonify({'error': 'not found'}), 404
    try:
        row['data'] = json.loads(row['data'])
    except Exception:
        pass
    return jsonify(row)


# ============================================================
# API — CHAKRA
# ============================================================
@app.route('/api/chakra-frequency')
def api_chakra_frequency():
    c = request.args.get('chakra', 'heart')
    return jsonify({
        'chakra': c,
        'frequency': chakra_utils.get_chakra_frequency(c),
        'all': chakra_utils.get_all_chakras()
    })


@app.route('/api/chakras')
def api_chakras():
    return jsonify({'chakras': chakra_utils.list_canonical_chakras()})


# ============================================================
# API — SAMPLES
# ============================================================
@app.route('/api/upload-sample', methods=['POST'])
def api_upload_sample():
    if 'sample' not in request.files:
        return jsonify({'error': 'No file part'}), 400
    f = request.files['sample']
    if not f.filename:
        return jsonify({'error': 'No selected file'}), 400
    if not allowed_extension(f.filename, app.config['ALLOWED_AUDIO_EXTENSIONS']):
        return jsonify({'error': 'File type not allowed'}), 400

    filename = unique_name(SAMPLES_DIR, safe_name(f.filename))
    path = os.path.join(SAMPLES_DIR, filename)
    f.save(path)
    size = os.path.getsize(path)

    database.register_sample(
        filename,
        original_name=f.filename,
        category=request.form.get('category', 'custom'),
        size_bytes=size,
        mime_type=f.mimetype
    )
    return jsonify({'status': 'ok', 'filename': filename, 'size': size})


@app.route('/api/samples')
def api_samples():
    files = list_audio_files(SAMPLES_DIR)
    return jsonify({'samples': files, 'db': database.list_samples()})


@app.route('/api/samples/<path:filename>', methods=['DELETE'])
def api_del_sample(filename):
    safe = safe_name(filename)
    p = os.path.join(SAMPLES_DIR, safe)
    if os.path.exists(p):
        try:
            os.remove(p)
        except OSError:
            pass
    database.delete_sample(safe)
    return jsonify({'status': 'ok'})


# ============================================================
# API — STATS / HEALTH
# ============================================================
@app.route('/api/stats')
def api_stats():
    return jsonify(database.get_stats())


@app.route('/health')
def health():
    return jsonify({
        'status': 'ok',
        'version': '4.1.0',
        'time': datetime.utcnow().isoformat(),
        'db': os.path.exists(os.path.join(BASE_DIR, 'database.db'))
    })


# ============================================================
# PWA / STATIC ASSETS
# ============================================================
@app.route('/manifest.webmanifest')
def manifest():
    return send_from_directory(app.static_folder, 'manifest.webmanifest')


@app.route('/sw.js')
def service_worker():
    return send_from_directory(app.static_folder, 'sw.js')


@app.route('/favicon.ico')
def favicon():
    candidates = [
        os.path.join(app.static_folder, 'img', 'favicon.ico'),
        os.path.join(ICONS_DIR, 'icon-192.png'),
    ]
    for c in candidates:
        if os.path.exists(c):
            return send_from_directory(os.path.dirname(c), os.path.basename(c))
    return ('', 204)


# ============================================================
# ERROR HANDLERS
# ============================================================
@app.errorhandler(404)
def handler_404(e):
    if wants_json():
        return jsonify({'error': 'not found', 'path': request.path}), 404
    try:
        return render_template('404.html'), 404
    except Exception:
        return '<h1>404 — Not Found</h1>', 404


@app.errorhandler(413)
def handler_413(e):
    return jsonify({
        'error': 'upload too large',
        'max_mb': app.config['MAX_CONTENT_LENGTH'] // (1024 * 1024)
    }), 413


@app.errorhandler(500)
def handler_500(e):
    app.logger.exception('internal server error')
    if wants_json():
        return jsonify({'error': 'internal server error'}), 500
    return '<h1>500 — Internal Server Error</h1>', 500


@app.errorhandler(Exception)
def handler_uncaught(e):
    if isinstance(e, HTTPException):
        return e
    app.logger.exception('uncaught exception')
    if wants_json():
        return jsonify({'error': str(e)}), 500
    return f'<h1>500 — {e}</h1>', 500


# ============================================================
# MAIN
# ============================================================
if __name__ == '__main__':
    app.logger.info(
        f"Orriphael Studio starting on "
        f"{app.config['HOST']}:{app.config['PORT']}"
    )
    app.run(
        host=app.config['HOST'],
        port=int(app.config['PORT']),
        debug=bool(app.config['DEBUG']),
        threaded=True,
        use_reloader=False
    )
