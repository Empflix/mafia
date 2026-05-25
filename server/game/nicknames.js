const MAX_LEN = 24;
const SUFFIX_RE = /^(.+?)\s*\((\d+)\)$/;

/** Bazowa część pseudonimu bez „ (N)”. */
export function nicknameBase(name) {
  const trimmed = String(name || '').trim();
  const m = trimmed.match(SUFFIX_RE);
  return (m ? m[1] : trimmed).trim();
}

function playersForNickCheck(room, excludePlayerId) {
  return room.players.filter(
    (p) => p.connected !== false && (!excludePlayerId || p.id !== excludePlayerId)
  );
}

function buildNick(base, suffixNum) {
  const suffix = suffixNum == null ? '' : ` (${suffixNum})`;
  const maxBase = MAX_LEN - suffix.length;
  const trimmedBase = base.slice(0, Math.max(1, maxBase));
  return trimmedBase + suffix;
}

/**
 * Wolny pseudonim w pokoju: base, potem base (1), base (2), …
 */
export function resolveUniqueNickname(room, desiredNickname, excludePlayerId = null) {
  const base = nicknameBase(desiredNickname);
  if (!base) return '';

  const taken = new Set(
    playersForNickCheck(room, excludePlayerId).map((p) => p.nickname.toLowerCase())
  );

  const candidate = buildNick(base, null);
  if (!taken.has(candidate.toLowerCase())) return candidate;

  for (let i = 1; i < 1000; i++) {
    const withSuffix = buildNick(base, i);
    if (!taken.has(withSuffix.toLowerCase())) return withSuffix;
  }

  return buildNick(base, Date.now() % 10000);
}
