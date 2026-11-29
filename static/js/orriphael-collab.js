/**
 * Orriphael Collaboration — WebSocket client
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

  async connect(projectId, username, userId){
    if (typeof io === 'undefined'){
      throw new Error('Socket.IO client not loaded — add <script src="https://cdn.socket.io/4.7.5/socket.io.min.js"></script>');
    }

    this.projectId = projectId;
    this.username = username || 'Anonymous';
    this.userId = userId;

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

    this.socket.on('disconnect', () => {
      this.connected = false;
      console.log('[Collab] Disconnected');
      if (this.onDisconnect) this.onDisconnect();
    });

    this.socket.on('user_joined', (data) => {
      console.log('[Collab] User joined:', data);
      this.users.push(data);
      if (this.onUsersUpdate) this.onUsersUpdate(this.users);
    });

    this.socket.on('user_left', (data) => {
      console.log('[Collab] User left:', data);
      this.users = this.users.filter(u => u.sid !== data.sid);
      if (this.onUsersUpdate) this.onUsersUpdate(this.users);
    });

    this.socket.on('user_list', (data) => {
      console.log('[Collab] User list:', data);
      this.users = data.users || [];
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

  disconnect(){
    if (this.socket){
      this.socket.emit('leave_project', { project_id: this.projectId });
      this.socket.disconnect();
      this.socket = null;
      this.connected = false;
    }
  },

  sendNoteEdit(trackId, stepIndex, note){
    if (!this.connected) return;
    this.socket.emit('edit_note', {
      project_id: this.projectId,
      trackId,
      stepIndex,
      note,
    });
  },

  sendCursor(x, y){
    if (!this.connected) return;
    this.socket.emit('cursor_move', {
      project_id: this.projectId,
      x, y,
    });
  },

  sendChat(message){
    if (!this.connected) return;
    this.socket.emit('chat_message', {
      project_id: this.projectId,
      username: this.username,
      message,
    });
  },
};

window.OrriphaelCollab = Collab;
console.log('[Orriphael] Collab client loaded');
})();
