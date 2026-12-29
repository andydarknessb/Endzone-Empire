/**
 * Public surface of the Activity entity (ADR 0029: the FSD island's entities
 * layer). Widgets, pages and the legacy `src/components/TransactionLog`
 * surface read a league's Activity from HERE and never from an internal
 * path; the entity itself never imports a feature, a widget, a page or
 * another entity.
 *
 * BELOW-ISLAND EDGES (ADR 0029's audit surface). The hook reaches below the
 * island for one thing, in the sense ADR 0029's 2026-09-05 amendment allows
 * (plumbing with no domain meaning, never a domain concept):
 * `src/hooks/useResource`, the shared resource cache (ADR 0004), read with no TTL.
 * The model imports nothing at all. The entity's below-island edge count is one.
 */
export { activityFromRow, activitiesFromResponse } from './model/activityModel';
export { useLeagueTransactions } from './model/useLeagueTransactions';
