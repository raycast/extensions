import { randomUUID } from "node:crypto";

import { Action, ActionPanel, Color, Icon, Image, Keyboard, LaunchProps, List } from "@raycast/api";
import { withAccessToken } from "@raycast/utils";
import { useEffect, useRef, useState } from "react";

import { CorsairSection } from "./components/actions";
import { AttachFiles } from "./components/AttachFiles";
import { chatAccessories, chatIcon, RecentChats, useRecentChats } from "./components/RecentChats";
import {
  AssistantError,
  MAX_ATTACHMENTS,
  openChat,
  startChat,
  streamTurn,
  toolLabel,
  type Attachment,
  type ChatSummary,
  type PastTurn,
  type TurnBody,
} from "./lib/assistant";
import { errorMessage, plural, showError } from "./lib/format";
import { corsairAuth } from "./lib/oauth";
import { shortcut } from "./lib/shortcuts";

type Approval = PastTurn["approvals"][number];
type Turn = PastTurn & {
  status: "thinking" | "streaming" | "waiting" | "done" | "error" | "stopped";
  error?: string;
  topUpUrl?: string;
  /** Corsair has the question: a retry asks it to answer again instead of sending it twice. */
  landed: boolean;
  /** What a question that never reached Corsair sends again. */
  sent?: Attachment[];
};

const MAX_INPUT = 1500;
const RECENT_ON_START = 8;

function inputText(input: unknown) {
  if (input === undefined) return "";
  const text = typeof input === "string" ? input : JSON.stringify(input, null, 2);
  return text.length > MAX_INPUT ? `${text.slice(0, MAX_INPUT)}\n…` : text;
}

const fileList = (names: string[]) => names.map((n) => `\`${n.replace(/`/g, "'")}\``).join(", ");

function turnMarkdown(turn: Turn) {
  const parts = [
    turn.question ? `**You:** ${turn.question}` : "",
    turn.files.length ? `Attached: ${fileList(turn.files)}` : "",
  ]
    .filter(Boolean)
    .concat("---");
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

/** A saved chat as this view shows it; the last answer carries the chat's own state. */
function restored(past: PastTurn[], status: string, error: string | null): Turn[] {
  return past.map((t, i) => {
    const last = i === past.length - 1;
    const turn: Turn = { ...t, status: t.approvals.length ? "waiting" : "done", landed: true };
    if (last && status === "failed") return { ...turn, status: "error", error: error ?? "This answer didn't finish." };
    if (last && status === "running") {
      return {
        ...turn,
        status: "error",
        error: "Corsair was still answering this. Open the chat again in a moment to see the rest.",
      };
    }
    return turn;
  });
}

function ChatWithCorsair(props: LaunchProps<{ arguments: Arguments.Chat }>) {
  const initial = props.arguments.question?.trim() || props.fallbackText?.trim() || "";
  // Starts as the launch question: Raycast puts fallback text in the search bar, and clearing it when the question
  // is sent only reaches the bar if the text was set here first.
  const [text, setText] = useState(initial);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [selected, setSelected] = useState<string>("");
  const [opening, setOpening] = useState(false);
  // One chat per session, even when two turns start at once; opening a past chat replaces it.
  const thread = useRef<Promise<string> | undefined>(undefined);
  const abort = useRef<AbortController | undefined>(undefined);
  const mounted = useRef(false);
  const askedInitial = useRef(false);
  // Each chat load gets a number; a load that a newer one or New Chat replaced is ignored when it lands.
  const load = useRef(0);
  const busy = turns.some((t) => t.status === "thinking" || t.status === "streaming");
  const recent = useRecentChats({ quiet: true });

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
    // Once Corsair answers at all, what was sent has landed and can't be sent again.
    let landed = false;
    try {
      thread.current ??= startChat().catch((err) => {
        thread.current = undefined;
        throw err;
      });
      const threadId = await thread.current;
      for await (const event of streamTurn(threadId, body, controller.signal)) {
        if (!landed) {
          landed = true;
          update(turnId, (t) => ({ ...t, landed: true }));
        }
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
    const files = attachments;
    if ((!q && files.length === 0) || busy || opening) return;
    const id = randomUUID();
    const turn: Turn = {
      id,
      question: q,
      files: files.map((f) => f.filename),
      sent: files,
      answer: "",
      steps: [],
      approvals: [],
      status: "thinking",
      landed: false,
    };
    setTurns((all) => [...all, turn]);
    setSelected(id);
    setText("");
    setAttachments([]);
    await run(id, { message: q, files, id });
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

  /** The last question again: Corsair drops what answered it and answers anew. */
  async function retry(turn: Turn) {
    if (busy) return;
    update(turn.id, (t) => ({
      ...t,
      answer: "",
      steps: [],
      approvals: [],
      error: undefined,
      topUpUrl: undefined,
      status: "thinking",
    }));
    await run(turn.id, turn.landed ? { retry: true } : { message: turn.question, files: turn.sent, id: turn.id });
  }

  function newChat() {
    abort.current?.abort();
    load.current++;
    setOpening(false);
    thread.current = undefined;
    setTurns([]);
    setSelected("");
    recent.revalidate();
  }

  async function open(chat: ChatSummary) {
    abort.current?.abort();
    const mine = ++load.current;
    setOpening(true);
    try {
      const saved = await openChat(chat.id);
      if (mine !== load.current) return;
      const loaded = restored(saved.turns, saved.status, saved.error);
      thread.current = Promise.resolve(chat.id);
      setTurns(loaded);
      setSelected(loaded[loaded.length - 1]?.id ?? "");
    } catch (err) {
      if (mine === load.current) await showError(err, "Couldn't open that chat");
    } finally {
      if (mine === load.current) setOpening(false);
    }
  }

  const canAsk = Boolean(text.trim()) || attachments.length > 0;
  const askAction = canAsk ? (
    <Action
      title={text.trim() ? "Ask Corsair" : `Send ${plural(attachments.length, "File")}`}
      icon={Icon.ArrowRight}
      onAction={() => ask(text)}
    />
  ) : null;
  const attachAction =
    attachments.length < MAX_ATTACHMENTS ? (
      <Action.Push
        title={attachments.length ? "Attach More Files" : "Attach Files"}
        icon={Icon.Paperclip}
        shortcut={shortcut(["cmd", "shift"], "a")}
        target={<AttachFiles attached={attachments.length} onAttach={(f) => setAttachments((all) => [...all, ...f])} />}
      />
    ) : null;
  const recentAction = (
    <Action.Push
      title="Recent Chats"
      icon={Icon.Clock}
      shortcut={shortcut(["cmd", "shift"], "r")}
      target={<RecentChats onOpen={open} />}
    />
  );
  const newChatAction = (
    <Action title="New Chat" icon={Icon.PlusCircle} shortcut={Keyboard.Shortcut.Common.New} onAction={newChat} />
  );
  const showRecent = turns.length === 0 && attachments.length === 0 && !opening;
  const lastId = turns[turns.length - 1]?.id;

  return (
    <List
      isLoading={busy || opening}
      filtering={false}
      isShowingDetail={turns.length > 0 || attachments.length > 0}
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
            {attachAction}
            {recentAction}
            <CorsairSection />
          </ActionPanel>
        }
      />
      {attachments.length > 0 && (
        <List.Item
          id="attachments"
          icon={Icon.Paperclip}
          title={`${plural(attachments.length, "file")} for your next question`}
          detail={
            <List.Item.Detail
              markdown={`**Attached:** ${fileList(attachments.map((f) => f.filename))}\n\nType your question and press Enter, or send the files on their own.`}
            />
          }
          actions={
            <ActionPanel>
              {askAction}
              {attachAction}
              <Action
                title="Remove Attachments"
                icon={Icon.Trash}
                style={Action.Style.Destructive}
                shortcut={Keyboard.Shortcut.Common.Remove}
                onAction={() => setAttachments([])}
              />
              <CorsairSection />
            </ActionPanel>
          }
        />
      )}
      {showRecent && (
        <List.Section title="Recent Chats">
          {recent.data?.slice(0, RECENT_ON_START).map((chat) => (
            <List.Item
              key={chat.id}
              id={`chat:${chat.id}`}
              icon={chatIcon(chat.status)}
              title={chat.title}
              accessories={chatAccessories(chat)}
              actions={
                <ActionPanel>
                  {askAction}
                  <Action title="Open Chat" icon={Icon.ArrowRight} onAction={() => open(chat)} />
                  {attachAction}
                  {recentAction}
                  <CorsairSection />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      )}
      {/* Newest first: Raycast moves the selection to the top when the search bar clears, which lands on the new answer. */}
      {[...turns].reverse().map((turn) => (
        <List.Item
          key={turn.id}
          id={turn.id}
          icon={turnIcon(turn)}
          title={turn.question || turn.files.join(", ") || "Corsair"}
          accessories={[
            ...(turn.files.length ? [{ icon: Icon.Paperclip, text: String(turn.files.length), tooltip: "Files" }] : []),
            ...(turn.steps.length ? [{ icon: Icon.Bolt, text: String(turn.steps.length), tooltip: "Steps" }] : []),
          ]}
          detail={<List.Item.Detail markdown={turnMarkdown(turn)} />}
          actions={
            <ActionPanel>
              {turn.status === "waiting" && turn.approvals.length > 0 && !busy && !canAsk ? (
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
              {turn.id === lastId && !busy && (turn.status === "error" || turn.status === "stopped") && (
                <Action
                  title="Try Again"
                  icon={Icon.ArrowClockwise}
                  shortcut={Keyboard.Shortcut.Common.Refresh}
                  onAction={() => retry(turn)}
                />
              )}
              {busy && (
                <Action
                  title="Stop"
                  icon={Icon.Stop}
                  shortcut={shortcut(["cmd", "shift"], "s")}
                  onAction={() => abort.current?.abort()}
                />
              )}
              {attachAction}
              {turn.answer && (
                <Action.CopyToClipboard
                  title="Copy Answer"
                  content={turn.answer}
                  shortcut={Keyboard.Shortcut.Common.Copy}
                />
              )}
              {turn.topUpUrl && <Action.OpenInBrowser title="Top up Credits" url={turn.topUpUrl} icon={Icon.Coins} />}
              {newChatAction}
              {recentAction}
              <CorsairSection />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}

export default withAccessToken(corsairAuth)(ChatWithCorsair);
