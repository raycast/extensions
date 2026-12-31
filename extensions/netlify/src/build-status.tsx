import {
  Action,
  ActionPanel,
  Icon,
  Keyboard,
  LaunchProps,
  List,
} from '@raycast/api';
import { getProgressIcon, usePromise } from '@raycast/utils';
import { ReactNode } from 'react';

import TeamDropdown from './components/team-dropdown';
import api from './utils/api';
import { APP_URL } from './utils/constants';
import { formatDate, shortDate } from './utils/format';
import { parseTeamLaunch } from './utils/launch';
import { minutesGauge } from './utils/widgets';
import { useTeams } from './utils/hooks';
import { BuildStatus } from './utils/interfaces';
import { LoadErrorView } from './components/load-error';
import { OpenOnNetlify } from './components/actions';

export default function Command({
  launchContext,
}: LaunchProps<{ launchContext?: Record<string, unknown> }>) {
  const {
    isLoadingTeams,
    teamsError,
    revalidateTeams,
    teams,
    teamSlug,
    setTeamSlug,
  } = useTeams({
    scoped: true,
    initialSlug: parseTeamLaunch(launchContext),
  });
  const team = teams.find((team) => team.slug === teamSlug);

  const {
    data: status,
    isLoading,
    error,
    revalidate,
  } = usePromise(
    async (teamId?: string) =>
      teamId ? await api.getBuildStatus(teamId) : undefined,
    [team?.id],
    { onError: () => {} },
  );

  const actions = (
    <ActionPanel>
      {/* Usage & billing lives under the team page; its exact path isn't documented. */}
      <OpenOnNetlify
        title="Open Team on Netlify"
        icon={Icon.CreditCard}
        url={`${APP_URL}/teams/${teamSlug}`}
      />
      <Action
        title="Refresh"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={revalidate}
      />
    </ActionPanel>
  );

  return (
    <List
      isLoading={isLoadingTeams || isLoading}
      searchBarAccessory={
        teams.length > 1 ? (
          <TeamDropdown
            required
            teamSlug={teamSlug}
            setTeamSlug={setTeamSlug}
            teams={teams}
          />
        ) : undefined
      }
      searchBarPlaceholder="Filter build status"
    >
      {teamsError ? (
        <LoadErrorView
          error={teamsError}
          what="Teams"
          onRetry={revalidateTeams}
        />
      ) : error ? (
        <LoadErrorView error={error} what="Build Status" onRetry={revalidate} />
      ) : status ? (
        <StatusItems status={status} actions={actions} />
      ) : isLoadingTeams || isLoading ? null : !team ? (
        <List.EmptyView
          title="No Team Selected"
          description="Choose a team in the dropdown."
        />
      ) : (
        <List.EmptyView
          title="No Build Status"
          description="Netlify returned no build status for this team."
          actions={actions}
        />
      )}
    </List>
  );
}

function StatusItems({
  status,
  actions,
}: {
  status: BuildStatus;
  actions: ReactNode;
}) {
  const { minutes } = status;
  const gauge = minutesGauge(status);
  return (
    <>
      <List.Section title="Builds">
        <List.Item
          icon={Icon.Hammer}
          title="Running"
          accessories={[{ text: String(status.active) }]}
          actions={actions}
        />
        <List.Item
          icon={Icon.Clock}
          title="Queued"
          accessories={[{ text: String(status.enqueued) }]}
          actions={actions}
        />
      </List.Section>
      <List.Section title="Build minutes this period">
        <List.Item
          icon={gauge ? getProgressIcon(gauge.fraction) : Icon.Stopwatch}
          title="Used"
          accessories={[
            {
              text: gauge
                ? `${gauge.used} of ${gauge.included} min`
                : `${minutes.current} min`,
            },
          ]}
          actions={actions}
        />
        {minutes.period_end_date && (
          <List.Item
            icon={Icon.Calendar}
            title="Period ends"
            accessories={[{ text: shortDate(minutes.period_end_date) }]}
            actions={actions}
          />
        )}
        {minutes.last_updated_at && (
          <List.Item
            icon={Icon.ArrowClockwise}
            title="Last updated"
            accessories={[
              {
                date: new Date(minutes.last_updated_at),
                tooltip: formatDate(minutes.last_updated_at),
              },
            ]}
            actions={actions}
          />
        )}
      </List.Section>
    </>
  );
}
