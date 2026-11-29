# Gunicorn config — tuned for Render free tier (512 MB RAM, 0.1 vCPU)
import os

bind = f"0.0.0.0:{os.environ.get('PORT', '10000')}"

# Free tier: 1 worker × 4 threads is the safe sweet spot.
# More workers = multiple copies of the app in RAM = OOM kills.
workers = 1
threads = 4
worker_class = "gthread"

timeout = 120          # Render cold start + audio ops need headroom
keepalive = 5
graceful_timeout = 30

accesslog = "-"        # stdout → Render logs
errorlog = "-"         # stderr → Render logs
loglevel = "info"

# No --preload: on 512 MB, preload doubles memory during fork.
preload_app = False
