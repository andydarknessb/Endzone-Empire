import React, { useState, useEffect } from 'react';
import { Container, Typography, Paper, Box, Button, FormControlLabel, FormHelperText, Switch, Alert } from '@mui/material';
import apiClient, { currentSession } from '../../api/apiClient';
import { readHttpFailure } from '../../lib/httpFailure';
import { useResource } from '../../hooks/useResource';
import { setResource } from '../../lib/resourceCache';
import {
  needsHomeScreenInstall, isPushSupported, fetchPushPublicKey, getCurrentSubscription, subscribeToPush,
  unsubscribeFromPush,
} from '../../utils/push';

const PREF_FIELDS = [
  { key: 'lineupReminder', label: 'Lineup reminders' },
  { key: 'irAlerts', label: 'IR eligibility alerts' },
  {
    key: 'injuryAlerts',
    label: 'Injury alerts',
    helper: 'A player on one of your rosters changes injury designation',
  },
  {
    key: 'scoreUpdates',
    label: 'Score updates',
    helper: 'Your matchup when the lead changes and when it is over',
  },
  {
    key: 'banter',
    label: 'Banter in notifications',
    helper: 'A washed-up football legend comments on your alerts. Off gives you the plain facts.',
  },
  { key: 'waiverResults', label: 'Waiver results' },
  { key: 'weeklyRecap', label: 'Weekly recap' },
  { key: 'tradeOffers', label: 'Trade offers' },
  { key: 'closeMatchups', label: 'Close matchup alerts' },
  { key: 'draftReminders', label: 'Draft reminders & start alerts' },
  { key: 'pickemReminder', label: "Pick'em reminders" },
  {
    key: 'advanceReminder',
    label: 'Advance reminders',
    helper: 'When a league you run is ready for its next week',
  },
  { key: 'touchdownCelebrations', label: 'Touchdown celebrations' },
  {
    key: 'postgameCutscenes',
    label: 'Postgame cutscenes',
    helper: 'A full-screen result the first time you open Home after a week is final.',
  },
  {
    key: 'playoffResult',
    label: 'Playoff results',
    helper: 'When your playoff game is settled',
  },
];

const PREFS_KEY = ['notification-prefs'];

// Answers landed so far, in order, for every visit in this tab. Each names its send and the value its row kept for its
// key. shortcut: the list keeps every answer for the tab's life, a few bytes each; upgrade to prune once no save is out.
const answers = [];
let sends = 0;

function NotificationPrefs() {
  // persist: the switches paint last visit's copy while the read is out (ADR 0074). They wait while it is shown.
  const { data, loading, error: readError, fromDevice } = useResource(PREFS_KEY, '/api/notifications/prefs', { persist: true });
  // A failed read shows its error alone: the last answer's switches are not painted under it.
  const base = (readError ? null : data) || {};
  // Flips not yet answered. They stay off the store and the device copy until the server confirms them.
  const [pending, setPending] = useState({});
  const prefs = { ...base, ...pending };
  const [saveError, setSaveError] = useState(null);
  const error = saveError || readError;
  const [savingKeys, setSavingKeys] = useState(() => new Set());

  const showInstallHint = needsHomeScreenInstall();
  // The hint replaces the switch, so the two never render together.
  const pushSupported = isPushSupported() && !showInstallHint;
  const [pushPublicKey, setPushPublicKey] = useState(null);
  const [pushEnabled, setPushEnabled] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushError, setPushError] = useState(null);
  const [testBusy, setTestBusy] = useState(false);
  const [testResult, setTestResult] = useState(null);

  useEffect(() => {
    if (pushSupported) {
      fetchPushState();
    }
  }, [pushSupported]);

  const fetchPushState = async () => {
    try {
      const key = await fetchPushPublicKey();
      setPushPublicKey(key);
      if (key) {
        setPushEnabled(Boolean(await getCurrentSubscription()));
      }
    } catch (err) {
      setPushPublicKey(null);
    }
  };

  const handlePushToggle = async () => {
    setPushError(null);
    setPushBusy(true);

    if (!pushEnabled) {
      try {
        await subscribeToPush(pushPublicKey);
        setPushEnabled(true);
      } catch (err) {
        setPushEnabled(false);
        setPushError(readHttpFailure(err).message || err.message || 'Failed to enable push notifications');
      } finally {
        setPushBusy(false);
      }
    } else {
      try {
        await unsubscribeFromPush();
        setPushEnabled(false);
      } catch (err) {
        setPushEnabled(true);
        setPushError(readHttpFailure(err).message || err.message || 'Failed to disable push notifications');
      } finally {
        setPushBusy(false);
      }
    }
  };

  // Test alert (CONTEXT.md): one alert to this Manager's own devices so they
  // can see what one looks like on the device in hand. sent: 0 means the
  // server found no subscription for them.
  const handleTestPush = async () => {
    setTestResult(null);
    setTestBusy(true);
    try {
      const res = await apiClient.post('/api/notifications/push-test');
      setTestResult((res.data && res.data.sent) > 0
        ? 'Sent. Check this device.'
        : 'No subscribed device found. Turn push on first.');
    } catch (err) {
      setTestResult(readHttpFailure(err).message || err.message || 'Failed to send the test alert');
    } finally {
      setTestBusy(false);
    }
  };

  // Only the answer is written through. A failed save drops its own key from `pending`, so the switch shows the
  // current answer for that key and no other switch moves.
  const handleToggle = async (key) => {
    if (fromDevice) return; // a disabled switch sends nothing, even from a synthetic click
    const next = !prefs[key];
    setSaveError(null);
    setPending((p) => ({ ...p, [key]: next }));
    setSavingKeys((s) => new Set(s).add(key));
    const sendNo = ++sends;
    // A save notes how many answers had landed when it was sent; its own answer lays the keys answered since then over the row.
    const landedBefore = answers.length;
    const session = currentSession();
    try {
      const res = await apiClient.put('/api/notifications/prefs', { prefs: { [key]: next } });
      // An answer whose session has ended writes nothing: its row belongs to the Manager who has since signed in.
      if (currentSession() !== session) return;
      const answer = res.data || { ...base, [key]: next };
      // A key answered while this save was out keeps that answer: the server may have written the two saves in the other
      // order. For this save's own key, only an answer sent after it counts.
      const newer = Object.fromEntries(
        answers.slice(landedBefore).filter((a) => a.key !== key || a.sendNo > sendNo).map((a) => [a.key, a.value]),
      );
      const row = { ...answer, ...newer };
      setResource(PREFS_KEY, row, { persist: true });
      answers.push({ key, sendNo, value: row[key] });
    } catch (err) {
      setSaveError(readHttpFailure(err).message || err.message);
    } finally {
      setPending((p) => { const rest = { ...p }; delete rest[key]; return rest; });
      setSavingKeys((s) => { const rest = new Set(s); rest.delete(key); return rest; });
    }
  };

  if (loading && data == null) {
    return (
      <Container maxWidth="sm" sx={{ py: 4 }} data-testid="page-loading">
        <Typography variant="h4" sx={{ mb: 3 }}>
          Notification Settings
        </Typography>
      </Container>
    );
  }

  return (
    <Container maxWidth="sm" sx={{ py: 4 }}>
      <Typography variant="h4" sx={{ mb: 3 }}>
        Notification Settings
      </Typography>

      {showInstallHint && (
        <Paper sx={{ p: 2, mb: 2 }}>
          <Typography variant="body2" data-testid="push-install-hint">
            Push alerts on iPhone and iPad need the app on your Home Screen. In Safari tap Share, then Add to Home Screen, then open Endzone Empire from there to turn alerts on.
          </Typography>
        </Paper>
      )}

      {pushSupported && pushPublicKey && (
        <Paper sx={{ p: 2, mb: 2 }}>
          {pushError && (
            <Alert severity="error" sx={{ mb: 2 }}>
              {pushError}
            </Alert>
          )}
          <FormControlLabel
            control={
              <Switch
                checked={pushEnabled}
                onChange={handlePushToggle}
                disabled={pushBusy}
              />
            }
            label="Push notifications on this device"
          />
          {pushEnabled && (
            <Box sx={{ mt: 1, display: 'flex', alignItems: 'center', gap: 2, flexWrap: 'wrap' }}>
              <Button variant="outlined" size="small" onClick={handleTestPush} disabled={testBusy}>
                Send a test alert
              </Button>
              {testResult && (
                <Typography variant="body2" data-testid="push-test-result">
                  {testResult}
                </Typography>
              )}
            </Box>
          )}
        </Paper>
      )}

      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}

      <Paper sx={{ p: 2 }}>
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
          {PREF_FIELDS.map((field) => {
            const helperId = field.helper ? `pref-helper-${field.key}` : undefined;
            return (
              <Box key={field.key}>
                <FormControlLabel
                  control={
                    <Switch
                      checked={Boolean(prefs[field.key])}
                      onChange={() => handleToggle(field.key)}
                      disabled={savingKeys.has(field.key) || fromDevice}
                      inputProps={helperId ? { 'aria-describedby': helperId } : undefined}
                    />
                  }
                  label={field.label}
                />
                {field.helper && (
                  <FormHelperText id={helperId} sx={{ mt: 0, ml: 7 }}>
                    {field.helper}
                  </FormHelperText>
                )}
              </Box>
            );
          })}
        </Box>
      </Paper>
    </Container>
  );
}

export default NotificationPrefs;
