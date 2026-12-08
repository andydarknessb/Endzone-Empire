const pool = require('../modules/pool');

// The identity key every reader shares: normalized name, position and Team code.
// `t` qualifies the columns ('"players".') or leaves them bare ('').
const nameKey = (t = '') => `LOWER(REGEXP_REPLACE(TRIM(${t}"name"), '\\s+', ' ', 'g'))`;
const teamKey = (t = '') => `COALESCE(fn_normalize_nfl_team(${t}"nfl_team"), '')`;

/**
 * `Map<playerId, identityIds[]>` for every id in `playerIds`, under the SAME
 * partition `player.router.js`'s `player_identities` CTE uses (normalized
 * name + position + Team code): every `players` row a duplicate-source sync
 * could have produced for one real athlete. Every requested id is present in
 * the map even when it has no duplicate (falling back to itself). A plain
 * `players` row never carries `identity_ids` (that field only exists as the
 * CTE's window alias), so `availabilityForMany` and the own-roster Upgrade
 * check both resolve it here rather than reading a field that was never on
 * the row (formal review f1).
 *
 * The single-id case (the Decision card's own call, always N=1) runs the
 * exact scalar-`WHERE "id" = $1` query this function has always run - not
 * the `= ANY($1)` batch form - so `getPlayerCard`'s query shape and count are
 * unchanged (`server/test/playerCard.service.test.js`'s fakePool mocks match
 * on that literal SQL prefix, and its fixtures return `{ id }` rows with no
 * `requested_id` column, which only the single-id shape produces).
 * `client` runs the reads on the caller's connection, so a claim check or the
 * roster gate reads inside its own transaction (#3255).
 */
async function loadIdentityIdsFor(playerIds, client = pool) {
  const ids = [...new Set((playerIds || []).map(Number).filter(Number.isInteger))];
  const map = new Map();
  if (ids.length === 0) return map;

  if (ids.length === 1) {
    const [id] = ids;
    const result = await client.query(
      `WITH "target" AS (
         SELECT ${nameKey()} AS "name_key",
                "position",
                ${teamKey()} AS "team_key"
         FROM "players" WHERE "id" = $1
       )
       SELECT "players"."id" FROM "players", "target"
       WHERE ${nameKey('"players".')} = "target"."name_key"
         AND "players"."position" = "target"."position"
         AND ${teamKey('"players".')} = "target"."team_key"`,
      [id]
    );
    const found = result.rows.map((r) => r.id);
    map.set(id, found.length > 0 ? found : [id]);
    return map;
  }

  const result = await client.query(
    `WITH "target" AS (
       SELECT "id" AS "requested_id",
              ${nameKey()} AS "name_key",
              "position",
              ${teamKey()} AS "team_key"
       FROM "players" WHERE "id" = ANY($1::int[])
     )
     SELECT "target"."requested_id" AS "requested_id", "players"."id" AS "identity_id"
     FROM "target"
     JOIN "players"
       ON ${nameKey('"players".')} = "target"."name_key"
      AND "players"."position" = "target"."position"
      AND ${teamKey('"players".')} = "target"."team_key"`,
    [ids]
  );
  for (const row of result.rows) {
    if (!map.has(row.requested_id)) map.set(row.requested_id, []);
    map.get(row.requested_id).push(row.identity_id);
  }
  for (const id of ids) {
    if (!map.has(id) || map.get(id).length === 0) map.set(id, [id]);
  }
  return map;
}

/** Single-id convenience wrapper over `loadIdentityIdsFor` - always the
 * one-query scalar form above. */
async function loadIdentityIds(playerId) {
  const map = await loadIdentityIdsFor([playerId]);
  return map.get(playerId) || [playerId];
}

/**
 * The id of another `players` row in `playerId`'s identity set that is on a roster
 * in `leagueId`, or null (#3203). Runs on the caller's transaction client, so the
 * write that checks it sees the roster it is about to change.
 */
async function rosteredTwinId(client, { leagueId, playerId }) {
  const result = await client.query(
    `WITH "roster_identity" AS (
       SELECT ${nameKey()} AS "name_key", "position", ${teamKey()} AS "team_key"
       FROM "players" WHERE "id" = $2
     )
     SELECT "players"."id" AS "twin_id"
     FROM "team_players"
     JOIN "players" ON "players"."id" = "team_players"."player_id", "roster_identity"
     WHERE "team_players"."league_id" = $1
       AND "players"."id" <> $2
       AND ${nameKey('"players".')} = "roster_identity"."name_key"
       AND "players"."position" = "roster_identity"."position"
       AND ${teamKey('"players".')} = "roster_identity"."team_key"
     LIMIT 1`,
    [leagueId, playerId]
  );
  return result.rows[0] ? result.rows[0].twin_id : null;
}

/**
 * Autopick's twin exclusion (#3212), built on the same name and Team-code keys
 * `rosteredTwinId` matches (position is compared the same way in both). `cte` is one WITH entry (`$1` =
 * the League id) that reads the League's rostered identities once per statement;
 * `notRosteredTwin` is the predicate for a candidate row aliased "players", false when
 * that row's identity set is on a roster in the League.
 */
const rosteredTwinSql = {
  cte: `"rostered_identity" AS (
    SELECT ${nameKey('"rostered".')} AS "name_key", "rostered"."position", ${teamKey('"rostered".')} AS "team_key"
    FROM "players" "rostered"
    JOIN "team_players" ON "team_players"."player_id" = "rostered"."id"
    WHERE "team_players"."league_id" = $1
  )`,
  notRosteredTwin: `NOT EXISTS (
    SELECT 1 FROM "rostered_identity"
    WHERE "rostered_identity"."name_key" = ${nameKey('"players".')}
      AND "rostered_identity"."position" = "players"."position"
      AND "rostered_identity"."team_key" = ${teamKey('"players".')}
  )`,
};

module.exports = { loadIdentityIdsFor, loadIdentityIds, rosteredTwinId, rosteredTwinSql };
