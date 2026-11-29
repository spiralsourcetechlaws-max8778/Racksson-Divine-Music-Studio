"""Orriphael — JWT authentication & password hashing."""
import os
import jwt
import bcrypt
from datetime import datetime, timedelta
from functools import wraps
from flask import request, jsonify, g

JWT_SECRET = os.environ.get('JWT_SECRET', 'orriphael-jwt-change-me')
JWT_EXPIRES_HOURS = int(os.environ.get('JWT_EXPIRES_HOURS', 24))
JWT_ALGORITHM = 'HS256'


def hash_password(plain_password):
    """Hash password with bcrypt."""
    if isinstance(plain_password, str):
        plain_password = plain_password.encode('utf-8')
    salt = bcrypt.gensalt(rounds=12)
    return bcrypt.hashpw(plain_password, salt).decode('utf-8')


def verify_password(plain_password, hashed_password):
    """Verify password against hash."""
    if isinstance(plain_password, str):
        plain_password = plain_password.encode('utf-8')
    if isinstance(hashed_password, str):
        hashed_password = hashed_password.encode('utf-8')
    try:
        return bcrypt.checkpw(plain_password, hashed_password)
    except Exception:
        return False


def create_token(user_id, username, is_admin=False):
    """Create a JWT token for a user."""
    now = datetime.utcnow()
    payload = {
        'sub': str(user_id),
        'username': username,
        'admin': is_admin,
        'iat': now,
        'exp': now + timedelta(hours=JWT_EXPIRES_HOURS),
    }
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGORITHM)


def decode_token(token):
    """Decode and verify a JWT. Returns payload or None."""
    try:
        return jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])
    except jwt.ExpiredSignatureError:
        return {'error': 'expired'}
    except jwt.InvalidTokenError:
        return {'error': 'invalid'}


def get_token_from_request():
    """Extract JWT from Authorization header or cookie."""
    auth = request.headers.get('Authorization', '')
    if auth.startswith('Bearer '):
        return auth[7:]
    return request.cookies.get('orriphael_token')


def require_auth(f):
    """Decorator — requires valid JWT."""
    @wraps(f)
    def decorated(*args, **kwargs):
        token = get_token_from_request()
        if not token:
            return jsonify({'error': 'authentication required'}), 401
        payload = decode_token(token)
        if not payload or 'error' in payload:
            return jsonify({'error': payload.get('error', 'invalid token')}), 401
        g.user_id = int(payload['sub'])
        g.username = payload['username']
        g.is_admin = payload.get('admin', False)
        return f(*args, **kwargs)
    return decorated


def require_admin(f):
    """Decorator — requires valid JWT with admin flag."""
    @wraps(f)
    def decorated(*args, **kwargs):
        token = get_token_from_request()
        if not token:
            return jsonify({'error': 'authentication required'}), 401
        payload = decode_token(token)
        if not payload or 'error' in payload:
            return jsonify({'error': 'invalid token'}), 401
        if not payload.get('admin'):
            return jsonify({'error': 'admin required'}), 403
        g.user_id = int(payload['sub'])
        g.username = payload['username']
        g.is_admin = True
        return f(*args, **kwargs)
    return decorated


def optional_auth(f):
    """Decorator — attaches user context if token present, but doesn't require."""
    @wraps(f)
    def decorated(*args, **kwargs):
        token = get_token_from_request()
        g.user_id = None
        g.username = None
        g.is_admin = False
        if token:
            payload = decode_token(token)
            if payload and 'error' not in payload:
                g.user_id = int(payload['sub'])
                g.username = payload['username']
                g.is_admin = payload.get('admin', False)
        return f(*args, **kwargs)
    return decorated
