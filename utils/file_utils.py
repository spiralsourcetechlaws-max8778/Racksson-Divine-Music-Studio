"""Safe upload handling, filename sanitization."""
import os, re
from werkzeug.utils import secure_filename

_R = re.compile(r'[^A-Za-z0-9._-]+')


def safe_name(name, fallback='file'):
    if not name:
        return fallback
    b = secure_filename(name) or fallback
    b = _R.sub('_', b)
    if '.' not in b:
        b += '.bin'
    return b[:200]


def unique_name(directory, base, ext=None):
    root, ex = os.path.splitext(base)
    ext = ext or ex or '.bin'
    c = f'{root}{ext}'
    i = 1
    while os.path.exists(os.path.join(directory, c)):
        c = f'{root}_{i}{ext}'
        i += 1
    return c


def allowed_extension(filename, allowed_set):
    return '.' in filename and filename.rsplit('.', 1)[1].lower() in allowed_set


def ensure_dir(path):
    os.makedirs(path, exist_ok=True)
    return path


def human_size(n):
    if n is None: return '—'
    for unit in ['B', 'KB', 'MB', 'GB']:
        if n < 1024: return f'{n:.1f} {unit}'
        n /= 1024
    return f'{n:.1f} TB'
