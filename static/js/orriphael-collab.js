/**
 * Orriphael Collaboration — WebSocket client (v2)
 *
 * Fixes vs v1:
 *   • user_joined deduplicates by sid (reconnect-safe)
 *   • disconnect() uses Socket.IO ack + 500ms fallback
 *   • connect() no-ops if already connected (prevents double socket)
 *   • connect_error handler → surfaces failure to onError callback
 *   • user_list normalized — every entry gets sid (defense-in-depth)
 *   • New helpers: getUserCount, getOtherUsers, isMe
 */
(function(){
'use strict';

const Collab = {
  socket: null,
  connected: false,
  projectId: null,
  username: 'Anonymous',
  userId: null,
  users: [],
  onUsersUpdate: null,
  onNoteEdit: null,
  onCursorMove: null,
  onChat: null,
  onConnect: null,
  onDisconnect: null,
  onError: null,

  async connect(projectId, username, userId){
    if (typeof io === 'undefined'){
      throw new Error('Socket.IO client not loaded — add <script src="https://cdn.socket.io/4.7.5/socket.io.min.js"></script>');
    }
    // v2: guard against double-connect (was possible in v1)
    if (this.socket && this.connected){
      return;
    }
    // Clear any stale socket before reconnecting
    if (this.socket){
      try { this.socket.disconnect(); } catch(e){}
      this.socket = null;
    }

    this.projectId = projectId;
    this.username = username || 'Anonymous';
    this.userId = userId;
    this.users = [];

    this.socket = io('/', {
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionDelay: 1000,
      reconnectionAttempts: 10,
    });

    this.socket.on('connect', () => {
      this.connected = true;
      console.log('[Collab] Connected');
      this.socket.emit('join_project', {
        project_id: projectId,
        username: this.username,
        user_id: this.userId,
      });
      if (this.onConnect) this.onConnect();
    });

    // v2: surface connection failures
    this.socket.on('connect_error', (err) => {
      console.warn('[Collab] Connect error:', err && err.message);
      if (this.onError) this.onError(err);
    });

    this.socket.on('disconnect', (reason) => {
      this.connected = false;
      console.log('[Collab] Disconnected:', reason);
      if (this.onDisconnect) this.onDisconnect(reason);
    });

    // v2: dedupe on join (reconnect-safe)
    this.socket.on('user_joined', (data) => {
      console.log('[Collab] User joined:', data);
      const idx = this.users.findIndex(u => u.sid === data.sid);
      if (idx >= 0) this.users[idx] = data;
      else this.users.push(data);
      if (this.onUsersUpdate) this.onUsersUpdate(this.users);
    });

    this.socket.on('user_left', (data) => {
      console.log('[Collab] User left:', data);
      this.users = this.users.filter(u => u.sid !== data.sid);
      if (this.onUsersUpdate) this.onUsersUpdate(this.users);
    });

    // v2: normalize user_list — every entry gets sid (defense-in-depth)
    this.socket.on('user_list', (data) => {
      console.log('[Collab] User list:', data);
      const list = (data && data.users) || [];
      this.users = list.map(u => ({ ...u, sid: u.sid || null }));
      if (this.onUsersUpdate) this.onUsersUpdate(this.users);
    });

    this.socket.on('note_edited', (data) => {
      console.log('[Collab] Note edited:', data);
      if (this.onNoteEdit) this.onNoteEdit(data);
    });

    this.socket.on('cursor_moved', (data) => {
      if (this.onCursorMove) this.onCursorMove(data);
    });

    this.socket.on('chat_received', (data) => {
      console.log('[Collab] Chat:', data);
      if (this.onChat) this.onChat(data);
    });
  },

  // v2: emit uses ack callback — waits for server confirmation before socket.disconnect
  disconnect(){
    if (!this.socket) return;
    const sock = this.socket;
    const leavePayload = { project_id: this.projectId };
    this.socket = null;
    this.connected = false;
    try {
      sock.emit('leave_project', leavePayload, () => {
        try { sock.disconnect(); } catch(e){}
      });
    } catch(e){}
    // Fallback: force disconnect if ack doesn't arrive
    setTimeout(() => { try { sock.disconnect(); } catch(e){} }, 500);
  },

  _isConnected(){
    return this.connected && this.socket && this.socket.connected;
  },

  sendNoteEdit(trackId, stepIndex, note){
    if (!this._isConnected()) return false;
    this.socket.emit('edit_note', {
      project_id: this.projectId,
      trackId,
      stepIndex,
      note,
    });
    return true;
  },

  sendCursor(x, y){
    if (!this._isConnected()) return false;
    this.socket.emit('cursor_move', {
      project_id: this.projectId,
      x, y,
    });
    return true;
  },

  sendChat(message){
    if (!this._isConnected()) return false;
    this.socket.emit('chat_message', {
      project_id: this.projectId,
      username: this.username,
      message,
    });
    return true;
  },

  // v2 helpers — not in v1
  getUserCount(){ return this.users.length; },
  getOtherUsers(){
    return this.users.filter(u => u.username !== this.username);
  },
  isMe(user){ return !!(user && user.username === this.username); },
};

window.OrriphaelCollab = Collab;
console.log('[Orriphael] Collab client v2 loaded');
})();
