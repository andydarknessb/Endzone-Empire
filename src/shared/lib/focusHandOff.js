import { useEffect, useLayoutEffect, useRef } from 'react';

// Focus hand-off (CONTEXT.md, Focus hand-off): when the control holding focus is removed from the page, focus moves to the
// control that now stands for the same thing, or to a named fallback when there is none.
//
// A caller asks with `request({ key, from, preventScroll })`: `from` is the control that holds focus (null when none
// does, or when the caller releases it: the next render then hands off whatever holds focus), and `resolve(key)` finds
// the element to focus once that render is in place. The module knows nothing about rows, Players or labels. It owns the
// timing rules: focus moves only once the control that held it has left the page and focus has fallen to <body> (#2897);
// a named overlay that is open holds the hand-off, and the hand-off acts in a passive effect after the overlay's own focus
// return (#2906); `preventScroll` reaches `focus()` (#2946, #2950); and the control that takes focus is remembered, so a
// refused save whose rollback unmounts it sends focus on again (#2897). A blur that moves focus off the remembered control
// while it stays in the page ends the hold; a window or tab deactivation blurs it with focus still on it, and does not.
// A hand-off with no target moves nothing and ends.
export function useFocusHandOff({ overlays = [], resolve }) {
  const pending = useRef(null); // a request, settled by the next passive effect after the render it asked for
  const holding = useRef(null); // the control a hand-off put focus on, watched until it leaves
  const latest = useRef({ overlays, resolve });
  useLayoutEffect(() => { latest.current = { overlays, resolve }; });
  // A blur that moves focus off the held control while it stays in the page is the manager moving on, so the hold ends.
  // A removal blurs it too, but Chromium fires that blur while the control is still connected,
  // so the check waits a microtask for the removal.
  useEffect(() => {
    const onBlur = (event) => {
      const held = holding.current;
      if (!held || event.target !== held.el) return;
      Promise.resolve().then(() => {
        if (holding.current === held && held.el.isConnected && document.activeElement !== held.el) holding.current = null;
      });
    };
    document.addEventListener('blur', onBlur, true);
    return () => document.removeEventListener('blur', onBlur, true);
  }, []);
  const moveFocus = ({ key, preventScroll }) => {
    const target = latest.current.resolve(key);
    if (!target) {
      holding.current = null;
      return;
    }
    target.focus({ preventScroll });
    holding.current = { key, el: target, preventScroll };
  };
  useEffect(() => {
    // A named overlay that is still open keeps the request waiting; this passive effect runs after its focus return.
    if (latest.current.overlays.some(Boolean)) return;
    const ask = pending.current;
    if (ask) {
      pending.current = null;
      holding.current = null;
      // The control is still in the page: if it kept focus through the press, it is the one the hand-off watches.
      if (ask.from?.isConnected) {
        if (document.activeElement === ask.from) holding.current = { key: ask.key, el: ask.from, preventScroll: ask.preventScroll };
        return;
      }
      // The control left, but focus is on a live control: the manager moved on.
      if (ask.from && document.activeElement !== document.body) return;
      moveFocus(ask);
      return;
    }
    const held = holding.current;
    if (!held) return;
    if (held.el.isConnected) {
      if (document.activeElement !== held.el) holding.current = null;
      return;
    }
    if (document.activeElement !== document.body) {
      holding.current = null;
      return;
    }
    moveFocus(held);
  });
  return {
    request: (ask) => { pending.current = ask; },
    // The control that held focus is hidden by this move: the next render hands off whatever holds focus.
    releaseControl: () => { if (pending.current) pending.current = { ...pending.current, from: null }; },
    // A pointer close (detail > 0) asks the held hand-off not to scroll to its holder.
    setPreventScroll: (preventScroll) => { if (pending.current) pending.current = { ...pending.current, preventScroll }; },
  };
}
