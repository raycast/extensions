import { Clipboard, Icon, LaunchType, MenuBarExtra, launchCommand, open, openExtensionPreferences } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { getCreditBalance } from "./lib/api";
import { isSignedIn } from "./lib/auth";
import { formatCitation } from "./lib/citation";
import { APP_ORIGIN } from "./lib/config";
import { getRecentSearches, getSavedPapers } from "./lib/storage";
import { preferredStyle } from "./components/paper-actions";
import { truncate } from "./lib/markdown";

export default function CreditsMenuBar() {
  const { data, isLoading } = useCachedPromise(
    async () => {
      const signedIn = await isSignedIn();
      const [recent, saved] = await Promise.all([getRecentSearches(), getSavedPapers()]);
      // Never start a sign-in from the menu bar: only read credits when a
      // session already exists.
      const credits = signedIn ? await getCreditBalance().catch(() => undefined) : undefined;
      return { signedIn, credits, recent: recent.slice(0, 5), saved: saved.slice(0, 5) };
    },
    [],
    { keepPreviousData: true },
  );

  const available = data?.credits?.availableCredits;
  const style = preferredStyle();

  return (
    <MenuBarExtra
      isLoading={isLoading}
      icon={{ source: { light: "menubar-icon.png", dark: "menubar-icon@dark.png" } }}
      title={available !== undefined ? available.toLocaleString("en-US") : undefined}
      tooltip="ChatAcademia credits"
    >
      {data && !data.signedIn ? (
        <MenuBarExtra.Item
          title="Sign In to ChatAcademia…"
          icon={Icon.Person}
          onAction={() => launchCommand({ name: "account", type: LaunchType.UserInitiated })}
        />
      ) : (
        <MenuBarExtra.Section title="Credits">
          <MenuBarExtra.Item
            title={
              available !== undefined ? `${available.toLocaleString("en-US")} credits available` : "Credits unavailable"
            }
            icon={Icon.Coins}
            onAction={() => launchCommand({ name: "account", type: LaunchType.UserInitiated })}
          />
        </MenuBarExtra.Section>
      )}
      <MenuBarExtra.Section title="Quick Actions">
        <MenuBarExtra.Item
          title="Search Papers"
          icon={Icon.MagnifyingGlass}
          onAction={() => launchCommand({ name: "search-papers", type: LaunchType.UserInitiated })}
        />
        <MenuBarExtra.Item
          title="Verify Citations"
          icon={Icon.CheckCircle}
          onAction={() => launchCommand({ name: "verify-citations", type: LaunchType.UserInitiated })}
        />
        <MenuBarExtra.Item title="Open ChatAcademia" icon={Icon.Globe} onAction={() => open(APP_ORIGIN)} />
      </MenuBarExtra.Section>
      {data?.recent.length ? (
        <MenuBarExtra.Section title="Recent Searches">
          {data.recent.map((item) => (
            <MenuBarExtra.Item
              key={`${item.kind}-${item.query}`}
              title={truncate(item.query, 50)}
              icon={item.kind === "papers" ? Icon.Document : Icon.Coins}
              onAction={() =>
                launchCommand({
                  name: item.kind === "papers" ? "search-papers" : "search-grants",
                  type: LaunchType.UserInitiated,
                  context: { query: item.query },
                })
              }
            />
          ))}
        </MenuBarExtra.Section>
      ) : null}
      {data?.saved.length ? (
        <MenuBarExtra.Section title="Saved Papers">
          {data.saved.map((paper) => (
            <MenuBarExtra.Item
              key={paper.id}
              title={truncate(paper.title, 50)}
              icon={Icon.Bookmark}
              tooltip="Click to open, ⌥-click to copy citation"
              onAction={async (event) => {
                if (event.type === "left-click") await open(paper.url);
                else await Clipboard.copy(formatCitation(paper, style));
              }}
              alternate={
                <MenuBarExtra.Item
                  title={`Copy Citation: ${truncate(paper.title, 40)}`}
                  icon={Icon.QuoteBlock}
                  onAction={() => Clipboard.copy(formatCitation(paper, style))}
                />
              }
            />
          ))}
        </MenuBarExtra.Section>
      ) : null}
      <MenuBarExtra.Section>
        <MenuBarExtra.Item title="Preferences…" icon={Icon.Gear} onAction={openExtensionPreferences} />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
