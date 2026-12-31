import React from 'react';
import { render, screen } from '@testing-library/react';
import { FaabLadder, OpponentChart, PlayoffRunway, SlateBoard, SplitBar } from './darkness-report-parts';

// jsdom keeps no computed forced-colours paint, so the (forced-colors: active) rules are read from the sheet, as seasonTape.test.jsx does.
const forcedRules = () => [...document.styleSheets]
  .flatMap((sheet) => [...sheet.cssRules])
  .filter((rule) => rule.media && rule.media.mediaText.replace(/\s+/g, '') === '(forced-colors:active)')
  .flatMap((rule) => [...rule.cssRules]);
const classOf = (el) => [...el.classList].find((name) => name.startsWith('css-'));
// A mark is filled when its forced rule paints CanvasText, open when it draws a 2px CanvasText border, gone otherwise.
function markOf(el) {
  const rule = forcedRules().find((r) => r.selectorText === `.${classOf(el)}`);
  const text = (rule ? rule.cssText : '').replace(/\s+/g, '');
  if (/background-color:canvastext;/i.test(text)) return 'filled';
  if (/border:2pxsolidcanvastext;/i.test(text)) return 'open';
  return 'gone';
}

test('OpponentChart fills the stream and opens the avoid, in the legend and on the bars', () => {
  render(<OpponentChart targets={[
    { def: 'BUF', opp: 'KC', pts: 24, kind: 'stream' },
    { def: 'DAL', opp: 'NYG', pts: 18, kind: 'avoid' },
  ]} />);
  const marks = (testId) => screen.getAllByTestId(testId).map((el) => [el.dataset.kind, markOf(el)]);
  expect(marks('opponent-key')).toEqual([['stream', 'filled'], ['avoid', 'open']]);
  expect(marks('opponent-bar')).toEqual([['stream', 'filled'], ['avoid', 'open']]);
});

test('FaabLadder opens every track and fills its bid ranges and position dots', () => {
  render(<FaabLadder ladder={[
    ['Ja\'Marr Chase', 'WR', 12, 18, true],
    ['Bijan Robinson', 'RB', 4, 9, false],
  ]} />);
  const marks = (testId) => screen.getAllByTestId(testId).map(markOf);
  expect(marks('bid-track')).toEqual(['open', 'open']);
  expect(marks('bid-range')).toEqual(['filled', 'filled']);
  expect(marks('ladder-dot')).toEqual(['filled', 'filled']);
});

test('PlayoffRunway fills its position dot', () => {
  render(<PlayoffRunway label="Playoff runway" weeks={[15, 16, 17]} rows={[
    ['Justin Jefferson', 'WR', [['DAL', 4], ['NYG', 20], ['PHI', 12]]],
  ]} />);
  expect(screen.getAllByTestId('runway-dot').map(markOf)).toEqual(['filled']);
});

test('SplitBar fills the favoured side and opens the other', () => {
  render(<SplitBar away="KC" home="BUF" awayPts={27} homePts={24} />);
  expect(screen.getAllByTestId('split-side').map((el) => [el.getAttribute('data-fav'), markOf(el)]))
    .toEqual([['true', 'filled'], [null, 'open']]);
});

test('SplitBar fills the home side when the home team is favoured', () => {
  render(<SplitBar away="KC" home="BUF" awayPts={22} homePts={26} />);
  expect(screen.getAllByTestId('split-side').map((el) => [el.getAttribute('data-fav'), markOf(el)]))
    .toEqual([[null, 'open'], ['true', 'filled']]);
});

test('SlateBoard fills the favoured team bar and opens the other', () => {
  render(<SlateBoard games={[
    { id: 'kc-buf', away: 'KC', home: 'BUF', kick: 'Sun 1:00', line: 'BUF -3', total: 47.5, weather: null, rain: false, awayPts: 20, homePts: 27 },
  ]} />);
  expect(screen.getAllByTestId('slate-bar').map((el) => [el.getAttribute('data-fav'), markOf(el)]))
    .toEqual([[null, 'open'], ['true', 'filled']]);
});
