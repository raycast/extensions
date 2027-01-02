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
import { showFailureToast, usePromise } from "@raycast/utils";
import { useMemo } from "react";
import { fetchRemoteScreen, parseRemoteLink, type RemoteAction, sendRemoteAction } from "./lib/remote";

export default function TeleprompterRemoteCommand() {
  const { remoteUrl = "" } = getPreferenceValues<ExtensionPreferences>();
  const parsed = useMemo(() => parseRemoteLink(remoteUrl), [remoteUrl]);

  const {
    data: screen,
    error,
    isLoading,
    revalidate,
    mutate,
  } = usePromise(fetchRemoteScreen, [remoteUrl], {
    execute: Boolean(parsed),
  });

  async function trigger(action: RemoteAction, label: string) {
    const toast = await showToast({ style: Toast.Style.Animated, title: `Sending: ${label}` });
    try {
      const updated = await sendRemoteAction(remoteUrl, action);
      await mutate(Promise.resolve(updated), {
        optimisticUpdate: () => updated,
        shouldRevalidateAfter: false,
      });
      toast.style = Toast.Style.Success;
      toast.title = `${label} (${updated.going ? "Scrolling" : "Paused"} · ${updated.voice ? "Follow voice" : `${updated.wpm} WPM`})`;
    } catch (err) {
      await showFailureToast(err, { title: `Could not send ${label}` });
    }
  }

  if (!parsed) {
    return (
      <List searchBarPlaceholder="Connect YapCam Remote...">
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

  const liveScreen = error ? null : screen;
  const liveSubtitle = error
    ? `Connection error: ${error.message}`
    : liveScreen
      ? [
          liveScreen.going ? "Scrolling" : liveScreen.open ? "Paused" : "Ready",
          liveScreen.voice ? "Follow voice" : `${liveScreen.wpm} WPM`,
          typeof liveScreen.recording === "boolean" ? (liveScreen.recording ? "OBS REC" : "OBS linked") : null,
          liveScreen.mirror ? "Mirrored" : null,
        ]
          .filter(Boolean)
          .join(" · ")
      : "Waiting for YapCam tab or OBS dock to answer...";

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
      title: liveScreen?.going ? "Pause Teleprompter" : "Play Teleprompter",
      subtitle: "Toggle scrolling in YapCam",
      icon: liveScreen?.going ? Icon.Pause : Icon.Play,
      tint: liveScreen?.going ? Color.Blue : Color.Green,
      action: liveScreen && !liveScreen.open ? "open" : liveScreen?.going ? "pause" : "play",
      tag: liveScreen ? (liveScreen.going ? "Scrolling" : "Paused") : undefined,
    },
    {
      id: "obs-record",
      title: liveScreen?.recording ? "Stop OBS Recording" : "Start OBS Recording",
      subtitle: "Control OBS Studio recording via the connected YapCam OBS dock",
      icon: Icon.CircleFilled,
      tint: liveScreen?.recording ? Color.Red : Color.SecondaryText,
      action: liveScreen?.recording ? "unrecord" : "record",
      tag: liveScreen?.recording ? "REC" : "OBS",
    },
    {
      id: "faster",
      title: "Scroll Faster (+10 WPM)",
      subtitle: "Increase fixed scroll speed",
      icon: Icon.PlusCircle,
      action: "faster",
      tag: liveScreen ? `${liveScreen.wpm} WPM` : undefined,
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
      title: liveScreen?.mirror ? "Disable Mirror Text" : "Mirror Text",
      subtitle: "Flip text horizontally for beam-splitter teleprompter glass",
      icon: Icon.Switch,
      tint: liveScreen?.mirror ? Color.Blue : undefined,
      action: "mirror",
      tag: liveScreen ? (liveScreen.mirror ? "Mirrored" : "Normal") : undefined,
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
                  onAction={revalidate}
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
