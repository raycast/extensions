import {
  Action,
  Icon,
  LaunchType,
  launchCommand,
  openExtensionPreferences,
} from "@raycast/api";

export function EditApiKey() {
  return (
    <Action
      icon={Icon.Key}
      onAction={openExtensionPreferences}
      title="Edit API Key"
    />
  );
}

export function UpgradePlan({ title = "Upgrade Plan" }) {
  return (
    <Action.OpenInBrowser title={title} url="https://app.pyth.com/products" />
  );
}

export function OpenInTerminal({ symbol }: { symbol: string }) {
  return (
    <Action.OpenInBrowser
      title="Open in Pyth Terminal"
      url={`https://app.pyth.com/explore/${encodeURIComponent(symbol)}`}
    />
  );
}

export function OpenCommand({
  icon,
  title,
  ...command
}: {
  icon: Icon;
  title: string;
  name: "live-prices" | "watchlists";
  context?: { feedId: number };
}) {
  return (
    <Action
      icon={icon}
      onAction={() =>
        launchCommand({ ...command, type: LaunchType.UserInitiated })
      }
      title={title}
    />
  );
}
