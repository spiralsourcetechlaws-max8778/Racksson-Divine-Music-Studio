#!/usr/bin/env bash
echo "═══════════════════════════════════════════════"
echo "  Orriphael — Full File Audit"
echo "═══════════════════════════════════════════════"
check() { [ -e "$1" ] && echo "✅ $1" || echo "❌ MISSING: $1"; }
echo ""; echo "── Backend ──"
for f in app.py config.py requirements.txt .env.example; do check $f; done
for f in utils/__init__.py utils/database.py utils/chakra_utils.py utils/file_utils.py; do check $f; done
echo ""; echo "── CSS ──"
for f in style.css theme.css animations.css orriphael.css; do check static/css/$f; done
echo ""; echo "── JS Core ──"
for f in sound-feedback.js main.js orriphael-engine.js orriphael-instruments.js \
         orriphael-fx.js orriphael-keyboard.js; do check static/js/$f; done
echo ""; echo "── Templates ──"
for t in base index dashboard 404 orriphael-lab orriphael-drums orriphael-dashboard \
         studio_pro mixer harmonizer instrumentals recorder orriphael-mixer orriphael-fx; do
  check templates/$t.html
done
echo ""; echo "── PWA ──"
check static/manifest.webmanifest
check static/sw.js
check static/racksson_assets/icons/icon-192.png
echo ""
echo "═══════════════════════════════════════════════"
