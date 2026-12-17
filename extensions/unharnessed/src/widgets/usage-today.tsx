import { Action, ActionPanel, Color, Icon, Widget, getPreferenceValues, openCommandPreferences } from "@raycast/api";
import { CardActions } from "@/lib/components/CardActions";
import { budgetColor, formatCost, formatTokens, oneLine } from "@/lib/format";
import { localDayStart } from "@/lib/usage";
import { openCommand, useBoard, useUsageHistory } from "@/lib/widgets/data";

function parseBudget(value: string | undefined): number | undefined {
  const amount = Number((value ?? "").replace(/[$,\s]/g, ""));
  return Number.isFinite(amount) && amount > 0 ? amount : undefined;
}

function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

function formatBudget(amount: number): string {
  return Number.isInteger(amount) ? `$${amount}` : formatCost(amount);
}

function costTooltip(cost: number, averageCost: number, budget: number | undefined): string {
  const parts = [`${formatCost(cost)} today across every Unharnessed session`];
  if (budget) parts.push(`${Math.round((cost / budget) * 100)}% of your ${formatBudget(budget)} daily budget`);
  if (averageCost) parts.push(`${formatCost(averageCost)} on an average active day`);
  return parts.join("\n");
}

function completedTooltip(completed: number, ended: number): string {
  if (ended === 0) return "No run started from Raycast ended today";
  if (ended === 1) return completed ? "The run that ended today completed" : "The run that ended today stopped short";
  return `${completed} of the ${ended} runs that ended today completed`;
}

export default function UsageToday() {
  const { dailyCostBudget } = getPreferenceValues<Preferences.Widgets.UsageToday>();
  const budget = parseBudget(dailyCostBudget);
  const usage = useUsageHistory();
  const board = useBoard();
  const refresh = () => {
    usage.revalidate();
    board.revalidate();
  };

  const today = usage.data?.today;
  // A first scan of a long history stops at its time budget: its totals are partial until it completes.
  const partial = usage.data !== undefined && !usage.data.complete;
  const partialNote = partial ? "Still reading older sessions: this total may grow. " : "";
  const days = usage.data?.days ?? [];
  const pastDays = days.slice(0, -1).filter((day) => day.turns > 0);
  const averageCost = pastDays.length ? pastDays.reduce((sum, day) => sum + day.cost, 0) / pastDays.length : 0;

  const runs = board.data?.runs ?? [];
  const running = runs.filter((run) => run.isActive).length + (board.data?.elsewhere.length ?? 0);
  const midnight = localDayStart(Date.now());
  const endedToday = runs.filter((run) => !run.isActive && (run.endedAt?.getTime() ?? 0) >= midnight);
  const completed = endedToday.filter((run) => run.status === "complete").length;

  const openRuns = (
    <ActionPanel>
      <Action title="Open Unharnessed Runs" icon={Icon.List} onAction={() => openCommand("runs", "Unharnessed Runs")} />
    </ActionPanel>
  );
  const costFraction = budget && today ? Math.min(1, today.cost / budget) : undefined;
  const error = usage.error ?? board.error;

  return (
    <Widget.Stats isLoading={usage.isLoading || board.isLoading} actions={<CardActions onRefresh={refresh} />}>
      {error ? (
        <Widget.EmptyState title="Couldn't read the usage" subtitle={oneLine(error.message, 80)} />
      ) : (
        <Widget.EmptyState title="No usage yet" subtitle="Start a goal to see today's numbers" />
      )}
      {today && (
        <Widget.Stats.Item
          id="cost"
          title="Cost Today"
          value={formatCost(today.cost)}
          fraction={costFraction}
          color={costFraction !== undefined ? budgetColor(costFraction) : undefined}
          isStale={partial}
          tooltip={partialNote + costTooltip(today.cost, averageCost, budget)}
          actions={
            <ActionPanel>
              <Action title="Set Daily Cost Budget" icon={Icon.Gear} onAction={() => openCommandPreferences()} />
            </ActionPanel>
          }
        />
      )}
      {today && (
        <Widget.Stats.Item
          title="Tokens Today"
          value={formatTokens(today.tokens)}
          isStale={partial}
          tooltip={`${partialNote}${today.tokens.toLocaleString("en-US")} input and output tokens in ${plural(today.turns, "answer")} from ${plural(today.sessions, "session")}`}
        />
      )}
      {board.data && (
        <Widget.Stats.Item
          id="running"
          title="Running"
          value={String(running)}
          tooltip={running ? "Runs and sessions working now" : "Nothing is running"}
          actions={openRuns}
        />
      )}
      {board.data && (
        <Widget.Stats.Item
          id="completed"
          title="Completed Today"
          value={endedToday.length ? `${completed}/${endedToday.length}` : "0"}
          fraction={endedToday.length ? completed / endedToday.length : undefined}
          color={Color.Green}
          tooltip={completedTooltip(completed, endedToday.length)}
          actions={openRuns}
        />
      )}
    </Widget.Stats>
  );
}
