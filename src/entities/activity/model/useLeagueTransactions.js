import { useResource } from '../../../hooks/useResource';
import { activitiesFromResponse } from './activityModel';

/**
 * A league's Activity feed as read models (ADR 0029: the thin hook on the
 * entity's index), over the resource cache (`useResource`, ADR 0004): one GET of
 * `GET /api/league/:id/transactions`, mapped through `activityFromRow` and
 * sliced to `limit` client-side. It shares its key and body with the Transaction
 * log page (`['league-transactions', id]`), so each URL keeps one copy.
 *
 * A null `leagueId` binds no URL (`useResource`'s null key): `status` stays
 * 'loading' and `rows` is empty, so a page mounted before its league resolves
 * never renders another league's feed mid-navigation.
 *
 * `persist` (ADR 0074) keeps the feed on the device: a mount that asks for it sees
 * the copy as the feed while the request is out, and a persisted read is 'loading'
 * only while it has no data. Without it a mount sees no copy, as before.
 *
 * `status` ignores the failing response's status deliberately: every failure
 * degrades this feed the same way (empty, not a page-breaking error), so the
 * field is not carried here. An error always wins over data.
 *
 * @param {number|string|null} leagueId
 * @param {{ limit?: number, persist?: boolean }} [options]
 * @returns {{ status: 'loading'|'ready'|'error', rows: object[] }}
 */
export function useLeagueTransactions(leagueId, { limit, persist } = {}) {
  const { data, loading, error } = useResource(
    leagueId != null ? ['league-transactions', leagueId] : null,
    `/api/league/${leagueId}/transactions`,
    { persist }
  );
  const waiting = leagueId == null || (loading && !(persist && data != null));
  const status = error ? 'error' : waiting ? 'loading' : 'ready';
  return { status, rows: status === 'ready' ? activitiesFromResponse(data, { limit }) : [] };
}

export default useLeagueTransactions;
