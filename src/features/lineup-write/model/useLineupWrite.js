import { useRef } from 'react';
import useResilientLineupMutation from '../../../hooks/useResilientLineupMutation';
import { useSnackbar } from '../../../components/Snackbar/SnackbarProvider';
import { readHttpFailure } from '../../../lib/httpFailure';
import { clearWeekMatchupsCache } from '../../../entities/matchup';
import { markQueuedMoves, settlePendingMoves } from '../../../entities/roster';
import { describeOutcome } from './describeOutcome';

const CORRECT_WEEK = /\/correct-week$/;

// A queued save's pending move, by the queued intent's id (#3189). The replay's answer settles it. Module state, so it
// outlives a remount of the page that queued the save.
const queuedMoves = new Map();
const settleQueued = (intent) => {
  settlePendingMoves(queuedMoves.get(intent?.id));
  queuedMoves.delete(intent?.id);
};

/**
 * The one Lineup write (spec #2042, #1881, #1964, #1969). The Lineup page calls
 * this once and hands `submit` to `useSwapPlayers`, the Start/sit card's Apply,
 * the Bench what-if and the Decision card, which only build move plans. It owns
 * the optimistic patch, the owned-slot rollback, Undo, the toast copy
 * (`describeOutcome`), Matchups cache invalidation, and the one offline-replay
 * subscriber, so a replayed save toasts once.
 *
 * `submit(moves)` takes the write endpoint's `[{ playerId, slot }]`; callers pass
 * `moves` only (the other two arguments belong to Undo). Every patch,
 * rollback included, is the Roster resource's `applyMoves` (#3185): it sets only
 * the moved ids' slots on the resource's copy of the Lineup, and only while that
 * copy is still the lineup the move was made on, so a live score tick, a silent
 * refetch or a navigation mid-request is never undone.
 * A rollback also leaves any id that no longer holds the slot this run set. An
 * Undo re-runs the move with each moved player back at the slot the pre-move
 * Lineup held; it is itself a plain write with no Undo of its own, and a refusal
 * rolls back the moved slots and shows the server's message. An Undo restores
 * slots only: a Called shot the forward save voided, or a cleared IR override,
 * is not restored.
 *
 * A save that lands clears the week's Matchups cache (it changes Expected final,
 * which the cache carries for 30 s); so does a replayed one. `useLineupWrite`
 * also calls the optional `onLanded()` at those same two points (never for a
 * refused or rolled-back write), so the page can re-read what a landed save
 * made stale, the Start/sit advice (#2262). A replayed
 * `/correct-week` intent shares the queue and says "Week corrected". A replayed
 * lineup save says what its answer disclosed, with no Undo. A queued save the
 * server refuses on replay calls `onRejected()` so the page can drop the optimistic lineup. `onDeviceCopy` (ADR 0074)
 * holds every save while the Lineup on screen is a device copy: no request is sent and no move is made.
 */
export function useLineupWrite({ leagueId, lineup, applyMoves, onLanded, onRejected, onDeviceCopy }) {
  const notify = useSnackbar();
  // The Undo toast keeps the `submit` of the render that saved, so the hold is read from a ref that each render updates (ADR 0074).
  const holdRef = useRef(onDeviceCopy);
  holdRef.current = onDeviceCopy;
  const { saveLineup } = useResilientLineupMutation({
    onReplaySuccess: (detail) => {
      settleQueued(detail?.intent);
      clearWeekMatchupsCache(leagueId);
      onLanded?.();
      if (CORRECT_WEEK.test(detail?.intent?.endpoint ?? '')) {
        notify('Week corrected', { severity: 'success' });
        return;
      }
      const { message, severity } = describeOutcome(detail?.data);
      notify(message, { severity });
    },
    // A queued save the server permanently refused: the "saved offline" toast is no longer true.
    onReplayRejected: ({ intent, status, data }) => {
      settleQueued(intent);
      const { message } = readHttpFailure({ response: { status, data } });
      notify(message ? `Offline lineup change not saved: ${message}` : 'A lineup change saved offline was refused', {
        severity: 'error',
      });
      onRejected?.();
    },
  });

  // `undoOf` is set only by an Undo's own run: the moves it reverses.
  // `shotVoided` (Undo runs only): the save being undone voided a called shot.
  const submit = async (moves, undoOf, shotVoided) => {
    // Nothing is saved over a device copy (ADR 0074). An Undo left on screen from before the refresh waits here too.
    if (holdRef.current) return;
    const snapshot = lineup;
    const inverse = moves
      .map((m) => ({ playerId: m.playerId, slot: snapshot?.entries?.find((e) => e.playerId === m.playerId)?.slot }))
      .filter((m) => m.slot != null);
    // A rollback passes `owned`: the moves this run wrote, so only ids still holding that slot reset and a newer write survives.
    // The move stays pending until its save settles, so a read that lands meanwhile keeps it (#3189).
    const pending = applyMoves(moves, { on: snapshot });
    let result;
    try {
      result = await saveLineup({ leagueId: Number(leagueId), week: snapshot?.week, moves });
    } catch (err) {
      settlePendingMoves(pending);
      // shortcut: a refused write rolls back to the slot its own snapshot held, so when another write on the same player landed first the readers keep the pre-landing slot until the next read, upgrade by rolling back to the last server-confirmed slot
      applyMoves(undoOf ?? inverse, { owned: moves, on: snapshot });
      notify(readHttpFailure(err).message || "Couldn't save your lineup. Try again.", { severity: 'error' });
      return;
    }
    // A queued save settles when its replay answers (settleQueued). Outside the try: once the save has landed, a throw
    // here must not roll it back or toast a failure.
    if (result.queued) {
      queuedMoves.set(result.intent.id, pending);
      markQueuedMoves(pending, result.intent.id);
    } else {
      settlePendingMoves(pending);
      clearWeekMatchupsCache(leagueId);
      onLanded?.();
    }
    const body = result.response?.data;
    const { message, severity, undo } = describeOutcome(body, {
      isUndo: Boolean(undoOf),
      shotVoided,
      queued: result.queued,
    });
    const voided = (body?.irreversible ?? []).includes('called_shot');
    notify(message, {
      severity,
      ...(undo && inverse.length > 0 && { actionLabel: 'Undo', onAction: () => submit(inverse, moves, voided) }),
    });
  };

  return { submit };
}

export default useLineupWrite;
