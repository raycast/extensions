import { useMemo, useState } from "react";
import {
  Action,
  ActionPanel,
  Alert,
  Clipboard,
  environment,
  Icon,
  Image,
  Keyboard,
  List,
  confirmAlert,
  showInFinder,
  showToast,
  Toast,
} from "@raycast/api";
import { useCatalog } from "./hooks/use-catalog";
import { useCommandHubConfig } from "./hooks/use-config";
import { nonEmptySections, dropdownSections, sectionItems, sortSections } from "./domain/order";
import { getItemAvailability } from "./domain/availability";
import { buildSearchKeywords } from "./domain/search";
import { findCommand } from "./domain/catalog";
import { itemIsFavorite, resolveFavorites } from "./domain/favorites";
import { itemTargetKey } from "./domain/catalog";
import {
  addCatalogItemToSection,
  createItem,
  deleteItem,
  moveItem,
  moveItemToSection,
  toggleItemFavorite,
  updateItem,
} from "./domain/operations";
import { configSummary, parseConfigJson, serializeConfig } from "./domain/schema";
import type { DiscoveredApplication, DiscoveredRaycastCommand, DiscoveredScriptCommand } from "./domain/catalog";
import type { HubItem, HubSection, ItemDraft } from "./domain/types";
import {
  catalogEntryRevealTarget,
  itemLaunchTarget,
  openCatalogEntry,
  launchItem,
  revealItem,
} from "./launch/open-item";
import { BrowseCatalog } from "./ui/browse-catalog";
import { Diagnostics } from "./ui/diagnostics";
import { ImportConfigForm } from "./ui/import-config";
import { ItemForm } from "./ui/item-form";
import { ManageCommandHub } from "./ui/manage-command-hub";
import { ManageSections } from "./ui/manage-sections";
import { clearIconPathCache, pathExists, resolveItemIcon, sectionIcon } from "./ui/icons";
import { confirmImport, confirmReset, importedToastMessage } from "./ui/import-helpers";
import { showError, showSuccess } from "./ui/toast";

const FAVORITES_FILTER = "__favorites__";

function launchTitle(item: HubItem): string {
  switch (item.type) {
    case "application":
      return "Open Application";
    case "raycast-command":
      return "Run Raycast Command";
    case "script-command":
      return "Run Script Command";
    case "url":
      return "Open URL";
    case "file":
      return "Open File";
  }
}

function itemSubtitle(item: HubItem): string | undefined {
  if (item.type === "raycast-command") {
    return item.target.extensionTitle ?? item.target.extensionName ?? undefined;
  }
  if (item.type === "script-command" && item.target.packageName) {
    return item.target.packageName;
  }
  return item.description.trim() ? item.description : undefined;
}

function copyTarget(item: HubItem): string | undefined {
  try {
    return itemLaunchTarget(item);
  } catch {
    return undefined;
  }
}

function itemTargetKeyFor(item: HubItem): string {
  return itemTargetKey(item);
}

function iconForFavoriteApplication(application: DiscoveredApplication): Image.ImageLike {
  return application.path && pathExists(application.path) ? { fileIcon: application.path } : Icon.AppWindow;
}

function iconForFavoriteCommand(command: DiscoveredRaycastCommand): Image.ImageLike {
  return command.iconPath && pathExists(command.iconPath) ? { source: command.iconPath } : Icon.CommandSymbol;
}

function iconForFavoriteScript(script: DiscoveredScriptCommand): string {
  const trimmed = script.icon?.trim();
  if (trimmed && !trimmed.includes("/") && /\p{Extended_Pictographic}/u.test(trimmed)) return trimmed;
  return Icon.Terminal;
}

export default function OpenCommandHub() {
  const commandName = environment.entryPointName;
  const { catalog, isLoading: catalogLoading, error: catalogError, refresh } = useCatalog();
  const {
    config,
    isLoading: configLoading,
    storageError,
    warnings: configWarnings,
    updateConfig,
    resetToDefaults,
    replaceConfig,
  } = useCommandHubConfig({ catalog, catalogReady: !catalogLoading });
  const [sectionFilter, setSectionFilter] = useState<string>("all");

  const sections = useMemo(() => sortSections(config?.sections ?? []), [config]);
  const itemsBySection = useMemo(() => {
    const map = new Map<string, HubItem[]>();
    for (const section of sections) {
      map.set(section.id, sectionItems(config?.items ?? [], section.id));
    }
    return map;
  }, [config, sections]);
  const resolvedFavorites = useMemo(() => (config ? resolveFavorites(config, catalog) : []), [config, catalog]);

  const activeFilter =
    sectionFilter === "all" ||
    sections.some((section) => section.id === sectionFilter) ||
    sectionFilter === FAVORITES_FILTER
      ? sectionFilter
      : "all";
  const visibleSections =
    activeFilter === "all"
      ? nonEmptySections(sections, config?.items ?? [])
      : activeFilter === FAVORITES_FILTER
        ? []
        : sections.filter((section) => section.id === activeFilter);
  const visibleItemCount: number =
    activeFilter === FAVORITES_FILTER
      ? resolvedFavorites.length
      : activeFilter === "all"
        ? resolvedFavorites.length +
          visibleSections.reduce(
            (total: number, section: HubSection) => total + (itemsBySection.get(section.id)?.length ?? 0),
            0,
          )
        : visibleSections.reduce(
            (total: number, section: HubSection) => total + (itemsBySection.get(section.id)?.length ?? 0),
            0,
          );
  const isLoading = configLoading || catalogLoading;

  async function handleOpen(item: HubItem) {
    try {
      await launchItem(item, catalog);
    } catch (error) {
      await showError("Could not open item", error);
    }
  }

  async function handleOpenCatalogApplication(application: DiscoveredApplication) {
    try {
      await openCatalogEntry(application);
    } catch (error) {
      await showError("Could not open application", error);
    }
  }

  async function handleOpenCatalogCommand(command: DiscoveredRaycastCommand) {
    try {
      await openCatalogEntry(command);
    } catch (error) {
      await showError("Could not run command", error);
    }
  }

  async function handleOpenCatalogScript(script: DiscoveredScriptCommand) {
    try {
      await openCatalogEntry(script);
    } catch (error) {
      await showError("Could not run script command", error);
    }
  }

  async function handleOpenCatalogEntry(
    entry: DiscoveredApplication | DiscoveredRaycastCommand | DiscoveredScriptCommand,
  ) {
    try {
      await openCatalogEntry(entry);
    } catch (error) {
      await showError("Could not open catalog entry", error);
    }
  }

  async function handleReveal(item: HubItem) {
    try {
      await revealItem(item, catalog);
    } catch (error) {
      await showError("Could not reveal item", error);
    }
  }

  async function handleShowInFinder(path: string) {
    try {
      await showInFinder(path);
    } catch (error) {
      await showError("Could not show item in Finder", error);
    }
  }

  async function handleDeleteItem(item: HubItem) {
    if (!config) return;
    const confirmed = await confirmAlert({
      icon: Icon.Trash,
      title: `Delete "${item.title}"?`,
      message: "The item will be removed from Command Hub. This cannot be undone.",
      primaryAction: { title: "Delete Item", style: Alert.ActionStyle.Destructive },
      dismissAction: { title: "Cancel" },
    });
    if (!confirmed) return;
    try {
      await updateConfig((current) => deleteItem(current, item.id));
      await showSuccess("Item deleted");
    } catch (error) {
      await showError("Could not delete item", error);
    }
  }

  async function handleToggleFavorite(
    kind: "application" | "raycast-command" | "script-command" | "url" | "file",
    key: string,
  ) {
    if (!config) return;
    try {
      await updateConfig((current) => toggleItemFavorite(current, kind, key));
    } catch (error) {
      await showError("Could not update favorites", error);
    }
  }

  async function handleMoveItem(item: HubItem, sectionId: string) {
    if (!config) return;
    try {
      await updateConfig((current) => moveItemToSection(current, item.id, sectionId));
      await showSuccess("Item moved");
    } catch (error) {
      await showError("Could not move item", error);
    }
  }

  async function handleReorderItem(item: HubItem, direction: "up" | "down") {
    if (!config) return;
    try {
      await updateConfig((current) => moveItem(current, item.id, direction));
    } catch (error) {
      await showError("Could not reorder item", error);
    }
  }

  async function handleAddCatalogEntry(
    kind: "application" | "raycast-command" | "script-command" | "url" | "file",
    key: string,
    sectionId: string,
  ) {
    if (!config) return;
    try {
      await updateConfig((current) => addCatalogItemToSection(current, catalog, kind, key, sectionId));
      await showSuccess("Item added");
    } catch (error) {
      await showError("Could not add catalog entry", error);
    }
  }

  async function handleExport() {
    if (!config) return;
    try {
      await Clipboard.copy(serializeConfig(config));
      await showSuccess("Configuration exported", "JSON copied to the clipboard.");
    } catch (error) {
      await showError("Could not export configuration", error);
    }
  }

  async function handleImportFromClipboard() {
    try {
      const text = await Clipboard.readText();
      if (!text || !text.trim()) {
        await showError("Clipboard is empty", "Copy a Command Hub JSON configuration first.");
        return;
      }
      const parsed = parseConfigJson(text);
      if (!parsed.ok) {
        await showError("Invalid configuration", parsed.error);
        return;
      }
      if (!(await confirmImport(parsed, config))) return;
      await replaceConfig(parsed.config);
      await showSuccess("Configuration imported", importedToastMessage(parsed));
    } catch (error) {
      await showError("Could not import configuration", error);
    }
  }

  async function handleReset() {
    if (!(await confirmReset())) return;
    try {
      const defaults = await resetToDefaults();
      await showSuccess("Command Hub reset", configSummary(defaults));
    } catch (error) {
      await showError("Could not reset Command Hub", error);
    }
  }

  async function handleRefresh() {
    try {
      const next = await refresh();
      clearIconPathCache();
      await showToast({
        style: Toast.Style.Success,
        title: "Catalog refreshed",
        message: `${next.applications.length} applications · ${next.commands.length} Raycast commands · ${next.scripts.length} script commands`,
      });
    } catch (error) {
      await showError("Could not refresh catalog", error);
    }
  }

  async function handleCreateItem(draft: ItemDraft) {
    if (!config) throw new Error("The configuration is not loaded.");
    await updateConfig((current) => createItem(current, draft));
    await showSuccess("Item added");
  }

  async function handleUpdateItem(itemId: string, draft: ItemDraft) {
    if (!config) throw new Error("The configuration is not loaded.");
    await updateConfig((current) => updateItem(current, itemId, draft));
    await showSuccess("Item updated");
  }

  function editItemAction(item: HubItem) {
    if (!config) return null;
    return (
      <Action.Push
        title="Edit Item"
        icon={Icon.Pencil}
        shortcut={Keyboard.Shortcut.Common.Edit}
        target={
          <ItemForm
            config={config}
            catalog={catalog}
            item={item}
            onSubmit={(draft) => handleUpdateItem(item.id, draft)}
          />
        }
      />
    );
  }

  function addItemAction(defaultSectionId?: string) {
    if (!config || sections.length === 0) return null;
    return (
      <Action.Push
        title="Add Item"
        icon={Icon.Plus}
        shortcut={Keyboard.Shortcut.Common.New}
        target={
          <ItemForm config={config} catalog={catalog} defaultSectionId={defaultSectionId} onSubmit={handleCreateItem} />
        }
      />
    );
  }

  function browseCatalogTarget() {
    if (!config) return null;
    return (
      <BrowseCatalog
        catalog={catalog}
        config={config}
        onAddEntry={handleAddCatalogEntry}
        onToggleFavorite={handleToggleFavorite}
        onOpenEntry={(entry) => void handleOpenCatalogEntry(entry)}
        onRevealEntry={(entry) => {
          const target = catalogEntryRevealTarget(entry);
          if (target) void handleShowInFinder(target);
        }}
      />
    );
  }

  function browseCatalogAction() {
    if (!config) return null;
    return <Action.Push title="Browse Catalog…" icon={Icon.List} target={browseCatalogTarget()} />;
  }

  function manageSectionsAction() {
    if (!config) return null;
    return (
      <Action.Push
        title="Manage Sections"
        icon={Icon.Folder}
        shortcut={{ modifiers: ["cmd", "shift"], key: "m" }}
        target={<ManageSections config={config} updateConfig={updateConfig} />}
      />
    );
  }

  function configurationActions() {
    if (!config) return null;
    return (
      <ActionPanel.Submenu title="Configuration" icon={Icon.Gear} shortcut={{ modifiers: ["cmd", "shift"], key: "i" }}>
        <Action.Push title="Browse Catalog…" icon={Icon.List} target={browseCatalogTarget()} />
        <Action.Push
          title="Paste JSON…"
          icon={Icon.Download}
          target={<ImportConfigForm current={config} onImport={replaceConfig} />}
        />
        <Action
          title="Import from Clipboard"
          icon={Icon.Clipboard}
          style={Action.Style.Destructive}
          onAction={() => void handleImportFromClipboard()}
        />
        <Action title="Export to Clipboard" icon={Icon.Upload} onAction={() => void handleExport()} />
        <Action title="Refresh Catalog" icon={Icon.ArrowClockwise} onAction={() => void handleRefresh()} />
        <Action.Push
          title="Diagnostics"
          icon={Icon.Info}
          target={
            <Diagnostics
              config={config}
              catalog={catalog}
              catalogError={catalogError?.message}
              storageError={storageError}
              configWarnings={configWarnings}
            />
          }
        />
        <ActionPanel.Section>
          <Action
            title="Reset to Defaults…"
            icon={Icon.ArrowClockwise}
            style={Action.Style.Destructive}
            onAction={() => void handleReset()}
          />
        </ActionPanel.Section>
      </ActionPanel.Submenu>
    );
  }

  const fallbackActions = (
    <ActionPanel>
      <Action
        title="Reset to Defaults…"
        icon={Icon.ArrowClockwise}
        style={Action.Style.Destructive}
        onAction={() => void handleReset()}
      />
      <Action.Push title="Paste JSON…" icon={Icon.Download} target={<ImportConfigForm onImport={replaceConfig} />} />
      <Action
        title="Import from Clipboard"
        icon={Icon.Clipboard}
        style={Action.Style.Destructive}
        onAction={() => void handleImportFromClipboard()}
      />
      <Action.Push
        title="Diagnostics"
        icon={Icon.Info}
        target={
          <Diagnostics
            config={config}
            catalog={catalog}
            catalogError={catalogError?.message}
            storageError={storageError}
            configWarnings={configWarnings}
          />
        }
      />
    </ActionPanel>
  );

  if (commandName === "manage-command-hub") {
    return (
      <ManageCommandHub
        catalog={catalog}
        config={config}
        isLoading={isLoading}
        storageError={storageError}
        updateConfig={updateConfig}
        replaceConfig={replaceConfig}
        resetToDefaults={resetToDefaults}
        refreshCatalog={refresh}
      />
    );
  }

  return (
    <List
      isLoading={isLoading}
      filtering={{ keepSectionOrder: true }}
      searchBarPlaceholder="Search apps and commands..."
      searchBarAccessory={
        <List.Dropdown
          id="sectionFilter"
          tooltip="Filter by section"
          placeholder="Filter sections"
          value={activeFilter}
          onChange={setSectionFilter}
        >
          <List.Dropdown.Item value="all" title="All Sections" icon={Icon.List} />
          <List.Dropdown.Item value={FAVORITES_FILTER} title="Favorites" icon={Icon.Star} />
          {dropdownSections(sections, config?.items ?? []).map((section) => (
            <List.Dropdown.Item
              key={section.id}
              value={section.id}
              title={section.title}
              icon={sectionIcon(section.icon)}
            />
          ))}
        </List.Dropdown>
      }
    >
      {!config && (
        <List.EmptyView
          icon={storageError ? Icon.Warning : Icon.Clock}
          title={storageError ? "Configuration needs attention" : "Preparing Command Hub…"}
          description={
            storageError ??
            (catalogLoading
              ? "Discovering applications, Raycast commands and script commands."
              : "Building your starter sections.")
          }
          actions={storageError ? fallbackActions : undefined}
        />
      )}

      {config && (activeFilter === "all" || activeFilter === FAVORITES_FILTER) && resolvedFavorites.length > 0 && (
        <List.Section
          title="Favorites"
          subtitle={`${resolvedFavorites.length} ${resolvedFavorites.length === 1 ? "item" : "items"}`}
        >
          {resolvedFavorites.map((favorite) => favoriteRow(favorite))}
        </List.Section>
      )}

      {config &&
        visibleSections.map((section) => {
          const items = itemsBySection.get(section.id) ?? [];
          return (
            <List.Section
              key={section.id}
              title={section.title}
              subtitle={`${items.length} ${items.length === 1 ? "item" : "items"}`}
            >
              {items.map((item) => itemRow(item, section, items))}
            </List.Section>
          );
        })}

      {config && visibleItemCount === 0 && (
        <List.EmptyView
          icon={Icon.Star}
          title={
            activeFilter === "all"
              ? "No items yet"
              : activeFilter === FAVORITES_FILTER
                ? "No favorites yet"
                : "This section is empty"
          }
          description={
            activeFilter === "all"
              ? "Add an application, Raycast command, script, link or file to get started."
              : activeFilter === FAVORITES_FILTER
                ? "Star items in your sections or in the catalog to collect them here."
                : "Add an item here or move an existing one into this section."
          }
          actions={
            <ActionPanel>
              {addItemAction(activeFilter === "all" ? undefined : activeFilter)}
              {manageSectionsAction()}
              {browseCatalogAction()}
              {configurationActions()}
            </ActionPanel>
          }
        />
      )}
    </List>
  );

  function favoriteRow(favorite: {
    kind: string;
    key: string;
    item?: HubItem;
    application?: DiscoveredApplication;
    command?: DiscoveredRaycastCommand;
    script?: DiscoveredScriptCommand;
  }) {
    if (favorite.item) {
      const item = favorite.item;
      return itemRow(item, { id: "favorites", title: "Favorites", icon: "star", aliases: [], order: 0 } as HubSection, [
        item,
      ]);
    }
    if (favorite.application) {
      const app = favorite.application;
      return (
        <List.Item
          key={`favorite:application:${favorite.key}`}
          title={app.name}
          subtitle="Application"
          icon={iconForFavoriteApplication(app)}
          accessories={[{ icon: Icon.Star }]}
          actions={
            <ActionPanel>
              <Action title="Open" icon={Icon.Play} onAction={() => void handleOpenCatalogApplication(app)} />
              <Action
                title="Remove from Favorites"
                icon={Icon.StarDisabled}
                onAction={() => void handleToggleFavorite("application", favorite.key)}
              />
              <ActionPanel.Submenu title="Add to Section" icon={Icon.Plus}>
                {sections.map((section) => (
                  <Action
                    key={section.id}
                    title={section.title}
                    icon={Icon.Folder}
                    onAction={() => void handleAddCatalogEntry("application", favorite.key, section.id)}
                  />
                ))}
              </ActionPanel.Submenu>
              {app.path && pathExists(app.path) && (
                <Action title="Show in Finder" icon={Icon.Finder} onAction={() => void handleShowInFinder(app.path)} />
              )}
            </ActionPanel>
          }
        />
      );
    }
    if (favorite.command) {
      const command = favorite.command;
      return (
        <List.Item
          key={`favorite:raycast-command:${favorite.key}`}
          title={command.commandTitle}
          subtitle={command.extensionTitle}
          icon={iconForFavoriteCommand(command)}
          accessories={[{ icon: Icon.Star }]}
          actions={
            <ActionPanel>
              <Action
                title="Run Raycast Command"
                icon={Icon.Play}
                onAction={() => void handleOpenCatalogCommand(command)}
              />
              <Action
                title="Remove from Favorites"
                icon={Icon.StarDisabled}
                onAction={() => void handleToggleFavorite("raycast-command", favorite.key)}
              />
              <ActionPanel.Submenu title="Add to Section" icon={Icon.Plus}>
                {sections.map((section) => (
                  <Action
                    key={section.id}
                    title={section.title}
                    icon={Icon.Folder}
                    onAction={() => void handleAddCatalogEntry("raycast-command", favorite.key, section.id)}
                  />
                ))}
              </ActionPanel.Submenu>
              {command.manifestPath && (
                <Action
                  title="Show in Finder"
                  icon={Icon.Finder}
                  onAction={() => void handleShowInFinder(command.manifestPath)}
                />
              )}
            </ActionPanel>
          }
        />
      );
    }
    if (favorite.script) {
      const script = favorite.script;
      return (
        <List.Item
          key={`favorite:script-command:${favorite.key}`}
          title={script.title}
          subtitle="Script Command"
          icon={iconForFavoriteScript(script)}
          accessories={[{ icon: Icon.Star }]}
          actions={
            <ActionPanel>
              <Action
                title="Run Script Command"
                icon={Icon.Play}
                onAction={() => void handleOpenCatalogScript(script)}
              />
              <Action
                title="Remove from Favorites"
                icon={Icon.StarDisabled}
                onAction={() => void handleToggleFavorite("script-command", favorite.key)}
              />
              <ActionPanel.Submenu title="Add to Section" icon={Icon.Plus}>
                {sections.map((section) => (
                  <Action
                    key={section.id}
                    title={section.title}
                    icon={Icon.Folder}
                    onAction={() => void handleAddCatalogEntry("script-command", favorite.key, section.id)}
                  />
                ))}
              </ActionPanel.Submenu>
              {script.path && pathExists(script.path) && (
                <Action
                  title="Show in Finder"
                  icon={Icon.Finder}
                  onAction={() => void handleShowInFinder(script.path)}
                />
              )}
            </ActionPanel>
          }
        />
      );
    }
    return (
      <List.Item
        key={`favorite:missing:${favorite.kind}:${favorite.key}`}
        title="Unavailable favorite"
        subtitle={`${favorite.kind}: ${favorite.key}`}
        icon={Icon.ExclamationMark}
        actions={
          <ActionPanel>
            <Action
              title="Remove from Favorites"
              icon={Icon.Trash}
              style={Action.Style.Destructive}
              onAction={() => void handleToggleFavorite(favorite.kind as HubItem["type"], favorite.key)}
            />
          </ActionPanel>
        }
      />
    );
  }

  function itemRow(item: HubItem, section: HubSection, siblings: HubItem[]) {
    const availability = getItemAvailability(item, catalog);
    const target = copyTarget(item);
    const index = siblings.indexOf(item);
    const otherSections = sections.filter((candidate) => candidate.id !== item.sectionId);
    const canReveal =
      item.type !== "url" &&
      (item.type !== "raycast-command" ||
        (item.target.ownerOrAuthor &&
          item.target.extensionName &&
          item.target.commandName &&
          findCommand(catalog, item.target.ownerOrAuthor, item.target.extensionName, item.target.commandName) !==
            undefined));
    const favorite = config ? itemIsFavorite(config, item) : false;

    return (
      <List.Item
        key={item.id}
        id={item.id}
        title={item.title}
        subtitle={itemSubtitle(item)}
        icon={resolveItemIcon(item, catalog)}
        keywords={buildSearchKeywords(item, section)}
        accessories={
          availability.state === "missing"
            ? [{ icon: Icon.Warning, text: availability.label, tooltip: availability.message }]
            : availability.state === "unverified"
              ? [{ icon: Icon.QuestionMark, text: "Unverified", tooltip: availability.message }]
              : favorite
                ? [{ icon: Icon.Star }]
                : undefined
        }
        actions={
          <ActionPanel>
            <Action
              title={launchTitle(item)}
              icon={availability.state === "missing" ? Icon.Warning : Icon.Play}
              onAction={() => void handleOpen(item)}
            />
            {editItemAction(item)}
            {addItemAction(section.id)}
            {manageSectionsAction()}
            {browseCatalogAction()}
            <Action
              title={favorite ? "Remove from Favorites" : "Add to Favorites"}
              icon={favorite ? Icon.StarDisabled : Icon.Star}
              shortcut={Keyboard.Shortcut.Common.Save}
              onAction={() => void handleToggleFavorite(item.type, itemTargetKeyFor(item))}
            />
            {otherSections.length > 0 && (
              <ActionPanel.Submenu title="Move to Section" icon={Icon.ArrowRight}>
                {otherSections.map((candidate) => (
                  <Action
                    key={candidate.id}
                    title={candidate.title}
                    icon={sectionIcon(candidate.icon)}
                    onAction={() => void handleMoveItem(item, candidate.id)}
                  />
                ))}
              </ActionPanel.Submenu>
            )}
            <ActionPanel.Section>
              {index > 0 && (
                <Action
                  title="Move up"
                  icon={Icon.ArrowUp}
                  shortcut={Keyboard.Shortcut.Common.MoveUp}
                  onAction={() => void handleReorderItem(item, "up")}
                />
              )}
              {index < siblings.length - 1 && (
                <Action
                  title="Move Down"
                  icon={Icon.ArrowDown}
                  shortcut={Keyboard.Shortcut.Common.MoveDown}
                  onAction={() => void handleReorderItem(item, "down")}
                />
              )}
              {canReveal && (
                <Action
                  title="Show in Finder"
                  icon={Icon.Finder}
                  shortcut={{ modifiers: ["cmd", "shift"], key: "f" }}
                  onAction={() => void handleReveal(item)}
                />
              )}
              {target && (
                <Action.CopyToClipboard
                  title="Copy Launch Link"
                  icon={Icon.Link}
                  content={target}
                  shortcut={Keyboard.Shortcut.Common.Copy}
                />
              )}
            </ActionPanel.Section>
            {configurationActions()}
            <ActionPanel.Section>
              <Action
                title="Delete Item"
                icon={Icon.Trash}
                style={Action.Style.Destructive}
                shortcut={{ modifiers: ["ctrl"], key: "x" }}
                onAction={() => void handleDeleteItem(item)}
              />
            </ActionPanel.Section>
          </ActionPanel>
        }
      />
    );
  }
}
