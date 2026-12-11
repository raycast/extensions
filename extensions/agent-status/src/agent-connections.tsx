import {
  Action,
  ActionPanel,
  Alert,
  Color,
  Icon,
  List,
  Toast,
  confirmAlert,
  environment,
  showToast,
} from "@raycast/api";
import { join } from "node:path";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  agents,
  connectionState,
  findNode,
  updateConnection,
} from "./hook-config";
import type { ConnectionState, Provider } from "./hook-config";

const providers = Object.keys(agents) as Provider[];
const nodeDownloads = "https://nodejs.org/en/download";
const setupHelp: Record<Provider, string> = {
  claude: "Start a new Claude Code session locally.",
  codex:
    "Review the Agent Status hooks in Codex Settings → Hooks or run /hooks in the CLI.",
  antigravity:
    "Start a new conversation locally. Review the hooks in Customizations or run /hooks in the CLI.",
  grok: "Start a new Grok Build terminal session. Run /hooks in Grok to review the recorder.",
  cursor: "Start a new conversation in Cursor or the Grok Build Agents Window.",
  opencode: "Restart OpenCode to load the local Agent Status plugin.",
  gemini: "Start a new Gemini CLI session.",
  qoder:
    "Start a new Qoder session. Check Settings → Hooks if no activity appears.",
  trae: "Turn on Hooks in TRAE Settings, then start a new session.",
};
const labels: Record<ConnectionState, { value: string; color: Color }> = {
  absent: { value: "Available", color: Color.SecondaryText },
  installed: { value: "Hooks Installed", color: Color.Green },
  incomplete: { value: "Setup Incomplete", color: Color.Orange },
  disabled: { value: "Hooks Disabled", color: Color.Orange },
  unreadable: { value: "Configuration Error", color: Color.Red },
};

export function AgentConnections() {
  const [states, setStates] = useState<
    Partial<Record<Provider, ConnectionState>>
  >({});
  const [busy, setBusy] = useState(false);
  const updating = useRef(false);

  const refresh = useCallback(async () => {
    const entries = await Promise.all(
      providers.map(
        async (provider) =>
          [provider, await connectionState(provider)] as const,
      ),
    );
    setStates(Object.fromEntries(entries));
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function change(provider: Provider, connect: boolean) {
    if (updating.current) return;
    updating.current = true;
    setBusy(true);
    try {
      const agent = agents[provider];
      const label = connect ? "Install Hooks" : "Remove Hooks";
      const confirmed = await confirmAlert({
        title: connect ? `Connect ${agent.title}` : `Disconnect ${agent.title}`,
        message: connect
          ? `Agent Status will back up and update ${agent.title}’s local hook configuration. The hooks record status metadata on this Mac.`
          : `Remove the Agent Status entries from ${agent.title}’s local hook configuration?`,
        primaryAction: {
          title: label,
          style: connect
            ? Alert.ActionStyle.Default
            : Alert.ActionStyle.Destructive,
        },
      });
      if (!confirmed) return;
      if (connect) {
        const node = await findNode();
        if (!node) {
          await showToast({
            style: Toast.Style.Failure,
            title: "Node.js 22 or Later Required",
            message: "Install Node.js, then run Connect Agent again.",
          });
          return;
        }
        await updateConnection(provider, {
          node,
          recorder: join(environment.assetsPath, "hooks", "record-event.mjs"),
        });
      } else {
        await updateConnection(provider);
      }

      const state = await connectionState(provider);
      await showToast({
        style: state === "disabled" ? Toast.Style.Failure : Toast.Style.Success,
        title:
          state === "disabled"
            ? "Hooks Are Disabled in the Agent"
            : connect
              ? provider === "codex"
                ? "Review Hooks in Codex"
                : "Agent Hooks Installed"
              : "Agent Hooks Removed",
        message: connect ? setupHelp[provider] : undefined,
      });
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Could Not Update Hooks",
        message: error instanceof Error ? error.message : String(error),
      });
    } finally {
      await refresh();
      updating.current = false;
      setBusy(false);
    }
  }

  return (
    <List
      navigationTitle="Agent Connections"
      isLoading={busy || providers.some((provider) => !states[provider])}
      searchBarPlaceholder="Find an agent to connect"
    >
      {providers.map((provider) => {
        const agent = agents[provider];
        const state = states[provider];
        const connected =
          state === "installed" ||
          state === "incomplete" ||
          state === "disabled";
        return (
          <List.Item
            key={provider}
            title={agent.title}
            subtitle={agent.subtitle}
            icon={Icon.Terminal}
            accessories={state ? [{ tag: labels[state] }] : undefined}
            actions={
              <ActionPanel>
                {state === "installed" ? (
                  <Action
                    title="Show Setup Instructions"
                    icon={Icon.Info}
                    onAction={() =>
                      showToast({
                        title: "Agent Hooks Installed",
                        message: setupHelp[provider],
                      })
                    }
                  />
                ) : (
                  <Action
                    title={connected ? "Repair Agent Hooks" : "Connect Agent"}
                    icon={Icon.Plus}
                    onAction={() => change(provider, true)}
                  />
                )}
                {state === "installed" && (
                  <Action
                    title="Repair Agent Hooks"
                    icon={Icon.Gear}
                    onAction={() => change(provider, true)}
                  />
                )}
                {connected && (
                  <Action
                    title="Disconnect Agent"
                    icon={Icon.XMarkCircle}
                    onAction={() => change(provider, false)}
                  />
                )}
                <Action
                  title="Refresh Connections"
                  icon={Icon.ArrowClockwise}
                  onAction={refresh}
                />
                <Action.OpenInBrowser
                  title="Download Node.js"
                  icon={Icon.Globe}
                  url={nodeDownloads}
                />
              </ActionPanel>
            }
          />
        );
      })}
      <List.Item
        title="Claude Cowork"
        icon={Icon.Cloud}
        accessories={[{ text: "Live status unavailable" }]}
      />
    </List>
  );
}
