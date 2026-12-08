/**
 * The live score delta rule (#3185): one `scores:updated` event read into the
 * plays it carries, and the per-player points they add. Moved here from
 * `entities/matchup/model/play.js` so the Roster entity can apply the same
 * delta to the Lineup it owns; an entity may not import another entity, and
 * `shared/lib` is the bottom of the island. `play.js` re-exports both.
 *
 * The wire fields (`server/services/scoring.service.js`'s `plays` array):
 * `playerId`, `name`, `position`, `nflTeam`, `opponent`, `type`,
 * `isTouchdown`, `pointsDelta`. `isTouchdown` and `pointsDelta` are
 * normalised - a real boolean and a real number.
 */
function normalizeIsTouchdown(value) {
  return !(value === false || value === 'false');
}

/**
 * The plays off one `scores:updated` event, as modelled Play objects. A
 * missing event or an event with no `plays` field reads as no plays; a null
 * entry in the wire array is dropped rather than modelled.
 *
 * @param {object} event  a `scores:updated` event (or any object carrying a
 *   `plays` array in the wire shape above)
 * @returns {object[]} modelled Play objects
 */
export function playsFromScoreEvent(event) {
  const raw = (event && event.plays) || [];
  return raw.filter(Boolean).map((p) => ({
    playerId: p.playerId ?? null,
    name: p.name ?? null,
    position: p.position ?? null,
    nflTeam: p.nflTeam ?? null,
    opponent: p.opponent ?? null,
    type: p.type ?? null,
    isTouchdown: normalizeIsTouchdown(p.isTouchdown),
    pointsDelta: Number(p.pointsDelta) || 0,
  }));
}

/**
 * The live delta rule: a `scores:updated` event as a map from player id to the
 * summed points delta of that player's plays (a player can carry several plays
 * in one event, each an incremental share, so they sum rather than dedupe). The
 * week guard lives here: an event stamped for a week other than the one on
 * screen, or with no week at all, yields an empty map, so a settled week never
 * moves while a later week's games are live (#1546). A play with no player id
 * contributes nothing.
 *
 * @param {object} event  a `scores:updated` event
 * @param {number|null|undefined} weekOnScreen
 * @returns {Map<number|string, number>} player id -> summed points delta
 */
export function deltasFor(event, weekOnScreen) {
  const deltas = new Map();
  if (event?.week == null || event.week !== weekOnScreen) return deltas;
  for (const p of playsFromScoreEvent(event)) {
    if (p.playerId == null) continue;
    deltas.set(p.playerId, (deltas.get(p.playerId) || 0) + p.pointsDelta);
  }
  return deltas;
}
