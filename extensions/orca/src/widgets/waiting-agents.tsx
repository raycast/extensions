import {
  Action,
  ActionPanel,
  Icon,
  LaunchType,
  Widget,
  getPreferenceValues,
  launchCommand,
} from "@raycast/api";
import { showFailureToast, useCachedPromise } from "@raycast/utils";
import { useEffect } from "react";

import {
  focusRow,
  focusTitle,
  markRowAsRead,
  stateIcon,
  waitedFor,
} from "../agent-row.ts";
import {
  AgentFilter,
  AgentRow,
  SLOW_CALL,
  StatusFilter,
  attentionRows,
  canMarkAsRead,
  execOrca,
  filterRows,
  loadAgents,
  projectNamer,
  sessionTitle,
  summarize,
} from "../orca.ts";

/** Raycast shows no more than this on one card. */
const MAX_ITEMS = 12;

const REFRESH_MS = 5000;

async function openList() {
  try {
    await launchCommand({
      name: "list-agents",
      type: LaunchType.UserInitiated,
      context: { status: "all" satisfies StatusFilter },
    });
  } catch (error) {
    // Throws when List All Agents has been disabled in Raycast's settings.
    await showFailureToast(error, { title: "Could not open List All Agents" });
  }
}

export default function WaitingAgents() {
  const { orcaPath, agentFilter } =
    getPreferenceValues<Preferences.Widgets.WaitingAgents>();

  const { isLoading, data, error, revalidate } = useCachedPromise(
    // Raycast fails a run after 30 seconds, so a stuck Orca has to give up first.
    (path: string) =>
      loadAgents(path, (cli, args) => execOrca(cli, args, SLOW_CALL)),
    [orcaPath],
    {
      initialData: [] as AgentRow[],
      keepPreviousData: true,
      // The card says it instead: a widget may not show a toast on its own.
      onError: () => {},
    },
  );

  // Only runs while the card is on screen; the manifest interval covers the
  // rest. Counting from the last answer keeps a slow Orca from piling up calls.
  useEffect(() => {
    if (isLoading) return;
    const timer = setTimeout(() => revalidate(), REFRESH_MS);
    return () => clearTimeout(timer);
  }, [isLoading, revalidate]);

  // With Orca gone the cached rows are history, not agents to switch to.
  const rows = error
    ? []
    : filterRows(data ?? [], "all", agentFilter as AgentFilter);
  const items = attentionRows(rows).slice(0, MAX_ITEMS);
  const projectOf = projectNamer(rows);

  const listActions = (
    <ActionPanel.Section>
      <Action title="List All Agents" icon={Icon.List} onAction={openList} />
      <Action
        title="Refresh"
        icon={Icon.ArrowClockwise}
        onAction={() => revalidate()}
      />
    </ActionPanel.Section>
  );

  return (
    <Widget.List
      layout="rows"
      isLoading={isLoading}
      actions={<ActionPanel>{listActions}</ActionPanel>}
    >
      {error ? (
        <Widget.EmptyState
          title="Could not reach Orca"
          subtitle={error.message}
        />
      ) : (
        <Widget.EmptyState
          title="Nobody is waiting"
          subtitle={summarize(rows, "counts") ?? "No agents working"}
        />
      )}
      {items.map((row) => {
        const waiting = row.state === "waiting";
        const since = waitedFor(row.stateStartedAt);
        return (
          <Widget.List.Item
            key={row.handle}
            id={row.handle}
            icon={stateIcon(row)}
            title={sessionTitle(row)}
            subtitle={projectOf(row)}
            accessories={
              since
                ? [
                    {
                      text: since,
                      tooltip: !waiting
                        ? "Since it finished"
                        : row.toolName
                          ? `Waiting on ${row.toolName}`
                          : "Waiting for",
                    },
                  ]
                : undefined
            }
            actions={
              <ActionPanel>
                <ActionPanel.Section>
                  <Action
                    title={focusTitle(row)}
                    icon={Icon.ArrowRight}
                    onAction={() => focusRow(orcaPath, row)}
                  />
                  {canMarkAsRead(row) ? (
                    <Action
                      title="Mark as Read"
                      icon={Icon.Eye}
                      onAction={async () => {
                        if (await markRowAsRead(orcaPath, row)) revalidate();
                      }}
                    />
                  ) : null}
                </ActionPanel.Section>
                {listActions}
              </ActionPanel>
            }
          />
        );
      })}
    </Widget.List>
  );
}
