import { Action, ActionPanel, Detail, Icon, List } from "@raycast/api";
import { useState } from "react";

import { historyNotice } from "./api/parse";
import { fetchGuildReport, fetchGuilds, searchGuilds } from "./api/promethee";
import type { GuildSearchResult, GuildStanding } from "./api/types";
import { DisconnectAction, ErrorList } from "./components/feedback";
import { formatTimestamp } from "./lib/dates";
import { formatDuration } from "./lib/format";
import { useAsyncData } from "./lib/use-async";

export default function Command() {
  const [nonce, setNonce] = useState(0);
  const state = useAsyncData(`guilds:${nonce}`, () => fetchGuilds());
  if (state.error) return <ErrorList error={state.error} onRetry={() => setNonce((value) => value + 1)} />;

  const guilds = state.data?.guilds ?? [];
  const notice = state.data ? historyNotice(state.data.history, formatTimestamp) : undefined;

  return (
    <List isLoading={state.isLoading} navigationTitle="My Guilds" searchBarPlaceholder="Search your guilds">
      {notice ? (
        <List.Section title="Plan">
          <List.Item icon={Icon.Info} title={notice} />
        </List.Section>
      ) : null}
      {guilds.length === 0 && !state.isLoading ? (
        <List.EmptyView
          title="No guilds yet"
          description="Join a guild in Promethee, or search public guilds."
          actions={
            <ActionPanel>
              <Action.Push title="Search Guilds" icon={Icon.MagnifyingGlass} target={<SearchGuilds />} />
              <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={() => setNonce((value) => value + 1)} />
            </ActionPanel>
          }
        />
      ) : (
        <List.Section title="Guilds">
          {guilds.map((guild) => (
            <List.Item
              key={guild.id}
              title={guild.name}
              icon={Icon.TwoPeople}
              accessories={[
                ...(guild.weeklyRank != null
                  ? [{ text: `Week #${guild.weeklyRank}`, tooltip: "Guild rank this week" }]
                  : []),
                ...(guild.userRank != null ? [{ text: `You #${guild.userRank}`, tooltip: "Your rank this week" }] : []),
              ]}
              actions={
                <ActionPanel>
                  <Action.Push title="Show Guild Report" icon={Icon.BarChart} target={<GuildDetail guild={guild} />} />
                  <Action.Push title="Search Guilds" icon={Icon.MagnifyingGlass} target={<SearchGuilds />} />
                  <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={() => setNonce((value) => value + 1)} />
                  <DisconnectAction onDone={() => setNonce((value) => value + 1)} />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      )}
    </List>
  );
}

function GuildDetail({ guild }: { guild: GuildStanding }) {
  const [nonce, setNonce] = useState(0);
  const state = useAsyncData(`${guild.id}:${nonce}`, () => fetchGuildReport(guild.id));
  if (state.error) return <ErrorList error={state.error} onRetry={() => setNonce((value) => value + 1)} />;
  const report = state.data;
  const notice = report ? historyNotice(report.history, formatTimestamp) : undefined;
  const lines = [
    notice ? `> ${notice}` : "",
    `# ${report?.name || guild.name}`,
    report?.totalFocusSeconds != null ? `Focus: ${formatDuration(report.totalFocusSeconds)}` : "",
    report?.activeMembers != null ? `Active members: ${report.activeMembers}` : "",
    report?.userRank != null
      ? `Your rank: ${report.userRank}`
      : guild.userRank != null
        ? `Your rank: ${guild.userRank}`
        : "",
    report?.trend ? `Trend: ${report.trend}` : "",
    "",
    "## Top Members",
    ...(report?.members.length
      ? report.members.map(
          (member) =>
            `- ${member.rank != null ? `#${member.rank} ` : ""}${member.name}${member.focusSeconds != null ? ` · ${formatDuration(member.focusSeconds)}` : ""}`
        )
      : ["No member totals for this week."]),
    "",
    "## Top Apps",
    ...(report?.apps.length
      ? report.apps.map((app) => `- ${app.name}${app.seconds != null ? ` · ${formatDuration(app.seconds)}` : ""}`)
      : ["No app totals for this week."]),
  ];
  return (
    <Detail
      isLoading={state.isLoading}
      navigationTitle={guild.name}
      markdown={lines.filter((line) => line !== undefined).join("\n")}
      actions={
        <ActionPanel>
          <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={() => setNonce((value) => value + 1)} />
        </ActionPanel>
      }
    />
  );
}

function SearchGuilds() {
  const [query, setQuery] = useState("");
  const [nonce, setNonce] = useState(0);
  const trimmed = query.trim();
  const state = useAsyncData(`${trimmed}:${nonce}`, () =>
    trimmed.length < 2 ? Promise.resolve([]) : searchGuilds(trimmed)
  );
  return (
    <List
      isLoading={state.isLoading && trimmed.length >= 2}
      navigationTitle="Search Guilds"
      searchBarPlaceholder="Search guilds"
      onSearchTextChange={setQuery}
      throttle
    >
      {state.error ? (
        <List.EmptyView
          title="Could not search guilds"
          description="Try again in a moment."
          actions={
            <ActionPanel>
              <Action title="Retry" onAction={() => setNonce((n) => n + 1)} />
            </ActionPanel>
          }
        />
      ) : trimmed.length < 2 ? (
        <List.EmptyView title="Search Guilds" description="Type at least 2 characters." />
      ) : state.data?.length ? (
        <List.Section title="Results">
          {state.data.map((guild) => (
            <SearchItem key={guild.id} guild={guild} />
          ))}
        </List.Section>
      ) : state.isLoading ? null : (
        <List.EmptyView title="No guilds found" description="Try a different name." />
      )}
    </List>
  );
}

function SearchItem({ guild }: { guild: GuildSearchResult }) {
  return (
    <List.Item
      title={guild.name}
      subtitle={guild.description}
      accessories={[
        ...(guild.memberCount != null ? [{ text: `${guild.memberCount} members` }] : []),
        ...(guild.joinPolicy ? [{ text: guild.joinPolicy.replaceAll("_", " ") }] : []),
      ]}
      actions={
        <ActionPanel>
          <Action.Push
            title="Show Guild Report"
            icon={Icon.BarChart}
            target={<GuildDetail guild={{ id: guild.id, name: guild.name }} />}
          />
        </ActionPanel>
      }
    />
  );
}
