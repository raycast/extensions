import { Action, ActionPanel, Icon, List, popToRoot, showHUD, showToast, Toast } from "@raycast/api";
import { useEffect, useState } from "react";
import { Shortcut } from "./lib/shortcuts";
import { getBuildNamePreference, getBuildScheme } from "./lib/vscode";
import { getErrorMessage } from "./lib/utils";
import { CommandMetadata, getCommandFromVSCode } from "./lib/editor-commands";
import { openUrlInEditor } from "./utils/editor";

function CreateCommandQuickLinkAction(props: { command: CommandMetadata }) {
  const c = props.command;
  const title = c.category ? `${c.category}: ${c.title}` : c.title;
  return (
    <Action.CreateQuicklink
      shortcut={Shortcut.CreateQuickLink}
      quicklink={{
        link: raycastForVSCodeURI(`runcommand?cmd=${encodeURIComponent(c.command)}`),
        name: `VSCode - ${title}`,
      }}
    />
  );
}

function raycastForVSCodeURI(uri: string) {
  return `${getBuildScheme()}://tonka3000.raycast/${uri}`;
}

async function openURIinVSCode(uri: string) {
  await openUrlInEditor(raycastForVSCodeURI(uri), getBuildNamePreference());
}

function CommandListItem(props: { command: CommandMetadata }) {
  const c = props.command;
  const title = (c: CommandMetadata) => {
    if (c.category) {
      return `${c.category}: ${c.title}`;
    } else {
      return c.title;
    }
  };
  const handle = async () => {
    try {
      await openURIinVSCode(`runcommand?cmd=${encodeURIComponent(c.command)}`);
      popToRoot();
    } catch (error) {
      showToast({ style: Toast.Style.Failure, title: "Could not run Command", message: getErrorMessage(error) });
    }
  };
  return (
    <List.Item
      icon={Icon.Terminal}
      title={title(c)}
      actions={
        <ActionPanel>
          <ActionPanel.Section>
            <Action title="Run Command" onAction={handle} icon={{ source: Icon.Terminal }} />
            <CreateCommandQuickLinkAction command={c} />
          </ActionPanel.Section>
          <ActionPanel.Section>
            <Action.CopyToClipboard shortcut={Shortcut.Copy} title="Copy Command ID" content={c.command} />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}

function InstallRaycastForVSCodeAction() {
  return (
    <Action
      title="Install Raycast for VS Code"
      icon={Icon.Globe}
      onAction={async () => {
        await openUrlInEditor(`${getBuildScheme()}:extension/tonka3000.raycast`, getBuildNamePreference());
        popToRoot();
        showHUD("Open VSCode Extension");
      }}
    />
  );
}

export default function CommandPaletteCommand() {
  const { isLoading, commands, error, refresh } = useCommands();
  if (error) {
    showToast({ style: Toast.Style.Failure, title: "Error", message: error });
  }
  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder={isLoading === true ? "Load Commands from VSCode" : "Search Commands"}
    >
      <List.Section title="Commands" subtitle={`${commands?.length}`}>
        {commands?.map((c) => (
          <CommandListItem key={c.command} command={c} />
        ))}
      </List.Section>
      {error && (
        <List.EmptyView
          title="No Response from Raycast for VSCode extension"
          description="Please ensure the Raycast for VSCode extension is installed and running"
          icon="⚠️"
          actions={
            <ActionPanel>
              <Action title="Reload" icon={Icon.RotateClockwise} shortcut={Shortcut.Refresh} onAction={refresh} />
              <InstallRaycastForVSCodeAction />
            </ActionPanel>
          }
        />
      )}
    </List>
  );
}

function useCommands(): {
  commands: CommandMetadata[] | undefined;
  isLoading?: boolean;
  error?: string;
  refresh?: () => void;
} {
  const [isLoading, setIsLoading] = useState(true);
  const [commands, setCommands] = useState<CommandMetadata[]>();
  const [error, setError] = useState<string>();
  const [date, setDate] = useState(new Date());

  const refresh = () => {
    setDate(new Date());
  };

  useEffect(() => {
    let didUnmount = false;
    async function fetchCommands() {
      if (didUnmount) {
        return;
      }
      setIsLoading(true);
      setError(undefined);
      try {
        const cmds = await getCommandFromVSCode();
        if (!didUnmount) {
          setCommands(cmds);
        }
      } catch (error) {
        if (!didUnmount) {
          setError(getErrorMessage(error));
        }
      } finally {
        if (!didUnmount) {
          setIsLoading(false);
        }
      }
    }
    fetchCommands();
    return () => {
      didUnmount = true;
    };
  }, [date]);

  return { commands, isLoading, error, refresh };
}
