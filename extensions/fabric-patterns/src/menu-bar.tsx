import {
  Clipboard,
  Color,
  confirmAlert,
  environment,
  getPreferenceValues,
  Icon,
  Keyboard,
  launchCommand,
  LaunchType,
  MenuBarExtra,
  open,
  openExtensionPreferences,
  showHUD,
} from "@raycast/api";
import { useEffect, useState } from "react";
import {
  canCopyError,
  canRunAgain,
  deleteRun,
  type RunRecord,
  recentRuns,
  runningRuns,
  STATUS_LABEL,
  type StopOutcome,
  stopRun,
} from "../lib/background";
import { ranWhere, runTitle, timeOnly } from "../lib/history";
import { OUTPUT_LABEL } from "../lib/output";
import { RUNS_DIR } from "./background";
import { deleteAlert, STOP_TITLE, stopAlert } from "./run-actions";
import { answerHead, answerOf } from "./run-answer";
import { STATUS_LOOK } from "./run-look";
import type { RunsContext } from "./background-runs";
import { errorText, shortTime } from "./deliver";

/** Recent Runs Shown: how many finished runs Recent lists (ISC-132); 5 when unset or unreadable. */
function recentCount(raw: string | undefined): number {
  const n = Number(raw);
  return n === 10 || n === 20 ? n : 5;
}

/** "3 min", "1 h 5 min": how long a run has been going. */
function elapsed(startedAt: string, now = Date.now()): string {
  const mins = Math.max(0, Math.floor((now - Date.parse(startedAt)) / 60_000));
  return mins < 60 ? `${mins} min` : `${Math.floor(mins / 60)} h ${mins % 60} min`;
}

/**
 * Makes every title unique by numbering repeats "n of N", so no two items at one level look alike
 * (Raycast runs the wrong onAction for identical items). Same order as given.
 */
export function distinct(titles: string[]): string[] {
  const seen = new Map<string, number>();
  return titles.map((t) => {
    const total = titles.filter((x) => x === t).length;
    if (total === 1) return t;
    const n = (seen.get(t) ?? 0) + 1;
    seen.set(t, n);
    return `${t} (${n} of ${total})`;
  });
}

/** The menu's own items, below the runs. */
const HISTORY = "Fabric History";
const RUN_PATTERN = "Run Fabric Pattern";

/** What History shows in a run's detail, which a menu can only put in a tooltip (ISC-137.2). */
const runTooltip = (r: RunRecord) =>
  [STATUS_LABEL[r.status], r.pattern, r.model, ranWhere(r), r.inputLabel, shortTime(r.startedAt)]
    .filter(Boolean)
    .join(" · ");

/** Raycast cuts a HUD off at about 58 characters (seen live 2026-12-21). */
const HUD_MAX = 58;

/**
 * Runs a menu item's action; a failure says what didn't happen, and why when that fits. Always a HUD: a menu-bar
 * command has no window for a toast, and Raycast's review rules refuse one there (ISC-151).
 */
async function attempt(failTitle: string, action: () => Promise<unknown>) {
  try {
    await action();
  } catch (err) {
    const full = `${failTitle}: ${errorText(err)}`;
    await showHUD(full.length <= HUD_MAX ? full : failTitle);
  }
}

/** Opens one of the extension's commands; `context` selects a run in Fabric History. */
async function openCommand(name: string, title: string, context?: RunsContext) {
  try {
    await launchCommand({ name, type: LaunchType.UserInitiated, ...(context ? { context } : {}) });
  } catch {
    // launchCommand refuses when the command is turned off, so say how to fix that.
    await showHUD(`Turn on ${title} in Raycast Settings`);
  }
}
const openRuns = (context?: RunsContext) => openCommand("background-runs", HISTORY, context);

const copy = (failTitle: string, text: () => string) =>
  attempt(failTitle, async () => {
    await Clipboard.copy(text());
    await showHUD("Copied to clipboard");
  });

/**
 * The menu, unless Show Fabric Patterns in Menu Bar is off (ISC-144). Only an explicit false hides it: Raycast can
 * leave a newly added preference out until it restarts (ISC-132.1).
 */
export default function Command() {
  return getPreferenceValues<Preferences>().showInMenuBar === false ? <Hidden /> : <RunsMenu />;
}

/** Draws nothing, which takes the icon out of the menu bar; opened by hand, it says why nothing appeared. */
export function Hidden() {
  useEffect(() => {
    // Short on purpose (HUD_MAX).
    if (environment.launchType === LaunchType.UserInitiated)
      void showHUD("Menu bar item is off in Fabric Patterns settings");
  }, []);
  return null;
}

/**
 * Fabric Runs (ISC-123, ISC-130): in the menu bar even when idle. Running runs first, titled with their count;
 * then the newest finished runs. Each run is a submenu that offers what its Fabric History row does, in the same
 * words. Drawing it only reads the run records: it never starts fabric and never prunes (Fabric History does).
 */
export function RunsMenu() {
  // A run stopped or deleted here leaves the menu at once, not at the next tick.
  const [, setChanges] = useState(0);
  const refresh = () => setChanges((n) => n + 1);
  const running = runningRuns(RUNS_DIR);
  const { recentCount: count, recentKind } = getPreferenceValues<Preferences>();
  const recent = recentRuns(
    RUNS_DIR,
    recentCount(count),
    undefined,
    recentKind === "background" ? "background" : "all",
    new Set(running.map((r) => r.id)),
  );
  const heads = recent.map(answerHead);
  // Titled as History titles its rows (ISC-137.2).
  const labels = recent.map((r, i) => runTitle(r, heads[i]));
  // Numbered across the whole menu, since every section sits at one level (ISC-138). What follows a run's title
  // below keeps it apart from the menu's own items.
  const titles = distinct([...running.map((r) => r.pattern), ...labels]);
  const runTitles = titles.slice(0, running.length);
  const recentTitles = titles.slice(running.length);
  return (
    <MenuBarExtra
      // Idle: the extension's own mark, tinted like the menu bar's text (ISC-134.1); a clock read as a timer.
      icon={running.length ? Icon.CircleProgress : { source: "command-icon.png", tintColor: Color.PrimaryText }}
      title={running.length ? String(running.length) : undefined}
      tooltip={running.length ? "Fabric runs in the background" : "Fabric Runs"}
    >
      {running.length > 0 && (
        <MenuBarExtra.Section title="Running">
          {running.map((r, i) => runMenu(r, `${runTitles[i]} · ${r.inputLabel} · ${elapsed(r.startedAt)}`))}
        </MenuBarExtra.Section>
      )}
      {recent.length > 0 && (
        <MenuBarExtra.Section title="Recent">
          {/* A submenu has no subtitle, so the time its History row ends with follows the title (ISC-139.2). */}
          {recent.map((r, i) => runMenu(r, `${recentTitles[i]} · ${timeOnly(r.startedAt)}`, !!heads[i]))}
        </MenuBarExtra.Section>
      )}
      <MenuBarExtra.Section>
        <MenuBarExtra.Item title={HISTORY} icon={Icon.List} onAction={() => openRuns()} />
        <MenuBarExtra.Item
          title={RUN_PATTERN}
          icon={Icon.Play}
          shortcut={Keyboard.Shortcut.Common.New}
          onAction={() => openCommand("search", RUN_PATTERN)}
        />
        <MenuBarExtra.Item
          title="Open Extension Preferences"
          icon={Icon.Gear}
          onAction={() => attempt("Couldn't open the preferences", openExtensionPreferences)}
        />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );

  async function confirmStop(r: RunRecord) {
    const ok = await confirmAlert(stopAlert(r));
    if (ok) await stop(r);
  }

  async function stop(r: RunRecord) {
    await showHUD("Stopping…");
    // As in History, a throw reads as refused.
    const outcome = await stopRun(RUNS_DIR, r.id).catch((): StopOutcome => "refused");
    refresh();
    await showHUD(STOP_TITLE[outcome]);
  }

  async function confirmDelete(r: RunRecord) {
    const ok = await confirmAlert(deleteAlert(r));
    if (!ok) return;
    const deleted = deleteRun(RUNS_DIR, r.id);
    refresh();
    if (!deleted) throw new Error("it may still be running");
    await showHUD("Run deleted");
  }

  /** One run, led by its History row's icon, with that row's actions in that row's order. An empty answer has nothing to copy. */
  function runMenu(r: RunRecord, title: string, hasAnswer = false) {
    const { icon, color } = STATUS_LOOK[r.status];
    const { output } = r;
    return (
      <MenuBarExtra.Submenu key={r.id} title={title} icon={{ source: icon, tintColor: color }}>
        {hasAnswer && (
          <>
            <MenuBarExtra.Item
              title={OUTPUT_LABEL.clipboard}
              icon={Icon.CopyClipboard}
              onAction={() => copy("Couldn't copy the answer", () => answerOf(r))}
            />
            {/* A menu bar click leaves the app you are in at the front, so that is where this lands. */}
            <MenuBarExtra.Item
              title={OUTPUT_LABEL.paste}
              icon={Icon.Clipboard}
              onAction={() => attempt("Couldn't paste the answer", async () => Clipboard.paste(answerOf(r)))}
            />
          </>
        )}
        {/* The run form is a Raycast window, so Fabric History opens and shows it. */}
        {canRunAgain(r) && (
          <MenuBarExtra.Item
            title="Run Again…"
            icon={Icon.ArrowClockwise}
            onAction={() => openRuns({ select: r.id, again: Date.now() })}
          />
        )}
        {output && (
          <MenuBarExtra.Item
            title="Open Answer File"
            icon={Icon.Document}
            onAction={() => attempt("Couldn't open the answer file", () => open(output))}
          />
        )}
        {canCopyError(r) && (
          <MenuBarExtra.Item
            title="Copy Error Output"
            icon={Icon.CopyClipboard}
            onAction={() => copy("Couldn't copy the error output", () => r.stderr)}
          />
        )}
        <MenuBarExtra.Item
          title="Open in Fabric History"
          icon={Icon.List}
          tooltip={runTooltip(r)}
          onAction={() => openRuns({ select: r.id })}
        />
        <MenuBarExtra.Section>
          {r.status === "running" ? (
            <MenuBarExtra.Item
              title="Stop Run…"
              icon={Icon.Stop}
              onAction={() => attempt("Couldn't stop the run", () => confirmStop(r))}
            />
          ) : (
            <MenuBarExtra.Item
              title="Delete Run…"
              icon={Icon.Trash}
              onAction={() => attempt("Couldn't delete it", () => confirmDelete(r))}
            />
          )}
        </MenuBarExtra.Section>
      </MenuBarExtra.Submenu>
    );
  }
}
