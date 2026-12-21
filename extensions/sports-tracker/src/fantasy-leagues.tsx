import { Action, ActionPanel, Alert, Color, confirmAlert, Icon, LaunchProps, List, Keyboard } from "@raycast/api";
import { getFavicon, useCachedPromise } from "@raycast/utils";
import AddFantasyLeague from "./add-fantasy-league";
import {
  fetchSnapshot,
  FantasySnapshot,
  formatPoints,
  findMatchup,
  PROVIDERS,
  recordString,
  resolveMatchup,
} from "./api/fantasy";
import { LeagueDetail } from "./components/LeagueDetail";
import { MatchupDetail } from "./components/MatchupDetail";
import { useFantasyLeagues } from "./lib/hooks";
import { FantasyLaunchContext } from "./lib/launch";
import { FantasyLeagueConfig, removeFantasyLeague } from "./lib/storage";

async function loadSnapshots(leagues: FantasyLeagueConfig[]) {
  const results = await Promise.all(
    leagues.map(async (l) => {
      try {
        return [l.key, await fetchSnapshot(l)] as const;
      } catch (e) {
        return [l.key, { error: e instanceof Error ? e.message : String(e) }] as const;
      }
    }),
  );
  return Object.fromEntries(results) as Record<string, FantasySnapshot | { error: string }>;
}

/** Widgets and the menu bar launch this command with a league to show right away. */
export default function Command({ launchContext }: LaunchProps<{ launchContext?: FantasyLaunchContext }>) {
  return launchContext?.leagueKey ? <LaunchedLeague {...launchContext} /> : <FantasyLeagues />;
}

function LaunchedLeague({ leagueKey, view }: FantasyLaunchContext) {
  const { data: leagues, isLoading } = useFantasyLeagues();
  const league = leagues?.find((l) => l.key === leagueKey);
  if (league) {
    return view === "league" ? <LeagueDetail league={league} isRoot /> : <MatchupDetail league={league} isRoot />;
  }
  return isLoading ? <List isLoading /> : <FantasyLeagues />;
}

function FantasyLeagues() {
  const { data: leagues = [], isLoading, revalidate: reloadLeagues } = useFantasyLeagues();
  const {
    data: snaps = {},
    isLoading: loadingSnaps,
    revalidate: reloadSnaps,
  } = useCachedPromise(loadSnapshots, [leagues], { execute: leagues.length > 0, keepPreviousData: true });

  const addAction = (
    <Action.Push
      title="Add Fantasy League"
      icon={Icon.Plus}
      shortcut={Keyboard.Shortcut.Common.New}
      target={<AddFantasyLeague onAdded={reloadLeagues} />}
    />
  );

  const byProvider = Object.keys(PROVIDERS).map((p) => [p, leagues.filter((l) => l.provider === p)] as const);

  return (
    <List isLoading={isLoading || loadingSnaps} searchBarPlaceholder="Filter your leagues">
      <List.EmptyView
        icon={Icon.Trophy}
        title="No fantasy leagues yet"
        description="Add a league from Sleeper, ESPN, Yahoo or Fleaflicker."
        actions={<ActionPanel>{addAction}</ActionPanel>}
      />
      {byProvider.map(([provider, list]) => (
        <List.Section key={provider} title={PROVIDERS[provider as keyof typeof PROVIDERS].title}>
          {list.map((l) => {
            const s = snaps[l.key];
            const snap = s && !("error" in s) ? s : undefined;
            const me = snap?.teams.find((t) => t.id === l.myTeamId);
            const m = snap ? findMatchup(snap, l.myTeamId) : undefined;
            const sides = m && snap ? resolveMatchup(m, snap, l.myTeamId) : [];
            const [mine, opp] = sides;
            const accessories: List.Item.Accessory[] = [];
            if (mine && opp) {
              const diff = mine.score - opp.score;
              accessories.push({
                tag: {
                  value: `${formatPoints(mine.score)}–${formatPoints(opp.score)}`,
                  color: diff > 0 ? Color.Green : diff < 0 ? Color.Red : Color.SecondaryText,
                },
                tooltip: `vs ${opp.team?.name ?? "opponent"}`,
              });
            }
            if (me) accessories.push({ text: recordString(me), tooltip: "Your record" });
            if (snap && !snap.inSeason)
              accessories.push({
                tag: { value: "Offseason", color: Color.SecondaryText },
                tooltip: "Hidden from the widgets and menu bar",
              });
            if (s && "error" in s)
              accessories.push({ icon: { source: Icon.Warning, tintColor: Color.Orange }, tooltip: s.error });

            return (
              <List.Item
                key={l.key}
                icon={getFavicon(PROVIDERS[l.provider].site, { fallback: Icon.Trophy })}
                title={snap?.leagueName ?? l.name}
                subtitle={opp ? `vs ${opp.team?.name ?? opp.teamId}` : me ? me.name : `${l.season}`}
                accessories={accessories}
                actions={
                  <ActionPanel>
                    <Action.Push
                      title="Show League"
                      icon={Icon.List}
                      target={<LeagueDetail league={l} onChange={reloadLeagues} />}
                    />
                    {opp && (
                      <Action.Push
                        title="Show Player Scores"
                        icon={Icon.Person}
                        target={<MatchupDetail league={l} />}
                      />
                    )}
                    {snap?.url && <Action.OpenInBrowser title="Open League" url={snap.url} />}
                    <Action
                      title="Refresh"
                      icon={Icon.ArrowClockwise}
                      shortcut={Keyboard.Shortcut.Common.Refresh}
                      onAction={reloadSnaps}
                    />
                    {addAction}
                    <Action
                      title="Remove League"
                      icon={Icon.Trash}
                      style={Action.Style.Destructive}
                      shortcut={{ modifiers: ["ctrl"], key: "x" }}
                      onAction={async () => {
                        const ok = await confirmAlert({
                          title: `Remove ${l.name}?`,
                          message: "You can add it again later.",
                          primaryAction: { title: "Remove", style: Alert.ActionStyle.Destructive },
                        });
                        if (!ok) return;
                        await removeFantasyLeague(l.key);
                        await reloadLeagues();
                      }}
                    />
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
