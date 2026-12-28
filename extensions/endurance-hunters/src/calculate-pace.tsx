import { Action, ActionPanel, Detail, LaunchProps } from "@raycast/api";
import { calculate, toolsURL } from "./pace";

type Props = LaunchProps<{ arguments: Arguments.CalculatePace }>;

export default function Command({ arguments: { distance, time, stops } }: Props) {
  let result;
  try {
    result = calculate(distance.trim(), time.trim(), stops?.trim());
  } catch (error) {
    return (
      <Detail
        markdown={`## Check Your Inputs\n\n${error instanceof Error ? error.message : "Check distance and time."}`}
      />
    );
  }
  const planned = result.breaks !== "0:00";
  const rows = result.splits.map((split) =>
    "depart" in split
      ? `| ${split.distance} | ${split.elapsed} | ${split.depart} |`
      : `| ${split.distance} | ${split.elapsed} |`,
  );
  const report = [
    `# ${result.pace} / km`,
    "",
    planned ? `Moving pace · ${result.breaks} stopped in total` : "Average pace · Even splits",
    "",
    planned ? "| Distance (km) | Arrival | Departure |" : "| Distance (km) | Elapsed time |",
    planned ? "| ---: | ---: | ---: |" : "| ---: | ---: |",
    ...rows,
  ].join("\n");
  return (
    <Detail
      markdown={report}
      actions={
        <ActionPanel>
          <Action.CopyToClipboard title="Copy Pace and Splits" content={report} />
          <Action.CopyToClipboard title="Copy Spreadsheet Rows in Seconds" content={result.table} />
          <Action.OpenInBrowser title="Open Endurance Hunters Tools" url={toolsURL} />
        </ActionPanel>
      }
    />
  );
}
