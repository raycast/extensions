import {
  Action,
  ActionPanel,
  Color,
  getPreferenceValues,
  Icon,
  Keyboard,
  List,
  openExtensionPreferences,
  showToast,
  Toast,
} from "@raycast/api";
import { useCallback, useEffect, useState } from "react";
import {
  fetchRemoteScreen,
  parseRemoteLink,
  type RemoteAction,
  type RemoteScreen,
  sendRemoteAction,
} from "./lib/remote";

interface Preferences {
  remoteUrl?: string;
}

export default function TeleprompterRemoteCommand() {
  const { remoteUrl = "" } = getPreferenceValues<Preferences>();
  const parsed = parseRemoteLink(remoteUrl);
  const [screen, setScreen] = useState<RemoteScreen | null>(null);
  const [isLoading, setIsLoading] = useState(Boolean(parsed));
  const [statusError, setStatusError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!parsed) {
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    setStatusError(null);
    try {
      const live = await fetchRemoteScreen(remoteUrl);
      setScreen(live);
    } catch (error) {
      setStatusError(error instanceof Error ? error.message : String(error));
    } finally {
      setIsLoading(false);
    }
  }, [parsed, remoteUrl]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function trigger(action: RemoteAction, label: string) {
    const toast = await showToast({ style: Toast.Style.Animated, title: `Sending: ${label}` });
    try {
      const updated = await sendRemoteAction(remoteUrl, action);
      if (updated) setScreen(updated);
      toast.style = Toast.Style.Success;
      toast.title = updated
        ? `${label} (${updated.going ? "Scrolling" : "Paused"} · ${updated.voice ? "Follow voice" : `${updated.wpm} WPM`})`
        : `Sent: ${label}`;
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = `Could not send ${label}`;
      toast.message = error instanceof Error ? error.message : String(error);
    }
  }

  if (!parsed) {
    return (
      <List>
        <List.EmptyView
          icon={Icon.Link}
          title="Connect Your YapCam Remote Link"
          description="Open yapcam.cc/dock or yapcam.cc/teleprompter, click Remote -> Copy link, and paste it into Extension Preferences."
          actions={
            <ActionPanel>
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
              <Action.OpenInBrowser
                title="Open YapCam OBS Dock"
                url="https://yapcam.cc/dock?utm_source=raycast&utm_medium=extension"
                icon={Icon.Monitor}
              />
              <Action.OpenInBrowser
                title="Open Web Teleprompter"
                url="https://yapcam.cc/teleprompter?utm_source=raycast&utm_medium=extension"
                icon={Icon.Video}
              />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  const liveSubtitle = screen
    ? [
        screen.going ? "Scrolling" : screen.open ? "Paused" : "Ready",
        screen.voice ? "Follow voice" : `${screen.wpm} WPM`,
        typeof screen.recording === "boolean" ? (screen.recording ? "OBS REC" : "OBS linked") : null,
        screen.mirror ? "Mirrored" : null,
      ]
        .filter(Boolean)
        .join(" · ")
    : statusError || "Waiting for YapCam tab or OBS dock to answer...";

  const controls: {
    id: string;
    title: string;
    subtitle: string;
    icon: Icon;
    tint?: Color;
    action: RemoteAction;
    tag?: string;
  }[] = [
    {
      id: "play-pause",
      title: screen?.going ? "Pause Teleprompter" : "Play Teleprompter",
      subtitle: "Toggle scrolling in YapCam",
      icon: screen?.going ? Icon.Pause : Icon.Play,
      tint: screen?.going ? Color.Blue : Color.Green,
      action: screen && !screen.open ? "open" : screen?.going ? "pause" : "play",
      tag: screen?.going ? "Scrolling" : "Paused",
    },
    {
      id: "obs-record",
      title: screen?.recording ? "Stop OBS Recording" : "Start OBS Recording",
      subtitle: "Control OBS Studio recording via the connected YapCam OBS dock",
      icon: Icon.CircleFilled,
      tint: screen?.recording ? Color.Red : Color.SecondaryText,
      action: screen?.recording ? "unrecord" : "record",
      tag: screen?.recording ? "REC" : "OBS",
    },
    {
      id: "faster",
      title: "Scroll Faster (+10 WPM)",
      subtitle: "Increase fixed scroll speed",
      icon: Icon.PlusCircle,
      action: "faster",
      tag: screen ? `${screen.wpm} WPM` : undefined,
    },
    {
      id: "slower",
      title: "Scroll Slower (-10 WPM)",
      subtitle: "Decrease fixed scroll speed",
      icon: Icon.MinusCircle,
      action: "slower",
    },
    {
      id: "back",
      title: "Back 2 Lines",
      subtitle: "Jump back two lines for a quick retake",
      icon: Icon.ArrowUp,
      action: "back",
    },
    {
      id: "forward",
      title: "Forward 2 Lines",
      subtitle: "Skip ahead two lines in the script",
      icon: Icon.ArrowDown,
      action: "on",
    },
    {
      id: "top",
      title: "Start Over",
      subtitle: "Return script to the first line",
      icon: Icon.RotateAntiClockwise,
      action: "top",
    },
    {
      id: "larger",
      title: "Larger Text",
      subtitle: "Increase script font size",
      icon: Icon.TextCursor,
      action: "larger",
    },
    {
      id: "smaller",
      title: "Smaller Text",
      subtitle: "Decrease script font size",
      icon: Icon.Text,
      action: "smaller",
    },
    {
      id: "mirror",
      title: screen?.mirror ? "Disable Mirror Text" : "Mirror Text",
      subtitle: "Flip text horizontally for beam-splitter teleprompter glass",
      icon: Icon.Switch,
      tint: screen?.mirror ? Color.Blue : undefined,
      action: "mirror",
      tag: screen?.mirror ? "Mirrored" : "Normal",
    },
  ];

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Filter teleprompter controls...">
      <List.Section title="Live Status" subtitle={liveSubtitle}>
        {controls.map((item) => (
          <List.Item
            key={item.id}
            title={item.title}
            subtitle={item.subtitle}
            icon={item.tint ? { source: item.icon, tintColor: item.tint } : item.icon}
            accessories={item.tag ? [{ tag: item.tag }] : undefined}
            actions={
              <ActionPanel>
                <Action title={item.title} icon={item.icon} onAction={() => trigger(item.action, item.title)} />
                <Action
                  title="Refresh Live Status"
                  icon={Icon.ArrowClockwise}
                  shortcut={Keyboard.Shortcut.Common.Refresh}
                  onAction={refresh}
                />
                <Action title="Change Remote Link" icon={Icon.Gear} onAction={openExtensionPreferences} />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    </List>
  );
}
