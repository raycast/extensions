import {
  Action,
  ActionPanel,
  Icon,
  Widget,
  openExtensionPreferences,
} from '@raycast/api';
import { ReactNode } from 'react';

import { describeApiError } from '../utils/errors';
import { openBuildStatus, openSite } from '../utils/launch';

export function CardActions({
  error,
  open,
  onReload,
}: {
  error?: Error;
  open: ReactNode;
  onReload: () => void;
}) {
  const unauthorized =
    !!error && describeApiError(error).kind === 'unauthorized';
  const failed = !!error && !unauthorized;
  const reload = (
    <Action
      title={failed ? 'Retry' : 'Reload'}
      icon={Icon.ArrowClockwise}
      onAction={onReload}
    />
  );
  return (
    <ActionPanel>
      {unauthorized && (
        <Action
          title="Open Extension Preferences"
          icon={Icon.Gear}
          onAction={openExtensionPreferences}
        />
      )}
      {failed && reload}
      {open}
      {!failed && reload}
    </ActionPanel>
  );
}

export function cardMessage(
  error: Error | undefined,
  what: string,
  empty: Widget.EmptyState.Props,
): Widget.EmptyState.Props {
  if (!error) return empty;
  const { kind, message } = describeApiError(error);
  return kind === 'unauthorized'
    ? {
        title: 'Netlify Token Invalid',
        subtitle: 'Click to update your API token.',
      }
    : {
        title: `Couldn't Load ${what}`,
        subtitle: `${message}. Click to retry.`,
      };
}

export const SITE_NOT_FOUND = {
  title: 'Site Not Found',
  subtitle: 'Check the Site preference.',
};

export const TEAM_NOT_FOUND = {
  title: 'Team Not Found',
  subtitle: 'Check the Team preference.',
};

export const OpenSearchSites = () => (
  <Action
    title="Open Search Sites"
    icon={Icon.MagnifyingGlass}
    onAction={() => openSite()}
  />
);

export const OpenBuildStatus = ({ teamSlug }: { teamSlug: string }) => (
  <Action
    title="Open Build Status"
    icon={Icon.Hammer}
    onAction={() => openBuildStatus(teamSlug)}
  />
);

export const STALE_TOOLTIP = 'Out of date: the last refresh failed.';

export const staleAccessory: Widget.Accessory = {
  icon: Icon.Warning,
  tooltip: STALE_TOOLTIP,
};
