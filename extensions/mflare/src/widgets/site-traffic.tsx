import { Action, ActionPanel, Color, getPreferenceValues, Icon, launchCommand, LaunchType, Widget } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { openMFlare } from "../mflare";
import { cardActions, QUIET } from "./chrome";
import { loadSiteTraffic } from "./load";
import { normalizePeriod, problemFrom, type ChangeTone, type TrafficChartModel } from "./present";

export default function SiteTraffic() {
  const preferences = getPreferenceValues<Preferences.Widgets.SiteTraffic>();
  const siteId = preferences.siteId ?? "";
  const period = normalizePeriod(preferences.period);
  const account = preferences.account ?? "";
  const query = usePromise(loadSiteTraffic, [siteId, period, account], QUIET);
  const model = query.data?.ok ? query.data.model : undefined;
  const problem =
    query.data && !query.data.ok
      ? query.data.problem
      : query.error
        ? problemFrom(query.error, "Web Analytics")
        : undefined;
  const empty = problem ?? model?.empty ?? { title: "Site traffic", subtitle: "Press Enter to open Web Analytics." };

  return (
    <Widget.Charts
      isLoading={query.isLoading}
      actions={cardActions({
        command: "analytics",
        title: "Open Web Analytics",
        onRefresh: query.revalidate,
        page: model ? { page: "analytics", accountId: model.accountId } : undefined,
        problem,
      })}
    >
      <Widget.EmptyState title={empty.title} subtitle={empty.subtitle} />
      {model
        ? model.charts.map((chart) => (
            <Widget.Charts.Item
              key={chart.id}
              id={chart.id}
              title={chart.title}
              points={chart.points}
              start={chart.start}
              end={chart.end}
              min={0}
              accessories={chartAccessories(chart)}
              actions={
                <ActionPanel>
                  <Action
                    title="Open in MFlare"
                    icon={Icon.AppWindow}
                    onAction={() => void openMFlare({ page: "analytics", accountId: model.accountId })}
                  />
                  <Action
                    title="Open Web Analytics"
                    icon={Icon.AppWindowList}
                    onAction={() => void launchCommand({ name: "analytics", type: LaunchType.UserInitiated })}
                  />
                </ActionPanel>
              }
            />
          ))
        : null}
    </Widget.Charts>
  );
}

function chartAccessories(chart: TrafficChartModel): Widget.Accessory[] {
  const accessories: Widget.Accessory[] = [{ text: chart.total, tooltip: chart.tooltip }];
  if (chart.change) {
    accessories.push({
      text: { value: chart.change.text, color: changeColor(chart.change.tone) },
      tooltip: chart.tooltip,
    });
  }
  if (chart.stale) {
    accessories.push({ text: { value: "Stale", color: Color.Orange }, tooltip: chart.tooltip });
  }
  return accessories;
}

function changeColor(tone: ChangeTone): Color {
  if (tone === "positive") return Color.Green;
  if (tone === "negative") return Color.Red;
  return Color.SecondaryText;
}
