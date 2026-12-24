/* eslint-disable testing-library/no-node-access -- the snow layers and fireworks have no role or text; the design fixes their class names */
import { render, screen } from '@testing-library/react';
import SnowGround from './SnowGround';

const look = {
  round: { title: 'Semifinals', stakes: 'Winners reach the Final', final: false },
  snowOn: true,
  toggleSnow: jest.fn(),
  bump: 0,
};

const final = { ...look, round: { title: 'Final', stakes: 'For the champion Trophy', final: true } };

test('draws three flake layers and no fireworks outside the Final', () => {
  render(<SnowGround look={look} />);
  const ground = screen.getByTestId('playoff-snow-ground');
  expect(ground).toHaveAttribute('aria-hidden', 'true');
  expect(ground.querySelectorAll('.po-l')).toHaveLength(3);
  expect(ground.querySelectorAll('.po-fw')).toHaveLength(0);
});

test('the Final adds the trophy layer and three fireworks', () => {
  render(<SnowGround look={final} />);
  const ground = screen.getByTestId('playoff-snow-ground');
  expect(ground.querySelectorAll('.po-l')).toHaveLength(4);
  expect(ground.querySelector('.po-trophy')).not.toBeNull();
  const fireworks = ground.querySelectorAll('.po-fw');
  expect(fireworks).toHaveLength(3);
  expect(['po-f1', 'po-f2', 'po-f3'].every((c, i) => fireworks[i].classList.contains(c))).toBe(true);
});

test('a new bump remounts the fireworks, the same bump keeps them', () => {
  const { rerender } = render(<SnowGround look={final} />);
  const first = screen.getByTestId('playoff-snow-ground').querySelector('.po-fw');
  rerender(<SnowGround look={final} />);
  expect(screen.getByTestId('playoff-snow-ground').querySelector('.po-fw')).toBe(first);
  rerender(<SnowGround look={{ ...final, bump: 1 }} />);
  expect(screen.getByTestId('playoff-snow-ground').querySelector('.po-fw')).not.toBe(first);
});
