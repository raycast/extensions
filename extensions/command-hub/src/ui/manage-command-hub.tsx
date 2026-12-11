import { useMemo } from "react";
import {
  Action,
  ActionPanel,
  Clipboard,
  Icon,
  List,
  useNavigation,
  showInFinder,
  showToast,
  Toast,
} from "@raycast/api";
import { sectionItems, sortSections } from "../domain/order";
import { configSummary, parseConfigJson, serializeConfig } from "../domain/schema";
import { addCatalogItemToSection, toggleItemFavorite } from "../domain/operations";
import type { Catalog } from "../domain/catalog";
import type { HubConfig, HubItem } from "../domain/types";
import { BrowseCatalog } from "./browse-catalog";
import { Diagnostics } from "./diagnostics";
import { ImportConfigForm } from "./import-config";
import { ImportExportView } from "./import-export";
import { FavoritesList } from "./favorites-list";
import { ManageSections } from "./manage-sections";
import { SectionItems } from "./section-items";
import { clearIconPathCache, sectionIcon } from "./icons";
import { openCatalogEntry } from "../launch/open-item";
import { confirmImport, confirmReset, importedToastMessage } from "./import-helpers";
import { showError, showSuccess } from "./toast";

interface ManageCommandHubProps {
  catalog: Catalog;
  config?: HubConfig;
  isLoading: boolean;
  storageError?: string;
  updateConfig: (next: HubConfig | ((current: HubConfig) => HubConfig)) => Promise<void>;
  replaceConfig: (next: HubConfig) => Promise<void>;
  resetToDefaults: () => Promise<HubConfig>;
  refreshCatalog: () => Promise<Catalog>;
}

export function ManageCommandHub({
  catalog,
  config,
  isLoading,
  storageError,
  updateConfig,
  replaceConfig,
  resetToDefaults,
  refreshCatalog,
}: ManageCommandHubProps) {
  const sections = useMemo(() => sortSections(config?.sections ?? []), [config]);
  const itemsBySection = useMemo(() => {
    const map = new Map<string, HubItem[]>();
    for (const section of sections) map.set(section.id, sectionItems(config?.items ?? [], section.id));
    return map;
  }, [config, sections]);
  const favoritesCount = config?.favorites.length ?? 0;
  const { push } = useNavigation();

  function importExportTarget() {
    if (!config) return <List />;
    return (
      <ImportExportView
        onImportJson={() => push(<ImportConfigForm current={config} onImport={replaceConfig} />)}
        onImportClipboard={() => void handleImportFromClipboard()}
        onExport={() => void handleExport()}
        onRefresh={() => void handleRefresh()}
        onReset={() => void handleReset()}
      />
    );
  }

  function catalogTarget() {
    if (!config) return <List />;
    return (
      <BrowseCatalog
        catalog={catalog}
        config={config}
        onAddEntry={(kind, key, sectionId) =>
          void (async () => {
            try {
              await updateConfig((current) => addCatalogItemToSection(current, catalog, kind, key, sectionId));
              await showSuccess("Item added");
            } catch (error) {
              await showError("Could not add catalog entry", error);
            }
          })()
        }
        onToggleFavorite={(kind, key) =>
          void (async () => {
            try {
              await updateConfig((current) => toggleItemFavorite(current, kind, key));
            } catch (error) {
              await showError("Could not update favorites", error);
            }
          })()
        }
        onOpenEntry={(entry) => void handleOpenCatalogEntry(entry)}
        onRevealEntry={(entry) => {
          const target =
            "path" in entry && typeof entry.path === "string"
              ? entry.path
              : "manifestPath" in entry && typeof entry.manifestPath === "string"
                ? entry.manifestPath
                : undefined;
          if (target) void handleShowInFinder(target);
        }}
      />
    );
  }

  async function handleOpenCatalogEntry(entry: Parameters<typeof openCatalogEntry>[0]) {
    try {
      await openCatalogEntry(entry);
    } catch (error) {
      await showError("Could not open catalog entry", error);
    }
  }

  async function handleShowInFinder(path: string) {
    try {
      await showInFinder(path);
    } catch (error) {
      await showError("Could not show item in Finder", error);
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
      const next = await refreshCatalog();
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

  function managementActions() {
    if (!config) return undefined;
    return (
      <ActionPanel>
        <Action.Push
          title="Manage Sections"
          icon={Icon.Folder}
          target={<ManageSections config={config} updateConfig={updateConfig} />}
        />
        <Action.Push title="Add Items from Catalog" icon={Icon.List} target={catalogTarget()} />
        <Action.Push
          title="Favorites"
          icon={Icon.Star}
          target={<FavoritesList catalog={catalog} config={config} updateConfig={updateConfig} />}
        />
        <Action.Push
          title="Diagnostics"
          icon={Icon.Info}
          target={
            <Diagnostics
              config={config}
              catalog={catalog}
              catalogError={storageError}
              storageError={storageError}
              configWarnings={[]}
            />
          }
        />
        <ActionPanel.Submenu title="Import / Export" icon={Icon.Clipboard}>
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
          <Action
            title="Reset to Defaults…"
            icon={Icon.ArrowClockwise}
            style={Action.Style.Destructive}
            onAction={() => void handleReset()}
          />
        </ActionPanel.Submenu>
      </ActionPanel>
    );
  }

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Search management actions and sections..."
      actions={managementActions()}
    >
      {!config && (
        <List.EmptyView
          icon={storageError ? Icon.Warning : Icon.Clock}
          title={storageError ? "Configuration needs attention" : "Preparing Command Hub…"}
          description={storageError ?? "Loading your sections and items."}
        />
      )}

      {config && (
        <>
          <List.Section title="Management">
            <List.Item
              title="Manage Sections"
              subtitle="Create, rename, reorder and delete sections"
              icon={Icon.Folder}
              actions={
                <ActionPanel>
                  <Action.Push
                    title="Open Section Management"
                    icon={Icon.Folder}
                    target={<ManageSections config={config} updateConfig={updateConfig} />}
                  />
                </ActionPanel>
              }
            />
            <List.Item
              title="Add Items from Catalog"
              subtitle="Applications, extension commands and script commands"
              icon={Icon.List}
              actions={
                <ActionPanel>
                  {config && <Action.Push title="Browse Catalog" icon={Icon.List} target={catalogTarget()} />}
                </ActionPanel>
              }
            />
            <List.Item
              title="Favorites"
              subtitle={`${favoritesCount} favorite${favoritesCount === 1 ? "" : "s"} across all sections`}
              icon={Icon.Star}
              actions={
                <ActionPanel>
                  <Action.Push
                    title="Open Favorites"
                    icon={Icon.Star}
                    target={<FavoritesList catalog={catalog} config={config} updateConfig={updateConfig} />}
                  />
                </ActionPanel>
              }
            />
            <List.Item
              title="Import / Export"
              subtitle="Paste JSON, import from Clipboard and reset"
              icon={Icon.Clipboard}
              actions={
                <ActionPanel>
                  <Action.Push title="Open Import / Export" icon={Icon.Clipboard} target={importExportTarget()} />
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
                  <Action
                    title="Reset to Defaults…"
                    icon={Icon.ArrowClockwise}
                    style={Action.Style.Destructive}
                    onAction={() => void handleReset()}
                  />
                </ActionPanel>
              }
            />
            <List.Item
              title="Diagnostics"
              subtitle="Catalog and storage details"
              icon={Icon.Info}
              actions={
                <ActionPanel>
                  <Action.Push
                    title="Open Diagnostics"
                    icon={Icon.Info}
                    target={
                      <Diagnostics
                        config={config}
                        catalog={catalog}
                        catalogError={storageError}
                        storageError={storageError}
                        configWarnings={[]}
                      />
                    }
                  />
                </ActionPanel>
              }
            />
          </List.Section>

          <List.Section title="Sections">
            {sections.map((section) => (
              <List.Item
                key={section.id}
                title={section.title}
                subtitle={`${itemsBySection.get(section.id)?.length ?? 0} ${(itemsBySection.get(section.id)?.length ?? 0) === 1 ? "item" : "items"}`}
                icon={sectionIcon(section.icon)}
                actions={
                  <ActionPanel>
                    <Action.Push
                      title="Open Section Items"
                      icon={Icon.Folder}
                      target={
                        <SectionItems section={section} config={config} catalog={catalog} updateConfig={updateConfig} />
                      }
                    />
                    <Action.Push
                      title="Manage Sections"
                      icon={Icon.Folder}
                      target={<ManageSections config={config} updateConfig={updateConfig} />}
                    />
                  </ActionPanel>
                }
              />
            ))}
          </List.Section>
        </>
      )}
    </List>
  );
}
