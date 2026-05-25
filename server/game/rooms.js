import { v4 as uuid } from 'uuid';
import { MAX_PLAYERS, MIN_PLAYERS, PHASE } from './constants.js';
import * as engine from './engine.js';
import * as bots from './bots.js';
import * as phaseTimers from './phaseTimers.js';
import { resolveUniqueNickname } from './nicknames.js';

const rooms = new Map();

function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 5; i++) code += chars[Math.floor(Math.random() * chars.length)];
  if (rooms.has(code)) return generateRoomCode();
  return code;
}

export function listPublicRooms() {
  return [...rooms.values()]
    .filter((r) => r.phase === PHASE.LOBBY && !r.isPrivate)
    .map((r) => ({
      code: r.code,
      name: r.name,
      playerCount: r.players.filter((p) => p.connected !== false).length,
      maxPlayers: MAX_PLAYERS,
      hostNickname: r.players.find((p) => p.id === r.hostId)?.nickname || '?',
    }));
}

export function createRoom({ name, hostId, hostNickname, isPrivate = false }) {
  const code = generateRoomCode();
  const room = {
    code,
    name: name || `Pokój ${code}`,
    hostId,
    isPrivate,
    phase: PHASE.LOBBY,
    players: [],
    round: 0,
    ready: new Set(),
    chat: [],
    nightActions: {},
    dayVotes: {},
    lastNight: null,
    lastDay: null,
    winner: null,
    createdAt: Date.now(),
  };
  const nick = resolveUniqueNickname(room, hostNickname);
  room.players.push({
    id: hostId,
    nickname: nick,
    alive: true,
    role: null,
    connected: true,
  });
  rooms.set(code, room);
  return room;
}

export function getRoom(code) {
  return rooms.get(code?.toUpperCase());
}

/** Pokój, w którym gracz ma jeszcze miejsce (np. po rozłączeniu). */
export function findActiveRoomForPlayer(playerId) {
  for (const room of rooms.values()) {
    const p = room.players.find((x) => x.id === playerId && !x.isBot);
    if (!p) continue;
    return {
      code: room.code,
      name: room.name,
      phase: room.phase,
      connected: p.connected !== false,
      alive: p.alive,
      isHost: room.hostId === playerId,
      playerCount: room.players.filter((x) => x.connected !== false).length,
      maxPlayers: MAX_PLAYERS,
    };
  }
  return null;
}

export function renamePlayer(playerId, nickname) {
  const trimmed = nickname?.trim().slice(0, 24);
  if (!trimmed || trimmed.length < 2) {
    return { error: 'Pseudonim: minimum 2 znaki.' };
  }

  const active = findActiveRoomForPlayer(playerId);
  if (active && active.phase !== PHASE.LOBBY) {
    return { error: 'Nie można zmienić nicku w trakcie gry.' };
  }

  if (active) {
    const room = getRoom(active.code);
    if (!room) return { ok: true, nickname: trimmed };

    const assigned = resolveUniqueNickname(room, trimmed, playerId);
    const p = room.players.find((x) => x.id === playerId);
    if (p) p.nickname = assigned;
    return { ok: true, nickname: assigned, roomCode: room.code };
  }

  return { ok: true, nickname: trimmed };
}

export function joinRoom(code, { playerId, nickname }) {
  const room = getRoom(code);
  if (!room) return { error: 'Pokój nie istnieje.' };

  const existing = room.players.find((p) => p.id === playerId);
  if (existing) {
    existing.connected = true;
    return { room, reconnected: true, assignedNickname: existing.nickname };
  }

  if (room.phase !== PHASE.LOBBY) {
    return { error: 'Gra już trwa — nie możesz dołączyć w trakcie.' };
  }

  const connected = room.players.filter((p) => p.connected !== false);
  if (connected.length >= MAX_PLAYERS) return { error: 'Pokój jest pełny.' };

  const assigned = resolveUniqueNickname(room, nickname);
  room.players.push({
    id: playerId,
    nickname: assigned,
    alive: true,
    role: null,
    connected: true,
  });
  return { room, assignedNickname: assigned };
}

export function restartGame(code, playerId) {
  const room = getRoom(code);
  if (!room) return { error: 'Pokój nie istnieje.' };
  if (room.hostId !== playerId) return { error: 'Tylko host może zrestartować grę.' };
  if (room.phase !== PHASE.GAME_OVER) return { error: 'Gra jeszcze trwa.' };

  room.players = room.players
    .filter((p) => p.connected !== false)
    .map((p) => ({ ...p, alive: true, role: null }));
  room.phase = PHASE.LOBBY;
  room.round = 0;
  room.ready = new Set();
  room.chat = [];
  room.nightActions = {};
  room.dayVotes = {};
  room.lastNight = null;
  room.lastDay = null;
  room.winner = null;
  room.detectivePendingResult = null;
  phaseTimers.clearPhaseTimer(room);
  return { room };
}

export function leaveRoom(code, playerId) {
  const room = getRoom(code);
  if (!room) return;
  const p = room.players.find((x) => x.id === playerId);
  if (p && !p.isBot) p.connected = false;

  if (room.hostId === playerId) {
    const next = room.players.find(
      (x) => x.connected !== false && x.id !== playerId && !x.isBot
    );
    if (next) room.hostId = next.id;
  }

  const connectedHumans = room.players.filter(
    (x) => x.connected !== false && !x.isBot
  );
  if (connectedHumans.length === 0) rooms.delete(code);
}

/** Trwałe opuszczenie pokoju (nie można wrócić przez reconnect). */
export function abandonRoom(code, playerId) {
  const room = getRoom(code);
  if (!room) return;
  room.players = room.players.filter((x) => x.id !== playerId || x.isBot);

  if (room.hostId === playerId) {
    const next = room.players.find((x) => x.connected !== false && !x.isBot);
    if (next) room.hostId = next.id;
  }

  const connectedHumans = room.players.filter(
    (x) => x.connected !== false && !x.isBot
  );
  if (connectedHumans.length === 0) rooms.delete(code);
}

export function addChatMessage(code, { playerId, nickname, text }) {
  const room = getRoom(code);
  if (!room || !text?.trim()) return null;
  const msg = {
    id: uuid(),
    playerId,
    nickname,
    text: text.trim().slice(0, 500),
    at: Date.now(),
    phase: room.phase,
  };
  room.chat.push(msg);
  if (room.chat.length > 200) room.chat.shift();
  return msg;
}

export function startGame(code, playerId) {
  const room = getRoom(code);
  if (!room) return { error: 'Pokój nie istnieje.' };
  if (room.hostId !== playerId) return { error: 'Tylko host może rozpocząć grę.' };
  if (!engine.canStart(room)) {
    return { error: `Potrzeba minimum ${MIN_PLAYERS} graczy.` };
  }
  engine.assignRoles(room);
  return { room };
}

export function addBot(code, playerId) {
  const room = getRoom(code);
  if (!room) return { error: 'Pokój nie istnieje.' };
  if (room.hostId !== playerId) return { error: 'Tylko host może dodać bota.' };
  const res = bots.addBot(room);
  if (res.error) return res;
  return { room, bot: res.bot };
}

export function fillWithBots(code, playerId, target) {
  const room = getRoom(code);
  if (!room) return { error: 'Pokój nie istnieje.' };
  if (room.hostId !== playerId) return { error: 'Tylko host.' };
  const current = room.players.filter((p) => p.connected !== false).length;
  const desired = Math.max(0, Math.min(target ?? MIN_PLAYERS, MAX_PLAYERS) - current);
  let added = 0;
  for (let i = 0; i < desired; i++) {
    const res = bots.addBot(room);
    if (res.error) break;
    added++;
  }
  return { room, added };
}

export function removeBots(code, playerId) {
  const room = getRoom(code);
  if (!room) return { error: 'Pokój nie istnieje.' };
  if (room.hostId !== playerId) return { error: 'Tylko host.' };
  const res = bots.removeAllBots(room);
  if (res.error) return res;
  return { room, removed: res.removed };
}

export function createDemoRoom({ hostId, hostNickname }) {
  const room = createRoom({
    name: `Demo ${hostNickname}`,
    hostId,
    hostNickname,
    isPrivate: true,
  });
  for (let i = 0; i < 4; i++) bots.addBot(room);
  return room;
}

export function listAllRooms() {
  return [...rooms.values()];
}

export { engine, bots, MIN_PLAYERS, MAX_PLAYERS };
