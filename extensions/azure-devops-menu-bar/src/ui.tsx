import { Action, ActionPanel, Icon, Keyboard, List, openExtensionPreferences } from "@raycast/api";
import { useCallback, useState } from "react";
import { actionStates, activePipeline, type PipelineRow } from "./pipeline-state.ts";
import { needsReview, type Review } from "./azure/reviews.ts";

export type Filters = Record<string, string>;
export type Facet = { key: string; title: string; values: string[] };
const allAges = ["Last 24 Hours", "Last 7 Days", "Last 30 Days", "Older Than 30 Days"];
export const ageFacet: Facet = { key: "age", title: "Age", values: allAges };
export const distinct = (items: (string | undefined)[]) =>
  [...new Set(items.filter((item): item is string => Boolean(item)))].sort((a, b) => a.localeCompare(b));

export function matchesAge(date: string | undefined, filter: string | undefined, now = Date.now()) {
  if (!filter) return true;
  const days = (now - Date.parse(date ?? "")) / 86_400_000;
  if (!Number.isFinite(days)) return false;
  if (filter === allAges[0]) return days <= 1;
  if (filter === allAges[1]) return days <= 7;
  if (filter === allAges[2]) return days <= 30;
  return days > 30;
}

export function matchesSearch(search: string, ...values: (string | undefined)[]) {
  const contents = values.filter(Boolean).join(" ").toLowerCase();
  return search
    .trim()
    .toLowerCase()
    .split(/\s+/u)
    .every((word) => contents.includes(word));
}

export function FilterList({
  filters,
  facets,
  selected,
  change,
}: {
  filters: Filters;
  facets: Facet[];
  selected: string;
  change: (key: string, value: string) => void;
}) {
  return (
    <List.Dropdown
      tooltip="Filter Results"
      value={selected}
      onChange={(encoded) => {
        const [key, value] = JSON.parse(encoded) as [string, string];
        change(key, value);
      }}
    >
      <List.Dropdown.Item title="All Results (Clear Filters)" value={JSON.stringify(["", ""])} />
      {facets.map((facet) => (
        <List.Dropdown.Section key={facet.key} title={facet.title}>
          <List.Dropdown.Item title={`Any ${facet.title}`} value={JSON.stringify([facet.key, ""])} />
          {distinct([...facet.values, filters[facet.key]]).map((value) => (
            <List.Dropdown.Item
              key={value}
              title={`${filters[facet.key] === value ? "✓ " : ""}${value}`}
              value={JSON.stringify([facet.key, value])}
            />
          ))}
        </List.Dropdown.Section>
      ))}
    </List.Dropdown>
  );
}

export function useFilters() {
  const [filters, setFilters] = useState<Filters>({});
  const [selected, setSelected] = useState(JSON.stringify(["", ""]));
  const change = useCallback((key: string, value: string) => {
    setFilters((previous) => (key ? { ...previous, [key]: value } : {}));
    setSelected(JSON.stringify([key, value]));
  }, []);
  return { filters, selected, change };
}

export function CoreActions({ run, project, reset }: { run: () => void; project?: string; reset?: () => void }) {
  return (
    <ActionPanel.Section>
      <Action
        title="Refresh Now"
        icon={Icon.ArrowClockwise}
        onAction={run}
        shortcut={Keyboard.Shortcut.Common.Refresh}
      />
      {reset && <Action title="Clear Filters" icon={Icon.Filter} onAction={reset} />}
      {project && <Action.OpenInBrowser title="Open Project in Azure DevOps" url={project} />}
      <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
    </ActionPanel.Section>
  );
}

export function statusIcon(row: PipelineRow) {
  if (actionStates.has(row.state)) return "🔔";
  if (row.approvedByMe) return "✅";
  if (activePipeline(row)) return "🕒";
  if (row.state === "Failed" || row.state === "Partially Succeeded") return Icon.ExclamationMark;
  if (row.state === "Succeeded") return Icon.CheckCircle;
  if (row.state === "Canceled") return Icon.XMarkCircle;
  return row.kind === "Pipeline" ? Icon.List : Icon.Clock;
}

export const branchName = (value?: string) => value?.replace(/^refs\/heads\//u, "") ?? "";

export function reviewLabel(pr: Review) {
  const assignments = pr.assignments
    .map(
      (a) =>
        `${a.kind === "direct" ? "Direct" : `Group${a.name ? `: ${a.name}` : ""}`} · ${a.required ? "Required" : "Optional"}`,
    )
    .join(" / ");
  return needsReview(pr) ? assignments : `Approved by You · ${assignments}`;
}
