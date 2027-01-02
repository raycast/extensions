import {
  Action,
  ActionPanel,
  Color,
  Detail,
  Form,
  Icon,
  Keyboard,
  List,
  Toast,
  showToast,
  useNavigation,
} from "@raycast/api";
import { answer, interrupt, sendMessage, setArchived, withBotd } from "./botd.ts";
import { BotdError } from "./protocol/connection.ts";
import type { Decision, RequestDetails, ThreadStatus, ThreadSummary } from "./protocol/types.ts";
import { socketPath, useTranscript } from "./live.ts";
import { replyOf, toMarkdown, turnIsOver } from "./transcript.ts";

/** Runs one command against botd with a toast for how it went. */
export async function run(title: string, job: Parameters<typeof withBotd>[1], done?: string): Promise<boolean> {
  const toast = await showToast({ style: Toast.Style.Animated, title });
  try {
    await withBotd(socketPath(), job);
    toast.style = Toast.Style.Success;
    toast.title = done ?? title;
    return true;
  } catch (error) {
    toast.style = Toast.Style.Failure;
    toast.title = "botd refused";
    toast.message = (error as Error).message;
    return false;
  }
}

export function ErrorView({ error }: { error: Error }) {
  const notRunning = error instanceof BotdError && error.code === "not_running";
  return (
    <List>
      <List.EmptyView
        icon={Icon.Plug}
        title={notRunning ? "botd is not running" : "botd answered with an error"}
        description={
          notRunning
            ? `${error.message}\nStart it with \`botd service install\`, or set Socket Path in this extension's preferences.`
            : error.message
        }
      />
    </List>
  );
}

/** Shown above live data while the connection to botd is down and being retried. */
export function Reconnecting({ error }: { error?: Error }) {
  if (!error) return null;
  return (
    <List.Item
      icon={{ source: Icon.Warning, tintColor: Color.Orange }}
      title="Reconnecting to botd"
      subtitle={`${error.message} What you see may be out of date.`}
    />
  );
}

export const statusIcon: Record<ThreadStatus, { source: Icon; tintColor: Color }> = {
  running: { source: Icon.CircleProgress50, tintColor: Color.Blue },
  waiting: { source: Icon.ExclamationMark, tintColor: Color.Orange },
  idle: { source: Icon.Circle, tintColor: Color.SecondaryText },
};

export function SessionView({ session }: { session: ThreadSummary }) {
  const { data: t, error } = useTranscript(session.id);
  if (error) return <Detail markdown={`**botd:** ${error.message}`} />;
  const thread = t?.thread;
  const current = thread?.turns.findLast((x) => !turnIsOver(x));
  const lastTurn = thread?.turns.at(-1);
  const open = thread?.requests.filter((r) => !r.resolution) ?? [];
  return (
    <Detail
      isLoading={!t || Boolean(current)}
      navigationTitle={thread?.title ?? session.title}
      markdown={t ? toMarkdown(t) : ""}
      actions={
        <ActionPanel>
          <Action.Push icon={Icon.Message} title="Send Message" target={<SendMessageForm session={session} />} />
          {open.map((r) => (
            <DecisionActions key={r.id} thread={session.id} request={r.id} details={r.details} />
          ))}
          {current && (
            <Action
              icon={Icon.Stop}
              title="Stop"
              shortcut={{ modifiers: ["ctrl"], key: "c" }}
              onAction={() => run("Stopping", (c) => interrupt(c, session.id, current.id), "Asked to stop")}
            />
          )}
          {t && lastTurn && <Action.CopyToClipboard title="Copy Last Reply" content={replyOf(t, lastTurn.id)} />}
          <Action.CopyToClipboard title="Copy Session ID" content={session.id} />
        </ActionPanel>
      }
    />
  );
}

export function SendMessageForm({ session }: { session: ThreadSummary }) {
  const { pop } = useNavigation();
  return (
    <Form
      navigationTitle={session.title}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            icon={Icon.Message}
            title="Send"
            onSubmit={async ({ text }: { text: string }) => {
              if (await run("Sending", (c) => sendMessage(c, session.id, text), "Sent")) pop();
            }}
          />
        </ActionPanel>
      }
    >
      <Form.TextArea id="text" title="Message" placeholder="What should the session do next?" />
    </Form>
  );
}

export function SessionActions({ session }: { session: ThreadSummary }) {
  return (
    <>
      <Action.Push icon={Icon.Eye} title="Show Session" target={<SessionView session={session} />} />
      <Action.Push icon={Icon.Message} title="Send Message" target={<SendMessageForm session={session} />} />
      <Action
        icon={session.archived ? Icon.Tray : Icon.Box}
        title={session.archived ? "Unarchive" : "Archive"}
        shortcut={Keyboard.Shortcut.Common.Edit}
        onAction={() =>
          run(session.archived ? "Unarchiving" : "Archiving", (c) => setArchived(c, session.id, !session.archived))
        }
      />
      <Action.CopyToClipboard title="Copy Session ID" content={session.id} shortcut={Keyboard.Shortcut.Common.Copy} />
    </>
  );
}

export function decisionTitle(details: RequestDetails): string {
  return details.kind === "approval" ? details.summary : details.questions.map((q) => q.prompt).join(" ");
}

/** One action per option of an approval, or a form for a question. */
export function DecisionActions({
  thread,
  request,
  details,
}: {
  thread: string;
  request: string;
  details: RequestDetails;
}) {
  if (details.kind === "question") {
    return (
      <Action.Push
        icon={Icon.QuestionMarkCircle}
        title="Answer Question"
        target={<AnswerForm thread={thread} request={request} details={details} />}
      />
    );
  }
  return (
    <ActionPanel.Section title={details.summary}>
      {details.options.map((option) => (
        <Action
          key={option.id}
          icon={Icon.Checkmark}
          title={option.label}
          onAction={() =>
            run(option.label, (c) => answer(c, thread, request, { kind: "choose", option: option.id }), "Answered")
          }
        />
      ))}
    </ActionPanel.Section>
  );
}

export function decisionActions(decision: Decision) {
  return <DecisionActions thread={decision.thread} request={decision.request} details={decision.details} />;
}

function AnswerForm({
  thread,
  request,
  details,
}: {
  thread: string;
  request: string;
  details: Extract<RequestDetails, { kind: "question" }>;
}) {
  const { pop } = useNavigation();
  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Answer"
            onSubmit={async (values: Record<string, string | string[]>) => {
              const answers = Object.fromEntries(
                details.questions.map((q) => {
                  const picked = values[`${q.id}:pick`];
                  const text = values[`${q.id}:text`];
                  return [
                    q.id,
                    {
                      selected: Array.isArray(picked) ? picked : picked ? [picked] : [],
                      text: typeof text === "string" && text ? text : null,
                    },
                  ];
                }),
              );
              if (await run("Answering", (c) => answer(c, thread, request, { kind: "answers", answers }), "Answered"))
                pop();
            }}
          />
        </ActionPanel>
      }
    >
      {details.questions.flatMap((q) => [
        <Form.Description key={`${q.id}:prompt`} text={q.prompt} />,
        q.options?.length ? (
          q.multi_select ? (
            <Form.TagPicker key={`${q.id}:pick`} id={`${q.id}:pick`} title="Choose">
              {q.options.map((o) => (
                <Form.TagPicker.Item key={o.id} value={o.id} title={o.label} />
              ))}
            </Form.TagPicker>
          ) : (
            <Form.Dropdown key={`${q.id}:pick`} id={`${q.id}:pick`} title="Choose">
              {q.options.map((o) => (
                <Form.Dropdown.Item key={o.id} value={o.id} title={o.label} />
              ))}
            </Form.Dropdown>
          )
        ) : null,
        q.free_text || !q.options?.length ? (
          <Form.TextArea key={`${q.id}:text`} id={`${q.id}:text`} title="Answer" />
        ) : null,
      ])}
    </Form>
  );
}
