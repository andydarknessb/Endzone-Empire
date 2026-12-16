/* eslint-disable testing-library/no-node-access, testing-library/prefer-presence-queries -- the cursor, fill and live-region facts are DOM structure, which Testing Library has no query for */
import React from 'react';
import { render, screen, act, waitFor, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Dialog, Drawer, Menu, MenuItem, Modal } from '@mui/material';
import { SnackbarProvider, useSnackbar } from './SnackbarProvider';

function Trigger({ options }) {
  const notify = useSnackbar();
  return <button onClick={() => notify('Hello there', options)}>fire</button>;
}

test('shows a message when notify is called', async () => {
  render(
    <SnackbarProvider>
      <Trigger />
    </SnackbarProvider>
  );
  await userEvent.click(screen.getByRole('button', { name: 'fire' }));
  // Two copies by design: the toast and the status live region.
  expect(await screen.findAllByText('Hello there')).toHaveLength(2);
});

test('renders an Undo action button and invokes onAction when clicked', async () => {
  const onAction = jest.fn();
  render(
    <SnackbarProvider>
      <Trigger options={{ actionLabel: 'Undo', onAction }} />
    </SnackbarProvider>
  );
  await userEvent.click(screen.getByRole('button', { name: 'fire' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Undo' }));
  expect(onAction).toHaveBeenCalledTimes(1);
});

test('useSnackbar is a safe no-op when used outside the provider', async () => {
  render(<Trigger />);
  // Clicking must not throw even though there is no provider.
  await userEvent.click(screen.getByRole('button', { name: 'fire' }));
  expect(screen.getByRole('button', { name: 'fire' })).toBeInTheDocument();
});

describe('actionable toast (#1645)', () => {
  test('action and dismiss buttons meet the 44px touch target', async () => {
    render(
      <SnackbarProvider>
        <Trigger options={{ actionLabel: 'Undo', onAction: jest.fn() }} />
      </SnackbarProvider>
    );
    await userEvent.click(screen.getByRole('button', { name: 'fire' }));
    const size = { minWidth: '44px', minHeight: '44px' };
    expect(await screen.findByRole('button', { name: 'Undo' })).toHaveStyle(size);
    expect(screen.getByRole('button', { name: 'Dismiss notification' })).toHaveStyle(size);
  });

  test('lingers 20s when it has an action', () => {
    jest.useFakeTimers();
    try {
      render(
        <SnackbarProvider>
          <Trigger options={{ actionLabel: 'Undo', onAction: jest.fn() }} />
        </SnackbarProvider>
      );
      act(() => {
        screen.getByRole('button', { name: 'fire' }).click();
      });
      act(() => {
        jest.advanceTimersByTime(10000);
      });
      // The visible message and the status region both carry it while it is up.
      expect(screen.getAllByText(/Hello there/).length).toBeGreaterThan(0);
      act(() => {
        jest.advanceTimersByTime(10000);
      });
      act(() => {
        jest.advanceTimersByTime(1000);
      });
      expect(screen.queryByText(/Hello there/)).not.toBeInTheDocument();
    } finally {
      jest.useRealTimers();
    }
  });

  test('an error toast with no action and no duration lingers 10s', () => {
    jest.useFakeTimers();
    try {
      render(
        <SnackbarProvider>
          <Trigger options={{ severity: 'error' }} />
        </SnackbarProvider>
      );
      act(() => {
        screen.getByRole('button', { name: 'fire' }).click();
      });
      act(() => {
        jest.advanceTimersByTime(9999);
      });
      expect(screen.getByTestId('toast-alert')).toHaveTextContent('Hello there');
      act(() => {
        jest.advanceTimersByTime(1);
      });
      expect(screen.getByTestId('toast-alert')).toBeEmptyDOMElement();
    } finally {
      jest.useRealTimers();
    }
  });

  test.each([
    ['a plain toast', 4000, 'toast-status', {}],
    ['an error toast with an action', 20000, 'toast-alert', { severity: 'error', actionLabel: 'Undo', onAction: jest.fn() }],
    ['an error toast passed duration 3000', 3000, 'toast-alert', { severity: 'error', duration: 3000 }],
  ])('%s keeps its %i ms dwell', (_name, dwell, region, options) => {
    jest.useFakeTimers();
    try {
      render(
        <SnackbarProvider>
          <Trigger options={options} />
        </SnackbarProvider>
      );
      act(() => {
        screen.getByRole('button', { name: 'fire' }).click();
      });
      act(() => {
        jest.advanceTimersByTime(dwell - 1);
      });
      expect(screen.getByTestId(region)).toHaveTextContent('Hello there');
      act(() => {
        jest.advanceTimersByTime(1);
      });
      expect(screen.getByTestId(region)).toBeEmptyDOMElement();
    } finally {
      jest.useRealTimers();
    }
  });

  test('names the action in the status text only when there is one', async () => {
    const { unmount } = render(
      <SnackbarProvider>
        <Trigger options={{ actionLabel: 'Undo', onAction: jest.fn() }} />
      </SnackbarProvider>
    );
    await userEvent.click(screen.getByRole('button', { name: 'fire' }));
    await waitFor(() => expect(screen.getByTestId('toast-status')).toHaveTextContent('Hello there. Undo available.'));
    unmount();
    render(
      <SnackbarProvider>
        <Trigger />
      </SnackbarProvider>
    );
    await userEvent.click(screen.getByRole('button', { name: 'fire' }));
    await waitFor(() => expect(screen.getByTestId('toast-status')).toHaveTextContent('Hello there'));
    expect(screen.getByTestId('toast-status')).not.toHaveTextContent('Undo');
  });
});

describe('live regions hold text only (spec #2347 ruling 4)', () => {
  function ErrorTrigger() {
    const notify = useSnackbar();
    return <button onClick={() => notify('It failed', { severity: 'error' })}>fire</button>;
  }

  test('the status and alert regions are mounted before any toast, and are the same nodes after one', async () => {
    render(
      <SnackbarProvider>
        <Trigger options={{ actionLabel: 'Undo', onAction: jest.fn() }} />
      </SnackbarProvider>
    );
    const status = screen.getByTestId('toast-status');
    const alert = screen.getByTestId('toast-alert');
    expect(status).toBeEmptyDOMElement();
    expect(alert).toBeEmptyDOMElement();
    await userEvent.click(screen.getByRole('button', { name: 'fire' }));
    await waitFor(() => expect(status).toHaveTextContent('Hello there. Undo available.'));
    // One region node for good, so a screen reader hears the change instead of a mount.
    expect(screen.getByTestId('toast-status')).toBe(status);
    expect(screen.getByTestId('toast-alert')).toBe(alert);
  });

  test('a toast with Undo and Dismiss keeps both buttons outside every live region', async () => {
    render(
      <SnackbarProvider>
        <Trigger options={{ actionLabel: 'Undo', onAction: jest.fn() }} />
      </SnackbarProvider>
    );
    await userEvent.click(screen.getByRole('button', { name: 'fire' }));
    await waitFor(() => expect(screen.getByTestId('toast-status')).toHaveTextContent('Hello there'));
    expect(screen.getByTestId('toast-status').querySelector('button')).toBeNull();
    expect(screen.getByTestId('toast-alert')).toBeEmptyDOMElement();
    expect(screen.getByRole('button', { name: 'Undo' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Dismiss notification' })).toBeInTheDocument();
  });

  test('an error toast is said in the alert region, with the status region quiet', async () => {
    render(
      <SnackbarProvider>
        <ErrorTrigger />
      </SnackbarProvider>
    );
    await userEvent.click(screen.getByRole('button', { name: 'fire' }));
    await waitFor(() => expect(screen.getByTestId('toast-alert')).toHaveTextContent('It failed'));
    expect(screen.getByTestId('toast-status')).toBeEmptyDOMElement();
    expect(screen.getByTestId('toast-alert').querySelector('button')).toBeNull();
  });

  test('the visible toast is presentation with its message hidden from assistive tech; the region is the one reader copy', async () => {
    render(
      <SnackbarProvider>
        <Trigger />
      </SnackbarProvider>
    );
    await userEvent.click(screen.getByRole('button', { name: 'fire' }));
    const visible = screen.getAllByText('Hello there').find((node) => node.getAttribute('aria-hidden') === 'true');
    expect(visible).toBeDefined();
    expect(visible.closest('[role="presentation"]')).not.toBeNull();
    expect(screen.getByTestId('toast-status')).toHaveTextContent('Hello there');
  });

  test('closing the toast empties the regions, so a stale sentence is not announced again', async () => {
    render(
      <SnackbarProvider>
        <Trigger />
      </SnackbarProvider>
    );
    await userEvent.click(screen.getByRole('button', { name: 'fire' }));
    await waitFor(() => expect(screen.getByTestId('toast-status')).toHaveTextContent('Hello there'));
    await userEvent.click(screen.getByRole('button', { name: 'Dismiss notification' }));
    expect(screen.getByTestId('toast-status')).toBeEmptyDOMElement();
  });
});

test('Undo is described by the message it undoes, and keeps the name "Undo"', async () => {
  render(
    <SnackbarProvider>
      <Trigger options={{ actionLabel: 'Undo', onAction: jest.fn() }} />
    </SnackbarProvider>
  );
  await userEvent.click(screen.getByRole('button', { name: 'fire' }));
  const undo = await screen.findByRole('button', { name: 'Undo' });
  expect(undo).toHaveAccessibleDescription('Hello there. Undo available.');
});

test('Undo hands focus back to the page before its action runs, so a caller restoring focus does not find it on the toast', async () => {
  let activeInAction = null;
  const onAction = jest.fn(() => { activeInAction = document.activeElement; });
  render(
    <SnackbarProvider>
      <Trigger options={{ actionLabel: 'Undo', onAction }} />
    </SnackbarProvider>
  );
  await userEvent.click(screen.getByRole('button', { name: 'fire' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Undo' }));
  expect(onAction).toHaveBeenCalledTimes(1);
  expect(activeInAction).toBe(document.body);
});

test('the same sentence twice in a row clears the region first, so it is a change to announce again', async () => {
  render(
    <SnackbarProvider>
      <Trigger />
    </SnackbarProvider>
  );
  const status = screen.getByTestId('toast-status');
  await userEvent.click(screen.getByRole('button', { name: 'fire' }));
  expect(status).toHaveTextContent('Hello there');
  await userEvent.click(screen.getByRole('button', { name: 'fire' }));
  expect(status).toBeEmptyDOMElement();
  await waitFor(() => expect(status).toHaveTextContent('Hello there'));
});

describe('inside a modal (#3446)', () => {
  function InDialog({ options }) {
    return (
      <Dialog open transitionDuration={0}>
        <Trigger options={options} />
      </Dialog>
    );
  }

  test('a toast raised in an open dialog sits inside it, outside every aria-hidden subtree', async () => {
    render(
      <SnackbarProvider>
        <InDialog options={{ actionLabel: 'Undo', onAction: jest.fn() }} />
      </SnackbarProvider>
    );
    await userEvent.click(screen.getByRole('button', { name: 'fire' }));
    const undo = await screen.findByRole('button', { name: 'Undo' });
    const dialog = screen.getByRole('dialog');
    const status = screen.getByTestId('toast-status');
    const alert = screen.getByTestId('toast-alert');
    expect(undo.closest('[role="dialog"]')).toBe(dialog);
    expect(status.closest('[role="dialog"]')).toBe(dialog);
    expect(alert.closest('[role="dialog"]')).toBe(dialog);
    for (const node of [undo, status, alert]) expect(node.closest('[aria-hidden="true"]')).toBeNull();
    await waitFor(() => expect(status).toHaveTextContent('Hello there. Undo available.'));
    await waitFor(() => expect(undo).toHaveAccessibleDescription('Hello there. Undo available.'));
  });

  test('a toast raised by a button that also closes the dialog stays up, and returns to the page', async () => {
    const onAction = jest.fn();
    function AddFlow() {
      const notify = useSnackbar();
      const [open, setOpen] = React.useState(true);
      return (
        <Dialog open={open} transitionDuration={0}>
          <button onClick={() => { notify('Hello there', { actionLabel: 'Undo', onAction }); setOpen(false); }}>fire</button>
        </Dialog>
      );
    }
    render(
      <SnackbarProvider>
        <AddFlow />
      </SnackbarProvider>
    );
    await userEvent.click(screen.getByRole('button', { name: 'fire' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    const undo = screen.getByRole('button', { name: 'Undo' });
    expect(undo.closest('[role="dialog"]')).toBeNull();
    expect(onAction).not.toHaveBeenCalled();
    await userEvent.click(undo);
    expect(onAction).toHaveBeenCalledTimes(1);
  });

  test('a toast raised as its dialog starts to close is back on the page, with its text set there', async () => {
    function ClosingFlow() {
      const notify = useSnackbar();
      const [open, setOpen] = React.useState(true);
      return (
        <Dialog open={open}>
          <button onClick={() => { notify('Hello there', { actionLabel: 'Undo', onAction: jest.fn() }); setOpen(false); }}>fire</button>
        </Dialog>
      );
    }
    render(
      <SnackbarProvider>
        <ClosingFlow />
      </SnackbarProvider>
    );
    await userEvent.click(screen.getByRole('button', { name: 'fire' }));
    const status = screen.getByTestId('toast-status');
    expect(status.closest('[aria-hidden="true"]')).toBeNull();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(status.closest('[role="dialog"]')).toBeNull();
    await waitFor(() => expect(status).toHaveTextContent('Hello there. Undo available.'));
    expect(document.body).toContainElement(status);
  });

  test('a toast raised from a dialog stacked over another sits in the top one', async () => {
    const onAction = jest.fn();
    function Stacked() {
      const [second, setSecond] = React.useState(false);
      return (
        <>
          <Dialog open transitionDuration={0}>
            <button onClick={() => setSecond(true)}>open second</button>
          </Dialog>
          <Dialog open={second} transitionDuration={0}>
            <Trigger options={{ actionLabel: 'Undo', onAction }} />
          </Dialog>
        </>
      );
    }
    render(
      <SnackbarProvider>
        <Stacked />
      </SnackbarProvider>
    );
    await userEvent.click(screen.getByRole('button', { name: 'open second' }));
    await userEvent.click(await screen.findByRole('button', { name: 'fire' }));
    const undo = await screen.findByRole('button', { name: 'Undo' });
    expect(undo.closest('[role="dialog"]')).toBe(screen.getByRole('dialog'));
  });

  test('with no modal, or a modal with no dialog element, the toast stays out of any dialog and throws nothing', async () => {
    // A modal with no dialog element and no dialog beneath it leaves the toast inline: nothing can host it (#3456 ruling). This asserts only that nothing throws.
    const { unmount } = render(
      <SnackbarProvider>
        <Trigger />
      </SnackbarProvider>
    );
    await userEvent.click(screen.getByRole('button', { name: 'fire' }));
    expect(screen.getByTestId('toast-status').closest('[role="dialog"]')).toBeNull();
    unmount();
    render(
      <SnackbarProvider>
        <Modal open>
          <div>
            <Trigger />
          </div>
        </Modal>
      </SnackbarProvider>
    );
    await userEvent.click(screen.getByRole('button', { name: 'fire' }));
    await waitFor(() => expect(screen.getByTestId('toast-status')).toHaveTextContent('Hello there'));
    expect(screen.getByTestId('toast-status').closest('[role="dialog"]')).toBeNull();
  });

  test('a toast in a dialog stacked over another moves to the lower one when the top closes, and is announced again', async () => {
    const onAction = jest.fn();
    function Stacked() {
      const notify = useSnackbar();
      const [second, setSecond] = React.useState(false);
      return (
        <>
          <Dialog open transitionDuration={0}>
            <button onClick={() => setSecond(true)}>open second</button>
          </Dialog>
          <Dialog open={second} transitionDuration={0}>
            <button onClick={() => notify('Hello there', { actionLabel: 'Undo', onAction })}>fire</button>
            <button onClick={() => setSecond(false)}>close second</button>
          </Dialog>
        </>
      );
    }
    render(
      <SnackbarProvider>
        <Stacked />
      </SnackbarProvider>
    );
    await userEvent.click(screen.getByRole('button', { name: 'open second' }));
    await userEvent.click(await screen.findByRole('button', { name: 'fire' }));
    const status = screen.getByTestId('toast-status');
    await waitFor(() => expect(status).toHaveTextContent('Hello there. Undo available.'));
    const records = [];
    const observer = new MutationObserver((list) => records.push(...list));
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    await userEvent.click(screen.getByRole('button', { name: 'close second' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'close second' })).not.toBeInTheDocument());
    await waitFor(() => expect(status).toBeEmptyDOMElement());
    await waitFor(() => expect(status).toHaveTextContent('Hello there. Undo available.'));
    records.push(...observer.takeRecords());
    observer.disconnect();
    const undo = screen.getByRole('button', { name: 'Undo' });
    const alert = screen.getByTestId('toast-alert');
    expect(status.closest('[role="dialog"]')).toBe(screen.getByRole('dialog'));
    for (const node of [undo, status, alert]) expect(node.closest('[aria-hidden="true"]')).toBeNull();
    const moved = records.findIndex((r) => Array.from(r.addedNodes).some((n) => n.contains(status)));
    const texted = records.findIndex((r, i) => i > moved && (r.target === status || r.target.parentNode === status));
    expect(moved).toBeGreaterThanOrEqual(0);
    expect(texted).toBeGreaterThan(moved);
    await userEvent.click(undo);
    expect(onAction).toHaveBeenCalledTimes(1);
  });

  test('a toast in a drawer is back on the page as the drawer starts to close, with no DOM change to mark it', async () => {
    function DrawerFlow() {
      const notify = useSnackbar();
      const [open, setOpen] = React.useState(true);
      return (
        <Drawer open={open} anchor="right" PaperProps={{ role: 'dialog' }}>
          <button onClick={() => notify('Hello there', { actionLabel: 'Undo', onAction: jest.fn() })}>fire</button>
          <button onClick={() => setOpen(false)}>close drawer</button>
        </Drawer>
      );
    }
    render(
      <SnackbarProvider>
        <DrawerFlow />
      </SnackbarProvider>
    );
    await userEvent.click(screen.getByRole('button', { name: 'fire' }));
    const status = screen.getByTestId('toast-status');
    await waitFor(() => expect(status).toHaveTextContent('Hello there. Undo available.'));
    expect(status.closest('[role="dialog"]')).toBe(screen.getByRole('dialog'));
    await userEvent.click(screen.getByRole('button', { name: 'close drawer' }));
    expect(status.closest('[aria-hidden="true"]')).toBeNull();
  });

  test('a toast in a dialog moves to a dialog opened over it, which hides the first', async () => {
    function OverFirst() {
      const notify = useSnackbar();
      const [second, setSecond] = React.useState(false);
      return (
        <>
          <Dialog open transitionDuration={0}>
            <button onClick={() => notify('Hello there', { actionLabel: 'Undo', onAction: jest.fn() })}>fire</button>
            <button onClick={() => setSecond(true)}>open second</button>
          </Dialog>
          <Dialog open={second} transitionDuration={0}>
            <button>inside second</button>
          </Dialog>
        </>
      );
    }
    render(
      <SnackbarProvider>
        <OverFirst />
      </SnackbarProvider>
    );
    await userEvent.click(screen.getByRole('button', { name: 'fire' }));
    const status = screen.getByTestId('toast-status');
    await waitFor(() => expect(status).toHaveTextContent('Hello there. Undo available.'));
    await userEvent.click(screen.getByRole('button', { name: 'open second' }));
    await waitFor(() => expect(status.closest('[role="dialog"]')).toBe(screen.getByRole('dialog')));
    expect(status.closest('[aria-hidden="true"]')).toBeNull();
  });

  test('the region is empty as the toast moves into the dialog, and its text lands after the region is there', async () => {
    render(
      <SnackbarProvider>
        <InDialog options={{ actionLabel: 'Undo', onAction: jest.fn() }} />
      </SnackbarProvider>
    );
    const records = [];
    const observer = new MutationObserver((list) => records.push(...list));
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    const status = screen.getByTestId('toast-status');
    // Synchronous, so the 120 ms delay cannot elapse before the assertion.
    act(() => {
      screen.getByRole('button', { name: 'fire' }).click();
    });
    expect(status).toBeEmptyDOMElement();
    expect(status.closest('[role="dialog"]')).toBe(screen.getByRole('dialog'));
    await waitFor(() => expect(status).toHaveTextContent('Hello there. Undo available.'));
    records.push(...observer.takeRecords());
    observer.disconnect();
    const moved = records.findIndex((r) => Array.from(r.addedNodes).some((n) => n.contains(status)));
    const texted = records.findIndex((r) => r.target === status || r.target.parentNode === status);
    expect(moved).toBeGreaterThanOrEqual(0);
    expect(texted).toBeGreaterThan(moved);
  });
});

describe('modal opened after, popover over a dialog (#3456)', () => {
  // A Dialog with a fire button, and a Menu anchored on that button, open while menuOpen is set.
  function MenuFlow({ menuOpen, onAction }) {
    const notify = useSnackbar();
    const [anchor, setAnchor] = React.useState(null);
    return (
      <Dialog open transitionDuration={0}>
        <button ref={setAnchor} onClick={() => notify('Hello there', { actionLabel: 'Undo', onAction })}>fire</button>
        <Menu open={menuOpen && Boolean(anchor)} anchorEl={anchor} transitionDuration={0}>
          <MenuItem>Item</MenuItem>
        </Menu>
      </Dialog>
    );
  }

  function DialogFlow({ dialogOpen, onAction }) {
    return (
      <Dialog open={dialogOpen} transitionDuration={0}>
        <Trigger options={{ actionLabel: 'Undo', onAction }} />
      </Dialog>
    );
  }

  // A fire button on the page, and a Dialog that opens and closes by prop.
  function LaterFlow({ dialogOpen, onAction }) {
    const notify = useSnackbar();
    return (
      <>
        <button onClick={() => notify('Hello there', { actionLabel: 'Undo', onAction })}>fire</button>
        <Dialog open={dialogOpen} transitionDuration={0}>
          <p>Nothing to do</p>
        </Dialog>
      </>
    );
  }

  // One pair of regions however many times the toast moved (#3456 (C)).
  function expectOneRegionPair() {
    expect(screen.getAllByTestId('toast-status')).toHaveLength(1);
    expect(screen.getAllByTestId('toast-alert')).toHaveLength(1);
  }

  // Each node sits in the dialog and outside every aria-hidden subtree, so it is announced and reachable.
  function expectReachableIn(dialog, nodes) {
    for (const node of nodes) {
      expect(node.closest('[role="dialog"]')).toBe(dialog);
      expect(node.closest('[aria-hidden="true"]')).toBeNull();
    }
  }

  test('(A) a toast raised while a Menu is open over a dialog sits in that dialog, and is reachable once the Menu closes', async () => {
    const onAction = jest.fn();
    const { rerender } = render(
      <SnackbarProvider>
        <MenuFlow menuOpen onAction={onAction} />
      </SnackbarProvider>
    );
    await screen.findByRole('menu');
    // The open Menu hides the Dialog, so userEvent and role queries cannot reach the fire button.
    fireEvent.click(screen.getByText('fire'));
    expectOneRegionPair();
    rerender(
      <SnackbarProvider>
        <MenuFlow menuOpen={false} onAction={onAction} />
      </SnackbarProvider>
    );
    const undo = await screen.findByRole('button', { name: 'Undo' });
    expectReachableIn(screen.getByRole('dialog'), [undo, screen.getByTestId('toast-status'), screen.getByTestId('toast-alert')]);
    expectOneRegionPair();
    await userEvent.click(undo);
    expect(onAction).toHaveBeenCalledTimes(1);
  });

  test('(A2) a toast raised in the dialog stays there when a Menu opens over it, and is reachable once the Menu closes', async () => {
    const onAction = jest.fn();
    const { rerender } = render(
      <SnackbarProvider>
        <MenuFlow menuOpen={false} onAction={onAction} />
      </SnackbarProvider>
    );
    const dialog = screen.getByRole('dialog');
    await userEvent.click(screen.getByRole('button', { name: 'fire' }));
    await screen.findByRole('button', { name: 'Undo' });
    rerender(
      <SnackbarProvider>
        <MenuFlow menuOpen onAction={onAction} />
      </SnackbarProvider>
    );
    await screen.findByRole('menu');
    expect(screen.getByTestId('toast-status').closest('[role="dialog"]')).toBe(dialog);
    expectOneRegionPair();
    rerender(
      <SnackbarProvider>
        <MenuFlow menuOpen={false} onAction={onAction} />
      </SnackbarProvider>
    );
    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument());
    const undo = screen.getByRole('button', { name: 'Undo' });
    expectReachableIn(dialog, [undo, screen.getByTestId('toast-status'), screen.getByTestId('toast-alert')]);
    expectOneRegionPair();
    await userEvent.click(undo);
    expect(onAction).toHaveBeenCalledTimes(1);
  });

  test('(B) a toast raised before a dialog opens moves into it, re-announces, and goes back to the page when the dialog closes', async () => {
    const onAction = jest.fn();
    const { rerender } = render(
      <SnackbarProvider>
        <LaterFlow dialogOpen={false} onAction={onAction} />
      </SnackbarProvider>
    );
    await userEvent.click(screen.getByRole('button', { name: 'fire' }));
    const status = screen.getByTestId('toast-status');
    await waitFor(() => expect(status).toHaveTextContent('Hello there. Undo available.'));
    const records = [];
    const observer = new MutationObserver((list) => records.push(...list));
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    rerender(
      <SnackbarProvider>
        <LaterFlow dialogOpen onAction={onAction} />
      </SnackbarProvider>
    );
    const undo = await screen.findByRole('button', { name: 'Undo' });
    expectReachableIn(screen.getByRole('dialog'), [undo, status, screen.getByTestId('toast-alert')]);
    expectOneRegionPair();
    expect(onAction).not.toHaveBeenCalled();
    // The move clears the region, then sets its sentence again after a beat.
    await waitFor(() => expect(status).toBeEmptyDOMElement());
    await waitFor(() => expect(status).toHaveTextContent('Hello there. Undo available.'));
    records.push(...observer.takeRecords());
    observer.disconnect();
    expect(records.some((r) => r.target === status || r.target.parentNode === status)).toBe(true);
    rerender(
      <SnackbarProvider>
        <LaterFlow dialogOpen={false} onAction={onAction} />
      </SnackbarProvider>
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    const back = screen.getByRole('button', { name: 'Undo' });
    expect(back.closest('[role="dialog"]')).toBeNull();
    expect(onAction).not.toHaveBeenCalled();
    expectOneRegionPair();
    await userEvent.click(back);
    expect(onAction).toHaveBeenCalledTimes(1);
  });

  test('(D) a toast dismissed in a dialog stays watched, so the regions come back to the page when the dialog closes', async () => {
    const onAction = jest.fn();
    const { rerender } = render(
      <SnackbarProvider>
        <DialogFlow dialogOpen onAction={onAction} />
      </SnackbarProvider>
    );
    await userEvent.click(screen.getByRole('button', { name: 'fire' }));
    const status = screen.getByTestId('toast-status');
    await userEvent.click(await screen.findByRole('button', { name: 'Dismiss notification' }));
    rerender(
      <SnackbarProvider>
        <DialogFlow dialogOpen={false} onAction={onAction} />
      </SnackbarProvider>
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(document.body).toContainElement(status);
    expect(status.closest('[aria-hidden="true"]')).toBeNull();
    expectOneRegionPair();
  });

  test('(E) a toast raised while a Menu is open over a dialog is said again once the Menu closes and the dialog is shown', async () => {
    const onAction = jest.fn();
    const { rerender } = render(
      <SnackbarProvider>
        <MenuFlow menuOpen onAction={onAction} />
      </SnackbarProvider>
    );
    await screen.findByRole('menu');
    fireEvent.click(screen.getByText('fire'));
    const status = screen.getByTestId('toast-status');
    await waitFor(() => expect(status).toHaveTextContent('Hello there. Undo available.'));
    // The text landed while the Dialog was hidden under the open Menu, so a screen reader missed it.
    expect(status.closest('[aria-hidden="true"]')).not.toBeNull();
    const records = [];
    const observer = new MutationObserver((list) => records.push(...list));
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    rerender(
      <SnackbarProvider>
        <MenuFlow menuOpen={false} onAction={onAction} />
      </SnackbarProvider>
    );
    await waitFor(() => expect(status).toBeEmptyDOMElement());
    await waitFor(() => expect(status).toHaveTextContent('Hello there. Undo available.'));
    records.push(...observer.takeRecords());
    observer.disconnect();
    expect(records.some((r) => r.target === status || r.target.parentNode === status)).toBe(true);
    expect(status.closest('[aria-hidden="true"]')).toBeNull();
    expectOneRegionPair();
  });
});

// A closed keepMounted Drawer, as ChatLauncher renders below sm: its paper is role dialog and it hides nothing.
describe('a closed keepMounted drawer (#3459)', () => {
  // The real provider's notify, handed out so a case can raise a toast while a Dialog is open over the page.
  const handle = {};
  function NotifyHandle() {
    handle.notify = useSnackbar();
    return null;
  }
  function Overlays({ dialogOpen = false, drawerMounted = true, drawerOpen = false }) {
    return (
      <>
        <Dialog open={dialogOpen} transitionDuration={0}>
          <button>inside dialog</button>
        </Dialog>
        {drawerMounted && (
          <Drawer variant="temporary" open={drawerOpen} ModalProps={{ keepMounted: true }} PaperProps={{ role: 'dialog' }}>
            <button>inside drawer</button>
          </Drawer>
        )}
      </>
    );
  }
  const tree = (props) => (
    <SnackbarProvider>
      <NotifyHandle />
      <Overlays {...props} />
    </SnackbarProvider>
  );
  const modalRoots = () => Array.from(document.querySelectorAll('.MuiModal-root'));

  test('(A) a toast raised with no dialog open is not hosted in the closed drawer a closed dialog left behind', async () => {
    const view = render(tree({ dialogOpen: true, drawerMounted: false }));
    view.rerender(tree({ dialogOpen: true, drawerMounted: true }));
    view.rerender(tree({ dialogOpen: false, drawerMounted: true }));
    await waitFor(() => expect(modalRoots()).toHaveLength(1));
    // Precondition: MUI left the drawer root with no aria-hidden. A failure here is bad setup, not a passing fix.
    expect(modalRoots()[0]).not.toHaveAttribute('aria-hidden');
    act(() => handle.notify('Saved'));
    const status = screen.getByTestId('toast-status');
    expect(status.closest('[role="dialog"]')).toBeNull();
    expect(status.closest('.MuiModal-root')).toBeNull();
  });

  test('(B) a toast raised over an open dialog goes back to the page when that dialog closes, not into the closed drawer', async () => {
    const view = render(tree({ dialogOpen: true, drawerMounted: false }));
    view.rerender(tree({ dialogOpen: true, drawerMounted: true }));
    act(() => handle.notify('Saved'));
    const status = screen.getByTestId('toast-status');
    expect(status.closest('[role="dialog"]')).toBe(screen.getByRole('dialog'));
    view.rerender(tree({ dialogOpen: false, drawerMounted: true }));
    await waitFor(() => expect(modalRoots()).toHaveLength(1));
    await waitFor(() => expect(status.closest('.MuiModal-root')).toBeNull());
    expect(status.closest('[role="dialog"]')).toBeNull();
  });

  test('(C) a toast raised over an open dialog is hosted in that dialog, past a closed drawer that mounted under it', () => {
    const view = render(tree({ dialogOpen: true, drawerMounted: false }));
    view.rerender(tree({ dialogOpen: true, drawerMounted: true }));
    // Precondition: the drawer root is still aria-hidden, as MUI leaves a closed modal that mounted under an open one.
    expect(modalRoots()[1]).toHaveAttribute('aria-hidden', 'true');
    act(() => handle.notify('Saved'));
    const status = screen.getByTestId('toast-status');
    expect(status.closest('[role="dialog"]')).toBe(screen.getByRole('dialog'));
  });

  test('(D) a toast raised while the drawer is open is hosted in it, and goes back to the page once the drawer has exited', async () => {
    const view = render(tree({ drawerOpen: true }));
    act(() => handle.notify('Saved'));
    const status = screen.getByTestId('toast-status');
    expect(status.closest('[role="dialog"]')).toBe(screen.getByRole('dialog'));
    view.rerender(tree({ drawerOpen: false }));
    await waitFor(() => expect(modalRoots()[0]).toHaveClass('MuiModal-hidden'));
    expect(status.closest('.MuiModal-root')).toBeNull();
  });

  test('(E) a toast on the page moves into the chat drawer when it opens, and back when it closes', async () => {
    const view = render(tree({ drawerOpen: false }));
    act(() => handle.notify('Saved'));
    const status = screen.getByTestId('toast-status');
    expect(status.closest('.MuiModal-root')).toBeNull();
    view.rerender(tree({ drawerOpen: true }));
    await waitFor(() => expect(status.closest('[role="dialog"]')).toBe(screen.getByRole('dialog')));
    view.rerender(tree({ drawerOpen: false }));
    await waitFor(() => expect(status.closest('.MuiModal-root')).toBeNull());
  });

  test('(F) a toast in a drawer that closes over an open dialog moves into the dialog once the drawer has exited', async () => {
    const view = render(tree({ dialogOpen: true, drawerOpen: false }));
    view.rerender(tree({ dialogOpen: true, drawerOpen: true }));
    const drawerRoot = screen.getByText('inside drawer', { hidden: true }).closest('.MuiModal-root');
    const dialogRoot = screen.getByText('inside dialog', { hidden: true }).closest('.MuiModal-root');
    // Precondition: the open drawer hides the Dialog beneath it.
    expect(dialogRoot).toHaveAttribute('aria-hidden', 'true');
    // A 60 s dwell keeps the toast up across the whole waitFor window, so no auto-hide moves it.
    act(() => handle.notify('Saved', { duration: 60000 }));
    const status = screen.getByTestId('toast-status');
    // Precondition: the toast is hosted in the drawer paper.
    expect(status.closest('.MuiModal-root')).toBe(drawerRoot);
    view.rerender(tree({ dialogOpen: true, drawerOpen: false }));
    await waitFor(() => expect(drawerRoot).toHaveClass('MuiModal-hidden'));
    await waitFor(() => expect(status.closest('.MuiModal-root')).toBe(dialogRoot));
    expect(status.closest('[aria-hidden="true"]')).toBeNull();
    expect(screen.getAllByTestId('toast-status')).toHaveLength(1);
    expect(screen.getAllByTestId('toast-alert')).toHaveLength(1);
  });
});
