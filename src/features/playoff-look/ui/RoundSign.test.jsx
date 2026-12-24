/* eslint-disable testing-library/no-container, testing-library/no-node-access -- the flake layers and the title's exact text have no role; the design fixes their class names */
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import RoundSign from './RoundSign';

const look = {
  round: { title: 'Semifinals', stakes: 'Winners reach the Final', final: false },
  snowOn: true,
  toggleSnow: jest.fn(),
  bump: 0,
};

afterEach(() => {
  jest.clearAllMocks();
});

test('names the round and its stakes, with the Playoffs prefix read out', () => {
  const { container } = render(<RoundSign look={look} />);
  expect(screen.getByText('Semifinals')).toBeInTheDocument();
  expect(screen.getByText('Winners reach the Final')).toBeInTheDocument();
  expect(container.querySelector('.po-title').textContent).toBe('Playoffs: Semifinals');
  const sign = screen.getByTestId('playoff-round-sign');
  expect(sign).toHaveClass('po-cap');
});

test('the Snow button reads On and calls toggleSnow once when clicked', async () => {
  render(<RoundSign look={look} />);
  const button = screen.getByRole('button', { name: 'Snow: On' });
  expect(button).toHaveAttribute('aria-pressed', 'true');
  await userEvent.click(button);
  expect(look.toggleSnow).toHaveBeenCalledTimes(1);
});

test('with snow off the button reads Off and the sky is gone', () => {
  render(<RoundSign look={{ ...look, snowOn: false }} />);
  const button = screen.getByRole('button', { name: 'Snow: Off' });
  expect(button).toHaveAttribute('aria-pressed', 'false');
  expect(screen.queryByTestId('playoff-sign-sky')).toBeNull();
});

test('with snow on the sky is a hidden layer of three flake layers', () => {
  render(<RoundSign look={look} />);
  const sky = screen.getByTestId('playoff-sign-sky');
  expect(sky).toHaveAttribute('aria-hidden', 'true');
  expect(sky.querySelectorAll('.po-l')).toHaveLength(3);
});

test('the fallback round reads Playoffs alone with no stakes line', () => {
  const { container } = render(<RoundSign look={{ ...look, round: { title: 'Playoffs', stakes: null, final: false } }} />);
  expect(container.querySelector('.po-title').textContent).toBe('Playoffs');
  expect(container.querySelector('.po-stakes')).toBeNull();
});

test('the Final draws three fireworks in the sky', () => {
  render(<RoundSign look={{ ...look, round: { title: 'Final', stakes: 'For the champion Trophy', final: true } }} />);
  const sky = screen.getByTestId('playoff-sign-sky');
  expect(sky.querySelectorAll('.po-fw')).toHaveLength(3);
});

test('the sign holds no heading, so the page heading order is unchanged', () => {
  render(<RoundSign look={look} />);
  expect(screen.queryAllByRole('heading')).toHaveLength(0);
});
