/**
 * Public surface of the `league-bracket` page slice (ADR 0020/0029 precedent). The router and this slice's
 * own test compose it from this index only, never from the component file directly.
 *
 * No below-island edges: this file re-exports the page and nothing else.
 */
export { default } from './LeagueBracketPage';
