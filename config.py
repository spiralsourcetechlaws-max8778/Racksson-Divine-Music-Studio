"""Orriphael — Configuration (reads from .env / Render env / systemd)."""
import os

# ---------- Platform / runtime ----------
HOST = os.environ.get('HOST', '0.0.0.0')
PORT = int(os.environ.get('PORT', 8000))
DEBUG = os.environ.get('DEBUG', 'False').lower() == 'true'
PYTHONUNBUFFERED = os.environ.get('PYTHONUNBUFFERED', '1')

# ---------- Application ----------
SECRET_KEY = os.environ.get('SECRET_KEY') or 'orriphael-dev-secret-CHANGE-ME-32b-minimum'
ENABLE_LOGGING = os.environ.get('ENABLE_LOGGING', 'True').lower() == 'true'
LOG_FILE = os.environ.get('LOG_FILE', 'orriphael.log')
MAX_CONTENT_LENGTH = int(os.environ.get('MAX_CONTENT_LENGTH', 500 * 1024 * 1024))
ALLOWED_AUDIO_EXTENSIONS = {'wav','mp3','ogg','webm','flac','m4a','aac','opus'}

# ---------- Auth ----------
# HS256 requires a key of >= 32 bytes (RFC 7518 §3.2).
JWT_SECRET = os.environ.get('JWT_SECRET') or 'orriphael-jwt-dev-secret-CHANGE-ME-32b-minimum'
JWT_EXPIRES_HOURS = int(os.environ.get('JWT_EXPIRES_HOURS', 24))

# ---------- Rate limiting ----------
RATE_LIMIT_DEFAULT_NUM = int(os.environ.get('RATE_LIMIT_DEFAULT_NUM', 100))
RATE_LIMIT_DEFAULT_WINDOW = int(os.environ.get('RATE_LIMIT_DEFAULT_WINDOW', 60))
RATE_LIMIT_AUTH_NUM = int(os.environ.get('RATE_LIMIT_AUTH_NUM', 10))
RATE_LIMIT_AUTH_WINDOW = int(os.environ.get('RATE_LIMIT_AUTH_WINDOW', 60))
