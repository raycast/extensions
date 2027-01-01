import {
  Action,
  ActionPanel,
  Detail,
  Icon,
  Keyboard,
  openExtensionPreferences,
} from "@raycast/api";
import { DOWNLOAD_URL, HOMEBREW_INSTALL_CMD } from "./odt";

interface OdtInstallErrorDetailProps {
  title: string;
  error: string;
  onRetry?: () => void;
}

export function OdtInstallErrorDetail({
  title,
  error,
  onRetry,
}: OdtInstallErrorDetailProps) {
  return (
    <Detail
      navigationTitle={title}
      markdown={`## ${title}\n\n${error}`}
      actions={
        <ActionPanel>
          <ActionPanel.Section title="Install Open Dev Tools">
            <Action.OpenInBrowser
              title="Download Open Dev Tools"
              icon={Icon.Download}
              url={DOWNLOAD_URL}
            />
            <Action.CopyToClipboard
              title="Copy Homebrew Install Command"
              icon={Icon.Terminal}
              content={HOMEBREW_INSTALL_CMD}
            />
            <Action
              title="Open Extension Preferences"
              icon={Icon.Gear}
              onAction={openExtensionPreferences}
            />
          </ActionPanel.Section>
          {onRetry ? (
            <ActionPanel.Section>
              <Action
                title="Retry"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={onRetry}
              />
            </ActionPanel.Section>
          ) : null}
        </ActionPanel>
      }
    />
  );
}
