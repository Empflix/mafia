import { PHASE, DAY_ANNOUNCE_DURATION_MS, DAY_VOTE_DURATION_MS } from './constants.js';

/** room.code -> timeout id */
const timers = new Map();

export function clearPhaseTimer(room) {
  const id = timers.get(room.code);
  if (id) clearTimeout(id);
  timers.delete(room.code);
  room.phaseEndsAt = null;
  room.phaseTimerPhase = null;
}

/**
 * Uruchamia timer fazy tylko przy wejściu w fazę — kolejne emitRoomUpdate go nie resetują.
 */
export function syncPhaseTimer(room, handlers) {
  let durationMs = null;
  if (room.phase === PHASE.DAY_ANNOUNCE) durationMs = DAY_ANNOUNCE_DURATION_MS;
  else if (room.phase === PHASE.DAY_VOTE) durationMs = DAY_VOTE_DURATION_MS;

  if (!durationMs) {
    clearPhaseTimer(room);
    return;
  }

  if (timers.has(room.code) && room.phaseTimerPhase === room.phase) {
    return;
  }

  clearPhaseTimer(room);

  const code = room.code;
  const phaseAtArm = room.phase;
  room.phaseTimerPhase = phaseAtArm;
  room.phaseEndsAt = Date.now() + durationMs;

  const timeoutId = setTimeout(() => {
    timers.delete(code);
    room.phaseEndsAt = null;
    room.phaseTimerPhase = null;
    const current = handlers.getRoom?.(code);
    if (!current || current.phase !== phaseAtArm) return;

    if (phaseAtArm === PHASE.DAY_ANNOUNCE) handlers.onDayAnnounceEnd(current);
    else if (phaseAtArm === PHASE.DAY_VOTE) handlers.onDayVoteEnd(current);
  }, durationMs);

  timers.set(code, timeoutId);
}
