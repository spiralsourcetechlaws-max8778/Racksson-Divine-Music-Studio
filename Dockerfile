# Orriphael Production Dockerfile — Render-ready (free tier compatible)
FROM python:3.12-slim AS base

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    PORT=10000 \
    DATABASE_PATH=/tmp/data/database.db

# System deps
RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    libsqlite3-dev \
    curl \
    ca-certificates \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Install Python deps first (cache layer)
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Copy app code
COPY . .

# Create non-root user + writable runtime dirs.
# NOTE: /tmp/data holds SQLite + uploads; on Render free tier this is
# ephemeral and resets on deploy/restart. For production, attach a
# persistent disk (paid tier) or switch to Postgres/Turso.
RUN useradd -m -u 1000 orriphael && \
    mkdir -p /tmp/data \
             /app/static/audio/uploads \
             /app/static/audio/samples \
             /app/static/audio/recordings \
             /app/static/audio/references \
             /app/static/projects \
             /app/static/data \
             /app/static/racksson_assets/icons \
             /app/logs && \
    chown -R orriphael:orriphael /tmp/data /app

USER orriphael

# Render hits this after wake-up. Must be cheap: no auth, no DB query.
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
    CMD curl -fsS "http://localhost:${PORT}/health" || exit 1

EXPOSE ${PORT}

# Shell form so $PORT expands at runtime (Render sets it dynamically).
# Gunicorn config lives in gunicorn.conf.py.
CMD gunicorn --bind "0.0.0.0:${PORT}" --workers 1 --threads 4 \
    --worker-class gthread --timeout 120 --keepalive 5 \
    --access-logfile - --error-logfile - app:app
