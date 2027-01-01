import {
  Action,
  ActionPanel,
  Icon,
  Keyboard,
  openExtensionPreferences,
} from "@raycast/api";
import { showCommand } from "./launch";

export function ReportActions({
  refresh,
  history = false,
  setup = false,
}: {
  refresh: () => void;
  history?: boolean;
  setup?: boolean;
}) {
  const preferences = (
    <Action
      title="Configure RTK"
      icon={Icon.Gear}
      onAction={openExtensionPreferences}
    />
  );
  return (
    <ActionPanel>
      {setup && preferences}
      {!setup &&
        (history ? (
          <Action
            title="View Token Savings"
            icon={Icon.BarChart}
            onAction={() => showCommand("token-savings")}
          />
        ) : (
          <Action
            title="View Command History"
            icon={Icon.Clock}
            onAction={() => showCommand("command-history")}
          />
        ))}
      <Action
        title="Refresh"
        icon={Icon.ArrowClockwise}
        onAction={refresh}
        shortcut={Keyboard.Shortcut.Common.Refresh}
      />
      {!setup && preferences}
      <Action.OpenInBrowser
        title="View RTK Documentation"
        url="https://github.com/rtk-ai/rtk#readme"
      />
    </ActionPanel>
  );
}
