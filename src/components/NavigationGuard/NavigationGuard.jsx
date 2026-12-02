import React, { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import { UNSAFE_NavigationContext as NavigationContext, useLocation } from 'react-router-dom';
import DiscardChangesDialog from './DiscardChangesDialog';

const GuardContext = createContext({
  requestTransition: (transition) => transition(),
  setUnsavedChanges: () => {},
});

export function useUnsavedChangesGuard(hasUnsavedChanges) {
  const { requestTransition, setUnsavedChanges } = useContext(GuardContext);

  useEffect(() => {
    setUnsavedChanges(hasUnsavedChanges);
  }, [hasUnsavedChanges, setUnsavedChanges]);

  useEffect(() => () => setUnsavedChanges(false), [setUnsavedChanges]);

  return requestTransition;
}

// Follows every router location change, including those the guard never sees (the push-alert
// toast's replace renders outside it), so the last-seen URL is the one on screen.
function LastSeenUrl({ lastSeenUrlRef }) {
  const location = useLocation();
  useLayoutEffect(() => {
    lastSeenUrlRef.current = window.location.href;
  }, [location, lastSeenUrlRef]);
  return null;
}

export default function NavigationGuard({ children }) {
  const navigation = useContext(NavigationContext);
  const unsavedChangesRef = useRef(false);
  const historyIndexRef = useRef(typeof window === 'undefined' ? null : window.history.state?.idx);
  const lastSeenUrlRef = useRef(typeof window === 'undefined' ? null : window.location.href);
  const restoringPopRef = useRef(false);
  const [pendingTransition, setPendingTransition] = useState(null);
  // True from the moment we issue history.go(-delta) to restore a blocked POP
  // until the restoration POP actually lands. The replayed traversal must wait
  // for this, so "Discard changes" stays disabled while it is set.
  const [restorationPending, setRestorationPending] = useState(false);

  const setUnsavedChanges = useCallback((value) => {
    unsavedChangesRef.current = Boolean(value);
  }, []);

  const requestTransition = useCallback((transition) => {
    if (!unsavedChangesRef.current) {
      transition();
      return;
    }
    setPendingTransition(() => transition);
  }, []);

  const guardedNavigator = useMemo(() => ({
    ...navigation.navigator,
    push: (...args) => requestTransition(() => {
      navigation.navigator.push(...args);
      historyIndexRef.current = window.history.state?.idx;
    }),
    replace: (...args) => requestTransition(() => {
      navigation.navigator.replace(...args);
      historyIndexRef.current = window.history.state?.idx;
    }),
    go: (...args) => requestTransition(() => navigation.navigator.go(...args)),
  }), [navigation.navigator, requestTransition]);

  // Layout, not passive: the router's popstate listener is a layout effect of its parent, so this must register first.
  useLayoutEffect(() => {
    const handlePopState = (event) => {
      const previousUrl = lastSeenUrlRef.current;
      lastSeenUrlRef.current = window.location.href;
      let nextIndex = event.state?.idx;
      const currentIndex = historyIndexRef.current;

      if (restoringPopRef.current) {
        // We are mid-restoration. Only the POP that returns us to the entry we
        // left is the completion signal. Any other index means an extra
        // Back/Forward press slipped in during the async restore, so bounce it
        // back and stay pending — this coalesces rapid presses instead of
        // letting one through unguarded.
        if (Number.isInteger(nextIndex) && Number.isInteger(currentIndex) && nextIndex !== currentIndex) {
          event.stopImmediatePropagation();
          window.history.go(currentIndex - nextIndex);
          return;
        }
        restoringPopRef.current = false;
        setRestorationPending(false);
        historyIndexRef.current = nextIndex;
        return;
      }
      // A typed hash or a same-URL replacement lands with no router idx. A new URL is a
      // fragment push after the current entry; the same URL keeps the entry's idx.
      if (!Number.isInteger(nextIndex) && Number.isInteger(currentIndex)) {
        nextIndex = window.location.href === previousUrl ? currentIndex : currentIndex + 1;
        window.history.replaceState({ ...window.history.state, idx: nextIndex }, '');
      }

      if (!unsavedChangesRef.current) {
        historyIndexRef.current = nextIndex;
        return;
      }
      if (!Number.isInteger(currentIndex) || !Number.isInteger(nextIndex) || currentIndex === nextIndex) return;

      // Browser POP navigation changes history before notifying listeners.
      // Stop HashRouter from consuming the blocked location, restore the
      // current entry, then replay the original delta only after confirmation.
      event.stopImmediatePropagation();
      const delta = nextIndex - currentIndex;
      restoringPopRef.current = true;
      setRestorationPending(true);
      window.history.go(-delta);
      requestTransition(() => window.history.go(delta));
    };
    window.addEventListener('popstate', handlePopState, true);
    return () => window.removeEventListener('popstate', handlePopState, true);
  }, [requestTransition]);

  useEffect(() => {
    const handleBeforeUnload = (event) => {
      if (!unsavedChangesRef.current) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, []);

  const discardAndContinue = () => {
    const transition = pendingTransition;
    setPendingTransition(null);
    unsavedChangesRef.current = false;
    transition?.();
  };

  const contextValue = useMemo(() => ({ requestTransition, setUnsavedChanges }), [requestTransition, setUnsavedChanges]);

  return (
    <GuardContext.Provider value={contextValue}>
      <NavigationContext.Provider value={{ ...navigation, navigator: guardedNavigator }}>
        <LastSeenUrl lastSeenUrlRef={lastSeenUrlRef} />
        {children}
        <DiscardChangesDialog
          open={Boolean(pendingTransition)}
          onKeepEditing={() => setPendingTransition(null)}
          onDiscard={discardAndContinue}
          discardDisabled={restorationPending}
        />
      </NavigationContext.Provider>
    </GuardContext.Provider>
  );
}

NavigationGuard.propTypes = { children: PropTypes.node.isRequired };
