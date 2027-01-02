import { Action, ActionPanel, Alert, Color, confirmAlert, Icon, List } from "@raycast/api";
import { ReactNode } from "react";
import Diagnostics from "./diagnostics";
import { EffectItem } from "./effects";
import { Command as LullCommand, modeName, Status } from "./lull";
import { AppList } from "./manage-ignored-apps";
import { Failure, RefreshAction, useStatus } from "./status";

const reasons = {
  off: "Off",
  peeking: "Peeking",
  "ignored-app": "Ignored App",
  "no-window": "No Window",
  "mission-control": "Mission Control",
};

function stateLabel(status: Status) {
  if (!status.enabled) return "Off";
  if (status.peeking) return "Peeking";
  return status.standDown ? (reasons[status.standDown] ?? status.standDown) : "On";
}

export default function Command() {
  const { status, error, run, refresh } = useStatus(true);
  const placeholder = "Search Lull controls…";
  if (error) return <Failure error={error} retry={refresh} />;
  if (!status) return <List isLoading searchBarPlaceholder={placeholder} />;

  const perform =
    (...args: LullCommand) =>
    async () => {
      await run(...args);
    };
  const row = (title: string, icon: Icon, actions: ReactNode, value?: string, keywords?: string[]) => (
    <List.Item
      title={title}
      icon={icon}
      keywords={keywords}
      accessories={value ? [{ text: value }] : []}
      actions={
        <ActionPanel>
          {actions}
          <RefreshAction refresh={refresh} />
        </ActionPanel>
      }
    />
  );
  const toggle = (title: string, icon: Icon, on: boolean, ...args: LullCommand) =>
    row(title, icon, <Action title={`Toggle ${title}`} icon={icon} onAction={perform(...args)} />, on ? "On" : "Off");

  function choices<T extends string>(
    title: string,
    icon: Icon,
    current: T,
    values: Record<T, string>,
    command: (value: T) => LullCommand,
  ) {
    return row(
      title,
      icon,
      <ActionPanel.Submenu title={`Set ${title}…`} icon={icon}>
        {(Object.keys(values) as T[]).map((value) => (
          <Action
            key={value}
            title={values[value]}
            icon={value === current ? Icon.Check : icon}
            onAction={perform(...command(value))}
          />
        ))}
      </ActionPanel.Submenu>,
      values[current],
      Object.values(values),
    );
  }

  async function reset() {
    if (
      await confirmAlert({
        title: "Reset Lull Settings?",
        message: "This restores all defaults and replaces your ignored apps and app groups.",
        primaryAction: { title: "Reset Settings", style: Alert.ActionStyle.Destructive },
      })
    )
      await run("reset");
  }

  return (
    <List searchBarPlaceholder={placeholder}>
      <List.Section title="Focus">
        <List.Item
          title="Toggle Lull"
          icon="extension-icon.png"
          keywords={["on", "off", "enable", "disable"]}
          accessories={[
            { tag: { value: stateLabel(status), color: status.active ? Color.Green : Color.SecondaryText } },
          ]}
          actions={
            <ActionPanel>
              <Action title="Toggle Lull" icon={Icon.Power} onAction={perform("toggle")} />
              <Action title="Switch Mode" icon={Icon.Switch} onAction={perform("mode", "toggle")} />
              <Action title="Toggle Peek" icon={Icon.Eye} onAction={perform("peek", "toggle")} />
              <Action title="Open Lull Panel" icon={Icon.AppWindow} onAction={perform("panel", "show")} />
              <RefreshAction refresh={refresh} />
            </ActionPanel>
          }
        />
        {row(
          "Switch Mode",
          Icon.Switch,
          <>
            <Action title="Switch Mode" icon={Icon.Switch} onAction={perform("mode", "toggle")} />
            <Action title="Ambient" icon={Icon.Sun} onAction={perform("mode", "ambient")} />
            <Action title="Deep" icon={Icon.Moon} onAction={perform("mode", "deep")} />
          </>,
          modeName(status.mode),
          ["ambient", "deep"],
        )}
        {toggle("Peek", Icon.Eye, status.peeking, "peek", "toggle")}
        {row(
          "App Groups",
          Icon.AppWindowGrid2x2,
          <Action.Push
            title="Manage App Groups"
            icon={Icon.AppWindowGrid2x2}
            target={<AppList groups nested />}
            onPop={refresh}
          />,
          String(status.groups.length),
        )}
        {row(
          "Ignored Apps",
          Icon.EyeDisabled,
          <Action.Push
            title="Manage Ignored Apps"
            icon={Icon.EyeDisabled}
            target={<AppList nested />}
            onPop={refresh}
          />,
          String(status.ignored.length),
        )}
      </List.Section>
      <List.Section title="Finish">
        <EffectItem effect="blur" status={status} run={run} refresh={refresh} />
        <EffectItem effect="tint" status={status} run={run} refresh={refresh} />
        <EffectItem effect="tint-color" status={status} run={run} refresh={refresh} />
        <EffectItem effect="grain" status={status} run={run} refresh={refresh} />
        {toggle("Monochrome", Icon.Contrast, status.monochrome, "monochrome", "toggle")}
      </List.Section>
      <List.Section title="Windows and Displays">
        {toggle("App-Wide Focus", Icon.AppWindow, status.appWide, "app-wide", "toggle")}
        {choices(
          "Multi-Screen Mode",
          Icon.Monitor,
          status.screens,
          { global: "Global", "per-screen": "Per Screen" },
          (value) => ["screens", value],
        )}
        {toggle("Blur Stage Manager", Icon.Layers, status.stageBlur, "stage-blur", "toggle")}
        {choices(
          "Reveal Effect",
          Icon.Wand,
          status.reveal,
          { fade: "Fade", focus: "Focus", pointer: "Pointer" },
          (value) => ["reveal", value],
        )}
        <EffectItem effect="transition" status={status} run={run} refresh={refresh} />
        {choices(
          "Auto-Hide",
          Icon.Desktop,
          status.autoHide,
          { off: "Off", dock: "Dock", "menu-bar": "Menu Bar", both: "Both" },
          (value) => ["auto-hide", value],
        )}
      </List.Section>
      <List.Section title="Gestures">
        {toggle("Corner Peek", Icon.ArrowNe, status.cornerPeek, "corner-peek", "toggle")}
        {toggle("Shake Gesture", Icon.Mouse, status.shake, "shake", "toggle")}
        <EffectItem effect="sensitivity" status={status} run={run} refresh={refresh} />
      </List.Section>
      <List.Section title="Lull">
        {row(
          "Open Lull Panel",
          Icon.AppWindow,
          <Action title="Open Lull Panel" icon={Icon.AppWindow} onAction={perform("panel", "show")} />,
        )}
        {row(
          "Diagnostics",
          Icon.Info,
          <Action.Push title="Show Diagnostics" icon={Icon.Info} target={<Diagnostics />} />,
          undefined,
          ["report", "logs", "support"],
        )}
        {row(
          "Reset Settings",
          Icon.ArrowCounterClockwise,
          <Action
            title="Reset Settings"
            icon={Icon.ArrowCounterClockwise}
            style={Action.Style.Destructive}
            onAction={reset}
          />,
        )}
      </List.Section>
    </List>
  );
}
