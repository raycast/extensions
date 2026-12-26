import {
  Action,
  ActionPanel,
  Color,
  getPreferenceValues,
  Icon,
  Keyboard,
  launchCommand,
  LaunchType,
  open,
  openCommandPreferences,
  Widget,
} from "@raycast/api";
import { useCallback, useEffect, useRef, useState } from "react";
import { AMPHETAMINE_DOWNLOAD_URL, getAmphetamine } from "../utils";
import { Change, defaultMinutes, readSession, Session } from "../widget-session";

const presets = [15, 30, 60, 0];
const automationSettings = "x-apple.systempreferences:com.apple.preference.security?Privacy_Automation";

function startLabel(minutes: number) {
  if (minutes === 0) return "Start Indefinitely";
  if (minutes === 1) return "Start for 1 Minute";
  if (minutes === 60) return "Start for 1 Hour";
  return `Start for ${minutes} Minutes`;
}

function formatEndTime(endsAt: number) {
  const end = new Date(endsAt);
  if (end.toDateString() === new Date().toDateString()) {
    return end.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  }
  return end.toLocaleString([], { dateStyle: "short", timeStyle: "short" });
}

type State = Session | { kind: "missing" | "denied" | "error" };

export default function SessionWidget() {
  const { defaultDuration, customMinutes } = getPreferenceValues<Preferences.Widgets.Session>();
  const minutes = defaultMinutes(defaultDuration, customMinutes);
  const [state, setState] = useState<State>();
  const appPath = useRef<string | undefined>(undefined);
  const request = useRef(0);
  const changing = useRef(false);

  const refresh = useCallback(async (change?: Change) => {
    if (changing.current) return;
    changing.current = !!change;
    const id = ++request.current;
    try {
      appPath.current ??= (await getAmphetamine())?.path;
      const next: State = appPath.current ? await readSession(change) : { kind: "missing" };
      if (id === request.current) setState(next);
    } catch (error) {
      if (id === request.current) {
        appPath.current = undefined;
        const denied = String(error).includes("-1743");
        setState({ kind: denied ? "denied" : "error" });
        if (change && !denied) {
          throw new Error("start" in change ? "Could not start the session" : "Could not end the session");
        }
      }
    } finally {
      if (change) changing.current = false;
    }
  }, []);

  // Raycast ticks the clock. Only check for external changes while visible, and at expiry.
  useEffect(() => {
    if (!state) {
      void refresh();
      return;
    }
    if (state.kind === "missing" || state.kind === "denied" || state.kind === "error") return;
    const delay = state.kind === "timed" ? Math.min(5000, Math.max(250, state.endsAt - Date.now() + 100)) : 5000;
    const timer = setTimeout(() => void refresh(), delay);
    return () => clearTimeout(timer);
  }, [state, refresh]);

  let title = "Amphetamine";
  let subtitle: string | undefined;
  let actions: React.ReactNode;

  switch (state?.kind) {
    case "missing":
      subtitle = "Not installed";
      actions = <Action.OpenInBrowser title="Download Amphetamine" url={AMPHETAMINE_DOWNLOAD_URL} />;
      break;
    case "closed":
      subtitle = "Not running";
      actions = (
        <Action
          title="Open Amphetamine"
          icon={Icon.AppWindow}
          onAction={async () => {
            if (appPath.current) await open(appPath.current);
            await refresh();
          }}
        />
      );
      break;
    case "denied":
      title = "Allow Automation";
      subtitle = "Raycast → Amphetamine";
      actions = <Action title="Open Automation Settings" icon={Icon.Gear} onAction={() => open(automationSettings)} />;
      break;
    case "error":
      subtitle = "Can't read session";
      break;
    case "idle":
      subtitle = minutes === undefined ? "Set a duration" : startLabel(minutes);
      actions = (
        <>
          {minutes === undefined ? (
            <Action title="Set Custom Duration" icon={Icon.Gear} onAction={openCommandPreferences} />
          ) : (
            <Action title={startLabel(minutes)} icon={Icon.Play} onAction={() => refresh({ start: minutes })} />
          )}
          {presets
            .filter((value) => value !== minutes)
            .map((value) => (
              <Action
                key={value}
                title={startLabel(value)}
                icon={value === 0 ? Icon.Repeat : Icon.Clock}
                onAction={() => refresh({ start: value })}
              />
            ))}
          <Action
            title="Custom Duration…"
            icon={Icon.Calendar}
            onAction={() =>
              launchCommand({ name: "amp-duration", type: LaunchType.UserInitiated, context: { fromWidget: true } })
            }
          />
        </>
      );
      break;
    case "timed":
    case "untimed":
      title = "Keeping Awake";
      subtitle = state.kind === "timed" ? `Until ${formatEndTime(state.endsAt)}` : state.label;
      actions = <Action title="End Session" icon={Icon.Stop} onAction={() => refresh({ end: state })} />;
      break;
  }

  return (
    <Widget.Timer
      isLoading={!state}
      title={title}
      subtitle={subtitle}
      color={Color.Green}
      endsAt={state?.kind === "timed" ? state.endsAt : undefined}
      actions={
        <ActionPanel>
          {actions}
          <Action
            title="Refresh Session"
            icon={Icon.ArrowClockwise}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={() => refresh()}
          />
        </ActionPanel>
      }
    >
      <Widget.EmptyState title={title} subtitle={subtitle} />
    </Widget.Timer>
  );
}
