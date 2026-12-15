import { Action, ActionPanel, Icon, Widget, getPreferenceValues } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { getTokenError, getTokenFingerprint } from "../api/monobank";
import { syncStatements } from "../components/MenuBarFooter";
import WidgetActions, { OpenCommandAction } from "../components/widgets/WidgetActions";
import { shortcuts } from "../data/shortcuts";
import { loadMenuSubscriptions } from "../services/subscriptions";
import { WIDGET_MAX_ITEMS, getEmptyState, logLoadError, takeWidgetMaxAge } from "../services/widgets";
import {
  formatAmount,
  formatCadence,
  formatNextDate,
  formatPerPerson,
  formatPlainAmount,
  formatShortAmount,
  formatSyncTime,
} from "../utils";

/**
 * The subscriptions "Subscriptions Menu Bar" lists, for the token identified by `scope`. They come from the stored
 * statements, so no statement is requested: "Sync Statements" keeps them up to date.
 */
function loadWidgetSubscriptions(scope: string) {
  return loadMenuSubscriptions(scope, { maxAge: takeWidgetMaxAge().clientInfo });
}

export default function UpcomingSubscriptions() {
  const { token } = getPreferenceValues<Preferences.Widgets.UpcomingSubscriptions>();
  const scope = getTokenFingerprint(token);
  const {
    data: loaded,
    isLoading,
    error,
    revalidate,
  } = useCachedPromise(loadWidgetSubscriptions, [scope], { onError: logLoadError });
  const tokenError = getTokenError(error);
  // Without a token monobank accepts, cached subscriptions can't be confirmed to belong to the user.
  const data = !tokenError && loaded?.scope === scope ? loaded : undefined;
  const now = new Date();

  // The next charges first: the ones due this week or a few days late, then the rest. Possibly cancelled ones
  // have no next charge to expect.
  const subscriptions = (data?.subscriptions ?? [])
    .filter((subscription) => subscription.status === "active")
    .sort((a, b) => a.nextDate - b.nextDate)
    .slice(0, WIDGET_MAX_ITEMS);
  // The card is only worth naming when subscriptions come from more than one account.
  const showsCard = new Set(data?.subscriptions.map((subscription) => subscription.accountId)).size > 1;
  const hasNoHistory = !!data && !data.hasHistory;

  // The dates are only as right as the history: a charge made since the last sync still shows as expected. A list
  // has nothing to mark as out of date, so each date's tooltip says how old the history is.
  const history = data?.isPartial
    ? "history still loading"
    : `statements ${formatSyncTime(data?.oldestSyncedAt ?? 0, now)}`;
  const sync = <Action title="Sync Statements" icon={Icon.ArrowClockwise} onAction={syncStatements} />;

  function getEmpty() {
    if (hasNoHistory) return { title: "No Statement History Yet", subtitle: "Sync statements to find subscriptions" };
    if (data?.subscriptions.length) return { title: "No Upcoming Charges" };
    return { title: "No Subscriptions Found" };
  }

  return (
    <Widget.List
      layout="rows"
      isLoading={isLoading}
      actions={
        <WidgetActions tokenError={tokenError} revalidate={revalidate}>
          {hasNoHistory && sync}
          <OpenCommandAction title="Open Subscriptions" command="subscriptions" />
          {!!data && !hasNoHistory && sync}
        </WidgetActions>
      }
    >
      <Widget.EmptyState
        {...getEmptyState({
          tokenError,
          hasFailed: !!error && !data,
          failedTitle: "Couldn't Load Subscriptions",
          empty: getEmpty(),
        })}
      />
      {subscriptions.map((subscription) => {
        // A row cuts the title first to fit the accessories, and at half width it's one of two columns. So the
        // amount and the date are as short as they can be, with the full ones in their tooltips.
        const details = [
          formatAmount(subscription.amount, subscription.currency),
          formatCadence(subscription.cadence),
          formatPerPerson(subscription),
          showsCard && subscription.accountName,
        ];
        const when = formatNextDate(subscription, now, { short: true });
        const fullWhen = formatNextDate(subscription, now);
        return (
          <Widget.List.Item
            key={subscription.key}
            id={subscription.key}
            icon={subscription.icon}
            title={subscription.title}
            accessories={[
              {
                text: formatShortAmount(subscription.amount, subscription.currency),
                tooltip: details.filter(Boolean).join(" · "),
              },
              { text: when, tooltip: `${fullWhen} · ${history}` },
            ]}
            actions={
              <ActionPanel>
                <OpenCommandAction
                  title="Open in Subscriptions"
                  command="subscriptions"
                  context={{ selectedKey: subscription.key }}
                />
                <Action.CopyToClipboard
                  title="Copy Amount"
                  content={formatPlainAmount(subscription.amount, subscription.currency)}
                  shortcut={shortcuts.copyAmount}
                />
              </ActionPanel>
            }
          />
        );
      })}
    </Widget.List>
  );
}
