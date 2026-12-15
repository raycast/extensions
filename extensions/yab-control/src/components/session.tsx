import { Action, ActionPanel, Alert, confirmAlert, Detail, Form, Icon, Keyboard, useNavigation } from "@raycast/api";
import { useForm } from "@raycast/utils";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  continueSession,
  ensureFollower,
  isActive,
  isExternalSession,
  isRunning,
  loadFinishedOutput,
  parseTaskOutput,
  readLiveOutput,
  sendToSession,
  stopSession,
  TaskOutput,
  YabSession,
} from "../lib/agent";
import { withoutImages } from "../lib/markdown";
import {
  bringYabForward,
  formatDuration,
  formatMoment,
  sessionAppearance,
  sessionTitle,
  useSessionList,
  withToast,
} from "../lib/ui";
import { errorMessage } from "../lib/yab";

type MessageKind = "reply" | "steer" | "queue";

const MESSAGE_COPY: Record<
  MessageKind,
  { navigation: string; field: string; placeholder: string; submit: string; working: string; done: string }
> = {
  reply: {
    navigation: "Reply to Task",
    field: "Reply",
    placeholder: "Only include this week",
    submit: "Send Reply",
    working: "Sending Reply…",
    done: "Reply Sent",
  },
  steer: {
    navigation: "Steer Task",
    field: "New Direction",
    placeholder: "Check the other workspace instead",
    submit: "Steer Task",
    working: "Steering Task…",
    done: "Task Steered",
  },
  queue: {
    navigation: "Queue Next Task",
    field: "Next Task",
    placeholder: "Then summarize the results",
    submit: "Queue Task",
    working: "Queueing Task…",
    done: "Task Queued",
  },
};

interface MessageFormProps {
  session: YabSession;
  kind: MessageKind;
  onSent?: () => void;
}

/** Asks for the text of a reply, a new direction or a follow-up task, and sends it to the session. */
export function SessionMessageForm({ session, kind, onSent }: MessageFormProps) {
  const { pop } = useNavigation();
  const copy = MESSAGE_COPY[kind];
  const sending = useRef(false);
  const { handleSubmit, itemProps } = useForm<{ message: string }>({
    async onSubmit(values) {
      // Confirming a message takes a moment; a second submit meanwhile would send it twice.
      if (sending.current) return;
      sending.current = true;
      try {
        const message = values.message.trim();
        const sent = await withToast(
          { working: copy.working, done: copy.done, failed: "Yab Didn't Take the Message" },
          async () => {
            if (kind === "reply") await continueSession(session.id, message);
            else await sendToSession(kind, session.id, message);
          },
        );
        if (!sent) return;
        onSent?.();
        pop();
      } finally {
        sending.current = false;
      }
    },
    validation: {
      message: (value) => {
        if (!value?.trim()) return "Write a message";
        if (value.trim().startsWith("-")) return "Start with a word, not a dash";
      },
    },
  });

  return (
    <Form
      navigationTitle={copy.navigation}
      actions={
        <ActionPanel>
          <Action.SubmitForm title={copy.submit} icon={Icon.Message} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description title="Task" text={sessionTitle(session)} />
      <Form.TextArea title={copy.field} placeholder={copy.placeholder} {...itemProps.message} />
    </Form>
  );
}

interface SessionActionsProps {
  session: YabSession;
  /** Called after the session changed, so the caller can refresh. */
  onChanged: () => void;
  /** The answer to offer for copying, when the caller has it. */
  answer?: string;
}

/** Actions for one session: reply, steer, queue and stop, then the copy actions. */
export function SessionActionSections({ session, onChanged, answer }: SessionActionsProps) {
  const running = isRunning(session);
  const controllable = !isExternalSession(session);

  async function stop() {
    const confirmed = await confirmAlert({
      title: "Stop This Task?",
      message: sessionTitle(session),
      primaryAction: { title: "Stop Task", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) return;
    await withToast({ working: "Stopping Task…", done: "Task Stopped", failed: "Couldn't Stop the Task" }, () =>
      stopSession(session.id),
    );
    onChanged();
  }

  return (
    <>
      {controllable && (
        <ActionPanel.Section>
          <Action.Push
            title={session.waiting ? "Reply…" : "Continue with Message…"}
            icon={Icon.Reply}
            shortcut={{ modifiers: ["cmd", "shift"], key: "r" }}
            target={<SessionMessageForm session={session} kind="reply" onSent={onChanged} />}
          />
          {running && (
            <Action.Push
              title="Steer…"
              icon={Icon.ArrowRight}
              shortcut={{ modifiers: ["cmd", "shift"], key: "d" }}
              target={<SessionMessageForm session={session} kind="steer" onSent={onChanged} />}
            />
          )}
          {running && (
            <Action.Push
              title="Queue Next Task…"
              icon={Icon.Plus}
              shortcut={{ modifiers: ["cmd", "shift"], key: "q" }}
              target={<SessionMessageForm session={session} kind="queue" onSent={onChanged} />}
            />
          )}
          {running && (
            <Action
              title="Stop Task"
              icon={Icon.Stop}
              style={Action.Style.Destructive}
              shortcut={Keyboard.Shortcut.Common.Remove}
              onAction={stop}
            />
          )}
        </ActionPanel.Section>
      )}
      <ActionPanel.Section>
        {answer ? (
          <Action.CopyToClipboard title="Copy Answer" content={answer} shortcut={Keyboard.Shortcut.Common.Copy} />
        ) : null}
        <Action.CopyToClipboard title="Copy Session ID" content={session.id} />
        {controllable && (
          <Action.CopyToClipboard title="Copy Resume Command" content={`yab session resume ${session.id}`} />
        )}
        <Action
          title="Open Yab"
          icon={Icon.AppWindow}
          shortcut={Keyboard.Shortcut.Common.Open}
          onAction={bringYabForward}
        />
      </ActionPanel.Section>
    </>
  );
}

interface SessionOutput {
  text: string;
  error?: string;
  isLoading: boolean;
}

/**
 * The text a session has printed. A running session is followed as it prints; a finished one is
 * read from its log or replayed.
 */
function useSessionOutput(sessionId: string, session: YabSession | undefined): SessionOutput {
  const [text, setText] = useState(() => readLiveOutput(sessionId) ?? "");
  const [error, setError] = useState<string>();
  const [isLoading, setIsLoading] = useState(false);

  // The session object is new on every poll; the effect below follows its state, not its identity.
  const latest = useRef(session);
  latest.current = session;
  const known = session !== undefined;
  const state = session?.state;
  const waiting = session?.waiting ?? false;
  const finished = session?.finished ?? null;

  useEffect(() => {
    let cancelled = false;
    const current = latest.current;

    const readLive = () => {
      const live = readLiveOutput(sessionId);
      if (!cancelled && live !== undefined) setText(live);
    };

    if (!current) {
      readLive();
      return () => {
        cancelled = true;
      };
    }

    if (isRunning(current)) {
      try {
        ensureFollower(current);
        setError(undefined);
      } catch (failure) {
        setError(errorMessage(failure));
      }
      readLive();
      const timer = setInterval(readLive, 700);
      return () => {
        cancelled = true;
        clearInterval(timer);
      };
    }

    const load = () =>
      loadFinishedOutput(current)
        .then((output) => {
          if (cancelled) return;
          setText(output);
          setError(undefined);
        })
        .catch((failure) => {
          if (!cancelled) setError(errorMessage(failure));
        })
        .finally(() => {
          if (!cancelled) setIsLoading(false);
        });

    setIsLoading(true);
    load();
    // The last lines can land in the log a moment after Yab reports the session as ended.
    const again = setTimeout(load, 1500);
    return () => {
      cancelled = true;
      clearTimeout(again);
    };
  }, [sessionId, known, state, waiting, finished]);

  return { text, error, isLoading };
}

function sessionMarkdown(
  session: YabSession | undefined,
  output: TaskOutput,
  error: string | undefined,
  note: string | undefined,
): string {
  const parts: string[] = [];
  if (note) parts.push(`> ${note}`);
  if (session) parts.push(`### ${sessionTitle(session)}`);
  if (session?.waiting) parts.push("> **Yab is waiting for you.** Answer in Yab, or use **Reply** here.");
  if (error) parts.push(`> ${error}`);

  if (output.answer) {
    parts.push(output.answer);
  } else if (session && isRunning(session)) {
    parts.push("_Working…_");
  } else if (session && isExternalSession(session)) {
    parts.push("_An outside app or script drove Yab in this session, so there is no task output to show._");
  } else if (session && !output.progress.length) {
    parts.push(
      session.state === "done"
        ? "_This session left no output._"
        : "_No output was recorded for this session. Yab replays only sessions that finished._",
    );
  }

  if (output.progress.length) {
    parts.push(["---", "**Steps**", "", ...output.progress.map((step) => `- ${step}`)].join("\n"));
  }
  // The title, steps and answer are an agent's words, shaped by the pages it read.
  return withoutImages(parts.join("\n\n"));
}

interface SessionDetailProps {
  sessionId: string;
  /** Shown as the command's first view rather than pushed, so it keeps the command's own title. */
  isRoot?: boolean;
}

/** One session: its answer and steps, updated while it runs, with its controls. */
export function SessionDetail({ sessionId, isRoot = false }: SessionDetailProps) {
  const { sessions, isLoading, error, revalidate, isFresh } = useSessionList((all, fresh) => {
    // Until Yab answers the session counts as active, so a task just started is followed.
    if (!fresh) return 1500;
    const current = all?.find((item) => item.id === sessionId);
    return current && isActive(current) ? 1500 : null;
  });
  // The list is kept between launches, and a session's state in it can be old. A session is only
  // followed, replayed or given controls once Yab has confirmed it in this view: resuming one on an
  // old state can continue a task, or answer for the person.
  const session = isFresh ? sessions?.find((item) => item.id === sessionId) : undefined;
  let note: string | undefined;
  if (error && !session) note = `Couldn't read Yab's sessions: ${errorMessage(error)}`;
  else if (isFresh && !session) note = "Yab no longer has this session. Sessions are cleared when Yab restarts.";

  const output = useSessionOutput(sessionId, session);
  const parsed = useMemo(() => parseTaskOutput(output.text), [output.text]);
  const appearance = session ? sessionAppearance(session) : undefined;

  return (
    <Detail
      isLoading={isLoading || output.isLoading || (session ? isRunning(session) : false)}
      navigationTitle={isRoot ? undefined : `Session ${sessionId}`}
      markdown={sessionMarkdown(session, parsed, output.error, note)}
      metadata={
        session && appearance ? (
          <Detail.Metadata>
            <Detail.Metadata.TagList title="State">
              <Detail.Metadata.TagList.Item text={appearance.label} color={appearance.color} />
            </Detail.Metadata.TagList>
            <Detail.Metadata.Label title="Agent" text={session.agent || "Unknown"} />
            <Detail.Metadata.Label
              title="AI Plan"
              text={isExternalSession(session) ? "None (outside app)" : session.cli}
            />
            <Detail.Metadata.Label title="Started" text={formatMoment(session.started)} />
            {session.finished ? <Detail.Metadata.Label title="Finished" text={formatMoment(session.finished)} /> : null}
            <Detail.Metadata.Label
              title={session.finished ? "Took" : "Running For"}
              text={formatDuration(session.started, session.finished)}
            />
            <Detail.Metadata.Separator />
            <Detail.Metadata.Label title="Session" text={session.id} />
          </Detail.Metadata>
        ) : undefined
      }
      actions={
        <ActionPanel>
          {session ? (
            <SessionActionSections session={session} onChanged={revalidate} answer={parsed.answer} />
          ) : (
            <Action.CopyToClipboard title="Copy Session ID" content={sessionId} />
          )}
          <ActionPanel.Section>
            <Action
              title="Refresh"
              icon={Icon.ArrowClockwise}
              shortcut={Keyboard.Shortcut.Common.Refresh}
              onAction={revalidate}
            />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}
