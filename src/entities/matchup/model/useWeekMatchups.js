import { useEffect, useMemo } from 'react';
import { useResource } from '../../../hooks/useResource';
import { invalidate, patchResource, read, serializeKey } from '../../../lib/resourceCache';
import { subscribeToScoreFeed } from '../../../shared/lib';
import { listRowWithScoreEntry, matchupFromListRow } from './matchupModel';

const TTL_MS = 30000;

/**
 * Drops the cached week Matchups for one league (every week), or for every
 * league when called with no id, and reloads the mounts already reading them
 * (#1881). The list carries each Matchup's Expected final, which the server
 * recomputes from the live lineup rows on every request, so a write that
 * changes the lineup or the roster (a saved move, an applied advice plan, a
 * drop or an undo) leaves the cached figure stale for the rest of the 30 s TTL
 * until this runs. The lineup-write and drop-player features call it when such
 * a write lands (ADR 0031). The reload is stale-while-revalidate: a mounted Lineup page keeps
 * its current figure on screen until the new response arrives.
 */
export function clearWeekMatchupsCache(leagueId) {
  invalidate(leagueId == null ? ['league-matchups'] : ['league-matchups', leagueId]);
}

// One score feed per League, however many mounts read its weeks: the first mount opens it and the
// last to unmount closes it. An event writes its entries into the cached rows of its week (every
// mount on that week sees them); a reconnect's resync reloads the League's weeks.
const feeds = new Map();

function retainFeed(leagueId) {
  const id = String(leagueId);
  const feed = feeds.get(id);
  if (feed) {
    feed.count += 1;
    return;
  }
  const unsubscribe = subscribeToScoreFeed(leagueId, {
    onScores: (event) => {
      const scored = Array.isArray(event?.scored) ? event.scored : [];
      // Absolute figures: an event queued during a load is harmless over the response that already has it.
      patchResource(['league-matchups', leagueId, event?.week], (rows) => (
        Array.isArray(rows)
          ? rows.map((row) => scored.reduce((next, entry) => listRowWithScoreEntry(next, entry), row))
          : rows
      ), { queue: true });
    },
    resync: () => clearWeekMatchupsCache(leagueId),
  });
  feeds.set(id, { count: 1, unsubscribe });
}

function releaseFeed(leagueId) {
  const id = String(leagueId);
  const feed = feeds.get(id);
  feed.count -= 1;
  if (feed.count > 0) return;
  feeds.delete(id);
  feed.unsubscribe();
}

/**
 * One league week's Matchups as read models (#1872, ADR 0004 / ADR 0029): the
 * shared, cached read of the league's matchups list for one week, which is on the
 * ADR 0059 read list and is read by more than one mount on the
 * Lineup page (the page itself, the team-summary-strip and the matchup-preview),
 * so it goes through `useResource` and the store dedupes them into one request.
 * `useResource` is plumbing with no domain meaning, reached below the island the
 * way `useLeagueMatchups` reaches `src/api/apiClient` (ADR 0029).
 *
 * Keyed by league and week, so a surface on a different week (the page reads the
 * viewed week, both widgets read the league's current week) keeps reading the
 * week it always did, and they coincide on one request only when the weeks do.
 * A 30 s TTL (the same as `useStandings`, the other score-bearing list): the
 * store dedupes only a request in flight, so without it a mount arriving after
 * the first read settled (the page waits on the lineup's week, the widgets do
 * not) would fetch the same URL again. Live scores still move inside the TTL
 * because the League's score feed (retainFeed) writes each `scores:updated` event into
 * the cached week, which never polls on its own.
 *
 * A null `leagueId` or `week` never fetches (the same null-URL contract the plain
 * reads it replaces relied on), and `enabled: false` is the same for a caller
 * that has a reason not to read (best ball shows no card). Returns
 * `{ matchups, loading, error, refetch, readAt, hasData }`: `readAt` is when the response last completed (epoch ms,
 * null before the first), so a stamp reads the data's age, never the time a cached mount arrived. `hasData` is true once
 * the week's rows are on screen, from a device copy or the network. `persist` keeps the week as a device copy (ADR 0074).
 * `matchups` is the rows already read through
 * `matchupFromListRow` (empty until loaded), `loading` is true from mount until
 * the read settles, `error` is set when it failed. `useLeagueMatchups` reads the
 * unscoped list and is a different read.
 */
export function useWeekMatchups(leagueId, week, { enabled = true, persist } = {}) {
  const active = enabled && leagueId != null && week != null;
  useEffect(() => {
    if (!active) return undefined;
    retainFeed(leagueId);
    return () => releaseFeed(leagueId);
  }, [active, leagueId]);
  // persist: the caller paints the week from the device on a refresh (ADR 0074). A caller that omits it sees no copy.
  const { data, loading, error, refetch, fromDevice } = useResource(
    active ? ['league-matchups', leagueId, week] : null,
    active ? `/api/league/${leagueId}/matchups?week=${week}` : null,
    { ttl: TTL_MS, persist }
  );
  const matchups = useMemo(
    () => (Array.isArray(data) ? data.map(matchupFromListRow) : []),
    [data]
  );
  // The store stamps `fetchedAt` when a response lands, before this mount's `data` updates.
  const readAt = useMemo(
    () => (data && active ? read(serializeKey(['league-matchups', leagueId, week]))?.fetchedAt ?? null : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data]
  );
  // hasData: the week's rows are on screen, from a device copy or the network. An empty week has data too.
  // fromDevice: the rows on screen are the device copy, not an answer (ADR 0074): a figure from it is not compared with the answer.
  return {
    matchups, loading: active && loading, error, refetch, readAt, hasData: data != null, fromDevice,
  };
}

export default useWeekMatchups;
