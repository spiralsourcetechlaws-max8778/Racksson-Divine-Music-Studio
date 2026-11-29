"""Orriphael — Configuration."""
import os

HOST = os.environ.get('HOST', '0.0.0.0')
PORT = int(os.environ.get('PORT', 8000))
DEBUG = os.environ.get('DEBUG', 'False').lower() == 'true'
SECRET_KEY = os.environ.get('SECRET_KEY', 'orriphael-dev-secret-CHANGE-ME-in-production')

MAX_CONTENT_LENGTH = 500 * 1024 * 1024
ALLOWED_AUDIO_EXTENSIONS = {'wav','mp3','ogg','webm','flac','m4a','aac','opus'}

ENABLE_LOGGING = True
LOG_FILE = 'orriphael.log'

# Auth — HS256 requires a key of >= 32 bytes (RFC 7518 §3.2).
# The fallback below is 42 chars so dev runs stay quiet; ALWAYS set
# JWT_SECRET in production (systemd Environment= or .env).
JWT_SECRET = os.environ.get('JWT_SECRET') or 'orriphael-jwt-dev-secret-CHANGE-ME-32b-minimum'
JWT_EXPIRES_HOURS = int(os.environ.get('JWT_EXPIRES_HOURS', 24))

# Rate limiting
RATE_LIMIT_DEFAULT_NUM = 100
RATE_LIMIT_DEFAULT_WINDOW = 60
RATE_LIMIT_AUTH_NUM = 10
RATE_LIMIT_AUTH_WINDOW = 60
