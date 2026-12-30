import { Action, ActionPanel, Color, Icon, List, Alert, confirmAlert, Keyboard, closeMainWindow } from "@raycast/api";
import { ErrorView } from "./error-view";
import { useCachedPromise } from "@raycast/utils";
import { act, ardia, call, faviconUrl, host, Profile } from "./lib";
import { SendToDevice } from "./send-to-device";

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

export default function Command() {
  const { data, error, isLoading, revalidate } = useCachedPromise(async () => {
    const [tabs, profiles] = await Promise.all([call<Tab[]>("tabs.list"), call<Profile[]>("profiles.list")]);
    return { tabs, profiles };
  });
  const names = new Map((data?.profiles ?? []).map((p) => [p.id, p.name]));
  const byProfile = new Map<string, Tab[]>();
  for (const t of data?.tabs ?? []) byProfile.set(t.profile, [...(byProfile.get(t.profile) ?? []), t]);

  const run = (title: string, args: string[]) => act(title, () => ardia(args), revalidate);

  if (error && !data)
    return (
      <List>
        <ErrorView error={error} retry={revalidate} />
      </List>
    );

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search tabs across all profiles">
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
