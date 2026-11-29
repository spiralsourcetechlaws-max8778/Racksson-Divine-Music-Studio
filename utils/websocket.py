"""Orriphael — WebSocket server for real-time collaboration."""
import json
from datetime import datetime

try:
    from flask_socketio import SocketIO, join_room, leave_room, emit
    SOCKETIO_AVAILABLE = True
except ImportError:
    SOCKETIO_AVAILABLE = False
    print('[WebSocket] flask-socketio not installed — collab disabled')


def init_socketio(app):
    """Initialize SocketIO on the Flask app."""
    if not SOCKETIO_AVAILABLE:
        return None

    socketio = SocketIO(
        app,
        cors_allowed_origins='*',
        async_mode='threading',
        logger=False,
        engineio_logger=False,
    )

    # Active users per room (room_id -> {sid: {username, user_id}})
    active_users = {}

    @socketio.on('connect')
    def on_connect(auth=None):
        print(f'[WS] Client connected: {auth}')

    @socketio.on('disconnect')
    def on_disconnect():
        from flask import request
        # Remove from all rooms
        for room, users in list(active_users.items()):
            if request.sid in users:
                username = users[request.sid].get('username', '?')
                del users[request.sid]
                emit('user_left', {'sid': request.sid, 'username': username},
                     room=room, skip_sid=request.sid)
                if not users:
                    del active_users[room]

    @socketio.on('join_project')
    def on_join(data):
        from flask import request
        project_id = data.get('project_id')
        username = data.get('username', 'Anonymous')
        user_id = data.get('user_id')
        if project_id is None:
            return

        room = f'project_{project_id}'
        join_room(room)

        if room not in active_users:
            active_users[room] = {}
        active_users[room][request.sid] = {
            'username': username,
            'user_id': user_id,
            'joined_at': datetime.utcnow().isoformat(),
        }

        # Notify others
        emit('user_joined', {
            'sid': request.sid,
            'username': username,
            'user_id': user_id,
        }, room=room, skip_sid=request.sid)

        # Send current user list to joiner
        emit('user_list', {
            'users': list(active_users[room].values())
        })

    @socketio.on('leave_project')
    def on_leave(data):
        from flask import request
        project_id = data.get('project_id')
        if project_id is None:
            return
        room = f'project_{project_id}'
        leave_room(room)

        if room in active_users and request.sid in active_users[room]:
            username = active_users[room][request.sid].get('username', '?')
            del active_users[room][request.sid]
            emit('user_left', {'sid': request.sid, 'username': username}, room=room)
            if not active_users[room]:
                del active_users[room]

    @socketio.on('edit_note')
    def on_edit(data):
        from flask import request
        project_id = data.get('project_id')
        if project_id is None:
            return
        room = f'project_{project_id}'
        # Broadcast to everyone except sender
        emit('note_edited', {
            'sid': request.sid,
            'trackId': data.get('trackId'),
            'stepIndex': data.get('stepIndex'),
            'note': data.get('note'),
            'timestamp': datetime.utcnow().isoformat(),
        }, room=room, skip_sid=request.sid)

    @socketio.on('cursor_move')
    def on_cursor(data):
        from flask import request
        project_id = data.get('project_id')
        if project_id is None:
            return
        room = f'project_{project_id}'
        emit('cursor_moved', {
            'sid': request.sid,
            'x': data.get('x'),
            'y': data.get('y'),
        }, room=room, skip_sid=request.sid)

    @socketio.on('chat_message')
    def on_chat(data):
        from flask import request
        project_id = data.get('project_id')
        message = data.get('message', '')
        if not message:
            return
        room = f'project_{project_id}'
        emit('chat_received', {
            'sid': request.sid,
            'username': data.get('username', 'Anonymous'),
            'message': message,
            'timestamp': datetime.utcnow().isoformat(),
        }, room=room)

    return socketio


def get_active_users():
    """Expose active user count."""
    return 0  # Placeholder — actual state is per socketio instance
