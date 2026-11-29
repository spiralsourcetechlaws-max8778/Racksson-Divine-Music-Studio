#!/usr/bin/env bash
# Orriphael deployment script (for VPS without Docker)
set -euo pipefail

APP_DIR="${APP_DIR:-/opt/orriphael}"
SERVICE_NAME="racksson"

cd "$APP_DIR"

echo "[$(date)] Deploying Orriphael..."

# 1. Pull latest code
git pull origin main

# 2. Install Python dependencies
source py3env/bin/activate
pip install --upgrade pip
pip install -r requirements.txt

# 3. Initialize / migrate database
python -c "from utils import database; database.init_db()"
echo "✅ Database ready"

# 4. Collect static (nothing to do — Flask serves static)

# 5. Restart service
sudo systemctl restart "$SERVICE_NAME"
sleep 2

# 6. Health check
MAX_ATTEMPTS=30
ATTEMPT=0
while [ $ATTEMPT -lt $MAX_ATTEMPTS ]; do
  if curl -fsS http://localhost:8000/health >/dev/null 2>&1; then
    echo "✅ Service healthy"
    break
  fi
  ATTEMPT=$((ATTEMPT + 1))
  sleep 1
done

if [ $ATTEMPT -ge $MAX_ATTEMPTS ]; then
  echo "❌ Health check failed after $MAX_ATTEMPTS seconds"
  sudo systemctl status "$SERVICE_NAME" --no-pager
  exit 1
fi

echo "[$(date)] Deployment complete"
