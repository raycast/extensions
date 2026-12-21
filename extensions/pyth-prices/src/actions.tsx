import {
  Action,
  Icon,
  LaunchType,
  launchCommand,
  openExtensionPreferences,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";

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
    <Action.OpenInBrowser
      icon={Icon.ArrowUp}
      title={title}
      url="https://app.pyth.com/products"
    />
  );
}

export function OpenInTerminal({ symbol }: { symbol: string }) {
  return (
    <Action.OpenInBrowser
      icon={Icon.Globe}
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
      onAction={async () => {
        try {
          await launchCommand({ ...command, type: LaunchType.UserInitiated });
        } catch (failure) {
          await showFailureToast(failure, { title: `Couldn’t open ${title}` });
        }
      }}
      title={title}
    />
  );
}
