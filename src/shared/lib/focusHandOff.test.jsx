import React, { useEffect, useRef } from 'react';
import { act, render, screen } from '@testing-library/react';
import { createRoot } from 'react-dom/client';
import { useFocusHandOff } from './focusHandOff';

// Stands for an overlay whose own focus return runs in a passive cleanup on close, as MUI's does.
function Dialog({ returnTo }) {
  useEffect(() => () => returnTo.current?.focus(), [returnTo]);
  return <button type="button">dialog</button>;
}

// A small page: a control the manager presses (`pressed`), a holder the hand-off should land on, an overlay flag, and
// a control the manager can move focus to (`other`). `handle` receives the hook's API on every render.
function Harness({ handle, showPressed, showHolder, holderKey = 1, open = false, dialog = false }) {
  const holderRef = useRef(null);
  const otherRef = useRef(null);
  const api = useFocusHandOff({
    overlays: [open],
    resolve: () => (holderRef.current?.isConnected ? holderRef.current : null),
  });
  Object.assign(handle, api);
  return (
    <div>
      {showPressed && <button type="button">pressed</button>}
      {showHolder && <button key={holderKey} ref={holderRef} type="button">holder</button>}
      <button ref={otherRef} type="button">other</button>
      {open && dialog && <Dialog returnTo={otherRef} />}
    </div>
  );
}

function setup(props = {}) {
  const handle = {};
  const base = { showPressed: true, showHolder: false, ...props };
  const { rerender } = render(<Harness handle={handle} {...base} />);
  return {
    handle,
    show: (next) => rerender(<Harness handle={handle} {...base} {...next} />),
  };
}

describe('useFocusHandOff', () => {
  test('moves focus to the target once the remembered control has left and focus fell to body', () => {
    const { handle, show } = setup();
    const pressed = screen.getByRole('button', { name: 'pressed' });
    act(() => pressed.focus());
    act(() => handle.request({ key: 'holder', from: pressed, preventScroll: false }));
    show({ showPressed: false, showHolder: true });
    expect(screen.getByRole('button', { name: 'holder' })).toHaveFocus();
  });

  test('keeps focus off the target while the remembered control is still in the page', () => {
    const { handle, show } = setup();
    const pressed = screen.getByRole('button', { name: 'pressed' });
    act(() => pressed.focus());
    act(() => handle.request({ key: 'holder', from: pressed, preventScroll: false }));
    act(() => pressed.blur());
    show({ showPressed: true, showHolder: true });
    expect(screen.getByRole('button', { name: 'holder' })).not.toHaveFocus();
    expect(document.body).toHaveFocus();
  });

  test('leaves focus where the manager put it once the remembered control has left', () => {
    const { handle, show } = setup();
    const pressed = screen.getByRole('button', { name: 'pressed' });
    act(() => pressed.focus());
    act(() => handle.request({ key: 'holder', from: pressed, preventScroll: false }));
    act(() => screen.getByRole('button', { name: 'other' }).focus());
    show({ showPressed: false, showHolder: true });
    expect(screen.getByRole('button', { name: 'other' })).toHaveFocus();
    expect(screen.getByRole('button', { name: 'holder' })).not.toHaveFocus();
  });

  test('waits for a named overlay to close before it moves focus', () => {
    const { handle, show } = setup({ open: true });
    const pressed = screen.getByRole('button', { name: 'pressed' });
    act(() => pressed.focus());
    act(() => handle.request({ key: 'holder', from: pressed, preventScroll: false }));
    show({ showPressed: false, showHolder: true, open: true });
    expect(screen.getByRole('button', { name: 'holder' })).not.toHaveFocus();
    show({ showPressed: false, showHolder: true, open: false });
    expect(screen.getByRole('button', { name: 'holder' })).toHaveFocus();
  });

  test('passes preventScroll through to focus()', () => {
    const { handle, show } = setup({ showHolder: true });
    const pressed = screen.getByRole('button', { name: 'pressed' });
    const holder = screen.getByRole('button', { name: 'holder' });
    act(() => pressed.focus());
    const focus = jest.spyOn(holder, 'focus');
    act(() => handle.request({ key: 'holder', from: pressed, preventScroll: true }));
    show({ showPressed: false, showHolder: true });
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
  });

  test('moves focus to the target again after a rollback unmounts the one it focused', () => {
    const { handle, show } = setup();
    const pressed = screen.getByRole('button', { name: 'pressed' });
    act(() => pressed.focus());
    act(() => handle.request({ key: 'holder', from: pressed, preventScroll: false }));
    show({ showPressed: false, showHolder: true, holderKey: 1 });
    expect(screen.getByRole('button', { name: 'holder' })).toHaveFocus();
    show({ showPressed: false, showHolder: true, holderKey: 2 });
    expect(screen.getByRole('button', { name: 'holder' })).toHaveFocus();
  });

  test('a control that keeps focus through the press is remembered, so its removal sends focus on again', () => {
    const { handle, show } = setup({ showHolder: true });
    const pressed = screen.getByRole('button', { name: 'pressed' });
    act(() => pressed.focus());
    act(() => handle.request({ key: 'holder', from: pressed, preventScroll: false }));
    show({ showPressed: true, showHolder: true });
    show({ showPressed: false, showHolder: true });
    expect(screen.getByRole('button', { name: 'holder' })).toHaveFocus();
  });

  test('moves nothing and forgets the hand-off when no target is found', () => {
    const { handle, show } = setup();
    const pressed = screen.getByRole('button', { name: 'pressed' });
    act(() => pressed.focus());
    act(() => handle.request({ key: 'holder', from: pressed, preventScroll: false }));
    show({ showPressed: false, showHolder: false });
    expect(document.body).toHaveFocus();
    show({ showPressed: false, showHolder: true });
    expect(screen.getByRole('button', { name: 'holder' })).not.toHaveFocus();
  });

  test('a released control hands off on the next render, whatever holds focus', () => {
    const { handle, show } = setup({ showHolder: true });
    const pressed = screen.getByRole('button', { name: 'pressed' });
    act(() => pressed.focus());
    act(() => handle.request({ key: 'holder', from: pressed, preventScroll: false }));
    act(() => handle.releaseControl());
    show({ showPressed: true, showHolder: true });
    expect(screen.getByRole('button', { name: 'holder' })).toHaveFocus();
  });

  test('a close that sets preventScroll reaches the hand-off its overlay held', () => {
    const { handle, show } = setup({ showHolder: true, open: true });
    const pressed = screen.getByRole('button', { name: 'pressed' });
    const holder = screen.getByRole('button', { name: 'holder' });
    act(() => pressed.focus());
    const focus = jest.spyOn(holder, 'focus');
    act(() => handle.request({ key: 'holder', from: pressed, preventScroll: false }));
    act(() => handle.setPreventScroll(true));
    show({ showPressed: false, showHolder: true, open: false });
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
  });

  test('passes preventScroll: false through to focus() for a key press', () => {
    const { handle, show } = setup({ showHolder: true });
    const pressed = screen.getByRole('button', { name: 'pressed' });
    const holder = screen.getByRole('button', { name: 'holder' });
    act(() => pressed.focus());
    const focus = jest.spyOn(holder, 'focus');
    act(() => handle.request({ key: 'holder', from: pressed, preventScroll: false }));
    show({ showPressed: false, showHolder: true });
    expect(focus.mock.calls).toEqual([[{ preventScroll: false }]]);
  });

  test('a rollback re-focus repeats the first call\'s preventScroll', () => {
    const { handle, show } = setup();
    const pressed = screen.getByRole('button', { name: 'pressed' });
    act(() => pressed.focus());
    const focus = jest.spyOn(HTMLElement.prototype, 'focus');
    act(() => handle.request({ key: 'holder', from: pressed, preventScroll: true }));
    show({ showPressed: false, showHolder: true, holderKey: 1 });
    show({ showPressed: false, showHolder: true, holderKey: 2 });
    const calls = focus.mock.calls.slice();
    focus.mockRestore();
    expect(calls).toEqual([[{ preventScroll: true }], [{ preventScroll: true }]]);
  });

  test('an overlay\'s own focus return runs before the hand-off acts, so the return cannot pull focus back', () => {
    const { handle, show } = setup({ open: true, dialog: true });
    act(() => handle.request({ key: 'holder', from: null, preventScroll: false }));
    show({ showPressed: true, showHolder: true, open: false, dialog: true });
    expect(screen.getByRole('button', { name: 'holder' })).toHaveFocus();
  });

  test('a blur that leaves the held control in the page ends the hold, so its later removal does not send focus back', async () => {
    const { handle, show } = setup();
    const pressed = screen.getByRole('button', { name: 'pressed' });
    act(() => pressed.focus());
    act(() => handle.request({ key: 'holder', from: pressed, preventScroll: false }));
    show({ showPressed: false, showHolder: true, holderKey: 1 });
    const holder = screen.getByRole('button', { name: 'holder' });
    expect(holder).toHaveFocus();
    await act(async () => holder.blur());
    show({ showPressed: false, showHolder: true, holderKey: 2 });
    expect(screen.getByRole('button', { name: 'holder' })).not.toHaveFocus();
    expect(document.body).toHaveFocus();
  });

  test('a window deactivation blurs the held control with focus still on it, so the hold stays and a later swap lands focus', async () => {
    const { handle, show } = setup();
    const pressed = screen.getByRole('button', { name: 'pressed' });
    act(() => pressed.focus());
    act(() => handle.request({ key: 'holder', from: pressed, preventScroll: false }));
    show({ showPressed: false, showHolder: true, holderKey: 1 });
    const holder = screen.getByRole('button', { name: 'holder' });
    expect(holder).toHaveFocus();
    await act(async () => holder.dispatchEvent(new FocusEvent('blur')));
    expect(holder).toHaveFocus();
    show({ showPressed: false, showHolder: true, holderKey: 2 });
    expect(screen.getByRole('button', { name: 'holder' })).toHaveFocus();
  });

  // Chromium blurs a focused control while it is still connected as it is removed; jsdom fires nothing on removal.
  // This wraps removeChild so the blur comes first, as it does in the browser.
  describe('a removal that blurs the focused control first, as Chromium does', () => {
    let removeSpy;
    const remove = Node.prototype.removeChild;
    beforeEach(() => {
      removeSpy = jest.spyOn(Node.prototype, 'removeChild').mockImplementation(function removeChild(child) {
        // eslint-disable-next-line testing-library/no-node-access
        if (child.contains(document.activeElement)) document.activeElement.blur();
        return remove.call(this, child);
      });
    });
    afterEach(() => removeSpy.mockRestore());

    test('a rollback that unmounts the control it focused still sends focus on again', () => {
      const { handle, show } = setup();
      const pressed = screen.getByRole('button', { name: 'pressed' });
      act(() => pressed.focus());
      act(() => handle.request({ key: 'holder', from: pressed, preventScroll: false }));
      show({ showPressed: false, showHolder: true, holderKey: 1 });
      expect(screen.getByRole('button', { name: 'holder' })).toHaveFocus();
      show({ showPressed: false, showHolder: true, holderKey: 2 });
      expect(screen.getByRole('button', { name: 'holder' })).toHaveFocus();
    });

    test('a control that keeps focus through the press is remembered, so its removal sends focus on again', () => {
      const { handle, show } = setup({ showHolder: true });
      const pressed = screen.getByRole('button', { name: 'pressed' });
      act(() => pressed.focus());
      act(() => handle.request({ key: 'holder', from: pressed, preventScroll: false }));
      show({ showPressed: true, showHolder: true });
      show({ showPressed: false, showHolder: true });
      expect(screen.getByRole('button', { name: 'holder' })).toHaveFocus();
    });

    test('a removal whose passive effect runs in a later task still keeps the hold, so the replacement gets focus', async () => {
      // Outside act, the 6 ms spin makes Scheduler yield before the passive effect, so the blur microtask runs first.
      const prevActEnv = window.IS_REACT_ACT_ENVIRONMENT;
      window.IS_REACT_ACT_ENVIRONMENT = false;
      removeSpy.mockImplementation(function removeChild(child) {
        // eslint-disable-next-line testing-library/no-node-access
        if (child.contains(document.activeElement)) document.activeElement.blur();
        const until = performance.now() + 6;
        while (performance.now() < until) { /* spin */ }
        return remove.call(this, child);
      });
      const handle = {};
      const container = document.createElement('div');
      document.body.appendChild(container);
      const root = createRoot(container);
      const settle = async () => {
        for (let i = 0; i < 5; i += 1) await new Promise((resolve) => setTimeout(resolve, 0));
      };
      try {
        root.render(<Harness handle={handle} showPressed showHolder={false} />);
        await settle();
        const pressed = screen.getByRole('button', { name: 'pressed' });
        pressed.focus();
        handle.request({ key: 'holder', from: pressed, preventScroll: false });
        root.render(<Harness handle={handle} showPressed={false} showHolder holderKey={1} />);
        await settle();
        expect(screen.getByRole('button', { name: 'holder' })).toHaveFocus();
        root.render(<Harness handle={handle} showPressed={false} showHolder holderKey={2} />);
        await settle();
        expect(screen.getByRole('button', { name: 'holder' })).toHaveFocus();
      } finally {
        root.unmount();
        container.remove();
        window.IS_REACT_ACT_ENVIRONMENT = prevActEnv;
      }
    });
  });
});
