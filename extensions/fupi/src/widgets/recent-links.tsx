import {
  Action,
  ActionPanel,
  Color,
  getPreferenceValues,
  Icon,
  Widget,
} from "@raycast/api";
import { getFavicon, useCachedPromise } from "@raycast/utils";
import { Link, linkPage, listLinks } from "../api";
import {
  CommonActions,
  errorHint,
  isSignedOutError,
  SignInAction,
  useFupiSession,
} from "../widget-session";

// A widget list shows at most 12 items.
const SHOWN = 12;
// "Most clicked" looks through this many of the newest links; the API lists
// newest first and has no sort by clicks.
const LOOK_THROUGH = 100;

const host = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
};

export default function RecentLinks() {
  const { sort } = getPreferenceValues<Preferences.Widgets.RecentLinks>();
  const byClicks = sort === "clicks";
  const session = useFupiSession();

  const { data, isLoading, error, revalidate } = useCachedPromise(
    async (byClicks: boolean) => {
      const { data } = await listLinks(
        "",
        undefined,
        byClicks ? LOOK_THROUGH : SHOWN,
      );
      return byClicks
        ? [...data].sort((a, b) => b.clicks - a.clicks).slice(0, SHOWN)
        : data;
    },
    [byClicks],
    {
      execute: session.state === "ready",
      // A widget can't show a toast on its own; the empty state says what went wrong.
      onError: (e) => {
        if (isSignedOutError(e)) session.signedOut();
      },
    },
  );

  const signedOut = session.state === "signed-out";
  const links = signedOut ? [] : (data ?? []);

  return (
    <Widget.List
      layout={Widget.List.Layout.Rows}
      isLoading={
        session.state === "loading" || (session.state === "ready" && isLoading)
      }
      actions={
        <ActionPanel>
          {signedOut ? (
            <SignInAction onSignIn={session.signIn} />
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
          subtitle="Sign in to see your Fupi links"
        />
      ) : error ? (
        <Widget.EmptyState
          title="Couldn't load links"
          subtitle={errorHint(error)}
        />
      ) : (
        <Widget.EmptyState
          title="No links yet"
          subtitle="Shorten a link to see it here"
        />
      )}
      {links.map((link) => (
        <LinkItem key={link.id} link={link} />
      ))}
    </Widget.List>
  );
}

function LinkItem({ link }: { link: Link }) {
  const short = link.short_url.replace(/^https?:\/\//, "");
  const off = link.status !== "active";
  return (
    <Widget.List.Item
      id={link.id}
      title={short}
      subtitle={host(link.url)}
      icon={getFavicon(link.url, { fallback: "fupi-icon.png" })}
      accessories={[
        off
          ? {
              text: { value: "Off", color: Color.SecondaryText },
              icon: Icon.Pause,
            }
          : {
              text: link.clicks.toLocaleString(),
              icon: Icon.Mouse,
              tooltip: "Clicks",
            },
      ]}
      actions={
        <ActionPanel>
          <Action.CopyToClipboard
            title="Copy Short Link"
            content={link.short_url}
          />
          <Action.OpenInBrowser title="Open Destination" url={link.url} />
          <Action.OpenInBrowser
            title="Open Link in Fupi"
            url={linkPage(link)}
          />
        </ActionPanel>
      }
    />
  );
}
