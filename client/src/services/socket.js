import { io } from 'socket.io-client';

let socketInstance = null;

export function getSocket(playerId, nickname) {
  const url = import.meta.env.VITE_SOCKET_URL || '';
  if (!socketInstance) {
    socketInstance = io(url, {
      auth: { playerId, nickname },
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: Infinity,
    });
  }
  return socketInstance;
}

export function disconnectSocket() {
  if (socketInstance) {
    socketInstance.disconnect();
    socketInstance = null;
  }
}
