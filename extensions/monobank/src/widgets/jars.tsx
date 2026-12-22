import { Action, ActionPanel, Icon, Widget, getPreferenceValues } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { getTokenError, getTokenFingerprint } from "../api/monobank";
import WidgetActions, { OpenCommandAction } from "../components/widgets/WidgetActions";
import { shortcuts } from "../data/shortcuts";
import { fetchClientInfo } from "../services/clientInfo";
import { WIDGET_MAX_ITEMS, getEmptyState, getStaleProps, logLoadError, takeWidgetMaxAge } from "../services/widgets";
import {
  formatJarBalanceAndGoal,
  formatJarPercentage,
  formatPlainAmount,
  getJarMenuBarTitle,
  getJarProgress,
  getSendUrl,
  progressColors,
  sortJars,
} from "../utils";

/**
 * The jars of the token identified by `scope`, in the order of "Jar Progress Menu Bar": the ones still collecting
 * first (see `sortJars`). The scope is part of the arguments, so Raycast's cache of one token's jars is never
 * shown for another token.
 */
async function loadWidgetJars(scope: string) {
  const { clientInfo, pinnedIds, updatedAt } = await fetchClientInfo({ maxAge: takeWidgetMaxAge().clientInfo });
  return { jars: sortJars(clientInfo.jars, pinnedIds).slice(0, WIDGET_MAX_ITEMS), updatedAt, scope };
}

export default function Jars() {
  const { token, jarValue } = getPreferenceValues<Preferences.Widgets.Jars>();
  const scope = getTokenFingerprint(token);
  const {
    data: loaded,
    isLoading,
    error,
    revalidate,
  } = useCachedPromise(loadWidgetJars, [scope], { onError: logLoadError });
  const tokenError = getTokenError(error);
  // Without a token monobank accepts, cached jars can't be confirmed to belong to the user.
  const data = !tokenError && loaded?.scope === scope ? loaded : undefined;
  const stale = getStaleProps(data?.updatedAt);

  return (
    <Widget.Gauges
      isLoading={isLoading}
      actions={
        <WidgetActions tokenError={tokenError} revalidate={revalidate}>
          <OpenCommandAction title="Open Accounts" command="accounts" />
        </WidgetActions>
      }
    >
      <Widget.EmptyState
        {...getEmptyState({
          tokenError,
          hasFailed: !!error && !data,
          failedTitle: "Couldn't Load Jars",
          empty: { title: "No Jars" },
        })}
      />
      {data?.jars.map((jar) => {
        const progress = getJarProgress(jar);
        const sendUrl = getSendUrl(jar.sendId);
        return (
          <Widget.Gauges.Item
            key={jar.id}
            id={jar.id}
            title={jar.title}
            // A jar without a goal has no ring to fill, and shows its balance either way.
            value={getJarMenuBarTitle(jar, jarValue)}
            fraction={progress === undefined ? undefined : Math.min(progress, 1)}
            subtitle={jar.goal ? `${formatJarPercentage(jar)} · ${formatJarBalanceAndGoal(jar)}` : undefined}
            color={progress === undefined ? undefined : progressColors.green}
            {...stale}
            actions={
              <ActionPanel>
                <Action.OpenInBrowser title="Open Top up Page" url={sendUrl} />
                <Action.CopyToClipboard title="Copy Top up Page URL" icon={Icon.Link} content={sendUrl} />
                <Action.CopyToClipboard
                  title="Copy Balance"
                  content={formatPlainAmount(jar.balance, jar.currency)}
                  shortcut={shortcuts.copyBalance}
                />
              </ActionPanel>
            }
          />
        );
      })}
    </Widget.Gauges>
  );
}
