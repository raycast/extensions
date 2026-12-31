import { Clipboard, Icon, LaunchType, MenuBarExtra, launchCommand, open, openExtensionPreferences } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { getCreditBalance } from "./lib/api";
import { ChatAcademiaError } from "./lib/mcp-protocol";
import { formatCitation } from "./lib/citation";
import { APP_ORIGIN } from "./lib/config";
import { getRecentSearches, getSavedPapers } from "./lib/storage";
import { preferredStyle } from "./components/paper-actions";
import { truncate } from "./lib/markdown";
import { showFailure } from "./lib/notify";

// A disabled or missing target command rejects launchCommand: say which
// command could not open and how to fix it. Menu bar commands run in the
// background, where toasts throw, so failures show as a HUD.
async function launch(name: string, title: string, context?: Record<string, string>) {
  try {
    await launchCommand({ name, type: LaunchType.UserInitiated, context });
  } catch (error) {
    await showFailure(error, {
      title: `Could not open ${title}`,
      message: `Enable "${title}" in Raycast Settings → Extensions → ChatAcademia`,
    });
  }
}

async function run(title: string, action: () => Promise<unknown>) {
  try {
    await action();
  } catch (error) {
    await showFailure(error, { title });
  }
}

export default function CreditsMenuBar() {
  const { data, isLoading } = usePromise(
    async () => {
      const [recent, saved] = await Promise.all([getRecentSearches(), getSavedPapers()]);
      const items = { recent: recent.slice(0, 5), saved: saved.slice(0, 5) };
      try {
        const credits = await getCreditBalance({ interactive: false });
        return { needsSignIn: false, credits, ...items };
      } catch (error) {
        return {
          needsSignIn: error instanceof ChatAcademiaError && error.kind === "auth",
          credits: undefined,
          ...items,
        };
      }
    },
    [],
    {
      // The hook's default failure toast throws in a menu bar command.
      onError: (error) => showFailure(error, { title: "Could not load ChatAcademia" }),
    },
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
      {data?.needsSignIn ? (
        <MenuBarExtra.Item
          title="Sign In to ChatAcademia…"
          icon={Icon.Person}
          onAction={() => launch("account", "Account")}
        />
      ) : (
        <MenuBarExtra.Section title="Credits">
          <MenuBarExtra.Item
            title={
              available !== undefined ? `${available.toLocaleString("en-US")} credits available` : "Credits unavailable"
            }
            icon={Icon.Coins}
            onAction={() => launch("account", "Account")}
          />
        </MenuBarExtra.Section>
      )}
      <MenuBarExtra.Section title="Quick Actions">
        <MenuBarExtra.Item
          title="Search Papers"
          icon={Icon.MagnifyingGlass}
          onAction={() => launch("search-papers", "Search Papers")}
        />
        <MenuBarExtra.Item
          title="Verify Citations"
          icon={Icon.CheckCircle}
          onAction={() => launch("verify-citations", "Verify Citations")}
        />
        <MenuBarExtra.Item
          title="Open ChatAcademia"
          icon={Icon.Globe}
          onAction={() => run("Could not open ChatAcademia", () => open(APP_ORIGIN))}
        />
      </MenuBarExtra.Section>
      {data?.recent.length ? (
        <MenuBarExtra.Section title="Recent Searches">
          {data.recent.map((item) => (
            <MenuBarExtra.Item
              key={`${item.kind}-${item.query}`}
              title={truncate(item.query, 50)}
              icon={item.kind === "papers" ? Icon.Document : Icon.Coins}
              onAction={() =>
                item.kind === "papers"
                  ? launch("search-papers", "Search Papers", { query: item.query })
                  : launch("search-grants", "Search Grants", { query: item.query })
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
              onAction={(event) =>
                event.type === "left-click"
                  ? run("Could not open the paper", () => open(paper.url))
                  : run("Could not copy the citation", () => Clipboard.copy(formatCitation(paper, style)))
              }
              alternate={
                <MenuBarExtra.Item
                  title={`Copy Citation: ${truncate(paper.title, 40)}`}
                  icon={Icon.QuoteBlock}
                  onAction={() =>
                    run("Could not copy the citation", () => Clipboard.copy(formatCitation(paper, style)))
                  }
                />
              }
            />
          ))}
        </MenuBarExtra.Section>
      ) : null}
      <MenuBarExtra.Section>
        <MenuBarExtra.Item
          title="Preferences…"
          icon={Icon.Gear}
          onAction={() => run("Could not open preferences", openExtensionPreferences)}
        />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
