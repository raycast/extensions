import { Action, ActionPanel, Color, Grid, Icon, Keyboard, List, showToast, Toast } from "@raycast/api";
import { showFailureToast, useCachedState } from "@raycast/utils";
import { useState } from "react";
import {
  accentLayersEnabled,
  getState,
  isCached,
  percent,
  play,
  PlayerState,
  refreshMenuBar,
  setVolume,
  stepVolume,
  stopSound,
  VOLUMES,
} from "./audio-logic";
import { getFavorites, toggleFavorite } from "./favorites";
import { getCategoryIcon, getSoundIcon, volumeBar } from "./sound-theme";
import { categories, Category, findCategoryForSound, findSound, FIRE_SOUND_ID, RAIN_SOUND_ID, Sound } from "./sounds";

const decreaseVolumeShortcut: Keyboard.Shortcut = {
  macOS: { modifiers: ["cmd"], key: "-" },
  Windows: { modifiers: ["ctrl"], key: "-" },
};

const increaseVolumeShortcut: Keyboard.Shortcut = {
  macOS: { modifiers: ["cmd"], key: "+" },
  Windows: { modifiers: ["ctrl"], key: "+" },
};

const setVolumeShortcut: Keyboard.Shortcut = {
  macOS: { modifiers: ["cmd", "shift"], key: "v" },
  Windows: { modifiers: ["ctrl", "shift"], key: "v" },
};

const favoriteShortcut: Keyboard.Shortcut = {
  macOS: { modifiers: ["cmd"], key: "f" },
  Windows: { modifiers: ["ctrl"], key: "f" },
};

function isBuiltIn(id: string): boolean {
  return id === RAIN_SOUND_ID || id === FIRE_SOUND_ID;
}

function ToggleLayoutAction({ layout, onToggleLayout }: { layout: "detail" | "grid"; onToggleLayout: () => void }) {
  return (
    <Action
      title={layout === "grid" ? "Switch to Detail View" : "Switch to Icon Grid"}
      icon={layout === "grid" ? Icon.Sidebar : Icon.AppWindowGrid3x3}
      onAction={onToggleLayout}
      shortcut={{
        macOS: { modifiers: ["cmd"], key: "l" },
        Windows: { modifiers: ["ctrl"], key: "l" },
      }}
    />
  );
}

function soundDescription(sound: Sound, category: Category, cached: boolean, effectsOn: boolean): string {
  if (sound.id === RAIN_SOUND_ID) {
    return effectsOn
      ? "Built-in rain loop with soft distant thunder and swells."
      : "Steady built-in rain loop.";
  }
  if (sound.id === FIRE_SOUND_ID) {
    return effectsOn
      ? "Built-in fireplace loop with warm crackles and gentle pops."
      : "Steady built-in fireplace loop.";
  }
  if (sound.description) {
    return sound.description;
  }
  if (cached) {
    return `${category.title} ambience, cached offline for instant playback.`;
  }
  return `${category.title} ambience. Downloads once on first play.`;
}

function buildDetailMarkdown(
  sound: Sound,
  category: Category,
  state: PlayerState,
  cached: boolean,
  isFavorited: boolean,
  effectsOn: boolean,
): string {
  const isPlaying = state.playingId === sound.id && !!state.pid;
  const description = soundDescription(sound, category, cached, effectsOn);

  const lines: string[] = [];
  lines.push(`# ${sound.label}${isFavorited && !isBuiltIn(sound.id) ? "  ★" : ""}`);
  lines.push("");
  lines.push(description);
  lines.push("");
  lines.push("---");
  lines.push("");

  if (isPlaying) {
    lines.push(`**Now Playing**`);
    lines.push("");
    lines.push(`\`${volumeBar(state.volume, 12)}\`  **${percent(state.volume)}**`);
    lines.push("");
    lines.push("Press `↵` to stop.");
  } else {
    lines.push(`\`${volumeBar(state.volume, 12)}\`  **${percent(state.volume)}**`);
    lines.push("");
    lines.push("Press `↵` to start listening.");
  }

  return lines.join("\n");
}

export default function Command() {
  const [state, setState] = useState<PlayerState>(() => getState());
  const [favorites, setFavorites] = useState<string[]>(() => getFavorites());
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState("all");
  const [layout, setLayout] = useCachedState<"detail" | "grid">("view-layout", "detail");
  const toggleLayout = () => setLayout((current) => (current === "grid" ? "detail" : "grid"));
  const effectsOn = accentLayersEnabled();

  async function run(title: string, fn: () => unknown) {
    setBusy(true);
    const toast = showToast({ style: Toast.Style.Animated, title }).catch(() => undefined);
    try {
      await fn();
      (await toast)?.hide();
    } catch (e) {
      (await toast)?.hide();
      await showFailureToast(e, { title: "Rain Sounds" });
    } finally {
      setState(getState());
      setBusy(false);
    }
  }

  async function handleToggleFavorite(sound: Sound) {
    const result = toggleFavorite(sound.id);
    setFavorites(result.favorites);
    refreshMenuBar();
    await showToast({
      style: Toast.Style.Success,
      title: result.favorited ? `Pinned ${sound.label}` : `Unpinned ${sound.label}`,
    });
  }

  const volume = state.volume;
  const playingId = state.pid ? state.playingId : undefined;
  const playingSound = playingId ? findSound(playingId) : undefined;
  const favoriteSet = new Set(favorites);

  const featuredCategory = categories.find((c) => c.id === "featured")!;
  const pinnedSounds = favorites.map((id) => findSound(id)).filter((s): s is Sound => !!s);
  const topSectionSounds: Sound[] = [...featuredCategory.sounds, ...pinnedSounds];
  const otherCategories = categories.filter((c) => c.id !== "featured");

  const navigationTitle = playingSound
    ? `Rain Sounds — ${playingSound.label} · ${percent(volume)}`
    : `Rain Sounds — ${percent(volume)}`;

  const stopAction = (
    <Action
      title="Stop Sounds"
      icon={Icon.StopFilled}
      style={Action.Style.Destructive}
      shortcut={Keyboard.Shortcut.Common.RemoveAll}
      onAction={() => run("Stopping sound", stopSound)}
    />
  );

  const volumeSection = (
    <ActionPanel.Section title={`Volume (${percent(volume)})`}>
      <Action
        title="Decrease Volume (-5%)"
        icon={Icon.SpeakerDown}
        shortcut={decreaseVolumeShortcut}
        onAction={() => {
          const next = stepVolume(volume, -1);
          if (next !== volume) run(`Volume ${percent(next)}`, () => setVolume(next));
        }}
      />
      <Action
        title="Increase Volume (+5%)"
        icon={Icon.SpeakerUp}
        shortcut={increaseVolumeShortcut}
        onAction={() => {
          const next = stepVolume(volume, 1);
          if (next !== volume) run(`Volume ${percent(next)}`, () => setVolume(next));
        }}
      />
      <ActionPanel.Submenu title="Set Volume" icon={Icon.SpeakerOn} shortcut={setVolumeShortcut}>
        {VOLUMES.map((v) => (
          <Action
            key={v}
            title={percent(v)}
            icon={v === volume ? Icon.Checkmark : undefined}
            onAction={() => run(`Volume ${percent(v)}`, () => setVolume(v))}
          />
        ))}
      </ActionPanel.Submenu>
    </ActionPanel.Section>
  );

  function renderSoundItem(sound: Sound, category: Category) {
    const isPlaying = playingId === sound.id;
    const isFav = favoriteSet.has(sound.id);
    const icon = getSoundIcon(sound.id);
    const cached = isCached(sound);

    const actions = (
      <ActionPanel>
        {isPlaying ? (
          <Action title="Stop" icon={Icon.Stop} onAction={() => run(`Stopping ${sound.label}`, stopSound)} />
        ) : (
          <Action title="Play" icon={Icon.Play} onAction={() => run(`Playing ${sound.label}`, () => play(sound.id))} />
        )}
        {!isBuiltIn(sound.id) && (
          <Action
            title={isFav ? "Unpin Favorite" : "Pin Favorite"}
            icon={isFav ? Icon.StarDisabled : Icon.Star}
            shortcut={favoriteShortcut}
            onAction={() => handleToggleFavorite(sound)}
          />
        )}
        {volumeSection}
        {(playingSound || busy) && stopAction}
        <ActionPanel.Section title="View">
          <ToggleLayoutAction layout={layout} onToggleLayout={toggleLayout} />
        </ActionPanel.Section>
      </ActionPanel>
    );

    const keywords = [
      sound.id,
      category.title,
      ...(isFav ? ["favorite", "pinned", "star"] : []),
      ...(sound.kind === "local" ? ["builtin", "built-in", "offline"] : []),
    ];

    if (layout === "grid") {
      return (
        <Grid.Item
          key={sound.id}
          title={sound.label}
          subtitle={isPlaying ? percent(volume) : undefined}
          content={isPlaying ? { source: icon.source, tintColor: Color.Green } : icon}
          accessory={
            isPlaying
              ? { icon: { source: Icon.SpeakerOn, tintColor: Color.Green }, tooltip: "Playing" }
              : isFav
                ? { icon: { source: Icon.Star, tintColor: Color.Yellow }, tooltip: "Pinned favorite" }
                : undefined
          }
          keywords={keywords}
          actions={actions}
        />
      );
    }

    return (
      <List.Item
        key={sound.id}
        icon={isPlaying ? { source: icon.source, tintColor: Color.Green } : icon}
        title={sound.label}
        keywords={keywords}
        accessories={[
          ...(isFav ? [{ icon: { source: Icon.Star, tintColor: Color.Yellow }, tooltip: "Pinned favorite" }] : []),
          ...(isPlaying ? [{ tag: { value: percent(volume), color: Color.Green } }] : []),
        ]}
        detail={
          <List.Item.Detail
            markdown={buildDetailMarkdown(sound, category, state, cached, isFav, effectsOn)}
            metadata={
              <List.Item.Detail.Metadata>
                <List.Item.Detail.Metadata.Label
                  title="Category"
                  text={category.title}
                  icon={getCategoryIcon(category.id)}
                />
                <List.Item.Detail.Metadata.Separator />
                <List.Item.Detail.Metadata.Label title="Play / Stop" text="↵" />
                {!isBuiltIn(sound.id) && (
                  <List.Item.Detail.Metadata.Label title={isFav ? "Unpin Favorite" : "Pin Favorite"} text="⌘F" />
                )}
                <List.Item.Detail.Metadata.Label title="Volume ±5%" text="⌘+ / ⌘-" />
              </List.Item.Detail.Metadata>
            }
          />
        }
        actions={actions}
      />
    );
  }

  const sections: { key: string; title: string; items: { sound: Sound; category: Category }[] }[] = [];
  if (filter === "all") {
    sections.push({
      key: "featured-and-favorites",
      title: pinnedSounds.length > 0 ? "Featured & Favorites" : "Featured",
      items: topSectionSounds.map((s) => ({
        sound: s,
        category: findCategoryForSound(s.id) ?? featuredCategory,
      })),
    });
    for (const c of otherCategories) {
      const list = c.sounds.filter((s) => !favoriteSet.has(s.id));
      if (!list.length) continue;
      sections.push({
        key: c.id,
        title: c.title,
        items: list.map((s) => ({ sound: s, category: c })),
      });
    }
  } else if (filter === "favorites") {
    sections.push({
      key: "favorites",
      title: "Favorites & Built-in",
      items: topSectionSounds.map((s) => ({
        sound: s,
        category: findCategoryForSound(s.id) ?? featuredCategory,
      })),
    });
  } else {
    const cat = categories.find((c) => c.id === filter);
    if (cat) {
      sections.push({
        key: cat.id,
        title: cat.title,
        items: cat.sounds.map((s) => ({ sound: s, category: cat })),
      });
    }
  }

  const layoutActions = (
    <ActionPanel>
      {(playingSound || busy) && stopAction}
      <ToggleLayoutAction layout={layout} onToggleLayout={toggleLayout} />
    </ActionPanel>
  );

  if (layout === "grid") {
    return (
      <Grid
        columns={5}
        inset={Grid.Inset.Large}
        isLoading={busy}
        navigationTitle={navigationTitle}
        searchBarPlaceholder="Search sounds…"
        filtering
        actions={layoutActions}
        searchBarAccessory={
          <Grid.Dropdown tooltip="Filter Category" value={filter} onChange={setFilter}>
            <Grid.Dropdown.Item title="All Sounds" value="all" icon={Icon.Music} />
            <Grid.Dropdown.Item title="Favorites" value="favorites" icon={Icon.Star} />
            <Grid.Dropdown.Section title="Categories">
              {otherCategories.map((c) => (
                <Grid.Dropdown.Item key={c.id} title={c.title} value={c.id} icon={getCategoryIcon(c.id)} />
              ))}
            </Grid.Dropdown.Section>
          </Grid.Dropdown>
        }
      >
        {sections.map((section) => (
          <Grid.Section key={section.key} title={section.title}>
            {section.items.map(({ sound, category }) => renderSoundItem(sound, category))}
          </Grid.Section>
        ))}
      </Grid>
    );
  }

  return (
    <List
      isShowingDetail
      isLoading={busy}
      navigationTitle={navigationTitle}
      searchBarPlaceholder="Search sounds…"
      filtering
      actions={layoutActions}
      searchBarAccessory={
        <List.Dropdown tooltip="Filter Category" value={filter} onChange={setFilter}>
          <List.Dropdown.Item title="All Sounds" value="all" icon={Icon.Music} />
          <List.Dropdown.Item title="Favorites" value="favorites" icon={Icon.Star} />
          <List.Dropdown.Section title="Categories">
            {otherCategories.map((c) => (
              <List.Dropdown.Item key={c.id} title={c.title} value={c.id} icon={getCategoryIcon(c.id)} />
            ))}
          </List.Dropdown.Section>
        </List.Dropdown>
      }
    >
      {sections.map((section) => (
        <List.Section key={section.key} title={section.title}>
          {section.items.map(({ sound, category }) => renderSoundItem(sound, category))}
        </List.Section>
      ))}
    </List>
  );
}
