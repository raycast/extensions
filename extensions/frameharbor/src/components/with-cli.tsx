import { Action, ActionPanel, Icon, List, openExtensionPreferences } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import type { ReactNode } from "react";
import type { Cli } from "../cli/client";
import { locateCli } from "../cli/locate";

const DOWNLOAD_URL = "https://github.com/yosofbadr/frameharbor/releases/latest";
const HOMEBREW_COMMAND = "brew install yosofbadr/tap/frameharbor";

export function WithCli({ children }: { children: (cli: Cli) => ReactNode }) {
  const { data: cli, isLoading, revalidate } = usePromise(locateCli);
  if (cli) return children(cli);
  return (
    <List isLoading={isLoading}>
      {!isLoading && (
        <List.EmptyView
          icon={Icon.Download}
          title="FrameHarbor is not installed"
          description="Put the FrameHarbor app in Applications, or install the command-line tool with Homebrew. Older versions do not work with this extension."
          actions={
            <ActionPanel>
              <Action.OpenInBrowser title="Download FrameHarbor" url={DOWNLOAD_URL} />
              <Action.CopyToClipboard title="Copy Homebrew Command" content={HOMEBREW_COMMAND} />
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
              <Action title="Look Again" icon={Icon.ArrowClockwise} onAction={revalidate} />
            </ActionPanel>
          }
        />
      )}
    </List>
  );
}
