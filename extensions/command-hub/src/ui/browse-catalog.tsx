import { useMemo, useState } from "react";
import { Action, ActionPanel, Clipboard, Icon, List, showToast, Toast } from "@raycast/api";
import { catalogEntriesForKind, catalogEntryTargetKey, itemTargetKey } from "../domain/catalog";
import type {
  Catalog,
  DiscoveredApplication,
  DiscoveredRaycastCommand,
  DiscoveredScriptCommand,
} from "../domain/catalog";
import { uncategorizedCatalogKeys } from "../domain/favorites";
import type { HubConfig, ItemType } from "../domain/types";
import { catalogEntryIcon } from "./icons";
import { catalogEntryLaunchTarget } from "../launch/open-item";
import { showError } from "./toast";

const CATALOG_KINDS: readonly { value: ItemType | "uncategorized"; title: string; icon: Icon }[] = [
  { value: "application", title: "All Applications", icon: Icon.AppWindow },
  { value: "raycast-command", title: "All Extension Commands", icon: Icon.CommandSymbol },
  { value: "script-command", title: "Script Commands", icon: Icon.Terminal },
  { value: "uncategorized", title: "Uncategorized", icon: Icon.QuestionMark },
];

interface BrowseCatalogProps {
  catalog: Catalog;
  config: HubConfig;
  onAddEntry: (kind: ItemType, key: string, sectionId: string) => void;
  onToggleFavorite: (kind: ItemType, key: string) => void;
  onOpenEntry: (entry: DiscoveredApplication | DiscoveredRaycastCommand | DiscoveredScriptCommand) => void;
  onRevealEntry: (entry: DiscoveredApplication | DiscoveredRaycastCommand | DiscoveredScriptCommand) => void;
}

type CatalogEntry = DiscoveredApplication | DiscoveredRaycastCommand | DiscoveredScriptCommand;

function entryKind(entry: CatalogEntry): ItemType {
  if ("commandTitle" in entry) return "raycast-command";
  if ("commandSlug" in entry) return "script-command";
  return "application";
}

function entryTitle(entry: CatalogEntry): string {
  if ("commandTitle" in entry) return entry.commandTitle;
  if ("name" in entry) return entry.name;
  return entry.title;
}

function entrySubtitle(entry: CatalogEntry): string {
  if ("extensionTitle" in entry) return entry.extensionTitle;
  if ("packageName" in entry) return entry.packageName ?? "Script Command";
  return "Application";
}

function entryKeywords(entry: CatalogEntry): string[] {
  if ("extensionTitle" in entry) {
    return [entry.extensionTitle, entry.extensionName, entry.commandName, ...entry.categories, entry.description];
  }
  if ("packageName" in entry) return [entry.packageName ?? "", entry.description];
  return ["application"];
}

function entryPath(entry: CatalogEntry): string | undefined {
  if ("path" in entry) return entry.path;
  if ("manifestPath" in entry) return entry.manifestPath;
  return undefined;
}

function entryTargetKey(kind: ItemType, entry: CatalogEntry): string {
  return catalogEntryTargetKey(kind, entry);
}

function isEntryFavorite(config: HubConfig, kind: ItemType, entry: CatalogEntry): boolean {
  const key = entryTargetKey(kind, entry);
  return config.favorites.some((ref) => ref.kind === kind && ref.key === key);
}

function isAlreadyAdded(config: HubConfig, kind: ItemType, entry: CatalogEntry): boolean {
  const key = entryTargetKey(kind, entry);
  return config.items.some((item) => item.type === kind && itemTargetKey(item) === key);
}

export function BrowseCatalog({
  catalog,
  config,
  onAddEntry,
  onToggleFavorite,
  onOpenEntry,
  onRevealEntry,
}: BrowseCatalogProps) {
  const [kindFilter, setKindFilter] = useState<ItemType | "uncategorized">("application");
  const sections = useMemo(() => config.sections, [config]);
  const uncategorizedKeys = useMemo(() => uncategorizedCatalogKeys(catalog, config), [catalog, config]);

  const entries = useMemo<CatalogEntry[]>(() => {
    if (kindFilter === "uncategorized") {
      const all: CatalogEntry[] = [...catalog.applications, ...catalog.commands, ...catalog.scripts];
      return all.filter((entry) => {
        const kind = entryKind(entry);
        return uncategorizedKeys.has(`${kind}|${entryTargetKey(kind, entry)}`);
      });
    }
    return catalogEntriesForKind(catalog, kindFilter as ItemType);
  }, [catalog, kindFilter, uncategorizedKeys]);

  return (
    <List
      searchBarPlaceholder="Search apps and commands..."
      searchBarAccessory={
        <List.Dropdown
          id="catalogKind"
          tooltip="Catalog kind"
          value={kindFilter}
          onChange={(value) => setKindFilter(value as ItemType | "uncategorized")}
        >
          {CATALOG_KINDS.map((option) => (
            <List.Dropdown.Item key={option.value} value={option.value} title={option.title} icon={option.icon} />
          ))}
        </List.Dropdown>
      }
    >
      {entries.length === 0 && (
        <List.EmptyView
          icon={Icon.MagnifyingGlass}
          title="No catalog entries here"
          description="Add entries to your sections to remove them from Uncategorized."
          actions={
            <ActionPanel>
              <Action
                title="Copy Catalog Summary"
                icon={Icon.Clipboard}
                onAction={() => void copyCatalogSummary(catalog)}
              />
            </ActionPanel>
          }
        />
      )}

      {entries.map((entry) => {
        const kind = entryKind(entry);
        const targetKey = entryTargetKey(kind, entry);
        const alreadyAdded = isAlreadyAdded(config, kind, entry);
        const favorite = isEntryFavorite(config, kind, entry);
        const revealable = entryPath(entry) !== undefined;

        return (
          <List.Item
            key={`${kind}:${targetKey}`}
            title={entryTitle(entry)}
            subtitle={entrySubtitle(entry)}
            icon={catalogEntryIcon(entry)}
            keywords={entryKeywords(entry)}
            accessories={favorite ? [{ icon: Icon.Star }] : []}
            actions={
              <ActionPanel>
                <Action title="Open" icon={Icon.Play} onAction={() => void onOpenEntry(entry)} />
                {sections.length > 0 && (
                  <ActionPanel.Submenu title="Add to Section" icon={Icon.Plus}>
                    {sections.map((section) => (
                      <Action
                        key={section.id}
                        title={section.title}
                        icon={Icon.Folder}
                        onAction={() => void onAddEntry(kind, targetKey, section.id)}
                      />
                    ))}
                  </ActionPanel.Submenu>
                )}
                {alreadyAdded && (
                  <Action
                    title="Already in Command Hub"
                    icon={Icon.CheckCircle}
                    onAction={() =>
                      void showToast({ style: Toast.Style.Success, title: "This entry is already in your sections" })
                    }
                  />
                )}
                <Action
                  title={favorite ? "Remove from Favorites" : "Add to Favorites"}
                  icon={favorite ? Icon.StarDisabled : Icon.Star}
                  onAction={() => void onToggleFavorite(kind, targetKey)}
                />
                {revealable && (
                  <Action title="Show in Finder" icon={Icon.Finder} onAction={() => void onRevealEntry(entry)} />
                )}
                <Action.CopyToClipboard
                  title="Copy Launch Link"
                  icon={Icon.Link}
                  content={catalogEntryLaunchTarget(entry)}
                />
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}

async function copyCatalogSummary(catalog: Catalog): Promise<void> {
  const summary = `${catalog.applications.length} applications · ${catalog.commands.length} extension commands · ${catalog.scripts.length} script commands`;
  try {
    await Clipboard.copy(summary);
  } catch (error) {
    await showError("Could not copy catalog summary", error);
  }
}
