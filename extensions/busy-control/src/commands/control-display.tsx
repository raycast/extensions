import { Action, ActionPanel, Color, Form, Icon, List, useNavigation } from "@raycast/api";
import { useForm } from "@raycast/utils";
import { useEffect, useReducer } from "react";
import type { BusyApi } from "../api/busy-api";
import { toBusyError } from "../api/errors";
import { PreferencesAction, RefreshAction, runAction } from "../components/actions";
import { ErrorView } from "../components/error-view";
import { useDevice } from "../components/use-device";
import { getApi } from "../preferences";
import { parsePercent, setBrightness, setMode, setVolume } from "../services/controls";
import { getBrightness, read } from "../services/device";
import { clearDisplay } from "../services/media";
import { parseMinutes, setPaused, startProfile, startSession, stopTimer, timerState } from "../services/timer";
import type { Brightness, DeviceMode } from "../types/display";

const BRIGHTNESS_LEVELS: Brightness[] = ["auto", 10, 25, 50, 75, 100];
const VOLUME_LEVELS = [0, 10, 25, 50, 75, 100];
const UNKNOWN = "Not Available";
const SESSION_MINUTES = [15, 25, 50];

const MODES: { mode: DeviceMode; title: string; subtitle: string; icon: Icon }[] = [
  { mode: "busy", title: "Switch to BUSY", subtitle: "Show the BUSY status", icon: Icon.MinusCircle },
  { mode: "custom", title: "Switch to CUSTOM", subtitle: "Show the custom status", icon: Icon.Star },
  { mode: "apps", title: "Switch to APPS", subtitle: "Show the app menu", icon: Icon.AppWindowGrid3x3 },
  { mode: "settings", title: "Switch to SETTINGS", subtitle: "Show the device settings", icon: Icon.Gear },
  { mode: "off", title: "Switch to OFF", subtitle: "Turn the display off", icon: Icon.Power },
];

async function loadControls(api: BusyApi) {
  const [brightness, volume, timer] = await Promise.all([
    read(getBrightness(api)),
    read(api.volume().then((result) => Math.round(result.volume))),
    read(api.snapshot()),
  ]);
  // One failed value does not hide the other controls. When all fail, the device is the problem.
  if (!brightness.ok && !volume.ok && !timer.ok) throw brightness.error;
  return {
    brightness: brightness.ok ? brightness.value : undefined,
    volume: volume.ok ? volume.value : undefined,
    timer: timer.ok ? timer.value : undefined,
  };
}

type Command = Parameters<typeof runAction>[0];

export default function ControlDisplay() {
  const { data, error, isLoading, revalidate } = useDevice(loadControls, 5000);
  const [, tick] = useReducer((count: number) => count + 1, 0);
  const timer = data?.timer && timerState(data.timer);
  useEffect(() => {
    if (!timer?.ticking) return;
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [timer?.ticking]);

  async function run(command: Command) {
    await runAction(command);
    revalidate();
  }

  if (error) {
    return (
      <List isLoading={isLoading} searchBarPlaceholder="Search controls">
        <ErrorView error={error} onRetry={revalidate} />
      </List>
    );
  }
  if (!data) return <List isLoading searchBarPlaceholder="Search controls" />;

  const isActive = timer?.active;
  const isPaused = timer?.paused;

  const item = (options: {
    title: string;
    icon: Icon;
    command: Command;
    subtitle?: string;
    isCurrent?: boolean;
    keywords?: string[];
  }) => (
    <List.Item
      key={options.title}
      title={options.title}
      subtitle={options.subtitle}
      icon={options.icon}
      keywords={options.keywords}
      accessories={
        options.isCurrent ? [{ icon: { source: Icon.CheckCircle, tintColor: Color.Green }, tooltip: "Current" }] : []
      }
      actions={
        <ActionPanel>
          <Action title={options.title} icon={options.icon} onAction={() => run(options.command)} />
          <RefreshAction onRefresh={revalidate} />
          <PreferencesAction />
        </ActionPanel>
      }
    />
  );

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search controls, for example brightness 50">
      <List.Section title="Timer" subtitle={timer?.label ?? UNKNOWN}>
        {isActive &&
          item({
            title: isPaused ? "Resume Timer" : "Pause Timer",
            icon: isPaused ? Icon.Play : Icon.Pause,
            command: {
              progress: isPaused ? "Resuming timer" : "Pausing timer",
              success: isPaused ? "Timer resumed" : "Timer paused",
              work: () => setPaused(getApi(), !isPaused),
            },
          })}
        {isActive &&
          item({
            title: "Stop Timer",
            icon: Icon.Stop,
            command: { progress: "Stopping timer", success: "Timer stopped", work: () => stopTimer(getApi()) },
          })}
        {item({
          title: "Start BUSY Profile",
          subtitle: "Timer from the device",
          icon: Icon.Play,
          command: {
            progress: "Starting BUSY profile",
            success: "BUSY profile started",
            work: () => startProfile(getApi(), "busy"),
          },
        })}
        {item({
          title: "Start CUSTOM Profile",
          subtitle: "Timer from the device",
          icon: Icon.Play,
          command: {
            progress: "Starting CUSTOM profile",
            success: "CUSTOM profile started",
            work: () => startProfile(getApi(), "custom"),
          },
        })}
        {SESSION_MINUTES.map((minutes) =>
          item({
            title: `Stay Busy for ${minutes} Minutes`,
            icon: Icon.Clock,
            keywords: ["timer", "start"],
            command: {
              progress: "Starting timer",
              success: `Busy for ${minutes} minutes`,
              work: () => startSession(getApi(), minutes),
            },
          }),
        )}
        {item({
          title: "Stay Busy Until Stopped",
          icon: Icon.Clock,
          keywords: ["timer", "start", "infinite"],
          command: { progress: "Starting timer", success: "Busy until stopped", work: () => startSession(getApi()) },
        })}
        <ExactItem
          title="Set Timer Length…"
          icon={Icon.Clock}
          label="Minutes"
          onSubmit={(text) => {
            const minutes = parseMinutes(text);
            return {
              progress: "Starting timer",
              success: `Busy for ${minutes} minutes`,
              work: () => startSession(getApi(), minutes),
            };
          }}
          validate={parseMinutes}
          onDone={revalidate}
        />
      </List.Section>
      <List.Section title="Brightness" subtitle={formatPercent(data.brightness)}>
        {BRIGHTNESS_LEVELS.map((level) =>
          item({
            title: level === "auto" ? "Brightness Auto" : `Brightness ${level}%`,
            icon: Icon.Sun,
            isCurrent: data.brightness === level,
            command: brightnessCommand(level),
          }),
        )}
        <ExactItem
          title="Set Brightness…"
          icon={Icon.Sun}
          label="Brightness (0-100)"
          onSubmit={(text) => brightnessCommand(parsePercent(text))}
          validate={parsePercent}
          onDone={revalidate}
        />
      </List.Section>
      <List.Section title="Volume" subtitle={formatPercent(data.volume)}>
        {VOLUME_LEVELS.map((level) =>
          item({
            title: level === 0 ? "Volume Mute" : `Volume ${level}%`,
            icon: level === 0 ? Icon.SpeakerOff : Icon.SpeakerOn,
            isCurrent: data.volume === level,
            command: volumeCommand(level),
          }),
        )}
        <ExactItem
          title="Set Volume…"
          icon={Icon.SpeakerOn}
          label="Volume (0-100)"
          onSubmit={(text) => volumeCommand(parsePercent(text))}
          validate={parsePercent}
          onDone={revalidate}
        />
      </List.Section>
      <List.Section title="Display">
        {MODES.map(({ mode, title, subtitle, icon }) =>
          item({
            title,
            subtitle,
            icon,
            keywords: ["mode", "display", "status"],
            command: {
              progress: `Switching to ${mode.toUpperCase()}`,
              success: `Switched to ${mode.toUpperCase()}`,
              work: () => setMode(getApi(), mode),
            },
          }),
        )}
        {item({
          title: "Clear Sent Content",
          subtitle: "Remove content from Send to BUSY",
          icon: Icon.Eraser,
          command: {
            progress: "Clearing display",
            success: "Display cleared",
            nothingToDo: "Nothing to clear",
            work: () => clearDisplay(getApi()),
          },
        })}
      </List.Section>
    </List>
  );
}

function formatPercent(value: Brightness | undefined): string {
  if (value === undefined) return UNKNOWN;
  return value === "auto" ? "Auto" : `${value}%`;
}

function brightnessCommand(level: Brightness): Command {
  return {
    progress: "Setting brightness",
    success: `Brightness set to ${formatPercent(level)}`,
    work: () => setBrightness(getApi(), level),
  };
}

function volumeCommand(level: number): Command {
  return {
    progress: "Setting volume",
    success: level === 0 ? "Volume muted" : `Volume set to ${level}%`,
    work: () => setVolume(getApi(), level),
  };
}

interface ExactProps {
  title: string;
  icon: Icon;
  label: string;
  validate: (text: string) => number;
  onSubmit: (text: string) => Command;
  onDone: () => void;
}

function ExactItem(props: ExactProps) {
  return (
    <List.Item
      title={props.title}
      icon={props.icon}
      actions={
        <ActionPanel>
          <Action.Push title={props.title} icon={props.icon} target={<ExactForm {...props} />} />
          <PreferencesAction />
        </ActionPanel>
      }
    />
  );
}

function ExactForm({ title, icon, label, validate, onSubmit, onDone }: ExactProps) {
  const { pop } = useNavigation();
  const { handleSubmit, itemProps } = useForm<{ value: string }>({
    async onSubmit({ value }) {
      const succeeded = await runAction(onSubmit(value));
      if (!succeeded) return;
      onDone();
      pop();
    },
    validation: {
      value: (text) => {
        try {
          validate(text ?? "");
        } catch (error) {
          return toBusyError(error).message;
        }
      },
    },
  });
  return (
    <Form
      navigationTitle={title}
      actions={
        <ActionPanel>
          <Action.SubmitForm title={title.replace("…", "")} icon={icon} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField title={label} placeholder={label === "Minutes" ? "25" : "50"} {...itemProps.value} />
    </Form>
  );
}
