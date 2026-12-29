import { useMemo } from 'react';
import { lineupModel } from './lineupModel';
import { buildLedgerSections } from './buildLedgerSections';
import { useLineupResource } from './useLineupResource';

/**
 * The Ledger sections for a lineup-shaped object (`entries`, `rosterSlots`,
 * `benchSlots`, `irSlots`), memoised on the lineup's identity; null for no
 * lineup. `useTeamLineup` calls it on the read it owns; the Lineup page calls it
 * on its own writable lineup (`useLineupResource`), which keeps that object
 * referentially stable between changes.
 *
 * @param {object|null} lineup
 */
export function useLedgerSections(lineup) {
  return useMemo(() => (lineup ? buildLedgerSections(lineup) : null), [lineup]);
}

/**
 * A team's weekly Lineup as a read model (ADR 0029: the thin hook on the
 * entity's index). It is the Lineup resource's read (`useLineupResource`, the one
 * cached copy of `GET /api/team/lineup` for a League and week, ADR 0004), mapped
 * through `lineupModel`, so a move saved on the Lineup page is what this read
 * shows, with no cache clear in between. No live feed, no socket.
 *
 * A null `week` is the current week: the read carries no `week` param and shares
 * the entry the Lineup page keeps for it (`lineupKey`). A null `leagueId` binds no
 * request, so the caller withholds it until the league is known.
 *
 * `sections` is the Ledger's Starters / IR / Bench rows for that lineup, built once
 * and memoised here (`useLedgerSections`), so no page or widget rebuilds them.
 * It is null exactly when `lineup` is.
 *
 * `lineup` is null while a read is in flight or after one failed, even when a
 * previous response is still held, so a surface never paints the lineup it held
 * before a save. The one exception is `persist` (ADR 0074): a mount that asks for
 * it sees the device copy as the lineup while the read is out, flagged
 * `fromDevice`, and `loading` is then false until there is no lineup to show.
 *
 * @param {number|string|null} leagueId
 * @param {number|string|null} week
 * @param {{ persist?: boolean }} [options]
 * @returns {{ lineup: object|null, sections: {starters: object[], ir: object[], bench: object[]}|null, loading: boolean, error: boolean, fromDevice: boolean }}
 */
export function useTeamLineup(leagueId, week, { persist } = {}) {
  const {
    body, loading, error, fromDevice,
  } = useLineupResource({ leagueId: leagueId ?? null, week: week ?? null, persist });
  const held = leagueId != null && (fromDevice || (!loading && !error)) ? body : null;

  const lineup = useMemo(() => (held ? lineupModel(held) : null), [held]);

  const sections = useLedgerSections(lineup);

  return {
    lineup, sections, loading: leagueId != null && loading && lineup == null, error: error != null, fromDevice,
  };
}

export default useTeamLineup;
