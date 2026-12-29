import { act, renderHook, waitFor } from '@testing-library/react';
import apiClient from '../../../api/apiClient';
import { claimDevice, readDeviceCopy, releaseDevice, saveDeviceCopy } from '../../../lib/deviceCopy';
import { invalidate } from '../../../lib/resourceCache';
import { useActionItems } from './useActionItems';

jest.mock('../../../api/apiClient', () => ({
  __esModule: true,
  default: { get: jest.fn() },
}));

test('reads the action items with the viewer time zone and returns the items', async () => {
  apiClient.get.mockResolvedValue({ data: { items: [{ id: 'a' }], counts: {} } });
  const { result } = renderHook(() => useActionItems());
  await waitFor(() => expect(result.current.loading).toBe(false));
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  expect(apiClient.get).toHaveBeenCalledWith(`/api/user/action-items?tz=${encodeURIComponent(tz)}`);
  expect(result.current.items).toEqual([{ id: 'a' }]);
  expect(typeof result.current.reload).toBe('function');
  expect(typeof result.current.fetchedAt).toBe('number');
});

describe('device copy (ADR 0074)', () => {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const copy = { items: [{ id: 'copy' }], partial: [] };
  const answer = { items: [{ id: 'fresh' }], partial: [] };

  beforeEach(() => {
    releaseDevice();
    invalidate(undefined, { reload: false });
    window.localStorage.clear();
    claimDevice({ id: 1 });
  });

  afterEach(() => {
    releaseDevice();
  });

  test('persist shows the copy while the request is out, and saves the response once it lands', async () => {
    saveDeviceCopy(['action-items', tz], copy);
    let respond;
    apiClient.get.mockReturnValue(new Promise((resolve) => { respond = resolve; }));
    const { result } = renderHook(() => useActionItems({ persist: true }));
    expect(result.current.items).toEqual(copy.items);

    await act(async () => { respond({ data: answer }); });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.items).toEqual(answer.items);
    expect(readDeviceCopy(['action-items', tz])?.data).toEqual(answer);
  });

  test('without persist it shows no items while the request is out, and leaves the copy on the device as it was', async () => {
    saveDeviceCopy(['action-items', tz], copy);
    let respond;
    apiClient.get.mockReturnValue(new Promise((resolve) => { respond = resolve; }));
    const { result } = renderHook(() => useActionItems());
    expect(result.current.items).toEqual([]);

    await act(async () => { respond({ data: answer }); });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.items).toEqual(answer.items);
    expect(readDeviceCopy(['action-items', tz])?.data).toEqual(copy);
  });
});
