import { randomUUID } from "node:crypto";

import { Action, ActionPanel, Color, Icon, Image, Keyboard, LaunchProps, List } from "@raycast/api";
import { withAccessToken } from "@raycast/utils";
import { useEffect, useRef, useState } from "react";

import { CorsairSection } from "./components/actions";
import { AssistantError, startChat, streamTurn, toolLabel, type TurnBody } from "./lib/assistant";
import { errorMessage } from "./lib/format";
import { corsairAuth } from "./lib/oauth";
import { shortcut } from "./lib/shortcuts";

type Step = { id: string; name: string; input?: unknown; done: boolean; error?: string };
type Approval = { approvalId: string; toolCallId: string };
type Turn = {
  id: string;
  question: string;
  answer: string;
  steps: Step[];
  approvals: Approval[];
  status: "thinking" | "streaming" | "waiting" | "done" | "error" | "stopped";
  error?: string;
  topUpUrl?: string;
};

const MAX_INPUT = 1500;

function inputText(input: unknown) {
  if (input === undefined) return "";
  const text = typeof input === "string" ? input : JSON.stringify(input, null, 2);
  return text.length > MAX_INPUT ? `${text.slice(0, MAX_INPUT)}\n…` : text;
}

function turnMarkdown(turn: Turn) {
  const parts = [`**You:** ${turn.question}`, "---"];
  // The steps happen before the answer, so they read first.
  if (turn.steps.length) {
    parts.push(
      turn.steps
        .map((s) => `${s.error ? "✕" : s.done ? "✓" : "…"} ${toolLabel(s.name)}${s.error ? ` (${s.error})` : ""}`)
        .join("  \n"),
    );
  }
  if (turn.answer) parts.push(turn.answer);
  else if (turn.status === "thinking" || turn.status === "streaming") parts.push("_Thinking…_");
  for (const a of turn.approvals) {
    const step = turn.steps.find((s) => s.id === a.toolCallId);
    const input = inputText(step?.input);
    parts.push(
      `**Corsair is waiting for your approval:** ${step ? toolLabel(step.name) : "an action"}.` +
        (input ? `\n\n\`\`\`\n${input}\n\`\`\`` : "") +
        "\n\nApprove or deny it from the actions.",
    );
  }
  if (turn.error && (turn.status === "error" || turn.status === "waiting")) parts.push(`> ⚠️ ${turn.error}`);
  if (turn.status === "stopped") parts.push("_Stopped._");
  return parts.join("\n\n");
}

function turnIcon(turn: Turn): Image.ImageLike {
  switch (turn.status) {
    case "thinking":
    case "streaming":
      return { source: Icon.CircleProgress50, tintColor: Color.Blue };
    case "waiting":
      return { source: Icon.ExclamationMark, tintColor: Color.Orange };
    case "error":
      return { source: Icon.Warning, tintColor: Color.Red };
    case "stopped":
      return Icon.Stop;
    default:
      return { source: Icon.SpeechBubbleActive, tintColor: Color.Green };
  }
}

function ChatWithCorsair(props: LaunchProps<{ arguments: Arguments.Chat }>) {
  const initial = props.arguments.question?.trim() || props.fallbackText?.trim() || "";
  const [text, setText] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [selected, setSelected] = useState<string>("");
  // One chat per session, even when two turns start at once.
  const thread = useRef<Promise<string> | undefined>(undefined);
  const abort = useRef<AbortController | undefined>(undefined);
  const mounted = useRef(false);
  const askedInitial = useRef(false);
  const busy = turns.some((t) => t.status === "thinking" || t.status === "streaming");

  // React's development check unmounts and remounts once; only a real unmount stops the answer.
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      setTimeout(() => {
        if (!mounted.current) abort.current?.abort();
      }, 0);
    };
  }, []);
  useEffect(() => {
    if (!initial || askedInitial.current) return;
    askedInitial.current = true;
    void ask(initial);
  }, []);

  const update = (id: string, fn: (t: Turn) => Turn) => setTurns((all) => all.map((t) => (t.id === id ? fn(t) : t)));

  /** `unsent` holds approvals being answered, put back if the answer never reaches Corsair. */
  async function run(turnId: string, body: TurnBody, unsent?: Approval[]) {
    const controller = new AbortController();
    abort.current = controller;
    // Once Corsair answers at all, a decision being sent has landed and can't be sent again.
    let landed = false;
    try {
      thread.current ??= startChat().catch((err) => {
        thread.current = undefined;
        throw err;
      });
      const threadId = await thread.current;
      for await (const event of streamTurn(threadId, body, controller.signal)) {
        landed = true;
        if (event.type === "text") {
          update(turnId, (t) => ({ ...t, status: "streaming", answer: t.answer + event.delta }));
        } else if (event.type === "tool") {
          update(turnId, (t) => {
            const known = t.steps.find((s) => s.id === event.id);
            const step = { id: event.id, name: event.name, input: event.input ?? known?.input, done: false };
            return { ...t, steps: known ? t.steps.map((s) => (s.id === event.id ? step : s)) : [...t.steps, step] };
          });
        } else if (event.type === "tool-done") {
          update(turnId, (t) => ({
            ...t,
            steps: t.steps.map((s) => (s.id === event.id ? { ...s, done: true, error: event.error } : s)),
          }));
        } else if (event.type === "approval") {
          update(turnId, (t) => ({
            ...t,
            approvals: [...t.approvals, { approvalId: event.approvalId, toolCallId: event.toolCallId }],
          }));
        } else if (event.type === "error") {
          update(turnId, (t) => ({ ...t, status: "error", error: event.message }));
        }
      }
      update(turnId, (t) => (t.status === "error" ? t : { ...t, status: t.approvals.length ? "waiting" : "done" }));
    } catch (err) {
      if (unsent?.length && !landed) {
        // The decision didn't land: the approval is still waiting, so Approve and Deny come back.
        update(turnId, (t) => ({ ...t, approvals: unsent, status: "waiting", error: errorMessage(err) }));
        return;
      }
      if (controller.signal.aborted) {
        update(turnId, (t) => ({ ...t, status: "stopped" }));
        return;
      }
      update(turnId, (t) => ({
        ...t,
        status: "error",
        error: errorMessage(err),
        topUpUrl: err instanceof AssistantError ? err.topUpUrl : undefined,
      }));
    }
  }

  async function ask(question: string) {
    const q = question.trim();
    if (!q || busy) return;
    const id = randomUUID();
    setTurns((all) => [...all, { id, question: q, answer: "", steps: [], approvals: [], status: "thinking" }]);
    setSelected(id);
    setText("");
    await run(id, { message: q });
  }

  async function decide(turn: Turn, approved: boolean) {
    // One request at a time in a chat: an answer still streaming has to finish or be stopped first.
    if (busy || turn.approvals.length === 0) return;
    const pending = turn.approvals;
    const approvals = pending.map((a) => ({ id: a.approvalId, approved }));
    update(turn.id, (t) => ({
      ...t,
      approvals: [],
      error: undefined,
      status: "thinking",
      answer: t.answer ? `${t.answer}\n\n` : "",
    }));
    await run(turn.id, { approvals }, pending);
  }

  function newChat() {
    abort.current?.abort();
    thread.current = undefined;
    setTurns([]);
    setSelected("");
  }

  const askAction = text.trim() ? (
    <Action title="Ask Corsair" icon={Icon.ArrowRight} onAction={() => ask(text)} />
  ) : null;

  return (
    <List
      isLoading={busy}
      filtering={false}
      isShowingDetail={turns.length > 0}
      searchText={text}
      onSearchTextChange={setText}
      selectedItemId={selected || undefined}
      onSelectionChange={(id) => id && setSelected(id)}
      searchBarPlaceholder={turns.length ? "Ask a follow-up…" : "Ask Corsair anything about your apps…"}
    >
      <List.EmptyView
        icon="extension-icon.png"
        title="Ask Corsair anything"
        description="Corsair's assistant answers from your connected apps and can act in them, with your approval rules. It uses your Corsair credits, not Raycast AI."
        actions={
          <ActionPanel>
            {askAction}
            <CorsairSection />
          </ActionPanel>
        }
      />
      {turns.map((turn) => (
        <List.Item
          key={turn.id}
          id={turn.id}
          icon={turnIcon(turn)}
          title={turn.question}
          accessories={
            turn.steps.length ? [{ icon: Icon.Bolt, text: String(turn.steps.length), tooltip: "Steps" }] : []
          }
          detail={<List.Item.Detail markdown={turnMarkdown(turn)} />}
          actions={
            <ActionPanel>
              {turn.status === "waiting" && turn.approvals.length > 0 && !busy && !text.trim() ? (
                <>
                  <Action title="Approve" icon={Icon.Check} onAction={() => decide(turn, true)} />
                  <Action
                    title="Deny"
                    icon={Icon.XMarkCircle}
                    style={Action.Style.Destructive}
                    shortcut={shortcut(["cmd", "shift"], "x")}
                    onAction={() => decide(turn, false)}
                  />
                </>
              ) : (
                askAction
              )}
              {busy && (
                <Action
                  title="Stop"
                  icon={Icon.Stop}
                  shortcut={shortcut(["cmd", "shift"], "s")}
                  onAction={() => abort.current?.abort()}
                />
              )}
              {turn.answer && (
                <Action.CopyToClipboard
                  title="Copy Answer"
                  content={turn.answer}
                  shortcut={Keyboard.Shortcut.Common.Copy}
                />
              )}
              {turn.topUpUrl && <Action.OpenInBrowser title="Top up Credits" url={turn.topUpUrl} icon={Icon.Coins} />}
              <Action
                title="New Chat"
                icon={Icon.PlusCircle}
                shortcut={Keyboard.Shortcut.Common.New}
                onAction={newChat}
              />
              <CorsairSection />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}

export default withAccessToken(corsairAuth)(ChatWithCorsair);
