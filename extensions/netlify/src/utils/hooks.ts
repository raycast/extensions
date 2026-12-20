import { useCachedState, usePromise } from '@raycast/utils';
import { useState } from 'react';

import api from './api';
import { Team } from './interfaces';
import { pickTeam } from './sites';

interface TeamsHook {
  isLoadingTeams: boolean;
  teamsError?: Error;
  revalidateTeams: () => void;
  teams: Team[];
  teamSlug: string;
  setTeamSlug: (slug: string) => void;
}

export function useTeams({
  scoped,
  initialSlug,
}: {
  scoped: boolean;
  initialSlug?: string;
}): TeamsHook {
  const [rememberedSlug, setRememberedSlug] = useCachedState<string>(
    'teamSlug',
    '',
  );
  const [launchSlug, setLaunchSlug] = useState<string>();

  const { data, isLoading, error, revalidate } = usePromise(
    async () => {
      const teams = await api.getTeams();
      const initial = initialSlug ? pickTeam(teams, initialSlug) : undefined;
      if (initial) {
        setLaunchSlug(initial.slug);
      } else if (scoped && (teams.length === 1 || !rememberedSlug)) {
        setRememberedSlug(pickTeam(teams, '')?.slug ?? '');
      }
      return teams;
    },
    [],
    { onError: () => {} },
  );

  return {
    isLoadingTeams: isLoading,
    teamsError: error,
    revalidateTeams: revalidate,
    teams: data || [],
    teamSlug: launchSlug ?? rememberedSlug,
    setTeamSlug: (slug) => {
      setLaunchSlug(undefined);
      setRememberedSlug(slug);
    },
  };
}
