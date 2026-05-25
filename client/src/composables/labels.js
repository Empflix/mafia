export const PHASE_LABELS = {
  lobby: 'Poczekalnia',
  role_reveal: 'Twoja rola',
  discussion: 'Rozmowa',
  night: 'Noc',
  day_announce: 'Poranek',
  day_vote: 'Głosowanie',
  game_over: 'Koniec gry',
};

export const PHASE_HINTS = {
  lobby: 'Czekamy na graczy. Host może rozpocząć grę (min. 5 osób).',
  role_reveal: 'Zapamiętaj swoją rolę i potwierdź, gdy będziesz gotowy.',
  discussion: 'Dyskutujcie na czacie. Gdy wszyscy będą gotowi — następuje noc.',
  night: 'Wykonaj swoją akcję nocną w ciszy.',
  day_announce: 'Wyniki nocy — za 5 s przejście do głosowania (można przyspieszyć).',
  day_vote: 'Masz 40 s na głos. Potem liczą się oddane głosy.',
  game_over: 'Gra zakończona.',
};

export const ROLE_ICONS = {
  mafia: '🔫',
  detective: '🔍',
  medic: '💊',
  harakiri: '⚔️',
  civilian: '🕴️',
};

export const ROLE_LABELS = {
  mafia: 'Mafia',
  detective: 'Detektyw',
  medic: 'Medyk',
  harakiri: 'Harakiri',
  civilian: 'Obywatel',
};

export const ROLE_DESCRIPTIONS = {
  mafia: 'Eliminujcie obywateli nocą. Znacie swoich wspólników.',
  detective: 'Sprawdzajcie jedną osobę każdej nocy — dowiecie się, czy to mafia.',
  medic: 'Ratuje jedną osobę przed zabójstwem mafii każdej nocy.',
  harakiri: 'Raz w grze możecie się poświęcić i zabrać ze sobą wybraną osobę.',
  civilian: 'Odsłońcie mafię głosowaniem w dzień. Przeżyjcie do końca.',
};
