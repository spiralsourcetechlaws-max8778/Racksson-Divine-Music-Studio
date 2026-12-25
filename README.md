# 🎼 Orriphael — Divine Music Studio

> A full-featured, browser-native DAW · 123 instrument engines · compose → master → deliver

![Version](https://img.shields.io/badge/version-5.0.0-d4af37?style=flat-square)
![Python](https://img.shields.io/badge/python-3.12-3776AB?style=flat-square&logo=python&logoColor=white)
![Flask](https://img.shields.io/badge/Flask-3.0-000000?style=flat-square&logo=flask&logoColor=white)
![Platform](https://img.shields.io/badge/platform-Render-46E3B7?style=flat-square)

---

## 🌟 What is Orriphael?

**Orriphael** is a complete Digital Audio Workstation (DAW) that runs **entirely in your browser** — no native app, no plugin installs, no server-side audio processing. Every sound is synthesized in real time by the Web Audio API on your device.

The full production pipeline is here:

- **Compose** — Arranger · Studio Pro · Piano Roll · Mixer · FX Rack · Automation
- **Perform** — Instrument Lab (117 engines) · Instrumental Pads · MIDI controller
- **Record** — Live capture · waveform display · per-take management
- **Master** — EQ · multiband compression · LUFS targeting · True Peak
- **Deliver** — WAV (16/24/32-bit) · MP3 (ID3) · M4A · bulk ZIP

---

## 🎯 Feature Matrix

### 🎛 Compose

| Module | Version | Highlights |
|---|---|---|
| **Studio Pro** | 3.0 | Multi-scene sequencer · 4 scenes · velocity + pitch per step · undo/redo · auto-save |
| **Arranger** | V3 | Timeline editor · clip fades/crossfades · loop region · snap-to-grid · zoom · keyboard shortcuts · stems export |
| **Piano Roll** | V2 | Grid editor · note duration aware · MIDI import/export · quantize · copy/paste/duplicate · WAV + JSON export |
| **Mixer** | 4.0 | 16 channels · load takes from TakeStore · per-channel 3-band EQ · 4 aux sends · master fader · master limiter · LUFS/TP/LRA/Correlation |
| **FX Rack** | V2 | 8 insert slots per track · 8 FX types (filter/EQ/comp/dist/chorus/flanger/phaser/bitcrush) · test tone · preset save/load |
| **Automation** | V2 | 10 parameter lanes · engine-clock synced · 5 shape presets · point editor · per-lane enable |

### 🎹 Perform

| Module | Version | Highlights |
|---|---|---|
| **Instrument Lab** | V2 | 117 engines across 10 categories · search · MIDI keyboard support · count-in · recent instruments · 3-octave on-screen keyboard |
| **Instrumental Pads** | V2 | 12-pad grid · record loops · play from TakeStore · multi-loop playback |
| **MIDI Controller** | V1 | Web MIDI · CC mapping · MIDI Learn · SMF export |

### 🎙 Record

| Module | Version | Highlights |
|---|---|---|
| **Recorder** | V2 | Waveform display · take library · count-in · instrument labels · search · keyboard shortcuts |

### 🎼 Master

| Module | Version | Highlights |
|---|---|---|
| **Mastering Console** | V2 | 3-band EQ · 3-band multiband comp · limiter · master gain · target LUFS (Spotify/Apple/Broadcast/YouTube/Club) · auto-master · preset save/load · bypass A/B |
| **Export Pro** | V2 | WAV/MP3 · ID3 metadata · full mastering chain applied · reads shared params · preview at 50% |
| **Analysis Console** | V2 | Real-time FFT spectrum · BPM detection · Krumhansl-Schmuckler key detection · stereo goniometer · reference A/B · LUFS/TP comparison |

### 💾 Deliver

| Module | Version | Highlights |
|---|---|---|
| **Downloads Center** | V1 | Local takes · server recordings · samples · projects · sessions · starter packs · bulk ZIPs · delete with confirmation |
| **Audio Convert** | V1 | WAV / MP3 / M4A client-side conversion |

### ⚙️ System

| Module | Version | Highlights |
|---|---|---|
| **app.py** | 5.0.0 | Flask backend · 50+ routes · SQLite persistence · module version tracking |
| **main.js** | 5.0.0 | Global UI glue · theme switching · sound feedback · toast system · event bus |
| **Diagnostics** | 1.1 | Self-check: routes, templates, static assets |
| **Dashboards** | V2 | System stats · module version expander · quick links |

### 📊 Instrument Count

**123 engines across 11 categories:**

| Category | Count | Examples |
|---|---|---|
| Keys | 10 | Grand Piano, Rhodes EP, Hammond Organ, Mellotron |
| Strings | 14 | Violin, Cello, Acoustic Guitar, Sitar |
| Brass & Winds | 20 | Trumpet, Flute, Sax, Clarinet |
| World & Sacred | 34 | Didgeridoo, Kalimba, Choir Aah, Sun Gong |
| Synths | 11 | Orriphael Prime, Seraph FM, Granular Cloud, Vocoder |
| Bass | 5 | 808 Sub, Reese, Acid 303 |
| Leads | 4 | Supersaw, Square, Sine, Portamento |
| Tuned Percussion | 7 | Timpani, Xylophone, Vibraphone, Glockenspiel |
| World Percussion | 8 | Tabla, Djembe, Congas, Taiko |
| Pads | 4 | Warm, Glass, Sweep, Choir |
| 🇰🇪 Traditional | 6 | Kihembe · Njingiri · Kigamba · Coro · Muturiru · Wandindi |

> Note: marketing materials elsewhere in the app say "133" — the real loaded count is **117**. The Lab count display is dynamic and always reflects actual loaded engines.

---

## 🏛 Architecture


**Cross-module state (localStorage):**

| Key | Written by | Read by |
|---|---|---|
| `racksson-theme` | theme switcher | every page |
| `orriphael.mastering.params` | Mastering v2 | Export Pro v2 |
| `orriphael.lab.recents` | Instrument Lab v2 | Instrument Lab v2 |
| `orriphael-studio-pro-v2` | Studio Pro v3 autosave | Studio Pro v3 |
| `orriphael-automation-v2` | Automation v2 | Automation v2 |
| `rc.lastInstrument`, `rc.lastCountIn` | Recorder v2 | Recorder v2 |

**Data flows:**

*Record → Mix → Export:*
1. Recorder captures via `MediaRecorder` → `TakeStore.add()` (IDB) + `POST /api/save-recording`
2. Mixer v4 loads take via `TakeStore.toBuffer()` → connects to channel input
3. Mastering v2 builds offline chain → renders through it
4. Export Pro v2 reads shared mastering params → applies same chain → MP3 with ID3

*Compose → Export:*
1. Studio Pro v3 authors scenes → `POST /api/save-project`
2. Export Pro v2 loads preset → renders through full mastering chain → downloads

---

## 🧰 Tech Stack

| Layer | Choice |
|---|---|
| **Backend** | Python 3.12 · Flask 3.0 · Gunicorn 21+ · SQLite |
| **Auth** | PyJWT · bcrypt |
| **Rate limiting** | Flask-Limiter |
| **WebSockets** | flask-socketio · python-socketio |
| **Frontend** | Vanilla JS · Web Audio API · Canvas 2D · IndexedDB |
| **Audio encoding** | lamejs (MP3) · MediaRecorder (M4A) · custom WAV encoder |
| **Monitoring** | Sentry (optional) · Prometheus-format metrics |
| **Deploy** | Docker · Render · nginx (self-hosted) |

**No build step.** No npm. No bundler. Every file is served as-is.

---

## 🚀 Quick Start

### Local development

**Prerequisites:** Python 3.12+, modern browser

```bash
git clone https://github.com/spiralsourcetechlaws-max8778/Racksson-Divine-Music-Studio.git
cd Racksson-Divine-Music-Studio

# Virtual environment
python3 -m venv Studio-Env
source Studio-Env/bin/activate

# Dependencies
pip install -r requirements.txt

# Generate secrets
python3 -c "import secrets; print('SECRET_KEY=' + secrets.token_urlsafe(32)); print('JWT_SECRET=' + secrets.token_urlsafe(32))"

# Run
export SECRET_KEY=your-secret-here
export JWT_SECRET=your-jwt-secret-here
python app.py
# → http://localhost:8000
┌─────────────────────────────────────────────────────┐
│              BROWSER (Web Audio API)                │
│                                                     │
│  ┌─────────┐  ┌─────────┐  ┌─────────┐             │
│  │ Compose │  │ Master  │  │Perform  │             │
│  │Studio   │  │Mastering│  │Lab      │             │
│  │Arranger │  │Export   │  │Pads     │             │
│  │Piano    │  │Analysis │  │MIDI     │             │
│  │Mixer    │  └─────────┘  │Recorder │             │
│  │FX Rack  │               └─────────┘             │
│  │Automation│                                      │
│  └─────────┘                                       │
│                                                     │
│  ┌──────────────────────────────────────────┐      │
│  │ Engine (orriphael-engine.js)             │      │
│  │  • AudioContext · master bus             │      │
│  │  • 16 track buses + 4 FX buses           │      │
│  │  • Analyser · Limiter · Recorder dest    │      │
│  └──────────────────────────────────────────┘      │
│                                                     │
│  ┌──────────────────────────────────────────┐      │
│  │ Storage                                  │      │
│  │  • IndexedDB: TakeStore, sessions        │      │
│  │  • localStorage: settings, presets       │      │
│  └──────────────────────────────────────────┘      │
└────────────────────┬────────────────────────────────┘
│ Fetch (JSON + multipart)
▼
┌─────────────────────────────────────────────────────┐
│           FLASK BACKEND (Python 3.12)               │
│                                                     │
│  app.py           50+ routes                        │
│  utils/           database · auth · rate_limit ·    │
│                   websocket · cloud_storage ·       │
│                   diagnostics                       │
│                                                     │
│  SQLite (database.db)                               │
│  File system (static/audio/, static/projects/)      │
└─────────────────────────────────────────────────────┘
Module Version
arranger v3
studio_pro v3
mixer v4
piano_roll v2
fx v2
instrumentals v2
automation v2
mastering v2
export_pro v2
analysis v2
lab v2
recorder v2
midi v1
diagnostics v1.1
downloads v1
# Register
curl -X POST /api/register \
  -H 'Content-Type: application/json' \
  -d '{"username":"alice","password":"supersecret"}'

# Login (returns JWT + sets HttpOnly cookie)
curl -X POST /api/login \
  -H 'Content-Type: application/json' \
  -d '{"username":"admin","password":"orriphael-admin"}'

# Current user (cookie or Bearer token)
curl /api/me
GET    /api/projects
POST   /api/save-project
GET    /api/projects/<id>
PUT    /api/projects/<id>
DELETE /api/projects/<id>
GET    /api/projects/<id>/versions
POST   /api/projects/<id>/versions
GET    /api/projects/<id>/versions/<v>
GET    /api/projects/<id>/members
POST   /api/projects/<id>/members
POST   /api/save-recording        # multipart: audio_data, title, chakra_frequency
GET    /api/recordings
DELETE /api/recordings/<filename>

POST   /api/upload-sample         # multipart: sample, category
GET    /api/samples
DELETE /api/samples/<filename>

GET    /api/sessions
POST   /api/sessions
DELETE /api/sessions/<id>
GET    /api/starter-packs
GET    /api/starter-packs/<slug>/data
GET    /api/starter-packs/<slug>/download
POST   /api/starter-packs/<slug>/load
GET    /api/starter-packs/all/zip
GET    /api/exports
POST   /api/exports
POST   /api/export-metadata

GET    /api/mastering-sessions
POST   /api/mastering-sessions
GET    /api/mastering-sessions/<id>
DELETE /api/mastering-sessions/<id>

GET    /api/automation-presets
POST   /api/automation-presets
GET    /api/automation-presets/<id>
DELETE /api/automation-presets/<id>

GET    /api/piano-rolls
POST   /api/piano-rolls
GET    /api/piano-rolls/<id>
DELETE /api/piano-rolls/<id>

GET    /api/sidechain-presets
POST   /api/sidechain-presets
DELETE /api/sidechain-presets/<id>
GET    /api/download-recording/<filename>
GET    /api/download-sample/<filename>
GET    /api/download-project-file/<filename>
GET    /api/download-project/<id>
GET    /api/download-session/<id>
GET    /api/download-all-recordings         # ZIP
GET    /api/download-all-samples            # ZIP
GET    /api/download-all-projects           # ZIP
GET    /health                              # liveness
GET    /metrics                             # Prometheus format
GET    /api/stats                           # stats + module versions
GET    /diagnostics                         # HTML self-check
GET    /diagnostics?json=1                  # JSON self-check
GET    /api/chakra-frequency?chakra=heart
GET    /api/chakras
GET    /api/users                           # @require_admin
GET    /api/audit-log                       # @require_admin
Table Purpose
recordings Server-side recording metadata
projects Saved projects (JSON blob + bpm + track_count)
sessions Named session snapshots
samples Uploaded sample metadata
starter_packs Seeded rows + load/download counters
mastering_sessions Saved mastering preset params + measured LUFS/TP
automation_presets Saved automation lane configurations
export_history Every export logged
export_metadata ID3 metadata per export
sidechain_presets Saved sidechain compressor settings
piano_rolls Saved piano roll note lists
users User accounts (bcrypt hashes)
user_sessions JWT token hashes
audit_log Auth + admin actions
project_versions Full project history
project_members Share permissions
schema_version Migration state
Key Action
Esc Stop global playback
Key Action
Space Play / Stop
1 2 3 4 Scene A / B / C / D
R Toggle record
? Keyboard help modal
Esc Close help / stop chakras
Ctrl+Z / Ctrl+Y Undo / Redo
Ctrl+S Save project
Ctrl+E Export WAV
Shift+Click step Cycle velocity 25/50/75/100
Alt+Click step Cycle pitch −12/−5/0/+5/+12
Ctrl+Click step Clear step
Key Action
Space Play / Stop
Ctrl+Z / Ctrl+Y Undo / Redo
D Duplicate selected clip
S Split selected clip at playhead
Delete / Backspace Delete selected clip
Key Action
Space Play / Stop
Ctrl+Z / Ctrl+Y Undo / Redo
Ctrl+A Select all notes
Ctrl+C / Ctrl+V Copy / Paste
Ctrl+D Duplicate selection
Ctrl+Q Quantize selection
Delete / Backspace Delete selection
↑ ↓ ← → Nudge selection
Ctrl+Wheel Zoom in / out
Shift+Wheel Horizontal scroll
Wheel Vertical scroll
Key Action
A W S E D F T G Y H U J K Play notes (C through C)
Z / X Octave down / up
Esc All notes off
Key Action
Space Play / Pause / Stop
Esc Close modal
Key Action
Space Start / stop recording
Esc Cancel recording / stop playback
Feature Chrome / Edge Safari Firefox
Web Audio API ✓ ✓ ✓
MediaRecorder (webm) ✓ ✓ ✓
MediaRecorder (m4a / audio/mp4) ✓ ✓ (native) ✗
Web MIDI API ✓ ✓ ✓
IndexedDB ✓ ✓ ✓
Service Worker ✓ ✓ ✓
MP3 via lamejs ✓ ✓ ✓
pytest                                   # run all tests
pytest -v                                # verbose
pytest tests/test_auth.py                # single file
pytest --cov=app --cov=utils tests/      # coverage
[INFO] Starting gunicorn 21.x.x
[INFO] Listening at: http://0.0.0.0:10000
[INFO] Using worker: gthread
docker build -t orriphael:latest .
docker run -d --name orriphael -p 8000:8000 \
  -e SECRET_KEY=prod-secret \
  -e JWT_SECRET=prod-jwt-secret \
  -e ADMIN_PASSWORD=change-me \
  -v $(pwd)/data:/tmp/data \
  orriphael:latest
