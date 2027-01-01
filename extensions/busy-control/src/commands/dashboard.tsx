import {
  Action,
  ActionPanel,
  Color,
  Detail,
  Icon,
  Keyboard,
  launchCommand,
  LaunchType,
  List,
  showToast,
  Toast,
} from "@raycast/api";
import { PreferencesAction, RefreshAction } from "../components/actions";
import { ErrorView } from "../components/error-view";
import { useDevice } from "../components/use-device";
import { getDashboard, type Dashboard as DashboardData, type Reading } from "../services/device";
import { timerState } from "../services/timer";
import { escapeMarkdown } from "../utils/markdown";
import { frameToPng } from "../utils/png";
import { formatUptime } from "../utils/uptime";

const REFRESH_MS = 3000;

export default function Dashboard() {
  const { data, error, isLoading, revalidate } = useDevice(getDashboard, REFRESH_MS);

  if (error) {
    return (
      <List isLoading={isLoading} searchBarPlaceholder="Search dashboard">
        <ErrorView error={error} onRetry={revalidate} />
      </List>
    );
  }

  return (
    <Detail
      isLoading={!data}
      markdown={data ? toMarkdown(data) : "Connecting to the BUSY Bar…"}
      metadata={data && <DashboardMetadata data={data} />}
      actions={
        <ActionPanel>
          <RefreshAction onRefresh={revalidate} />
          <ActionPanel.Section>
            <OpenCommand
              title="Launch BUSY App"
              icon={Icon.AppWindowGrid3x3}
              name="launch-app"
              shortcut={Keyboard.Shortcut.Common.Open}
            />
            <OpenCommand
              title="Control Display"
              icon={Icon.Sun}
              name="control-display"
              shortcut={{ modifiers: ["cmd"], key: "d" }}
            />
            <OpenCommand
              title="Send to BUSY"
              icon={Icon.Upload}
              name="send-to-busy"
              shortcut={Keyboard.Shortcut.Common.New}
            />
          </ActionPanel.Section>
          <PreferencesAction />
        </ActionPanel>
      }
    />
  );
}

function OpenCommand({ name, ...props }: { name: string; title: string; icon: Icon; shortcut: Keyboard.Shortcut }) {
  async function open() {
    try {
      await launchCommand({ name, type: LaunchType.UserInitiated });
    } catch {
      await showToast({
        style: Toast.Style.Failure,
        title: `Could not open ${props.title}`,
        message: `Check that ${props.title} is enabled in Raycast Settings.`,
      });
    }
  }
  return <Action {...props} onAction={open} />;
}

function toMarkdown(data: DashboardData): string {
  const title = data.name.ok ? escapeMarkdown(data.name.value) : "BUSY Bar";
  const screen = data.screen.ok
    ? `![Front display](data:image/png;base64,${frameToPng(data.screen.value).toString("base64")})`
    : `Front display preview is not available. ${escapeMarkdown(data.screen.error.message)}`;
  return `# ${title}\n\n${screen}`;
}

function DashboardMetadata({ data }: { data: DashboardData }) {
  const { device, firmware, system, power } = data.status;
  return (
    <Detail.Metadata>
      <Detail.Metadata.TagList title="Connection">
        <Detail.Metadata.TagList.Item text="Connected" color={Color.Green} />
      </Detail.Metadata.TagList>
      <Detail.Metadata.Label
        title="Current App"
        text={show(data.runningApp, (app) => app?.name ?? "None")}
        icon={Icon.AppWindow}
      />
      <Detail.Metadata.Label
        title="Timer"
        text={show(data.timer, (timer) => timerState(timer).label)}
        icon={Icon.Clock}
      />
      <Detail.Metadata.Label
        title="Brightness"
        text={show(data.brightness, (value) => (value === "auto" ? "Auto" : `${value}%`))}
        icon={Icon.Sun}
      />
      <Detail.Metadata.Label
        title="Volume"
        text={show(data.volume, (value) => `${Math.round(value)}%`)}
        icon={Icon.SpeakerOn}
      />
      <Detail.Metadata.Separator />
      <Detail.Metadata.Label title="Battery" text={`${power.battery_charge}%, ${power.state}`} icon={Icon.Battery} />
      <Detail.Metadata.Label title="Firmware" text={firmware.version} />
      <Detail.Metadata.Label title="API" text={system.api_semver} />
      <Detail.Metadata.Label title="Model" text={device.otp_model || "Unknown"} />
      <Detail.Metadata.Label title="Uptime" text={formatUptime(system.uptime)} />
    </Detail.Metadata>
  );
}

function show<T>(reading: Reading<T>, format: (value: T) => string): string {
  if (reading.ok) return format(reading.value);
  return reading.error.kind === "unsupported" ? "Needs Newer Firmware" : "Not Available";
}
