"""Orriphael — Simple in-memory rate limiter (no external deps)."""
import time
import os
from threading import Lock
from functools import wraps
from flask import request, jsonify

DEFAULT_LIMIT = int(os.environ.get('RATE_LIMIT_DEFAULT_NUM', 100))
DEFAULT_WINDOW = int(os.environ.get('RATE_LIMIT_DEFAULT_WINDOW', 60))  # seconds
AUTH_LIMIT = int(os.environ.get('RATE_LIMIT_AUTH_NUM', 10))
AUTH_WINDOW = int(os.environ.get('RATE_LIMIT_AUTH_WINDOW', 60))

_buckets = {}
_lock = Lock()


def _get_client_id():
    """Identify client by IP (or X-Forwarded-For behind proxy)."""
    forwarded = request.headers.get('X-Forwarded-For')
    if forwarded:
        return forwarded.split(',')[0].strip()
    return request.remote_addr or 'unknown'


def _check_bucket(key, limit, window):
    """Return (allowed, remaining, reset_in)."""
    now = time.time()
    with _lock:
        bucket = _buckets.get(key, [])
        # Remove old entries
        bucket = [t for t in bucket if now - t < window]
        if len(bucket) >= limit:
            reset_in = window - (now - bucket[0]) if bucket else window
            return False, 0, reset_in
        bucket.append(now)
        _buckets[key] = bucket
        return True, limit - len(bucket), window


def rate_limit(limit=None, window=None, prefix='default'):
    """Decorator factory for rate limiting."""
    limit = limit or DEFAULT_LIMIT
    window = window or DEFAULT_WINDOW

    def decorator(f):
        @wraps(f)
        def decorated(*args, **kwargs):
            client = _get_client_id()
            key = f"{prefix}:{client}:{f.__name__}"
            allowed, remaining, reset_in = _check_bucket(key, limit, window)

            if not allowed:
                response = jsonify({
                    'error': 'rate limit exceeded',
                    'retry_after_seconds': int(reset_in),
                })
                response.status_code = 429
                response.headers['X-RateLimit-Limit'] = str(limit)
                response.headers['X-RateLimit-Remaining'] = '0'
                response.headers['X-RateLimit-Reset'] = str(int(time.time() + reset_in))
                response.headers['Retry-After'] = str(int(reset_in))
                return response

            resp = f(*args, **kwargs)
            # If resp is a tuple, extract the response object
            if isinstance(resp, tuple):
                response_obj = resp[0]
                if hasattr(response_obj, 'headers'):
                    response_obj.headers['X-RateLimit-Limit'] = str(limit)
                    response_obj.headers['X-RateLimit-Remaining'] = str(remaining)
            elif hasattr(resp, 'headers'):
                resp.headers['X-RateLimit-Limit'] = str(limit)
                resp.headers['X-RateLimit-Remaining'] = str(remaining)
            return resp
        return decorated
    return decorator


def rate_limit_auth(f):
    """Stricter rate limiting for auth endpoints."""
    return rate_limit(limit=AUTH_LIMIT, window=AUTH_WINDOW, prefix='auth')(f)


def cleanup_buckets(max_age=3600):
    """Remove stale buckets older than max_age seconds."""
    now = time.time()
    with _lock:
        stale = []
        for key, bucket in _buckets.items():
            if not bucket or (now - bucket[-1]) > max_age:
                stale.append(key)
        for key in stale:
            _buckets.pop(key, None)
