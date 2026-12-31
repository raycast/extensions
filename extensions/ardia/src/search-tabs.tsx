import { Action, ActionPanel, Color, Icon, List, Alert, confirmAlert, Keyboard, closeMainWindow } from "@raycast/api";
import { ErrorView } from "./error-view";
import { useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import { act, ardia, call, faviconUrl, host, Profile } from "./lib";
import { SendToDevice } from "./send-to-device";
import { isBlank, tabLocation, TabLocation, tabLocations, Workspace } from "./tab-location";

type Tab = {
  id: string;
  window: string;
  profile: string;
  url: string;
  title: string;
  customTitle: string | null;
  pinned: string | null;
  group: string | null;
  active: boolean;
  muted: boolean;
  page: string;
  playingAudio: boolean;
};

const FILTERS: { value: TabLocation; title: string }[] = [
  { value: "topApp", title: "Top Apps" },
  { value: "pinned", title: "Pinned" },
  { value: "unpinned", title: "Unpinned" },
];

export default function Command() {
  const [filter, setFilter] = useState("all");
  const { data, error, isLoading, revalidate } = useCachedPromise(async () => {
    const [tabs, profiles, locations] = await Promise.all([
      call<Tab[]>("tabs.list"),
      call<Profile[]>("profiles.list"),
      // Optional: without the sidebar, each tab falls back to its own pin.
      call<Workspace>("workspace")
        .then(tabLocations)
        .catch(() => new Map<string, TabLocation>()),
    ]);
    return {
      tabs: tabs.filter((t) => !isBlank(t)).map((t) => ({ ...t, location: tabLocation(t, locations) })),
      profiles,
    };
  });
  const names = new Map((data?.profiles ?? []).map((p) => [p.id, p.name]));
  const byProfile = new Map<string, Tab[]>();
  const allTabs = data?.tabs ?? [];
  const shown = allTabs.filter((t) => filter === "all" || t.location === filter);
  for (const t of shown) byProfile.set(t.profile, [...(byProfile.get(t.profile) ?? []), t]);

  const run = (title: string, args: string[]) => act(title, () => ardia(args), revalidate);

  if (error && !data)
    return (
      <List>
        <ErrorView error={error} retry={revalidate} />
      </List>
    );

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Search tabs across all profiles"
      searchBarAccessory={
        <List.Dropdown tooltip="Filter Tabs" storeValue onChange={setFilter}>
          <List.Dropdown.Item title={`All Tabs (${allTabs.length})`} value="all" />
          {FILTERS.map(({ value, title }) => (
            <List.Dropdown.Item
              key={value}
              title={`${title} (${allTabs.filter((t) => t.location === value).length})`}
              value={value}
            />
          ))}
        </List.Dropdown>
      }
    >
      {[...byProfile.entries()].map(([profile, tabs]) => (
        <List.Section key={profile} title={names.get(profile) ?? profile} subtitle={`${tabs.length}`}>
          {tabs.map((t) => (
            <List.Item
              key={t.id}
              icon={faviconUrl(t.url)}
              title={t.customTitle || t.title || t.url}
              subtitle={host(t.url)}
              keywords={[t.url, t.group ?? ""]}
              accessories={[
                ...(t.playingAudio ? [{ icon: Icon.SpeakerOn }] : []),
                ...(t.muted ? [{ icon: Icon.SpeakerOff }] : []),
                ...(t.pinned ? [{ icon: Icon.Pin }] : []),
                ...(t.page === "asleep" ? [{ icon: Icon.Moon, tooltip: "Asleep" }] : []),
                ...(t.active ? [{ tag: { value: "active", color: Color.Green } }] : []),
              ]}
              actions={
                <ActionPanel>
                  <Action
                    title="Activate Tab"
                    icon={Icon.Eye}
                    onAction={async () => {
                      await act("Activate tab", async () => {
                        await call("windows.focus", { window: t.window });
                        await ardia(["tabs", "activate", t.id]);
                        await closeMainWindow();
                      });
                    }}
                  />
                  <Action.CopyToClipboard title="Copy URL" content={t.url} />
                  <Action
                    title="Reload"
                    icon={Icon.ArrowClockwise}
                    onAction={() => run("Reload", ["call", "tabs.reload", "--params", JSON.stringify({ tab: t.id })])}
                    shortcut={Keyboard.Shortcut.Common.Refresh}
                  />
                  <Action
                    title={t.pinned ? "Unpin" : "Pin"}
                    icon={Icon.Pin}
                    onAction={() => run("Pin toggle", ["tabs", t.pinned ? "unpin" : "pin", t.id])}
                    shortcut={{ modifiers: ["cmd"], key: "u" }}
                  />
                  <Action
                    title={t.muted ? "Unmute" : "Mute"}
                    icon={Icon.SpeakerOff}
                    onAction={() => run("Mute toggle", ["tabs", t.muted ? "unmute" : "mute", t.id])}
                    shortcut={{ modifiers: ["cmd"], key: "m" }}
                  />
                  <Action title="Sleep" icon={Icon.Moon} onAction={() => run("Sleep", ["tabs", "sleep", t.id])} />
                  <Action title="Wake" icon={Icon.Sun} onAction={() => run("Wake", ["tabs", "wake", t.id])} />
                  <SendToDevice tab={t.id} profile={t.profile} />
                  <Action
                    title="Close Tab"
                    icon={Icon.XMarkCircle}
                    style={Action.Style.Destructive}
                    shortcut={{ modifiers: ["ctrl"], key: "x" }}
                    onAction={async () => {
                      if (
                        await confirmAlert({
                          title: "Close tab?",
                          message: t.title,
                          primaryAction: { title: "Close", style: Alert.ActionStyle.Destructive },
                        })
                      )
                        run("Close", ["tabs", "close", t.id]);
                    }}
                  />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      ))}
    </List>
  );
}
