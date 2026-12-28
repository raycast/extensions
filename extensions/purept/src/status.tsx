import {
  Action,
  ActionPanel,
  Color,
  Icon,
  List,
  getPreferenceValues,
  open,
  openExtensionPreferences,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import {
  RedactedStatusReport,
  formatSpeed,
  runPurePTCLI,
} from "./purept-cli.js";
import { buildErrorsURL, buildOpenURL } from "./purept-url.js";
import { redactSensitiveText } from "./redactor.js";

export default function StatusCommand() {
  const prefs = getPreferenceValues<Preferences>();
  const {
    data: status,
    error,
    isLoading,
    revalidate,
  } = usePromise(
    async (cliPath?: string, server?: string) =>
      runPurePTCLI<RedactedStatusReport>("status", [], {
        cliPath,
        server,
      }),
    [prefs.cliPath, prefs.defaultServer],
  );

  async function openPurePT(url: string) {
    try {
      await open(url);
    } catch (err) {
      await showFailureToast(
        new Error(
          redactSensitiveText(err instanceof Error ? err.message : String(err)),
        ),
        { title: "Could not open PurePT" },
      );
    }
  }

  const errorMessage = error
    ? redactSensitiveText(
        error instanceof Error ? error.message : String(error),
      )
    : null;

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Filter status and H&R timers..."
    >
      {errorMessage ? (
        <List.EmptyView
          icon={{ source: Icon.ExclamationMark, tintColor: Color.Red }}
          title="Could Not Load PurePT Status"
          description={errorMessage}
          actions={
            <ActionPanel>
              <Action
                title="Retry"
                icon={Icon.ArrowClockwise}
                onAction={() => void revalidate()}
              />
              <Action
                title="Open Extension Preferences"
                icon={Icon.Gear}
                onAction={openExtensionPreferences}
              />
              <Action
                title="Open PurePT"
                icon={Icon.AppWindow}
                onAction={() => openPurePT(buildOpenURL())}
              />
            </ActionPanel>
          }
        />
      ) : status ? (
        <>
          <List.Section title={`${status.serverName} (${status.engine})`}>
            <List.Item
              icon={{ source: Icon.ArrowUpCircle, tintColor: Color.Green }}
              title="Transfer Speeds"
              subtitle={`↑ ${formatSpeed(status.uploadSpeedBytesPerSecond)} · ↓ ${formatSpeed(status.downloadSpeedBytesPerSecond)}`}
              accessories={[
                {
                  tag: {
                    value: status.isPTSafe
                      ? "PT Safe"
                      : status.unsafeProtocols.length > 0
                        ? `Unsafe (${status.unsafeProtocols.join(", ")})`
                        : "Unsafe",
                    color: status.isPTSafe ? Color.Green : Color.Red,
                  },
                },
                {
                  tag: {
                    value: status.isTurtleModeEnabled
                      ? "Turtle On"
                      : "Turtle Off",
                    color: status.isTurtleModeEnabled
                      ? Color.Orange
                      : Color.SecondaryText,
                  },
                },
              ]}
              actions={
                <ActionPanel>
                  <Action
                    title="Refresh"
                    icon={Icon.ArrowClockwise}
                    onAction={() => void revalidate()}
                  />
                  <Action
                    title="Open PurePT"
                    icon={Icon.AppWindow}
                    onAction={() => openPurePT(buildOpenURL())}
                  />
                </ActionPanel>
              }
            />
            {!status.isPTSafe && status.unsafeProtocols.length > 0 ? (
              <List.Item
                icon={{ source: Icon.ExclamationMark, tintColor: Color.Red }}
                title="PT Safe Mode Warning"
                subtitle={`Unsafe protocols enabled: ${status.unsafeProtocols.join(", ")}`}
                actions={
                  <ActionPanel>
                    <Action
                      title="Open PurePT"
                      icon={Icon.AppWindow}
                      onAction={() => openPurePT(buildOpenURL())}
                    />
                    <Action
                      title="Refresh"
                      icon={Icon.ArrowClockwise}
                      onAction={() => void revalidate()}
                    />
                  </ActionPanel>
                }
              />
            ) : null}
            <List.Item
              icon={Icon.Tray}
              title="Torrents"
              subtitle={`${status.activeTorrentCount} active · ${status.seedingTorrentCount} seeding · ${status.pausedTorrentCount} paused`}
              accessories={[
                {
                  tag: {
                    value: `${status.errorTorrentCount} errors`,
                    color:
                      status.errorTorrentCount > 0
                        ? Color.Red
                        : Color.SecondaryText,
                  },
                },
              ]}
              actions={
                <ActionPanel>
                  <Action
                    title="Open Errors in PurePT"
                    icon={Icon.ExclamationMark}
                    onAction={() => openPurePT(buildErrorsURL())}
                  />
                  <Action
                    title="Refresh"
                    icon={Icon.ArrowClockwise}
                    onAction={() => void revalidate()}
                  />
                  <Action
                    title="Open PurePT"
                    icon={Icon.AppWindow}
                    onAction={() => openPurePT(buildOpenURL())}
                  />
                </ActionPanel>
              }
            />
          </List.Section>
          <List.Section
            title={`H&R Protected (${status.protectedHitAndRunCount})`}
          >
            {status.topHitAndRunTimers.map((timer) => (
              <List.Item
                key={timer.id}
                icon={Icon.Clock}
                title={timer.torrentName}
                subtitle={timer.trackerHost ?? ""}
                accessories={[{ text: timer.remainingSummary }]}
                actions={
                  <ActionPanel>
                    <Action
                      title="Open PurePT"
                      icon={Icon.AppWindow}
                      onAction={() => openPurePT(buildOpenURL())}
                    />
                    <Action
                      title="Refresh"
                      icon={Icon.ArrowClockwise}
                      onAction={() => void revalidate()}
                    />
                    <Action.CopyToClipboard
                      title="Copy Torrent Name"
                      content={timer.torrentName}
                    />
                  </ActionPanel>
                }
              />
            ))}
          </List.Section>
        </>
      ) : null}
    </List>
  );
}
