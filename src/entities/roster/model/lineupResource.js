import apiClient from '../../../api/apiClient';
import { parseRosterSlots } from '../../../shared/lib';
import { lineupEntries } from './lineupModel';

// One copy per League and week (ADR 0004). A null week keys the current one, as the read without `week` does.
export const lineupKey = (leagueId, week) => ['team-lineup', leagueId, week];

export function fetchLineupBody(leagueId, week) {
  const weekParam = week != null ? `&week=${week}` : '';
  return apiClient.get(`/api/team/lineup?leagueId=${leagueId}${weekParam}`).then((res) => res.data);
}

/** The Lineup as the Ledger reads it. Built once per wire body, so its identity holds between changes (#2146). */
export function toLineupView(body) {
  const rosterSlots = parseRosterSlots(body.rosterSlots);
  return {
    week: body.week ?? null,
    season: body.season ?? null,
    teamId: body.teamId ?? null,
    currentWeek: body.currentWeek ?? null,
    rosterSlots,
    benchSlots: body.benchSlots ?? null,
    irSlots: body.irSlots ?? null,
    entries: rosterSlots.length > 0 ? lineupEntries(body.entries, { roster_slots: rosterSlots }) : [],
  };
}

/**
 * The optimistic slot patch a move makes, and its rollback. `owned` (a rollback) resets only the players whose
 * slot still holds what the failed run wrote. `on` is the Lineup the move was made on: a body for another
 * week or team is returned unchanged.
 */
export function applySlotMoves(body, slotMoves, { owned, on } = {}) {
  if (!body || (on && (body.week !== on.week || body.teamId !== on.teamId))) return body;
  const slotByPlayer = new Map(slotMoves.map((m) => [m.playerId, m.slot]));
  const ownedSlot = owned && new Map(owned.map((m) => [m.playerId, m.slot]));
  const resets = (e) => slotByPlayer.has(e.id) && (!ownedSlot || ownedSlot.get(e.id) === e.slot);
  return { ...body, entries: body.entries.map((e) => (resets(e) ? { ...e, slot: slotByPlayer.get(e.id) } : e)) };
}

/** A live delta on the wire entries' `actualPoints`, summed the way the Ledger always showed it. */
export function applyLiveDeltas(body, deltaById) {
  let touched = false;
  const entries = body.entries.map((e) => {
    const delta = deltaById.get(e.id);
    if (!delta) return e;
    touched = true;
    return { ...e, actualPoints: Math.round(((Number(e.actualPoints) || 0) + delta) * 100) / 100 };
  });
  return touched ? { ...body, entries } : body;
}
