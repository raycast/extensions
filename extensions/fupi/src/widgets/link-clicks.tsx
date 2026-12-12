import {
  Action,
  ActionPanel,
  Color,
  getPreferenceValues,
  Icon,
  Widget,
} from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import {
  APP_URL,
  FupiError,
  getStats,
  Link,
  linkPage,
  listLinks,
  Stats,
} from "../api";
import {
  CommonActions,
  errorHint,
  isSignedOutError,
  SignInAction,
  useFupiSession,
} from "../widget-session";

// One chart per link, for the most-clicked links. Four fill a full-width card;
// each one is a stats request, so the widget asks for no more than it shows.
const CHARTS = 4;
// The most-clicked links are picked from this many of the newest.
const LOOK_THROUGH = 100;
const DAY = 24 * 60 * 60 * 1000;

type Chart = { link: Link; stats: Stats };

export default function LinkClicks() {
  const days =
    Number(getPreferenceValues<Preferences.Widgets.LinkClicks>().days) || 7;
  const session = useFupiSession();

  const { data, isLoading, error, revalidate } = useCachedPromise(
    async (days: number): Promise<Chart[]> => {
      const { data } = await listLinks("", undefined, LOOK_THROUGH);
      const top = data
        .filter((l) => l.clicks > 0 && l.status === "active")
        .sort((a, b) => b.clicks - a.clicks)
        .slice(0, CHARTS);
      return Promise.all(
        top.map(async (link) => ({
          link,
          stats: await getStats(link.id, days),
        })),
      );
    },
    [days],
    {
      execute: session.state === "ready",
      onError: (e) => {
        if (isSignedOutError(e)) session.signedOut();
      },
    },
  );

  const signedOut = session.state === "signed-out";
  // Click statistics are part of Fupi's paid plan.
  const needsPlan =
    error instanceof FupiError && error.code === "plan_required";
  const charts = signedOut || needsPlan ? [] : (data ?? []);

  return (
    <Widget.Charts
      isLoading={
        session.state === "loading" || (session.state === "ready" && isLoading)
      }
      actions={
        <ActionPanel>
          {signedOut ? (
            <SignInAction onSignIn={session.signIn} />
          ) : needsPlan ? (
            <Action.OpenInBrowser
              title="See Fupi Plans"
              icon={Icon.Star}
              url={APP_URL}
            />
          ) : (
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
          subtitle="Sign in to see your clicks"
        />
      ) : needsPlan ? (
        <Widget.EmptyState
          title="Click charts are on the paid plan"
          subtitle="Upgrade in Fupi to see them"
        />
      ) : error ? (
        <Widget.EmptyState
          title="Couldn't load clicks"
          subtitle={errorHint(error)}
        />
      ) : (
        <Widget.EmptyState
          title="No clicks yet"
          subtitle="Share a short link to see clicks here"
        />
      )}
      {charts.map(({ link, stats }) => (
        <Widget.Charts.Item
          key={link.id}
          id={link.id}
          title={link.short_url.replace(/^https?:\/\//, "")}
          // Clicks and QR scans together: people who reached the link each day.
          points={stats.daily.map((d) => ({
            time: new Date(d.day),
            value: d.clicks + d.scans,
          }))}
          start={Date.now() - days * DAY}
          end={Date.now()}
          min={0}
          color={Color.Blue}
          accessories={[
            {
              text: `${stats.total.toLocaleString()} in ${days}d`,
              tooltip: `People in the last ${days} days`,
            },
          ]}
          actions={
            <ActionPanel>
              <Action.OpenInBrowser
                title="Open Link in Fupi"
                url={linkPage(link)}
              />
              <Action.CopyToClipboard
                title="Copy Short Link"
                content={link.short_url}
              />
            </ActionPanel>
          }
        />
      ))}
    </Widget.Charts>
  );
}
