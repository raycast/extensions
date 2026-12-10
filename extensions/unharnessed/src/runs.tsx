import { Action, ActionPanel, Color, Icon, Keyboard, List, showInFinder } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import path from "path";
import { useEffect, useState } from "react";
import { isAttentionStatus, markSeen, wantsAttention } from "@/lib/attention";
import { RunActions } from "@/lib/components/RunActions";
import { RunDetail } from "@/lib/components/RunDetail";
import {
  KIND_LABEL,
  STATUS_LABEL,
  formatCost,
  formatDuration,
  formatTokens,
  oneLine,
  projectName,
  runDuration,
  runTokens,
  statusColor,
  statusIcon,
} from "@/lib/format";
import { openInVSCode } from "@/lib/handoff";
import { useRunningSessions, useRuns } from "@/lib/hooks";
import { displayPath, fileManagerName, samePathKey } from "@/lib/platform";
import type { RunView } from "@/lib/runs/types";
import type { SessionInfo } from "@/lib/sessions";

type StatusFilter = "all" | "active" | "attention" | "done";

/** The dropdown's value: a status filter, or `project:` followed by a project's path key. */
type Filter = StatusFilter | `project:${string}`;

const PROJECT_PREFIX = "project:";

function matchesStatus(run: RunView, filter: StatusFilter): boolean {
  if (filter === "active") return run.isActive;
  if (filter === "attention") return isAttentionStatus(run.status);
  if (filter === "done") return !run.isActive && !isAttentionStatus(run.status);
  return true;
}

interface Project {
  key: string;
  cwd: string;
  title: string;
}

/** Every project a run or a running session belongs to, named by folder (by path when two share a name). */
function projectsOf(cwds: string[]): Project[] {
  const byKey = new Map<string, string>();
  for (const cwd of cwds) if (cwd && !byKey.has(samePathKey(cwd))) byKey.set(samePathKey(cwd), cwd);
  const names = new Map<string, number>();
  for (const cwd of byKey.values()) names.set(path.basename(cwd), (names.get(path.basename(cwd)) ?? 0) + 1);
  return [...byKey.entries()]
    .map(([key, cwd]) => {
      const name = path.basename(cwd);
      return { key, cwd, title: (names.get(name) ?? 0) > 1 ? displayPath(cwd) : name };
    })
    .sort((a, b) => a.title.localeCompare(b.title));
}

export default function Runs() {
  const { data: runs = [], isLoading, revalidate } = useRuns();
  const { data: sessions = [], isLoading: sessionsLoading, revalidate: revalidateSessions } = useRunningSessions();
  const [filter, setFilter] = useState<Filter>("all");

  // Opening the list shows every run that ended badly, so the menu bar stops flagging them.
  useEffect(() => {
    markSeen(runs.filter((run) => wantsAttention(run)).map((run) => run.meta.id)).catch(() => undefined);
  }, [runs]);

  // A session a Raycast run started is already listed as that run.
  const runSessions = new Set(runs.map((run) => run.state?.sessionId).filter(Boolean));
  const elsewhere = sessions.filter((session) => !runSessions.has(session.id));
  const projects = projectsOf([...runs.map((run) => run.meta.cwd), ...elsewhere.map((session) => session.cwd)]);

  const project = filter.startsWith(PROJECT_PREFIX) ? filter.slice(PROJECT_PREFIX.length) : null;
  const status: StatusFilter = project === null ? (filter as StatusFilter) : "all";
  const inProject = (cwd: string) => project === null || samePathKey(cwd) === project;

  const shown = runs.filter((run) => inProject(run.meta.cwd) && matchesStatus(run, status));
  const active = shown.filter((run) => run.isActive);
  const others = shown.filter((run) => !run.isActive);
  const shownElsewhere =
    status === "all" || status === "active" ? elsewhere.filter((session) => inProject(session.cwd)) : [];

  const refresh = () => {
    revalidate();
    revalidateSessions();
  };

  const item = (run: RunView) => (
    <List.Item
      key={run.meta.id}
      icon={statusIcon(run.status)}
      title={oneLine(run.meta.objective, 70)}
      subtitle={projectName(run)}
      keywords={[run.meta.cwd, run.meta.kind, run.status]}
      accessories={[
        { tag: { value: STATUS_LABEL[run.status], color: statusColor(run.status) } },
        { text: KIND_LABEL[run.meta.kind] },
        { text: formatTokens(runTokens(run)), tooltip: `Cost ${formatCost(run.state?.usage.cost)}` },
        { text: formatDuration(runDuration(run)), tooltip: run.startedAt.toLocaleString() },
      ]}
      actions={
        <RunActions
          run={run}
          onChange={refresh}
          primary={<Action.Push title="Show Details" icon={Icon.Sidebar} target={<RunDetail runId={run.meta.id} />} />}
        />
      }
    />
  );

  return (
    <List
      isLoading={isLoading || sessionsLoading}
      searchBarPlaceholder="Search runs by objective or project"
      searchBarAccessory={
        <List.Dropdown tooltip="Filter runs" storeValue onChange={(value) => setFilter(value as Filter)}>
          <List.Dropdown.Section title="Status">
            <List.Dropdown.Item value="all" title="All Runs" icon={Icon.List} />
            <List.Dropdown.Item value="active" title="Running" icon={Icon.CircleProgress50} />
            <List.Dropdown.Item value="attention" title="Needs Attention" icon={Icon.ExclamationMark} />
            <List.Dropdown.Item value="done" title="Finished" icon={Icon.CheckCircle} />
          </List.Dropdown.Section>
          {projects.length > 0 && (
            <List.Dropdown.Section title="Project">
              {projects.map((entry) => (
                <List.Dropdown.Item
                  key={entry.key}
                  value={`${PROJECT_PREFIX}${entry.key}`}
                  title={entry.title}
                  icon={Icon.Folder}
                  keywords={[entry.cwd]}
                />
              ))}
            </List.Dropdown.Section>
          )}
        </List.Dropdown>
      }
    >
      <List.EmptyView
        icon={Icon.Terminal}
        title={runs.length || elsewhere.length ? "No runs match" : "No runs yet"}
        description="Start one with Start Goal, Autonomous Run or Quick Ask, or ask Raycast AI with @unharnessed."
      />
      <List.Section title="Running" subtitle={String(active.length)}>
        {active.map(item)}
      </List.Section>
      <List.Section title="Running Elsewhere" subtitle={String(shownElsewhere.length)}>
        {shownElsewhere.map((session) => (
          <ElsewhereItem key={session.file} session={session} onRefresh={refresh} />
        ))}
      </List.Section>
      <List.Section title="Recent" subtitle={String(others.length)}>
        {others.map(item)}
      </List.Section>
    </List>
  );
}

/** A session a live Unharnessed process outside Raycast holds: read from its session file, not supervised. */
function ElsewhereItem({ session, onRefresh }: { session: SessionInfo; onRefresh: () => void }) {
  const goal = session.goal && session.goal.status !== "idle" ? session.goal : null;
  const accessories: List.Item.Accessory[] = [
    {
      tag: { value: "Outside Raycast", color: Color.SecondaryText },
      tooltip: "Started outside Raycast: its progress comes from the session file, and it can't be stopped from here.",
    },
  ];
  if (goal) {
    accessories.push({
      text: formatTokens(goal.tokensUsed),
      tooltip: goal.tokenBudget
        ? `${(goal.tokensUsed ?? 0).toLocaleString("en-US")} of ${goal.tokenBudget.toLocaleString("en-US")} tokens`
        : undefined,
    });
  }
  accessories.push({
    text: formatDuration(Date.now() - session.createdAt.getTime()),
    tooltip: session.createdAt.toLocaleString(),
  });
  return (
    <List.Item
      icon={{ source: Icon.CircleProgress50, tintColor: Color.Blue }}
      title={oneLine(goal?.objective ?? session.title, 70)}
      subtitle={session.cwd ? path.basename(session.cwd) : "Unknown folder"}
      keywords={[session.cwd, session.id, "elsewhere"]}
      accessories={accessories}
      actions={
        <ActionPanel>
          <ActionPanel.Section>
            {session.cwd && (
              <Action
                title="Open Project in VS Code"
                icon={Icon.Code}
                onAction={() => openInVSCode(session.cwd).catch((error) => showFailureToast(error))}
              />
            )}
            <Action
              title={`Show Session File in ${fileManagerName}`}
              icon={Icon.Finder}
              onAction={() => showInFinder(session.file).catch((error) => showFailureToast(error))}
            />
          </ActionPanel.Section>
          <ActionPanel.Section>
            <Action.CopyToClipboard
              title="Copy Session ID"
              content={session.id}
              shortcut={Keyboard.Shortcut.Common.Copy}
            />
            {session.cwd && <Action.CopyToClipboard title="Copy Project Path" content={session.cwd} />}
            <Action
              title="Refresh"
              icon={Icon.ArrowClockwise}
              shortcut={Keyboard.Shortcut.Common.Refresh}
              onAction={onRefresh}
            />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}
