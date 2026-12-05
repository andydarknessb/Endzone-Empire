import apiClient from '../api/apiClient';
import { loose, mockGetByUrl } from './mockGetByUrl';

jest.mock('../api/apiClient', () => ({
  __esModule: true,
  default: { get: jest.fn() },
}));

// A pending entry never settles, so the test waits one macrotask and asserts it is still open.
const settledState = (promise) => {
  let state = 'pending';
  promise.then(() => { state = 'resolved'; }, () => { state = 'rejected'; });
  return new Promise((resolve) => setTimeout(() => resolve(state), 0));
};

afterEach(() => {
  jest.clearAllMocks();
});

test('an exact entry resolves with its answer', async () => {
  mockGetByUrl({ '/api/league/1': { data: { id: 1 } } });
  await expect(apiClient.get('/api/league/1')).resolves.toEqual({ data: { id: 1 } });
});

test('a loose entry matches only the GETs its marker lets through', async () => {
  mockGetByUrl({
    '/standings': loose({ data: ['exact'] }, 'suffix'),
    '/api/league/1': loose({ data: ['prefix'] }, 'prefix'),
  });
  await expect(apiClient.get('/api/league/9/standings')).resolves.toEqual({ data: ['exact'] });
  await expect(apiClient.get('/api/league/1/roster')).resolves.toEqual({ data: ['prefix'] });
  await expect(apiClient.get('/api/league/1/standings/extra')).resolves.toEqual({ data: ['prefix'] });
});

test('an unmarked entry does not match a nested URL', async () => {
  mockGetByUrl({ '/api/league/1': { data: [] } });
  await expect(apiClient.get('/api/league/1/roster')).rejects.toThrow('unexpected GET /api/league/1/roster');
});

test('a reject entry rejects with its error', async () => {
  const boom = new Error('boom');
  mockGetByUrl({ '/api/league/1': { reject: boom } });
  await expect(apiClient.get('/api/league/1')).rejects.toBe(boom);
});

test('a pending entry has not settled after the other promises have', async () => {
  mockGetByUrl({ '/api/league/1': { pending: true } });
  await expect(settledState(apiClient.get('/api/league/1'))).resolves.toBe('pending');
});

test('a GET with no entry rejects with the URL in the message', async () => {
  mockGetByUrl({ '/api/league/1': { data: [] } });
  await expect(apiClient.get('/api/league/2/teams')).rejects.toThrow('/api/league/2/teams');
});
