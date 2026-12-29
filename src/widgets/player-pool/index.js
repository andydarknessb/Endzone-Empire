/**
 * Public surface of the player-pool widget (#1610, ADR 0049). The Players page
 * imports from HERE only; the Waivers page will lock it to on waivers.
 *
 * Imports: `shared` only. It reaches no entity, feature or other widget (ADR
 * 0020: widgets do not import each other): `player-row`, the row action, the
 * Watch action and the Decision card context are built by the caller and passed
 * in as `renderRow` / `renderTableHead`.
 *
 * BELOW-ISLAND EDGES (ADR 0031 amendment: every below-island edge is named with
 * its reason in the slice's index docblock), all reached by `ui/PlayerPool.jsx`
 * and `model/sortKeys.js`:
 *   - `api/apiClient`: the app's plain HTTP client, for the one `/api/players`
 *     read.
 *   - `lib/httpFailure`: the shared refusal-envelope reader.
 *   - `hooks/useLeague`: the selected league's roster template, which decides
 *     the position chips (#1419).
 *   - `components/DraftBoard/sortFields`: the sort vocabulary the Draft room
 *     shares with this list (#1002), so no sort field's wire name is spelled
 *     twice.
 *   - `lib/resourceCache`: the shared read cache, for a `persist` caller's
 *     first-paint device copy (ADR 0074). `deviceCopyOf` and `invalidate` are
 *     read directly; the copy is saved by `load` only when a persist caller reads.
 */
export { default as PlayerPool } from './ui/PlayerPool';
export { default } from './ui/PlayerPool';
// The Players page's League picker is this same control (#3060), so the page imports it from here.
export { PsSelect } from './ui/psControls';
