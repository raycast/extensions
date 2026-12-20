import { Action, ActionPanel, Color, Icon, Keyboard, LaunchProps, List, useNavigation } from "@raycast/api";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PendingRequests } from "./components/pending-requests";
import { SendMessage, sendAndPresent } from "./components/send-message";
import { SentMessages } from "./components/sent-messages";
import { Unavailable } from "./components/unavailable";
import type { OpenBotClient } from "./lib/client";
import { chatSectionSubtitle, COPY } from "./lib/messages";
import { openInOpenBot, openReadme } from "./lib/open-target";
import { needsYou } from "./lib/parsers";
import { routineSubtitle } from "./lib/routines";
import { createProductionClient, readExtensionPreferences } from "./lib/runtime";
import type { Agent, PendingSnapshot, UserIssue } from "./lib/types";

type AgentRow = {
  agent: Agent;
  pending: PendingSnapshot | null;
};

type LoadState =
  { phase: "loading" } | { phase: "unavailable"; issue: UserIssue } | { phase: "ready"; rows: AgentRow[] };

type ChatArguments = {
  message?: string;
  agent?: string;
};

function AgentActions(props: {
  agent: Agent;
  client: OpenBotClient;
  waitForReply: boolean;
  draft: string;
  onReload: () => void;
  sendInFlight: { current: boolean };
}) {
  const { push, pop } = useNavigation();
  const trimmedDraft = props.draft.trim();

  return (
    <ActionPanel>
      {trimmedDraft ? (
        <Action
          title="Send Message"
          icon={Icon.Message}
          onAction={() => {
            if (props.sendInFlight.current) return;
            props.sendInFlight.current = true;
            void sendAndPresent({
              agent: props.agent,
              text: trimmedDraft,
              client: props.client,
              waitForReply: props.waitForReply,
              popOnFinish: false,
              push,
              pop,
              shouldContinue: () => true,
            }).finally(() => {
              props.sendInFlight.current = false;
            });
          }}
        />
      ) : (
        <Action.Push
          title="Send Message"
          icon={Icon.Message}
          target={<SendMessage agent={props.agent} draft="" client={props.client} waitForReply={props.waitForReply} />}
        />
      )}
      {trimmedDraft ? (
        <Action.Push
          title="Edit Message Before Sending"
          icon={Icon.Pencil}
          shortcut={{ modifiers: ["cmd", "shift"], key: "return" }}
          target={
            <SendMessage
              agent={props.agent}
              draft={trimmedDraft}
              client={props.client}
              waitForReply={props.waitForReply}
            />
          }
        />
      ) : null}
      <Action
        title="Show Sent Messages"
        icon={Icon.List}
        onAction={() => push(<SentMessages agentId={props.agent.id} client={props.client} />)}
      />
      <Action
        title="Show Pending Requests"
        icon={Icon.ExclamationMark}
        onAction={() => push(<PendingRequests agent={props.agent} client={props.client} />)}
      />
      <Action title="Open in OpenBot" icon={Icon.Window} onAction={() => void openInOpenBot()} />
      <Action
        title="Reload Agents"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={props.onReload}
      />
      <Action.CopyToClipboard title="Copy Agent ID" content={props.agent.id} />
    </ActionPanel>
  );
}

export default function Command(props: LaunchProps<{ arguments: ChatArguments }>) {
  const draft = (props.arguments.message ?? "").trim();
  const preferences = useMemo(() => readExtensionPreferences(), []);
  const client = useMemo(() => createProductionClient(preferences.automationFolder), [preferences.automationFolder]);
  const [searchText, setSearchText] = useState(props.arguments.agent ?? "");
  const [state, setState] = useState<LoadState>({ phase: "loading" });
  const sendInFlight = useRef(false);

  const load = useCallback(async () => {
    setState({ phase: "loading" });
    try {
      const agentsResult = await client.listAgents();
      if (!agentsResult.ok) {
        setState({ phase: "unavailable", issue: agentsResult.issue });
        return;
      }

      const rows = await Promise.all(
        agentsResult.value.map(async (agent) => {
          const pendingResult = await client.pending(agent.id);
          return { agent, pending: pendingResult.ok ? pendingResult.value : null };
        })
      );
      setState({ phase: "ready", rows });
    } catch {
      setState({ phase: "unavailable", issue: "invalid-response" });
    }
  }, [client]);

  useEffect(() => {
    void load();
  }, [load]);

  if (state.phase === "unavailable") {
    return <Unavailable issue={state.issue} onReload={() => void load()} />;
  }

  const rows = state.phase === "ready" ? state.rows : [];

  return (
    <List
      isLoading={state.phase === "loading"}
      searchBarPlaceholder="Search agents"
      searchText={searchText}
      onSearchTextChange={setSearchText}
      filtering={true}
    >
      {state.phase === "ready" && rows.length === 0 ? (
        <List.EmptyView
          icon={Icon.Person}
          title="No agent allows Local scripts"
          description="Turn on Local scripts for at least one agent. Open the agent's settings, select Permissions, and turn on Local scripts."
          actions={
            <ActionPanel>
              <Action title="Open README" icon={Icon.Document} onAction={() => void openReadme()} />
              <Action
                title="Reload Agents"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={() => void load()}
              />
            </ActionPanel>
          }
        />
      ) : (
        <List.Section title="Agents" subtitle={chatSectionSubtitle({ agentCount: rows.length, draft })}>
          {rows.map((row) => (
            <List.Item
              key={row.agent.id}
              title={row.agent.name}
              subtitle={routineSubtitle(row.agent)}
              icon={Icon.Person}
              keywords={[row.agent.id]}
              accessories={
                row.pending && needsYou(row.pending)
                  ? [
                      {
                        tag: { value: COPY.needsYou, color: Color.Orange },
                        tooltip: "A question, approval, or browser takeover is waiting in OpenBot",
                      },
                    ]
                  : undefined
              }
              actions={
                <AgentActions
                  agent={row.agent}
                  client={client}
                  waitForReply={preferences.waitForReply}
                  draft={draft}
                  onReload={() => void load()}
                  sendInFlight={sendInFlight}
                />
              }
            />
          ))}
        </List.Section>
      )}
    </List>
  );
}
