/** Zgodne z server/game/engine.js — podgląd składu w lobby. */

function baseMafiaCount(playerCount) {
  const lo = Math.max(1, Math.ceil(playerCount * 0.2));
  const hi = Math.max(1, Math.floor(playerCount * 0.25));
  const target = Math.round(playerCount * 0.225);
  if (lo <= hi) return Math.min(hi, Math.max(lo, target));

  const targetShare = 0.225;
  const candidates = [...new Set([lo, hi, target])].filter((m) => m >= 1 && m < playerCount);
  return candidates.reduce((best, m) =>
    Math.abs(m / playerCount - targetShare) < Math.abs(best / playerCount - targetShare) ? m : best
  );
}

export function mafiaCount(playerCount) {
  if (playerCount < 1) return 0;
  let m = baseMafiaCount(playerCount);
  if (m / playerCount < 0.2) m += 1;
  return m;
}

export function roleSetupSummary(playerCount, minPlayers = 5) {
  if (playerCount < minPlayers) {
    return `Potrzeba minimum ${minPlayers} graczy.`;
  }
  const m = mafiaCount(playerCount);
  const extras = ['detektyw', 'medyk'];
  if (playerCount > 6) extras.push('harakiri');
  const civ = playerCount - m - extras.length;
  const pct = Math.round((m / playerCount) * 1000) / 10;
  return `${m}× mafia (~${pct}%), ${extras.join(', ')}, ${civ}× obywatel`;
}
