import { Action, ActionPanel, Icon, LaunchType, Widget, launchCommand } from "@raycast/api";
import { useInterval } from "../../hooks/use-interval";
import { useRerender } from "../../hooks/use-rerender";
import type { Schedule } from "../../types/schedules";
import { formatTimeRange } from "../../utils/format-time";

const REFRESH_INTERVAL = 30 * 1000;
const REVALIDATE_INTERVAL = 60 * 60 * 1000;

interface SchedulesWidgetProps {
  command: string;
  schedules: Schedule[] | undefined;
  isLoading: boolean;
  revalidate: () => void;
}

interface SchedulesWidgetSectionProps {
  schedule: Schedule;
  now: number;
}

function SchedulesWidgetSection({ schedule, now }: SchedulesWidgetSectionProps) {
  const game = schedule.games.find(({ from, to }) => from.getTime() <= now && now < to.getTime());
  if (!game) {
    return null;
  }

  const mode = schedule.detail ? `${game.mode.name} (${schedule.detail})` : game.mode.name;

  return (
    <>
      <Widget.List.Item
        title={game.rule.name}
        subtitle={schedule.detail}
        icon={{ value: game.rule.icon, tooltip: `${mode} · ${formatTimeRange(game.from, game.to)}` }}
      />
      {game.stages.map((stage) => (
        <Widget.List.Item key={stage.name} title={stage.name} />
      ))}
    </>
  );
}

export function SchedulesWidget({ command, schedules = [], isLoading, revalidate }: SchedulesWidgetProps) {
  const [rerender] = useRerender();
  const now = Date.now();

  useInterval(rerender, REFRESH_INTERVAL);
  useInterval(revalidate, isLoading ? false : REVALIDATE_INTERVAL);

  return (
    <Widget.List
      layout={Widget.List.Layout.Rows}
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action
            title="View Schedules"
            icon={Icon.List}
            onAction={() => launchCommand({ name: command, type: LaunchType.UserInitiated })}
          />
          <Action title="Reload Schedules" icon={Icon.ArrowClockwise} onAction={revalidate} />
        </ActionPanel>
      }
    >
      {schedules.map((schedule) => (
        <SchedulesWidgetSection key={`${schedule.mode.name}/${schedule.detail ?? ""}`} schedule={schedule} now={now} />
      ))}
    </Widget.List>
  );
}
