import React from 'react';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import renderWithProviders from '../../test-utils/renderWithProviders';
import apiClient, { currentSession } from '../../api/apiClient';
import { claimDevice, readDeviceCopy, saveDeviceCopy, startDeviceSession } from '../../lib/deviceCopy';
import { invalidate } from '../../lib/resourceCache';
import NotificationPrefs from './NotificationPrefs';

jest.mock('../../api/apiClient', () => ({
  __esModule: true,
  default: { get: jest.fn(), put: jest.fn(), post: jest.fn(), delete: jest.fn() },
  currentSession: jest.fn(() => 1),
}));

beforeEach(() => {
  currentSession.mockReturnValue(1);
  // A device copy is read or written only for the viewer that holds the device (ADR 0074).
  startDeviceSession();
  invalidate(undefined, { reload: false });
  window.localStorage.clear();
  claimDevice({ id: 1 });
});

afterEach(() => {
  jest.clearAllMocks();
  delete navigator.serviceWorker;
  delete window.PushManager;
  delete window.Notification;
});

// Stubs the two browser APIs the push section feature-detects, plus the
// service-worker registration's pushManager (getSubscription/subscribe).
function mockPushSupport({ existingSubscription = null, subscribeResolves } = {}) {
  const pushManager = {
    getSubscription: jest.fn(() => Promise.resolve(existingSubscription)),
    subscribe: jest.fn(() => Promise.resolve(subscribeResolves || existingSubscription)),
  };
  Object.defineProperty(window.navigator, 'serviceWorker', {
    value: { ready: Promise.resolve({ pushManager }) },
    configurable: true,
  });
  window.PushManager = function PushManager() {};
  window.Notification = { requestPermission: jest.fn(() => Promise.resolve('granted')) };
  return { pushManager };
}

const withPushKey = (key, prefs = defaultPrefs) => (url) => {
  if (url === '/api/notifications/push-public-key') {
    return Promise.resolve({ data: { publicKey: key } });
  }
  return Promise.resolve({ data: prefs });
};

const defaultPrefs = {
  lineupReminder: true,
  irAlerts: false,
  waiverResults: false,
  weeklyRecap: true,
  tradeOffers: false,
  injuryAlerts: true,
  scoreUpdates: false,
};

test('loads preferences on mount and renders a labeled switch for each', async () => {
  apiClient.get.mockResolvedValue({ data: defaultPrefs });

  renderWithProviders(<NotificationPrefs />);

  expect(await screen.findByLabelText('Lineup reminders')).toBeChecked();
  expect(screen.getByLabelText('IR eligibility alerts')).not.toBeChecked();
  expect(screen.getByLabelText('Waiver results')).not.toBeChecked();
  expect(screen.getByLabelText('Weekly recap')).toBeChecked();
  expect(screen.getByLabelText('Trade offers')).not.toBeChecked();
  expect(screen.getByLabelText('Injury alerts')).toBeChecked();
  expect(screen.getByLabelText('Score updates')).not.toBeChecked();
  expect(apiClient.get).toHaveBeenCalledWith('/api/notifications/prefs');
});

test('the injury alerts and score updates toggles carry their helper text and PUT their keys', async () => {
  apiClient.get.mockResolvedValue({ data: defaultPrefs });
  apiClient.put.mockResolvedValue({ data: { ...defaultPrefs, scoreUpdates: true } });

  renderWithProviders(<NotificationPrefs />);

  expect(await screen.findByLabelText('Injury alerts')).toHaveAccessibleDescription(
    'A player on one of your rosters changes injury designation'
  );
  const scores = screen.getByLabelText('Score updates');
  expect(scores).toHaveAccessibleDescription('Your matchup when the lead changes and when it is over');

  await userEvent.click(scores);

  expect(apiClient.put).toHaveBeenCalledWith('/api/notifications/prefs', { prefs: { scoreUpdates: true } });
});

test('the Banter toggle carries its helper text and PUTs { banter: false } when switched off', async () => {
  apiClient.get.mockResolvedValue({ data: { ...defaultPrefs, banter: true } });
  apiClient.put.mockResolvedValue({ data: { ...defaultPrefs, banter: false } });

  renderWithProviders(<NotificationPrefs />);

  const banter = await screen.findByLabelText('Banter in notifications');
  expect(banter).toBeChecked();
  expect(banter).toHaveAccessibleDescription(
    'A washed-up football legend comments on your alerts. Off gives you the plain facts.'
  );

  await userEvent.click(banter);

  expect(apiClient.put).toHaveBeenCalledWith('/api/notifications/prefs', { prefs: { banter: false } });
});

test('toggling a switch PUTs the correct partial body and disables it while saving', async () => {
  apiClient.get.mockResolvedValue({ data: defaultPrefs });
  let resolvePut;
  apiClient.put.mockReturnValue(
    new Promise((resolve) => {
      resolvePut = resolve;
    })
  );

  renderWithProviders(<NotificationPrefs />);
  const waiverSwitch = await screen.findByLabelText('Waiver results');

  await userEvent.click(waiverSwitch);

  expect(apiClient.put).toHaveBeenCalledWith('/api/notifications/prefs', {
    prefs: { waiverResults: true },
  });
  expect(waiverSwitch).toBeChecked();
  expect(waiverSwitch).toBeDisabled();

  resolvePut({ data: { ...defaultPrefs, waiverResults: true } });
  await waitFor(() => expect(waiverSwitch).not.toBeDisabled());
  expect(waiverSwitch).toBeChecked();
});

test('reverts the toggle and shows an error alert when the PUT fails', async () => {
  apiClient.get.mockResolvedValue({ data: defaultPrefs });
  apiClient.put.mockRejectedValue({ response: { data: { error: 'save failed' } } });

  renderWithProviders(<NotificationPrefs />);
  const waiverSwitch = await screen.findByLabelText('Waiver results');

  await userEvent.click(waiverSwitch);

  expect(await screen.findByText('save failed')).toBeInTheDocument();
  await waitFor(() => expect(waiverSwitch).not.toBeChecked());
  expect(waiverSwitch).not.toBeDisabled();
});

describe('push notifications section', () => {
  test('is absent when the browser has no serviceWorker/PushManager support', async () => {
    apiClient.get.mockResolvedValue({ data: defaultPrefs });

    renderWithProviders(<NotificationPrefs />);

    await screen.findByLabelText('Lineup reminders');
    expect(screen.queryByLabelText('Push notifications on this device')).not.toBeInTheDocument();
    expect(apiClient.get).not.toHaveBeenCalledWith('/api/notifications/push-public-key');
  });

  describe('iOS Home Screen hint', () => {
    const IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1';
    const setUserAgent = (ua) => Object.defineProperty(window.navigator, 'userAgent', { value: ua, configurable: true });
    const HINT = /need the app on your Home Screen/;
    const originalUa = window.navigator.userAgent;
    afterEach(() => setUserAgent(originalUa));

    test('replaces the subscribe switch on iPhone when PushManager and Notification are missing', async () => {
      setUserAgent(IPHONE_UA);
      apiClient.get.mockImplementation(withPushKey('BEl6test'));

      renderWithProviders(<NotificationPrefs />);

      expect(await screen.findByText(HINT)).toBeInTheDocument();
      expect(screen.queryByLabelText('Push notifications on this device')).not.toBeInTheDocument();
    });

    test('shows the hint and no switch when PushManager exists but Notification is missing', async () => {
      setUserAgent(IPHONE_UA);
      mockPushSupport();
      delete window.Notification;
      apiClient.get.mockImplementation(withPushKey('BEl6test'));

      renderWithProviders(<NotificationPrefs />);

      expect(await screen.findByText(HINT)).toBeInTheDocument();
      expect(screen.queryByLabelText('Push notifications on this device')).not.toBeInTheDocument();
    });

    test('shows the subscribe switch and no hint when push APIs are present', async () => {
      setUserAgent(IPHONE_UA);
      mockPushSupport();
      apiClient.get.mockImplementation(withPushKey('BEl6test'));

      renderWithProviders(<NotificationPrefs />);

      expect(await screen.findByLabelText('Push notifications on this device')).toBeInTheDocument();
      expect(screen.queryByText(HINT)).not.toBeInTheDocument();
    });
  });

  test('is absent when the server has no VAPID key configured', async () => {
    mockPushSupport();
    apiClient.get.mockImplementation(withPushKey(null));

    renderWithProviders(<NotificationPrefs />);

    await screen.findByLabelText('Lineup reminders');
    await waitFor(() =>
      expect(apiClient.get).toHaveBeenCalledWith('/api/notifications/push-public-key')
    );
    expect(screen.queryByLabelText('Push notifications on this device')).not.toBeInTheDocument();
  });

  test('shows an unchecked switch when supported and a key is configured, off', async () => {
    mockPushSupport({ existingSubscription: null });
    apiClient.get.mockImplementation(withPushKey('fake-public-key'));

    renderWithProviders(<NotificationPrefs />);

    expect(await screen.findByLabelText('Push notifications on this device')).not.toBeChecked();
  });

  test('shows a checked switch when a subscription already exists', async () => {
    mockPushSupport({
      existingSubscription: { endpoint: 'https://push.example.com/existing' },
    });
    apiClient.get.mockImplementation(withPushKey('fake-public-key'));

    renderWithProviders(<NotificationPrefs />);

    expect(await screen.findByLabelText('Push notifications on this device')).toBeChecked();
  });

  test('enabling requests permission, subscribes, and POSTs the subscription JSON', async () => {
    const { pushManager } = mockPushSupport({
      existingSubscription: null,
      subscribeResolves: {
        endpoint: 'https://push.example.com/new',
        toJSON: () => ({ endpoint: 'https://push.example.com/new', keys: { p256dh: 'x', auth: 'y' } }),
      },
    });
    apiClient.get.mockImplementation(withPushKey('fake-public-key'));
    apiClient.post.mockResolvedValue({ status: 201, data: {} });

    renderWithProviders(<NotificationPrefs />);
    const pushSwitch = await screen.findByLabelText('Push notifications on this device');
    expect(pushSwitch).not.toBeChecked();

    await userEvent.click(pushSwitch);

    await waitFor(() => expect(pushSwitch).toBeChecked());
    expect(window.Notification.requestPermission).toHaveBeenCalled();
    expect(pushManager.subscribe).toHaveBeenCalledWith({
      userVisibleOnly: true,
      applicationServerKey: expect.any(Uint8Array),
    });
    expect(apiClient.post).toHaveBeenCalledWith('/api/notifications/push-subscribe', {
      subscription: { endpoint: 'https://push.example.com/new', keys: { p256dh: 'x', auth: 'y' } },
    });
  });

  test('disabling unsubscribes locally and DELETEs the endpoint', async () => {
    const unsubscribe = jest.fn(() => Promise.resolve(true));
    mockPushSupport({
      existingSubscription: { endpoint: 'https://push.example.com/existing', unsubscribe },
    });
    apiClient.get.mockImplementation(withPushKey('fake-public-key'));
    apiClient.delete.mockResolvedValue({ status: 200, data: { ok: true } });

    renderWithProviders(<NotificationPrefs />);
    const pushSwitch = await screen.findByLabelText('Push notifications on this device');
    expect(pushSwitch).toBeChecked();

    await userEvent.click(pushSwitch);

    await waitFor(() => expect(pushSwitch).not.toBeChecked());
    expect(unsubscribe).toHaveBeenCalled();
    expect(apiClient.delete).toHaveBeenCalledWith('/api/notifications/push-subscribe', {
      data: { endpoint: 'https://push.example.com/existing' },
    });
  });

  test('offers a test alert only while this device is subscribed, and POSTs it on click', async () => {
    mockPushSupport({
      existingSubscription: { endpoint: 'https://push.example.com/existing', unsubscribe: jest.fn() },
    });
    apiClient.get.mockImplementation(withPushKey('fake-public-key'));
    apiClient.post.mockResolvedValue({ data: { sent: 1, situation: 'tied', banter: 'Tied.' } });

    renderWithProviders(<NotificationPrefs />);
    const button = await screen.findByRole('button', { name: 'Send a test alert' });

    await userEvent.click(button);

    expect(apiClient.post).toHaveBeenCalledWith('/api/notifications/push-test');
    expect(await screen.findByTestId('push-test-result')).toHaveTextContent('Sent. Check this device.');
  });

  test('tells the manager when the test alert found no subscribed device', async () => {
    mockPushSupport({
      existingSubscription: { endpoint: 'https://push.example.com/existing', unsubscribe: jest.fn() },
    });
    apiClient.get.mockImplementation(withPushKey('fake-public-key'));
    apiClient.post.mockResolvedValue({ data: { sent: 0, situation: 'tied', banter: 'Tied.' } });

    renderWithProviders(<NotificationPrefs />);
    await userEvent.click(await screen.findByRole('button', { name: 'Send a test alert' }));

    expect(await screen.findByTestId('push-test-result')).toHaveTextContent('No subscribed device found');
  });

  test('hides the test alert button while push is off on this device', async () => {
    mockPushSupport({ existingSubscription: null });
    apiClient.get.mockImplementation(withPushKey('fake-public-key'));

    renderWithProviders(<NotificationPrefs />);
    await screen.findByLabelText('Push notifications on this device');

    expect(screen.queryByRole('button', { name: 'Send a test alert' })).not.toBeInTheDocument();
  });

  test('reverts and shows an alert when enabling fails (permission denied)', async () => {
    mockPushSupport({ existingSubscription: null });
    window.Notification.requestPermission = jest.fn(() => Promise.resolve('denied'));
    apiClient.get.mockImplementation(withPushKey('fake-public-key'));

    renderWithProviders(<NotificationPrefs />);
    const pushSwitch = await screen.findByLabelText('Push notifications on this device');

    await userEvent.click(pushSwitch);

    expect(await screen.findByText(/permission/i)).toBeInTheDocument();
    await waitFor(() => expect(pushSwitch).not.toBeChecked());
  });
});

describe('advance reminders preference', () => {
  test('shows the switch with its helper text, bound to advanceReminder, for every Manager', async () => {
    apiClient.get.mockResolvedValue({ data: { ...defaultPrefs, advanceReminder: true } });

    renderWithProviders(<NotificationPrefs />);

    const toggle = await screen.findByLabelText('Advance reminders');
    expect(toggle).toBeChecked();
    expect(toggle).toHaveAccessibleDescription('When a league you run is ready for its next week');
  });
});

describe('playoff results preference', () => {
  test('shows the switch with its helper text, bound to playoffResult, for every Manager', async () => {
    apiClient.get.mockResolvedValue({ data: { ...defaultPrefs, playoffResult: true } });

    renderWithProviders(<NotificationPrefs />);

    const toggle = await screen.findByLabelText('Playoff results');
    expect(toggle).toBeChecked();
    expect(toggle).toHaveAccessibleDescription('When your playoff game is settled');
  });
});

describe('postgame cutscenes preference', () => {
  test('shows the toggle with its helper text, bound to postgameCutscenes', async () => {
    apiClient.get.mockResolvedValue({ data: { ...defaultPrefs, postgameCutscenes: true } });

    renderWithProviders(<NotificationPrefs />);

    const toggle = await screen.findByLabelText('Postgame cutscenes');
    expect(toggle).toBeChecked();
    expect(
      screen.getByText('A full-screen result the first time you open Home after a week is final.')
    ).toBeInTheDocument();
    expect(toggle).toHaveAccessibleDescription(
      'A full-screen result the first time you open Home after a week is final.'
    );
  });

  test('toggling it off PUTs the key and the switch stays off', async () => {
    apiClient.get.mockResolvedValue({ data: { ...defaultPrefs, postgameCutscenes: true } });
    apiClient.put.mockResolvedValue({ data: { ...defaultPrefs, postgameCutscenes: false } });

    renderWithProviders(<NotificationPrefs />);
    const toggle = await screen.findByLabelText('Postgame cutscenes');

    await userEvent.click(toggle);

    expect(apiClient.put).toHaveBeenCalledWith('/api/notifications/prefs', {
      prefs: { postgameCutscenes: false },
    });
    await waitFor(() => expect(toggle).not.toBeDisabled());
    expect(toggle).not.toBeChecked();
  });

  test('toggling it back on PUTs true', async () => {
    apiClient.get.mockResolvedValue({ data: { ...defaultPrefs, postgameCutscenes: false } });
    apiClient.put.mockResolvedValue({ data: { ...defaultPrefs, postgameCutscenes: true } });

    renderWithProviders(<NotificationPrefs />);
    const toggle = await screen.findByLabelText('Postgame cutscenes');
    expect(toggle).not.toBeChecked();

    await userEvent.click(toggle);

    expect(apiClient.put).toHaveBeenCalledWith('/api/notifications/prefs', {
      prefs: { postgameCutscenes: true },
    });
    await waitFor(() => expect(toggle).toBeChecked());
  });
});

describe('device copy of the preferences (ADR 0074)', () => {
  const copyOf = () => readDeviceCopy(['notification-prefs'])?.data;
  const pending = () => new Promise(() => {});

  test('paints the copy while the request is out: no skeleton, Lineup reminders checked', () => {
    saveDeviceCopy(['notification-prefs'], { ...defaultPrefs, lineupReminder: true });
    apiClient.get.mockReturnValue(pending());

    renderWithProviders(<NotificationPrefs />);

    expect(screen.getByLabelText('Lineup reminders')).toBeChecked();
    expect(screen.queryByTestId('page-loading')).not.toBeInTheDocument();
  });

  test('every switch is disabled while the copy is shown, and a click sends no PUT', async () => {
    saveDeviceCopy(['notification-prefs'], defaultPrefs);
    apiClient.get.mockReturnValue(pending());

    renderWithProviders(<NotificationPrefs />);

    const switches = screen.getAllByRole('checkbox');
    expect(switches.length).toBeGreaterThan(1);
    switches.forEach((sw) => expect(sw).toBeDisabled());
    // fireEvent, not userEvent: user-event refuses a disabled switch's pointer events and would never reach the handler.
    fireEvent.click(screen.getByLabelText('Waiver results'));
    expect(apiClient.put).not.toHaveBeenCalled();
  });

  test('takes the answer without a remount, and the copy holds it', async () => {
    saveDeviceCopy(['notification-prefs'], { ...defaultPrefs, lineupReminder: true });
    let resolveGet;
    apiClient.get.mockReturnValue(new Promise((resolve) => { resolveGet = resolve; }));
    renderWithProviders(<NotificationPrefs />);
    const lineup = screen.getByLabelText('Lineup reminders');
    expect(lineup).toBeDisabled();

    await act(async () => { resolveGet({ data: { ...defaultPrefs, lineupReminder: false } }); });

    expect(screen.getByLabelText('Lineup reminders')).toBe(lineup);
    expect(lineup).not.toBeChecked();
    expect(lineup).not.toBeDisabled();
    expect(copyOf().lineupReminder).toBe(false);
  });

  test('a toggle after the answer leaves the copy equal to the PUT response', async () => {
    apiClient.get.mockResolvedValue({ data: defaultPrefs });
    // The server answers something other than the optimistic flip, so the copy must follow the response.
    apiClient.put.mockResolvedValue({ data: { ...defaultPrefs, waiverResults: true, weeklyRecap: false } });
    renderWithProviders(<NotificationPrefs />);

    await userEvent.click(await screen.findByLabelText('Waiver results'));

    await waitFor(() => expect(copyOf()).toEqual({ ...defaultPrefs, waiverResults: true, weeklyRecap: false }));
  });

  test('a 500 while the copy is on screen: the error alert shows and no switch is checked', async () => {
    saveDeviceCopy(['notification-prefs'], { ...defaultPrefs, lineupReminder: true });
    apiClient.get.mockRejectedValue({ response: { status: 500, data: { error: 'boom' } } });

    renderWithProviders(<NotificationPrefs />);

    expect(await screen.findByText('boom')).toBeInTheDocument();
    screen.getAllByRole('checkbox').forEach((sw) => expect(sw).not.toBeChecked());
  });

  test('a first visit leaves a device copy of the preferences', async () => {
    apiClient.get.mockResolvedValue({ data: defaultPrefs });

    renderWithProviders(<NotificationPrefs />);

    await screen.findByLabelText('Lineup reminders');
    await waitFor(() => expect(copyOf()).toEqual(defaultPrefs));
  });

  test('two overlapping saves: a failed one rolls back only its own switch, and the other still waits for its answer', async () => {
    apiClient.get.mockResolvedValue({ data: defaultPrefs });
    let rejectWaiver;
    let resolveLineup;
    apiClient.put
      .mockImplementationOnce(() => new Promise((_, reject) => { rejectWaiver = reject; }))
      .mockImplementationOnce(() => new Promise((resolve) => { resolveLineup = resolve; }));
    renderWithProviders(<NotificationPrefs />);
    const waiver = await screen.findByLabelText('Waiver results');
    const lineup = screen.getByLabelText('Lineup reminders');

    await userEvent.click(waiver);
    await userEvent.click(lineup);

    expect(waiver).toBeChecked();
    expect(lineup).not.toBeChecked();
    expect(waiver).toBeDisabled();
    expect(lineup).toBeDisabled();
    // An unanswered flip never reaches the device copy.
    expect(copyOf()).toEqual(defaultPrefs);

    await act(async () => { rejectWaiver({ response: { data: { error: 'save failed' } } }); });

    expect(await screen.findByText('save failed')).toBeInTheDocument();
    expect(waiver).not.toBeChecked();
    expect(waiver).not.toBeDisabled();
    expect(lineup).not.toBeChecked();
    expect(lineup).toBeDisabled();

    await act(async () => { resolveLineup({ data: { ...defaultPrefs, lineupReminder: false } }); });

    expect(lineup).not.toBeChecked();
    expect(lineup).not.toBeDisabled();
    expect(copyOf()).toEqual({ ...defaultPrefs, lineupReminder: false });
  });

  describe('overlapping saves answered out of order (#3694)', () => {
    // Waiver results (off to on) is sent first, Lineup reminders (on to off) second; both PUTs are held until the test answers them.
    function holdBothSaves() {
      const held = {};
      apiClient.put
        .mockImplementationOnce(() => new Promise((resolve) => { held.waiver = resolve; }))
        .mockImplementationOnce(() => new Promise((resolve) => { held.lineup = resolve; }));
      return held;
    }

    test('the first save answered last does not hand back the switch the second save answered', async () => {
      apiClient.get.mockResolvedValue({ data: defaultPrefs });
      const held = holdBothSaves();
      renderWithProviders(<NotificationPrefs />);
      const waiver = await screen.findByLabelText('Waiver results');
      const lineup = screen.getByLabelText('Lineup reminders');

      await userEvent.click(waiver);
      await userEvent.click(lineup);
      await act(async () => { held.lineup({ data: { ...defaultPrefs, waiverResults: true, lineupReminder: false } }); });
      // The older answer was written first, so it still holds the Lineup reminders switch as it was.
      await act(async () => { held.waiver({ data: { ...defaultPrefs, waiverResults: true, lineupReminder: true } }); });

      expect(waiver).toBeChecked();
      expect(lineup).not.toBeChecked();
      expect(copyOf()).toEqual({ ...defaultPrefs, waiverResults: true, lineupReminder: false });
    });

    test('the second save answered last does not hand back the switch the first save answered', async () => {
      apiClient.get.mockResolvedValue({ data: defaultPrefs });
      const held = holdBothSaves();
      renderWithProviders(<NotificationPrefs />);
      const waiver = await screen.findByLabelText('Waiver results');
      const lineup = screen.getByLabelText('Lineup reminders');

      await userEvent.click(waiver);
      await userEvent.click(lineup);
      await act(async () => { held.waiver({ data: { ...defaultPrefs, waiverResults: true, lineupReminder: false } }); });
      // The older answer was written first, so it still holds the Waiver results switch as it was.
      await act(async () => { held.lineup({ data: { ...defaultPrefs, waiverResults: false, lineupReminder: false } }); });

      expect(waiver).toBeChecked();
      expect(lineup).not.toBeChecked();
      expect(copyOf()).toEqual({ ...defaultPrefs, waiverResults: true, lineupReminder: false });
    });

    test('a save sent after both answers landed takes its whole answer, so a change made elsewhere still shows', async () => {
      apiClient.get.mockResolvedValue({ data: defaultPrefs });
      const held = holdBothSaves();
      apiClient.put.mockResolvedValueOnce({ data: { ...defaultPrefs, lineupReminder: false, weeklyRecap: false } });
      renderWithProviders(<NotificationPrefs />);
      const waiver = await screen.findByLabelText('Waiver results');

      await userEvent.click(waiver);
      await userEvent.click(screen.getByLabelText('Lineup reminders'));
      await act(async () => { held.waiver({ data: { ...defaultPrefs, waiverResults: true, lineupReminder: true } }); });
      await act(async () => { held.lineup({ data: { ...defaultPrefs, waiverResults: true, lineupReminder: false } }); });
      // Both answers have landed; this save is sent after them, and the server's answer says Waiver results is off.
      await userEvent.click(screen.getByLabelText('Weekly recap'));

      await waitFor(() => expect(copyOf()).toEqual({ ...defaultPrefs, lineupReminder: false, weeklyRecap: false }));
      expect(waiver).not.toBeChecked();
    });
  });

  test('an unanswered flip after a failed read does not write the device copy', async () => {
    saveDeviceCopy(['notification-prefs'], defaultPrefs);
    apiClient.get.mockRejectedValue({ response: { status: 500, data: { error: 'boom' } } });
    apiClient.put.mockReturnValue(pending());

    renderWithProviders(<NotificationPrefs />);
    await screen.findByText('boom');
    await userEvent.click(screen.getByLabelText('Waiver results'));

    expect(screen.getByLabelText('Waiver results')).toBeChecked();
    expect(copyOf()).toEqual(defaultPrefs);
  });

  test('a revisit whose reload fails shows the error alone, with no switch from the last visit', async () => {
    apiClient.get.mockResolvedValue({ data: { ...defaultPrefs, lineupReminder: true } });
    const view = renderWithProviders(<NotificationPrefs />);
    await screen.findByLabelText('Lineup reminders');
    view.unmount();

    apiClient.get.mockRejectedValue({ response: { status: 500, data: { error: 'boom' } } });
    renderWithProviders(<NotificationPrefs />);

    expect(await screen.findByText('boom')).toBeInTheDocument();
    screen.getAllByRole('checkbox').forEach((sw) => expect(sw).not.toBeChecked());
  });

  describe('answers shared by every visit in this tab', () => {
    // Visit one clicks Waiver results (off to on) with its PUT held, then leaves. Visit two opens on `read`.
    async function leaveWaiverSaveOut(read) {
      apiClient.get.mockResolvedValueOnce({ data: defaultPrefs });
      const held = {};
      apiClient.put.mockImplementationOnce(() => new Promise((resolve) => { held.first = resolve; }));
      const view = renderWithProviders(<NotificationPrefs />);
      await userEvent.click(await screen.findByLabelText('Waiver results'));
      view.unmount();
      apiClient.get.mockResolvedValueOnce({ data: read });
      renderWithProviders(<NotificationPrefs />);
      await screen.findByLabelText('Lineup reminders');
      return held;
    }

    test('an older answer from the first visit, landing last, does not undo a switch the second visit saved', async () => {
      const held = await leaveWaiverSaveOut({ ...defaultPrefs, waiverResults: true });
      apiClient.put.mockImplementationOnce(() => new Promise((resolve) => { held.second = resolve; }));
      await userEvent.click(screen.getByLabelText('Lineup reminders'));

      await act(async () => { held.second({ data: { ...defaultPrefs, waiverResults: true, lineupReminder: false } }); });
      await act(async () => { held.first({ data: { ...defaultPrefs, waiverResults: true, lineupReminder: true } }); });

      expect(screen.getByLabelText('Lineup reminders')).not.toBeChecked();
      expect(copyOf()).toEqual({ ...defaultPrefs, waiverResults: true, lineupReminder: false });
    });

    test('an older answer from the second visit, landing last, does not undo a switch the first visit saved', async () => {
      const held = await leaveWaiverSaveOut(defaultPrefs);
      apiClient.put.mockImplementationOnce(() => new Promise((resolve) => { held.second = resolve; }));
      await userEvent.click(screen.getByLabelText('Lineup reminders'));

      await act(async () => { held.first({ data: { ...defaultPrefs, waiverResults: true, lineupReminder: false } }); });
      await act(async () => { held.second({ data: { ...defaultPrefs, waiverResults: false, lineupReminder: false } }); });

      expect(screen.getByLabelText('Waiver results')).toBeChecked();
      expect(screen.getByLabelText('Lineup reminders')).not.toBeChecked();
      expect(copyOf()).toEqual({ ...defaultPrefs, waiverResults: true, lineupReminder: false });
    });

    test('one switch saved from both visits, answered in order, ends on the last answer', async () => {
      const held = await leaveWaiverSaveOut({ ...defaultPrefs, waiverResults: true });
      apiClient.put.mockImplementationOnce(() => new Promise((resolve) => { held.second = resolve; }));
      await userEvent.click(screen.getByLabelText('Waiver results'));

      await act(async () => { held.first({ data: { ...defaultPrefs, waiverResults: true } }); });
      await act(async () => { held.second({ data: { ...defaultPrefs, waiverResults: false } }); });

      expect(screen.getByLabelText('Waiver results')).not.toBeChecked();
      expect(copyOf()).toEqual(defaultPrefs);
    });

    test('one switch saved from both visits, answered out of order with a third save out, keeps the newer answer', async () => {
      const held = await leaveWaiverSaveOut({ ...defaultPrefs, waiverResults: true });
      apiClient.put
        .mockImplementationOnce(() => new Promise((resolve) => { held.second = resolve; }))
        .mockImplementationOnce(() => new Promise((resolve) => { held.third = resolve; }));
      await userEvent.click(screen.getByLabelText('Waiver results'));
      await userEvent.click(screen.getByLabelText('Lineup reminders'));

      await act(async () => { held.second({ data: { ...defaultPrefs, waiverResults: false } }); });
      await act(async () => { held.first({ data: { ...defaultPrefs, waiverResults: true } }); });

      expect(screen.getByLabelText('Waiver results')).not.toBeChecked();
      expect(copyOf()).toEqual(defaultPrefs);

      await act(async () => { held.third({ data: { ...defaultPrefs, waiverResults: false, lineupReminder: false } }); });

      expect(screen.getByLabelText('Waiver results')).not.toBeChecked();
      expect(copyOf()).toEqual({ ...defaultPrefs, waiverResults: false, lineupReminder: false });
    });

    test('an answer whose session has ended writes nothing: another Manager signs in before the save answers', async () => {
      apiClient.get.mockResolvedValueOnce({ data: defaultPrefs });
      let resolvePut;
      apiClient.put.mockImplementationOnce(() => new Promise((resolve) => { resolvePut = resolve; }));
      const view = renderWithProviders(<NotificationPrefs />);
      await userEvent.click(await screen.findByLabelText('Waiver results'));
      view.unmount();

      // What the sagas do when a Manager signs out and another signs in.
      currentSession.mockReturnValue(2);
      invalidate(undefined, { reload: false });
      startDeviceSession();
      claimDevice({ id: 2 });
      const second = { ...defaultPrefs, irAlerts: true, lineupReminder: false };
      apiClient.get.mockResolvedValueOnce({ data: second });
      renderWithProviders(<NotificationPrefs />);
      expect(await screen.findByLabelText('IR eligibility alerts')).toBeChecked();

      await act(async () => { resolvePut({ data: { ...defaultPrefs, waiverResults: true, lineupReminder: true } }); });

      expect(screen.getByLabelText('IR eligibility alerts')).toBeChecked();
      expect(screen.getByLabelText('Lineup reminders')).not.toBeChecked();
      expect(screen.getByLabelText('Waiver results')).not.toBeChecked();
      expect(copyOf()).toEqual(second);
    });
  });
});
