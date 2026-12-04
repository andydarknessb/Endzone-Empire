/**
 * Public surface of the pickem-standings widget (#1266, ADR 0038). The page
 * composes it from here; everything else in this folder is the widget's own
 * internal slice.
 */
export { default } from './ui/StandingsTable';
// The model alone, for the League Dashboard's own Play-select pick'em panel and standings screen
// (it renders them; the Pick'em page renders this widget).
export { usePickemStandingsTable } from './model/usePickemStandingsTable';
// The weekly points strip and its tie rule, for the League Dashboard's pick'em table: one labelled image per team,
// and the viewer's best-week tile names the same tied weeks.
// The table's cell and head styles, its rank label and the viewer's stat tile, shared with the League Dashboard's pick'em table.
export { HeatStrip, Tile, bestWeeksOf, cellSx, headSx, listOf, rankLabel } from './ui/StandingsTable';
export { HEAT_WEEKS } from './lib/heatBuckets';
