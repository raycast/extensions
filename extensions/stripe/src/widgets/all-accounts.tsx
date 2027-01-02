import { ActionPanel, Icon, Widget, getPreferenceValues } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import {
  ManageAccountsAction,
  OpenCommandAction,
  OpenInDashboardAction,
  ReloadAction,
} from "@src/components/widgets/widget-actions";
import { useScopedData } from "@src/components/widgets/use-widget-data";
import { createWidgetStripeClient } from "@src/lib/stripe-client";
import { getActiveProfileConfig } from "@src/utils/profile-storage";
import {
  loadAccountSummary,
  isAccountEntries,
  loadAllAccounts,
  splitAccountTargets,
  type AccountEntry,
} from "@src/lib/widgets/all-accounts";
import { ALL_ACCOUNTS_MAX_PROFILES, WIDGET_MAX_ITEMS } from "@src/lib/widgets/constants";
import { dashboardUrl } from "@src/lib/widgets/dashboard";
import { classifyWidgetError, describeErrorForLog, describeLoadError } from "@src/lib/widgets/errors";
import { getStaleProps } from "@src/lib/widgets/stale";
import { environmentLabel } from "@src/lib/account-switch";
import { CORRUPT_ACCOUNTS, READ_ACCOUNTS_FAILED, loadAllAccountTargets } from "@src/lib/widgets/target";
import { parseWidgetPeriod } from "@src/lib/widgets/time";
import { allAccountsStats } from "@src/lib/widgets/view";

const logError = (error: unknown) => console.error(describeErrorForLog(error));

/**
 * Available balance and gross volume for the chosen period (today, this week or this month) for every account with a
 * key for the environment (the widget's preference, or the active environment for every account). Accounts load
 * independently: one failing shows "Error" without hiding the others. Read-only.
 */
export default function AllAccountsWidget() {
  const preferences = getPreferenceValues<Preferences.Widgets.AllAccounts>();
  const period = parseWidgetPeriod(preferences.period);
  const config = usePromise(
    (environment: string) => loadAllAccountTargets(getActiveProfileConfig, { environment }),
    [preferences.environment ?? "follow"],
    { onError: logError },
  );
  const resolved = config.data?.kind === "ok" ? config.data : undefined;
  const split = resolved ? splitAccountTargets(resolved.targets, ALL_ACCOUNTS_MAX_PROFILES) : undefined;

  const { data, updatedAt, error, isLoading, revalidate } = useScopedData<AccountEntry[]>(
    "all-accounts",
    // The period is part of the cache scope: switching the preference never shows another period's numbers.
    resolved && resolved.targets.length > 0 ? `${resolved.scope}:${period}` : undefined,
    (previous, { deadline }) => {
      const now = new Date();
      return loadAllAccounts(
        split?.load ?? [],
        (target) => loadAccountSummary(createWidgetStripeClient(target.apiKey), now, period, { deadline }),
        { now: now.getTime(), previous },
      );
    },
    isAccountEntries,
  );
  const reload = () => {
    config.revalidate();
    revalidate();
  };

  const env = resolved ? environmentLabel(resolved.environment) : "";
  const emptyState = (() => {
    if (config.error) return READ_ACCOUNTS_FAILED;
    if (config.data?.kind === "corrupt") return CORRUPT_ACCOUNTS;
    if (resolved && resolved.targets.length === 0) {
      return { title: `No ${env} Keys`, subtitle: "Add one in Manage Stripe Accounts" };
    }
    if (error && !data) return describeLoadError(classifyWidgetError(error), `${env} accounts`);
    return { title: "All Accounts", subtitle: "Loading…" };
  })();

  const stats =
    resolved && data
      ? allAccountsStats(data, resolved.environment, {
          maxItems: WIDGET_MAX_ITEMS,
          notLoaded: split?.notLoaded ?? 0,
          withoutKey: resolved.withoutKey,
        })
      : [];

  return (
    <Widget.Stats
      isLoading={config.isLoading || isLoading || (!!resolved && resolved.targets.length > 0 && !data && !error)}
      actions={
        <ActionPanel>
          {resolved && resolved.targets.length > 0 ? (
            <>
              <OpenCommandAction title="Switch Stripe Account" command="switch-account" icon={Icon.Switch} />
              <ReloadAction onReload={reload} />
              <ManageAccountsAction />
            </>
          ) : (
            <>
              <ManageAccountsAction />
              <ReloadAction onReload={reload} />
            </>
          )}
        </ActionPanel>
      }
    >
      <Widget.EmptyState {...emptyState} />
      {resolved &&
        stats.map((stat) => {
          const target = resolved.targets.find((t) => t.profileId === stat.profileId);
          const label = target?.label ?? `${env} accounts`;
          const staleProps = getStaleProps({
            updatedAt: stat.updatedAt ?? updatedAt,
            widget: "all-accounts",
            label,
            refreshFailed: !!error || !!stat.stale,
            detail: stat.detail,
          });
          const link = stat.link;
          return (
            <Widget.Stats.Item
              key={stat.id}
              id={stat.id}
              title={stat.title}
              value={stat.value}
              {...staleProps}
              actions={
                <ActionPanel>
                  {stat.retry && <ReloadAction onReload={reload} />}
                  {target && link && "dashboardPath" in link && (
                    <OpenInDashboardAction title={link.title} url={dashboardUrl(target, link.dashboardPath)} />
                  )}
                  {link && "command" in link && <ManageAccountsAction />}
                </ActionPanel>
              }
            />
          );
        })}
    </Widget.Stats>
  );
}
