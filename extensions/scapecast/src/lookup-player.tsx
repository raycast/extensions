import {
  Action,
  ActionPanel,
  Color,
  getPreferenceValues,
  Grid,
  Icon,
  Image,
  Keyboard,
  LaunchProps,
  List,
  openExtensionPreferences,
  showToast,
  Toast,
} from "@raycast/api";
import { ReactNode, useEffect, useState } from "react";
import { MetricProfile, PlayerProfile, SkillProfile } from "./components/player-profiles";
import { capitalize, formatNumber, timeAgo } from "./lib/format";
import { HttpError } from "./lib/http";
import { isSaved, recordRecent, removeRecent, toggleSaved, usePlayerLists } from "./lib/players";
import { accountBadgeUrl, COMBAT_ICON_URL, metricIconUrl, metricName, skillIconUrl, skillName } from "./lib/skills";
import { refreshWithToast } from "./lib/refresh-toast";
import { usePlayerData } from "./lib/use-player";
import { SpriteSource, usePixelSprites } from "./lib/use-sprites";
import { Player, PlayerGains, playerProfileUrl, updatePlayer } from "./lib/wom";
import { commandShortcut } from "./lib/shortcuts";

const PLACEHOLDER = "sprite-placeholder.png";

type Category = "all" | "skills" | "bosses" | "activities";

const CATEGORIES: Record<Category, string> = {
  all: "Everything",
  skills: "Skills",
  bosses: "Bosses",
  activities: "Activities",
};

type Tile = {
  id: string;
  title: string;
  subtitle: string;
  sprite?: SpriteSource;
  icon?: Image.ImageLike;
  accessory?: Grid.Item.Accessory;
  profile: ReactNode;
};

type Section = { title: string; subtitle?: string; category: Category; tiles: Tile[] };

export default function LookUpPlayer(props: LaunchProps<{ arguments: Arguments.LookupPlayer }>) {
  const username = (props.arguments.username || getPreferenceValues<Preferences>().defaultUsername || "").trim();
  return username ? <PlayerGrid username={username} /> : <PlayerPicker />;
}

// The window title is only set when the grid is pushed; as the root view, Raycast shows the command's name.
function PlayerGrid({ username, pushed = false }: { username: string; pushed?: boolean }) {
  const columns = Number(getPreferenceValues<Preferences.LookupPlayer>().columns) || 6;
  const { lists } = usePlayerLists();
  const [category, setCategory] = useState<Category>("all");
  const { player, gains, reload: reloadData } = usePlayerData(username);

  const displayName = player.data?.displayName;
  useEffect(() => {
    if (displayName) recordRecent(displayName);
  }, [displayName]);

  const name = displayName ?? username;
  const saved = isSaved(lists, name);
  const reload = () => refreshWithToast("player data", reloadData);

  async function update() {
    const toast = await showToast({ style: Toast.Style.Animated, title: "Updating from the hiscores..." });
    try {
      await updatePlayer(username);
      await player.reload(false);
      gains.reload();
      toast.style = Toast.Style.Success;
      toast.title = "Player updated";
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = "Couldn't update player";
      toast.message = updateErrorMessage(error);
    }
  }

  const actions = (
    <>
      <ActionPanel.Section>
        <Action title="Update from Hiscores" icon={Icon.Download} shortcut={commandShortcut("u")} onAction={update} />
        <Action.OpenInBrowser
          icon={Icon.Globe}
          title="Open on Wise Old Man"
          url={playerProfileUrl(username)}
          shortcut={Keyboard.Shortcut.Common.Open}
        />
      </ActionPanel.Section>
      <ActionPanel.Section>
        <Action
          title={saved ? "Remove from Saved Players" : "Save Player"}
          icon={saved ? Icon.StarDisabled : Icon.Star}
          shortcut={Keyboard.Shortcut.Common.Pin}
          onAction={() => toggleSavedWithToast(name)}
        />
        <Action.Push
          title="Look up Another Player"
          icon={Icon.MagnifyingGlass}
          shortcut={commandShortcut("l")}
          target={<PlayerPicker />}
        />
        <Action
          title="Reload"
          icon={Icon.ArrowClockwise}
          shortcut={Keyboard.Shortcut.Common.Refresh}
          onAction={reload}
        />
      </ActionPanel.Section>
    </>
  );

  const sections = player.data?.latestSnapshot ? buildSections(username, player.data, gains.data, actions) : [];
  const tiles = sections.flatMap((section) => section.tiles);
  const sprites = usePixelSprites(tiles.flatMap((tile) => (tile.sprite ? [tile.sprite] : [])));

  if (sections.length === 0) {
    const notTracked = player.error instanceof HttpError && player.error.status === 404;
    // After a failed request, Enter retries rather than asking Wise Old Man to update the player.
    const retryFirst = player.error != null && !notTracked;
    const reloadAction = <Action title="Reload" icon={Icon.ArrowClockwise} onAction={reload} />;
    return (
      <Grid isLoading={player.isLoading} searchBarPlaceholder="Filter skills, bosses, and activities...">
        {!player.isLoading && (
          <Grid.EmptyView
            icon={notTracked ? Icon.MagnifyingGlass : Icon.Warning}
            title={notTracked ? `${username} isn't tracked on Wise Old Man yet` : "Couldn't load player"}
            description={
              notTracked
                ? "Press Enter to start tracking them. Wise Old Man will read their stats from the official hiscores."
                : player.error?.message
            }
            actions={
              <ActionPanel>
                {retryFirst && reloadAction}
                <Action
                  title={notTracked ? "Track on Wise Old Man" : "Update from Hiscores"}
                  icon={Icon.Download}
                  onAction={update}
                />
                <Action.Push title="Look up Another Player" icon={Icon.MagnifyingGlass} target={<PlayerPicker />} />
                {!retryFirst && reloadAction}
              </ActionPanel>
            }
          />
        )}
      </Grid>
    );
  }

  return (
    <Grid
      columns={columns}
      inset={Grid.Inset.Small}
      isLoading={player.isLoading || gains.isLoading}
      navigationTitle={pushed ? name : undefined}
      searchBarPlaceholder="Filter skills, bosses, and activities..."
      searchBarAccessory={
        <Grid.Dropdown tooltip="Show" value={category} onChange={(value) => setCategory(value as Category)}>
          {Object.entries(CATEGORIES).map(([key, title]) => (
            <Grid.Dropdown.Item key={key} value={key} title={title} />
          ))}
        </Grid.Dropdown>
      }
    >
      {sections
        .filter((section) => category === "all" || section.category === category)
        .map((section) => (
          <Grid.Section key={section.title} title={section.title} subtitle={section.subtitle}>
            {section.tiles.map((tile) => (
              <Grid.Item
                key={tile.id}
                title={tile.title}
                subtitle={tile.subtitle}
                content={tile.sprite ? { source: sprites[tile.sprite.key] ?? PLACEHOLDER } : (tile.icon ?? Icon.Circle)}
                accessory={tile.accessory}
                actions={
                  <ActionPanel>
                    <Action.Push title="Show Profile" icon={Icon.Sidebar} target={tile.profile} />
                    {actions}
                  </ActionPanel>
                }
              />
            ))}
          </Grid.Section>
        ))}
    </Grid>
  );
}

function PlayerPicker() {
  const [searchText, setSearchText] = useState("");
  const { lists, isLoading } = usePlayerLists();
  const typed = searchText.trim();
  const matches = (name: string) => name.toLowerCase().includes(typed.toLowerCase());

  const saved = (lists?.saved ?? []).filter(matches);
  const recent = (lists?.recent ?? []).filter((p) => matches(p.name) && !isSaved(lists, p.name));
  const listed = [...saved, ...recent.map((p) => p.name)].some((name) => name.toLowerCase() === typed.toLowerCase());

  const playerItem = (name: string, accessory?: List.Item.Accessory) => {
    const playerSaved = isSaved(lists, name);
    return (
      <List.Item
        key={name}
        title={name}
        icon={playerSaved ? { source: Icon.Star, tintColor: Color.Yellow } : Icon.Person}
        accessories={accessory && [accessory]}
        actions={
          <ActionPanel>
            <Action.Push
              title="Look up Player"
              icon={Icon.MagnifyingGlass}
              target={<PlayerGrid username={name} pushed />}
            />
            <Action
              title={playerSaved ? "Remove from Saved Players" : "Save Player"}
              icon={playerSaved ? Icon.StarDisabled : Icon.Star}
              shortcut={Keyboard.Shortcut.Common.Pin}
              onAction={() => toggleSavedWithToast(name)}
            />
            {!playerSaved && (
              <Action
                title="Remove from Recent"
                icon={Icon.XMarkCircle}
                style={Action.Style.Destructive}
                shortcut={Keyboard.Shortcut.Common.Remove}
                onAction={() => removeRecent(name)}
              />
            )}
            <Action.OpenInBrowser icon={Icon.Globe} title="Open on Wise Old Man" url={playerProfileUrl(name)} />
          </ActionPanel>
        }
      />
    );
  };

  return (
    <List
      isLoading={isLoading}
      filtering={false}
      searchText={searchText}
      onSearchTextChange={setSearchText}
      searchBarPlaceholder="Type a username, or pick a player below..."
    >
      {typed && !listed && (
        <List.Section title="Look Up">
          <List.Item
            title={typed}
            subtitle="Look up this player"
            icon={Icon.MagnifyingGlass}
            actions={
              <ActionPanel>
                <Action.Push
                  title="Look up Player"
                  icon={Icon.MagnifyingGlass}
                  target={<PlayerGrid username={typed} pushed />}
                />
              </ActionPanel>
            }
          />
        </List.Section>
      )}
      <List.Section title="Saved">{saved.map((name) => playerItem(name))}</List.Section>
      <List.Section title="Recent">
        {recent.map((p) => playerItem(p.name, { text: timeAgo(p.viewedAt / 1000), tooltip: "Last viewed" }))}
      </List.Section>
      {!typed && saved.length === 0 && recent.length === 0 && (
        <List.EmptyView
          icon={Icon.Person}
          title="Which player?"
          description="Type a username to look them up. Players you view show up here, and you can save favorites. Set your own username in the extension's settings to open straight to your stats."
          actions={
            <ActionPanel>
              <Action title="Set Your Username" icon={Icon.Gear} onAction={openExtensionPreferences} />
            </ActionPanel>
          }
        />
      )}
    </List>
  );
}

function buildSections(
  username: string,
  player: Player,
  gains: PlayerGains | undefined,
  actions: ReactNode,
): Section[] {
  const data = player.latestSnapshot!.data;
  const playerProfile = <PlayerProfile username={username} actions={actions} />;
  const badge = accountBadgeUrl(player.type);

  const overview: Tile[] = [
    {
      id: "player",
      title: player.displayName,
      subtitle:
        player.type === "regular" ? "Profile" : player.type === "ultimate" ? "Ultimate" : capitalize(player.type),
      sprite: badge ? { key: `badge-${player.type}`, url: badge } : undefined,
      icon: { source: Icon.Person, tintColor: Color.SecondaryText },
      profile: playerProfile,
    },
    {
      id: "total",
      title: "Total Level",
      subtitle: formatNumber(data.skills.overall.level),
      sprite: { key: "skill-overall", url: skillIconUrl("overall") },
      accessory: weeklyAccessory(gains?.skills.overall?.experience.gained, "XP"),
      profile: playerProfile,
    },
    {
      id: "combat",
      title: "Combat Level",
      subtitle: String(player.combatLevel),
      sprite: { key: "icon-combat", url: COMBAT_ICON_URL },
      profile: playerProfile,
    },
  ];

  const skills: Tile[] = Object.values(data.skills)
    .filter((skill) => skill.metric !== "overall")
    .map((skill) => ({
      id: skill.metric,
      title: skillName(skill.metric),
      subtitle: String(skill.level),
      sprite: { key: `skill-${skill.metric}`, url: skillIconUrl(skill.metric) },
      accessory: weeklyAccessory(gains?.skills[skill.metric]?.experience.gained, "XP"),
      profile: <SkillProfile username={username} metric={skill.metric} actions={actions} />,
    }));

  const bosses: Tile[] = Object.values(data.bosses)
    .filter((boss) => boss.kills > 0)
    .sort((a, b) => b.kills - a.kills)
    .map((boss) => {
      const sprite = metricSprite(boss.metric);
      return {
        id: boss.metric,
        title: metricName(boss.metric),
        subtitle: `${formatNumber(boss.kills)} kc`,
        sprite,
        accessory: weeklyAccessory(gains?.bosses[boss.metric]?.kills.gained, "kills"),
        profile: <MetricProfile username={username} metric={boss.metric} icon={sprite} actions={actions} />,
      };
    });

  const activities: Tile[] = Object.values(data.activities)
    .filter((activity) => activity.score > 0)
    .map((activity) => {
      const sprite = metricSprite(activity.metric);
      return {
        id: activity.metric,
        title: metricName(activity.metric),
        subtitle: formatNumber(activity.score),
        sprite,
        accessory: weeklyAccessory(gains?.activities[activity.metric]?.score.gained, "gained"),
        profile: <MetricProfile username={username} metric={activity.metric} icon={sprite} actions={actions} />,
      };
    });

  const collections = activities.find((tile) => tile.id === "collections_logged");
  if (collections) overview.push({ ...collections, id: "overview-collections" });

  return [
    { title: "Overview", category: "all", tiles: overview },
    { title: "Skills", category: "skills", tiles: skills },
    {
      title: "Bosses",
      subtitle: bosses.length ? `${bosses.length} killed` : "None killed yet",
      category: "bosses",
      tiles: bosses,
    },
    { title: "Activities", category: "activities", tiles: activities },
  ];
}

function metricSprite(metric: string): SpriteSource {
  return { key: `metric-${metric}`, url: metricIconUrl(metric) };
}

function weeklyAccessory(gained: number | undefined, unit: string): Grid.Item.Accessory | undefined {
  if (!gained || gained <= 0) return undefined;
  return {
    icon: { source: Icon.ArrowUp, tintColor: Color.Green },
    tooltip: `+${formatNumber(gained)} ${unit} this week`,
  };
}

async function toggleSavedWithToast(name: string) {
  const nowSaved = await toggleSaved(name);
  await showToast({
    style: Toast.Style.Success,
    title: nowSaved ? "Player saved" : "Removed from saved players",
    message: name,
  });
}

function updateErrorMessage(error: unknown): string {
  if (error instanceof HttpError && error.status === 429) {
    return "Wise Old Man limits how often players can be updated. Try again later.";
  }
  if (error instanceof HttpError && error.status === 400) return "That player wasn't found on the official hiscores.";
  return String(error);
}
