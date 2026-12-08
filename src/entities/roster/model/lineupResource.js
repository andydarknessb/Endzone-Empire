import apiClient from '../../../api/apiClient';
import { parseRosterSlots } from '../../../shared/lib';
import { readPendingLineupMutations } from '../../../lib/pendingLineupMutations';
import { invalidate, read, setResource } from '../../../lib/resourceCache';
import { lineupEntries } from './lineupModel';

// One copy per League and week (ADR 0004). A null week keys the current one, as the read without `week` does.
export const lineupKey = (leagueId, week) => ['team-lineup', leagueId, week];

// A week advance moves the current week under the null-week entry, which no key change re-reads: every mounted
// lineup of the League re-reads silently through its subscription.
export const invalidateLineups = (leagueId) => invalidate(['team-lineup', leagueId]);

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

// The moves a Lineup save has made and not yet settled, per League (#3189). They ride the cache, so a session drop
// (invalidate) clears them with the Lineup itself.
const pendingKey = (leagueId) => ['team-lineup-pending', leagueId];

/**
 * A move whose save is pending: its slots stay on top of any read that lands before the save settles. `on` is the
 * Lineup it was made on.
 */
export function holdPendingMoves(leagueId, slotMoves, on) {
  if (!on) return null;
  const token = { leagueId, slotMoves, on, intentId: null };
  const key = pendingKey(leagueId);
  setResource(key, [...(read(key)?.data ?? []), token]);
  return token;
}

/** The save landed or was refused: the server's answer stands from now on, so the move stops riding on reads. */
export function settlePendingMoves(token) {
  if (!token) return;
  const key = pendingKey(token.leagueId);
  setResource(key, (read(key)?.data ?? []).filter((p) => p !== token));
}

/** The save was queued offline under `intentId`: from now on the move holds only while that intent is in the queue. */
export function markQueuedMoves(token, intentId) {
  if (token) token.intentId = intentId;
}

/**
 * A body a read just landed with, with every pending move made on that Lineup applied on top. A queued move holds only
 * while its intent is still in the queue, so a replay in another tab ends it without a message (#3189).
 */
export function withPendingMoves(leagueId, body) {
  const queued = new Set(readPendingLineupMutations().map((intent) => intent.id));
  const live = (read(pendingKey(leagueId))?.data ?? []).filter((p) => p.intentId == null || queued.has(p.intentId));
  return live.reduce((b, p) => applySlotMoves(b, p.slotMoves, { on: p.on }), body);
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
