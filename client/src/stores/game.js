import { defineStore } from 'pinia';
import { ref } from 'vue';
import { getSocket, disconnectSocket } from '../services/socket';
import { usePlayerStore } from './player';

export const useGameStore = defineStore('game', () => {
  const roomState = ref(null);
  const roomsList = ref([]);
  const detectiveFlash = ref(null);
  const connected = ref(false);
  const error = ref(null);
  const activeRoom = ref(null);
  const rejoining = ref(false);

  let socket = null;
  let listenersBound = false;

  function tryRejoinRoom() {
    const player = usePlayerStore();
    const code = player.activeRoomCode;
    if (!code || !socket?.connected) return;
    if (roomState.value?.code === code) return;

    rejoining.value = true;
    socket.emit('room:join', { code }, (res) => {
      rejoining.value = false;
      if (res?.error) {
        if (
          res.error.includes('nie istnieje') ||
          res.error.includes('nie możesz dołączyć')
        ) {
          player.clearActiveRoom();
          activeRoom.value = null;
        }
        return;
      }
      if (res?.code) player.setActiveRoom(res.code);
    });
  }

  function bindSocketListeners() {
    if (listenersBound || !socket) return;
    listenersBound = true;

    socket.on('connect', () => {
      connected.value = true;
      error.value = null;
      tryRejoinRoom();
      refreshActiveRoom();
    });
    socket.on('disconnect', () => {
      connected.value = false;
    });
    socket.on('connect_error', (err) => {
      connected.value = false;
      error.value = err?.message || 'Brak połączenia z serwerem.';
    });
    socket.on('rooms:list', (list) => {
      roomsList.value = list;
    });
    socket.on('room:state', (state) => {
      roomState.value = state;
      if (state?.code) {
        usePlayerStore().setActiveRoom(state.code);
      }
    });
    socket.on('detective:result', (result) => {
      detectiveFlash.value = result;
    });
  }

  function connect(playerId, nickname) {
    socket = getSocket(playerId, nickname);
    bindSocketListeners();
    connected.value = socket.connected;
    if (socket.connected) {
      tryRejoinRoom();
      refreshActiveRoom();
    }
    return socket;
  }

  function refreshActiveRoom() {
    return new Promise((resolve) => {
      if (!socket?.connected) {
        activeRoom.value = null;
        resolve(null);
        return;
      }
      socket.emit('room:active', {}, (res) => {
        if (res?.ok && res.room) {
          activeRoom.value = res.room;
          usePlayerStore().setActiveRoom(res.room.code);
        } else {
          activeRoom.value = null;
        }
        resolve(activeRoom.value);
      });
    });
  }

  function emit(event, data) {
    return new Promise((resolve) => {
      if (!socket?.connected) {
        resolve({ error: 'Brak połączenia z serwerem.' });
        return;
      }
      socket.emit(event, data, (res) => resolve(res || {}));
    });
  }

  async function rejoinActiveRoom() {
    const player = usePlayerStore();
    const code = player.activeRoomCode || activeRoom.value?.code;
    if (!code) return { error: 'Brak zapisanego pokoju.' };

    connect(player.playerId, player.nickname);
    if (!socket?.connected) {
      return new Promise((resolve) => {
        const onConnect = () => {
          socket.off('connect', onConnect);
          socket.emit('room:join', { code }, (res) => resolve(res || {}));
        };
        socket.once('connect', onConnect);
        socket.connect();
      });
    }

    return new Promise((resolve) => {
      rejoining.value = true;
      socket.emit('room:join', { code }, (res) => {
        rejoining.value = false;
        if (res?.ok && res.code) player.setActiveRoom(res.code);
        else if (res?.error) player.clearActiveRoom();
        resolve(res || {});
      });
    });
  }

  function clearDetectiveFlash() {
    detectiveFlash.value = null;
  }

  function leaveRoomOnly() {
    roomState.value = null;
    detectiveFlash.value = null;
  }

  function reset() {
    roomState.value = null;
    detectiveFlash.value = null;
    activeRoom.value = null;
    disconnectSocket();
    socket = null;
    listenersBound = false;
    connected.value = false;
  }

  function clearAfterGame() {
    detectiveFlash.value = null;
  }

  async function renameNickname(newNickname) {
    const trimmed = newNickname.trim().slice(0, 24);
    if (trimmed.length < 2) return { error: 'Pseudonim: minimum 2 znaki.' };
    const res = await emit('player:rename', { nickname: trimmed });
    if (res.ok) {
      usePlayerStore().setNickname(res.nickname || trimmed);
      await refreshActiveRoom();
    }
    return res;
  }

  return {
    roomState,
    roomsList,
    detectiveFlash,
    connected,
    error,
    activeRoom,
    rejoining,
    connect,
    emit,
    refreshActiveRoom,
    rejoinActiveRoom,
    renameNickname,
    clearDetectiveFlash,
    clearAfterGame,
    leaveRoomOnly,
    reset,
  };
});
