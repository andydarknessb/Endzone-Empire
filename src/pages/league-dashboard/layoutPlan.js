// The League dashboard's layout plan: the facts a League is in, to the keyed slots the page renders, in
// order. A slot with show false is a position empty in this layout. Game day keeps the hero at index 2
// whichever side the League pages row is on, so React does not move the hero's DOM and drop focus in it.
// Grid column counts stay in the page.
const slot = (key, show) => ({ key, show: Boolean(show) });

export function layoutPlan({
  pickemOnly, gameDay, complete, seasonLive, draftDay, yourMoveOnTop, pagesUnderHero,
}) {
  const yourMove = gameDay && !yourMoveOnTop ? 'hero' : 'top';
  const yourMoveSlot = slot('your-move', yourMoveOnTop);

  if (pickemOnly) {
    return {
      yourMove,
      slots: [
        yourMoveSlot,
        slot('pickem-standings', true),
        slot('strip', true),
        slot('playbook', true),
        slot('trophies', true),
      ],
    };
  }

  if (gameDay) {
    return {
      yourMove,
      slots: [
        yourMoveSlot,
        slot('league-pages', !pagesUnderHero && seasonLive),
        slot('hero', !complete),
        slot('league-pages-hero', pagesUnderHero && seasonLive),
        slot('strip', true),
        slot('recap', true),
        slot('around', !complete),
        slot('main', true),
        slot('playbook', true),
        slot('trophies', true),
      ],
    };
  }

  const lead = [yourMoveSlot, slot('league-pages', seasonLive), slot('draft-day', draftDay)];
  const body = [
    slot('hero', !complete),
    slot('strip', true),
    slot('recap', true),
    slot('around', !complete),
    slot('main', true),
    slot('playbook', true),
  ];
  // A completed season's trophy room moves up beside the lead; otherwise it closes the page.
  const trophies = slot('trophies', true);
  return {
    yourMove,
    slots: complete ? [...lead, trophies, ...body] : [...lead, ...body, trophies],
  };
}
