import {
  Action,
  ActionPanel,
  Icon,
  Keyboard,
  List,
  openExtensionPreferences,
} from "@raycast/api";

export const installCommand =
  "curl -fsSL https://workstream.astrojose.xyz/install.sh | sh";
export const brewCommand = "brew install --cask astrojose/tap/workstream";
const installGuide = "https://github.com/astrojose/workstream#install-options";

export function MissingCliEmptyView({ onRefresh }: { onRefresh: () => void }) {
  return (
    <List.EmptyView
      icon={Icon.Terminal}
      title="Install the Workstream CLI"
      description={`Install Workstream in Terminal, run workstream init, then refresh.\n\n${installCommand}`}
      actions={
        <ActionPanel>
          <Action.CopyToClipboard
            title="Copy Install Command"
            content={installCommand}
          />
          <Action.CopyToClipboard
            title="Copy Homebrew Command"
            content={brewCommand}
          />
          <Action.OpenInBrowser title="Open Install Guide" url={installGuide} />
          <Action
            title="Refresh"
            icon={Icon.ArrowClockwise}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={onRefresh}
          />
          <Action
            title="Set Workstream Binary Path"
            icon={Icon.Gear}
            onAction={openExtensionPreferences}
          />
        </ActionPanel>
      }
    />
  );
}
