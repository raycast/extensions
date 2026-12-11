import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { useState } from "react";
import { actionStates, activePipeline, matchesPipelineVisibility, pipelineMenuRows } from "./pipeline-state.ts";
import { useMonitor } from "./hooks/use-monitor.ts";
import { usePipelineVisibility } from "./hooks/use-visibility.ts";
import {
  ageFacet,
  branchName,
  CoreActions,
  distinct,
  FilterList,
  matchesAge,
  matchesSearch,
  statusIcon,
  useFilters,
} from "./ui.tsx";

export default function Pipelines() {
  const { filters, change, selected } = useFilters();
  const { snapshot, loading, run, problem } = useMonitor();
  const { includeApproved, toggle } = usePipelineVisibility();
  const [search, setSearch] = useState("");
  const all = snapshot?.rows ?? [];
  const facets = [
    { key: "pipeline", title: "Pipeline", values: distinct(all.map((row) => row.pipeline)) },
    { key: "branch", title: "Branch", values: distinct(all.map((row) => branchName(row.branch))) },
    { key: "state", title: "Status", values: distinct(all.map((row) => row.state)) },
    { key: "result", title: "Result", values: distinct(all.map((row) => row.result)) },
    { key: "check", title: "Approval or Check Type", values: distinct(all.map((row) => row.check)) },
    { key: "action", title: "Action Required", values: ["Yes", "No"] },
    { key: "user", title: "Triggering User", values: distinct(all.map((row) => row.user)) },
    ageFacet,
  ];
  const rows = all.filter(
    (row) =>
      matchesPipelineVisibility(row, includeApproved) &&
      (!filters.pipeline || row.pipeline === filters.pipeline) &&
      (!filters.branch || branchName(row.branch) === filters.branch) &&
      (!filters.state || row.state === filters.state) &&
      (!filters.result || row.result === filters.result) &&
      (!filters.check || row.check === filters.check) &&
      (!filters.action || (actionStates.has(row.state) ? "Yes" : "No") === filters.action) &&
      (!filters.user || row.user === filters.user) &&
      matchesAge(row.date, filters.age) &&
      matchesSearch(search, row.title, row.pipeline, row.branch, row.user, row.kind, row.state, row.check),
  );
  const core = (
    <>
      <CoreActions run={() => void run()} project={snapshot?.projectUrl} reset={() => change("", "")} />
      <ActionPanel.Submenu title="Filters" icon={Icon.Filter}>
        <Action title={toggle.title} icon={Icon.Filter} onAction={toggle.onAction} />
      </ActionPanel.Submenu>
    </>
  );
  const sections = [
    ["Pipeline Runs, Approvals & Requests", pipelineMenuRows(rows, includeApproved)],
    ["Runs and Deployments", rows.filter((row) => row.kind !== "Pipeline" && !activePipeline(row))],
    ["All Pipeline Definitions", rows.filter((row) => row.kind === "Pipeline")],
  ] as const;
  return (
    <List
      isLoading={loading}
      filtering={false}
      onSearchTextChange={setSearch}
      searchBarPlaceholder="Search pipelines and requests"
      searchBarAccessory={<FilterList filters={filters} selected={selected} facets={facets} change={change} />}
    >
      <List.EmptyView
        icon={Icon.List}
        title={problem ? "Pipelines Unavailable" : "No Matching Pipeline Entries"}
        description={problem ?? "Try another filter or check that the PAT can read this project."}
        actions={<ActionPanel>{core}</ActionPanel>}
      />
      {sections.map(([title, entries]) => (
        <List.Section key={title} title={title} subtitle={`${entries.length}`}>
          {entries.map((row) => (
            <List.Item
              key={row.key}
              title={row.title}
              subtitle={row.check ?? row.kind}
              icon={statusIcon(row)}
              accessories={[
                ...(row.approvedByMe ? [{ text: `${actionStates.has(row.state) ? "✅ " : ""}Approved by you` }] : []),
                ...(row.user ? [{ text: row.user }] : []),
                ...(row.branch ? [{ text: branchName(row.branch) }] : []),
                { tag: row.state },
              ]}
              actions={
                <ActionPanel>
                  <Action.OpenInBrowser title="Open in Azure DevOps" url={row.url} />
                  {core}
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      ))}
      {problem || snapshot?.notes.length ? (
        <List.Section title="Refresh and Capabilities">
          {[...(problem ? [problem] : []), ...(snapshot?.notes ?? [])].map((note) => (
            <List.Item
              key={note}
              title={note}
              icon={Icon.Info}
              actions={
                <ActionPanel>
                  {core}
                  {note === problem && <Action.CopyToClipboard title="Copy Refresh Error" content={note} />}
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      ) : null}
    </List>
  );
}
