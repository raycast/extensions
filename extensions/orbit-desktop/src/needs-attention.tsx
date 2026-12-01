import { useEffect, useState } from "react";
import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { ConnectionActions, projectIcon } from "./components/common.tsx";
import { readAttention, type AttentionProject } from "./lib/attention.ts";
import { projectDeepLink } from "./lib/orbit.ts";
import { connection } from "./hooks/use-orbit.ts";

export default function NeedsAttention() {
  const [rows, setRows] = useState<AttentionProject[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  const [filter, setFilter] = useState("attention");
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setRows([]);
    setLoading(true);
    setError(undefined);
    async function load() {
      try {
        await readAttention(await connection(), controller.signal, (rows) => {
          if (!controller.signal.aborted) setRows(rows);
        });
      } catch (error) {
        if (!controller.signal.aborted)
          setError(
            error instanceof Error
              ? error.message
              : "Could not read saved checks.",
          );
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [revision]);

  const refresh = () => setRevision((value) => value + 1);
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
          error ??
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
