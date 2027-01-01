import { Color, Icon, Widget, getPreferenceValues } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import path from "path";
import { CardActions } from "@/lib/components/CardActions";
import { WidgetSessionActions } from "@/lib/components/WidgetSessionActions";
import { WidgetRunActions } from "@/lib/components/WidgetRunActions";
import { thinkingLabel } from "@/lib/components/ThinkingDropdown";
import {
  STATUS_LABEL,
  formatCost,
  formatDuration,
  formatTokens,
  oneLine,
  projectName,
  runDuration,
  runReason,
  runTokens,
  statusIcon,
} from "@/lib/format";
import { modelName, readModelCatalog } from "@/lib/models";
import type { RunActivity } from "@/lib/runs/activity";
import type { RunView } from "@/lib/runs/types";
import { type SessionInfo, sessionRunningSince } from "@/lib/sessions";
import { useActivity, useBoard } from "@/lib/widgets/data";

/** A run that ended this recently stays on the card, its time stopped at the end. */
const RECENT_MS = 12 * 60 * 60 * 1000;

/** Something working now: a run started from Raycast, or a session a process outside Raycast holds. */
type Live =
  { run: RunView; session?: undefined; startedAt: Date } | { run?: undefined; session: SessionInfo; startedAt: Date };

function sessionProject(session: SessionInfo): string | undefined {
  return session.cwd ? path.basename(session.cwd) : undefined;
}

/** Matches a project folder name, case ignored; an empty filter matches every project. */
function inProject(filter: string, name: string | undefined): boolean {
  return !filter || name?.toLowerCase() === filter;
}

/** The live entries of the chosen project, ordered so that the one to show comes first. */
function orderLive(runs: RunView[], sessions: SessionInfo[], order: string, filter: string): Live[] {
  const live: Live[] = [
    ...runs.filter((run) => inProject(filter, projectName(run))).map((run) => ({ run, startedAt: run.startedAt })),
    ...sessions
      .filter((session) => inProject(filter, sessionProject(session)))
      .map((session) => ({ session, startedAt: sessionRunningSince(session) })),
  ];
  const direction = order === "oldest" ? 1 : -1;
  return live.sort((a, b) => direction * (a.startedAt.getTime() - b.startedAt.getTime()));
}

function doing(activity: RunActivity | null | undefined): string | undefined {
  const tool = activity?.currentTool;
  if (tool) return tool.summary ? `${tool.name}: ${tool.summary}` : `Running ${tool.name}`;
  if (activity?.latestThinking || activity?.recentSteps.length) return "Thinking";
  return undefined;
}

function others(count: number): string | undefined {
  return count > 0 ? `+${count} more running` : undefined;
}

function joined(parts: (string | undefined)[]): string {
  return parts.filter(Boolean).join(" · ");
}

/** "4.4K tokens", with the goal's budget when it has one: "4.4K of 2M tokens". */
function tokensText(used: number | undefined, budget: number | undefined): string {
  return budget ? `${formatTokens(used)} of ${formatTokens(budget)} tokens` : `${formatTokens(used)} tokens`;
}

function budgetShare(used: number | undefined, budget: number | undefined): Widget.Accessory[] {
  if (!budget) return [];
  const share = ((used ?? 0) / budget) * 100;
  return [{ text: `${share < 1 && share > 0 ? "<1" : Math.round(share)}%`, tooltip: "Share of the token budget used" }];
}

export default function CurrentRun() {
  const { runOrder, project } = getPreferenceValues<Preferences.Widgets.CurrentRun>();
  const filter = project?.trim().toLowerCase() ?? "";
  const { data, isLoading, error, revalidate } = useBoard();
  const { data: catalog } = usePromise(readModelCatalog, []);
  const runs = data?.runs ?? [];
  const elsewhere = data?.elsewhere ?? [];
  const active = runs.filter((run) => run.isActive);
  const endedAt = (run: RunView) => (run.endedAt ?? run.startedAt).getTime();
  // The run that ended last, not the one that started last: a long run can end after a newer short one.
  const latestEnded = runs
    .filter((run) => !run.isActive && inProject(filter, projectName(run)) && Date.now() - endedAt(run) < RECENT_MS)
    .sort((a, b) => endedAt(b) - endedAt(a))[0];
  // What works now in the chosen project, newest or oldest first; else the run of that project that ended last.
  const shown = orderLive(active, elsewhere, runOrder, filter)[0];
  const run: RunView | undefined = shown ? shown.run : latestEnded;
  const session = shown?.session;
  const { data: activity, isLoading: activityLoading } = useActivity(
    run?.isActive ? run.dir : undefined,
    Boolean(run?.isActive),
  );
  const running = active.length + elsewhere.length;
  const now = Date.now();

  if (run) {
    const goal = run.goal;
    const budget = goal?.tokenBudget ?? run.meta.tokenBudget;
    const used = runTokens(run);
    const model = run.state?.model ?? run.meta.model;
    const status = run.isActive
      ? oneLine(doing(activity) ?? STATUS_LABEL[run.status], 80)
      : oneLine(joined([STATUS_LABEL[run.status], runReason(run)]), 80);
    return (
      <Widget.List
        isLoading={isLoading || activityLoading}
        layout="rows"
        actions={<WidgetRunActions run={run} onChange={revalidate} />}
      >
        <Widget.EmptyState title="Nothing running" subtitle="Press Enter to start a goal" />
        <Widget.List.Item
          icon={{ value: statusIcon(run.status), tooltip: STATUS_LABEL[run.status] }}
          title={oneLine(run.meta.objective, 80)}
          accessories={[
            {
              icon: Icon.Clock,
              // A finished run's time stays at its full length.
              text: { value: formatDuration(runDuration(run, now)), color: run.isActive ? Color.Blue : undefined },
              tooltip: run.startedAt.toLocaleString(),
            },
          ]}
        />
        <Widget.List.Item
          icon={Icon.Folder}
          title={projectName(run)}
          subtitle={status}
          accessories={run.isActive && running > 1 ? [{ text: others(running - 1) }] : []}
        />
        <Widget.List.Item
          icon={Icon.Coins}
          title={tokensText(used, budget)}
          subtitle={formatCost(run.state?.usage.cost)}
          accessories={budgetShare(used, budget)}
        />
        <Widget.List.Item
          icon={Icon.ComputerChip}
          title={model ? (catalog ? modelName(model, catalog) : model) : "Unharnessed default model"}
          subtitle={run.meta.thinking ? `${thinkingLabel(run.meta.thinking)} effort` : "Default effort"}
        />
      </Widget.List>
    );
  }

  if (session) {
    const goal = session.goal && session.goal.status !== "idle" ? session.goal : null;
    const project = session.cwd ? path.basename(session.cwd) : "Session";
    return (
      <Widget.List
        isLoading={isLoading}
        layout="rows"
        actions={<WidgetSessionActions session={session} onRefresh={revalidate} />}
      >
        <Widget.EmptyState title="Nothing running" subtitle="Press Enter to start a goal" />
        <Widget.List.Item
          icon={{ value: { source: Icon.CircleProgress50, tintColor: Color.Blue }, tooltip: "Running" }}
          title={oneLine(goal?.objective ?? session.title, 80)}
          accessories={[
            {
              icon: Icon.Clock,
              text: { value: formatDuration(now - sessionRunningSince(session).getTime()), color: Color.Blue },
              tooltip: sessionRunningSince(session).toLocaleString(),
            },
          ]}
        />
        <Widget.List.Item
          icon={Icon.Folder}
          title={project}
          subtitle="Running outside Raycast"
          accessories={running > 1 ? [{ text: others(running - 1) }] : []}
        />
        {goal?.tokensUsed !== undefined && (
          <Widget.List.Item
            icon={Icon.Coins}
            title={tokensText(goal.tokensUsed, goal.tokenBudget)}
            accessories={budgetShare(goal.tokensUsed, goal.tokenBudget)}
          />
        )}
      </Widget.List>
    );
  }

  return (
    <Widget.List isLoading={isLoading} actions={<CardActions onRefresh={revalidate} startFirst />}>
      {error ? (
        <Widget.EmptyState title="Couldn't read the runs" subtitle={oneLine(error.message, 80)} />
      ) : (
        <Widget.EmptyState
          title={filter ? `Nothing running in ${project?.trim()}` : "Nothing running"}
          subtitle="Press Enter to start a goal"
        />
      )}
    </Widget.List>
  );
}
