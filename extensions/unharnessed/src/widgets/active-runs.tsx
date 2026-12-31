import { Color, Icon, Widget, getPreferenceValues } from "@raycast/api";
import path from "path";
import { CardActions } from "@/lib/components/CardActions";
import { WidgetSessionActions } from "@/lib/components/WidgetSessionActions";
import { WidgetRunActions } from "@/lib/components/WidgetRunActions";
import {
  STATUS_LABEL,
  formatAgo,
  formatShortDuration,
  formatTokens,
  oneLine,
  projectName,
  runDuration,
  runTokens,
  statusColor,
  statusIcon,
} from "@/lib/format";
import type { RunView } from "@/lib/runs/types";
import { type SessionInfo, sessionRunningSince } from "@/lib/sessions";
import { orderRuns, useBoard } from "@/lib/widgets/data";

const MAX_ITEMS = 12;

function runAccessories(run: RunView, now: number): Widget.Accessory[] {
  if (run.isActive) {
    return [
      { icon: Icon.Clock, text: formatShortDuration(runDuration(run, now)), tooltip: run.startedAt.toLocaleString() },
      { icon: Icon.Coins, text: formatTokens(runTokens(run)), tooltip: "Tokens used" },
    ];
  }
  const ended = run.endedAt ?? run.startedAt;
  return [
    { text: { value: STATUS_LABEL[run.status], color: statusColor(run.status) } },
    { text: formatAgo(now - ended.getTime()), tooltip: ended.toLocaleString() },
  ];
}

function sessionAccessories(session: SessionInfo, now: number): Widget.Accessory[] {
  const accessories: Widget.Accessory[] = [
    {
      icon: Icon.Clock,
      text: formatShortDuration(now - sessionRunningSince(session).getTime()),
      tooltip: sessionRunningSince(session).toLocaleString(),
    },
  ];
  if (session.goal?.tokensUsed !== undefined) {
    accessories.push({ icon: Icon.Coins, text: formatTokens(session.goal.tokensUsed), tooltip: "Tokens used" });
  }
  return accessories;
}

export default function ActiveRuns() {
  const { layout } = getPreferenceValues<Preferences.Widgets.ActiveRuns>();
  const { data, isLoading, error, revalidate } = useBoard();
  const runs = data?.runs ?? [];
  const elsewhere = data?.elsewhere ?? [];
  const { active, attention, recent } = orderRuns(runs);
  const now = Date.now();

  const runItem = (run: RunView) => (
    <Widget.List.Item
      key={run.meta.id}
      id={run.meta.id}
      icon={{ value: statusIcon(run.status), tooltip: STATUS_LABEL[run.status] }}
      title={oneLine(run.meta.objective, 80)}
      subtitle={projectName(run)}
      accessories={runAccessories(run, now)}
      actions={<WidgetRunActions run={run} onChange={revalidate} />}
    />
  );

  const sessionItem = (session: SessionInfo) => {
    const goal = session.goal && session.goal.status !== "idle" ? session.goal : null;
    return (
      <Widget.List.Item
        key={`session-${session.id}`}
        id={`session-${session.id}`}
        icon={{
          value: { source: Icon.CircleProgress50, tintColor: Color.Blue },
          tooltip: "Running outside Raycast",
        }}
        title={oneLine(goal?.objective ?? session.title, 80)}
        subtitle={session.cwd ? path.basename(session.cwd) : "Unknown folder"}
        accessories={sessionAccessories(session, now)}
        actions={<WidgetSessionActions session={session} onRefresh={revalidate} />}
      />
    );
  };

  // Narrow cards show only the first items: what runs now, then what needs the user, then the rest.
  const items = [
    ...active.map(runItem),
    ...elsewhere.map(sessionItem),
    ...attention.map(runItem),
    ...recent.map(runItem),
  ].slice(0, MAX_ITEMS);

  return (
    <Widget.List
      isLoading={isLoading}
      layout={layout}
      actions={<CardActions onRefresh={revalidate} startFirst={items.length === 0} />}
    >
      {error ? (
        <Widget.EmptyState title="Couldn't read the runs" subtitle={oneLine(error.message, 80)} />
      ) : (
        <Widget.EmptyState title="No runs yet" subtitle="Press Enter to start a goal" />
      )}
      {items}
    </Widget.List>
  );
}
