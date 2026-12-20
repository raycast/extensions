import { Action, ActionPanel, Detail, Icon, openExtensionPreferences } from "@raycast/api";
import { useAtomicClock } from "./lib/useAtomicClock";
import { analogClockDataUri } from "./lib/analogClockSvg";
import { formatDigitalTime, formatDriftMs, formatRelativeSync } from "./lib/format";
import { getActiveTimeZoneLabel, getGmtTimeParts, getGmtTimeZoneLabel, isGmtHandEnabled } from "./lib/timezone";

export default function AnalogClock() {
  const { now, offset, isSyncing, error, resync } = useAtomicClock(200);
  const gmtEnabled = isGmtHandEnabled();

  const markdown = `![Analog atomic clock](${analogClockDataUri(now)})${
    error ? `\n\n⚠️ NTP sync failed: ${error}. Showing system clock.` : ""
  }`;

  return (
    <Detail
      markdown={markdown}
      isLoading={isSyncing}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Label title="System Clock Drift" text={formatDriftMs(offset?.offsetMs)} />
          <Detail.Metadata.Label title="Timezone" text={getActiveTimeZoneLabel()} />
          {gmtEnabled && (
            <Detail.Metadata.Label
              title="GMT Hand"
              text={`${formatDigitalTime(getGmtTimeParts(now))} (${getGmtTimeZoneLabel()})`}
            />
          )}
          <Detail.Metadata.Label title="NTP Server" text={offset?.server ?? "unsynced"} />
          <Detail.Metadata.Label title="Last Synced" text={formatRelativeSync(offset?.syncedAtMs)} />
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          <Action title="Resync Now" icon={Icon.ArrowClockwise} onAction={() => resync()} />
          <Action
            title="Configure Clock Preferences"
            icon={Icon.Gear}
            shortcut={{
              macOS: { modifiers: ["cmd", "shift"], key: "," },
              Windows: { modifiers: ["ctrl", "shift"], key: "," },
            }}
            onAction={openExtensionPreferences}
          />
        </ActionPanel>
      }
    />
  );
}
