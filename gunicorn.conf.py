# Gunicorn config — tuned for Render free tier (512 MB RAM, 0.1 vCPU)
import os

bind = f"0.0.0.0:{os.environ.get('PORT', '10000')}"

workers = 1
threads = 4
worker_class = "gthread"

timeout = 120
keepalive = 5
graceful_timeout = 30

accesslog = "-"
errorlog = "-"
loglevel = "info"

preload_app = False
