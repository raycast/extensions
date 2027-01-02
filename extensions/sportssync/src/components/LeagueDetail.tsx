import { Action, ActionPanel, Color, Icon, Image, List, showToast, Toast, Keyboard } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import {
  fetchSnapshot,
  formatPoints,
  FantasyTeam,
  recordString,
  resolveMatchup,
  ResolvedSide,
  sortStandings,
} from "../api/fantasy";
import { FantasyLeagueConfig, updateFantasyLeague } from "../lib/storage";
import { MatchupDetail } from "./MatchupDetail";

export function avatar(url?: string): Image.ImageLike {
  return url ? { source: url, mask: Image.Mask.Circle, fallback: Icon.Person } : Icon.Person;
}

function sideLabel(s: ResolvedSide) {
  return `${s.team?.name ?? s.teamId} ${formatPoints(s.score)}`;
}

export function LeagueDetail({
  league: initial,
  onChange,
  isRoot = false,
}: {
  league: FantasyLeagueConfig;
  onChange?: () => void;
  /** Shown as a command's first screen */
  isRoot?: boolean;
}) {
  const [league, setLeague] = useState(initial);
  const {
    data: snap,
    isLoading,
    error,
    revalidate,
  } = useCachedPromise(fetchSnapshot, [league], {
    keepPreviousData: true,
  });

  const setMyTeam = async (team: FantasyTeam) => {
    const updated = { ...league, myTeamId: team.id };
    await updateFantasyLeague(updated);
    setLeague(updated);
    onChange?.();
    await showToast({ style: Toast.Style.Success, title: `${team.name} is now your team` });
  };

  const common = (
    <>
      {snap?.url && <Action.OpenInBrowser title="Open League" url={snap.url} />}
      <Action
        title="Refresh"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={revalidate}
      />
    </>
  );

  const standings = snap ? sortStandings(snap.teams) : [];
  const matchups = snap
    ? [...snap.matchups].sort(
        (a, b) =>
          Number(b.sides.some((s) => s.teamId === league.myTeamId)) -
          Number(a.sides.some((s) => s.teamId === league.myTeamId)),
      )
    : [];

  return (
    <List
      isLoading={isLoading}
      navigationTitle={isRoot ? undefined : (snap?.leagueName ?? league.name)}
      searchBarPlaceholder="Filter matchups and teams"
    >
      {error && !snap && (
        <List.EmptyView
          icon={{ source: Icon.Warning, tintColor: Color.Orange }}
          title="Couldn't load league"
          description={error.message}
          actions={<ActionPanel>{common}</ActionPanel>}
        />
      )}
      <List.Section title={snap?.week ? `Week ${snap.week} Matchups` : "Matchups"}>
        {matchups.map((m) => {
          const sides = resolveMatchup(m, snap!, league.myTeamId);
          const [a, b] = sides;
          const mine = sides.some((s) => s.teamId === league.myTeamId);
          const leading = a && b && a.score !== b.score ? (a.score > b.score ? a : b) : undefined;
          return (
            <List.Item
              key={m.id}
              icon={avatar(a?.team?.avatar)}
              title={a ? sideLabel(a) : ""}
              subtitle={b ? `vs ${sideLabel(b)}` : "Bye"}
              accessories={[
                ...(mine ? [{ tag: { value: "You", color: Color.Blue } }] : []),
                ...(a?.projected !== undefined && b?.projected !== undefined
                  ? [{ text: `Proj ${formatPoints(a.projected)}–${formatPoints(b.projected)}` }]
                  : []),
                ...(leading ? [{ icon: Icon.ArrowUp, text: leading.team?.name ?? "", tooltip: "Leading" }] : []),
              ]}
              actions={
                <ActionPanel>
                  {a && (
                    <Action.Push
                      title="Show Player Scores"
                      icon={Icon.Person}
                      target={<MatchupDetail league={league} teamId={a.teamId} />}
                    />
                  )}
                  {common}
                </ActionPanel>
              }
            />
          );
        })}
      </List.Section>
      <List.Section title="Standings">
        {standings.map((t, i) => (
          <List.Item
            key={t.id}
            icon={avatar(t.avatar)}
            title={`${i + 1}. ${t.name}`}
            subtitle={t.owner && t.owner !== t.name ? t.owner : undefined}
            accessories={[
              ...(t.id === league.myTeamId ? [{ tag: { value: "You", color: Color.Blue } }] : []),
              { text: `${formatPoints(t.pointsFor)} PF`, tooltip: "Points for" },
              { tag: recordString(t) },
            ]}
            actions={
              <ActionPanel>
                {t.id !== league.myTeamId && (
                  <Action title="Set as My Team" icon={Icon.Person} onAction={() => setMyTeam(t)} />
                )}
                {common}
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    </List>
  );
}
