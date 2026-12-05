import {
  Action,
  ActionPanel,
  Clipboard,
  Color,
  Detail,
  Form,
  Icon,
  Keyboard,
  LaunchProps,
  List,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ApiError,
  coachSendKey,
  deleteDiaryEntry,
  getCoachMessage,
  getCoachProgress,
  getCoachThreads,
  removePlan,
  replyToCoach,
  startCoachThread,
} from "./api";
import { gone, inSteps, withReceipt } from "./receipts";
import type { CoachAction, CoachMessage, CoachOption, CoachReplyResult, CoachThread, CoachTurn } from "./types";
import { errorMessage, formatDay, WEB_APP_URL } from "./utils";

// The coach's own words, the same as in the apps.
const NOT_AVAILABLE = "Your coach comes with Premium.";
const PREMIUM_ON_IPHONE = "Start your free trial in the Caaals app on iPhone.";
const STEPPED_BACK = "Your coach has stepped back for today. Your diary is here as always.";
const UNAVAILABLE = "I can't answer that right now. Try again in a moment.";
const DISCLAIMER = "Not medical advice. AI answers can be wrong.";
const HOME_TITLE = "What can I help with?";
const STARTERS = [
  "How close am I to my goal?",
  "What should I have for dinner?",
  "How do I handle cravings?",
  "How has my week been?",
];
const STAGES: Record<string, string> = {
  photo: "Looking at your photo",
  today: "Reading today",
  days: "Reading your last few weeks",
  weight: "Reading your weigh-ins",
  goal: "Checking your goal",
  food: "Looking that up",
  meals: "Looking through your meals",
  programme: "Reading your programme",
  diary: "Finding it in your diary",
  logging: "Saving it",
  writing: "Writing",
};

const COACH_URL = `${WEB_APP_URL}/coach`;

export default function AskCoach(props: LaunchProps<{ arguments: Arguments.AskCoach }>) {
  // Typed after the command's name in root search: that is the user asking.
  const question = props.arguments?.question?.trim();
  return question ? <Conversation ask={question} /> : <CoachHome />;
}

/** A question to ask, or a conversation to go back to. */
function CoachHome() {
  const [searchText, setSearchText] = useState("");
  const { data, isLoading, error, revalidate } = useCachedPromise(() => getCoachThreads());
  // The conversations come a page at a time. `older` holds the pages after the
  // first, and `cursor` where the next one starts (null at the end).
  const [older, setOlder] = useState<CoachThread[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [moreFailed, setMoreFailed] = useState(false);
  const loading = useRef(false);
  // Which first page the older ones were read after: a fresh one starts over.
  const first = useRef<typeof data>(undefined);

  useEffect(() => {
    first.current = data;
    setOlder([]);
    setCursor(data?.nextBefore ?? null);
    setMoreFailed(false);
  }, [data]);

  const loadMore = useCallback(async () => {
    if (!cursor || loading.current) return;
    loading.current = true;
    setIsLoadingMore(true);
    const page = first.current;
    try {
      const next = await getCoachThreads(cursor);
      // The list was read again meanwhile: this page belongs to the old one.
      if (first.current !== page) return;
      setOlder((before) => [...before, ...next.threads]);
      setCursor(next.nextBefore);
    } catch {
      // Stop asking. The rows that are here stay, and the list says how to go on.
      if (first.current === page) setMoreFailed(true);
    } finally {
      loading.current = false;
      setIsLoadingMore(false);
    }
  }, [cursor]);

  const typed = searchText.trim();
  const hasMore = cursor !== null && !moreFailed;
  // The search is over every conversation, not only the ones read so far: while
  // something is typed, the remaining pages are read one after another.
  useEffect(() => {
    if (typed && hasMore && !isLoadingMore) void loadMore();
  }, [typed, hasMore, isLoadingMore, loadMore]);

  const matches = (thread: CoachThread) => !typed || thread.title.toLowerCase().includes(typed.toLowerCase());
  const pinned = (data?.pinned ?? []).filter(matches);
  const seen = new Set<string>();
  const threads = [...(data?.threads ?? []), ...older].filter((thread) => {
    // A conversation that moved between two pages is listed once.
    if (seen.has(thread.id)) return false;
    seen.add(thread.id);
    return matches(thread);
  });
  const canAsk = data?.available === true && !data.steppedBack;

  const threadRow = (thread: CoachThread) => (
    <List.Item
      key={thread.id}
      title={thread.title}
      subtitle={thread.preview ?? undefined}
      icon={thread.pinned ? Icon.Pin : Icon.SpeechBubble}
      accessories={[
        ...(thread.unread ? [{ tag: { value: "New", color: Color.Orange } }] : []),
        { text: formatDay((thread.lastActivityAt ?? thread.date).slice(0, 10)) },
      ]}
      actions={
        <ActionPanel>
          <Action.Push
            title="Open Conversation"
            icon={Icon.SpeechBubble}
            target={<Conversation threadId={thread.id} />}
            onPop={revalidate}
          />
          <Action.OpenInBrowser title="Open in Caaals" url={COACH_URL} />
        </ActionPanel>
      }
    />
  );

  const askRow = (text: string, key: string, icon: Icon) => (
    <List.Item
      key={key}
      title={text}
      icon={icon}
      actions={
        <ActionPanel>
          <Action.Push title="Ask" icon={Icon.ArrowRight} target={<Conversation ask={text} />} onPop={revalidate} />
        </ActionPanel>
      }
    />
  );

  return (
    <List
      isLoading={isLoading || isLoadingMore}
      filtering={false}
      searchText={searchText}
      onSearchTextChange={setSearchText}
      searchBarPlaceholder={canAsk ? "Ask your coach" : "Find a conversation"}
      pagination={{ pageSize: 30, hasMore, onLoadMore: () => void loadMore() }}
    >
      {error && !data ? (
        <List.EmptyView icon={Icon.Warning} title="Can't Reach Caaals" description={error.message} />
      ) : data && !data.available ? (
        <List.EmptyView
          icon={Icon.SpeechBubble}
          title={NOT_AVAILABLE}
          description={PREMIUM_ON_IPHONE}
          actions={
            <ActionPanel>
              <Action.OpenInBrowser title="Open Caaals" url={WEB_APP_URL} />
            </ActionPanel>
          }
        />
      ) : (
        data && (
          <>
            {data.steppedBack && (
              <List.Section title="Today">
                <List.Item title={STEPPED_BACK} icon={Icon.Pause} />
              </List.Section>
            )}
            {canAsk && typed && (
              <List.Section title="Ask Your Coach">{askRow(typed, "ask", Icon.ArrowRight)}</List.Section>
            )}
            {canAsk && !typed && (
              <List.Section title={HOME_TITLE}>
                {STARTERS.map((starter) => askRow(starter, starter, Icon.QuestionMarkCircle))}
              </List.Section>
            )}
            <List.Section title="Pinned">{pinned.map(threadRow)}</List.Section>
            <List.Section title="Conversations">{threads.map(threadRow)}</List.Section>
            {moreFailed && (
              <List.Section title="Older Conversations">
                <List.Item
                  title="Couldn't load older conversations"
                  icon={Icon.Warning}
                  actions={
                    <ActionPanel>
                      <Action
                        title="Try Again"
                        icon={Icon.ArrowClockwise}
                        onAction={() => {
                          setMoreFailed(false);
                          void loadMore();
                        }}
                      />
                      <Action.OpenInBrowser title="Open in Caaals" url={COACH_URL} />
                    </ActionPanel>
                  }
                />
              </List.Section>
            )}
          </>
        )
      )}
    </List>
  );
}

interface Pending {
  /** What was said: the user's words, or the label of the reply they chose. */
  text: string;
  /** The key the words are sent with. Null for a chosen reply, which has none. */
  key: string | null;
  choice?: CoachOption;
}

/**
 * One conversation, in words. The extension asks for words only, so the coach
 * never offers a chart or a change to apply here: those stay in the apps.
 */
function Conversation({ threadId: openThread, ask }: { threadId?: string; ask?: string }) {
  const [threadId, setThreadId] = useState(openThread);
  const [message, setMessage] = useState<CoachMessage | null>(null);
  const [turns, setTurns] = useState<CoachTurn[]>([]);
  const [isLoading, setIsLoading] = useState(Boolean(openThread));
  const [pending, setPending] = useState<Pending | null>(null);
  const [stage, setStage] = useState<string | null>(null);
  /** What went wrong with the last thing said, and what to send again. */
  const [failed, setFailed] = useState<{ line: string; retry: Pending | null } | null>(null);
  const asked = useRef(false);

  // An existing conversation is read once, when it is opened.
  useEffect(() => {
    if (!openThread) return;
    let cancelled = false;
    getCoachMessage(openThread)
      .then((loaded) => {
        if (cancelled) return;
        setMessage(loaded);
        setTurns(loaded.turns ?? []);
      })
      .catch((err) => {
        if (!cancelled) setFailed({ line: errorMessage(err), retry: null });
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [openThread]);

  // While an answer is awaited, ask what the coach is doing with it.
  const pendingKey = pending?.key ?? null;
  useEffect(() => {
    if (!pendingKey) return;
    const timer = setInterval(() => {
      getCoachProgress(pendingKey)
        .then((id) => setStage(id ? (STAGES[id] ?? null) : null))
        .catch(() => undefined);
    }, 2000);
    return () => {
      clearInterval(timer);
      setStage(null);
    };
  }, [pendingKey]);

  async function send(saying: Pending) {
    if (pending) return;
    setFailed(null);
    setPending(saying);
    try {
      const result = saying.choice
        ? await replyToCoach(threadId!, { choice: saying.choice.id, ref: saying.choice.ref })
        : threadId
          ? await replyToCoach(threadId, { text: saying.text, clientKey: saying.key! })
          : await startCoachThread(saying.text, saying.key!);
      setThreadId(result.message.id);
      setMessage(result.message);
      setTurns((before) => {
        const known = new Set(before.map((turn) => turn.id));
        return [...before, ...result.turns.filter((turn) => !known.has(turn.id))];
      });
      await showReceipt(result);
    } catch (err) {
      // "Closed" has several causes. Only the account can say whether the coach
      // stepped back for the day, so it is asked rather than assumed.
      const steppedBack =
        err instanceof ApiError && err.code === "CONVERSATION_CLOSED"
          ? await getCoachThreads().then(
              (page) => page.steppedBack,
              () => false,
            )
          : false;
      setFailed(failureOf(err, saying, steppedBack));
    } finally {
      setPending(null);
    }
  }

  // Launched with a question: it is asked once, as a new conversation.
  useEffect(() => {
    if (!ask || asked.current) return;
    asked.current = true;
    void send({ text: ask, key: coachSendKey() });
  }, [ask]);

  const canReply = !pending && (message ? message.canReply : !openThread);
  // What the coach offered to do or hear next. A new one replaces them, so only the latest stand.
  const options = !pending && message ? [...message.actions, ...message.replies].slice(0, 6) : [];
  const lastAnswer = [...turns].reverse().find((turn) => turn.role === "coach" && turn.text)?.text ?? null;

  return (
    <Detail
      isLoading={isLoading || pending !== null}
      navigationTitle={message?.title ?? "Coach"}
      markdown={conversationMarkdown({
        message,
        turns,
        pending,
        stage,
        failed: failed?.line ?? null,
        unanswered: failed?.retry?.text ?? null,
      })}
      actions={
        <ActionPanel>
          {failed?.retry && (
            <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={() => send(failed.retry!)} />
          )}
          {canReply && (
            <Action.Push
              title="Reply"
              icon={Icon.Pencil}
              shortcut={failed?.retry ? Keyboard.Shortcut.Common.New : undefined}
              target={<ReplyForm onSend={(text) => send({ text, key: coachSendKey() })} />}
            />
          )}
          {canReply && options.length > 0 && (
            <ActionPanel.Section title="Suggested">
              {options.map((option) => (
                <Action
                  key={`${option.id}:${option.ref ?? ""}`}
                  title={option.label}
                  icon={Icon.ArrowRight}
                  onAction={() => send({ text: option.label, key: null, choice: option })}
                />
              ))}
            </ActionPanel.Section>
          )}
          <ActionPanel.Section>
            {lastAnswer && (
              <Action
                title="Copy Last Answer"
                icon={Icon.Clipboard}
                shortcut={Keyboard.Shortcut.Common.Copy}
                onAction={async () => {
                  await Clipboard.copy(lastAnswer);
                  await showToast({ style: Toast.Style.Success, title: "Copied" });
                }}
              />
            )}
            <Action.OpenInBrowser title="Open in Caaals" url={COACH_URL} shortcut={Keyboard.Shortcut.Common.Open} />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}

function ReplyForm({ onSend }: { onSend: (text: string) => void }) {
  const { pop } = useNavigation();
  const [error, setError] = useState<string | undefined>();

  function handleSubmit(values: { text: string }) {
    const text = values.text.trim();
    if (!text) {
      setError("Say something first");
      return;
    }
    pop();
    onSend(text);
  }

  return (
    <Form
      navigationTitle="Reply"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Send" icon={Icon.ArrowRight} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextArea
        id="text"
        title="Your Reply"
        placeholder="Ask your coach"
        error={error}
        onChange={() => {
          if (error) setError(undefined);
        }}
      />
      <Form.Description text={DISCLAIMER} />
    </Form>
  );
}

/** What to say when a message could not be answered, and whether sending it again is safe. */
function failureOf(err: unknown, saying: Pending, steppedBack = false): { line: string; retry: Pending | null } {
  const code = err instanceof ApiError ? err.code : null;
  switch (code) {
    case "COACH_UNAVAILABLE":
      // Nothing was kept, so the same words can go again.
      return { line: UNAVAILABLE, retry: saying };
    case "CONVERSATION_BUSY":
      return { line: "Your coach is still answering. Try again in a moment.", retry: saying };
    case "TIMEOUT":
    case "OFFLINE":
      // The answer may have been written all the same. The same key gets that
      // answer back instead of asking twice.
      return { line: errorMessage(err), retry: saying };
    case "CONVERSATION_CLOSED":
      // Stepped back for today, or else the server's own reason: this
      // conversation has got long, or the reply chosen is no longer on offer.
      return { line: steppedBack ? STEPPED_BACK : errorMessage(err), retry: null };
    case "COACH_NOT_AVAILABLE":
      return { line: `${NOT_AVAILABLE} ${PREMIUM_ON_IPHONE}`, retry: null };
    default:
      // A reply the coach offered may have changed since. It is not sent again by itself.
      return { line: errorMessage(err), retry: saying.choice ? null : saying };
  }
}

/** When the coach logged or planned something, end on its receipt, with Undo. */
async function showReceipt(result: CoachReplyResult) {
  const action = result.turns.find((turn) => turn.role === "coach" && turn.action)?.action;
  if (!action) return;
  const undo = (action.entries ?? []).length > 0 ? takeBack(action) : undefined;
  await withReceipt("Saving", "Couldn't save that", async () => ({
    title: action.label,
    undo,
    undone: "Removed from your diary",
  }));
}

/**
 * Undo of what one answer wrote: logged food is deleted, a planned meal is
 * dropped. One request per step, so an Undo that failed half way carries on
 * from there when it is tried again.
 */
function takeBack(action: CoachAction): () => Promise<void> {
  const entries = action.entries ?? [];
  const steps: (() => Promise<void>)[] = [];
  for (const id of action.planUnitIds ?? []) steps.push(() => gone(removePlan(id)));
  for (const entry of entries) {
    if (entry.status !== "planned") steps.push(() => gone(deleteDiaryEntry(entry.id)));
  }
  // A plan from before plan units were reported: one drop per planned meal.
  if (!action.planUnitIds) {
    const dropped = new Set<string>();
    for (const entry of entries) {
      if (entry.status !== "planned") continue;
      const meal = entry.mealGroupId ?? entry.id;
      if (dropped.has(meal)) continue;
      dropped.add(meal);
      steps.push(() => gone(removePlan(entry.id)));
    }
  }
  return inSteps(steps);
}

function conversationMarkdown(state: {
  message: CoachMessage | null;
  turns: CoachTurn[];
  pending: Pending | null;
  stage: string | null;
  failed: string | null;
  /** The words a failed send still holds. */
  unanswered: string | null;
}): string {
  const { message, turns, pending, stage, failed, unanswered } = state;
  const parts: string[] = [];

  const card = message?.suggestion
    ? quote(
        [`**${message.suggestion.name}**`, message.suggestion.detail, message.suggestion.meta]
          .filter(Boolean)
          .join("\n"),
      )
    : null;
  let cardShown = false;

  // The day's conversation opens on what the coach said. One the user started opens on their words.
  if (message?.line && message.kind !== "chat") {
    parts.push(message.line);
    if (card && !message.cardAfter) {
      parts.push(card);
      cardShown = true;
    }
  }

  for (const turn of turns) {
    if (turn.role === "user") {
      if (turn.text) parts.push(quote(turn.text));
      continue;
    }
    if (turn.text) parts.push(turn.text);
    if (turn.action) parts.push(`*${turn.action.label}*`);
    if (turn.chart) parts.push("*A chart goes with this answer. It's in the Caaals app.*");
    if (turn.proposal) parts.push("*A change was proposed here. You can answer it in the Caaals app.*");
    if (card && !cardShown && message?.cardAfter === turn.id) {
      parts.push(card);
      cardShown = true;
    }
  }

  if (pending) {
    parts.push(quote(pending.text));
    parts.push(`*${stage ?? "Thinking"}…*`);
  }
  if (failed) {
    // What could not be answered stays in view, so Try Again says what it sends.
    if (unanswered) parts.push(quote(unanswered));
    parts.push(`**${failed}**`);
  }

  if (parts.length === 0) {
    parts.push(`# ${HOME_TITLE}`, "Press Return to ask your coach something.");
  }

  parts.push("---", `*${DISCLAIMER}*`);
  return parts.join("\n\n");
}

function quote(text: string): string {
  return text
    .split("\n")
    .map((line) => `> ${line}`)
    .join("\n");
}
