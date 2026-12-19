import {
  Action,
  ActionPanel,
  Alert,
  Clipboard,
  Form,
  Icon,
  List,
  Toast,
  closeMainWindow,
  confirmAlert,
  showToast,
  useNavigation,
} from "@raycast/api";
import { useEffect, useMemo, useState } from "react";
import { agentIcon, agentName } from "../lib/agent-appearance";
import { addPromptHistory, clearPromptHistory, getPromptHistory } from "../lib/prompt-history";
import { getAgentTarget, sendAgentPrompt } from "../lib/herdr";
import { getHerdrPreferences } from "../lib/preferences";
import type { AgentInfo, HerdrTarget, PromptHistoryItem } from "../lib/types";
import { runAction, statusTitle } from "../lib/ui";

interface TargetedAgent extends AgentInfo {
  target?: HerdrTarget;
  rawId?: string;
}

interface PromptAgentFormProps {
  agents: TargetedAgent[];
  initialAgentId?: string;
  initialPrompt?: string;
  onSent?: () => void | Promise<void>;
}

function PromptHistory({ onUse }: { onUse: (text: string) => void }) {
  const [history, setHistory] = useState<PromptHistoryItem[]>([]);
  const { pop } = useNavigation();

  useEffect(() => {
    void getPromptHistory().then(setHistory);
  }, []);

  return (
    <List navigationTitle="Prompt History" searchBarPlaceholder="Search previous prompts…">
      <List.EmptyView
        icon={Icon.Clock}
        title="No Prompt History"
        description="Prompts you send from Raycast will appear here."
      />
      {history.map((item) => (
        <List.Item
          key={item.id}
          icon={agentIcon(item.kind || item.agent)}
          title={item.text.split("\n")[0] || "Prompt"}
          subtitle={[item.targetLabel, item.agent].filter(Boolean).join(" · ")}
          accessories={[{ date: new Date(item.createdAt) }]}
          keywords={[item.text, item.target, item.agent, item.targetLabel || ""]}
          actions={
            <ActionPanel>
              <Action
                title="Use Prompt"
                icon={Icon.ArrowLeft}
                onAction={() => {
                  onUse(item.text);
                  pop();
                }}
              />
              <Action.CopyToClipboard
                title="Copy Prompt"
                content={item.text}
                shortcut={{ modifiers: ["cmd"], key: "c" }}
              />
              <Action
                title="Clear Prompt History"
                icon={Icon.Trash}
                style={Action.Style.Destructive}
                shortcut={{ modifiers: ["ctrl"], key: "x" }}
                onAction={async () => {
                  if (
                    await confirmAlert({
                      title: "Clear Prompt History?",
                      message: "This removes all prompts saved by the Herdr extension.",
                      primaryAction: { title: "Clear History", style: Alert.ActionStyle.Destructive },
                    })
                  ) {
                    await clearPromptHistory();
                    setHistory([]);
                  }
                }}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}

export function PromptAgentForm({ agents, initialAgentId, initialPrompt = "", onSent }: PromptAgentFormProps) {
  const initial = useMemo(
    () => agents.find((agent) => agent.pane_id === initialAgentId)?.pane_id || "",
    [agents, initialAgentId],
  );
  // Derived at render: the agents list refreshes while the form is open, and
  // state seeded at mount can go stale and route the prompt to the wrong agent.
  const [selectedPane, setSelectedPane] = useState<string>();
  const targetPane = selectedPane && agents.some((agent) => agent.pane_id === selectedPane) ? selectedPane : initial;
  const [prompt, setPrompt] = useState(initialPrompt);
  const [error, setError] = useState<string>();
  const { pop } = useNavigation();

  async function submit() {
    const text = prompt.trim();
    if (!text) {
      setError("Enter a prompt to send.");
      return;
    }
    const agent = agents.find((candidate) => candidate.pane_id === targetPane);
    if (!agent) {
      await showToast({ style: Toast.Style.Failure, title: "Choose a live agent" });
      return;
    }
    const target = agent.rawId ?? getAgentTarget(agent);
    const targetRef = agent.target;
    const sent = await runAction(`Prompting ${agentName(agent)}`, () => sendAgentPrompt(target, text, targetRef), {
      success: "Prompt Sent",
      onSuccess: onSent,
    });
    if (!sent) return;
    // A history write failure must not report the delivered prompt as failed.
    await addPromptHistory(agent, target, text, targetRef).catch(() => undefined);

    if (getHerdrPreferences().closeAfterPrompt !== false) {
      await closeMainWindow({ clearRootSearch: true });
    } else {
      pop();
    }
  }

  if (agents.length === 0) {
    return (
      <List>
        <List.EmptyView
          icon={Icon.Person}
          title="No Live Agents"
          description="Start an agent in Herdr, or use the Start Agent command."
        />
      </List>
    );
  }

  return (
    <Form
      navigationTitle="Prompt Agent"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Send Prompt" icon={Icon.Message} onSubmit={submit} />
          <Action.Push
            title="Use Previous Prompt"
            icon={Icon.Clock}
            shortcut={{ modifiers: ["cmd", "shift"], key: "p" }}
            target={
              <PromptHistory
                onUse={(text) => {
                  setPrompt(text);
                  setError(undefined);
                }}
              />
            }
          />
          <Action
            title="Paste Clipboard"
            icon={Icon.Clipboard}
            shortcut={{ modifiers: ["cmd", "shift"], key: "v" }}
            onAction={async () => {
              const text = await Clipboard.readText();
              if (text) setPrompt(text);
            }}
          />
        </ActionPanel>
      }
    >
      <Form.Dropdown id="agent" title="Agent" value={targetPane} onChange={setSelectedPane}>
        {agents.map((agent) => (
          <Form.Dropdown.Item
            key={agent.pane_id}
            value={agent.pane_id}
            title={`${agentName(agent)} — ${statusTitle(agent.agent_status)}${agent.target ? ` · ${agent.target.label}` : ""}`}
            icon={agentIcon(agent.agent)}
          />
        ))}
      </Form.Dropdown>
      <Form.TextArea
        id="prompt"
        title="Prompt"
        placeholder="What should the agent do?"
        value={prompt}
        onChange={(value) => {
          setPrompt(value);
          setError(undefined);
        }}
        error={error}
        enableMarkdown
        autoFocus
      />
      <Form.Description text="⌘↵ sends · ⌘⇧P opens history · ⌘⇧V pastes the clipboard" />
    </Form>
  );
}
