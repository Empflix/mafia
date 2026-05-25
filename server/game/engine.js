import {
  MIN_PLAYERS,
  PHASE,
  ROLE,
  MAFIA_SHARE_MIN,
  MAFIA_SHARE_MAX,
} from "./constants.js";

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function baseMafiaCount(playerCount) {
  const lo = Math.max(1, Math.ceil(playerCount * MAFIA_SHARE_MIN));
  const hi = Math.max(1, Math.floor(playerCount * MAFIA_SHARE_MAX));
  const target = Math.round(
    playerCount * ((MAFIA_SHARE_MIN + MAFIA_SHARE_MAX) / 2),
  );
  if (lo <= hi) return Math.min(hi, Math.max(lo, target));

  const targetShare = (MAFIA_SHARE_MIN + MAFIA_SHARE_MAX) / 2;
  const candidates = [...new Set([lo, hi, target])].filter(
    (m) => m >= 1 && m < playerCount,
  );
  return candidates.reduce((best, m) =>
    Math.abs(m / playerCount - targetShare) <
    Math.abs(best / playerCount - targetShare)
      ? m
      : best,
  );
}

/** Liczba mafii: ~20–25 %; jeśli wychodzi < 20 % — jednorazowo +1. */
export function mafiaCount(playerCount) {
  if (playerCount < 1) return 0;
  let m = baseMafiaCount(playerCount);
  if (m / playerCount < MAFIA_SHARE_MIN) m += 1;
  return m;
}

function buildRoles(playerCount) {
  const roles = [];
  const mCount = mafiaCount(playerCount);
  for (let i = 0; i < mCount; i++) roles.push(ROLE.MAFIA);
  roles.push(ROLE.DETECTIVE, ROLE.MEDIC);
  if (playerCount > 6) roles.push(ROLE.HARAKIRI);
  while (roles.length < playerCount) roles.push(ROLE.CIVILIAN);
  return shuffle(roles);
}

function alivePlayers(room) {
  return room.players.filter((p) => p.alive);
}

function aliveConnected(room) {
  return room.players.filter((p) => p.alive && p.connected !== false);
}

function aliveMafia(room) {
  return alivePlayers(room).filter((p) => p.role === ROLE.MAFIA);
}

function aliveTown(room) {
  return alivePlayers(room).filter((p) => p.role !== ROLE.MAFIA);
}

export function checkWin(room) {
  const mafia = aliveMafia(room);
  const town = aliveTown(room);
  if (mafia.length === 0) {
    return {
      winner: "town",
      message: "Mafia została pokonana! Wygrywają obywatele.",
    };
  }
  if (mafia.length >= town.length) {
    return {
      winner: "mafia",
      message: "Mafia przejęła kontrolę! Wygrywa mafia.",
    };
  }
  return null;
}

export function assignRoles(room) {
  const alive = room.players.filter((p) => p.connected !== false);
  const roles = buildRoles(alive.length);
  alive.forEach((p, i) => {
    p.role = roles[i];
    p.alive = true;
  });
  room.round = 1;
  room.phase = PHASE.ROLE_REVEAL;
  room.ready = new Set();
  room.nightActions = {};
  room.dayVotes = {};
  room.lastNight = null;
  room.lastDay = null;
  room.chat = [];
  room.roleRevealSeen = new Set();
}

export function canStart(room) {
  const connected = room.players.filter((p) => p.connected !== false);
  return connected.length >= MIN_PLAYERS && room.phase === PHASE.LOBBY;
}

export function allReady(room) {
  const eligible = aliveConnected(room);
  if (eligible.length === 0) return false;
  return eligible.every((p) => room.ready.has(p.id));
}

export function markReady(room, playerId) {
  room.ready.add(playerId);
}

export function resetReady(room) {
  room.ready = new Set();
}

export function advanceFromRoleReveal(room, playerId) {
  room.roleRevealSeen.add(playerId);
  const eligible = aliveConnected(room);
  if (
    eligible.length > 0 &&
    eligible.every((p) => room.roleRevealSeen.has(p.id))
  ) {
    room.phase = PHASE.DISCUSSION;
    room.roleRevealSeen = new Set();
    resetReady(room);
  }
}

export function advanceFromDiscussion(room) {
  room.phase = PHASE.NIGHT;
  resetReady(room);
  room.nightActions = {
    mafia: {},
    detective: null,
    medic: null,
    harakiri: null,
  };
}

/** Upewnij się, że struktura akcji nocnych jest kompletna (np. po resolveDayVote). */
export function ensureNightActions(room) {
  const prev = room.nightActions;
  room.nightActions = {
    mafia: prev?.mafia && typeof prev.mafia === "object" ? prev.mafia : {},
    detective: prev?.detective ?? null,
    medic: prev?.medic ?? null,
    harakiri: prev?.harakiri ?? null,
    harakiriSkipped: prev?.harakiriSkipped ?? false,
  };
}

export function resolveMafiaVote(votes) {
  if (!votes || typeof votes !== "object") return null;
  const tally = {};
  for (const targetId of Object.values(votes)) {
    if (!targetId) continue;
    tally[targetId] = (tally[targetId] || 0) + 1;
  }
  let max = 0;
  let winners = [];
  for (const [id, count] of Object.entries(tally)) {
    if (count > max) {
      max = count;
      winners = [id];
    } else if (count === max) {
      winners.push(id);
    }
  }
  if (winners.length === 0) return null;
  if (winners.length > 1)
    return winners[Math.floor(Math.random() * winners.length)];
  return winners[0];
}

export function submitNightAction(room, playerId, action) {
  const player = room.players.find((p) => p.id === playerId);
  if (!player?.alive) return { error: "Nie możesz wykonać akcji." };
  ensureNightActions(room);

  const { type, targetId } = action;

  if (type === "mafia_vote") {
    if (player.role !== ROLE.MAFIA) return { error: "Tylko mafia głosuje." };
    if (!targetId || targetId === playerId) return { error: "Wybierz cel." };
    const target = room.players.find((p) => p.id === targetId && p.alive);
    if (!target) return { error: "Nieprawidłowy cel." };
    if (target.role === ROLE.MAFIA)
      return { error: "Nie możesz atakować wspólnika." };
    room.nightActions.mafia[playerId] = targetId;
    return { ok: true };
  }

  if (type === "detective_check") {
    if (player.role !== ROLE.DETECTIVE) return { error: "Tylko detektyw." };
    if (room.nightActions.detective)
      return { error: "Już sprawdziłeś tej nocy." };
    if (!targetId || targetId === playerId) return { error: "Wybierz cel." };
    const target = room.players.find((p) => p.id === targetId && p.alive);
    if (!target) return { error: "Nieprawidłowy cel." };
    const isMafia = target.role === ROLE.MAFIA;
    room.nightActions.detective = { targetId, result: isMafia };
    return { ok: true, private: { isMafia, nickname: target.nickname } };
  }

  if (type === "medic_save") {
    if (player.role !== ROLE.MEDIC) return { error: "Tylko medyk." };
    if (!targetId) return { error: "Wybierz cel." };
    const target = room.players.find((p) => p.id === targetId && p.alive);
    if (!target) return { error: "Nieprawidłowy cel." };
    room.nightActions.medic = targetId;
    return { ok: true, savedNickname: target.nickname };
  }

  if (type === "harakiri") {
    if (player.role !== ROLE.HARAKIRI) return { error: "Tylko harakiri." };
    if (room.nightActions.harakiri) return { error: "Już użyłeś mocy." };
    if (!targetId || targetId === playerId) return { error: "Wybierz ofiarę." };
    const target = room.players.find((p) => p.id === targetId && p.alive);
    if (!target) return { error: "Nieprawidłowy cel." };
    room.nightActions.harakiri = { selfId: playerId, targetId };
    return { ok: true };
  }

  return { error: "Nieznana akcja." };
}

export function nightActionsComplete(room) {
  ensureNightActions(room);
  const connected = aliveConnected(room);

  const mafia = connected.filter((p) => p.role === ROLE.MAFIA);
  const mafiaVoted =
    mafia.length === 0 ||
    mafia.every((p) => room.nightActions.mafia[p.id] !== undefined);

  const detective = connected.find((p) => p.role === ROLE.DETECTIVE);
  const detectiveDone = !detective || !!room.nightActions.detective;

  const medic = connected.find((p) => p.role === ROLE.MEDIC);
  const medicDone = !medic || !!room.nightActions.medic;

  const harakiri = connected.find((p) => p.role === ROLE.HARAKIRI);
  const harakiriDone =
    !harakiri ||
    !!room.nightActions.harakiri ||
    !!room.nightActions.harakiriSkipped;

  return mafiaVoted && detectiveDone && medicDone && harakiriDone;
}

export function markHarakiriSkipped(room, playerId) {
  const player = room.players.find((p) => p.id === playerId);
  if (player?.role === ROLE.HARAKIRI && !room.nightActions.harakiri) {
    room.nightActions.harakiriSkipped = true;
  }
}

export function resolveNight(room) {
  ensureNightActions(room);
  const deaths = [];
  let medicIntervened = false;

  if (room.nightActions.harakiri) {
    const { selfId, targetId } = room.nightActions.harakiri;
    for (const id of [selfId, targetId]) {
      const p = room.players.find((x) => x.id === id);
      if (p?.alive) {
        p.alive = false;
        deaths.push({
          id,
          nickname: p.nickname,
          role: p.role,
          cause: "harakiri",
        });
      }
    }
  } else {
    const killTarget = resolveMafiaVote(room.nightActions.mafia);
    const medicTarget = room.nightActions.medic;

    if (killTarget) {
      if (medicTarget && String(medicTarget) === String(killTarget)) {
        medicIntervened = true;
      } else {
        const p = room.players.find((x) => x.id === killTarget);
        if (p?.alive) {
          p.alive = false;
          deaths.push({
            id: killTarget,
            nickname: p.nickname,
            role: p.role,
            cause: "mafia",
          });
        }
      }
    }
  }

  const detectiveResult = room.nightActions.detective;

  room.lastNight = { deaths, round: room.round, medicIntervened };
  room.lastDay = null;
  room.phase = PHASE.DAY_ANNOUNCE;
  room.detectivePendingResult = detectiveResult;

  return { deaths, detectiveResult };
}

export function advanceToDayVote(room) {
  room.phase = PHASE.DAY_VOTE;
  room.dayVotes = {};
  resetReady(room);
}

export function submitDayVote(room, voterId, targetId) {
  const voter = room.players.find((p) => p.id === voterId);
  if (!voter?.alive) return { error: "Nie możesz głosować." };
  if (room.dayVotes[voterId]) return { error: "Już zagłosowałeś." };
  if (!targetId) return { error: "Wybierz cel." };
  const target = room.players.find((p) => p.id === targetId && p.alive);
  if (!target) return { error: "Nieprawidłowy cel." };
  room.dayVotes[voterId] = targetId;
  return { ok: true };
}

export function dayVotesComplete(room) {
  const eligible = aliveConnected(room);
  if (eligible.length === 0) return false;
  return eligible.every((p) => room.dayVotes[p.id] !== undefined);
}

export function resolveDayVote(room) {
  const eliminatedId = resolveMafiaVote(room.dayVotes);
  const deaths = [];
  if (eliminatedId) {
    const p = room.players.find((x) => x.id === eliminatedId);
    if (p?.alive) {
      p.alive = false;
      deaths.push({
        id: eliminatedId,
        nickname: p.nickname,
        role: p.role,
        cause: "vote",
      });
    }
  }
  room.lastDay = { deaths, round: room.round };
  room.round += 1;
  room.phase = PHASE.DISCUSSION;
  resetReady(room);
  room.nightActions = {};
  room.detectivePendingResult = null;
  return { deaths };
}

export function getMafiaTeammates(room, playerId) {
  const player = room.players.find((p) => p.id === playerId);
  if (player?.role !== ROLE.MAFIA) return [];
  return room.players
    .filter((p) => p.role === ROLE.MAFIA && p.id !== playerId && p.alive)
    .map((p) => p.nickname);
}

export function tryAutoAdvance(room) {
  if (room.phase === PHASE.NIGHT && nightActionsComplete(room)) {
    resolveNight(room);
    const win = checkWin(room);
    if (win) {
      room.phase = PHASE.GAME_OVER;
      room.winner = win;
    }
    return true;
  }
  if (room.phase === PHASE.DAY_VOTE && dayVotesComplete(room)) {
    resolveDayVote(room);
    const win = checkWin(room);
    if (win) {
      room.phase = PHASE.GAME_OVER;
      room.winner = win;
    }
    return true;
  }
  if (room.phase === PHASE.DISCUSSION && allReady(room)) {
    advanceFromDiscussion(room);
    return true;
  }
  if (room.phase === PHASE.DAY_ANNOUNCE && allReady(room)) {
    advanceToDayVote(room);
    return true;
  }
  if (room.phase === PHASE.ROLE_REVEAL) {
    const eligible = room.players.filter(
      (p) => p.alive && p.connected !== false,
    );
    if (
      eligible.length > 0 &&
      eligible.every((p) => room.roleRevealSeen?.has(p.id))
    ) {
      room.phase = PHASE.DISCUSSION;
      room.roleRevealSeen = new Set();
      resetReady(room);
      return true;
    }
  }
  return false;
}
