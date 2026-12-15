/**
 * Partial index for the pending Waiver claim probes (#3306).
 *
 * The Players page's Free agents and Waivers filters ask, for every Player row,
 * whether the League holds a pending Waiver claim on him, and availabilityFor
 * asks the same for a page of Players. The table's one index, (league_id,
 * status), hands each probe every pending claim in the League, so the filter's
 * cost grew with them. Measured 2026-12-15 on a local Postgres 17 with 3,750
 * Players, the Free agents page read took 37 ms at 17 pending claims in the
 * League (production's peak so far), 46 ms at 60 and 72 ms at 200. With this
 * index the filter probes it once per Player and the read takes 34 ms at all
 * three.
 *
 * Plain CREATE INDEX inside knex's migration transaction: waiver_claims held 164
 * rows on 2026-12-15, so the build's lock on writers is over in milliseconds.
 *
 * Carve-out: this ships through a release and is never applied by hand against
 * the shared database.
 */

const TABLE = 'waiver_claims';
const INDEX = 'waiver_claims_league_player_pending';

exports.up = async function (knex) {
  await knex.raw(
    `CREATE INDEX "${INDEX}"
     ON "${TABLE}" ("league_id", "player_id")
     WHERE "status" = 'pending'`
  );
};

exports.down = async function (knex) {
  await knex.raw(`DROP INDEX IF EXISTS "${INDEX}"`);
};
