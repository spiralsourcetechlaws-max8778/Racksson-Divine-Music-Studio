"""Orriphael — WebSocket server for real-time collaboration (v2).

Fixes vs v1:
  • user_list entries now include `sid` — client user_left filter works
  • get_active_users() returns real count (was hardcoded 0)
  • datetime.utcnow() → datetime.now(timezone.utc) (Python 3.12 deprecation)
  • Simple per-socket rate limit (chat 5/sec, everything else 300/sec)
  • Logging via Flask logger with fallback to print
  • Robust exception handling in emit paths
"""
import time
from datetime import datetime, timezone

try:
    from flask_socketio import SocketIO, join_room, leave_room, emit
    SOCKETIO_AVAILABLE = True
except ImportError:
    SOCKETIO_AVAILABLE = False
    print('[WebSocket] flask-socketio not installed — collab disabled')


# Module-level ref to active_users for get_active_users()
_active_users_ref = None

# Per-socket rate counters — sid -> {count, reset_at}
_rate_counts = {}
_RATE_LIMIT_DEFAULT = 300
_RATE_LIMIT_CHAT = 5
_RATE_WINDOW = 1.0


def _check_rate(sid, limit=None, window=None):
    """Return True if this socket can send another message right now."""
    limit = limit or _RATE_LIMIT_DEFAULT
    window = window or _RATE_WINDOW
    now = time.time()
    entry = _rate_counts.get(sid)
    if entry is None or now > entry['reset_at']:
        _rate_counts[sid] = {'count': 1, 'reset_at': now + window}
        return True
    if entry['count'] >= limit:
        return False
    entry['count'] += 1
    return True


def _clean_rate(sid):
    _rate_counts.pop(sid, None)


def _log(msg):
    """Log through Flask app logger, fallback to print."""
    try:
        from flask import current_app
        current_app.logger.info(msg)
    except Exception:
        print(msg)


def init_socketio(app):
    """Initialize SocketIO on the Flask app. Returns socketio or None."""
    global _active_users_ref

    if not SOCKETIO_AVAILABLE:
        return None

    socketio = SocketIO(
        app,
        cors_allowed_origins='*',
        async_mode='threading',
        logger=False,
        engineio_logger=False,
    )

    active_users = {}
    _active_users_ref = active_users

    @socketio.on('connect')
    def on_connect(auth=None):
        from flask import request
        _log('[WS] Client connected: sid=' + str(request.sid))

    @socketio.on('disconnect')
    def on_disconnect():
        from flask import request
        sid = request.sid
        _clean_rate(sid)
        for room, users in list(active_users.items()):
            if sid in users:
                username = users[sid].get('username', '?')
                del users[sid]
                try:
                    emit('user_left', {
                        'sid': sid,
                        'username': username,
                    }, room=room, skip_sid=sid)
                except Exception:
                    pass
                if not users:
                    del active_users[room]

    @socketio.on('join_project')
    def on_join(data):
        from flask import request
        sid = request.sid
        if not _check_rate(sid):
            return
        project_id = data.get('project_id')
        username = data.get('username', 'Anonymous')
        user_id = data.get('user_id')
        if project_id is None:
            return

        room = 'project_' + str(project_id)
        join_room(room)

        if room not in active_users:
            active_users[room] = {}
        active_users[room][sid] = {
            'sid': sid,
            'username': username,
            'user_id': user_id,
            'joined_at': datetime.now(timezone.utc).isoformat(),
        }

        try:
            emit('user_joined', {
                'sid': sid,
                'username': username,
                'user_id': user_id,
            }, room=room, skip_sid=sid)
        except Exception:
            pass

        try:
            emit('user_list', {
                'users': list(active_users[room].values())
            })
        except Exception:
            pass

        _log('[WS] ' + str(username) + ' (' + str(sid) + ') joined project ' + str(project_id))

    @socketio.on('leave_project')
    def on_leave(data):
        from flask import request
        sid = request.sid
        if not _check_rate(sid):
            return
        project_id = data.get('project_id')
        if project_id is None:
            return
        room = 'project_' + str(project_id)
        leave_room(room)

        if room in active_users and sid in active_users[room]:
            username = active_users[room][sid].get('username', '?')
            del active_users[room][sid]
            try:
                emit('user_left', {
                    'sid': sid,
                    'username': username,
                }, room=room)
            except Exception:
                pass
            if not active_users[room]:
                del active_users[room]
            _log('[WS] ' + str(username) + ' (' + str(sid) + ') left project ' + str(project_id))

    @socketio.on('edit_note')
    def on_edit(data):
        from flask import request
        sid = request.sid
        if not _check_rate(sid):
            return
        project_id = data.get('project_id')
        if project_id is None:
            return
        room = 'project_' + str(project_id)
        try:
            emit('note_edited', {
                'sid': sid,
                'trackId': data.get('trackId'),
                'stepIndex': data.get('stepIndex'),
                'note': data.get('note'),
                'timestamp': datetime.now(timezone.utc).isoformat(),
            }, room=room, skip_sid=sid)
        except Exception:
            pass

    @socketio.on('cursor_move')
    def on_cursor(data):
        from flask import request
        sid = request.sid
        if not _check_rate(sid):
            return
        project_id = data.get('project_id')
        if project_id is None:
            return
        room = 'project_' + str(project_id)
        try:
            emit('cursor_moved', {
                'sid': sid,
                'x': data.get('x'),
                'y': data.get('y'),
            }, room=room, skip_sid=sid)
        except Exception:
            pass

    @socketio.on('chat_message')
    def on_chat(data):
        from flask import request
        sid = request.sid
        if not _check_rate(sid, limit=_RATE_LIMIT_CHAT):
            return
        project_id = data.get('project_id')
        message = data.get('message', '')
        if not message:
            return
        room = 'project_' + str(project_id)
        try:
            emit('chat_received', {
                'sid': sid,
                'username': data.get('username', 'Anonymous'),
                'message': message,
                'timestamp': datetime.now(timezone.utc).isoformat(),
            }, room=room)
        except Exception:
            pass

    return socketio


def get_active_users():
    """Return total connected users across all rooms."""
    if not _active_users_ref:
        return 0
    return sum(len(users) for users in _active_users_ref.values())
