import { Color, Widget, getPreferenceValues } from "@raycast/api";
import path from "path";
import type { ReactNode } from "react";
import { CardActions } from "@/lib/components/CardActions";
import { WidgetSessionActions } from "@/lib/components/WidgetSessionActions";
import { WidgetRunActions } from "@/lib/components/WidgetRunActions";
import {
  STATUS_LABEL,
  budgetColor,
  formatAgo,
  formatShortDuration,
  formatTokens,
  oneLine,
  projectName,
  runTokens,
  statusColor,
} from "@/lib/format";
import type { RunView } from "@/lib/runs/types";
import type { SessionInfo } from "@/lib/sessions";
import { useBoard } from "@/lib/widgets/data";

const MAX_GAUGES = 12;
/** Goals that ended this recently still get a (faded) gauge. */
const RECENT_MS = 24 * 60 * 60 * 1000;

/** A goal's color by how much of its budget it used; blue for a goal without a budget. */
function goalColor(fraction: number | undefined): Color {
  return fraction === undefined ? Color.Blue : budgetColor(fraction);
}

function fractionOf(used: number, budget: number | undefined): number | undefined {
  return budget ? Math.min(1, used / budget) : undefined;
}

function tokensLine(used: number, budget: number | undefined): string {
  const count = used.toLocaleString("en-US");
  return budget ? `${count} of ${budget.toLocaleString("en-US")} tokens` : `${count} tokens`;
}

interface Gauge {
  node: ReactNode;
  fraction: number;
}

export default function GoalBudgets() {
  const { variant } = getPreferenceValues<Preferences.Widgets.GoalBudgets>();
  const { data, isLoading, error, revalidate } = useBoard();
  const now = Date.now();
  const goals = (data?.runs ?? []).filter((run) => run.meta.kind === "goal");

  const runGauge = (run: RunView): Gauge => {
    const used = runTokens(run);
    const budget = run.goal?.tokenBudget ?? run.meta.tokenBudget;
    const fraction = fractionOf(used, budget);
    const ended = run.endedAt ?? run.startedAt;
    const when = run.isActive
      ? `Running for ${formatShortDuration(now - run.startedAt.getTime())}`
      : `${STATUS_LABEL[run.status]} ${formatAgo(now - ended.getTime())}`;
    return {
      fraction: fraction ?? 0,
      node: (
        <Widget.Gauges.Item
          key={run.meta.id}
          id={run.meta.id}
          title={projectName(run)}
          subtitle={budget ? `of ${formatTokens(budget)}` : undefined}
          value={formatTokens(used)}
          fraction={fraction}
          color={run.isActive ? goalColor(fraction) : statusColor(run.status)}
          // A goal that ended is no longer a live reading: fade it behind the running ones.
          isStale={!run.isActive}
          tooltip={`${oneLine(run.meta.objective, 120)}\n${tokensLine(used, budget)} · ${when}`}
          actions={<WidgetRunActions run={run} onChange={revalidate} />}
        />
      ),
    };
  };

  const sessionGauge = (session: SessionInfo): Gauge => {
    const goal = session.goal;
    const used = goal?.tokensUsed ?? 0;
    const fraction = fractionOf(used, goal?.tokenBudget);
    const project = session.cwd ? path.basename(session.cwd) : "Session";
    return {
      fraction: fraction ?? 0,
      node: (
        <Widget.Gauges.Item
          key={`session-${session.id}`}
          id={`session-${session.id}`}
          title={project}
          subtitle={goal?.tokenBudget ? `of ${formatTokens(goal.tokenBudget)}` : undefined}
          value={formatTokens(used)}
          fraction={fraction}
          color={goalColor(fraction)}
          tooltip={`${oneLine(goal?.objective ?? session.title, 120)}\n${tokensLine(used, goal?.tokenBudget)} · running outside Raycast`}
          actions={<WidgetSessionActions session={session} onRefresh={revalidate} />}
        />
      ),
    };
  };

  // Live goals first, the one closest to its budget leading; then the goals that ended in the last day.
  const live = [
    ...goals.filter((run) => run.isActive).map(runGauge),
    ...(data?.elsewhere ?? []).filter((session) => session.goal?.status === "active").map(sessionGauge),
  ].sort((a, b) => b.fraction - a.fraction);
  const ended = goals
    .filter((run) => !run.isActive && now - (run.endedAt ?? run.startedAt).getTime() < RECENT_MS)
    .map(runGauge);
  const gauges = [...live, ...ended].slice(0, MAX_GAUGES);

  return (
    <Widget.Gauges
      isLoading={isLoading}
      variant={variant}
      actions={<CardActions onRefresh={revalidate} startFirst={live.length === 0} />}
    >
      {error ? (
        <Widget.EmptyState title="Couldn't read the goals" subtitle={oneLine(error.message, 80)} />
      ) : (
        <Widget.EmptyState title="No goal running" subtitle="Press Enter to start one" />
      )}
      {gauges.map((gauge) => gauge.node)}
    </Widget.Gauges>
  );
}
