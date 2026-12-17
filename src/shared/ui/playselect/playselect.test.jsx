import React from 'react';
import { fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '../../../test-utils/renderWithProviders';
import {
  CountBadge, ErrorPanel, OddsBar, PageShell, PlayCard, PsButton, pixelSx,
} from './index';

// The cursor frame, filled foot, slot and odds blocks are CSS classes and data attributes with no role.
/* eslint-disable testing-library/no-node-access, testing-library/no-container */
const filled = (container) => container.querySelectorAll('[data-filled="true"]');

const card = {
  kind: 'picks',
  name: 'Week 6 picks',
  league: 'Sunday League',
  lockDay: 'Sun',
  lockTime: '1:00 PM',
  lockNote: '5 of 14 picked',
  cta: { label: 'Make picks', to: '/leagues/1/pickem' },
  ariaLabel: 'Sunday League, locks Sunday 1:00 PM',
};

describe('PlayCard', () => {
  test('the lead wears the cursor and carries the one filled foot', () => {
    const { container } = renderWithProviders(<PlayCard {...card} state="next" lead />);
    expect(container.querySelectorAll('.cursor')).toHaveLength(1);
    expect(container.querySelector('.slot')).toHaveClass('cursor');
    expect(filled(container)).toHaveLength(1);
    expect(screen.getByRole('link', { name: /^Next up: Week 6 picks\./ })).toHaveAttribute('href', '/leagues/1/pickem');
  });

  test('a cta with onClick and no link is one button that fires it', async () => {
    const onClick = jest.fn();
    const { container } = renderWithProviders(<PlayCard {...card} cta={{ label: 'Create a league', onClick }} state="next" lead />);
    expect(screen.queryByRole('link')).toBeNull();
    expect(filled(container)).toHaveLength(1);
    await userEvent.click(screen.getByRole('button', { name: /^Next up: Week 6 picks./ }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  test('a non-lead has no cursor and no filled foot, and keeps its slot', () => {
    const { container } = renderWithProviders(<PlayCard {...card} state="open" />);
    expect(container.querySelector('.slot')).not.toHaveClass('cursor');
    expect(container.querySelector('.cursor')).toBeNull();
    expect(filled(container)).toHaveLength(0);
    expect(screen.getByRole('link', { name: /^Week 6 picks\./ })).toBeInTheDocument();
  });

  test('a grouped card has one foot per action and only the first is filled when it leads', () => {
    const actions = [
      { label: 'Sunday League', note: '5 of 14', to: '/leagues/1/pickem', ariaLabel: 'Sunday League picks' },
      { label: 'Monday League', note: '0 of 14', to: '/leagues/2/pickem', ariaLabel: 'Monday League picks' },
    ];
    const { container } = renderWithProviders(<PlayCard {...card} cta={undefined} actions={actions} state="next" lead />);
    const group = screen.getByRole('group', { name: /^Next up: Week 6 picks/ });
    expect(within(group).getAllByRole('link')).toHaveLength(2);
    const feet = filled(container);
    expect(feet).toHaveLength(1);
    expect(feet[0]).toHaveAttribute('aria-label', 'Sunday League picks');
    expect(within(group).getByRole('link', { name: 'Monday League picks' })).not.toHaveAttribute('data-filled');
  });

  test('filledFoot false keeps the cursor on the lead but outlines the foot', () => {
    const { container } = renderWithProviders(<PlayCard {...card} state="next" lead filledFoot={false} />);
    expect(container.querySelectorAll('.cursor')).toHaveLength(1);
    expect(filled(container)).toHaveLength(0);
  });

  test('a grouped card that is not the lead has no filled foot', () => {
    const actions = [
      { label: 'A', to: '/a', ariaLabel: 'A picks' },
      { label: 'B', to: '/b', ariaLabel: 'B picks' },
    ];
    const { container } = renderWithProviders(<PlayCard {...card} actions={actions} state="open" />);
    expect(filled(container)).toHaveLength(0);
  });

  test('an urgent card shows "<countdown> left" and its name says so', () => {
    renderWithProviders(<PlayCard {...card} state="urgent" lead countdown="in 38 min" />);
    expect(screen.getAllByText('38 min left')).toHaveLength(1);
    expect(screen.getByRole('link', { name: /38 min left$/ })).toBeInTheDocument();
  });

  test('a non-urgent card shows no strip', () => {
    renderWithProviders(<PlayCard {...card} state="next" lead countdown="in 38 min" />);
    expect(screen.queryByText(/left$/)).toBeNull();
  });

  test('the lead urgent cursor is danger, the plain lead is cursor yellow', () => {
    const { container: urgentFrame, unmount } = renderWithProviders(<PlayCard {...card} state="urgent" lead countdown="in 5 min" />);
    expect(getComputedStyle(urgentFrame.querySelector('.slot')).getPropertyValue('--cur')).toBe('var(--ps-danger)');
    unmount();
    const { container: nextFrame } = renderWithProviders(<PlayCard {...card} state="next" lead />);
    expect(getComputedStyle(nextFrame.querySelector('.slot')).getPropertyValue('--cur')).toBe('var(--ps-cursor)');
  });
});

describe('PlayCard lock word and foot button', () => {
  test('lockWord prints before the lock day and time', () => {
    renderWithProviders(<PlayCard {...card} lockWord="Draft" />);
    expect(screen.getByText('Draft Sun 1:00 PM')).toBeInTheDocument();
  });

  test('a grouped foot with onClick is a button that fires it', async () => {
    const onClick = jest.fn();
    renderWithProviders(
      <PlayCard kind="draft" name="Open seats" lockDay="Sun" lockTime="1:00 PM" actions={[{ label: 'Invite managers', onClick, bare: true }]} />
    );
    await userEvent.click(screen.getByRole('button', { name: 'Invite managers' }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  test('a button foot reads its done label once done', () => {
    renderWithProviders(
      <PlayCard kind="draft" name="Open seats" lockDay="Sun" lockTime="1:00 PM" actions={[{ label: 'Invite managers', onClick: jest.fn(), bare: true, done: true, doneLabel: 'Copied' }]} />
    );
    expect(screen.getByRole('button', { name: 'Copied' })).toBeInTheDocument();
  });
});

describe('PlayCard foot name and description', () => {
  test('a foot with a note is named by its visible text, note included, and described separately by Set lineup in Winsconsota', () => {
    renderWithProviders(
      <PlayCard
        kind="draft"
        name="Sunday lineups"
        state="open"
        actions={[{ label: 'Set lineup', note: 'Winsconsota', to: '/league/71/lineup', description: 'Set lineup in Winsconsota' }]}
      />
    );
    const foot = screen.getByRole('link', { name: 'Set lineup Make picks · Winsconsota' });
    expect(foot).toHaveAccessibleDescription('Set lineup in Winsconsota');
  });

  test('a foot with no note is named by its visible text alone and described by the league', () => {
    renderWithProviders(
      <PlayCard
        kind="draft"
        name="Sunday lineups"
        state="open"
        actions={[{ label: 'Set lineup', to: '/league/71/lineup', description: 'Set lineup in Winsconsota' }]}
      />
    );
    const foot = screen.getByRole('link', { name: 'Set lineup Make picks' });
    expect(foot).toHaveAccessibleDescription('Set lineup in Winsconsota');
  });
});

describe('OddsBar', () => {
  test('renders 20 blocks with one filled per 5 points and a labelled image', () => {
    const { container } = renderWithProviders(<OddsBar pct={62} />);
    const bar = screen.getByRole('img', { name: '62% win probability' });
    expect(bar.children).toHaveLength(20);
    expect(container.querySelectorAll('[data-on="true"]')).toHaveLength(12);
  });

  test('clamps out-of-range percentages', () => {
    const { container } = renderWithProviders(<OddsBar pct={140} label={false} />);
    expect(container.querySelectorAll('[data-on="true"]')).toHaveLength(20);
  });
});

/* eslint-enable testing-library/no-node-access, testing-library/no-container */

describe('CountBadge', () => {
  test('speaks a sentence, singular and plural, and a custom noun', () => {
    const { unmount: unmountOne } = renderWithProviders(<CountBadge n={1} />);
    expect(screen.getByText('1 thing needs you')).toBeInTheDocument();
    unmountOne();
    const { unmount: unmountMany } = renderWithProviders(<CountBadge n={3} />);
    expect(screen.getByText('3 things need you')).toBeInTheDocument();
    unmountMany();
    renderWithProviders(<CountBadge n={2} noun="leagues" />);
    expect(screen.getByText('2 leagues')).toBeInTheDocument();
  });
});

describe('ErrorPanel', () => {
  test('is an alert with a retry', () => {
    const onRetry = jest.fn();
    renderWithProviders(<ErrorPanel title="Could not load" body="Try again." onRetry={onRetry} retryAriaLabel="Retry loading plays" />);
    const alert = screen.getByRole('alert');
    within(alert).getByRole('button', { name: 'Retry loading plays' }).click();
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});

describe('PsButton disabled', () => {
  test('a button is natively disabled and does not click', async () => {
    const onClick = jest.fn();
    renderWithProviders(<PsButton disabled onClick={onClick}>Turn on alerts</PsButton>);
    const button = screen.getByRole('button', { name: 'Turn on alerts' });
    expect(button).toBeDisabled();
    await userEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  test('a link says aria-disabled and does not navigate or fire onClick', async () => {
    const onClick = jest.fn();
    renderWithProviders(<PsButton disabled to="/league/1" onClick={onClick}>Open</PsButton>);
    const link = screen.getByRole('link', { name: 'Open' });
    expect(link).toHaveAttribute('aria-disabled', 'true');
    const notPrevented = fireEvent.click(link);
    expect(notPrevented).toBe(false);
    expect(onClick).not.toHaveBeenCalled();
  });

  test('enabled, neither carries a disabled state', () => {
    renderWithProviders(<><PsButton>One</PsButton><PsButton to="/x">Two</PsButton></>);
    expect(screen.getByRole('button', { name: 'One' })).toBeEnabled();
    expect(screen.getByRole('link', { name: 'Two' })).not.toHaveAttribute('aria-disabled');
  });
});

describe('PsButton disclosure', () => {
  test('ariaExpanded and ariaControls reach the button, and a button with neither carries neither', () => {
    renderWithProviders(<><PsButton ariaExpanded={false} ariaControls="list-1">Show games</PsButton><PsButton>Plain</PsButton></>);
    const open = screen.getByRole('button', { name: 'Show games' });
    expect(open).toHaveAttribute('aria-expanded', 'false');
    expect(open).toHaveAttribute('aria-controls', 'list-1');
    expect(screen.getByRole('button', { name: 'Plain' })).not.toHaveAttribute('aria-expanded');
  });

  test('disabled is a Rule edge with Dim text and no opacity, for ghost and fill alike', () => {
    renderWithProviders(<><PsButton disabled>Ghost</PsButton><PsButton variant="fill" disabled>Fill</PsButton></>);
    for (const name of ['Ghost', 'Fill']) {
      const button = screen.getByRole('button', { name });
      // jsdom resolves neither the winning rule nor var(), so the emotion rules are read directly.
      const cls = Array.from(button.classList).find((c) => c.startsWith('css-'));
      let rules = '';
      Array.from(document.styleSheets).forEach((sheet) => Array.from(sheet.cssRules).forEach((rule) => {
        if (rule.selectorText && rule.selectorText.startsWith(`.${cls}[disabled]`) && !rule.selectorText.includes(':hover')) rules += rule.style.cssText;
      }));
      expect(rules).toContain('border-color: var(--ps-rule)');
      expect(rules).toContain('; color: var(--ps-dim)');
      expect(rules).not.toMatch(/opacity/);
    }
  });
});

describe('PageShell', () => {
  test('wraps its children in the ps-root frame, and the column carries the given testid', () => {
    renderWithProviders(<PageShell testId="shell-probe"><p>inside</p></PageShell>);
    const column = screen.getByTestId('shell-probe');
    expect(column).toContainElement(screen.getByText('inside'));
    // The ps-root frame carries no role or label, so it is reached from its column.
    // eslint-disable-next-line testing-library/no-node-access
    expect(column.parentElement).toHaveClass('ps-root');
  });
});

describe('pixelSx', () => {
  test('snaps up to 16 and caps at 32 on the 8px grid', () => {
    expect([12, 16, 20, 24, 32, 40].map((n) => pixelSx(n).fontSize)).toEqual(['16px', '16px', '24px', '24px', '32px', '32px']);
  });
});
