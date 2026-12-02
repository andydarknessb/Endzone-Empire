import { LEAGUE_SCOPED_SORT_KEYS, FIGURE_SORT_OPTIONS } from "./sortKeys";

// The server's league-scoped list is the authority (playerSort.js, pure by design); the client copy must not drift from it.
const { LEAGUE_SCOPED_SORT_FIELDS } = require("../../../../server/services/playerSort");

test("the client's league-scoped sort keys are the server's list", () => {
  expect([...LEAGUE_SCOPED_SORT_KEYS].sort()).toEqual([...LEAGUE_SCOPED_SORT_FIELDS].sort());
  expect(FIGURE_SORT_OPTIONS.map((option) => option.key).every((key) => LEAGUE_SCOPED_SORT_KEYS.has(key))).toBe(true);
});
