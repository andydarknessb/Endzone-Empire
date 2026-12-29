import React, {
  useCallback, useMemo,
} from 'react';
import { Container } from '@mui/material';
import { useLocation, useParams, useSearchParams } from 'react-router-dom';
import apiClient from '../../api/apiClient';
import { useLeague } from '../../hooks/useLeague';
import { useResource } from '../../hooks/useResource';
import { DEFAULT_FORMAT } from '../public/kit/scoringFormat';
import { ErrorState, LoadingRows } from '../public/kit/DataState';
import { ProfileBody, ProfileBreadcrumb } from '../public/pages/PlayerProfilePage';
import {
  DRAFT_ROOM_RETURN_STATE,
  readDraftRoomProfileOrigin,
} from './playerProfileNavigation';

const FORMAT_BY_PRESET = {
  standard: 'standard',
  half_ppr: 'halfPpr',
  ppr: 'ppr',
};

export function formatForLeague(league) {
  const presetFormat = FORMAT_BY_PRESET[league?.scoring_preset];
  if (presetFormat) return presetFormat;

  const reception = Number(league?.scoring_rules?.receiving?.reception);
  if (reception === 0) return 'standard';
  if (reception === 0.5) return 'halfPpr';
  if (reception === 1) return 'ppr';
  return DEFAULT_FORMAT;
}

function AuthenticatedPlayerProfilePage() {
  const { playerId } = useParams();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const seasonParam = searchParams.get('season');
  const leagueParam = searchParams.get('leagueId');
  const season = seasonParam != null && /^\d+$/.test(seasonParam) ? Number(seasonParam) : null;
  const leagueId = leagueParam != null && /^\d+$/.test(leagueParam) ? Number(leagueParam) : null;
  const draftRoomOrigin = readDraftRoomProfileOrigin(location.state, leagueId);
  const profileNavigationState = useMemo(
    () => (draftRoomOrigin ? { playerProfileOrigin: draftRoomOrigin } : undefined),
    [draftRoomOrigin]
  );
  const breadcrumb = draftRoomOrigin
    ? {
      label: 'Draft room',
      to: `${draftRoomOrigin.pathname}${draftRoomOrigin.search}`,
      state: DRAFT_ROOM_RETURN_STATE,
      replace: true,
    }
    : { label: 'Players', to: '/player' };
  // A refresh paints the last visit's profile from the device while this request is out (ADR 0074).
  // The body is keyed by the request, so a new player or season remounts it, as every load did before a copy could paint.
  const profileKey = ['player-profile', String(playerId), season == null ? 'current' : String(season)];
  const {
    data: player, loading: profileLoading, error: profileError, refetch: refetchProfile,
  } = useResource(
    profileKey,
    () => apiClient.get(`/api/public/players/${playerId}`, { params: season == null ? {} : { season } })
      .then((profileResponse) => profileResponse.data),
    { persist: true }
  );
  // The shared league entry every other league page reads, so arriving here
  // from one costs no request. A null id never fetches, and a league that
  // fails to load is not an error for this page: the profile still renders,
  // in the default format, which is why leagueError is not read.
  const { league, loading: leagueLoading, refetch: refetchLeague } = useLeague(leagueId, { persist: true });
  const format = formatForLeague(league);

  // ProfileBody takes the format as an initial value, so it has to be settled
  // before the body mounts: a format arriving later would reset a switch the
  // reader had already flipped. Waiting on the league only while it has no row
  // to show keeps a failed league request from holding the profile back.
  //
  // Only the body waits on it. A profile that rejected, or that came back with
  // nothing, is already final, and its message (with the Retry button under the
  // error) has to be reachable even when the league request is slow or never
  // answers at all. That is what `player` gates on here: it is null in
  // both of those branches, and neither renders a format.
  const formatPending = leagueId != null && leagueLoading && !league;
  const loading = (profileLoading && player == null) || (player != null && formatPending);

  const retry = useCallback(() => {
    refetchProfile();
    // A failed league response is never cached, so a retry of the profile
    // retries the league too, as it did when both rode on one request.
    refetchLeague();
  }, [refetchLeague, refetchProfile]);

  const changeSeason = useCallback((next) => {
    setSearchParams((current) => {
      const params = new URLSearchParams(current);
      if (next == null) params.delete('season');
      else params.set('season', String(next));
      return params;
    }, { replace: true, state: profileNavigationState });
  }, [profileNavigationState, setSearchParams]);

  return (
    <Container maxWidth="lg" sx={{ py: 4 }}>
      <ProfileBreadcrumb
        {...breadcrumb}
        currentLabel={player?.name}
      />
      {loading && <LoadingRows rows={6} height={60} />}
      {!loading && profileError && (
        <ErrorState message="We couldn't load this player." onRetry={retry} />
      )}
      {!loading && !profileError && !player && (
        <ErrorState message="Player not found." />
      )}
      {!loading && !profileError && player && (
        <ProfileBody
          key={profileKey.join(':')}
          player={player}
          onSeasonChange={changeSeason}
          initialFormat={format}
          showBreadcrumb={false}
          relatedPlayerNavigation={draftRoomOrigin ? {
            search: `?leagueId=${leagueId}`,
            state: profileNavigationState,
          } : undefined}
        />
      )}
    </Container>
  );
}

export default AuthenticatedPlayerProfilePage;
