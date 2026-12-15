import { Action, ActionPanel, Color, Icon, LaunchType, Widget, getPreferenceValues, launchCommand } from "@raycast/api";
import { appIcon } from "../lib/look";
import { AppSummary, Metric, TopApps } from "../lib/types";
import { folderName, formatMemory, formatPercent, formatRate, formatWatts, showInVitals } from "../lib/vitals";
import { emptyFor, useLive } from "../lib/widget";

const FIGURES: Record<Metric, (app: AppSummary) => string> = {
  cpu: (app) => formatPercent(app.cpu_percent),
  memory: (app) => formatMemory(app.memory_mb),
  power: (app) => formatWatts(app.power_watts),
  disk: (app) => formatRate(app.disk_mb_per_s),
  network: (app) => formatRate(app.network_mb_per_s),
};

/** The six apps using the most, each with its helpers counted in, in the ranking chosen in the widget's settings. */
export default function TopAppsWidget() {
  const chosen = getPreferenceValues<Preferences.Widgets.TopApps>().by;
  const by: Metric = chosen in FIGURES ? chosen : "cpu";
  const { data, error, isLoading } = useLive<TopApps>(["top", by, "6"], 3_000);
  const empty = !data ? emptyFor(error) : undefined;
  const command = () => launchCommand({ name: "top-apps", type: LaunchType.UserInitiated, context: { by } });
  return (
    <Widget.List
      isLoading={isLoading}
      layout={Widget.List.Layout.Rows}
      actions={
        <ActionPanel>
          <Action title="Show Top Apps" icon={Icon.List} onAction={command} />
        </ActionPanel>
      }
    >
      <Widget.EmptyState title={empty?.title ?? "No apps yet"} subtitle={empty?.subtitle} />
      {(data?.apps ?? []).map((app) => (
        <Widget.List.Item
          key={app.name}
          id={app.name}
          title={app.name}
          subtitle={app.projects?.length ? folderName(app.projects[0]) : undefined}
          icon={{
            value: appIcon(app.name, app.path, app.is_macos ? Icon.ComputerChip : Icon.AppWindow),
            tooltip: `${app.processes_count ?? 1} ${(app.processes_count ?? 1) === 1 ? "process" : "processes"}`,
          }}
          accessories={[{ text: { value: FIGURES[by](app), color: Color.PrimaryText } }]}
          actions={
            <ActionPanel>
              <Action title="Show in Vitals" icon={Icon.AppWindow} onAction={() => showInVitals(app.name)} />
              <Action title="Show Top Apps" icon={Icon.List} onAction={command} />
            </ActionPanel>
          }
        />
      ))}
    </Widget.List>
  );
}
