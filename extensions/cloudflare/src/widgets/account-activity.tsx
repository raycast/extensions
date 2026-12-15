import {
  Action,
  ActionPanel,
  Color,
  getPreferenceValues,
  Icon,
  launchCommand,
  LaunchType,
  openCommandPreferences,
  Widget,
} from '@raycast/api';
import type Service from '../service';
import {
  collectSettled,
  formatRelativeTime,
  useCloudflareWidgetData,
  widgetEmptyState,
} from '../widget-utils';

type Show = Preferences.Widgets.AccountActivity['show'];

async function loadActivity(service: Service, show: Show) {
  const accounts = await service.listAccounts();
  const logs = await collectSettled(accounts, (account) =>
    service.listAuditLogs(account.id),
  );
  return logs
    .flat()
    .filter((log) => {
      if (show === 'failures') return log.action.result === 'failure';
      if (show === 'changes') return log.action.type !== 'view';
      return true;
    })
    .sort(
      (a, b) =>
        new Date(b.action.time).getTime() - new Date(a.action.time).getTime(),
    )
    .slice(0, 12)
    .map((log) => ({
      id: `${log.account.id}-${log.id}`,
      description: log.action.description,
      failed: log.action.result === 'failure',
      time: log.action.time,
      actor: log.actor.email || log.actor.type || 'Cloudflare',
      accountName: log.account.name,
    }));
}

const EMPTY_SUBTITLES: Record<Show, string> = {
  all: 'Audit log entries of the last 7 days appear here',
  changes: 'Changes made in the last 7 days appear here',
  failures: 'No failed actions in the last 7 days',
};

export default function AccountActivity() {
  const { show = 'all' } =
    getPreferenceValues<Preferences.Widgets.AccountActivity>();
  const state = useCloudflareWidgetData(loadActivity, [show]);
  const viewAuditLogs = (
    <Action
      title="View Audit Logs"
      icon={Icon.List}
      onAction={() =>
        launchCommand({
          name: 'view-audit-logs',
          type: LaunchType.UserInitiated,
        })
      }
    />
  );
  const configure = (
    <Action
      title="Filter Activity"
      icon={Icon.Gear}
      onAction={openCommandPreferences}
    />
  );

  return (
    <Widget.List
      isLoading={state.isLoading}
      layout={Widget.List.Layout.Rows}
      actions={
        <ActionPanel>
          {state.isSignedOut && state.signInAction}
          {viewAuditLogs}
          {configure}
        </ActionPanel>
      }
    >
      <Widget.EmptyState
        {...widgetEmptyState(state, {
          title: 'No activity',
          subtitle: EMPTY_SUBTITLES[show],
        })}
      />
      {(state.value ?? []).map((entry) => {
        const time = new Date(entry.time);
        return (
          <Widget.List.Item
            key={entry.id}
            id={entry.id}
            icon={{
              value: entry.failed
                ? { source: Icon.XMarkCircle, tintColor: Color.Red }
                : { source: Icon.CheckCircle, tintColor: Color.Green },
              tooltip: entry.failed ? 'Failed' : 'Succeeded',
            }}
            title={entry.description}
            accessories={[
              {
                text: formatRelativeTime(time),
                tooltip: `${entry.actor} · ${entry.accountName} · ${time.toLocaleString()}`,
              },
            ]}
            actions={
              <ActionPanel>
                <Action.CopyToClipboard
                  title="Copy Description"
                  content={entry.description}
                />
                {viewAuditLogs}
                {configure}
              </ActionPanel>
            }
          />
        );
      })}
    </Widget.List>
  );
}
