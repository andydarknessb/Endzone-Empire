/**
 * The device-copy browser harness (ADR 0074, spec #3633): holds API responses, answers the session refresh and reads the
 * device copy back. Any spec that proves a page paints from its device copy imports it and passes its own fixture setup.
 */
import type { Page, Route } from '@playwright/test';
import { json } from './jsonRoute';

export const REFRESH = '/api/auth/refresh';
export const TOKEN = 'e2e-access-token';

export type Seen = { method: string; pathname: string; authorization: string | null };
export type State = {
  held: boolean;
  gate: Promise<void>;
  release: () => void;
  refreshStatus: number;
  bodies: Map<string, unknown>;
  seen: Seen[];
};

// Registered after the page's own setup, so it runs first. While `held`, every API request waits on the gate.
export async function openWithSession(page: Page, setup: (page: Page) => Promise<void>): Promise<State> {
  await setup(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  const state: State = {
    held: false,
    gate: Promise.resolve(),
    release: () => {},
    refreshStatus: 200,
    bodies: new Map(),
    seen: [],
  };
  await page.route('**/api/**', async (route: Route) => {
    const request = route.request();
    const method = request.method();
    const { pathname } = new URL(request.url());
    const authorization = request.headers()['authorization'] ?? null;
    state.seen.push({ method, pathname, authorization });
    if (state.held) await state.gate;
    if (method === 'POST' && pathname === REFRESH) {
      return state.refreshStatus === 200
        ? json(route, 200, { token: TOKEN, user: { id: 41, username: 'layout-guard-viewer' } })
        : json(route, state.refreshStatus, { error: 'refused' });
    }
    // A real server refuses a bare request once the session is gone; the fixture would answer it 200.
    if (state.refreshStatus !== 200 && method === 'GET' && authorization === null) {
      return json(route, 401, { error: 'unauthorized' });
    }
    if (method === 'GET' && state.bodies.has(pathname)) return json(route, 200, state.bodies.get(pathname));
    return route.fallback();
  });
  return state;
}

export function hold(state: State) {
  state.gate = new Promise<void>((resolve) => { state.release = () => resolve(); });
  state.held = true;
}

export function release(state: State) {
  state.held = false;
  state.release();
}

export const rawDeviceKeys = (page: Page) =>
  page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith('ee:device:')));

// Keys without their build segment, so the expectations hold whatever hash the compile carries.
export const deviceKeys = async (page: Page) => (await rawDeviceKeys(page)).map((key) => key.replace(/^ee:device:[^:]*:/, ''));

// The parsed copy for one set of key parts (bare JSON, e.g. '["league","4200"]'), from whichever build wrote it; null when none.
export const deviceCopy = (page: Page, parts: string) =>
  page.evaluate((suffix) => {
    const key = Object.keys(localStorage).find((k) => k.startsWith('ee:device:') && k.endsWith(`:${suffix}`));
    const raw = key == null ? null : localStorage.getItem(key);
    return raw == null ? null : JSON.parse(raw);
  }, parts);

export const sessionHint = (page: Page) => page.evaluate(() => localStorage.getItem('endzone_session_hint'));

// The mark the app writes on login: any non-empty value but an older bundle's '1'.
export const isSessionMark = (hint: string | null) => hint != null && hint !== '' && hint !== '1';
