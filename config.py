"""Orriphael — configuration."""
import os

HOST = os.environ.get('HOST', '0.0.0.0')
PORT = int(os.environ.get('PORT', 5000))
DEBUG = os.environ.get('DEBUG', 'False').lower() == 'true'
SECRET_KEY = os.environ.get('SECRET_KEY', 'orriphael-change-me-in-production')

MAX_CONTENT_LENGTH = 500 * 1024 * 1024

ALLOWED_AUDIO_EXTENSIONS = {'wav','mp3','ogg','webm','flac','m4a','aac','opus'}

ENABLE_LOGGING = True
LOG_FILE = 'orriphael.log'
