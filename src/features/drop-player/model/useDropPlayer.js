import { useState } from 'react';
import apiClient from '../../../api/apiClient';
import { readHttpFailure } from '../../../lib/httpFailure';
import { useSnackbar } from '../../../components/Snackbar/SnackbarProvider';
import { clearWeekMatchupsCache } from '../../../entities/matchup';

/**
 * drop-player feature (#1237, ADR 0019): drop with a confirmation dialog and
 * an Undo toast, restated from LineupScreen.jsx's own
 * `dropPlayer`/`undoDrop`/`confirmDrop`. Every outcome routes through the
 * app-wide Snackbar (`useSnackbar`) - the one live region ADR 0037 permits
 * on this page (AC6) - so Undo, a drop confirmation, and a failure all
 * surface the same way the swap result already does.
 *
 * `refresh` is called after a successful drop or undo so the page's own
 * lineup read (and roster-derived counts elsewhere on the page) reflect the
 * roster change; this feature owns no lineup state of its own. A drop the
 * server refuses with 404 (the Player already left the roster, #3319) also
 * calls `refresh`, once, so the stale row goes; no other failure does.
 *
 * The DELETE, and the undo's POST, clear the week's Matchups cache once they
 * have resolved, before `refresh` (#1881): a roster change moves Expected
 * final. Never on a failed request.
 *
 * `onLanded` fires once a drop or undo has landed, for reads the roster change
 * invalidates (the page hands it the advice re-read, #2267), mirroring
 * useLineupWrite's `onLanded` (#2262).
 */
export function useDropPlayer({ leagueId, refresh, onLanded }) {
  const notify = useSnackbar();
  const [dropCandidate, setDropCandidate] = useState(null);

  const undoDrop = async (entry) => {
    try {
      await apiClient.post(`/api/team/roster/${entry.playerId}/undo-drop`, { leagueId: Number(leagueId) });
      clearWeekMatchupsCache(leagueId);
      onLanded?.();
      await refresh?.();
    } catch (err) {
      notify(readHttpFailure(err).message || err.message, { severity: 'error' });
    }
  };

  const dropPlayer = async (entry) => {
    let deleted = false;
    try {
      await apiClient.delete(`/api/team/roster/${entry.playerId}?leagueId=${leagueId}`);
      deleted = true;
      clearWeekMatchupsCache(leagueId);
      onLanded?.();
      await refresh?.();
      notify(`Dropped ${entry.name}`, {
        severity: 'info',
        actionLabel: 'Undo',
        onAction: () => undoDrop(entry),
      });
    } catch (err) {
      const { message, status } = readHttpFailure(err);
      notify(message || err.message, { severity: 'error' });
      // #3319: a 404 on the DELETE means the row is already gone; re-read so it
      // leaves the screen. The re-read's own failure never replaces the refusal.
      if (!deleted && status === 404) {
        try {
          await refresh?.();
        } catch {
          // the refusal toast stands
        }
      }
    }
  };

  const confirmDrop = async () => {
    const entry = dropCandidate;
    setDropCandidate(null);
    if (entry) await dropPlayer(entry);
  };

  return {
    dropCandidate,
    requestDrop: setDropCandidate,
    closeDropConfirmation: () => setDropCandidate(null),
    confirmDrop,
  };
}

export default useDropPlayer;
