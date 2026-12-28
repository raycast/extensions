import { Action, ActionPanel, Clipboard, Icon, launchCommand, LaunchType, open, showHUD, Widget } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useEffect, useState } from "react";
import { canCopyError, recentRuns, type RunRecord, runningRuns, STATUS_LABEL } from "../../lib/background";
import { dayHeading, runTitle, timeOnly } from "../../lib/history";
import { RUNS_DIR } from "../background";
import type { RunsContext } from "../background-runs";
import { errorText, shortTime } from "../deliver";
import { answerHead, answerOf } from "../run-answer";
import { STATUS_LOOK } from "../run-look";

/** Raycast draws at most 12 items on a card. */
const MAX_ITEMS = 12;
const POLL_MS = 5000;

interface Row {
  run: RunRecord;
  title: string;
  when: string;
  hasAnswer: boolean;
}

/** The time for today's runs, else the day: a card has no day headings, so a bare time would read as today's (ISC-154.1). */
function whenLabel(iso: string): string {
  const day = dayHeading(iso);
  return day === "Today" ? timeOnly(iso) : day;
}

/** Running runs first, then the newest finished ones, as the Fabric Runs menu orders them. Only reads the records. */
function readRows(): Row[] {
  const running = runningRuns(RUNS_DIR);
  const recent = recentRuns(RUNS_DIR, MAX_ITEMS, undefined, "all", new Set(running.map((r) => r.id)));
  return [...running, ...recent].slice(0, MAX_ITEMS).map((run) => {
    const head = answerHead(run);
    return { run, title: runTitle(run, head), when: whenLabel(run.startedAt), hasAnswer: !!head };
  });
}

/** Runs an action; a failure says what didn't happen. Toasts are allowed here because only actions call it. */
async function attempt(title: string, action: () => Promise<unknown>) {
  try {
    await action();
  } catch (err) {
    await showFailureToast(err, { title, message: errorText(err) });
  }
}

const copy = (failTitle: string, text: () => string) =>
  attempt(failTitle, async () => {
    await Clipboard.copy(text());
    await showHUD("Copied to clipboard");
  });

/** Opens one of the extension's commands; `context` selects a run in Fabric History. */
async function openCommand(name: string, title: string, context?: RunsContext) {
  try {
    await launchCommand({ name, type: LaunchType.UserInitiated, ...(context ? { context } : {}) });
  } catch (err) {
    await showFailureToast(err, { title: `Couldn't open ${title}`, message: "Turn it on in Raycast Settings." });
  }
}

/** The runs in Root Search (ISC-154): what the menu bar shows, for people who keep that off. */
export default function FabricRuns() {
  const [rows, setRows] = useState(readRows);
  useEffect(() => {
    const t = setInterval(() => {
      const next = readRows();
      setRows((now) => (JSON.stringify(now) === JSON.stringify(next) ? now : next));
    }, POLL_MS);
    return () => clearInterval(t);
  }, []);
  return (
    <Widget.List
      // The records are read as the card is drawn, so there is nothing to wait for.
      isLoading={false}
      layout="rows"
      actions={
        <ActionPanel>
          <Action
            title="Run Fabric Pattern"
            icon={Icon.Play}
            onAction={() => openCommand("search", "Run Fabric Pattern")}
          />
          <Action
            title="Fabric History"
            icon={Icon.List}
            onAction={() => openCommand("background-runs", "Fabric History")}
          />
        </ActionPanel>
      }
    >
      <Widget.EmptyState title="No runs yet" subtitle="Run a fabric pattern and its answer shows here" />
      {rows.map(({ run: r, title, when, hasAnswer }) => {
        const { icon, color } = STATUS_LOOK[r.status];
        const { output } = r;
        return (
          <Widget.List.Item
            key={r.id}
            id={r.id}
            title={title}
            // The pattern, unless it is already the title.
            subtitle={title === r.pattern ? undefined : r.pattern}
            icon={{ value: { source: icon, tintColor: color }, tooltip: STATUS_LABEL[r.status] }}
            accessories={[{ text: when, tooltip: shortTime(r.startedAt) }]}
            // With several rows Raycast runs only a row's first action (click or ⌘1…); ⌘K lists the rest
            // only while one row shows (seen live, 2026-12-25).
            actions={
              <ActionPanel>
                {hasAnswer && (
                  <Action
                    title="Copy to Clipboard"
                    icon={Icon.CopyClipboard}
                    onAction={() => copy("Couldn't copy the answer", () => answerOf(r))}
                  />
                )}
                <Action
                  title="Open in Fabric History"
                  icon={Icon.List}
                  onAction={() => openCommand("background-runs", "Fabric History", { select: r.id })}
                />
                {output && (
                  <Action
                    title="Open Answer File"
                    icon={Icon.Document}
                    onAction={() => attempt("Couldn't open the answer file", () => open(output))}
                  />
                )}
                {canCopyError(r) && (
                  <Action
                    title="Copy Error Output"
                    icon={Icon.CopyClipboard}
                    onAction={() => copy("Couldn't copy the error output", () => r.stderr)}
                  />
                )}
              </ActionPanel>
            }
          />
        );
      })}
    </Widget.List>
  );
}
