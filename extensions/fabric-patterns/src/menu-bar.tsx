import { Color, getPreferenceValues, Icon, launchCommand, LaunchType, MenuBarExtra } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { type RunRecord, recentRuns, runningRuns, STATUS_LABEL } from "../lib/background";
import { answerPath, ranWhere, runTitle, timeOnly } from "../lib/history";
import { readHead } from "../lib/loaders";
import { RUNS_DIR } from "./background";
import { STATUS_LOOK } from "./run-look";
import type { RunsContext } from "./background-runs";
import { shortTime } from "./deliver";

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

/** A Recent item's title, as History titles its row (ISC-137.2). Only the answer's head is read: the tick runs every minute. */
function recentLabel(r: RunRecord): string {
  const path = r.status === "done" ? answerPath(RUNS_DIR, r) : undefined;
  return runTitle(r, path ? readHead(path) : undefined);
}

/** What History shows in a run's detail, which a menu item can only put in its tooltip (ISC-137.2). */
const recentTooltip = (r: RunRecord) =>
  [STATUS_LABEL[r.status], r.pattern, r.model, ranWhere(r), r.inputLabel, shortTime(r.startedAt)]
    .filter(Boolean)
    .join(" · ");

/** Opens Fabric History; `context` selects a run, or asks to stop one (it confirms there, ISC-37). */
async function openRuns(context?: RunsContext) {
  try {
    await launchCommand({ name: "background-runs", type: LaunchType.UserInitiated, ...(context ? { context } : {}) });
  } catch (err) {
    // Raycast draws a menu-bar command's toast as a "!" on the icon, which shows this when clicked
    // (seen live 2026-12-03, ISC-128.2).
    await showFailureToast(err, {
      title: "Couldn't open Fabric History",
      message: "Enable it in Raycast Settings › Extensions › Fabric Patterns.",
    });
  }
}

/**
 * Fabric Runs (ISC-123, ISC-130): always in the menu bar. Running runs first, titled with their count;
 * then the newest finished runs. Reads the run records only; it never starts fabric, never copies
 * anything, and never prunes (Fabric History does).
 */
export default function Command() {
  const running = runningRuns(RUNS_DIR);
  const { recentCount: count, recentKind } = getPreferenceValues<Preferences>();
  const recent = recentRuns(
    RUNS_DIR,
    recentCount(count),
    undefined,
    recentKind === "background" ? "background" : "all",
    new Set(running.map((r) => r.id)),
  );
  const labels = recent.map(recentLabel);
  // Numbered across the whole menu, since every section sits at one level (ISC-138); "Fabric History" is
  // in the list so no run takes its title, and the Stop titles follow from the numbered run titles.
  const titles = distinct([...running.map((r) => r.pattern), ...labels, "Fabric History"]);
  const runTitles = titles.slice(0, running.length);
  const recentTitles = titles.slice(running.length, running.length + recent.length);
  return (
    <MenuBarExtra
      // Idle: the extension's own mark, tinted like the menu bar's text (ISC-134.1); a clock read as a timer.
      icon={running.length ? Icon.CircleProgress : { source: "command-icon.png", tintColor: Color.PrimaryText }}
      title={running.length ? String(running.length) : undefined}
      tooltip={running.length ? "Fabric runs in the background" : "Fabric Runs"}
    >
      {running.length > 0 && (
        <MenuBarExtra.Section title="Running">
          {running.map((r, i) => (
            <MenuBarExtra.Item
              key={r.id}
              title={runTitles[i]}
              subtitle={`${r.inputLabel} · ${elapsed(r.startedAt)}`}
              onAction={() => openRuns({ select: r.id })}
            />
          ))}
        </MenuBarExtra.Section>
      )}
      {running.length > 0 && (
        <MenuBarExtra.Section>
          {running.map((r, i) => (
            <MenuBarExtra.Item
              key={`stop-${r.id}`}
              title={`Stop ${runTitles[i]}…`}
              icon={Icon.Stop}
              onAction={() => openRuns({ askStop: r.id, asked: Date.now() })}
            />
          ))}
        </MenuBarExtra.Section>
      )}
      {recent.length > 0 && (
        <MenuBarExtra.Section title="Recent">
          {recent.map((r, i) => (
            <MenuBarExtra.Item
              key={`recent-${r.id}`}
              // Led by the icon and title its History row has; the rest of the row is in the tooltip (ISC-137).
              title={recentTitles[i]}
              subtitle={timeOnly(r.startedAt)}
              tooltip={recentTooltip(r)}
              icon={{ source: STATUS_LOOK[r.status].icon, tintColor: STATUS_LOOK[r.status].color }}
              onAction={() => openRuns({ select: r.id })}
            />
          ))}
        </MenuBarExtra.Section>
      )}
      <MenuBarExtra.Section>
        <MenuBarExtra.Item title="Fabric History" icon={Icon.List} onAction={() => openRuns()} />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
