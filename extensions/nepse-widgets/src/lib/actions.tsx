import { Action, ActionPanel, Icon } from "@raycast/api";
import { LIVE_TRADING_URL, MEROLAGANI_URL } from "./nepse";

/** Card-level actions shared by every NEPSE widget. */
export function CardActions({ onReload }: { onReload: () => void }) {
  return (
    <ActionPanel>
      <Action.OpenInBrowser title="Open Live Trading" url={LIVE_TRADING_URL} />
      <Action title="Reload" icon={Icon.ArrowClockwise} onAction={onReload} />
      <Action.OpenInBrowser title="Open Merolagani Latest Market" url={MEROLAGANI_URL} />
    </ActionPanel>
  );
}
