import {
  Action,
  ActionPanel,
  Alert,
  confirmAlert,
  Icon,
  Keyboard,
  type LaunchProps,
  List,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { useEffect, useRef, useState } from "react";
import { itemId } from "../lib/actions";
import {
  canCopyError,
  canRunAgain,
  clearFinished,
  deleteRun,
  listRuns,
  LOST_NOTE,
  readRun,
  type RunRecord,
  STATUS_LABEL,
  type StopOutcome,
  stopRun,
} from "../lib/background";
import { answerPath, dayHeading, isForeground, runKeywords, runTitle, timeOnly, whereRan } from "../lib/history";
import { type App, resolveInput } from "../lib/input";
import { keepListNumbers } from "../lib/list-numbers";
import { readText } from "../lib/loaders";
import { tokensText } from "../lib/metadata";
import { classifyFailure, stateFor } from "../lib/states";
import { RUNS_DIR } from "./background";
import { ConfigureRun, recheckInstalledChain } from "./configure";
import { deliverAnswer, PASTE_KEEP_OPEN, shortTime, shownPath, shownText } from "./deliver";
import { STOPPING } from "./result";
import { countRun, modelPinFor, prefs, usageStore } from "./storage";
import { raycastReaders } from "./input-source";
import { deleteAlert, STOP_TITLE, stopAlert, stopFailed } from "./run-actions";
import { RUN_AGAIN_SHORTCUT, STATUS_LOOK } from "./run-look";

/** The detail pane's markdown. A lost run never exited, so it has no code and no failure to classify. */
function detailBody(r: RunRecord, answer: string | undefined, md: (a: string) => string): string {
  // A saved answer can go missing; a run with no saved file simply gave nothing (ISC-140.1).
  if (r.status === "done")
    return answer !== undefined
      ? md(answer)
      : r.output
        ? "_The saved answer file is gone._"
        : "_This run gave no answer._";
  if (r.status === "running") return "_Still running. A notification says when it's done._";
  if (r.status === "stopped") return "## Stopped\n\nYou stopped this run. Nothing was saved.";
  const printed = shownText(r.stderr.trim());
  if (r.lost) return `## Lost\n\n${LOST_NOTE}${printed ? `\n\n\`\`\`\n${printed}\n\`\`\`` : ""}`;
  const st = stateFor(classifyFailure(r.stderr), { fabricPath: prefs().fabricPath });
  return `## ${st.title} (exit ${r.code})\n\n${shownText(st.description ?? "")}\n\n\`\`\`\n${printed || "No error output."}\n\`\`\``;
}

/** Fabric History's search-bar filter (ISC-133): every run, or only where it ran; the words match the Ran row (ISC-134). */
type RunKind = "all" | "background" | "foreground";
const RUN_KINDS: { title: string; value: RunKind }[] = [
  { title: "All Runs", value: "all" },
  { title: "In the Background", value: "background" },
  { title: "In Raycast", value: "foreground" },
];
const EMPTY_TITLE: Record<RunKind, string> = {
  all: "No runs yet",
  background: "No runs in the background",
  foreground: "No runs in Raycast",
};
const matchesKind = (r: RunRecord, kind: RunKind) => kind === "all" || (kind === "foreground") === isForeground(r);

/** What the list shows per run; when it is unchanged a poll skips the re-render. */
const signature = (runs: RunRecord[]) => runs.map((r) => `${r.id}:${r.status}:${r.output ?? ""}`).join("|");

/** stopRun can wait a while for the group to end, so a spinner shows meanwhile; its outcome replaces it. */
export async function stopFeedback(pending: Promise<StopOutcome>): Promise<StopOutcome> {
  await showToast(STOPPING);
  // A throw can't leave the spinner up: it reads as refused, like any Stop that couldn't be checked.
  const outcome = await pending.catch((): StopOutcome => "refused");
  await showToast({
    style: stopFailed(outcome) ? Toast.Style.Failure : Toast.Style.Success,
    title: STOP_TITLE[outcome],
  });
  return outcome;
}

/**
 * From Fabric Runs in the menu bar: the run to select. `again` also opens it in the run form; it holds the
 * time of the click, so a second click on the same run counts while History is still open.
 */
export type RunsContext = { select: string; again?: number };

export default function Command(props: LaunchProps<{ launchContext: RunsContext }> = {} as never) {
  const [runs, setRuns] = useState<RunRecord[]>();
  const [target, setTarget] = useState<App>();
  /** The search-bar filter (ISC-133); Raycast restores the last choice through storeValue. */
  const [kind, setKind] = useState<RunKind>("all");
  const { push } = useNavigation();
  const seen = useRef<string | undefined>(undefined);
  // A finished run's answer never changes, so it is found and read once per run.
  const answers = useRef(new Map<string, string | undefined>());
  const answerOf = (r: RunRecord) => {
    if (!answers.current.has(r.id)) {
      const path = answerPath(RUNS_DIR, r);
      answers.current.set(r.id, path ? readText(path) : undefined);
    }
    return answers.current.get(r.id);
  };
  // Its markdown never changes either, so the list-number fix runs once per run, not on every re-render.
  const shownMd = useRef(new Map<string, string>());
  const shownOf = (id: string) => (a: string) => {
    if (!shownMd.current.has(id)) shownMd.current.set(id, keepListNumbers(a));
    return shownMd.current.get(id) as string;
  };
  const opened = props.launchContext?.select;
  const refresh = () => {
    const next = listRuns(RUNS_DIR);
    const sig = signature(next);
    if (sig === seen.current) return;
    seen.current = sig;
    setRuns(next);
  };

  useEffect(() => {
    // The app behind Raycast at launch is where Paste goes.
    raycastReaders
      .frontmostApp()
      .then(setTarget)
      .catch(() => undefined);
    refresh();
    const t = setInterval(refresh, 2000);
    return () => clearInterval(t);
  }, []);

  const again = props.launchContext?.again;
  useEffect(() => {
    if (!again || !opened) return;
    const r = readRun(RUNS_DIR, opened);
    if (r) void runAgain(r);
    else void showToast({ style: Toast.Style.Failure, title: "Couldn't run it again", message: "That run is gone." });
  }, [again]);

  /**
   * Opens the run form as this run was set up, for ↵ or a change first. A record never holds the input, so
   * the form reads the selection or clipboard, as Configure Run does.
   */
  async function runAgain(r: RunRecord) {
    const { settings } = r;
    if (!settings) return;
    const { pattern, chain: path, session } = settings;
    const chain = path ? await recheckInstalledChain(path) : undefined;
    if (path && !chain) return;
    const [resolved, pinned] = await Promise.all([
      resolveInput(raycastReaders),
      pattern ? modelPinFor(pattern) : undefined,
    ]);
    push(
      <ConfigureRun
        pattern={pattern}
        workflow={path && chain ? { name: r.pattern, path, steps: chain.steps } : undefined}
        session={session}
        pinned={pinned}
        past={r}
        resolved={resolved}
        onRun={() => {
          if (pattern || path)
            void countRun(usageStore(), itemId(path ? "workflow" : "pattern", r.pattern), () => undefined);
        }}
      />,
    );
  }

  async function confirmStop(r: RunRecord) {
    const ok = await confirmAlert(stopAlert(r));
    if (ok) await stop(r);
  }

  async function stop(r: RunRecord) {
    await stopFeedback(stopRun(RUNS_DIR, r.id));
    refresh();
  }

  async function confirmDelete(r: RunRecord) {
    const ok = await confirmAlert(deleteAlert(r));
    if (!ok) return;
    if (deleteRun(RUNS_DIR, r.id)) await showToast({ style: Toast.Style.Success, title: "Run deleted" });
    else
      await showToast({ style: Toast.Style.Failure, title: "Couldn't delete it", message: "It may still be running." });
    refresh();
  }

  // Like Delete Run, it can't be undone, so it asks first and says what stays (ISC-134.2).
  async function confirmClear() {
    const ok = await confirmAlert({
      title: "Clear Fabric History?",
      message: "Every finished run and its answer go. Running runs stay, and so do answers saved to your Save Folder.",
      primaryAction: { title: "Clear History", style: Alert.ActionStyle.Destructive },
    });
    if (!ok) return;
    const n = clearFinished(RUNS_DIR);
    await showToast({ style: Toast.Style.Success, title: n === 1 ? "1 run deleted" : `${n} runs deleted` });
    refresh();
  }

  // A run opened from the menu stays listed whatever the filter, so the click never lands on nothing (ISC-133.1).
  const shown = runs?.filter((r) => r.id === opened || matchesKind(r, kind));
  return (
    <List
      isLoading={!runs}
      isShowingDetail={!!shown?.length}
      searchBarPlaceholder="Search Fabric History…"
      selectedItemId={opened}
      searchBarAccessory={
        <List.Dropdown tooltip="Show" storeValue onChange={(v) => setKind(v as RunKind)}>
          {RUN_KINDS.map((k) => (
            <List.Dropdown.Item key={k.value} title={k.title} value={k.value} />
          ))}
        </List.Dropdown>
      }
    >
      <List.EmptyView
        icon={Icon.Clock}
        title={EMPTY_TITLE[kind]}
        description="Each run that finishes shows up here for 7 days, whether you watch it in Raycast or it runs in the background."
      />
      {byDay(shown ?? []).map(([day, dayRuns]) => (
        <List.Section key={day} title={day}>
          {dayRuns.map((r) => row(r))}
        </List.Section>
      ))}
    </List>
  );

  function row(r: RunRecord) {
    const answer = r.status === "done" ? answerOf(r) : undefined;
    return (
      <List.Item
        key={r.id}
        id={r.id}
        // The answer's first words name the row, so runs of one pattern tell apart; the pattern is in the
        // detail panel, since beside it the row clipped both to "He also…" and "humani…" (ISC-136.2).
        title={runTitle(r, answer)}
        icon={{ source: STATUS_LOOK[r.status].icon, tintColor: STATUS_LOOK[r.status].color }}
        // The lead and its 24-hour start time, nothing else, so the lead has the room (ISC-139).
        accessories={[{ text: timeOnly(r.startedAt), tooltip: shortTime(r.startedAt) }]}
        keywords={[r.pattern, ...runKeywords(r, answer)]}
        detail={
          <List.Item.Detail
            markdown={detailBody(r, answer, shownOf(r.id))}
            metadata={
              <List.Item.Detail.Metadata>
                {/* A tag, not a plain label: Raycast clipped the short "Stopped" text to "Sto…ed". */}
                <List.Item.Detail.Metadata.TagList title="Status">
                  <List.Item.Detail.Metadata.TagList.Item
                    text={STATUS_LABEL[r.status]}
                    color={STATUS_LOOK[r.status].color}
                  />
                </List.Item.Detail.Metadata.TagList>
                <List.Item.Detail.Metadata.Label title="Pattern" text={r.pattern} />
                {r.model && <List.Item.Detail.Metadata.Label title="Model" text={r.model} />}
                <List.Item.Detail.Metadata.Label title="Input" text={r.inputLabel} />
                <List.Item.Detail.Metadata.Label title="Ran" text={whereRan(r)} />
                <List.Item.Detail.Metadata.Label title="Started" text={shortTime(r.startedAt)} />
                {r.output && <List.Item.Detail.Metadata.Label title="Saved to" text={shownPath(r.output)} />}
                {r.tokens && <List.Item.Detail.Metadata.Label title="Tokens" text={tokensText(r.tokens)} />}
              </List.Item.Detail.Metadata>
            }
          />
        }
        actions={
          <ActionPanel>
            {r.status === "running" && (
              <Action
                title="Stop Run"
                icon={Icon.Stop}
                style={Action.Style.Destructive}
                onAction={() => confirmStop(r)}
              />
            )}
            {answer && (
              <>
                <Action.CopyToClipboard title="Copy to Clipboard" content={answer} />
                <Action
                  title="Paste into Current App"
                  icon={Icon.Clipboard}
                  onAction={() => deliverAnswer(answer, "paste", { target })}
                />
                <Action
                  title={PASTE_KEEP_OPEN.title}
                  icon={Icon.Clipboard}
                  shortcut={PASTE_KEEP_OPEN.shortcut}
                  onAction={() => deliverAnswer(answer, "paste", { target, keepOpen: true })}
                />
              </>
            )}
            {/* First on a failed or stopped run, so ↵ there tries it again. */}
            {canRunAgain(r) && (
              <Action
                title="Run Again…"
                icon={Icon.ArrowClockwise}
                shortcut={RUN_AGAIN_SHORTCUT}
                onAction={() => runAgain(r)}
              />
            )}
            {/* An answer is for reading, so it opens in the .md app (a previewer), not Open in Editor's text editor. */}
            {r.output && (
              <Action.Open title="Open Answer File" target={r.output} shortcut={Keyboard.Shortcut.Common.Open} />
            )}
            {r.output && <Action.ShowInFinder path={r.output} />}
            {canCopyError(r) && <Action.CopyToClipboard title="Copy Error Output" content={r.stderr} />}
            <ActionPanel.Section>
              {r.status !== "running" && (
                <Action
                  title="Delete Run"
                  icon={Icon.Trash}
                  style={Action.Style.Destructive}
                  shortcut={Keyboard.Shortcut.Common.Remove}
                  onAction={() => confirmDelete(r)}
                />
              )}
              <Action
                title="Clear History"
                icon={Icon.Trash}
                style={Action.Style.Destructive}
                shortcut={Keyboard.Shortcut.Common.RemoveAll}
                onAction={confirmClear}
              />
            </ActionPanel.Section>
          </ActionPanel>
        }
      />
    );
  }
}

/** Runs grouped under their day heading, in the order given (newest first). */
function byDay(runs: RunRecord[]): [string, RunRecord[]][] {
  const groups = new Map<string, RunRecord[]>();
  for (const r of runs) {
    const day = dayHeading(r.startedAt);
    groups.set(day, [...(groups.get(day) ?? []), r]);
  }
  return [...groups];
}
