// The CHAMPION moment's viewing record (spec #3417, ticket 4/4): one browser-storage key per League and season. Storage
// can throw (a private window, blocked site data). A read that throws counts as not seen, so the moment plays, and a
// write that throws is dropped, so the page still renders.

export function championKey(leagueId, season) {
  return `endzone:bracket-champion:league-${leagueId}:season-${season}`;
}

export function hasSeenChampion(leagueId, season) {
  try {
    return window.localStorage.getItem(championKey(leagueId, season)) != null;
  } catch {
    return false;
  }
}

export function recordChampionSeen(leagueId, season) {
  try {
    window.localStorage.setItem(championKey(leagueId, season), '1');
  } catch {
    // Storage is blocked: the moment plays again on the next visit.
  }
}
