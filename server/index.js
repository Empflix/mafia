import express from 'express';
import { createServer } from 'http';
import { Server } from 'socket.io';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';
import { PHASE, ROLE_LABELS } from './game/constants.js';
import * as rooms from './game/rooms.js';
import * as phaseTimers from './game/phaseTimers.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 3001;

const allowedOrigins = (process.env.CORS_ORIGIN || '*')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
const corsOrigin = allowedOrigins.includes('*') ? '*' : allowedOrigins;

const app = express();
app.use(cors({ origin: corsOrigin }));
app.use(express.json());

app.get('/api/health', (_, res) => res.json({ ok: true }));
app.get('/api/rooms', (_, res) => res.json(rooms.listPublicRooms()));

const httpServer = createServer(app);
const io = new Server(httpServer, {
  cors: { origin: corsOrigin, methods: ['GET', 'POST'] },
});

function publicPlayer(p, room, viewerId) {
  const base = {
    id: p.id,
    nickname: p.nickname,
    alive: p.alive,
    connected: p.connected !== false,
    isBot: !!p.isBot,
  };
  if (room.phase === PHASE.GAME_OVER || !p.alive) {
    return { ...base, role: p.role };
  }
  if (p.id === viewerId) {
    return { ...base, role: p.role };
  }
  return base;
}

function roomStateFor(room, viewerId) {
  const viewer = room.players.find((p) => p.id === viewerId);
  const state = {
    code: room.code,
    name: room.name,
    phase: room.phase,
    round: room.round,
    hostId: room.hostId,
    minPlayers: rooms.MIN_PLAYERS,
    maxPlayers: rooms.MAX_PLAYERS,
    players: room.players.map((p) => publicPlayer(p, room, viewerId)),
    readyIds: [...room.ready],
    chat: room.chat.slice(-80),
    lastNight: room.lastNight
      ? {
          deaths: room.lastNight.deaths,
          round: room.lastNight.round,
          medicIntervened: !!room.lastNight.medicIntervened,
        }
      : null,
    lastDay: room.lastDay,
    winner: room.winner,
    canStart: rooms.engine.canStart(room),
    mafiaTeammates:
      viewer?.role === 'mafia' && viewer.alive
        ? rooms.engine.getMafiaTeammates(room, viewerId)
        : undefined,
  };

  if (room.phase === PHASE.NIGHT && viewer?.alive) {
    state.nightStatus = {
      mafiaVoted: room.nightActions.mafia?.[viewerId] !== undefined,
      detectiveDone: !!room.nightActions.detective,
      medicDone: !!room.nightActions.medic,
      harakiriDone:
        !!room.nightActions.harakiri || !!room.nightActions.harakiriSkipped,
    };
    if (viewer.role === 'detective') {
      const cur = room.nightActions?.detective;
      const r = cur || room.detectivePendingResult;
      if (r) {
        const target = room.players.find((p) => p.id === r.targetId);
        state.detectiveResult = {
          nickname: target?.nickname,
          isMafia: r.result,
          current: !!cur,
        };
      }
    }
    if (viewer.role === 'medic' && room.nightActions.medic) {
      const saved = room.players.find((p) => p.id === room.nightActions.medic);
      state.myMedicTarget = saved?.nickname || null;
    }
    if (viewer.role === 'mafia') {
      const mafiaBallot = room.nightActions.mafia || {};
      state.mafiaTeamVotes = room.players
        .filter((p) => p.role === 'mafia' && p.alive)
        .map((p) => {
          const targetId = mafiaBallot[p.id];
          const target = targetId ? room.players.find((x) => x.id === targetId) : null;
          return {
            voterId: p.id,
            voterNickname: p.nickname,
            isSelf: p.id === viewerId,
            targetNickname: target?.nickname || null,
          };
        });
    }
  }

  if (room.phase === PHASE.ROLE_REVEAL && viewer) {
    state.myRole = viewer.role;
    state.myRoleLabel = ROLE_LABELS[viewer.role];
    state.roleRevealSeen = room.roleRevealSeen?.has(viewerId);
  }

  if (room.phase === PHASE.DAY_VOTE) {
    const tally = {};
    for (const targetId of Object.values(room.dayVotes || {})) {
      if (!targetId) continue;
      tally[targetId] = (tally[targetId] || 0) + 1;
    }
    state.dayVoteTally = tally;
    if (viewer?.alive) {
      state.myDayVote = room.dayVotes[viewerId];
    }
  }

  if (
    room.phaseEndsAt &&
    [PHASE.DAY_ANNOUNCE, PHASE.DAY_VOTE].includes(room.phase)
  ) {
    state.phaseEndsAt = room.phaseEndsAt;
  }

  return state;
}

function applyWinIfAny(room) {
  const win = rooms.engine.checkWin(room);
  if (win) {
    room.phase = PHASE.GAME_OVER;
    room.winner = win;
    phaseTimers.clearPhaseTimer(room);
  }
  return win;
}

function emitRoomUpdate(code) {
  const room = rooms.getRoom(code);
  if (!room) return;

  phaseTimers.syncPhaseTimer(room, {
    getRoom: (c) => rooms.getRoom(c),
    onDayAnnounceEnd: (r) => {
      if (r.phase !== PHASE.DAY_ANNOUNCE) return;
      rooms.engine.advanceToDayVote(r);
      applyWinIfAny(r);
      emitRoomUpdate(code);
    },
    onDayVoteEnd: (r) => {
      if (r.phase !== PHASE.DAY_VOTE) return;
      rooms.engine.resolveDayVote(r);
      applyWinIfAny(r);
      emitRoomUpdate(code);
    },
  });

  for (const p of room.players) {
    if (p.connected === false) continue;
    io.to(`player:${p.id}`).emit('room:state', roomStateFor(room, p.id));
  }
}

process.on('uncaughtException', (err) => {
  console.error('[uncaughtException]', err);
});
process.on('unhandledRejection', (err) => {
  console.error('[unhandledRejection]', err);
});

function safe(handler) {
  return (...args) => {
    const cb = typeof args[args.length - 1] === 'function' ? args[args.length - 1] : null;
    try {
      return handler(...args);
    } catch (err) {
      console.error('[socket handler error]', err);
      cb?.({ error: 'Błąd serwera.' });
    }
  };
}

io.on('connection', (socket) => {
  const { playerId, nickname: authNickname } = socket.handshake.auth || {};
  if (!playerId || !authNickname) {
    socket.disconnect(true);
    return;
  }

  let currentNickname = String(authNickname).trim().slice(0, 24);

  socket.join(`player:${playerId}`);
  let currentRoom = null;

  const origOn = socket.on.bind(socket);
  socket.on = (event, handler) => origOn(event, safe(handler));

  socket.emit('rooms:list', rooms.listPublicRooms());

  socket.on('rooms:list', () => {
    socket.emit('rooms:list', rooms.listPublicRooms());
  });

  socket.on('room:active', (_, cb) => {
    const active = rooms.findActiveRoomForPlayer(playerId);
    if (!active) return cb?.({ ok: false });
    cb?.({ ok: true, room: active });
  });

  socket.on('player:rename', ({ nickname: newNick }, cb) => {
    const result = rooms.renamePlayer(playerId, newNick);
    if (result.error) return cb?.({ error: result.error });
    currentNickname = result.nickname;
    if (result.roomCode) {
      io.emit('rooms:list', rooms.listPublicRooms());
      emitRoomUpdate(result.roomCode);
    }
    cb?.({ ok: true, nickname: result.nickname });
  });

  socket.on('room:create', ({ name, isPrivate }, cb) => {
    const room = rooms.createRoom({
      name,
      hostId: playerId,
      hostNickname: currentNickname,
      isPrivate,
    });
    currentRoom = room.code;
    socket.join(room.code);
    cb?.({ ok: true, code: room.code, nickname: room.players[0]?.nickname });
    io.emit('rooms:list', rooms.listPublicRooms());
    emitRoomUpdate(room.code);
  });

  socket.on('room:join', ({ code }, cb) => {
    const result = rooms.joinRoom(code, { playerId, nickname: currentNickname });
    if (result.error) return cb?.({ error: result.error });
    currentRoom = result.room.code;
    socket.join(result.room.code);
    const assigned = result.assignedNickname;
    if (assigned && assigned !== currentNickname) {
      currentNickname = assigned;
    }
    cb?.({
      ok: true,
      code: result.room.code,
      reconnected: !!result.reconnected,
      nickname: assigned || currentNickname,
    });
    io.emit('rooms:list', rooms.listPublicRooms());
    if (result.reconnected) rooms.engine.tryAutoAdvance(result.room);
    emitRoomUpdate(result.room.code);
  });

  socket.on('room:leave', (_, cb) => {
    if (!currentRoom) return cb?.({ ok: true });
    rooms.leaveRoom(currentRoom, playerId);
    socket.leave(currentRoom);
    const code = currentRoom;
    currentRoom = null;
    cb?.({ ok: true });
    io.emit('rooms:list', rooms.listPublicRooms());
    emitRoomUpdate(code);
  });

  socket.on('room:abandon', ({ code: roomCode } = {}, cb) => {
    const code = roomCode || currentRoom;
    if (!code) return cb?.({ ok: true });
    rooms.abandonRoom(code, playerId);
    if (currentRoom === code) {
      socket.leave(code);
      currentRoom = null;
    }
    cb?.({ ok: true });
    io.emit('rooms:list', rooms.listPublicRooms());
    const room = rooms.getRoom(code);
    if (room) emitRoomUpdate(code);
  });

  socket.on('game:start', (_, cb) => {
    if (!currentRoom) return cb?.({ error: 'Nie jesteś w pokoju.' });
    const result = rooms.startGame(currentRoom, playerId);
    if (result.error) return cb?.({ error: result.error });
    cb?.({ ok: true });
    io.emit('rooms:list', rooms.listPublicRooms());
    emitRoomUpdate(currentRoom);
  });

  socket.on('chat:send', ({ text }, cb) => {
    if (!currentRoom) return cb?.({ error: 'Brak pokoju.' });
    const room = rooms.getRoom(currentRoom);
    if (!room) return cb?.({ error: 'Pokój nie istnieje.' });
    const player = room.players.find((p) => p.id === playerId);
    if (room.phase !== PHASE.LOBBY && !player?.alive) {
      return cb?.({ error: 'Martwi nie rozmawiają.' });
    }
    const allowed = [PHASE.DISCUSSION, PHASE.LOBBY, PHASE.DAY_VOTE, PHASE.GAME_OVER].includes(
      room.phase
    );
    if (!allowed) return cb?.({ error: 'Czat wyłączony w tej fazie.' });
    const msg = rooms.addChatMessage(currentRoom, {
      playerId,
      nickname: currentNickname,
      text,
    });
    if (!msg) return cb?.({ error: 'Nie wysłano.' });
    cb?.({ ok: true });
    emitRoomUpdate(currentRoom);
  });

  socket.on('game:restart', (_, cb) => {
    if (!currentRoom) return cb?.({ error: 'Nie jesteś w pokoju.' });
    const result = rooms.restartGame(currentRoom, playerId);
    if (result.error) return cb?.({ error: result.error });
    cb?.({ ok: true });
    io.emit('rooms:list', rooms.listPublicRooms());
    emitRoomUpdate(currentRoom);
  });

  socket.on('bots:add', (_, cb) => {
    if (!currentRoom) return cb?.({ error: 'Brak pokoju.' });
    const res = rooms.addBot(currentRoom, playerId);
    if (res.error) return cb?.({ error: res.error });
    cb?.({ ok: true });
    emitRoomUpdate(currentRoom);
  });

  socket.on('bots:fill', ({ target } = {}, cb) => {
    if (!currentRoom) return cb?.({ error: 'Brak pokoju.' });
    const res = rooms.fillWithBots(currentRoom, playerId, target);
    if (res.error) return cb?.({ error: res.error });
    cb?.({ ok: true, added: res.added });
    emitRoomUpdate(currentRoom);
  });

  socket.on('bots:remove', (_, cb) => {
    if (!currentRoom) return cb?.({ error: 'Brak pokoju.' });
    const res = rooms.removeBots(currentRoom, playerId);
    if (res.error) return cb?.({ error: res.error });
    cb?.({ ok: true, removed: res.removed });
    emitRoomUpdate(currentRoom);
  });

  socket.on('demo:create', (_, cb) => {
    const room = rooms.createDemoRoom({ hostId: playerId, hostNickname: currentNickname });
    currentRoom = room.code;
    socket.join(room.code);
    cb?.({ ok: true, code: room.code });
    emitRoomUpdate(room.code);
  });

  socket.on('game:ready', (_, cb) => {
    if (!currentRoom) return cb?.({ error: 'Brak pokoju.' });
    const room = rooms.getRoom(currentRoom);
    if (!room) return cb?.({ error: 'Pokój nie istnieje.' });

    const player = room.players.find((p) => p.id === playerId);
    if (!player?.alive && room.phase !== PHASE.ROLE_REVEAL) {
      return cb?.({ error: 'Martwi nie mogą.' });
    }

    if (room.phase === PHASE.ROLE_REVEAL) {
      rooms.engine.advanceFromRoleReveal(room, playerId);
    } else if ([PHASE.DISCUSSION, PHASE.DAY_ANNOUNCE].includes(room.phase)) {
      rooms.engine.markReady(room, playerId);
      if (rooms.engine.allReady(room)) {
        if (room.phase === PHASE.DISCUSSION) {
          rooms.engine.advanceFromDiscussion(room);
        } else if (room.phase === PHASE.DAY_ANNOUNCE) {
          phaseTimers.clearPhaseTimer(room);
          rooms.engine.advanceToDayVote(room);
        }
      }
    } else {
      return cb?.({ error: 'Gotowość niedostępna.' });
    }

    cb?.({ ok: true });
    emitRoomUpdate(currentRoom);
  });

  socket.on('night:action', (action, cb) => {
    if (!currentRoom) return cb?.({ error: 'Brak pokoju.' });
    const room = rooms.getRoom(currentRoom);
    if (!room) return cb?.({ error: 'Pokój nie istnieje.' });
    if (room.phase !== PHASE.NIGHT) return cb?.({ error: 'To nie jest noc.' });

    const ack = { ok: true };

    if (action.type === 'harakiri_skip') {
      rooms.engine.markHarakiriSkipped(room, playerId);
    } else {
      const result = rooms.engine.submitNightAction(room, playerId, action);
      if (result.error) return cb?.({ error: result.error });
      if (result.private) {
        socket.emit('detective:result', result.private);
      }
      if (result.savedNickname) {
        ack.savedNickname = result.savedNickname;
      }
    }

    if (rooms.engine.nightActionsComplete(room)) {
      rooms.engine.resolveNight(room);
      applyWinIfAny(room);
    }

    cb?.(ack);
    emitRoomUpdate(currentRoom);
  });

  socket.on('day:vote', ({ targetId }, cb) => {
    if (!currentRoom) return cb?.({ error: 'Brak pokoju.' });
    const room = rooms.getRoom(currentRoom);
    if (!room) return cb?.({ error: 'Pokój nie istnieje.' });
    if (room.phase !== PHASE.DAY_VOTE) return cb?.({ error: 'To nie jest głosowanie.' });

    const result = rooms.engine.submitDayVote(room, playerId, targetId);
    if (result.error) return cb?.({ error: result.error });

    if (rooms.engine.dayVotesComplete(room)) {
      phaseTimers.clearPhaseTimer(room);
      rooms.engine.resolveDayVote(room);
      applyWinIfAny(room);
    }

    cb?.({ ok: true });
    emitRoomUpdate(currentRoom);
  });

  socket.on('disconnect', () => {
    if (currentRoom) {
      rooms.leaveRoom(currentRoom, playerId);
      const room = rooms.getRoom(currentRoom);
      if (room) rooms.engine.tryAutoAdvance(room);
      io.emit('rooms:list', rooms.listPublicRooms());
      emitRoomUpdate(currentRoom);
    }
  });
});

setInterval(() => {
  for (const room of rooms.listAllRooms()) {
    if (!rooms.bots.hasBots(room)) continue;
    if (rooms.bots.tickBots(room)) {
      emitRoomUpdate(room.code);
    }
  }
}, 1500);

const clientDist = path.join(__dirname, '../client/dist');
app.use(express.static(clientDist));
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api')) return next();
  res.sendFile(path.join(clientDist, 'index.html'), (err) => err && next());
});

httpServer.listen(PORT, () => {
  console.log(`Mafia server on http://localhost:${PORT}`);
});
