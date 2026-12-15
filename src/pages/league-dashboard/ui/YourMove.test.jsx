import React from 'react';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import renderWithProviders from '../../../test-utils/renderWithProviders';
import YourMove from './YourMove';

// The cursor, the filled foot and the slot are CSS classes and data attributes with no role.
/* eslint-disable testing-library/no-node-access, testing-library/no-container */
const cursors = (container) => container.querySelectorAll('.cursor');
const filled = (container) => container.querySelectorAll('[data-filled="true"]');

// A lock well ahead of now, so nothing here is urgent unless a test says so.
const LOCK = '2099-10-18T18:00:00.000Z';
const SOON = () => new Date(Date.now() + 45 * 60 * 1000).toISOString();

const lineup = (deadlineAt = LOCK) => ({
  id: 'lineup_problem:1',
  type: 'lineup_problem',
  title: 'Set your lineup',
  detail: '1 empty starting slot',
  cta: { label: 'Set lineup', to: '/league/1/lineup' },
  deadlineAt,
});
const seats = (deadlineAt = LOCK) => ({
  id: 'seats_open:1',
  type: 'seats_open',
  title: '2 open seats before the draft',
  detail: '10 of 12 teams have joined',
  cta: { label: 'Invite managers', to: '/league/1' },
  deadlineAt,
});
const picks = (deadlineAt = LOCK) => ({
  id: 'picks_open:1:2026-7',
  type: 'picks_open',
  title: 'Week 7 picks',
  detail: '9 of 14 picks made',
  cta: { label: 'Make picks', to: '/league/1/pickem' },
  deadlineAt,
});
const waivers = {
  id: 'waiver_claims:1',
  type: 'waiver_claims',
  title: 'Waivers',
  detail: 'Claims clear after Week 7. 1 claim pending.',
  cta: { label: 'View claims', to: '/league/1/waivers' },
  deadlineAt: '2099-10-21T07:00:00.000Z',
};

// A Commissioner's week ready to advance (spec #3412): due at the next week's first kickoff.
const advance = (deadlineAt = LOCK) => ({
  id: 'advance_week:1:2026-14',
  type: 'advance_week',
  title: 'Week 14 is ready to advance',
  detail: 'Every matchup is final. Advance to open Week 15.',
  cta: { label: 'Advance week', to: '/league/1?focus=advance-week' },
  deadlineAt,
});

describe('YourMove', () => {
  test('a ready week is a Play named for its week, whose button lands on the Advance control', () => {
    const { container } = renderWithProviders(
      <YourMove lead={{ feet: [advance()] }} rest={[]} badge={1} />
    );
    expect(screen.getByRole('heading', { level: 3, name: 'Week 14 is ready to advance' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Advance week/ })).toHaveAttribute('href', '/league/1?focus=advance-week');
    expect(cursors(container)).toHaveLength(1);
  });

  test('an Advance week item that shares a lock with picks is named "Picks and advance week"', () => {
    renderWithProviders(<YourMove lead={{ feet: [picks(), advance()] }} rest={[]} badge={1} />);
    const group = screen.getByRole('group', { name: 'Picks and advance week' });
    expect(within(group).getAllByRole('link').map((foot) => foot.textContent)).toEqual(['Make picks', 'Advance week']);
  });

  test('the lead is the one cursor and the one filled foot, whatever else is due', () => {
    const { container } = renderWithProviders(
      <YourMove lead={{ feet: [lineup()] }} rest={[{ feet: [waivers] }]} badge={2} />
    );
    expect(cursors(container)).toHaveLength(1);
    expect(filled(container)).toHaveLength(1);
    expect(screen.getByRole('link', { name: /^Next up: Set your lineup/ })).toHaveAttribute('href', '/league/1/lineup');
    // The non-lead is a plain link, outlined: no cursor frame, no filled foot.
    const other = screen.getByRole('link', { name: /^Waivers/ });
    expect(other.closest('.slot')).not.toHaveClass('cursor');
    expect(other).not.toHaveAttribute('data-filled');
  });

  test('items that share a lock are one card with a foot per action, and only the first foot is filled', () => {
    const { container } = renderWithProviders(
      <YourMove lead={{ feet: [lineup(), picks()] }} rest={[]} badge={1} />
    );
    const group = screen.getByRole('group', { name: 'Lineup and picks' });
    const feet = within(group).getAllByRole('link');
    expect(feet.map((foot) => foot.textContent)).toEqual(['Set lineup', 'Make picks']);
    expect(feet[0]).toHaveAttribute('href', '/league/1/lineup');
    expect(feet[1]).toHaveAttribute('href', '/league/1/pickem');
    expect(cursors(container)).toHaveLength(1);
    expect(filled(container)).toHaveLength(1);
    expect(feet[0]).toHaveAttribute('data-filled', 'true');
    expect(feet[1]).not.toHaveAttribute('data-filled');
    // The card's own heading names it, and the card counts once.
    expect(screen.getByRole('heading', { level: 3, name: 'Lineup and picks' })).toBeInTheDocument();
    expect(screen.getByText('1 thing needs you')).toBeInTheDocument();
  });

  test('the badge counts the cards, and the lead card leads', () => {
    renderWithProviders(
      <YourMove lead={{ feet: [lineup(), picks()] }} rest={[{ feet: [waivers] }]} badge={2} />
    );
    expect(screen.getByText('2 things need you')).toBeInTheDocument();
    const headings = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent);
    expect(headings).toEqual(['Lineup and picks', 'Waivers']);
    expect(screen.getByText('Earliest lock first')).toBeInTheDocument();
  });

  test('one Play has no order to describe, so the frame prints no "Earliest lock first"', () => {
    renderWithProviders(<YourMove lead={{ feet: [lineup()] }} rest={[]} badge={1} />);
    expect(screen.queryByText('Earliest lock first')).not.toBeInTheDocument();
  });

  test('a non-lead card is compact: name, lock and foot, with no field band or league line', () => {
    renderWithProviders(
      <YourMove lead={{ feet: [lineup()] }} rest={[{ feet: [waivers] }]} badge={2} />
    );
    const compact = screen.getByRole('link', { name: /^Waivers/ });
    expect(within(compact).getByText('Claims clear after Week 7. 1 claim pending.')).toBeInTheDocument();
    expect(compact.querySelectorAll('svg')).toHaveLength(1); // the foot's arrow only: no pictogram
    const lead = screen.getByRole('link', { name: /^Next up: Set your lineup/ });
    expect(lead.querySelectorAll('svg').length).toBeGreaterThan(1); // the pictogram band and the arrow
  });

  test('the lead note carries the swap the page names, once', () => {
    renderWithProviders(
      <YourMove
        lead={{ feet: [lineup()], note: 'Start Jordan Addison for Puka Nacua · +23.0 pts' }}
        rest={[]}
        badge={1}
      />
    );
    expect(screen.getAllByText('Start Jordan Addison for Puka Nacua · +23.0 pts')).toHaveLength(1);
    expect(screen.queryByText('1 empty starting slot')).not.toBeInTheDocument();
  });

  test('a lock inside the hour turns the lead urgent: a red strip and the red cursor, still one of each', () => {
    const { container } = renderWithProviders(
      <YourMove lead={{ feet: [lineup(SOON()), picks(SOON())] }} rest={[]} badge={1} urgent />
    );
    expect(screen.getByText(/^\d+ min left$/)).toBeInTheDocument();
    expect(cursors(container)).toHaveLength(1);
    expect(container.querySelector('.cursor').getAttribute('class')).toMatch(/slot/);
    expect(filled(container)).toHaveLength(1);
    // The group is named by its heading and the strip: "Lineup and picks 44 min left".
    expect(screen.getByRole('group', { name: /^Lineup and picks \d+ min left$/ })).toBeInTheDocument();
  });

  test('with nothing due it is a calm "You\'re set" card: no cursor, no filled action, no badge', () => {
    const { container } = renderWithProviders(<YourMove empty />);
    expect(screen.getByRole('heading', { level: 3, name: "You're set" })).toBeInTheDocument();
    expect(screen.getByText('Nothing is due')).toBeInTheDocument();
    expect(cursors(container)).toHaveLength(0);
    expect(filled(container)).toHaveLength(0);
    expect(screen.queryByText(/^\d+ things? needs? you$/)).not.toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  test('an empty card takes the page\'s own note', () => {
    renderWithProviders(<YourMove empty={{ note: 'Lineup set · picks in · next lock Mon 7:15 PM' }} />);
    expect(screen.getByText('Lineup set · picks in · next lock Mon 7:15 PM')).toBeInTheDocument();
  });

  test('no lead is the same calm card', () => {
    const { container } = renderWithProviders(<YourMove rest={[]} />);
    expect(screen.getByRole('heading', { level: 3, name: "You're set" })).toBeInTheDocument();
    expect(cursors(container)).toHaveLength(0);
  });

  test('an open-seats Play with an invite code: its foot is a button that copies the join link and reads Copied', async () => {
    Object.assign(navigator, { clipboard: { writeText: jest.fn().mockResolvedValue() } });
    renderWithProviders(<YourMove lead={{ feet: [seats()] }} rest={[]} badge={1} inviteCode="abc123" />);
    const foot = screen.getByRole('button', { name: 'Invite managers' });
    expect(foot).not.toHaveAttribute('href');
    await userEvent.click(foot);
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith(`${window.location.origin}/#/league/join?code=abc123`);
    expect(await screen.findByRole('button', { name: 'Copied' })).toBeInTheDocument();
    expect(foot).toHaveFocus();
    expect(screen.getByRole('status')).toHaveTextContent('Invite link copied');
  });

  test('the open-seats foot describes its lock, so a screen reader hears the draft time with the name', () => {
    renderWithProviders(<YourMove lead={{ feet: [seats()] }} rest={[]} badge={1} inviteCode="abc123" />);
    expect(screen.getByRole('button', { name: 'Invite managers' })).toHaveAccessibleDescription(/^Draft /);
  });

  test('an open-seats Play whose draft time has passed reads Now, not Draft Now', () => {
    renderWithProviders(<YourMove lead={{ feet: [seats(new Date(Date.now() - 60 * 1000).toISOString())] }} rest={[]} badge={1} />);
    expect(screen.getByText('Now')).toBeInTheDocument();
    expect(screen.queryByText(/^Draft/)).not.toBeInTheDocument();
  });

  test('an open-seats Play without an invite code stays a link to the league, and its spoken lock says draft', () => {
    renderWithProviders(<YourMove lead={{ feet: [seats()] }} rest={[]} badge={1} />);
    expect(screen.getByRole('link', { name: /^Next up: 2 open seats before the draft\. Invite managers, draft / }))
      .toHaveAttribute('href', '/league/1');
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  test('an invite code does not change a Play of any other type', () => {
    renderWithProviders(<YourMove lead={{ feet: [lineup()] }} rest={[]} badge={1} inviteCode="abc123" />);
    expect(screen.getByRole('link', { name: /^Next up: Set your lineup/ })).toHaveAttribute('href', '/league/1/lineup');
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  test('the lock line of an open-seats Play reads Draft before the day and time, and a lineup problem\'s does not', () => {
    const { unmount } = renderWithProviders(<YourMove lead={{ feet: [seats()] }} rest={[]} badge={1} />);
    expect(screen.getByText(/^Draft /)).toBeInTheDocument();
    unmount();
    renderWithProviders(<YourMove lead={{ feet: [lineup()] }} rest={[]} badge={1} />);
    expect(screen.queryByText(/^Draft/)).not.toBeInTheDocument();
  });

  test('while the read is in flight it is a placeholder: named status, no heading text, no check, no "You\'re set"', () => {
    const { container } = renderWithProviders(<YourMove pending />);
    const placeholder = screen.getByRole('status', { name: 'Checking what needs you' });
    expect(placeholder).toHaveAttribute('data-testid', 'your-move-pending');
    expect(screen.queryByRole('heading')).not.toBeInTheDocument();
    expect(screen.queryByText("You're set")).not.toBeInTheDocument();
    expect(container.querySelectorAll('svg')).toHaveLength(0);
  });

  test('an ordinary empty card keeps its check and "You\'re set"', () => {
    const { container } = renderWithProviders(<YourMove empty />);
    expect(screen.getByRole('heading', { level: 3, name: "You're set" })).toBeInTheDocument();
    expect(container.querySelectorAll('svg')).toHaveLength(1);
  });

  test('no Team and nothing due: "No team in this league" with no check, and the note says nothing here needs you', () => {
    const { container } = renderWithProviders(<YourMove empty noTeam />);
    expect(screen.getByRole('heading', { level: 3, name: 'No team in this league' })).toBeInTheDocument();
    expect(screen.getByText('Nothing here needs you.')).toBeInTheDocument();
    expect(screen.getByText('Nothing is due')).toBeInTheDocument();
    expect(screen.queryByText("You're set")).not.toBeInTheDocument();
    expect(container.querySelectorAll('svg')).toHaveLength(0);
  });
});
