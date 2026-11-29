#!/usr/bin/env bash
# Orriphael automated backup — run via cron daily
set -euo pipefail

BACKUP_DIR="${BACKUP_DIR:-/var/backups/orriphael}"
APP_DIR="${APP_DIR:-/opt/orriphael}"
RETENTION_DAYS="${RETENTION_DAYS:-30}"
DATE=$(date +%Y%m%d_%H%M%S)

mkdir -p "$BACKUP_DIR"

echo "[$(date)] Starting Orriphael backup..."

# 1. Database
if [ -f "$APP_DIR/database.db" ]; then
  sqlite3 "$APP_DIR/database.db" ".backup '$BACKUP_DIR/db_$DATE.sqlite'"
  echo "✅ Database backed up"
fi

# 2. User content (recordings, samples, projects)
for dir in audio/recordings audio/samples audio/references projects data; do
  if [ -d "$APP_DIR/static/$dir" ]; then
    tar -czf "$BACKUP_DIR/$(echo $dir | tr '/' '_')_$DATE.tar.gz" \
        -C "$APP_DIR/static" "$dir" 2>/dev/null
    echo "✅ $dir backed up"
  fi
done

# 3. Cleanup old backups
find "$BACKUP_DIR" -name "*.sqlite" -mtime +$RETENTION_DAYS -delete
find "$BACKUP_DIR" -name "*.tar.gz" -mtime +$RETENTION_DAYS -delete
echo "✅ Old backups cleaned (>$RETENTION_DAYS days)"

# 4. Optional: upload to S3 (if AWS CLI configured)
if command -v aws &> /dev/null && [ -n "${S3_BUCKET:-}" ]; then
  aws s3 sync "$BACKUP_DIR" "s3://$S3_BUCKET/orriphael/" --quiet
  echo "✅ Uploaded to S3: s3://$S3_BUCKET/orriphael/"
fi

echo "[$(date)] Backup complete"
