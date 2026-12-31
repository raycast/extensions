import { Action, ActionPanel, Icon, Keyboard } from "@raycast/api";
import { openCommand } from "@/lib/widgets/data";

interface Props {
  onRefresh: () => void;
  /** Lead with Start Goal, for a card with nothing to show yet. */
  startFirst?: boolean;
}

/** The card actions every Unharnessed widget shares: the full list, a new goal, and a refresh. */
export function CardActions({ onRefresh, startFirst }: Props) {
  const openRuns = (
    <Action
      key="runs"
      title="Open Unharnessed Runs"
      icon={Icon.List}
      onAction={() => openCommand("runs", "Unharnessed Runs")}
    />
  );
  const startGoal = (
    <Action key="goal" title="Start Goal" icon={Icon.Play} onAction={() => openCommand("start-goal", "Start Goal")} />
  );
  return (
    <ActionPanel>
      <ActionPanel.Section>{startFirst ? [startGoal, openRuns] : [openRuns, startGoal]}</ActionPanel.Section>
      <ActionPanel.Section>
        <Action
          title="Start Autonomous Run"
          icon={Icon.Repeat}
          onAction={() => openCommand("autonomous-run", "Autonomous Run")}
        />
        <Action
          title="Resume Session"
          icon={Icon.Terminal}
          onAction={() => openCommand("resume-session", "Resume Session")}
        />
        <Action
          title="Refresh"
          icon={Icon.ArrowClockwise}
          shortcut={Keyboard.Shortcut.Common.Refresh}
          onAction={onRefresh}
        />
      </ActionPanel.Section>
    </ActionPanel>
  );
}
