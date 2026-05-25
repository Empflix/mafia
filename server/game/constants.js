export const MIN_PLAYERS = 5;
export const MAX_PLAYERS = 30;

/** Udział mafii w puli graczy (20–25 %). */
export const MAFIA_SHARE_MIN = 0.2;
export const MAFIA_SHARE_MAX = 0.25;

/** Auto-przejście po poranku (wyniki nocy). */
export const DAY_ANNOUNCE_DURATION_MS = 5000;
/** Limit czasu na głosowanie dzienne. */
export const DAY_VOTE_DURATION_MS = 40000;

export const PHASE = {
  LOBBY: 'lobby',
  ROLE_REVEAL: 'role_reveal',
  DISCUSSION: 'discussion',
  NIGHT: 'night',
  DAY_ANNOUNCE: 'day_announce',
  DAY_VOTE: 'day_vote',
  GAME_OVER: 'game_over',
};

export const ROLE = {
  MAFIA: 'mafia',
  DETECTIVE: 'detective',
  MEDIC: 'medic',
  HARAKIRI: 'harakiri',
  CIVILIAN: 'civilian',
};

export const ROLE_LABELS = {
  [ROLE.MAFIA]: 'Mafia',
  [ROLE.DETECTIVE]: 'Detektyw',
  [ROLE.MEDIC]: 'Medyk',
  [ROLE.HARAKIRI]: 'Harakiri',
  [ROLE.CIVILIAN]: 'Obywatel',
};
