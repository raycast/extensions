import { Action, ActionPanel, Detail, Icon, Keyboard } from "@raycast/api";
import { useCachedState, usePromise } from "@raycast/utils";
import { keepCounting } from "./lib/counter";
import { load, Period, PERIODS } from "./lib/data";
import { heatMapMarkdown, total } from "./lib/keys";
import { SetupAction, setupMessage, StopAction } from "./lib/setup";
import TopKeys from "./top-keys";

export default function HeatMap() {
  const [period, setPeriod] = useCachedState<Period>("period", "today");
  const { data, isLoading, error, revalidate } = usePromise(load, [period]);
  const { data: status, isLoading: isChecking, revalidate: recheck } = usePromise(keepCounting);
  const setup = setupMessage(status);
  const chosen = PERIODS.find((p) => p.id === period) ?? PERIODS[0];
  const empty = !total(data?.counts ?? {});

  const markdown = [
    setup && (empty ? `# ${setup.title}\n\n${setup.description}` : `**${setup.title}.** ${setup.description}`),
    error && `**Couldn't read your counts.** ${error.message}`,
    data && !(empty && (setup || !status)) && heatMapMarkdown(data.counts, chosen.when),
  ]
    .filter(Boolean)
    .join("\n\n");

  const refresh = () => {
    recheck();
    revalidate();
  };

  return (
    <Detail
      isLoading={isLoading || isChecking}
      markdown={markdown}
      actions={
        <ActionPanel>
          <SetupAction status={status} onDone={refresh} />
          <Action.Push title="Show Top Keys" icon={Icon.BarChart} target={<TopKeys />} />
          <ActionPanel.Section title="Period">
            {PERIODS.map((p, i) => (
              <Action
                key={p.id}
                title={p.title}
                icon={p.id === period ? Icon.CheckCircle : Icon.Circle}
                shortcut={{ modifiers: ["cmd"], key: String(i + 1) as Keyboard.KeyEquivalent }}
                onAction={() => setPeriod(p.id)}
              />
            ))}
          </ActionPanel.Section>
          <ActionPanel.Section>
            <Action
              title="Refresh"
              icon={Icon.ArrowClockwise}
              shortcut={Keyboard.Shortcut.Common.Refresh}
              onAction={refresh}
            />
          </ActionPanel.Section>
          <StopAction status={status} onDone={refresh} />
        </ActionPanel>
      }
    />
  );
}
