import { Color, Icon, type Image, LaunchType, LocalStorage, MenuBarExtra, launchCommand, showHUD } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { runsNeedingAttention } from "@/lib/attention";
import {
  STATUS_LABEL,
  formatShortDuration,
  formatTokens,
  oneLine,
  projectName,
  runDuration,
  runTokens,
  statusIcon,
} from "@/lib/format";
import { editorName, notify, openInEditor } from "@/lib/handoff";
import { isWindows } from "@/lib/platform";
import { getSettings } from "@/lib/preferences";
import { autoContinue } from "@/lib/runs/auto-continue";
import { listRuns } from "@/lib/runs/store";
import type { RunView } from "@/lib/runs/types";

const NOTIFIED_KEY = "notified-runs";
const RECENT_LIMIT = 8;

/** Sends one macOS notification per run that reached a final state since the last refresh. */
async function notifyFinished(runs: RunView[]): Promise<void> {
  const stored = await LocalStorage.getItem<string>(NOTIFIED_KEY);
  const finished = runs.filter((run) => !run.isActive).map((run) => run.meta.id);
  if (stored === undefined) {
    // First refresh: remember what already ended without notifying about it.
    await LocalStorage.setItem(NOTIFIED_KEY, JSON.stringify(finished));
    return;
  }
  const seen = new Set<string>(JSON.parse(stored) as string[]);
  for (const run of runs) {
    if (run.isActive || seen.has(run.meta.id)) continue;
    await notify(
      `Unharnessed: ${STATUS_LABEL[run.status]}`,
      `${projectName(run)} · ${oneLine(run.meta.objective, 80)}`,
    ).catch(() => undefined);
  }
  await LocalStorage.setItem(NOTIFIED_KEY, JSON.stringify(finished));
}

interface MenuData {
  runs: RunView[];
  attention: RunView[];
}

/** With Auto-Continue on, continues the goals that ended in error or were lost, and says so. */
async function continueStopped(runs: RunView[]): Promise<boolean> {
  if (!getSettings().autoContinue) return false;
  const started = await autoContinue(runs).catch(() => []);
  for (const run of started) {
    await notify("Unharnessed: Continued", `${projectName(run)} · ${oneLine(run.meta.objective, 80)}`).catch(
      () => undefined,
    );
  }
  return started.length > 0;
}

async function load(): Promise<MenuData> {
  let runs = await listRuns();
  if (await continueStopped(runs)) runs = await listRuns();
  await notifyFinished(runs);
  return { runs, attention: await runsNeedingAttention(runs) };
}

const IDLE_ICON: Image.ImageLike = { source: "menubar-icon.png", tintColor: Color.PrimaryText };
const RUNNING_ICON: Image.ImageLike = {
  source: { light: "menubar-running-light.png", dark: "menubar-running-dark.png" },
};
const ATTENTION_ICON: Image.ImageLike = {
  source: { light: "menubar-attention-light.png", dark: "menubar-attention-dark.png" },
};

/** What runs now wins the title; a run waiting for the user wins the dot. */
function summary(active: RunView[], attention: RunView[]) {
  const icon = attention.length ? ATTENTION_ICON : active.length ? RUNNING_ICON : IDLE_ICON;
  let title: string | undefined;
  if (active.length === 1) title = `${projectName(active[0])} · ${formatShortDuration(runDuration(active[0]))}`;
  else if (active.length > 1) title = `${active.length} running`;
  else if (attention.length === 1) title = `1 ${STATUS_LABEL[attention[0].status].toLowerCase()}`;
  else if (attention.length > 1) title = `${attention.length} need attention`;

  const parts: string[] = [];
  if (active.length) parts.push(`${active.length} run${active.length > 1 ? "s" : ""} in progress`);
  if (attention.length) parts.push(`${attention.length} waiting for you`);
  const tooltip = parts.length ? `Unharnessed: ${parts.join(", ")}` : "Unharnessed";
  return { icon, title, tooltip };
}

/** Reports a failed menu action in a HUD: the Toast API throws in a menu bar command. */
async function showFailureHUD(title: string, error: unknown): Promise<void> {
  await showHUD(`${title}: ${error instanceof Error ? error.message : String(error)}`);
}

/** Opens another command of the extension; it fails when the user disabled that command. */
async function openCommand(name: string, title: string): Promise<void> {
  try {
    await launchCommand({ name, type: LaunchType.UserInitiated });
  } catch (error) {
    await showFailureHUD(`Could not open ${title}`, error);
  }
}

function openRuns() {
  return openCommand("runs", "Unharnessed Runs");
}

export default function RunsMenuBar() {
  // Raycast for Windows has no menu bar: render nothing there.
  const { data, isLoading } = usePromise(load, [], { execute: !isWindows });
  if (isWindows) return null;

  const runs = data?.runs ?? [];
  const attention = data?.attention ?? [];
  const flagged = new Set(attention.map((run) => run.meta.id));
  const active = runs.filter((run) => run.isActive);
  const recent = runs.filter((run) => !run.isActive && !flagged.has(run.meta.id)).slice(0, RECENT_LIMIT);
  const { icon, title, tooltip } = summary(active, attention);

  const item = (run: RunView) => (
    <MenuBarExtra.Item
      key={run.meta.id}
      icon={statusIcon(run.status)}
      title={`${projectName(run)} — ${oneLine(run.meta.objective, 50)}`}
      subtitle={`${STATUS_LABEL[run.status]} · ${formatTokens(runTokens(run))}`}
      onAction={openRuns}
      alternate={
        <MenuBarExtra.Item
          icon={Icon.Code}
          title={`Open ${projectName(run)} in ${editorName()}`}
          onAction={() =>
            openInEditor(run.meta.cwd).catch((error) =>
              showFailureHUD(`Could not open ${projectName(run)} in ${editorName()}`, error),
            )
          }
        />
      }
    />
  );

  return (
    <MenuBarExtra icon={icon} title={title} tooltip={tooltip} isLoading={isLoading}>
      {attention.length > 0 && (
        <MenuBarExtra.Section title="Needs Attention">{attention.map(item)}</MenuBarExtra.Section>
      )}
      <MenuBarExtra.Section title={active.length ? "Running" : "Nothing running"}>
        {active.map(item)}
      </MenuBarExtra.Section>
      {recent.length > 0 && <MenuBarExtra.Section title="Recent">{recent.map(item)}</MenuBarExtra.Section>}
      <MenuBarExtra.Section>
        <MenuBarExtra.Item title="Open Unharnessed Runs" icon={Icon.List} onAction={openRuns} />
        <MenuBarExtra.Item
          title="Start Goal"
          icon={Icon.Play}
          onAction={() => openCommand("start-goal", "Start Goal")}
        />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
