import { act, renderHook, waitFor } from '@testing-library/react';
import apiClient from '../../../api/apiClient';
import { clearWeekMatchupsCache } from '../../../entities/matchup';
import { useDropPlayer } from './useDropPlayer';

jest.mock('../../../entities/matchup', () => ({ clearWeekMatchupsCache: jest.fn() }));

jest.mock('../../../api/apiClient', () => ({
  __esModule: true,
  default: { post: jest.fn(), delete: jest.fn() },
}));

const mockNotify = jest.fn();
jest.mock('../../../components/Snackbar/SnackbarProvider', () => ({
  useSnackbar: () => mockNotify,
}));

afterEach(() => {
  jest.clearAllMocks();
});

const entry = { playerId: 5, name: 'D. Adams' };

test('requestDrop sets the candidate; closeDropConfirmation clears it without dropping', () => {
  const { result } = renderHook(() => useDropPlayer({ leagueId: 7, refresh: jest.fn() }));
  act(() => result.current.requestDrop(entry));
  expect(result.current.dropCandidate).toBe(entry);
  act(() => result.current.closeDropConfirmation());
  expect(result.current.dropCandidate).toBeNull();
  expect(apiClient.delete).not.toHaveBeenCalled();
});

test('confirmDrop deletes the roster row, refreshes, and offers an Undo toast', async () => {
  apiClient.delete.mockResolvedValue({});
  const refresh = jest.fn().mockResolvedValue();
  const { result } = renderHook(() => useDropPlayer({ leagueId: 7, refresh }));
  act(() => result.current.requestDrop(entry));
  await act(async () => result.current.confirmDrop());

  expect(apiClient.delete).toHaveBeenCalledWith('/api/team/roster/5?leagueId=7');
  expect(refresh).toHaveBeenCalled();
  expect(mockNotify).toHaveBeenCalledWith(
    'Dropped D. Adams',
    expect.objectContaining({ severity: 'info', actionLabel: 'Undo' })
  );
  expect(result.current.dropCandidate).toBeNull();
});

test('the Undo action posts undo-drop and refreshes again', async () => {
  apiClient.delete.mockResolvedValue({});
  apiClient.post.mockResolvedValue({});
  const refresh = jest.fn().mockResolvedValue();
  const { result } = renderHook(() => useDropPlayer({ leagueId: 7, refresh }));
  act(() => result.current.requestDrop(entry));
  await act(async () => result.current.confirmDrop());

  const [, options] = mockNotify.mock.calls[0];
  await act(async () => options.onAction());

  expect(apiClient.post).toHaveBeenCalledWith('/api/team/roster/5/undo-drop', { leagueId: 7 });
  expect(refresh).toHaveBeenCalledTimes(2);
});

test('a failed drop notifies the error and never calls refresh', async () => {
  apiClient.delete.mockRejectedValue({ response: { status: 500, data: { error: 'nope' } } });
  const refresh = jest.fn();
  const { result } = renderHook(() => useDropPlayer({ leagueId: 7, refresh }));
  act(() => result.current.requestDrop(entry));
  await act(async () => result.current.confirmDrop());

  await waitFor(() => expect(mockNotify).toHaveBeenCalledWith(expect.any(String), { severity: 'error' }));
  expect(refresh).not.toHaveBeenCalled();
});

test('confirmDrop with no candidate is a no-op', async () => {
  const { result } = renderHook(() => useDropPlayer({ leagueId: 7, refresh: jest.fn() }));
  await act(async () => result.current.confirmDrop());
  expect(apiClient.delete).not.toHaveBeenCalled();
});

// #1881: a drop or an undo changes the roster behind Expected final, so the
// feature clears the league's Matchups cache once the write has landed, never
// on a failure.
describe('Matchups cache after a drop or undo (#1881)', () => {
  test('a confirmed drop whose DELETE resolves clears it once; the Undo POST brings it to two', async () => {
    apiClient.delete.mockResolvedValue({});
    apiClient.post.mockResolvedValue({});
    const { result } = renderHook(() => useDropPlayer({ leagueId: 7, refresh: jest.fn().mockResolvedValue() }));
    act(() => result.current.requestDrop(entry));
    await act(async () => result.current.confirmDrop());
    expect(clearWeekMatchupsCache).toHaveBeenCalledTimes(1);
    expect(clearWeekMatchupsCache).toHaveBeenCalledWith(7);

    const [, options] = mockNotify.mock.calls[0];
    await act(async () => options.onAction());

    expect(apiClient.post).toHaveBeenCalled();
    expect(clearWeekMatchupsCache).toHaveBeenCalledTimes(2);
  });

  test('a drop whose DELETE is rejected never clears it', async () => {
    apiClient.delete.mockRejectedValue({ response: { status: 500, data: { error: 'nope' } } });
    const { result } = renderHook(() => useDropPlayer({ leagueId: 7, refresh: jest.fn() }));
    act(() => result.current.requestDrop(entry));
    await act(async () => result.current.confirmDrop());

    expect(clearWeekMatchupsCache).not.toHaveBeenCalled();
  });

  test('an Undo whose POST is rejected does not clear it again', async () => {
    apiClient.delete.mockResolvedValue({});
    apiClient.post.mockRejectedValue({ response: { status: 500, data: { error: 'nope' } } });
    const { result } = renderHook(() => useDropPlayer({ leagueId: 7, refresh: jest.fn().mockResolvedValue() }));
    act(() => result.current.requestDrop(entry));
    await act(async () => result.current.confirmDrop());
    const [, options] = mockNotify.mock.calls[0];
    await act(async () => options.onAction());

    expect(clearWeekMatchupsCache).toHaveBeenCalledTimes(1);
  });
});

// #2267: a landed drop or undo tells the page, so it can re-read what the
// roster change invalidates (the advice), never on a failure.
describe('onLanded after a drop or undo (#2267)', () => {
  test('a confirmed drop whose DELETE resolves calls it once; the Undo POST brings it to two', async () => {
    apiClient.delete.mockResolvedValue({});
    apiClient.post.mockResolvedValue({});
    const onLanded = jest.fn();
    const { result } = renderHook(() =>
      useDropPlayer({ leagueId: 7, refresh: jest.fn().mockResolvedValue(), onLanded })
    );
    act(() => result.current.requestDrop(entry));
    await act(async () => result.current.confirmDrop());
    expect(onLanded).toHaveBeenCalledTimes(1);

    const [, options] = mockNotify.mock.calls[0];
    await act(async () => options.onAction());

    expect(apiClient.post).toHaveBeenCalled();
    expect(onLanded).toHaveBeenCalledTimes(2);
  });

  test('a drop whose DELETE is rejected never calls it', async () => {
    apiClient.delete.mockRejectedValue({ response: { status: 500, data: { error: 'nope' } } });
    const onLanded = jest.fn();
    const { result } = renderHook(() => useDropPlayer({ leagueId: 7, refresh: jest.fn(), onLanded }));
    act(() => result.current.requestDrop(entry));
    await act(async () => result.current.confirmDrop());

    expect(onLanded).not.toHaveBeenCalled();
  });

  test('an Undo whose POST is rejected never calls it again', async () => {
    apiClient.delete.mockResolvedValue({});
    apiClient.post.mockRejectedValue({ response: { status: 500, data: { error: 'nope' } } });
    const onLanded = jest.fn();
    const { result } = renderHook(() =>
      useDropPlayer({ leagueId: 7, refresh: jest.fn().mockResolvedValue(), onLanded })
    );
    act(() => result.current.requestDrop(entry));
    await act(async () => result.current.confirmDrop());
    expect(onLanded).toHaveBeenCalledTimes(1);

    const [, options] = mockNotify.mock.calls[0];
    await act(async () => options.onAction());

    expect(onLanded).toHaveBeenCalledTimes(1);
  });
});

// #3319: a DELETE refused with 404 means the Player is already off the roster,
// so the page re-reads to drop the stale row. Every other failure stays as it was.
describe('re-read after a stale 404 refusal (#3319)', () => {
  const refusal = (status) => ({ response: { status, data: { error: 'player is not on your roster' } } });

  test('a 404 refusal notifies once, then re-reads once with no arguments', async () => {
    apiClient.delete.mockRejectedValue(refusal(404));
    const refresh = jest.fn().mockResolvedValue();
    const { result } = renderHook(() => useDropPlayer({ leagueId: 7, refresh }));
    act(() => result.current.requestDrop(entry));
    await act(async () => result.current.confirmDrop());

    expect(mockNotify).toHaveBeenCalledTimes(1);
    expect(mockNotify).toHaveBeenCalledWith('player is not on your roster', { severity: 'error' });
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(refresh).toHaveBeenCalledWith();
  });

  test.each([403, 409, 500])('a %i refusal notifies and never re-reads', async (status) => {
    apiClient.delete.mockRejectedValue(refusal(status));
    const refresh = jest.fn().mockResolvedValue();
    const { result } = renderHook(() => useDropPlayer({ leagueId: 7, refresh }));
    act(() => result.current.requestDrop(entry));
    await act(async () => result.current.confirmDrop());

    expect(mockNotify).toHaveBeenCalledTimes(1);
    expect(refresh).not.toHaveBeenCalled();
  });

  test('a failure with no response (network) notifies and never re-reads', async () => {
    apiClient.delete.mockRejectedValue(new Error('Network Error'));
    const refresh = jest.fn().mockResolvedValue();
    const { result } = renderHook(() => useDropPlayer({ leagueId: 7, refresh }));
    act(() => result.current.requestDrop(entry));
    await act(async () => result.current.confirmDrop());

    expect(mockNotify).toHaveBeenCalledWith('Network Error', { severity: 'error' });
    expect(refresh).not.toHaveBeenCalled();
  });

  test('a re-read that fails does not replace the refusal toast', async () => {
    apiClient.delete.mockRejectedValue(refusal(404));
    const refresh = jest.fn().mockRejectedValue(new Error('read failed'));
    const { result } = renderHook(() => useDropPlayer({ leagueId: 7, refresh }));
    act(() => result.current.requestDrop(entry));
    await act(async () => result.current.confirmDrop());

    expect(refresh).toHaveBeenCalledTimes(1);
    expect(mockNotify).toHaveBeenCalledTimes(1);
    expect(mockNotify).toHaveBeenCalledWith('player is not on your roster', { severity: 'error' });
  });

  test('a 404 refusal clears no cache and calls no onLanded', async () => {
    apiClient.delete.mockRejectedValue(refusal(404));
    const onLanded = jest.fn();
    const { result } = renderHook(() =>
      useDropPlayer({ leagueId: 7, refresh: jest.fn().mockResolvedValue(), onLanded })
    );
    act(() => result.current.requestDrop(entry));
    await act(async () => result.current.confirmDrop());

    expect(clearWeekMatchupsCache).not.toHaveBeenCalled();
    expect(onLanded).not.toHaveBeenCalled();
  });

  test('a 404 from the re-read after a landed drop re-reads once, not twice', async () => {
    apiClient.delete.mockResolvedValue({});
    const refresh = jest.fn().mockRejectedValue({ response: { status: 404 } });
    const { result } = renderHook(() => useDropPlayer({ leagueId: 7, refresh }));
    act(() => result.current.requestDrop(entry));
    await act(async () => result.current.confirmDrop());

    expect(refresh).toHaveBeenCalledTimes(1);
  });

  test('an Undo refused with 404 does not re-read', async () => {
    apiClient.delete.mockResolvedValue({});
    apiClient.post.mockRejectedValue(refusal(404));
    const refresh = jest.fn().mockResolvedValue();
    const { result } = renderHook(() => useDropPlayer({ leagueId: 7, refresh }));
    act(() => result.current.requestDrop(entry));
    await act(async () => result.current.confirmDrop());
    const [, options] = mockNotify.mock.calls[0];
    await act(async () => options.onAction());

    expect(apiClient.post).toHaveBeenCalled();
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});
