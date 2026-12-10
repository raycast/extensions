import { Action, ActionPanel, Color, Icon, LaunchType, Toast, Widget, launchCommand, showToast } from "@raycast/api";

async function openStocks() {
  try {
    await launchCommand({ name: "index", type: LaunchType.UserInitiated });
  } catch (error) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Could not open View Stocks",
      message: error instanceof Error ? error.message : String(error),
    });
  }
}

export function StocksActions({ onRefresh }: { onRefresh: () => void }) {
  return (
    <ActionPanel>
      <Action title="Open Stocks" icon={Icon.LineChart} onAction={openStocks} />
      <Action title="Refresh Stocks" icon={Icon.ArrowClockwise} onAction={onRefresh} />
    </ActionPanel>
  );
}

/** A warning on prices the last refresh couldn't update, saying when they're from. */
export function staleAccessories(error: Error | undefined, updatedAt: number): Widget.Accessory[] {
  if (!error) return [];
  const time = new Date(updatedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  return [
    {
      icon: { source: Icon.Warning, tintColor: Color.SecondaryText },
      tooltip: `Couldn't refresh (${error.message}). Prices from ${time}.`,
    },
  ];
}
