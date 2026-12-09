/**
 * One-shot cleanup for #3377: later-week lineup rows that a read wrote.
 *
 * Before that fix a read of a week after the League's current one (the
 * Lineup page's week picker, a player card, a future matchup) materialized
 * that week's rows: a copy of the lineup as it stood that day. The code
 * change stops new copies; this removes the ones already written.
 *
 * What it deletes: every row of a (team, season, week) in the League's
 * current season, in a week after its current week, where no row of that
 * team-week was ever updated after it was created.
 *
 * Why that test: a read-made copy has `updated_at` equal to `created_at` on
 * every row, since both default to the insert's transaction time. Before the
 * fix a manager who saved a later week had always read it first, in an
 * earlier transaction, so a saved week has at least one row whose
 * `updated_at` is later. A team-week is kept or removed as a whole: half a
 * week would be read as the copy-forward source and bench everyone else.
 *
 * What it does not delete: the current week, any past week, any other
 * season, and any later week a save or a sweep touched, even if only one row
 * of it was touched. Under-deleting is the safe side: a manager's saved
 * lineup is never lost.
 *
 * Safe to lose: a deleted team-week is rebuilt from the team's latest earlier
 * week the next time a save or the week advance touches it, which is what it
 * should have held.
 *
 * It has to run in the same release as the fix, before any post-fix save.
 * After the fix, a save that first materializes a later week writes
 * `updated_at` equal to `created_at` in one transaction, which looks exactly
 * like a read-made copy, so running later would delete that saved week. A
 * migration runs once per database, so it runs at the release and the timing
 * holds.
 *
 * Measured read-only on production on 2026-12-09: later-week rows existed for
 * 8 teams in weeks 15 to 17 and 6 teams in week 18.
 *
 * Irreversible by nature, so `down` is a no-op rather than a lie: the rows
 * are gone and a rollback cannot invent them.
 */
exports.up = async function (knex) {
  await knex.raw(`
    DELETE FROM "lineup_entries" AS "copy"
     USING "leagues"
     WHERE "leagues"."id" = "copy"."league_id"
       AND "copy"."season" = "leagues"."current_season"
       AND "copy"."week" > "leagues"."current_week"
       AND NOT EXISTS (
             SELECT 1 FROM "lineup_entries" AS "saved"
              WHERE "saved"."team_id" = "copy"."team_id"
                AND "saved"."season" = "copy"."season"
                AND "saved"."week" = "copy"."week"
                AND "saved"."updated_at" > "saved"."created_at"
           )
  `);
};

exports.down = async function () {
  // Deleted rows cannot be restored. Intentionally empty so the standard
  // migrate/rollback/migrate smoke still passes.
};
