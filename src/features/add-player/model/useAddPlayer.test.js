import { renderHook, act, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import apiClient from '../../../api/apiClient';
import { SnackbarProvider } from '../../../components/Snackbar/SnackbarProvider';
import { useAddPlayer } from './useAddPlayer';

jest.mock('../../../api/apiClient', () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn(), delete: jest.fn() },
}));

const wrapper = ({ children }) => (
  <MemoryRouter useTransitions={false}>
    <SnackbarProvider>{children}</SnackbarProvider>
  </MemoryRouter>
);

afterEach(() => {
  jest.clearAllMocks();
});

describe('useAddPlayer', () => {
  test('adds a player with no drop: only one POST, then onDone', async () => {
    apiClient.post.mockResolvedValue({});
    const onDone = jest.fn();
    const { result } = renderHook(() => useAddPlayer({ leagueId: 4, onDone }), { wrapper });

    let outcome;
    await act(async () => {
      outcome = await result.current.addPlayer({ playerId: 9, playerName: 'Josh Palmer' });
    });

    expect(outcome).toEqual({ ok: true });
    expect(apiClient.delete).not.toHaveBeenCalled();
    expect(apiClient.post).toHaveBeenCalledWith('/api/team/roster/9', { leagueId: 4 });
    expect(onDone).toHaveBeenCalled();
  });

  test('called with no lineup path, the success notify gets no action', async () => {
    apiClient.post.mockResolvedValue({});
    const { result } = renderHook(() => useAddPlayer({ leagueId: 4 }), { wrapper });

    await act(async () => {
      await result.current.addPlayer({ playerId: 9, playerName: 'Josh Palmer' });
    });

    await waitFor(() => expect(screen.getByTestId('toast-status')).toHaveTextContent('Added Josh Palmer to your roster'));
    expect(screen.queryByRole('button', { name: 'Set lineup' })).not.toBeInTheDocument();
  });

  test('called with a lineup path, the success toast carries a Set lineup action', async () => {
    apiClient.post.mockResolvedValue({});
    const { result } = renderHook(() => useAddPlayer({ leagueId: 4, lineupPath: '/league/4/lineup' }), { wrapper });

    await act(async () => {
      await result.current.addPlayer({ playerId: 9, playerName: 'Josh Palmer' });
    });

    expect(await screen.findByRole('button', { name: 'Set lineup' })).toBeInTheDocument();
  });

  test('a chosen drop is deleted before the add is posted', async () => {
    apiClient.delete.mockResolvedValue({});
    apiClient.post.mockResolvedValue({});
    const { result } = renderHook(() => useAddPlayer({ leagueId: 4 }), { wrapper });

    await act(async () => {
      await result.current.addPlayer({ playerId: 9, dropPlayerId: 20 });
    });

    const deleteOrder = apiClient.delete.mock.invocationCallOrder[0];
    const postOrder = apiClient.post.mock.invocationCallOrder[0];
    expect(apiClient.delete).toHaveBeenCalledWith('/api/team/roster/20?leagueId=4');
    expect(deleteOrder).toBeLessThan(postOrder);
  });

  test('a failed add with no drop reports the failure and returns ok:false without calling onDone', async () => {
    apiClient.post.mockRejectedValue({ response: { data: { message: 'Roster is full' } } });
    const onDone = jest.fn();
    const { result } = renderHook(() => useAddPlayer({ leagueId: 4, onDone }), { wrapper });

    let outcome;
    await act(async () => {
      outcome = await result.current.addPlayer({ playerId: 9 });
    });

    expect(outcome).toEqual({ ok: false, message: 'Roster is full' });
    expect(onDone).not.toHaveBeenCalled();
    expect(apiClient.post).not.toHaveBeenCalledWith(expect.stringContaining('undo-drop'), expect.anything());
  });

  // Formal review round 1, f2: the drop already committed by the time the add
  // fails, so the manager must not be left one player down.
  test('a failed add AFTER a successful drop calls undo-drop for the dropped player and still reports the add failure', async () => {
    apiClient.delete.mockResolvedValue({});
    apiClient.post.mockImplementation((url) => {
      if (url === '/api/team/roster/9') return Promise.reject({ response: { data: { message: 'Player already claimed' } } });
      return Promise.resolve({});
    });
    const onDone = jest.fn();
    const { result } = renderHook(() => useAddPlayer({ leagueId: 4, onDone }), { wrapper });

    let outcome;
    await act(async () => {
      outcome = await result.current.addPlayer({ playerId: 9, dropPlayerId: 20 });
    });

    expect(apiClient.delete).toHaveBeenCalledWith('/api/team/roster/20?leagueId=4');
    expect(apiClient.post).toHaveBeenCalledWith('/api/team/roster/20/undo-drop', { leagueId: 4 });
    expect(outcome).toEqual({ ok: false, message: 'Player already claimed' });
    expect(onDone).not.toHaveBeenCalled();
  });

  // The recovery call's own failure must never mask the original add error.
  test('an undo-drop that itself fails still reports the original add failure', async () => {
    apiClient.delete.mockResolvedValue({});
    apiClient.post.mockImplementation((url) => {
      if (url === '/api/team/roster/9') return Promise.reject({ response: { data: { message: 'Player already claimed' } } });
      if (url === '/api/team/roster/20/undo-drop') return Promise.reject(new Error('undo window expired'));
      return Promise.resolve({});
    });
    const { result } = renderHook(() => useAddPlayer({ leagueId: 4 }), { wrapper });

    let outcome;
    await act(async () => {
      outcome = await result.current.addPlayer({ playerId: 9, dropPlayerId: 20 });
    });

    expect(outcome).toEqual({ ok: false, message: 'Player already claimed' });
  });

  // #3320: a refused add or chosen drop (409) means the list is stale, so
  // onDone re-reads it. The refusal message is what the manager keeps.
  describe('a 409 refusal re-reads the list', () => {
    const conflict = { response: { status: 409, data: { error: 'player is already rostered in this league' } } };

    test('A: a refused add calls onDone once and reports the refusal', async () => {
      apiClient.post.mockRejectedValue(conflict);
      const onDone = jest.fn().mockResolvedValue();
      const { result } = renderHook(() => useAddPlayer({ leagueId: 4, onDone }), { wrapper });

      let outcome;
      await act(async () => {
        outcome = await result.current.addPlayer({ playerId: 9 });
      });

      expect(outcome).toEqual({ ok: false, message: 'player is already rostered in this league' });
      expect(onDone).toHaveBeenCalledTimes(1);
    });

    test.each([
      ['500', { response: { status: 500, data: { error: 'boom' } } }],
      ['404', { response: { status: 404, data: { error: 'player not found' } } }],
      ['no status', { response: { data: { message: 'Roster is full' } } }],
    ])('B: a %s refusal does not re-read', async (_label, refusal) => {
      apiClient.post.mockRejectedValue(refusal);
      const onDone = jest.fn().mockResolvedValue();
      const { result } = renderHook(() => useAddPlayer({ leagueId: 4, onDone }), { wrapper });

      await act(async () => {
        await result.current.addPlayer({ playerId: 9 });
      });

      expect(onDone).not.toHaveBeenCalled();
    });

    test('C: a refused add after a chosen drop undoes the drop before the re-read', async () => {
      apiClient.delete.mockResolvedValue({});
      apiClient.post.mockImplementation((url) => {
        if (url === '/api/team/roster/9') return Promise.reject(conflict);
        return Promise.resolve({});
      });
      const onDone = jest.fn().mockResolvedValue();
      const { result } = renderHook(() => useAddPlayer({ leagueId: 4, onDone }), { wrapper });

      let outcome;
      await act(async () => {
        outcome = await result.current.addPlayer({ playerId: 9, dropPlayerId: 20 });
      });

      const undoIndex = apiClient.post.mock.calls.findIndex(([url]) => url === '/api/team/roster/20/undo-drop');
      expect(undoIndex).toBeGreaterThanOrEqual(0);
      expect(apiClient.post.mock.invocationCallOrder[undoIndex]).toBeLessThan(onDone.mock.invocationCallOrder[0]);
      expect(outcome).toEqual({ ok: false, message: 'player is already rostered in this league' });
      expect(onDone).toHaveBeenCalledTimes(1);
    });

    test('D: a failing re-read does not replace the refusal message', async () => {
      apiClient.post.mockRejectedValue(conflict);
      const onDone = jest.fn().mockRejectedValue(new Error('read failed'));
      const { result } = renderHook(() => useAddPlayer({ leagueId: 4, onDone }), { wrapper });

      let outcome;
      await act(async () => {
        outcome = await result.current.addPlayer({ playerId: 9 });
      });

      expect(onDone).toHaveBeenCalledTimes(1);
      expect(outcome).toEqual({ ok: false, message: 'player is already rostered in this league' });
    });

    test('E: a 409 on the chosen drop re-reads and never posts the add', async () => {
      apiClient.delete.mockRejectedValue({ response: { status: 409, data: { error: 'transactions are locked by the commissioner' } } });
      apiClient.post.mockResolvedValue({});
      const onDone = jest.fn().mockResolvedValue();
      const { result } = renderHook(() => useAddPlayer({ leagueId: 4, onDone }), { wrapper });

      let outcome;
      await act(async () => {
        outcome = await result.current.addPlayer({ playerId: 9, dropPlayerId: 20 });
      });

      expect(apiClient.post).not.toHaveBeenCalled();
      expect(onDone).toHaveBeenCalledTimes(1);
      expect(outcome).toEqual({ ok: false, message: 'transactions are locked by the commissioner' });
    });

    // Control: a landed add whose onDone rejects with a 409-shaped error is
    // reported once; the re-read must not run a second time.
    test('F: a landed add whose onDone rejects with 409 calls onDone exactly once', async () => {
      apiClient.post.mockResolvedValue({});
      const onDone = jest.fn().mockRejectedValue({ response: { status: 409 } });
      const { result } = renderHook(() => useAddPlayer({ leagueId: 4, onDone }), { wrapper });

      await act(async () => {
        await result.current.addPlayer({ playerId: 9 });
      });

      expect(onDone).toHaveBeenCalledTimes(1);
    });
  });
});
