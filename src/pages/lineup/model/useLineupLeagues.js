import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { useResource } from '../../../hooks/useResource';
import { isPickemOnly } from '../../../shared/lib';

const FIRST_LEAGUE_KEY = 'endzone_lineup_league';

// Only a positive integer names a league to read: `Infinity`, `-5`, `1.5` and `abc` are not one.
const leagueIdOf = (value) => {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : null;
};

// Keyed by account, so one manager on a shared browser never reads another's remembered league.
const storageKeyFor = (userId) => `${FIRST_LEAGUE_KEY}:${userId}`;

function rememberedLeagueId(userId) {
  if (userId == null) return null;
  try {
    return window.localStorage.getItem(storageKeyFor(userId));
  } catch {
    return null;
  }
}

/**
 * The Lineup page's league inventory and selection (#1237, restated from
 * TeamLineup.jsx): the route (`/team`) carries no leagueId of its own, so a
 * manager in more than one fantasy league needs a picker, defaulted to the
 * league named in `?leagueId=` or the first one. Every other query param
 * (the Bench what-if swap, `?swapOut=&swapIn=`) rides through unmolested.
 *
 * `readLeagueId` lets the page start its league and lineup reads beside the
 * inventory read instead of after it: while the inventory loads it is the
 * league the URL names, or the one a bare `/team` resolved to last time
 * (remembered per account on this device), and once the inventory lands it is
 * `selectedLeagueId`, which confirms or corrects it. Only reads take it (the
 * league, the lineup and the live game states the lineup names); every write,
 * the scores socket, advice and matchups wait for `selectedLeagueId`.
 *
 * On a refresh the inventory is its device copy until the response lands (ADR
 * 0074): `fromDevice` says so, and the page holds every control that writes
 * until it has answered.
 */
export function useLineupLeagues() {
  const userId = useSelector((store) => store.user.id);
  const [searchParams, setSearchParams] = useSearchParams();
  const [rememberedId] = useState(() => rememberedLeagueId(userId));
  const { data, loading, error, refetch, fromDevice } = useResource(['leagues'], '/api/league', { persist: true });
  // A device copy or a response is the inventory on screen. A list this mount has not heard back for is the shared
  // store's, from an earlier mount, and it waits for this mount's answer, as a fresh mount always did.
  const answered = useRef(false);
  if (fromDevice || !loading) answered.current = true;
  const inventory = answered.current ? data : null;
  const leagues = useMemo(() => (Array.isArray(inventory) ? inventory : []).filter((l) => !isPickemOnly(l)), [inventory]);

  // The remembered league is the one a response named, so a device copy painting rewrites nothing.
  useEffect(() => {
    if (fromDevice || inventory == null || userId == null) return;
    try {
      if (leagues.length > 0) window.localStorage.setItem(storageKeyFor(userId), String(leagues[0].id));
      else window.localStorage.removeItem(storageKeyFor(userId));
    } catch { /* storage blocked: the next visit reads the inventory first */ }
  }, [fromDevice, inventory, leagues, userId]);

  // A landed inventory names the league the URL carries when the URL names none of its own.
  useEffect(() => {
    if (fromDevice || inventory == null || leagues.length === 0) return;
    const requestedId = Number(searchParams.get('leagueId'));
    const selected = leagues.find((l) => l.id === requestedId) || leagues[0];
    if (String(selected.id) !== searchParams.get('leagueId')) {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.set('leagueId', String(selected.id));
          return next;
        },
        { replace: true }
      );
    }
    // Once for each inventory that lands: the league the URL names after that is the manager's own choice.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fromDevice, inventory, leagues]);

  const selectedLeagueId = (() => {
    const requestedId = Number(searchParams.get('leagueId'));
    if (leagues.some((l) => l.id === requestedId)) return requestedId;
    return leagues[0]?.id ?? null;
  })();
  const readLeagueId = selectedLeagueId ?? (loading ? leagueIdOf(searchParams.get('leagueId')) || leagueIdOf(rememberedId) : null);

  const setSelectedLeagueId = (leagueId) => {
    // The whole query is replaced, deliberately: a Bench what-if swap names
    // players on the league it was found in, so it does not follow the
    // manager to a different one (TeamLineup.jsx's own rule).
    setSearchParams({ leagueId: String(leagueId) }, { replace: true });
  };

  return { leagues, selectedLeagueId, readLeagueId, setSelectedLeagueId, loading, error, refetch, fromDevice };
}

export default useLineupLeagues;
