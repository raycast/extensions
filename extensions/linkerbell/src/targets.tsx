// Profiles and browsers from state.json as list items, grouped by browser: used by "Open Link in Profile",
// "Search Tabs" (open a tab elsewhere) and "New Window".
import { Action, ActionPanel, closeMainWindow, Color, Icon, Image, List, showHUD } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useState, type ReactNode } from "react";
import { browserApp, browserIcon, callApi, matchesAllWords, type Profile, type State } from "./linkerbell";

/** Where a link goes: `?profile=<id>` or `?browser=<id>` of the API. */
export interface Target {
  kind: "profile" | "browser";
  id: string;
  privateWindow?: boolean;
}

export const targetParams = (t: Target) => ({ [t.kind]: t.id });

function profileIcon(state: State, p: Profile): Image.ImageLike {
  if (p.avatar) return { source: p.avatar, mask: Image.Mask.Circle };
  return browserIcon(state, p.browser, { source: Icon.PersonCircle, tintColor: Color.Blue });
}

/** Sections: one per browser with profiles, then the plain browsers. Targets switched off in LinkerBell are left out.
 * Filters itself (the List needs `filtering={false}`): every word of `search` must match the profile, its browser or
 * its email, so "brave person 1" works, which the launchers' own filter (title or one keyword) doesn't find. */
export function TargetSections(props: { state: State; search: string; actions: (t: Target) => ReactNode }) {
  const { state, search, actions } = props;
  const byBrowser = new Map<string, Profile[]>();
  for (const p of state.profiles) {
    if (!p.visible || !matchesAllWords(search, [p.name, p.email, browserApp(state, p.browser)?.name])) continue;
    const list = byBrowser.get(p.browser) ?? [];
    list.push(p);
    byBrowser.set(p.browser, list);
  }
  return (
    <>
      {[...byBrowser.entries()].map(([browser, profiles]) => (
        <List.Section key={browser} title={browserApp(state, browser)?.name ?? browser}>
          {profiles.map((p) => (
            <List.Item
              key={p.id}
              icon={profileIcon(state, p)}
              title={p.name}
              subtitle={p.email}
              actions={actions({ kind: "profile", id: p.id, privateWindow: p.privateWindow })}
            />
          ))}
        </List.Section>
      ))}
      <List.Section title="Browsers">
        {state.browsers
          .filter((b) => b.visible && matchesAllWords(search, [b.name]))
          .map((b) => (
            <List.Item
              key={b.id}
              icon={{ fileIcon: b.path }}
              title={b.name}
              actions={actions({ kind: "browser", id: b.id, privateWindow: b.privateWindow })}
            />
          ))}
      </List.Section>
    </>
  );
}

/** Pick a profile or browser for a link: open it there, in a new window, or privately. The link may still be
 * loading (selection, clipboard, front tab); an action waits for it instead of doing nothing. */
export function ProfilePicker(props: { state: State; link: Promise<string | undefined>; pushed?: boolean }) {
  const { state, link, pushed } = props;
  const { data: url, isLoading } = usePromise(() => link, []);
  const [search, setSearch] = useState("");

  const open = async (t: Target, extra: Record<string, string> = {}) => {
    const resolved = await link;
    if (!resolved) return showHUD("No link found: pass one, select one or copy one");
    await closeMainWindow();
    await callApi("open", { url: resolved, ...targetParams(t), ...extra });
  };

  return (
    <List
      isLoading={isLoading}
      filtering={false}
      onSearchTextChange={setSearch}
      searchBarPlaceholder={url ? `Open ${url} in…` : "Search profiles and browsers"}
      navigationTitle={pushed && url ? `Open ${url}` : undefined}
    >
      {!isLoading && !url ? (
        <List.EmptyView
          icon={Icon.Link}
          title="No link"
          description="Pass a URL, select or copy one, then try again."
        />
      ) : (
        <TargetSections
          state={state}
          search={search}
          actions={(t) => (
            <ActionPanel>
              <Action title="Open" icon={Icon.Globe} onAction={() => open(t)} />
              <Action
                title="Open in New Window"
                icon={Icon.Window}
                shortcut={{ modifiers: ["cmd"], key: "return" }}
                onAction={() => open(t, { "new-window": "1" })}
              />
              {t.privateWindow && (
                <Action
                  title="Open Privately"
                  icon={Icon.EyeDisabled}
                  shortcut={{ modifiers: ["cmd", "shift"], key: "return" }}
                  onAction={() => open(t, { private: "1" })}
                />
              )}
              {url && <Action.CopyToClipboard title="Copy Link" content={url} />}
            </ActionPanel>
          )}
        />
      )}
    </List>
  );
}
