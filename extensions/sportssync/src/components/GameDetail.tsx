import { Action, ActionPanel, Detail, Icon, Keyboard } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { BoxScore, BoxSide, fetchBoxScore, forgetBoxScore } from "../api/boxscore";
import { leagueByKey } from "../lib/leagues";
import { escapeMarkdown, markdownTable } from "../lib/markdown";

async function loadBoxScore(leagueKey: string, eventId: string) {
  const league = leagueByKey(leagueKey);
  if (!league) throw new Error("Unknown league");
  return fetchBoxScore(league, eventId);
}

function boxScoreMarkdown(box: BoxScore): string {
  const { away, home } = box;
  const started = box.state !== "pre";
  const periods = Math.max(away.periods.length, home.periods.length);
  const teamRow = (s: BoxSide) => [
    `${s.logo ? `<img src="${s.logo}" width="20" height="20"> ` : ""}**${escapeMarkdown(s.name)}**`,
    s.record ?? "",
    ...(started ? [...Array.from({ length: periods }, (_, i) => s.periods[i] ?? "–"), `**${s.score ?? "–"}**`] : []),
  ];
  const header = [
    "Team",
    "Record",
    ...(started ? [...Array.from({ length: periods }, (_, i) => `${i + 1}`), "T"] : []),
  ];

  return [
    `### ${escapeMarkdown([box.detail, box.venue].filter(Boolean).join(" · "))}`,
    markdownTable(header, [":--", ...header.slice(1).map(() => ":-:")], [teamRow(away), teamRow(home)]),
    box.goals.map((g) => `- ${escapeMarkdown(g)}`).join("\n"),
    ...box.players.map((t) =>
      markdownTable(
        [escapeMarkdown(t.title), ...t.columns],
        [":--", ...t.columns.map(() => "--:")],
        t.rows.map((r) => [escapeMarkdown(r.player), ...r.stats.map(escapeMarkdown)]),
      ),
    ),
    box.teamStats.length
      ? markdownTable(
          [started ? "Team stats" : "Season averages", away.abbreviation, home.abbreviation].map(escapeMarkdown),
          [":--", "--:", "--:"],
          box.teamStats.map((row) => row.map(escapeMarkdown)),
        )
      : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** Box score for one game, or records and season averages before it starts. `isRoot`: shown as a command's first screen. */
export function GameDetail({
  leagueKey,
  eventId,
  isRoot = false,
}: {
  leagueKey: string;
  eventId: string;
  isRoot?: boolean;
}) {
  const { data, isLoading, error, revalidate } = useCachedPromise(loadBoxScore, [leagueKey, eventId]);

  const refresh = () => {
    const league = leagueByKey(leagueKey);
    if (league) forgetBoxScore(league, eventId);
    revalidate();
  };

  const markdown = data
    ? boxScoreMarkdown(data)
    : error
      ? `# Couldn't load this game\n\n${escapeMarkdown(error.message)}\n\nPress Enter to try again.`
      : "";

  return (
    <Detail
      isLoading={isLoading}
      navigationTitle={isRoot || !data ? undefined : `${data.away.abbreviation} @ ${data.home.abbreviation}`}
      markdown={markdown}
      actions={
        <ActionPanel>
          <Action
            title={error && !data ? "Try Again" : "Refresh"}
            icon={Icon.ArrowClockwise}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={refresh}
          />
          {data?.url && <Action.OpenInBrowser title="Open Game on ESPN" url={data.url} />}
        </ActionPanel>
      }
    />
  );
}
