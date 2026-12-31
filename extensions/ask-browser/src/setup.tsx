import { Action, ActionPanel, closeMainWindow, Icon, List } from "@raycast/api";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { AskSetupRequired } from "./ask-cli";

type Props = { setup: AskSetupRequired; loading: boolean; refresh: () => void };

export function Setup({ setup, loading, refresh }: Props) {
  return (
    <List isLoading={loading} searchBarPlaceholder="Enable Ask CLI in Ask settings, then press Return to retry…">
      <List.EmptyView
        icon={Icon.Terminal}
        title="Enable Ask CLI"
        description={setup.message + " Then return here and press Return to retry."}
        actions={
          <ActionPanel>
            <Action title="Retry" icon={Icon.ArrowClockwise} onAction={refresh} />
            <Action title="Open Ask" icon={Icon.AppWindow} onAction={async () => {
              await closeMainWindow();
              await promisify(execFile)("/usr/bin/open", ["-b", "dev.ask.browser"]);
            }} />
          </ActionPanel>
        }
      />
    </List>
  );
}
