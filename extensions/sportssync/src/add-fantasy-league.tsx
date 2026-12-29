import {
  Action,
  ActionPanel,
  Color,
  Form,
  Icon,
  List,
  openExtensionPreferences,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { getFavicon, showFailureToast, useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import { DiscoveredLeague, PROVIDERS } from "./api/fantasy";
import { ESPN_GAMES, espnLeagueName, fetchEspnLeague, findMyEspnTeam } from "./api/fantasy/espn";
import { discoverFleaflickerLeagues, FLEAFLICKER_SPORTS, fetchFleaflickerLeagueName } from "./api/fantasy/fleaflicker";
import { discoverSleeperLeagues, SLEEPER_SPORTS } from "./api/fantasy/sleeper";
import { discoverYahooLeagues, signOutYahoo, YAHOO_GAMES } from "./api/fantasy/yahoo";
import { FantasyLeagueConfig, FantasyProvider, addFantasyLeague, getFantasyLeagues } from "./lib/storage";

interface Values {
  provider: FantasyProvider;
  username: string;
  sleeperSport: string;
  espnGame: string;
  espnLeagueId: string;
  yahooGame: string;
  fleaSport: string;
  fleaEmail: string;
  fleaLeagueId: string;
  season: string;
}

/** ESPN numbers basketball and hockey seasons by the year they end; football by the year they start. */
function defaultEspnSeason(game: string): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth() + 1;
  if (game === "ffl") return String(m <= 6 ? y - 1 : y);
  if (game === "fba" || game === "fhl") return String(m >= 9 ? y + 1 : y);
  return String(y);
}

function toConfig(provider: FantasyProvider, d: DiscoveredLeague): FantasyLeagueConfig {
  return {
    key: `${provider}:${d.leagueId}`,
    provider,
    leagueId: d.leagueId,
    name: d.name,
    sport: d.sport,
    season: d.season,
    myTeamId: d.myTeamId,
  };
}

export default function AddFantasyLeague({ onAdded }: { onAdded?: () => void }) {
  const { pop } = useNavigation();
  const [provider, setProvider] = useState<FantasyProvider>("sleeper");
  const [espnGame, setEspnGame] = useState("ffl");
  const [isLoading, setIsLoading] = useState(false);
  // Replaces the form instead of being pushed on top of it, so Escape leaves the command rather than returning here.
  const [found, setFound] = useState<DiscoveredLeague[]>();

  const finishSingle = async (cfg: FantasyLeagueConfig) => {
    if (!(await addFantasyLeague(cfg))) {
      await showToast({
        style: Toast.Style.Failure,
        title: `${cfg.name} is already added`,
        message: "To change its season, remove it in Fantasy Leagues first.",
      });
      return;
    }
    onAdded?.();
    await showToast({ style: Toast.Style.Success, title: `Added ${cfg.name}` });
    if (onAdded) pop();
  };

  const showPicker = (leagues: DiscoveredLeague[]) => {
    if (leagues.length === 0) throw new Error("No leagues found for that account and season.");
    setFound(leagues);
  };

  async function onSubmit(v: Values) {
    setIsLoading(true);
    const toast = await showToast({ style: Toast.Style.Animated, title: "Looking up leagues…" });
    try {
      switch (v.provider) {
        case "sleeper": {
          if (!v.username.trim()) throw new Error("Enter your Sleeper username.");
          showPicker(await discoverSleeperLeagues(v.username, v.sleeperSport, v.season.trim() || undefined));
          break;
        }
        case "espn": {
          const id = v.espnLeagueId.trim();
          if (!/^\d+$/.test(id))
            throw new Error("ESPN league IDs are numbers. Find it in the leagueId= part of the league URL.");
          const season = v.season.trim() || defaultEspnSeason(v.espnGame);
          const league = await fetchEspnLeague(v.espnGame, id, season);
          await finishSingle({
            key: `espn:${id}`,
            provider: "espn",
            leagueId: id,
            name: espnLeagueName(league),
            sport: v.espnGame,
            season,
            myTeamId: findMyEspnTeam(league),
          });
          break;
        }
        case "yahoo": {
          showPicker(await discoverYahooLeagues(v.yahooGame));
          break;
        }
        case "fleaflicker": {
          const id = v.fleaLeagueId.trim();
          if (id) {
            const name = await fetchFleaflickerLeagueName(v.fleaSport, id);
            await finishSingle({
              key: `fleaflicker:${id}`,
              provider: "fleaflicker",
              leagueId: id,
              name,
              sport: v.fleaSport,
              season: String(new Date().getFullYear()),
            });
          } else if (v.fleaEmail.trim()) {
            showPicker(await discoverFleaflickerLeagues(v.fleaEmail, v.fleaSport));
          } else {
            throw new Error("Enter a league ID or the email on your Fleaflicker account.");
          }
          break;
        }
      }
      toast.hide();
    } catch (e) {
      toast.hide();
      await showFailureToast(e, { title: "Couldn't add league" });
    } finally {
      setIsLoading(false);
    }
  }

  if (found) {
    return (
      <DiscoveredLeagues
        provider={provider}
        leagues={found}
        onAdded={onAdded}
        onSearchAgain={() => setFound(undefined)}
      />
    );
  }

  return (
    <Form
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={provider === "espn" || provider === "fleaflicker" ? "Add League" : "Find My Leagues"}
            icon={Icon.Plus}
            onSubmit={onSubmit}
          />
          {(provider === "espn" || provider === "yahoo") && (
            <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
          )}
          {provider === "yahoo" && (
            <Action
              title="Sign out of Yahoo"
              icon={Icon.Logout}
              onAction={async () => {
                await signOutYahoo();
                await showToast({ title: "Signed out of Yahoo" });
              }}
            />
          )}
        </ActionPanel>
      }
    >
      <Form.Dropdown
        id="provider"
        title="Provider"
        value={provider}
        onChange={(v) => setProvider(v as FantasyProvider)}
      >
        {(Object.keys(PROVIDERS) as FantasyProvider[]).map((p) => (
          <Form.Dropdown.Item key={p} value={p} title={PROVIDERS[p].title} icon={getFavicon(PROVIDERS[p].site)} />
        ))}
      </Form.Dropdown>

      {provider === "sleeper" && (
        <>
          <Form.TextField id="username" title="Sleeper Username" placeholder="your_username" />
          <Form.Dropdown id="sleeperSport" title="Sport" defaultValue="nfl">
            {SLEEPER_SPORTS.map((s) => (
              <Form.Dropdown.Item key={s.value} value={s.value} title={s.title} />
            ))}
          </Form.Dropdown>
          <Form.TextField
            id="season"
            title="Season"
            placeholder="Current season"
            info="Leave blank for the current season."
          />
        </>
      )}

      {provider === "espn" && (
        <>
          <Form.Dropdown id="espnGame" title="Sport" value={espnGame} onChange={setEspnGame}>
            {ESPN_GAMES.map((g) => (
              <Form.Dropdown.Item key={g.value} value={g.value} title={g.title} />
            ))}
          </Form.Dropdown>
          <Form.TextField
            id="espnLeagueId"
            title="League ID"
            placeholder="12345678"
            info="The number after leagueId= in your league's URL on fantasy.espn.com."
          />
          <Form.TextField id="season" title="Season" placeholder={defaultEspnSeason(espnGame)} />
          <Form.Description
            title="Private leagues"
            text="Add your espn_s2 and SWID cookies in the extension preferences. With SWID set, your team is picked automatically."
          />
        </>
      )}

      {provider === "yahoo" && (
        <>
          <Form.Dropdown id="yahooGame" title="Sport" defaultValue="nfl">
            {YAHOO_GAMES.map((g) => (
              <Form.Dropdown.Item key={g.value} value={g.value} title={g.title} />
            ))}
          </Form.Dropdown>
          <Form.Description
            title="Setup"
            text={
              "Yahoo needs your own API app. At developer.yahoo.com/apps create an app with Fantasy Sports read access " +
              "and redirect URI https://raycast.com/redirect?packageName=Extension, then paste its Client ID and Secret " +
              "in the extension preferences. You'll sign in through your browser."
            }
          />
        </>
      )}

      {provider === "fleaflicker" && (
        <>
          <Form.Dropdown id="fleaSport" title="Sport" defaultValue="NFL">
            {FLEAFLICKER_SPORTS.map((s) => (
              <Form.Dropdown.Item key={s.value} value={s.value} title={s.title} />
            ))}
          </Form.Dropdown>
          <Form.TextField id="fleaLeagueId" title="League ID" placeholder="123456" info="From your league's URL." />
          <Form.TextField
            id="fleaEmail"
            title="Or Account Email"
            placeholder="you@example.com"
            info="Lists every league on your Fleaflicker account. Used only if League ID is blank."
          />
        </>
      )}
    </Form>
  );
}

function DiscoveredLeagues({
  provider,
  leagues,
  onAdded,
  onSearchAgain,
}: {
  provider: FantasyProvider;
  leagues: DiscoveredLeague[];
  onAdded?: () => void;
  onSearchAgain: () => void;
}) {
  const { data: saved = [], isLoading, revalidate } = useCachedPromise(getFantasyLeagues, []);
  const added = new Set(saved.map((s) => s.key));

  const add = async (list: DiscoveredLeague[]) => {
    if (list.length === 0) return;
    try {
      for (const d of list) await addFantasyLeague(toConfig(provider, d));
    } catch (e) {
      await showFailureToast(e, { title: "Couldn't save league" });
      return;
    }
    await revalidate();
    onAdded?.();
    await showToast({
      style: Toast.Style.Success,
      title: list.length === 1 ? `Added ${list[0].name}` : `Added ${list.length} leagues`,
    });
  };

  return (
    <List isLoading={isLoading} searchBarPlaceholder={`Filter ${PROVIDERS[provider].title} leagues`}>
      {leagues.map((d) => {
        const isAdded = added.has(`${provider}:${d.leagueId}`);
        return (
          <List.Item
            key={d.leagueId}
            icon={d.avatar ? { source: d.avatar, fallback: Icon.Trophy } : Icon.Trophy}
            title={d.name}
            subtitle={`${d.season} · ${d.sport.toUpperCase()}`}
            accessories={[
              ...(d.myTeamId ? [] : [{ text: "No team of yours found", tooltip: "Set it later with Set as My Team" }]),
              ...(isAdded ? [{ tag: { value: "Added", color: Color.Green } }] : []),
            ]}
            actions={
              <ActionPanel>
                {!isLoading && !isAdded && <Action title="Add League" icon={Icon.Plus} onAction={() => add([d])} />}
                <Action title="Search Another Account" icon={Icon.MagnifyingGlass} onAction={onSearchAgain} />
                <Action
                  title="Add All Leagues"
                  icon={Icon.PlusCircle}
                  shortcut={{
                    macOS: { modifiers: ["cmd", "shift"], key: "a" },
                    Windows: { modifiers: ["ctrl", "shift"], key: "a" },
                  }}
                  onAction={() => add(leagues.filter((l) => !added.has(`${provider}:${l.leagueId}`)))}
                />
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}
