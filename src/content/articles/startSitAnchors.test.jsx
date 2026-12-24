import React from 'react';
import { render } from '@testing-library/react';
import { currentReport, getArticle } from './index';

// The jump grid and slate board link to each game card by `#g-<id>`, so every link
// needs a rendered card with that id, and every card needs a link to it.
// shortcut: the expected ids come from the rendered links, so a game missing from GAMES itself passes; assert the slate's game count if that ever escapes.
/* eslint-disable testing-library/no-container, testing-library/no-node-access -- anchors are matched by href and id prefix, which no role or text query expresses */
describe('start/sit article game anchors', () => {
  it('links every game card and renders every linked card', async () => {
    const Body = await getArticle(currentReport('start-sit').slug).loadBody();
    const { container } = render(<Body />);
    const hrefs = Array.from(new Set(Array.from(container.querySelectorAll('a[href^="#g-"]'), (a) => a.getAttribute('href'))));
    expect(hrefs.length).toBeGreaterThan(0);
    const missing = hrefs.filter((h) => !document.getElementById(h.slice(1)));
    expect(missing).toEqual([]);
    const cardIds = new Set(Array.from(container.querySelectorAll('[id^="g-"]'), (el) => el.id));
    expect(cardIds.size).toBe(hrefs.length);
  });
});
