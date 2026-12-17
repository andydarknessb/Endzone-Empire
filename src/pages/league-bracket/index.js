/**
 * Public surface of the `league-bracket` page slice (ADR 0020/0029 precedent). The router and this slice's
 * own test compose it from this index only, never from the component file directly.
 *
 * Below-island edges: the page's own (components/LeagueBreadcrumb, hooks/useLeague, api/apiClient, lib/httpFailure),
 * each named with its reason in LeagueBracketPage.jsx. This file re-exports the page and nothing else.
 */
export { default } from './LeagueBracketPage';
