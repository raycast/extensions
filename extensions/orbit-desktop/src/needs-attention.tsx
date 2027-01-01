import { useRef, useState } from "react";
import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { ConnectionActions, projectIcon } from "./components/common.tsx";
import { readAttention, type AttentionProject } from "./lib/attention.ts";
import { projectDeepLink } from "./lib/orbit.ts";
import { connection } from "./hooks/use-orbit.ts";

export default function NeedsAttention() {
  const [rows, setRows] = useState<AttentionProject[]>([]);
  const abortable = useRef<AbortController | null>(null);
  const [filter, setFilter] = useState("attention");
  const {
    isLoading: loading,
    error,
    revalidate: refresh,
  } = usePromise(
    async () => {
      const signal = abortable.current?.signal;
      return readAttention(await connection(), signal, (rows) => {
        if (!signal?.aborted) setRows(rows);
      });
    },
    [],
    {
      abortable,
      onWillExecute: () => setRows([]),
      failureToastOptions: { title: "Could Not Read Saved Checks" },
    },
  );
  const visible = rows.filter(({ summary, error }) =>
    filter === "security"
      ? summary.security > 0
      : filter === "outdated"
        ? summary.outdated > 0
        : filter === "incomplete"
          ? summary.incomplete || error
          : summary.security > 0 ||
            summary.outdated > 0 ||
            summary.incomplete ||
            error,
  );
  return (
    <List
      isLoading={loading}
      searchBarPlaceholder="Search projects needing attention"
      searchBarAccessory={
        <List.Dropdown tooltip="Findings" value={filter} onChange={setFilter}>
          <List.Dropdown.Item title="All Attention Items" value="attention" />
          <List.Dropdown.Item title="Security Findings" value="security" />
          <List.Dropdown.Item title="Outdated Packages" value="outdated" />
          <List.Dropdown.Item title="Incomplete Checks" value="incomplete" />
        </List.Dropdown>
      }
    >
      <List.EmptyView
        title={
          error
            ? "Could Not Load Checks"
            : loading
              ? "Loading Saved Checks"
              : "No Matching Attention Items"
        }
        description={
          error?.message ??
          "Uses Orbit's saved dependency checks. Run or refresh checks in Orbit."
        }
        actions={
          <ActionPanel>
            <ConnectionActions refresh={refresh} />
          </ActionPanel>
        }
      />
      {visible.map(({ project, summary, error }) => (
        <List.Item
          key={project.id}
          title={project.name}
          subtitle={
            error ??
            (summary.incomplete
              ? "Some checks are missing, stale, or incomplete"
              : summary.checkedAt
                ? `Last checked ${new Date(summary.checkedAt).toLocaleDateString()}`
                : undefined)
          }
          icon={projectIcon(project)}
          accessories={[
            ...(summary.security
              ? [
                  {
                    tag: {
                      value: `${summary.security} security`,
                      color: Color.Red,
                    },
                  },
                ]
              : []),
            ...(summary.outdated
              ? [
                  {
                    tag: {
                      value: `${summary.outdated} outdated`,
                      color: Color.Orange,
                    },
                  },
                ]
              : []),
            ...(summary.incomplete
              ? [
                  {
                    icon: {
                      source: Icon.ExclamationMark,
                      tintColor: Color.Orange,
                    },
                    tooltip: "Checks need updating in Orbit",
                  },
                ]
              : []),
          ]}
          actions={
            <ActionPanel>
              <Action.Open
                title="Open Dependencies in Orbit"
                target={projectDeepLink(project.id, {
                  kind: "dependencies",
                  filter:
                    filter === "security" || filter === "outdated"
                      ? filter
                      : "attention",
                })}
              />
              {!!summary.security && (
                <Action.Open
                  title="Open Security Findings"
                  target={projectDeepLink(project.id, {
                    kind: "dependencies",
                    filter: "security",
                  })}
                />
              )}
              {!!summary.outdated && (
                <Action.Open
                  title="Open Outdated Packages"
                  target={projectDeepLink(project.id, {
                    kind: "dependencies",
                    filter: "outdated",
                  })}
                />
              )}
              <ConnectionActions refresh={refresh} />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
