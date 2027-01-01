import {
  Action,
  ActionPanel,
  Color,
  confirmAlert,
  Icon,
  type Image,
  List,
  popToRoot,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { type ReactNode, useRef, useState } from "react";
import { type ApiError, type ApiResult, applyCommand, getEvent, listCalendars, previewCommand } from "../lib/api";
import {
  answerChoice,
  answerTarget,
  applyOutcome,
  checklistItems,
  type CommandIntent,
  type CommandPreviewBody,
  type CommandQuestion,
  type CommandResponse,
  type CommandTurn,
  historyTurn,
  type IntentSummary,
  intentTargetIds,
  keepChecklistItems,
  linesAfterUndo,
  MAX_APPLY_INTENTS,
  splitsIntoItems,
  summarizeChecklistItem,
  summarizeIntent,
  survivesUndo,
  trimHistory,
} from "../lib/command";
import { needsSignIn } from "../lib/envelope";
import { applyUndoToast, describeError, failToast } from "../lib/feedback";
import { relativeDayLabel, todayISO } from "../lib/format";
import { splitOccurrenceId } from "../lib/schedule-model";
import { crossShortcut } from "../lib/shortcuts";
import { webDayUrl } from "../lib/wire";
import { AskForm } from "./ask-form";
import { refusalView } from "./states";

// Each name read is one GET. The rows still show a fallback text without a name.
const MAX_NAME_READS = 10;

/** The toast text after a failed apply that can still have written. */
export const MAY_HAVE_SAVED_MESSAGE = "Reassign may have saved the changes. Check Agenda before you apply again.";

type Answer = { label: string; intents: CommandIntent[] };
// applyOutcome gives indexes into the sent list. This maps each index back to its rows.
// `items` are the kept items of a split checklist; `op` is one op of an answer.
type SentFrom = { row: number; items?: number[] } | { question: number; op: number };
interface Sent {
  intents: CommandIntent[];
  from: SentFrom[];
}
interface Outcome extends Sent {
  applied: number[];
  refused: number[];
  lines: string[];
  notices: string[];
  // The "written" of the reply: line k of `lines` belongs to the sent intent written[k].
  written?: number[];
  undone: boolean;
}
type RowStatus = "selected" | "left" | "applied" | "refused" | "undone";

/** The leave-out key of a change row, or of one item of a split checklist. */
const rowKey = (row: number, item?: number) => (item === undefined ? `${row}` : `${row}:${item}`);

/** The rows that one sent intent stands for, for the counts. */
const rowsOf = (from: SentFrom) => ("items" in from && from.items ? from.items.length : 1);

/**
 * The intents to send, in row order and then the answers, with the source of each.
 * A split checklist sends one intent with its kept items, or nothing.
 */
export function selectIntents(
  data: CommandResponse,
  left: ReadonlySet<string>,
  answers: Readonly<Record<number, Answer>>,
): Sent {
  const intents: CommandIntent[] = [];
  const from: SentFrom[] = [];
  data.intents.forEach((intent, row) => {
    if (splitsIntoItems(intent)) {
      const items = checklistItems(intent)
        .map((_, item) => item)
        .filter((item) => !left.has(rowKey(row, item)));
      const kept = keepChecklistItems(intent, items);
      if (!kept) return;
      intents.push(kept);
      from.push({ row, items });
      return;
    }
    if (left.has(rowKey(row))) return;
    intents.push(intent);
    from.push({ row });
  });
  data.questions.forEach((_, question) => {
    (answers[question]?.intents ?? []).forEach((intent, op) => {
      intents.push(intent);
      from.push({ question, op });
    });
  });
  return { intents, from };
}

/** The ids of the intents and of the question options that a row can name. */
function namedIds(data: CommandResponse): string[] {
  const ops = data.questions.flatMap((q) => (q.kind === "choice" ? q.options.flatMap((o) => o.ops) : []));
  return intentTargetIds([...data.intents, ...ops]);
}

/** True when a create of the preview names a calendar, so the rows need the calendar names. */
function needsCalendars(data: CommandResponse): boolean {
  const ops = [
    ...data.intents,
    ...data.questions.flatMap((q) => (q.kind === "choice" ? q.options.flatMap((o) => o.ops) : [])),
  ];
  return ops.some((op) => op.op === "create" && typeof op.calendarId === "string" && op.calendarId !== "");
}

/**
 * The preview of an Ask Reassign request. It calls the AI one time on mount,
 * and nothing saves until the user applies the changes that they keep.
 * `onChanged` runs after an apply or an undo writes, so the caller can read its list again.
 * `backSteps` is the count of views that Done closes to go back to Agenda; without it, Done pops to the root.
 */
export function AskPreview(props: {
  request: Omit<CommandPreviewBody, "apply">;
  history?: CommandTurn[];
  onChanged?: () => void;
  backSteps?: number;
  // Only a pushed preview sets a title. At the root of Ask Reassign, Raycast shows the command title.
  navigationTitle?: string;
}) {
  const { request, onChanged, navigationTitle, backSteps } = props;
  const history = props.history ?? [];
  const { pop } = useNavigation();
  const [names, setNames] = useState<ReadonlyMap<string, string>>(new Map());
  const [calendars, setCalendars] = useState<ReadonlyMap<string, string>>(new Map());
  const [left, setLeft] = useState<ReadonlySet<string>>(new Set());
  const [answers, setAnswers] = useState<Readonly<Record<number, Answer>>>({});
  // The sent list while an apply is in flight: the rows render from it, and the choices stay locked.
  const [sending, setSending] = useState<Sent | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  // Each preview call gets a new number, so the names of an older reply do not show.
  const generation = useRef(0);
  const busy = useRef(false);
  const finished = useRef(false);
  // The last apply can have saved. /command/apply has no idempotency key, so a retry writes again.
  const uncertain = useRef(false);
  // True while a preview call is in flight, so a second retry does not start one more AI call.
  const previewing = useRef(false);

  // No cache: each AI call costs budget. usePromise calls again only when the request changes, or on revalidate.
  // previewOrError turns each failure into an ApiError, so the error view shows it and the hook shows no toast.
  // A retry keeps the last reply until it settles, so a second 401 does not start the automatic sign-in again.
  const {
    data: result,
    isLoading: loading,
    revalidate,
  } = usePromise(previewOrError, [request], {
    onWillExecute: () => {
      previewing.current = true;
      generation.current++;
      setLeft(new Set());
      setAnswers({});
      setSending(null);
      setOutcome(null);
      finished.current = false;
    },
    onData: (data) => {
      previewing.current = false;
      if (data.ok) void loadNames(data.data, generation.current);
    },
  });

  function retry() {
    if (!previewing.current) void revalidate();
  }
  const preview = result?.ok ? result.data : null;
  const error = result && !result.ok ? result : null;

  // Best effort: a failed read keeps the fallback text of the row.
  async function loadNames(data: CommandResponse, call: number) {
    const known = new Map<string, string>();
    for (const question of data.questions)
      if (question.kind === "target") for (const c of question.candidates) known.set(c.id, c.label);
    setNames(new Map(known));
    const ids = namedIds(data)
      .filter((id) => !known.has(id))
      .slice(0, MAX_NAME_READS);
    const [reads, calendarList] = await Promise.all([
      Promise.all(
        ids.map((id) =>
          getEvent(id)
            .then((result) => {
              const name = result.ok ? result.data.event?.name : undefined;
              return typeof name === "string" && name ? ([id, name] as const) : null;
            })
            .catch(() => null),
        ),
      ),
      needsCalendars(data) ? listCalendars().catch(() => null) : null,
    ]);
    if (generation.current !== call) return;
    for (const read of reads) if (read) known.set(read[0], read[1]);
    if (ids.length) setNames(new Map(known));
    if (calendarList?.ok) setCalendars(new Map((calendarList.data.calendars ?? []).map((c) => [c.id, c.name])));
  }

  if (error && (needsSignIn(error.code) || error.code === "permission")) {
    return refusalView(error, retry);
  }
  if (error) {
    const { title, message } = breakdownMissing(request, error) ?? describeError(error);
    return (
      <List
        isLoading={loading}
        navigationTitle={navigationTitle}
        searchBarPlaceholder={loading ? "Wait for the new preview" : "Press Enter to try again"}
      >
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title={title}
          description={message ?? error.message}
          actions={
            // No action while the retry loads, so a second Enter does not start one more AI call.
            loading ? undefined : (
              <ActionPanel>
                <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={retry} />
              </ActionPanel>
            )
          }
        />
      </List>
    );
  }

  // A reply with no date keeps "", so fall back to the asked day and then to the device day.
  const day = preview?.date || request.date || todayISO();
  const today = todayISO();
  // The result and the in-flight rows read the snapshot, not the current selection.
  const locked = outcome ?? sending;

  async function apply() {
    if (busy.current || finished.current || !preview) return;
    const sent = selectIntents(preview, left, answers);
    const { intents } = sent;
    if (intents.length === 0) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Select a change first",
        message: "Include a change, or answer a question.",
      });
      return;
    }
    if (intents.length > MAX_APPLY_INTENTS) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Too many changes",
        message: `Apply ${MAX_APPLY_INTENTS} changes or less at a time. Leave some out.`,
      });
      return;
    }
    busy.current = true;
    try {
      if (uncertain.current) {
        const again = await confirmAlert({
          title: "Apply the changes again?",
          message: "Reassign may have saved the last changes. Check Agenda first.",
          primaryAction: { title: "Apply Again" },
        });
        if (!again) return;
      }
      setSending(sent);
      const toast = await showToast({ style: Toast.Style.Animated, title: "Applying changes…" });
      const result = await applyCommand({ date: preview.date || request.date || todayISO(), intents }).catch(
        (thrown: unknown): ApiError => ({
          ok: false,
          code: "network",
          message: thrown instanceof Error ? thrown.message : "The apply failed.",
        }),
      );
      if (!result.ok) {
        // Never retry by itself: the user checks Agenda, then decides.
        setSending(null);
        failToast(toast, result);
        if (mayHaveSaved(result)) {
          uncertain.current = true;
          toast.message = MAY_HAVE_SAVED_MESSAGE;
        }
        return;
      }
      finished.current = true;
      uncertain.current = false;
      const done = applyOutcome(intents, result.data);
      const count = done.applied.reduce((sum, index) => sum + rowsOf(sent.from[index] ?? { row: -1 }), 0);
      if (count === 0) {
        toast.style = Toast.Style.Failure;
        toast.title = "Reassign applied no change";
        toast.message = done.notices[0];
      } else {
        toast.style = Toast.Style.Success;
        toast.title = count === 1 ? "Applied 1 change" : `Applied ${count} changes`;
        toast.message = done.lines.join(" ") || done.notices[0];
      }
      if (result.data.undoToken) {
        applyUndoToast(toast, result.data.undoToken, {
          // The toast outlives this render, so update the state with a function.
          onUndone: () => {
            setOutcome((current) => (current ? { ...current, undone: true } : current));
            onChanged?.();
          },
        });
      }
      setOutcome({ ...sent, ...done, written: result.data.written, undone: false });
      setSending(null);
      if (done.applied.length > 0) onChanged?.();
    } finally {
      busy.current = false;
    }
  }

  // The handlers check the lock too, because an action of an older render can still run.
  function toggle(key: string) {
    if (locked || busy.current) return;
    setLeft((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function answer(question: number, label: string, intents: CommandIntent[]) {
    if (locked || busy.current) return;
    setAnswers((current) => ({ ...current, [question]: { label, intents } }));
  }

  function clearAnswer(question: number) {
    if (locked || busy.current) return;
    setAnswers((current) => {
      const next = { ...current };
      delete next[question];
      return next;
    });
  }

  function statusOf(match: (from: SentFrom) => boolean, fallback: RowStatus): RowStatus {
    if (!outcome) return fallback;
    const index = outcome.from.findIndex(match);
    if (index < 0) return fallback;
    if (!outcome.applied.includes(index)) return "refused";
    // Undo covers the event writes only. A saved "remember" line stays.
    return outcome.undone && !survivesUndo(outcome.intents[index]) ? "undone" : "applied";
  }

  const current = locked ?? (preview ? selectIntents(preview, left, answers) : { intents: [], from: [] });
  const count = current.from.reduce((sum, from) => sum + rowsOf(from), 0);

  function done() {
    if (backSteps === undefined) return void popToRoot();
    for (let i = 0; i < backSteps; i++) pop();
  }

  function followUpAction() {
    if (!preview || sending) return null;
    const target = request.breakdown?.eventId ?? "";
    const blockName = names.get(target) ?? [...names].find(([id]) => splitOccurrenceId(id)?.seriesId === target)?.[1];
    const input = request.input || `Break down ${blockName ? `“${blockName}”` : "the activity"}`;
    // The plan holds only the kept or sent changes. After an undo, only the lines with no undo stay true.
    const written = outcome
      ? outcome.undone
        ? linesAfterUndo(outcome.intents, outcome.written, outcome.lines)
        : outcome.lines
      : undefined;
    const turn = historyTurn(input, preview, { intents: current.intents, names, written });
    return (
      <Action.Push
        title="Ask a Follow-Up…"
        icon={Icon.SpeechBubble}
        target={
          <AskForm
            mode={request.mode === "braindump" ? "braindump" : "line"}
            date={request.date}
            history={trimHistory([...history, turn])}
            onChanged={onChanged}
            backSteps={backSteps === undefined ? undefined : backSteps + 2}
            navigationTitle="Ask a Follow-Up"
          />
        }
      />
    );
  }

  function actions(opts: { first?: ReactNode; last?: ReactNode; leave?: string } = {}) {
    const { first, last, leave } = opts;
    if (outcome) {
      return (
        <ActionPanel>
          <Action title="Done" icon={Icon.Check} onAction={done} />
          {followUpAction()}
          <Action.OpenInBrowser title="Open Day in Reassign" url={webDayUrl(day)} />
        </ActionPanel>
      );
    }
    return (
      <ActionPanel>
        {!sending && first}
        <Action
          title={count === 0 ? "Apply Changes" : count === 1 ? "Apply 1 Change" : `Apply ${count} Changes`}
          icon={Icon.Check}
          onAction={apply}
        />
        {leave !== undefined && !sending && (
          <Action
            title={left.has(leave) ? "Include" : "Leave out"}
            icon={left.has(leave) ? Icon.PlusCircle : Icon.MinusCircle}
            shortcut={crossShortcut({ modifiers: ["cmd"], key: "e" })}
            onAction={() => toggle(leave)}
          />
        )}
        {followUpAction()}
        <Action.OpenInBrowser title="Open Day in Reassign" url={webDayUrl(day)} />
        {!sending && last}
      </ActionPanel>
    );
  }

  function questionActions(question: CommandQuestion, index: number) {
    if (outcome || sending) return actions();
    const chosen = answers[index]?.label;
    const choices =
      question.kind === "target"
        ? question.candidates.map((c) => ({ label: c.label, intents: () => [answerTarget(question, c.id)] }))
        : question.options.map((o, option) => ({ label: o.label, intents: () => answerChoice(question, option) }));
    const section = (
      <ActionPanel.Section key="choices">
        {choices.map((choice, i) => (
          <Action
            key={i}
            title={`Choose “${choice.label}”`}
            icon={choice.label === chosen ? Icon.CheckCircle : Icon.Circle}
            onAction={() => answer(index, choice.label, choice.intents())}
          />
        ))}
        {chosen !== undefined && (
          <Action title="Clear Answer" icon={Icon.XMarkCircle} onAction={() => clearAnswer(index)} />
        )}
      </ActionPanel.Section>
    );
    // An open question puts its choices first, so Enter does not apply past it.
    return chosen === undefined ? actions({ first: section }) : actions({ last: section });
  }

  const dayAccessory = (summary: IntentSummary) =>
    summary.day ? [{ text: relativeDayLabel(summary.day, today) }] : [];

  function changeRow(key: string, summary: IntentSummary, status: RowStatus, leave?: string) {
    return (
      <List.Item
        key={key}
        icon={summaryIcon(summary.icon)}
        title={summary.title}
        subtitle={summary.subtitle}
        accessories={[...statusAccessories(status), ...dayAccessory(summary)]}
        actions={actions({ leave })}
      />
    );
  }

  const notices = outcome ? outcome.notices : (preview?.notices ?? []);
  const says = [
    ...(preview?.reply ? [{ text: preview.reply, reply: true }] : []),
    ...notices.map((text) => ({ text, reply: false })),
  ];

  return (
    // No filtering: a search that hides every row would show the EmptyView, and Apply must not act on hidden rows.
    <List
      isLoading={loading}
      navigationTitle={navigationTitle}
      filtering={false}
      searchBarPlaceholder="Review the changes from Reassign"
    >
      {!loading && preview && (
        <List.EmptyView
          icon={Icon.Stars}
          title="No changes to apply"
          description="Reassign found nothing to change. Ask a follow-up in other words."
          actions={
            <ActionPanel>
              {followUpAction()}
              <Action.OpenInBrowser title="Open Day in Reassign" url={webDayUrl(day)} />
            </ActionPanel>
          }
        />
      )}
      {says.length > 0 && (
        <List.Section title="Reassign says">
          {says.map((item, i) => (
            <List.Item
              key={`say-${i}`}
              icon={item.reply ? Icon.SpeechBubble : Icon.Info}
              title={item.text}
              actions={actions()}
            />
          ))}
        </List.Section>
      )}
      {preview && preview.questions.length > 0 && (
        <List.Section title="Questions">
          {preview.questions.flatMap((question, i) => {
            const chosen = answers[i];
            // Each op of the answer is its own row, so Applied or Refused shows for each op.
            const answerRows = (chosen?.intents ?? []).map((intent, op) =>
              changeRow(
                `answer-${i}-${op}`,
                summarizeIntent(intent, names, calendars),
                statusOf((from) => "question" in from && from.question === i && from.op === op, "selected"),
              ),
            );
            return [
              <List.Item
                key={`question-${i}`}
                icon={Icon.QuestionMarkCircle}
                title={question.question}
                subtitle={chosen !== undefined ? `Answered: ${chosen.label}` : undefined}
                actions={questionActions(question, i)}
              />,
              ...answerRows,
            ];
          })}
        </List.Section>
      )}
      {preview && preview.intents.length > 0 && (
        <List.Section title="Changes">
          {preview.intents.flatMap((intent, i) => {
            if (!splitsIntoItems(intent)) {
              const status = statusOf(
                (from) => "row" in from && from.row === i,
                left.has(rowKey(i)) ? "left" : "selected",
              );
              return [changeRow(`change-${i}`, summarizeIntent(intent, names, calendars), status, rowKey(i))];
            }
            // One row for each step, so the user can keep single steps.
            return checklistItems(intent).map((item, j) => {
              const status = statusOf(
                (from) => "row" in from && from.row === i && (from.items ?? []).includes(j),
                left.has(rowKey(i, j)) ? "left" : "selected",
              );
              return changeRow(`change-${i}-${j}`, summarizeChecklistItem(intent, item, names), status, rowKey(i, j));
            });
          })}
        </List.Section>
      )}
    </List>
  );
}

/** The preview call. A throw becomes an ApiError too, as for an apply, so the view shows each failure. */
function previewOrError(request: Omit<CommandPreviewBody, "apply">): Promise<ApiResult<CommandResponse>> {
  return previewCommand(request).catch((thrown: unknown): ApiError => ({
    ok: false,
    code: "network",
    message: thrown instanceof Error ? thrown.message : "The preview failed.",
  }));
}

/**
 * The text of a breakdown that the server cannot find. It matches the row id of the day, and
 * an edited day of a series has no public id that matches (reassign command-breakdown.ts).
 */
export function breakdownMissing(
  request: Omit<CommandPreviewBody, "apply">,
  error: ApiError,
): { title: string; message: string } | null {
  if (request.mode !== "breakdown" || error.code !== "not_found") return null;
  // The 404 can also come from a deleted block, so an edited day is only a possible cause.
  return request.breakdown?.scope === "occurrence"
    ? {
        title: "Break Down cannot find this activity",
        message: `${error.message} If this day of the series has changes of its own, break it down in Reassign.`,
      }
    : { title: "Break Down cannot find this activity", message: error.message };
}

/**
 * True when a failed apply can still have saved: the request left the device,
 * and no 4xx answer proves that the server refused it.
 */
function mayHaveSaved(error: ApiError): boolean {
  if (needsSignIn(error.code)) return false;
  if (error.code === "network" || error.status === undefined) return true;
  return error.status >= 500 || error.status < 300;
}

// A function, not a table: a test mock of @raycast/api can omit Icon members.
function summaryIcon(icon: IntentSummary["icon"]): Image.ImageLike {
  switch (icon) {
    case "add":
      return Icon.Plus;
    case "edit":
      return Icon.Pencil;
    case "move":
      return Icon.Clock;
    case "delete":
      return Icon.Trash;
    case "inbox":
      return Icon.Tray;
    case "note":
      return Icon.Document;
    default:
      return Icon.Dot;
  }
}

function statusAccessories(status: RowStatus): List.Item.Accessory[] {
  switch (status) {
    case "selected":
      return [{ icon: Icon.CheckCircle, tooltip: "Included" }];
    case "left":
      return [{ tag: "Left out" }, { icon: Icon.Circle, tooltip: "Left out" }];
    case "applied":
      return [
        { tag: { value: "Applied", color: Color.Green } },
        { icon: { source: Icon.CheckCircle, tintColor: Color.Green } },
      ];
    case "refused":
      return [
        { tag: { value: "Refused", color: Color.Red } },
        { icon: { source: Icon.XMarkCircle, tintColor: Color.Red } },
      ];
    case "undone":
      return [{ tag: "Undone" }, { icon: Icon.ArrowCounterClockwise, tooltip: "Undone" }];
  }
}
