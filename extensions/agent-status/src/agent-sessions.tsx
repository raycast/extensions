import { Action, ActionPanel, Detail, Icon, List } from "@raycast/api";
import { useState } from "react";
import { AgentConnections } from "./agent-connections";
import { SessionActions } from "./session-actions";
import { useSessionTitles } from "./session-catalog";
import {
  byPriority,
  byRecent,
  conversationTitle,
  day,
  sessionTitle,
  sources,
  stateIcon,
  stateLabel,
  states,
  useSessions,
} from "./status";
export default function AgentSessions() {
  const { sessions, loading, error, reload } = useSessions(7 * day);
  const titles = useSessionTitles();
  const [sort, setSort] = useState("recent");
  const [search, setSearch] = useState("");
  const tokens = search.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const visible = sessions
    .filter((item) => {
      const text = [
        conversationTitle(item, titles),
        item.project,
        item.kind,
        sources[item.surface],
        states[item.state].label,
        stateLabel(item),
        item.sessionRef,
      ]
        .join(" ")
        .toLowerCase();
      return tokens.every((token) => text.includes(token));
    })
    .sort(sort === "priority" ? byPriority : byRecent);

  function inboxActions() {
    return (
      <>
        <Action.Push
          title={
            sessions.length ? "Manage Agent Connections" : "Connect Agents"
          }
          icon={Icon.Link}
          target={<AgentConnections />}
        />
        <Action
          title="Refresh Status"
          onAction={reload}
          icon={Icon.ArrowClockwise}
        />
      </>
    );
  }

  return (
    <List
      isLoading={loading}
      filtering={false}
      onSearchTextChange={setSearch}
      searchBarPlaceholder="Search sessions by title, project, agent, or status"
      searchBarAccessory={
        <List.Dropdown tooltip="Sort Sessions" value={sort} onChange={setSort}>
          <List.Dropdown.Item
            title="Most Recent"
            value="recent"
            icon={Icon.Clock}
          />
          <List.Dropdown.Item
            title="Priority"
            value="priority"
            icon={Icon.ExclamationMark}
          />
        </List.Dropdown>
      }
      actions={<ActionPanel>{inboxActions()}</ActionPanel>}
    >
      <List.EmptyView
        title={
          error
            ? "Could not read agent status"
            : search
              ? "No matching sessions"
              : "No tracked sessions"
        }
        description={
          error
            ? "Use Refresh Status to try again."
            : search
              ? "Try a different title, project, agent, or status."
              : "Use Connect Agents to install hooks, then start a local session."
        }
      />
      <List.Section
        title={sort === "priority" ? "By Priority" : "Most Recent"}
        subtitle={String(visible.length)}
      >
        {visible.map((item) => {
          const name = conversationTitle(item, titles) || sessionTitle(item);
          const source = sources[item.surface];
          const description = [
            item.project === name ? undefined : item.project,
            source,
          ]
            .filter(Boolean)
            .join(" · ");
          return (
            <List.Item
              key={item.id}
              id={item.id}
              title={{ value: name, tooltip: name }}
              subtitle={name === source ? undefined : description}
              icon={stateIcon(item.state)}
              accessories={[
                {
                  tag: {
                    value: stateLabel(item),
                    color: states[item.state].color,
                  },
                },
                {
                  date: new Date(item.updatedAt),
                  tooltip: "Last status update",
                },
              ]}
              actions={
                <ActionPanel>
                  <SessionActions session={item} />
                  <Action.Push
                    title="View Session Details"
                    icon={Icon.Info}
                    shortcut={{ modifiers: ["cmd"], key: "i" }}
                    target={
                      <Detail
                        navigationTitle={name}
                        markdown=""
                        metadata={
                          <Detail.Metadata>
                            <Detail.Metadata.Label
                              title="Session"
                              text={name}
                            />
                            <Detail.Metadata.Label
                              title="Agent"
                              text={source}
                            />
                            {item.project && (
                              <Detail.Metadata.Label
                                title="Project"
                                text={item.project}
                              />
                            )}
                            <Detail.Metadata.Label
                              title="Status"
                              text={stateLabel(item)}
                              icon={stateIcon(item.state)}
                            />
                            <Detail.Metadata.Label
                              title="Last Updated"
                              text={new Date(item.updatedAt).toLocaleString()}
                            />
                          </Detail.Metadata>
                        }
                        actions={
                          <ActionPanel>
                            <SessionActions session={item} />
                          </ActionPanel>
                        }
                      />
                    }
                  />
                  {inboxActions()}
                </ActionPanel>
              }
            />
          );
        })}
      </List.Section>
    </List>
  );
}
