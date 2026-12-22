"""Orriphael — Server diagnostics module.

Provides `run_full_check()` returning a report dict consumed by
templates/diagnostics.html. Checks:

  - Routes: every registered Flask rule has a view_func
  - Templates: every template loads through jinja_loader
  - Static: files in static/{js,css,data} + manifest.webmanifest + sw.js

Does NOT hit the filesystem outside static_folder, does NOT
call route handlers, does NOT touch the DB. Fast (~200ms).
"""

import os


def _get_app():
    """Return the Flask app. Uses current_app in request context,
    falls back to direct import for standalone use."""
    try:
        from flask import current_app
        return current_app._get_current_object()
    except Exception:
        from app import app as _app
        return _app


def _get_version(app):
    try:
        return app.config.get('APP_VERSION', '5.0.0')
    except Exception:
        return '5.0.0'


def _check_routes(app):
    """Every registered rule has a view_func."""
    result = []
    seen = set()
    for rule in app.url_map.iter_rules():
        if rule.endpoint == 'static':
            continue
        key = (rule.rule, rule.endpoint)
        if key in seen:
            continue
        seen.add(key)
        view_func = app.view_functions.get(rule.endpoint)
        result.append({
            'path': rule.rule,
            'endpoint': rule.endpoint,
            'status': 'ok' if view_func is not None else 'fail',
        })
    result.sort(key=lambda r: r['path'])
    return result


def _check_templates(app):
    """Every template in the loader can be read."""
    result = []
    try:
        loader = app.jinja_loader
        names = loader.list_templates()
    except Exception:
        return [{'name': 'jinja_loader', 'status': 'fail', 'bytes': 0}]
    for name in sorted(names):
        try:
            source, _filename, _uptodate = loader.get_source(app.jinja_env, name)
            result.append({
                'name': name,
                'status': 'ok',
                'bytes': len(source),
            })
        except Exception:
            result.append({'name': name, 'status': 'fail', 'bytes': 0})
    return result


def _check_static(app):
    """Files in static/{js,css,data} + manifest + sw.js."""
    static_dir = app.static_folder
    if not static_dir or not os.path.isdir(static_dir):
        return [{'file': 'static_folder', 'status': 'fail', 'bytes': 0}]

    result = []
    for sub in ('js', 'css', 'data'):
        subdir = os.path.join(static_dir, sub)
        if not os.path.isdir(subdir):
            continue
        try:
            for fn in sorted(os.listdir(subdir)):
                fp = os.path.join(subdir, fn)
                if os.path.isfile(fp):
                    try:
                        result.append({
                            'file': sub + '/' + fn,
                            'status': 'ok',
                            'bytes': os.path.getsize(fp),
                        })
                    except OSError:
                        result.append({'file': sub + '/' + fn, 'status': 'fail', 'bytes': 0})
        except OSError:
            continue

    for top in ('manifest.webmanifest', 'sw.js'):
        fp = os.path.join(static_dir, top)
        if os.path.isfile(fp):
            try:
                result.append({
                    'file': top,
                    'status': 'ok',
                    'bytes': os.path.getsize(fp),
                })
            except OSError:
                result.append({'file': top, 'status': 'fail', 'bytes': 0})

    return result


def run_full_check():
    """Build and return the full diagnostic report."""
    app = _get_app()
    version = _get_version(app)

    routes = _check_routes(app)
    templates = _check_templates(app)
    static = _check_static(app)

    errors = []
    for r in routes:
        if r['status'] != 'ok':
            errors.append('Route ' + r['path'] + ' has no handler')
    for t in templates:
        if t['status'] != 'ok':
            errors.append('Template ' + t['name'] + ' failed to load')
    for s in static:
        if s['status'] != 'ok':
            errors.append('Static asset ' + s['file'] + ' missing')

    checks = [
        {'name': 'Routes',
         'ok': sum(1 for r in routes if r['status'] == 'ok'),
         'total': len(routes)},
        {'name': 'Templates',
         'ok': sum(1 for t in templates if t['status'] == 'ok'),
         'total': len(templates)},
        {'name': 'Static',
         'ok': sum(1 for s in static if s['status'] == 'ok'),
         'total': len(static)},
    ]

    return {
        'healthy': len(errors) == 0,
        'errors': errors,
        'checks': checks,
        'routes': routes,
        'templates': templates,
        'static': static,
        'version': version,
    }
