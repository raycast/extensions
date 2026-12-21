import { Action, ActionPanel, Detail, Icon, Keyboard } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import {
  fetchMatchupPlayers,
  fetchSnapshot,
  formatPoints,
  MatchupPlayers,
  PlayerScore,
  PROVIDERS,
  resolveMatchup,
} from "../api/fantasy";
import { FantasyLeagueConfig } from "../lib/storage";
import { LeagueDetail } from "./LeagueDetail";

async function loadMatchup(league: FantasyLeagueConfig, teamId?: string) {
  const snap = await fetchSnapshot(league);
  const matchup = teamId ? snap.matchups.find((m) => m.sides.some((s) => s.teamId === teamId)) : undefined;
  const players: MatchupPlayers = matchup ? await fetchMatchupPlayers(league, snap, matchup) : {};
  return { url: snap.url, week: snap.week, sides: matchup ? resolveMatchup(matchup, snap, teamId) : [], players };
}

type Pair = [left?: PlayerScore, right?: PlayerScore];

/** Lines up both teams by lineup slot, leaving a gap where one team has nobody in it. */
function pairBySlot(left: PlayerScore[], right: PlayerScore[]): Pair[] {
  const slots = new Set([...left, ...right].map((p) => p.slot));
  return [...slots].flatMap((slot) =>
    zip(
      left.filter((p) => p.slot === slot),
      right.filter((p) => p.slot === slot),
    ),
  );
}

function zip(left: PlayerScore[], right: PlayerScore[]): Pair[] {
  return Array.from({ length: Math.max(left.length, right.length) }, (_, i) => [left[i], right[i]]);
}

const escape = (text: string) => text.replace(/[\\|*_`[\]<>~]/g, "\\$&");

function playerCell(p?: PlayerScore) {
  if (!p) return "–";
  const info = [p.position === p.slot ? undefined : p.position, p.proTeam].filter(Boolean).join(" · ");
  return info ? `${escape(p.name)} *${escape(info)}*` : escape(p.name);
}

/** The higher score of a pair is bold. */
function pointsCell(p?: PlayerScore, other?: PlayerScore) {
  if (p?.points === undefined) return "–";
  const text = p.points.toFixed(2);
  return p.points > (other?.points ?? 0) ? `**${text}**` : text;
}

function table(header: string[], pairs: Pair[], slotOf: (pair: Pair) => string) {
  const rows = pairs.map(([l, r]) => [
    playerCell(l),
    pointsCell(l, r),
    escape(slotOf([l, r])),
    pointsCell(r, l),
    playerCell(r),
  ]);
  return [header, [":--", "--:", ":-:", ":--", "--:"], ...rows].map((cells) => `| ${cells.join(" | ")} |`).join("\n");
}

function matchupMarkdown({ week, sides, players }: Awaited<ReturnType<typeof loadMatchup>>): string {
  const [me, opp] = sides;
  if (!me) return "# No matchup this week";
  const name = (side?: typeof me) => (side ? escape(side.team?.name ?? side.teamId) : "Bye");
  const left = players[me.teamId] ?? [];
  const right = opp ? (players[opp.teamId] ?? []) : [];
  if (left.length + right.length === 0) return "# No lineups yet";

  const starters = pairBySlot(
    left.filter((p) => p.starter),
    right.filter((p) => p.starter),
  );
  const bench = zip(
    left.filter((p) => !p.starter),
    right.filter((p) => !p.starter),
  );
  const header = [
    name(me),
    formatPoints(me.score),
    week ? `Wk ${week}` : "",
    opp ? formatPoints(opp.score) : "",
    name(opp),
  ];
  const projected =
    me.projected !== undefined && opp?.projected !== undefined
      ? `Projected: ${formatPoints(me.projected)} – ${formatPoints(opp.projected)}`
      : "";
  return [
    table(header, starters, ([l, r]) => l?.slot ?? r?.slot ?? ""),
    projected,
    bench.length ? `### Bench\n\n${table(["", "", "", "", ""], bench, () => "")}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** Side-by-side player scores for the current matchup of `teamId`, that team on the left. `isRoot`: shown as a command's first screen. */
export function MatchupDetail({
  league,
  teamId = league.myTeamId,
  isRoot = false,
}: {
  league: FantasyLeagueConfig;
  teamId?: string;
  isRoot?: boolean;
}) {
  const { data, isLoading, error, revalidate } = useCachedPromise(loadMatchup, [league, teamId]);

  const markdown = data
    ? matchupMarkdown(data)
    : error
      ? `# Couldn't load player scores\n\n${escape(error.message)}\n\nPress Enter to try again.`
      : "";

  return (
    <Detail
      isLoading={isLoading}
      navigationTitle={isRoot ? undefined : league.name}
      markdown={markdown}
      actions={
        <ActionPanel>
          <Action
            title={error && !data ? "Try Again" : "Refresh"}
            icon={Icon.ArrowClockwise}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={revalidate}
          />
          <Action.Push title="Show League" icon={Icon.List} target={<LeagueDetail league={league} />} />
          {data?.url && <Action.OpenInBrowser title={`Open in ${PROVIDERS[league.provider].title}`} url={data.url} />}
        </ActionPanel>
      }
    />
  );
}
