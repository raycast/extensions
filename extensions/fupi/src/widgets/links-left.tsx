import { Action, ActionPanel, Color, Icon, Widget } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { APP_URL, getUsage } from "../api";
import {
  CommonActions,
  errorHint,
  isSignedOutError,
  SignInAction,
  useFupiSession,
} from "../widget-session";

/** Green with plenty left, orange when a fifth or less is left, red when none. */
function colorFor(left: number, limit: number) {
  if (left <= 0) return Color.Red;
  return left / limit <= 0.2 ? Color.Orange : Color.Green;
}

const ICON = "fupi-icon.png";

const resetDay = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    // Fupi resets the count at the start of the month in UTC; shown in local
    // time, that could read as the last day of the old month.
    timeZone: "UTC",
  });

export default function LinksLeft() {
  const session = useFupiSession();
  const { data, isLoading, error, revalidate } = useCachedPromise(
    getUsage,
    [],
    {
      execute: session.state === "ready",
      onError: (e) => {
        if (isSignedOutError(e)) session.signedOut();
      },
    },
  );

  const signedOut = session.state === "signed-out";
  const usage = signedOut ? undefined : data;
  // After a failed refresh the last numbers stay, marked as out of date.
  const stale = !!error && !!usage;

  const month = usage?.links_per_month;
  const day = usage?.links_per_day;

  return (
    <Widget.Gauges
      // A ring with the Fupi icon inside it, so the card says whose number it
      // is. (Dials have no room for an icon, and Raycast shows the widget's own
      // icon only on empty and failed cards.)
      variant={Widget.Gauges.Variant.Ring}
      isLoading={
        session.state === "loading" || (session.state === "ready" && isLoading)
      }
      actions={
        <ActionPanel>
          {signedOut ? (
            <SignInAction onSignIn={session.signIn} />
          ) : (
            <Action.OpenInBrowser
              title="See Plans in Fupi"
              icon={Icon.Star}
              url={APP_URL}
            />
          )}
          {!signedOut && (
            <Action
              title="Reload"
              icon={Icon.ArrowClockwise}
              onAction={revalidate}
            />
          )}
          <CommonActions />
        </ActionPanel>
      }
    >
      {signedOut ? (
        <Widget.EmptyState
          title="Signed out"
          subtitle="Sign in to see your links left"
        />
      ) : (
        <Widget.EmptyState
          title="Couldn't load usage"
          subtitle={errorHint(error)}
        />
      )}
      {usage &&
        (month == null ? (
          <Widget.Gauges.Item
            title="Links left"
            icon={ICON}
            value="No limit"
            subtitle="Fupi links"
            tooltip={`${usage.links_this_month.toLocaleString()} made this month on ${usage.plan_name}`}
            color={Color.Green}
            isStale={stale}
          />
        ) : (
          <Widget.Gauges.Item
            // With an icon, the title and tooltip show on hover.
            title="Left this month"
            icon={ICON}
            value={(usage.links_remaining ?? 0).toLocaleString()}
            subtitle="Fupi links left"
            // The ring fills as links are used, so a full ring means none left.
            fraction={month > 0 ? usage.links_this_month / month : 1}
            tooltip={`${usage.links_this_month.toLocaleString()} of ${month.toLocaleString()} used, resets ${resetDay(usage.resets_at)} (${usage.plan_name} plan)`}
            color={colorFor(usage.links_remaining ?? 0, month)}
            isStale={stale}
          />
        ))}
      {usage && day != null && (
        <Widget.Gauges.Item
          title="Left in 24h"
          icon={ICON}
          value={Math.max(0, day - usage.links_today).toLocaleString()}
          subtitle="Fupi links today"
          fraction={day > 0 ? usage.links_today / day : 1}
          tooltip={`${usage.links_today} of ${day} used in the last 24 hours. New accounts also have a daily allowance in their first week.`}
          color={colorFor(day - usage.links_today, day)}
          isStale={stale}
        />
      )}
    </Widget.Gauges>
  );
}
