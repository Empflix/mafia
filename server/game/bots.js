import { v4 as uuid } from 'uuid';
import * as engine from './engine.js';
import { PHASE, ROLE, MAX_PLAYERS } from './constants.js';
import * as phaseTimers from './phaseTimers.js';
import { resolveUniqueNickname } from './nicknames.js';

const BOT_GENERIC = [
  'Hmm... kto to mafia?',
  'Coś tu śmierdzi.',
  'Nie ufam {name}.',
  'Co o tym sądzicie?',
  '{name} dziwnie cicho dziś.',
  'A może to {name}?',
  'Trzymajmy się razem.',
  'Spokojnie, pomyślmy logicznie.',
  'Mam złe przeczucia...',
  'Daję rękę za {name}, czysty.',
  'Hej {name}, kto według ciebie to mafia?',
  'Głosuję na {name}.',
  '{name} podejrzanie się zachowuje.',
  'Nie wiem komu wierzyć.',
  'Mafia jest sprytna...',
  'Mam swojego faworyta, ale poczekam.',
  'Patrzcie, kto najmniej się odzywa.',
  'Komuś tu zależy żeby zaciemnić sprawę.',
  'Kto miał ostatnio dobre argumenty? Może to gra mafii.',
];

const BOT_AFTER_NIGHT = [
  'Szkoda {dead}, mógł nam pomóc.',
  'Kto zabił {dead}?!',
  'Pomścijmy {dead}.',
  '{dead} nie zasłużył.',
  'Cisza dla {dead}. 🕯️',
  '{dead}... cholera, byliśmy tak blisko.',
  'No to po {dead}. Trzeba szukać dalej.',
  'Mafia uderza w słabe punkty — {dead} musiał coś wiedzieć.',
];

const BOT_AFTER_LYNCH = [
  'Mam nadzieję, że {dead} to była mafia.',
  'No to mamy {dead} z głowy.',
  'A jeśli {dead} był niewinny? 😬',
  'Pora przemyśleć następny głos.',
  'Jeden mniej. Idziemy dalej.',
];

const CHAT_COOLDOWN_MS = 4500;
const CHAT_CHANCE = 0.25;

function randPickArr(arr) {
  if (!arr.length) return null;
  return arr[Math.floor(Math.random() * arr.length)];
}

function pickChatText(room, bot) {
  const alive = room.players.filter((p) => p.alive && p.id !== bot.id);
  const candidates =
    bot.role === ROLE.MAFIA
      ? alive.filter((p) => p.role !== ROLE.MAFIA)
      : alive;
  const targetName = randPickArr(candidates)?.nickname || 'ktoś';

  const recentDeaths = [
    ...(room.lastNight?.deaths || []),
    ...(room.lastDay?.deaths || []),
  ];
  const dead = randPickArr(recentDeaths);

  let pool;
  if (dead && Math.random() < 0.45) {
    pool = room.lastDay?.deaths?.length ? BOT_AFTER_LYNCH : BOT_AFTER_NIGHT;
  } else {
    pool = BOT_GENERIC;
  }

  const tmpl = randPickArr(pool) || 'Hmm...';
  return tmpl
    .replace('{name}', targetName)
    .replace('{dead}', dead?.nickname || 'ktoś');
}

function pushBotChat(room, bot, text) {
  const msg = {
    id: uuid(),
    playerId: bot.id,
    nickname: bot.nickname,
    text: text.trim().slice(0, 200),
    at: Date.now(),
    phase: room.phase,
  };
  room.chat.push(msg);
  if (room.chat.length > 200) room.chat.shift();
}

function maybeBotChats(room) {
  const chatAllowed = [PHASE.DISCUSSION, PHASE.DAY_VOTE, PHASE.LOBBY].includes(
    room.phase
  );
  if (!chatAllowed) return false;

  let changed = false;
  const now = Date.now();
  for (const p of aliveBots(room)) {
    if (now - (p.lastChatAt || 0) < CHAT_COOLDOWN_MS) continue;
    if (Math.random() >= CHAT_CHANCE) continue;
    p.lastChatAt = now;
    const text = pickChatText(room, p);
    pushBotChat(room, p, text);
    changed = true;
  }
  return changed;
}

const BOT_NAMES = [
  'Anka',
  'Bolek',
  'Czarek',
  'Dorota',
  'Eryk',
  'Felicja',
  'Grzegorz',
  'Hania',
  'Igor',
  'Jola',
  'Krzysiek',
  'Lilka',
  'Mietek',
  'Natan',
  'Ola',
  'Piotrek',
];

function pickName(room) {
  const used = new Set(room.players.map((p) => p.nickname.toLowerCase()));
  const free = BOT_NAMES.filter((n) => !used.has(n.toLowerCase()));
  if (free.length) return free[Math.floor(Math.random() * free.length)];
  return `Bot-${Math.floor(Math.random() * 999)}`;
}

export function addBot(room) {
  if (room.phase !== PHASE.LOBBY) {
    return { error: 'Boty można dodać tylko w poczekalni.' };
  }
  if (room.players.filter((p) => p.connected !== false).length >= MAX_PLAYERS) {
    return { error: 'Pokój pełny.' };
  }
  const bot = {
    id: `bot-${uuid()}`,
    nickname: resolveUniqueNickname(room, pickName(room)),
    alive: true,
    role: null,
    connected: true,
    isBot: true,
  };
  room.players.push(bot);
  return { bot };
}

export function removeAllBots(room) {
  if (room.phase !== PHASE.LOBBY) {
    return { error: 'Boty można usunąć tylko w poczekalni.' };
  }
  const before = room.players.length;
  room.players = room.players.filter((p) => !p.isBot);
  return { removed: before - room.players.length };
}

export function hasBots(room) {
  return room.players.some((p) => p.isBot);
}

function randPick(arr) {
  if (!arr.length) return null;
  return arr[Math.floor(Math.random() * arr.length)];
}

function aliveBots(room) {
  return room.players.filter((p) => p.isBot && p.alive);
}

function aliveAll(room) {
  return room.players.filter((p) => p.alive);
}

// Probabilities tuned so a bot-only round resolves in 2–4 ticks (3–6 s)
const READY_CHANCE = 0.55;
const NIGHT_ACT_CHANCE = 0.55;
const VOTE_CHANCE = 0.5;

export function tickBots(room) {
  if (!hasBots(room)) return false;
  let changed = maybeBotChats(room);

  if (room.phase === PHASE.ROLE_REVEAL) {
    for (const p of aliveBots(room)) {
      if (room.roleRevealSeen?.has(p.id)) continue;
      if (Math.random() < READY_CHANCE) {
        engine.advanceFromRoleReveal(room, p.id);
        changed = true;
      }
    }
  } else if (room.phase === PHASE.DISCUSSION || room.phase === PHASE.DAY_ANNOUNCE) {
    for (const p of aliveBots(room)) {
      if (room.ready.has(p.id)) continue;
      if (Math.random() < READY_CHANCE) {
        engine.markReady(room, p.id);
        changed = true;
      }
    }
    if (engine.allReady(room)) {
      if (room.phase === PHASE.DISCUSSION) engine.advanceFromDiscussion(room);
      else {
        phaseTimers.clearPhaseTimer(room);
        engine.advanceToDayVote(room);
      }
      changed = true;
    }
  } else if (room.phase === PHASE.NIGHT) {
    for (const p of aliveBots(room)) {
      if (Math.random() >= NIGHT_ACT_CHANCE) continue;

      const alive = aliveAll(room);
      const others = alive.filter((x) => x.id !== p.id);

      if (p.role === ROLE.MAFIA && room.nightActions.mafia?.[p.id] === undefined) {
        const targets = others.filter((x) => x.role !== ROLE.MAFIA);
        const t = randPick(targets);
        if (t) {
          engine.submitNightAction(room, p.id, {
            type: 'mafia_vote',
            targetId: t.id,
          });
          changed = true;
        }
      } else if (p.role === ROLE.DETECTIVE && !room.nightActions.detective) {
        const t = randPick(others);
        if (t) {
          engine.submitNightAction(room, p.id, {
            type: 'detective_check',
            targetId: t.id,
          });
          changed = true;
        }
      } else if (p.role === ROLE.MEDIC && !room.nightActions.medic) {
        const t = randPick(alive);
        if (t) {
          engine.submitNightAction(room, p.id, {
            type: 'medic_save',
            targetId: t.id,
          });
          changed = true;
        }
      } else if (
        p.role === ROLE.HARAKIRI &&
        !room.nightActions.harakiri &&
        !room.nightActions.harakiriSkipped
      ) {
        if (Math.random() < 0.15 && others.length) {
          engine.submitNightAction(room, p.id, {
            type: 'harakiri',
            targetId: randPick(others).id,
          });
        } else {
          engine.markHarakiriSkipped(room, p.id);
        }
        changed = true;
      }
    }

    if (engine.nightActionsComplete(room)) {
      engine.resolveNight(room);
      const win = engine.checkWin(room);
      if (win) {
        room.phase = PHASE.GAME_OVER;
        room.winner = win;
      }
      changed = true;
    }
  } else if (room.phase === PHASE.DAY_VOTE) {
    for (const p of aliveBots(room)) {
      if (room.dayVotes[p.id]) continue;
      if (Math.random() < VOTE_CHANCE) {
        const others = aliveAll(room).filter((x) => x.id !== p.id);
        const t = randPick(others);
        if (t) {
          engine.submitDayVote(room, p.id, t.id);
          changed = true;
        }
      }
    }
    if (engine.dayVotesComplete(room)) {
      phaseTimers.clearPhaseTimer(room);
      engine.resolveDayVote(room);
      const win = engine.checkWin(room);
      if (win) {
        room.phase = PHASE.GAME_OVER;
        room.winner = win;
      }
      changed = true;
    }
  }

  return changed;
}
