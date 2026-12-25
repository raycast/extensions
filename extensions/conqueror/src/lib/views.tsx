import { Action, ActionPanel, Icon, List, openExtensionPreferences } from "@raycast/api";
import { serverUrl } from "./api";
import { formatCpc, formatNumber } from "./format";

export function ErrorEmptyView(props: { error: Error }) {
  return (
    <List.EmptyView
      icon={Icon.Warning}
      title="Something went wrong"
      description={props.error.message}
      actions={
        <ActionPanel>
          <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
        </ActionPanel>
      }
    />
  );
}

export function NoProjectsEmptyView() {
  return (
    <List.EmptyView
      icon={Icon.Folder}
      title="No projects yet"
      description="Create a project in Conqueror first. Lookups use its market (country and language)."
      actions={
        <ActionPanel>
          <Action.OpenInBrowser title="Open Conqueror" url={serverUrl()} />
        </ActionPanel>
      }
    />
  );
}

export function metricAccessories(metrics: {
  volume: number | null;
  difficulty?: number | null;
  cpc: number | null;
}): List.Item.Accessory[] {
  const accessories: List.Item.Accessory[] = [];
  if (metrics.volume !== null) {
    accessories.push({
      text: formatNumber(metrics.volume),
      tooltip: "Monthly search volume",
      icon: Icon.MagnifyingGlass,
    });
  }
  if (metrics.difficulty !== null && metrics.difficulty !== undefined) {
    accessories.push({ text: `KD ${formatNumber(metrics.difficulty)}`, tooltip: "Keyword difficulty (0-100)" });
  }
  if (metrics.cpc !== null) {
    accessories.push({ text: formatCpc(metrics.cpc), tooltip: "Cost per click" });
  }
  return accessories;
}
