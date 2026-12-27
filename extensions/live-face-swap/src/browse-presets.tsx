import {
  Action,
  ActionPanel,
  Alert,
  Color,
  confirmAlert,
  Grid,
  Icon,
  Keyboard,
  open,
  showToast,
  Toast,
} from "@raycast/api";
import { showFailureToast, useLocalStorage } from "@raycast/utils";
import { useState } from "react";
import { byIds, effects, presets, remember, search, toggle, workspaceURL, type Preset } from "./catalog";

export default function BrowsePresets() {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const {
    value: favorites = [],
    setValue: saveFavorites,
    isLoading: loadingFavorites,
  } = useLocalStorage<string[]>("favorites", []);
  const {
    value: recent = [],
    setValue: saveRecent,
    isLoading: loadingRecent,
  } = useLocalStorage<string[]>("recent", []);
  const loading = loadingFavorites || loadingRecent;
  const items = filter === "favorites" ? byIds(favorites) : filter === "recent" ? byIds(recent) : presets;
  const matches = search(query, items);
  const library = filter === "favorites" || filter === "recent";

  async function openPreset(preset: Preset) {
    try {
      await open(workspaceURL(preset));
    } catch (error) {
      await showFailureToast(error, { title: "Could Not Open Browser" });
      return;
    }
    try {
      await saveRecent(remember(recent, preset.id));
    } catch (error) {
      await showFailureToast(error, { title: "Could Not Save Recent Preset" });
    }
  }

  async function toggleFavorite(preset: Preset) {
    const next = toggle(favorites, preset.id);
    try {
      await saveFavorites(next);
      await showToast({
        style: Toast.Style.Success,
        title: next.includes(preset.id) ? "Added to Favorites" : "Removed from Favorites",
        message: preset.name,
      });
    } catch (error) {
      await showFailureToast(error, { title: "Could Not Update Favorites" });
    }
  }

  function card(preset: Preset) {
    const saved = favorites.includes(preset.id);
    const url = workspaceURL(preset);
    return (
      <Grid.Item
        key={preset.id}
        id={preset.id}
        title={preset.name}
        subtitle={library ? effects[preset.effect].title : preset.description}
        content={{ source: preset.id + ".webp", tooltip: preset.description }}
        accessory={saved ? { icon: { source: Icon.Star, tintColor: Color.Yellow }, tooltip: "Favorite" } : undefined}
        actions={
          <ActionPanel title={preset.name}>
            <Action title="Open in Live Face Swap" icon={Icon.Globe} onAction={() => openPreset(preset)} />
            <Action
              title={saved ? "Remove from Favorites" : "Add to Favorites"}
              icon={saved ? Icon.StarDisabled : Icon.Star}
              shortcut={{
                macOS: { modifiers: ["cmd"], key: "d" },
                Windows: { modifiers: ["ctrl"], key: "d" },
              }}
              onAction={() => toggleFavorite(preset)}
            />
            <Action.CopyToClipboard
              title="Copy Preset Link"
              icon={Icon.Clipboard}
              content={url}
              shortcut={Keyboard.Shortcut.Common.Copy}
            />
            {recent.length > 0 && (
              <Action
                title="Clear Recently Opened"
                icon={Icon.Trash}
                style={Action.Style.Destructive}
                onAction={async () => {
                  try {
                    const confirmed = await confirmAlert({
                      title: "Clear Recently Opened?",
                      message: "This removes all presets from Recently Opened. Your favorites will stay saved.",
                      primaryAction: { title: "Clear History", style: Alert.ActionStyle.Destructive },
                    });
                    if (!confirmed) return;
                    await saveRecent([]);
                    await showToast({ style: Toast.Style.Success, title: "Recently Opened Cleared" });
                  } catch (error) {
                    await showFailureToast(error, { title: "Could Not Clear Recently Opened" });
                  }
                }}
              />
            )}
          </ActionPanel>
        }
      />
    );
  }

  const emptyLibrary = library && !items.length;
  return (
    <Grid
      columns={6}
      aspectRatio="1"
      fit={Grid.Fit.Contain}
      isLoading={loading}
      filtering={false}
      searchText={query}
      onSearchTextChange={setQuery}
      searchBarPlaceholder="Search by name, color, or style…"
      searchBarAccessory={
        <Grid.Dropdown tooltip="Filter Presets" value={filter} onChange={setFilter}>
          <Grid.Dropdown.Item title="All Presets" value="all" icon={Icon.AppWindowGrid3x3} />
          <Grid.Dropdown.Item title="Favorites" value="favorites" icon={Icon.Star} />
          <Grid.Dropdown.Item title="Recently Opened" value="recent" icon={Icon.Clock} />
          <Grid.Dropdown.Section title="Effects">
            {Object.entries(effects).map(([id, effect]) => (
              <Grid.Dropdown.Item key={id} title={effect.title} value={id} />
            ))}
          </Grid.Dropdown.Section>
        </Grid.Dropdown>
      }
    >
      {!loading && (
        <Grid.EmptyView
          icon={emptyLibrary ? (filter === "recent" ? Icon.Clock : Icon.Star) : Icon.MagnifyingGlass}
          title={
            emptyLibrary ? (filter === "recent" ? "No Recent Presets" : "No Favorites Yet") : "No Matching Presets"
          }
          description={
            emptyLibrary
              ? filter === "recent"
                ? "Open a preset in your browser to see it here."
                : "Choose Add to Favorites on a preset to keep it here."
              : "Try a different name or keyword, or browse all effects."
          }
          actions={
            <ActionPanel>
              <Action
                title="Show All Presets"
                icon={Icon.ArrowLeft}
                onAction={() => {
                  setFilter("all");
                  setQuery("");
                }}
              />
            </ActionPanel>
          }
        />
      )}
      {!loading &&
        (library
          ? matches.map(card)
          : Object.entries(effects).map(([id, effect]) => {
              if (filter !== "all" && id !== filter) return null;
              const section = matches.filter((item) => item.effect === id);
              return section.length > 0 ? (
                <Grid.Section key={id} title={effect.title} subtitle={String(section.length)}>
                  {section.map(card)}
                </Grid.Section>
              ) : null;
            }))}
    </Grid>
  );
}
