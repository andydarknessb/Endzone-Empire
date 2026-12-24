/**
 * The playoff look's per-device Snow switch. A browser-local choice like the
 * Postgame sound (soundPreference.js), so it lives in localStorage and never on
 * the server. Snow is on unless the stored string is exactly "0".
 */
export const PLAYOFF_SNOW_KEY = 'endzone_playoff_snow';

/** Whether snow is on for this device. A throwing read (a private window, denied site data) means on. */
export function readPlayoffSnowOn() {
  try {
    return window.localStorage.getItem(PLAYOFF_SNOW_KEY) !== '0';
  } catch {
    return true;
  }
}

/** Stores the Snow switch. A denied write is swallowed: the page keeps the value in React state for this session. */
export function writePlayoffSnowOn(on) {
  try {
    window.localStorage.setItem(PLAYOFF_SNOW_KEY, on ? '1' : '0');
  } catch {
    // Denied storage: the toggle still works for this session.
  }
}
