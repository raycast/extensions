import { Action, ActionPanel, Detail, LaunchProps } from "@raycast/api";
import { calculate, toolsURL } from "./pace";

type Props = LaunchProps<{ arguments: { distance: string; time: string } }>;

export default function Command({ arguments: { distance, time } }: Props) {
  let result;
  try {
    result = calculate(distance.trim(), time.trim());
  } catch (error) {
    return (
      <Detail
        markdown={`## Check Your Inputs\n\n${error instanceof Error ? error.message : "Check distance and time."}`}
      />
    );
  }
  const rows = result.splits.map((split) => `| ${split.distance} | ${split.elapsed} |`);
  const report = [
    `# ${result.pace} / km`,
    "",
    "Average pace · Even splits",
    "",
    "| Distance (km) | Elapsed time |",
    "| ---: | ---: |",
    ...rows,
  ].join("\n");
  return (
    <Detail
      markdown={report}
      actions={
        <ActionPanel>
          <Action.CopyToClipboard title="Copy Pace and Splits" content={report} />
          <Action.OpenInBrowser title="Open Endurance Hunters Tools" url={toolsURL} />
        </ActionPanel>
      }
    />
  );
}
