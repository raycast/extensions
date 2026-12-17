import { ActionPanel, List } from "@raycast/api";
import { useState } from "react";
import { useShell } from "./live.ts";
import { byActivity } from "./shell.ts";
import { ErrorView, Reconnecting, SessionActions, statusIcon } from "./views.tsx";

export default function Sessions() {
  const { data: shell, error } = useShell();
  const [show, setShow] = useState("active");
  if (error && !shell) return <ErrorView error={error} />;
  const sessions = (shell?.threads ?? []).filter((t) => t.archived === (show === "archived")).sort(byActivity);
  const projects = shell?.projects ?? [];
  return (
    <List
      isLoading={!shell}
      searchBarPlaceholder="Search sessions"
      searchBarAccessory={
        <List.Dropdown tooltip="Show" value={show} onChange={setShow}>
          <List.Dropdown.Item title="Active" value="active" />
          <List.Dropdown.Item title="Archived" value="archived" />
        </List.Dropdown>
      }
    >
      <Reconnecting error={error} />
      <List.EmptyView
        title={show === "archived" ? "No archived sessions" : "No sessions yet"}
        description="Start one with New Session."
      />
      {projects.map((project) => (
        <List.Section key={project.id} title={project.title} subtitle={project.root}>
          {sessions
            .filter((s) => s.project === project.id)
            .map((s) => (
              <List.Item
                key={s.id}
                icon={{ ...statusIcon[s.status], tooltip: s.status }}
                title={s.title}
                keywords={[project.title, s.id]}
                accessories={[
                  ...(s.open_decisions ? [{ tag: `${s.open_decisions} waiting` }] : []),
                  ...(s.queued_turns ? [{ text: `${s.queued_turns} queued` }] : []),
                  { date: new Date(s.last_activity_at) },
                ]}
                actions={
                  <ActionPanel>
                    <SessionActions session={s} />
                  </ActionPanel>
                }
              />
            ))}
        </List.Section>
      ))}
    </List>
  );
}
