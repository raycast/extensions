import { Action, ActionPanel, Icon, List, showInFinder } from "@raycast/api";
import type { Image } from "@raycast/api";
import { useMemo } from "react";
import { sortSections } from "../domain/order";
import { resolveFavorites } from "../domain/favorites";
import { addCatalogItemToSection, toggleItemFavorite } from "../domain/operations";
import { itemTargetKey } from "../domain/catalog";
import type {
  Catalog,
  DiscoveredApplication,
  DiscoveredRaycastCommand,
  DiscoveredScriptCommand,
} from "../domain/catalog";
import type { HubConfig, HubItem } from "../domain/types";
import { catalogEntryIcon } from "./icons";
import { catalogEntryLaunchTarget, itemLaunchTarget, launchItem, openCatalogEntry } from "../launch/open-item";
import { showError, showSuccess } from "./toast";

interface FavoritesListProps {
  catalog: Catalog;
  config: HubConfig;
  updateConfig: (next: HubConfig) => Promise<void>;
}

export function FavoritesList({ catalog, config, updateConfig }: FavoritesListProps) {
  const sections = useMemo(() => sortSections(config.sections), [config]);
  const favorites = useMemo(() => resolveFavorites(config, catalog), [config, catalog]);

  async function handleToggle(kind: string, key: string) {
    try {
      await updateConfig(toggleItemFavorite(config, kind as HubItem["type"], key));
      await showSuccess("Favorites updated");
    } catch (error) {
      await showError("Could not update favorites", error);
    }
  }

  async function handleAddEntry(kind: string, key: string, sectionId: string) {
    try {
      await updateConfig(addCatalogItemToSection(config, catalog, kind as HubItem["type"], key, sectionId));
      await showSuccess("Item added");
    } catch (error) {
      await showError("Could not add catalog entry", error);
    }
  }

  function itemRevealPath(item: HubItem): string | undefined {
    if (item.type === "url" || item.type === "raycast-command") return undefined;
    return typeof item.target.path === "string" ? item.target.path : undefined;
  }

  function entryRow(favorite: {
    kind: string;
    key: string;
    item?: HubItem;
    application?: DiscoveredApplication;
    command?: DiscoveredRaycastCommand;
    script?: DiscoveredScriptCommand;
  }) {
    if (favorite.item) {
      const item = favorite.item;
      return (
        <List.Item
          key={`favorite:item:${favorite.key}`}
          title={item.title}
          subtitle={item.type === "raycast-command" ? (item.target.extensionTitle ?? "") : item.description}
          icon={catalogEntryIconForItem(item, catalog)}
          accessories={[{ icon: Icon.Star }]}
          actions={
            <ActionPanel>
              <Action title="Open" icon={Icon.Play} onAction={() => void launchItem(item, catalog)} />
              <Action
                title="Remove from Favorites"
                icon={Icon.StarDisabled}
                onAction={() => void handleToggle(item.type, itemTargetKey(item))}
              />
              <Action.CopyToClipboard title="Copy Launch Link" icon={Icon.Link} content={itemLaunchTarget(item)} />
              {itemRevealPath(item) && (
                <Action
                  title="Show in Finder"
                  icon={Icon.Finder}
                  onAction={() => void showInFinder(itemRevealPath(item)!)}
                />
              )}
            </ActionPanel>
          }
        />
      );
    }

    if (favorite.application) {
      return catalogEntryRow({
        key: `favorite:application:${favorite.key}`,
        title: favorite.application.name,
        subtitle: "Application",
        entry: favorite.application,
        isFavorite: true,
        onToggle: () => void handleToggle("application", favorite.key),
        sections,
        onAddEntry: (sectionId) => void handleAddEntry("application", favorite.key, sectionId),
      });
    }

    if (favorite.command) {
      return catalogEntryRow({
        key: `favorite:command:${favorite.key}`,
        title: favorite.command.commandTitle,
        subtitle: favorite.command.extensionTitle,
        entry: favorite.command,
        isFavorite: true,
        onToggle: () => void handleToggle("raycast-command", favorite.key),
        sections,
        onAddEntry: (sectionId) => void handleAddEntry("raycast-command", favorite.key, sectionId),
      });
    }

    if (favorite.script) {
      return catalogEntryRow({
        key: `favorite:script:${favorite.key}`,
        title: favorite.script.title,
        subtitle: "Script Command",
        entry: favorite.script,
        isFavorite: true,
        onToggle: () => void handleToggle("script-command", favorite.key),
        sections,
        onAddEntry: (sectionId) => void handleAddEntry("script-command", favorite.key, sectionId),
      });
    }

    return null;
  }

  return (
    <List navigationTitle="Favorites" searchBarPlaceholder="Search favorites...">
      {favorites.length === 0 && (
        <List.EmptyView
          icon={Icon.Star}
          title="No favorites yet"
          description="Star items in your sections or in the catalog to collect them here."
        />
      )}
      {favorites.map((favorite) => entryRow(favorite))}
    </List>
  );
}

interface CatalogEntryRowProps {
  key: string;
  title: string;
  subtitle: string;
  entry: DiscoveredApplication | DiscoveredRaycastCommand | DiscoveredScriptCommand;
  isFavorite: boolean;
  onToggle: () => void;
  sections: readonly { id: string; title: string }[];
  onAddEntry: (sectionId: string) => void;
}

function catalogEntryRow({
  key,
  title,
  subtitle,
  entry,
  isFavorite,
  onToggle,
  sections,
  onAddEntry,
}: CatalogEntryRowProps) {
  const revealTarget =
    "path" in entry && typeof entry.path === "string"
      ? entry.path
      : "manifestPath" in entry
        ? entry.manifestPath
        : undefined;
  return (
    <List.Item
      key={key}
      title={title}
      subtitle={subtitle}
      icon={catalogEntryIcon(entry)}
      accessories={[{ icon: Icon.Star }]}
      actions={
        <ActionPanel>
          <Action title="Open" icon={Icon.Play} onAction={() => void openCatalogEntry(entry)} />
          <Action
            title={isFavorite ? "Remove from Favorites" : "Add to Favorites"}
            icon={Icon.Star}
            onAction={onToggle}
          />
          {sections.length > 0 && (
            <ActionPanel.Submenu title="Add to Section" icon={Icon.Plus}>
              {sections.map((section) => (
                <Action
                  key={section.id}
                  title={section.title}
                  icon={Icon.Folder}
                  onAction={() => onAddEntry(section.id)}
                />
              ))}
            </ActionPanel.Submenu>
          )}
          {revealTarget && (
            <Action title="Show in Finder" icon={Icon.Finder} onAction={() => void showInFinder(revealTarget)} />
          )}
          <Action.CopyToClipboard title="Copy Launch Link" icon={Icon.Link} content={catalogEntryLaunchTarget(entry)} />
        </ActionPanel>
      }
    />
  );
}

function catalogEntryIconForItem(item: HubItem, catalog: Catalog): Image.ImageLike {
  if (item.type !== "raycast-command") return Icon.CommandSymbol;
  const command = findCommandInCatalog(catalog, item);
  return command ? catalogEntryIcon(command) : Icon.CommandSymbol;
}

function findCommandInCatalog(catalog: Catalog, item: HubItem): DiscoveredRaycastCommand | undefined {
  if (item.type !== "raycast-command") return undefined;
  const { ownerOrAuthor, extensionName, commandName } = item.target;
  if (!ownerOrAuthor || !extensionName || !commandName) return undefined;
  return catalog.commands.find(
    (command) =>
      command.ownerOrAuthor.toLocaleLowerCase() === ownerOrAuthor.toLocaleLowerCase() &&
      command.extensionName.toLocaleLowerCase() === extensionName.toLocaleLowerCase() &&
      command.commandName.toLocaleLowerCase() === commandName.toLocaleLowerCase(),
  );
}
