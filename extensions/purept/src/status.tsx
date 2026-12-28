import {
  Action,
  ActionPanel,
  Color,
  Icon,
  List,
  getPreferenceValues,
  open,
} from "@raycast/api";
import { useEffect, useState } from "react";
import {
  PurePTPreferences,
  RedactedStatusReport,
  formatSpeed,
  runPurePTCLI,
} from "./purept-cli.js";
import { buildErrorsURL, buildOpenURL } from "./purept-url.js";
import { redactSensitiveText } from "./redactor.js";

export default function StatusCommand() {
  const prefs = getPreferenceValues<PurePTPreferences>();
  const [status, setStatus] = useState<RedactedStatusReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  async function refresh() {
    setIsLoading(true);
    setError(null);
    try {
      const report = await runPurePTCLI<RedactedStatusReport>("status", [], {
        cliPath: prefs.cliPath,
        server: prefs.defaultServer,
      });
      setStatus(report);
    } catch (err) {
      setError(
        redactSensitiveText(err instanceof Error ? err.message : String(err)),
      );
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  return (
    <List isLoading={isLoading} navigationTitle="PurePT Status">
      {error ? (
        <List.EmptyView
          icon={{ source: Icon.ExclamationMark, tintColor: Color.Red }}
          title="Could Not Load PurePT Status"
          description={error}
          actions={
            <ActionPanel>
              <Action
                title="Retry"
                icon={Icon.ArrowClockwise}
                onAction={() => void refresh()}
              />
              <Action
                title="Open PurePT"
                onAction={() => void open(buildOpenURL())}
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
                    onAction={() => void refresh()}
                  />
                  <Action
                    title="Open PurePT"
                    onAction={() => void open(buildOpenURL())}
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
                      onAction={() => void open(buildOpenURL())}
                    />
                    <Action
                      title="Refresh"
                      icon={Icon.ArrowClockwise}
                      onAction={() => void refresh()}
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
                    onAction={() => void open(buildErrorsURL())}
                  />
                  <Action
                    title="Refresh"
                    icon={Icon.ArrowClockwise}
                    onAction={() => void refresh()}
                  />
                  <Action
                    title="Open PurePT"
                    onAction={() => void open(buildOpenURL())}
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
                      onAction={() => void open(buildOpenURL())}
                    />
                    <Action
                      title="Refresh"
                      icon={Icon.ArrowClockwise}
                      onAction={() => void refresh()}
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
