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
  staleAccessory,
  isSignedOutError,
  SignInAction,
  FupiSession,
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

function RecentLinksCard({ session }: { session: FupiSession }) {
  const { sort } = getPreferenceValues<Preferences.Widgets.RecentLinks>();
  const byClicks = sort === "clicks";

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
      // A widget cannot show a toast on its own; the card says what went wrong.
      onError: () => undefined,
    },
  );

  // The sign-in or API key stopped working since the card was opened.
  const signedOut = isSignedOutError(error);
  const links = signedOut ? [] : (data ?? []);
  // A failed refresh keeps the last links on the card; say they are old.
  const stale = !!error && !signedOut && links.length > 0;

  return (
    <Widget.List
      layout={Widget.List.Layout.Rows}
      // Straight from the data hook: the first render with false completes the run.
      isLoading={isLoading}
      actions={
        <ActionPanel>
          {signedOut ? (
            <SignInAction
              onSignIn={async () => {
                await session.signIn();
                revalidate();
              }}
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
        <LinkItem key={link.id} link={link} stale={stale ? error : undefined} />
      ))}
    </Widget.List>
  );
}

function LinkItem({ link, stale }: { link: Link; stale?: Error }) {
  const short = link.short_url.replace(/^https?:\/\//, "");
  const off = link.status !== "active";
  return (
    <Widget.List.Item
      id={link.id}
      title={short}
      subtitle={host(link.url)}
      icon={getFavicon(link.url, { fallback: "fupi-icon.png" })}
      accessories={[
        ...(stale ? [staleAccessory(stale)] : []),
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

/**
 * Checks for a saved sign-in first, and only mounts the card that fetches
 * once there is one, so the card's loading state comes from its data alone.
 */
export default function RecentLinks() {
  const session = useFupiSession();
  if (session.state === "ready") return <RecentLinksCard session={session} />;
  return (
    <Widget.List
      layout={Widget.List.Layout.Rows}
      isLoading={session.state === "loading"}
      actions={
        <ActionPanel>
          <SignInAction onSignIn={session.signIn} />
          <CommonActions />
        </ActionPanel>
      }
    >
      <Widget.EmptyState
        title="Signed out"
        subtitle="Sign in to see your Fupi links"
      />
    </Widget.List>
  );
}
