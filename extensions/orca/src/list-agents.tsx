import {
  Action,
  ActionPanel,
  Color,
  Icon,
  LaunchProps,
  List,
  closeMainWindow,
  getPreferenceValues,
  Keyboard,
  updateCommandMetadata,
} from "@raycast/api";
import { showFailureToast, useCachedPromise } from "@raycast/utils";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { useEffect, useMemo, useState } from "react";

import { agentInfo } from "./agents.ts";
import { ConversationView } from "./conversation-view.tsx";
import {
  AgentFilter,
  AgentRow,
  GroupBy,
  Section,
  StatusFilter,
  buildSections,
  execOrca,
  filterRows,
  isUnseen,
  loadAgents,
  projectNamer,
  sessionLabel,
  sessionTitle,
} from "./orca";

const execFileAsync = promisify(execFile);

/** The manifest subtitle; searching "orca" matches on it, so it has to come back. */
const EXTENSION_NAME = "Orca";

const STATUS_LABELS: Record<StatusFilter, string> = {
  waiting: "Waiting for Input",
  stopped: "Waiting & Finished",
  all: "All Agents",
};

const EMPTY_TITLES: Record<StatusFilter, string> = {
  waiting: "Nobody is waiting",
  stopped: "Nobody is waiting or finished",
  all: "No agents running",
};

const SECTION_TITLES: Record<Exclude<Section["kind"], "project">, string> = {
  waiting: "Waiting for input",
  unseen: "Finished, not seen",
  working: "Working",
  finished: "Finished",
  other: "Other terminals",
};

function sectionTitle(section: Section): string {
  return section.kind === "project"
    ? section.key
    : SECTION_TITLES[section.kind];
}

function sectionSubtitle(section: Section): string {
  const count = section.items.length;
  if (section.kind === "waiting") return `${count} blocked`;
  if (section.kind === "unseen") return `${count} new`;
  return `${count} ${count === 1 ? "terminal" : "terminals"}`;
}

/**
 * The icon is the row's state, whatever agent runs it: the agent has its own
 * tag on the right, and the state is what the list is read for.
 */
function stateIcon(row: AgentRow): {
  value: { source: Icon; tintColor: Color };
  tooltip: string;
} {
  if (row.state === "waiting")
    return {
      value: { source: Icon.QuestionMarkCircle, tintColor: Color.Red },
      tooltip: "Waiting for input",
    };
  if (isUnseen(row))
    return {
      value: { source: Icon.CheckCircle, tintColor: Color.Green },
      tooltip: "Finished, not seen",
    };
  if (row.state === "working")
    return {
      value: { source: Icon.CircleProgress50, tintColor: Color.Blue },
      tooltip: "Working",
    };
  if (row.state === "done")
    return {
      value: { source: Icon.CheckCircle, tintColor: Color.SecondaryText },
      tooltip: "Finished",
    };
  return {
    value: { source: Icon.Terminal, tintColor: Color.SecondaryText },
    tooltip: row.agentIdentity ? "No state from Orca" : "Shell",
  };
}

function shortBranch(branch?: string): string | undefined {
  if (!branch) return undefined;
  return branch.replace(/^refs\/heads\//, "");
}

/** "waiting 6m" reads better than a timestamp when the point is how long it has been stuck. */
function waitedFor(since?: number): string | undefined {
  if (!since) return undefined;
  const minutes = Math.floor((Date.now() - since) / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  return hours < 24
    ? `${hours}h ${minutes % 60}m`
    : `${Math.floor(hours / 24)}d`;
}

/** The task, the last reply, then the raw screen — in the order you need them. */
function detailMarkdown(row: AgentRow): string {
  const sections: string[] = [];

  if (row.prompt?.trim()) {
    sections.push(`**Task**\n\n${row.prompt.trim()}`);
  }
  if (row.lastAssistantMessage?.trim()) {
    sections.push(`**Last reply**\n\n${row.lastAssistantMessage.trim()}`);
  }
  if (row.preview?.trim()) {
    sections.push(`**Terminal**\n\n\`\`\`\n${row.preview.trim()}\n\`\`\``);
  } else if (!row.chat || sections.length === 0) {
    // A chat has no screen; what it said is already above.
    sections.push("_No recent output captured._");
  }

  return sections.join("\n\n---\n\n");
}

function stateTag(row: AgentRow): { value: string; color: Color } | undefined {
  if (row.state === "waiting") return { value: "waiting", color: Color.Red };
  if (row.state === "working") return { value: "working", color: Color.Green };
  if (row.state === "done")
    return { value: "done", color: Color.SecondaryText };
  return undefined;
}

export default function Command(
  props: LaunchProps<{ launchContext?: { status?: StatusFilter } }>,
) {
  const { orcaPath, agentFilter, groupBy } =
    getPreferenceValues<Preferences.ListAgents>();
  const [showDetail, setShowDetail] = useState(false);
  // The list opens on everything — blocked agents sit on top anyway, so the
  // full picture costs nothing. The dropdown narrows it from there.
  const [status, setStatus] = useState<StatusFilter>(
    props.launchContext?.status ?? "all",
  );

  const { isLoading, data, revalidate } = useCachedPromise(
    (path: string) => loadAgents(path, execOrca),
    [orcaPath],
    {
      initialData: [] as AgentRow[],
      keepPreviousData: true,
      failureToastOptions: {
        title: "Could not reach Orca",
        message:
          "Is the Orca app running? Check the CLI path in extension preferences.",
      },
    },
  );

  const rows = useMemo(() => data ?? [], [data]);

  // A blocked agent stays blocked until answered, so the list has to keep looking.
  useEffect(() => {
    const timer = setInterval(() => revalidate(), 5000);
    return () => clearInterval(timer);
  }, [revalidate]);

  // The live count belongs to the background command, which actually keeps it
  // fresh. Restoring the manifest subtitle drops any count an older build left
  // stuck here — and null would not do: it clears the row's subtitle entirely,
  // which also drops it out of a search for "orca".
  useEffect(() => {
    updateCommandMetadata({ subtitle: EXTENSION_NAME });
  }, []);

  const visible = useMemo(
    () => filterRows(rows, status, agentFilter as AgentFilter),
    [rows, status, agentFilter],
  );
  const sections = useMemo(
    () => buildSections(visible, (groupBy as GroupBy) ?? "project"),
    [visible, groupBy],
  );
  const projectOf = useMemo(() => projectNamer(visible), [visible]);

  const total = sections.reduce(
    (count, section) => count + section.items.length,
    0,
  );

  async function switchToTerminal(row: AgentRow) {
    try {
      await execOrca(orcaPath, [
        "terminal",
        "switch",
        "--terminal",
        row.handle,
        "--json",
      ]);
      await execFileAsync("/usr/bin/open", ["-b", "com.stablyai.orca"]);
      await closeMainWindow();
    } catch (error) {
      await showFailureToast(error, {
        title: "Could not switch to that terminal",
      });
    }
  }

  // Orca has no command to focus a chat, so this opens the worktree it is in.
  async function openWorktree(row: AgentRow) {
    try {
      await execOrca(orcaPath, [
        "worktree",
        "activate",
        "--worktree",
        `id:${row.worktreeId}`,
        "--json",
      ]);
      await execFileAsync("/usr/bin/open", ["-b", "com.stablyai.orca"]);
      await closeMainWindow();
    } catch (error) {
      await showFailureToast(error, {
        title: "Could not open that worktree",
      });
    }
  }

  // Orca keeps the unread dot per worktree, so this clears it for every pane there.
  async function markAsRead(row: AgentRow) {
    try {
      await execOrca(orcaPath, [
        "worktree",
        "set",
        "--worktree",
        `id:${row.worktreeId}`,
        "--read",
        "--json",
      ]);
      revalidate();
    } catch (error) {
      await showFailureToast(error, { title: "Could not mark as read" });
    }
  }

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={showDetail && total > 0}
      searchBarPlaceholder="Search agents by title, project or branch…"
      searchBarAccessory={
        <List.Dropdown
          tooltip="Show"
          value={status}
          onChange={(value) => setStatus(value as StatusFilter)}
        >
          <List.Dropdown.Item
            title={STATUS_LABELS.waiting}
            value="waiting"
            icon={{ source: Icon.CircleFilled, tintColor: Color.Red }}
          />
          <List.Dropdown.Item
            title={STATUS_LABELS.stopped}
            value="stopped"
            icon={Icon.Pause}
          />
          <List.Dropdown.Item
            title={STATUS_LABELS.all}
            value="all"
            icon={Icon.Person}
          />
        </List.Dropdown>
      }
    >
      <List.EmptyView
        icon={Icon.Dot}
        title={isLoading ? "Asking Orca…" : EMPTY_TITLES[status]}
        description={
          isLoading
            ? undefined
            : status === "all"
              ? "Orca has no panes of the types set in Agent Types."
              : `No agent matches "${STATUS_LABELS[status]}". Switch the dropdown to see the rest.`
        }
      />

      {sections.map((section) => (
        <List.Section
          key={`${section.kind}:${section.key}`}
          title={sectionTitle(section)}
          subtitle={sectionSubtitle(section)}
        >
          {section.items.map((row) => {
            const agent = row.agentIdentity;
            const branch = shortBranch(row.branch);
            const tag = stateTag(row);
            // Outside a project section rows come from everywhere, so they name
            // their project. Raycast puts nothing but the icon before the
            // title, so it goes with the branch — or, with the details pane
            // hiding the subtitle, back in front of the title.
            const project =
              section.kind === "project" ? undefined : projectOf(row);
            const waited =
              row.state === "waiting"
                ? waitedFor(row.stateStartedAt)
                : undefined;

            return (
              <List.Item
                key={row.handle}
                icon={stateIcon(row)}
                title={sessionLabel(row, showDetail ? project : undefined)}
                subtitle={
                  showDetail
                    ? undefined
                    : // Raycast has no branch icon, and a subtitle takes no
                      // images anyway; the glyph marks it as a branch.
                      [project, branch && `⎇ ${branch}`]
                        .filter(Boolean)
                        .join(" · ")
                }
                keywords={[
                  row.worktreePath,
                  agent ?? "shell",
                  branch ?? "",
                  row.state ?? "",
                  row.title ?? "",
                  row.prompt ?? "",
                ]}
                accessories={
                  showDetail
                    ? undefined
                    : [
                        ...(waited
                          ? [{ text: waited, tooltip: "Waiting for" }]
                          : []),
                        ...(row.orphaned
                          ? [{ tag: { value: "orphaned", color: Color.Red } }]
                          : []),
                        ...(row.connected
                          ? []
                          : [
                              {
                                tag: { value: "detached", color: Color.Yellow },
                              },
                            ]),
                        ...(agent
                          ? [
                              {
                                tag: {
                                  value: agent,
                                  color: agentInfo(agent).color,
                                },
                              },
                            ]
                          : []),
                      ]
                }
                detail={
                  <List.Item.Detail
                    markdown={detailMarkdown(row)}
                    metadata={
                      <List.Item.Detail.Metadata>
                        <List.Item.Detail.Metadata.TagList title="State">
                          <List.Item.Detail.Metadata.TagList.Item
                            text={row.state ?? "shell"}
                            color={tag?.color ?? Color.SecondaryText}
                          />
                          {row.connected ? null : (
                            <List.Item.Detail.Metadata.TagList.Item
                              text="detached"
                              color={Color.Yellow}
                            />
                          )}
                          {row.orphaned ? (
                            <List.Item.Detail.Metadata.TagList.Item
                              text="orphaned"
                              color={Color.Red}
                            />
                          ) : null}
                        </List.Item.Detail.Metadata.TagList>
                        {row.toolName ? (
                          <List.Item.Detail.Metadata.Label
                            title="Blocked on"
                            text={row.toolName}
                          />
                        ) : null}
                        {waited ? (
                          <List.Item.Detail.Metadata.Label
                            title="Waiting for"
                            text={waited}
                          />
                        ) : null}
                        <List.Item.Detail.Metadata.Separator />
                        <List.Item.Detail.Metadata.Label
                          title="Agent"
                          text={agent ?? "—"}
                          icon={
                            agent
                              ? {
                                  source: Icon.CircleFilled,
                                  tintColor: agentInfo(agent).color,
                                }
                              : undefined
                          }
                        />
                        <List.Item.Detail.Metadata.Label
                          title="Project"
                          text={projectOf(row)}
                        />
                        {branch ? (
                          <List.Item.Detail.Metadata.Label
                            title="Branch"
                            text={branch}
                          />
                        ) : null}
                        <List.Item.Detail.Metadata.Label
                          title="Path"
                          text={row.worktreePath}
                        />
                        <List.Item.Detail.Metadata.Label
                          title="Host"
                          text={row.executionHostId ?? "local"}
                        />
                        <List.Item.Detail.Metadata.Label
                          title="Last output"
                          text={
                            row.lastOutputAt
                              ? new Date(row.lastOutputAt).toLocaleString()
                              : "—"
                          }
                        />
                        <List.Item.Detail.Metadata.Label
                          title="Handle"
                          text={row.handle}
                        />
                      </List.Item.Detail.Metadata>
                    }
                  />
                }
                actions={
                  <ActionPanel>
                    <ActionPanel.Section>
                      {row.chat ? (
                        <Action
                          title="Open Worktree in Orca"
                          icon={Icon.ArrowRight}
                          onAction={() => openWorktree(row)}
                        />
                      ) : (
                        <Action
                          title="Switch to Terminal in Orca"
                          icon={Icon.ArrowRight}
                          onAction={() => switchToTerminal(row)}
                        />
                      )}
                      <Action
                        title={showDetail ? "Hide Details" : "Show Details"}
                        icon={Icon.Sidebar}
                        shortcut={{ modifiers: ["cmd"], key: "d" }}
                        onAction={() => setShowDetail((shown) => !shown)}
                      />
                      {row.unread ? (
                        <Action
                          title="Mark as Read"
                          icon={Icon.Eye}
                          shortcut={{ modifiers: ["cmd", "shift"], key: "r" }}
                          onAction={() => markAsRead(row)}
                        />
                      ) : null}
                      {row.orcaSessionId ? (
                        <Action.Push
                          title="Show Conversation"
                          icon={Icon.Message}
                          shortcut={{ modifiers: ["cmd", "shift"], key: "m" }}
                          target={
                            <ConversationView
                              sessionId={row.orcaSessionId}
                              navigationTitle={sessionTitle(row)}
                              author={agentInfo(agent).title}
                            />
                          }
                        />
                      ) : null}
                    </ActionPanel.Section>

                    <ActionPanel.Section>
                      <Action.CopyToClipboard
                        title={
                          row.chat
                            ? "Copy Agent Address"
                            : "Copy Terminal Handle"
                        }
                        content={row.handle}
                        shortcut={{ modifiers: ["cmd"], key: "c" }}
                      />
                      <Action.CopyToClipboard
                        title="Copy Worktree Path"
                        content={row.worktreePath}
                        shortcut={Keyboard.Shortcut.Common.Copy}
                      />
                      <Action.ShowInFinder path={row.worktreePath} />
                    </ActionPanel.Section>

                    <ActionPanel.Section>
                      <Action
                        title="Refresh"
                        icon={Icon.ArrowClockwise}
                        shortcut={Keyboard.Shortcut.Common.Refresh}
                        onAction={() => revalidate()}
                      />
                    </ActionPanel.Section>
                  </ActionPanel>
                }
              />
            );
          })}
        </List.Section>
      ))}
    </List>
  );
}
