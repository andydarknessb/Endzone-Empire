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
 * team-week was saved. A team-week was saved when one of its rows outside the
 * IR slot was updated after it was created (see below).
 *
 * Why that test: a read-made copy has `updated_at` equal to `created_at` on
 * every row, since both default to the insert's transaction time. The one
 * exception is a sweep: clearing or planting a commissioner attestation
 * updates a later week's IR row without any save, so an updated IR row proves
 * nothing and is ignored. A manager's save moves at least one Player into or
 * out of a starting or bench slot, and before the fix it always followed a
 * read in an earlier transaction, so a saved week has an updated row outside
 * IR. A team-week is kept or removed as a whole: half a week would be read as
 * the copy-forward source and bench everyone else.
 *
 * What it does not delete: the current week, any past week, any other season,
 * and any later week with an updated row outside IR, even if only one row of
 * it was touched. Under-deleting is the safe side: a manager's saved lineup is
 * never lost.
 *
 * The cost, stated plainly: a later week whose only save put a Player INTO IR
 * and changed nothing else reads as a copy, so it is deleted and that one
 * stash is lost. A later week where the only touch was an acquired Player
 * benched out of IR (`benchAcquiredPlayer`) is kept as if it were saved.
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
 * Measured read-only on production on 2026-12-09 with this rule: 8 later
 * team-weeks kept (teams 256, 261, 263), each with at least one updated
 * starter row; 19 team-weeks, 258 rows, deleted.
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
                AND "saved"."slot" <> 'IR'
           )
  `);
};

exports.down = async function () {
  // Deleted rows cannot be restored. Intentionally empty so the standard
  // migrate/rollback/migrate smoke still passes.
};
